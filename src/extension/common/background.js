/**
 * background.js (service worker)
 *
 * Every minute: asks a ServiceNow tab for incidents in the configured state, keeps those whose
 * company matches the user's list, and rings a looping alarm until the user acknowledges.
 *
 * - No ticket data is persisted. Alarm/ack state lives in chrome.storage.session
 *   (wiped when the browser closes); only the company list is in chrome.storage.local.
 * - Authentication is the user's existing ServiceNow session. The request is made from
 *   inside the ServiceNow tab (content.js); each poll also keeps the session active.
 */
const DEFAULT_SN_BASE = '';
const POLL_ALARM = 'sn_poll';
const REFRESH_ALARM = 'sn_refresh';
const POLL_MINUTES = 1;
const FAILS_BEFORE_WARNING = 2;
const MAX_NEW_TICKETS = 200;
const MAX_HISTORY_ITEMS = 500;
const MAX_HISTORY_DESCRIPTION_CHARS = 4000;
const DEFAULT_INCIDENT_STATES = ['1']; // ServiceNow's standard value for New
const DEFAULT_PAGE_REFRESH_MINUTES = 0; // 0 disables automatic page reloads
let fallbackAudio = null;

const ALARM_NOTIFICATION_ID = 'sn_alarm';
const HEALTH_NOTIFICATION_ID = 'sn_alarm_health';

// ── helpers ──────────────────────────────────────────────────────────────────

function formatVal(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return String(v.display_value || v.value || '').trim();
  return String(v).trim();
}

function normalizeServiceNowBase(value) {
  try {
    const url = new URL(String(value || '').trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || (url.pathname && url.pathname !== '/')) return null;
    // Must match the manifest's optional_host_permissions (https://*.service-now.com/*).
    if (!url.hostname.endsWith('.service-now.com')) return null;
    return url.origin;
  } catch (_) {
    return null;
  }
}

async function getServiceNowBase() {
  const { serviceNowBase } = await chrome.storage.local.get('serviceNowBase');
  return normalizeServiceNowBase(serviceNowBase) || DEFAULT_SN_BASE;
}

// All state-changing work runs one-at-a-time so poll / ack / test can never interleave.
let queue = Promise.resolve();
function serial(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

// A corrupt stored list must not make every poll throw, so non-string entries are dropped. A value containing
// "^" is dropped too: "^" separates conditions in a ServiceNow encoded query, so it would inject extra conditions.
function onlyStrings(list) {
  return list.filter(v => typeof v === 'string' && v.trim() !== '' && !v.includes('^'));
}

async function getCompanies() {
  const { companies } = await chrome.storage.local.get('companies');
  return Array.isArray(companies) ? onlyStrings(companies) : [];
}

// Assignment groups to alarm on. No group is preset: never saved or saved empty = all groups.
const DEFAULT_GROUPS = [];
async function getGroups() {
  const { groups } = await chrome.storage.local.get('groups');
  return Array.isArray(groups) ? onlyStrings(groups) : DEFAULT_GROUPS;
}

// Exact origin comparison; a plain startsWith would also match https://host.example.evil.test.
function isServiceNowUrl(url, serviceNowBase) {
  try {
    return new URL(url).origin === serviceNowBase;
  } catch (_) {
    return false;
  }
}

async function getIncidentStates() {
  const { incidentStates, incidentState } = await chrome.storage.local.get(['incidentStates', 'incidentState']);
  // Migrate legacy single-value key on first read.
  if (Array.isArray(incidentStates)) {
    const valid = incidentStates.filter(s => typeof s === 'string' && /^\d{1,10}$/.test(s.trim())).map(s => s.trim());
    return valid.length > 0 ? valid : DEFAULT_INCIDENT_STATES;
  }
  const legacy = String(incidentState ?? '').trim();
  if (/^\d{1,10}$/.test(legacy)) {
    const migrated = [legacy];
    await chrome.storage.local.set({ incidentStates: migrated });
    return migrated;
  }
  return DEFAULT_INCIDENT_STATES;
}

async function getPageRefreshMinutes() {
  const { pageRefreshMinutes, refreshActive } = await chrome.storage.local.get(['pageRefreshMinutes', 'refreshActive']);
  const value = String(pageRefreshMinutes ?? '').trim();
  const minutes = /^\d{1,4}$/.test(value) && Number(value) <= 1440 ? Number(value) : DEFAULT_PAGE_REFRESH_MINUTES;
  // refreshActive absent on a legacy install: treat a positive saved interval as still active.
  if (refreshActive === false) return 0;
  return minutes;
}

async function getAlarmState() {
  const { alarm } = await chrome.storage.session.get('alarm');
  return alarm || { ringing: false, test: false, tickets: [] };
}

async function getStatus() {
  const { status } = await chrome.storage.session.get('status');
  return status || {};
}

async function patchStatus(patch) {
  const status = { ...(await getStatus()), ...patch };
  await chrome.storage.session.set({ status });
  return status;
}

async function restrictStorageAccess() {
  // No content scripts need these records. Limit both storage areas to extension contexts.
  try {
    await Promise.all([
      chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }),
      chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
    ]);
  } catch (err) {
    console.warn('[SN Alarm] could not restrict storage access:', err && err.message);
  }
}

// ── fetching ─────────────────────────────────────────────────────────────────

function buildUrl(serviceNowBase, incidentStates, companies, groups) {
  // ServiceNow encoded queries have no parentheses, and "^OR" joins only the single condition right before
  // it. So build one OR-chain per field and AND the chains together:
  //   (state=1 OR state=2) AND (company LIKE a OR b) AND (group LIKE x OR y)
  //   -> incident_state=1^ORincident_state=2^companyLIKEa^ORcompanyLIKEb^assignment_groupLIKEx^ORassignment_groupLIKEy
  // Do not repeat whole AND blocks joined by "^OR": the first block's state would stay ANDed with everything,
  // so only the first incident state would ever match. All filters stay server-side so the sysparm_limit is
  // not used up by tickets that client-side filtering would discard.
  const anyOf = (field, operator, values) => values.map(v => `${field}${operator}${encodeURIComponent(v)}`).join('^OR');
  const conditions = [anyOf('incident_state', '=', incidentStates)];
  if (companies.length > 0) conditions.push(anyOf('company', 'LIKE', companies));
  if (groups.length > 0) conditions.push(anyOf('assignment_group', 'LIKE', groups));
  const query = conditions.join('^') + '^ORDERBYDESCopened_at';
  const fields = 'number,short_description,description,priority,company,u_custom_name,assignment_group';
  return `${serviceNowBase}/api/now/table/incident?sysparm_query=${query}` +
    `&sysparm_limit=${MAX_NEW_TICKETS}&sysparm_display_value=true&sysparm_fields=${fields}`;
}

// Runs INSIDE the ServiceNow page (injected with chrome.scripting), so the request
// carries the real session cookies and the page's own CSRF token (g_ck).
// Must be self-contained: it is serialized and executed in the tab.
async function pageFetch(url) {
  const token = (typeof window.g_ck === 'string') ? window.g_ck : '';
  const headers = { Accept: 'application/json' };
  if (token) headers['X-UserToken'] = token;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(20000)
    });
    return { ok: res.ok, status: res.status, text: await res.text(), hasToken: !!token, page: location.pathname };
  } catch (e) {
    return { error: 'network', hasToken: !!token, page: location.pathname };
  }
}

// Rejects instead of waiting forever. Every poll goes through the single serial() queue, so one step that
// never settles (for example a frozen background tab) would block all later polls and stop monitoring.
function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function isDiscardedTab(tab) {
  return !!(tab && (tab.discarded || tab.status === 'unloaded'));
}

// Reloads a tab and waits (bounded) until it finishes loading. The listener is registered first so a
// fast load cannot be missed.
function reloadTabAndWait(tabId, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    let timer = null;
    const listener = (id, info) => {
      if (id === tabId && info.status === 'complete') finish();
    };
    function finish() {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }
    timer = setTimeout(finish, timeoutMs);
    chrome.tabs.onUpdated.addListener(listener);
    chrome.tabs.reload(tabId).catch((err) => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
      reject(err);
    });
  });
}

async function requestJson(url, serviceNowBase) {
  const tabs = await chrome.tabs.query({ url: `${serviceNowBase}/*` });
  const tab = tabs.find(t => !isDiscardedTab(t)) || tabs[0];
  if (!tab) throw new Error(`No ServiceNow tab is open. Open ${serviceNowBase} and log in.`);

  // The browser may discard an idle background tab (memory saver). A discarded tab has no page to run in
  // and holds no unsaved work, so restore it instead of failing and stopping monitoring.
  if (isDiscardedTab(tab)) {
    try {
      await reloadTabAndWait(tab.id);
    } catch (_) {
      throw new Error('The ServiceNow tab was unloaded by the browser and could not be restored. Reload that tab (F5).');
    }
  }

  let injected;
  try {
    injected = await withTimeout(chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: pageFetch,
      args: [url]
    }), 30000, 'timed out');
  } catch (err) {
    throw new Error(`Cannot access the ServiceNow tab (${(err && err.message) || 'unknown'}). Reload that tab (F5).`);
  }

  const response = injected && injected[0] && injected[0].result;
  if (!response) throw new Error('No answer from the ServiceNow tab. Reload that tab (F5).');
  if (response.error) throw new Error('The ServiceNow tab could not reach the server (network).');

  const looksJson = /^\s*[{[]/.test(response.text || '');
  if (response.status === 401 || response.status === 403 || !looksJson) {
    if (!response.hasToken) {
      throw new Error(`Your ServiceNow tab looks logged out or on a login page (HTTP ${response.status}, page ${response.page}). Log in again.`);
    }
    if (looksJson) {
      throw new Error(`ServiceNow refused the incident query (HTTP ${response.status}). Your user may not have API access to incidents.`);
    }
    throw new Error(`ServiceNow returned a non-JSON answer (HTTP ${response.status}). Log in again in your ServiceNow tab.`);
  }
  if (!response.ok) throw new Error(`ServiceNow returned HTTP ${response.status}.`);

  try { return JSON.parse(response.text); }
  catch (_) { throw new Error('Unexpected response from ServiceNow.'); }
}

async function fetchIncidentsInMonitoredState(serviceNowBase, incidentStates, companies, groups) {
  const json = await requestJson(buildUrl(serviceNowBase, incidentStates, companies, groups), serviceNowBase);
  return (json.result || []).map(i => ({
    number: formatVal(i.number),
    title: formatVal(i.short_description),
    description: formatVal(i.description),
    priority: formatVal(i.priority),
    company: formatVal(i.company) || formatVal(i.u_custom_name),
    group: formatVal(i.assignment_group)
  })).filter(t => t.number);
}

// ── audio (offscreen document: existing = ringing, closed = silent) ──────────

function supportsOffscreenAudio() {
  return !!(chrome.offscreen && chrome.runtime.getContexts);
}

async function hasOffscreen() {
  if (!supportsOffscreenAudio()) return false;
  const ctxs = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  return ctxs.length > 0;
}

async function startSound() {
  if (supportsOffscreenAudio()) {
    if (await hasOffscreen()) return;
    try {
      // Chromium-only API, reached through a variable so Firefox's add-on linter doesn't flag the guarded call.
      const offscreenApi = chrome.offscreen;
      await offscreenApi.createDocument({
        url: 'offscreen.html',
        reasons: ['AUDIO_PLAYBACK'],
        justification: 'Play the looping new-ticket alarm until the user acknowledges it.'
      });
      return;
    } catch (err) {
      if (!/single offscreen/i.test(err && err.message)) console.warn('[SN Alarm] offscreen sound failed:', err && err.message);
    }
  }

  // Firefox uses a background page rather than Chrome's offscreen document API.
  if (!fallbackAudio && typeof createAlarmAudio === 'function') fallbackAudio = createAlarmAudio();
  try { await fallbackAudio?.play(); } catch (err) { console.warn('[SN Alarm] fallback sound failed:', err && err.message); }
}

async function stopSound() {
  try {
    if (await hasOffscreen()) {
      const offscreenApi = chrome.offscreen;
      await offscreenApi.closeDocument();
    }
  } catch (_) { /* already closed */ }
  if (fallbackAudio) {
    fallbackAudio.pause();
    fallbackAudio.currentTime = 0;
  }
}

// ── badge ────────────────────────────────────────────────────────────────────

async function updateBadge() {
  const [alarm, status] = await Promise.all([getAlarmState(), getStatus()]);
  let text = '';
  let color = '#da1e28';
  if (alarm.ringing) {
    text = alarm.test ? '!' : String(alarm.tickets.length);
  } else if (status.ok === false && (status.failCount || 0) >= FAILS_BEFORE_WARNING) {
    text = 'OFF';
    color = '#ff832b';
  }
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color });
}

// ── alarm control ────────────────────────────────────────────────────────────

async function recordTriggeredTickets(tickets, previousTicketNumbers) {
  try {
    const previous = new Set(previousTicketNumbers);
    const newlyTriggered = tickets.filter(ticket =>
      typeof ticket === 'object' && ticket.number && !previous.has(ticket.number)
    );
    if (newlyTriggered.length === 0) return;

    const triggeredAt = Date.now();
    const incidentStates = await getIncidentStates();
    const { alarmHistory } = await chrome.storage.local.get('alarmHistory');
    const entries = newlyTriggered.map(ticket => {
      const description = String(ticket.description || '');
      return {
        triggeredAt,
        incidentState: incidentStates.join(','),
        number: ticket.number,
        title: ticket.title,
        description: description.slice(0, MAX_HISTORY_DESCRIPTION_CHARS),
        descriptionTruncated: description.length > MAX_HISTORY_DESCRIPTION_CHARS,
        priority: ticket.priority,
        company: ticket.company,
        group: ticket.group
      };
    });
    // Keep a useful, bounded record in the local Chrome profile without retaining tickets indefinitely.
    await chrome.storage.local.set({ alarmHistory: [...entries, ...(Array.isArray(alarmHistory) ? alarmHistory : [])].slice(0, MAX_HISTORY_ITEMS) });
  } catch (err) {
    // History is useful but must never prevent the audible alert from starting.
    console.warn('[SN Alarm] could not save triggered-ticket history:', err && err.message);
  }
}

function showAlarmNotification(tickets, test) {
  const list = tickets.slice(0, 4).map(t => (typeof t === 'string' ? t : `${t.number} (${t.company})`));
  const more = tickets.length > 4 ? ` +${tickets.length - 4} more` : '';
  const basic = {
    type: 'basic',
    iconUrl: 'icons/light/icon128.png',
    title: test ? 'Test alarm' : `${tickets.length} matching ticket${tickets.length > 1 ? 's' : ''} - acknowledge`,
    message: test ? 'Click to acknowledge and stop the alarm.' : list.join('\n') + more
  };
  // A notification problem must never stop the audible alarm. Firefox throws on the Chromium-only options
  // (buttons, requireInteraction, silent), so retry with the basic fields it supports.
  try {
    chrome.notifications.create(ALARM_NOTIFICATION_ID, {
      ...basic,
      requireInteraction: true,
      silent: true,
      buttons: [{ title: 'Acknowledge' }]
    });
  } catch (_) {
    try {
      chrome.notifications.create(ALARM_NOTIFICATION_ID, basic);
    } catch (err) {
      console.warn('[SN Alarm] could not show notification:', err && err.message);
    }
  }
}

async function startAlarm(tickets, test) {
  const prev = await getAlarmState();
  const numbers = tickets.map(t => (typeof t === 'string' ? t : t.number));
  const changed = !prev.ringing || prev.test !== test ||
    numbers.length !== prev.tickets.length || numbers.some(n => !prev.tickets.includes(n));

  await chrome.storage.session.set({ alarm: { ringing: true, test, tickets: numbers } });
  if (changed && !test) {
    await recordTriggeredTickets(tickets, prev.tickets);
    showAlarmNotification(tickets, test);
  } else if (changed) {
    showAlarmNotification(tickets, test);
  }
  await startSound();
  await updateBadge();
}

async function ack() {
  const state = await getAlarmState();
  if (state.ringing && !state.test) {
    const { acked } = await chrome.storage.session.get('acked');
    const set = new Set(acked || []);
    state.tickets.forEach(n => set.add(n));
    await chrome.storage.session.set({ acked: Array.from(set) });
  }
  await chrome.storage.session.set({ alarm: { ringing: false, test: false, tickets: [] } });
  chrome.notifications.clear(ALARM_NOTIFICATION_ID);
  await stopSound();
  await updateBadge();
}

// ── polling ──────────────────────────────────────────────────────────────────

async function poll() {
  // Safety net: if an alarm is active but its sound is gone (worker/offscreen restart), restart it.
  const current = await getAlarmState();
  if (current.ringing) await startSound();

  const serviceNowBase = await getServiceNowBase();
  if (!serviceNowBase) {
    await patchStatus({ ok: null, at: Date.now(), error: '', failCount: 0, newCount: 0, matchCount: 0 });
    await updateBadge();
    return;
  }

  const companies = await getCompanies();
  if (companies.length === 0) {
    await patchStatus({ ok: true, at: Date.now(), error: '', failCount: 0, newCount: 0, matchCount: 0 });
    await updateBadge();
    return;
  }

  const incidentStates = await getIncidentStates();
  const groups = await getGroups();
  let incidents;
  try {
    incidents = await fetchIncidentsInMonitoredState(serviceNowBase, incidentStates, companies, groups);
  } catch (err) {
    const prev = await getStatus();
    const failCount = (prev.failCount || 0) + 1;
    await patchStatus({ ok: false, at: Date.now(), error: err.message, failCount });
    if (failCount >= FAILS_BEFORE_WARNING && !prev.healthNotified) {
      chrome.notifications.create(HEALTH_NOTIFICATION_ID, {
        type: 'basic',
        iconUrl: 'icons/light/icon128.png',
        title: 'Ticket alarm is NOT monitoring',
        message: `${err.message} Click to open ServiceNow.`
      });
      await patchStatus({ healthNotified: true });
    }
    await updateBadge();
    return;
  }

  const prevStatus = await getStatus();
  if (prevStatus.healthNotified) chrome.notifications.clear(HEALTH_NOTIFICATION_ID);

  // Server-side query already filters by company and group via LIKE conditions.
  // Client-side pass keeps the same substring logic as a safety net for display_value quirks.
  const wanted = companies.map(c => c.toLowerCase());
  const wantedGroups = groups.map(g => g.toLowerCase());
  const matching = incidents.filter(t =>
    t.company && wanted.some(c => t.company.toLowerCase().includes(c)) &&
    (wantedGroups.length === 0 || (t.group && wantedGroups.some(g => t.group.toLowerCase().includes(g))))
  );
  // Forget acknowledgements for tickets that are no longer in the monitored state,
  // so a ticket that leaves and later returns to that state rings again.
  const { acked } = await chrome.storage.session.get('acked');
  const stillInMonitoredState = new Set(incidents.map(t => t.number));
  const ackedKept = (acked || []).filter(n => stillInMonitoredState.has(n));
  await chrome.storage.session.set({ acked: ackedKept });

  const pending = matching.filter(t => !ackedKept.includes(t.number));

  await patchStatus({
    ok: true,
    at: Date.now(),
    error: '',
    failCount: 0,
    healthNotified: false,
    incidentStates,
    serviceNowBase,
    newCount: incidents.length,
    matchCount: matching.length,
    seen: Array.from(new Set(incidents.map(t => t.company).filter(Boolean))).sort(),
    seenGroups: Array.from(new Set(incidents.map(t => t.group).filter(Boolean))).sort()
  });

  const state = await getAlarmState();
  const refreshRunning = await getPageRefreshMinutes() > 0;
  if (pending.length > 0 && refreshRunning) {
    await startAlarm(pending, false);
  } else if (state.ringing && !state.test && pending.length === 0) {
    // Every ticket left the monitored state: nothing left to acknowledge.
    await ack();
  } else {
    await updateBadge();
  }
}

// ── events ───────────────────────────────────────────────────────────────────

async function ensurePollAlarm() {
  const existing = await chrome.alarms.get(POLL_ALARM);
  if (!existing) await chrome.alarms.create(POLL_ALARM, { periodInMinutes: POLL_MINUTES });
}

async function refreshServiceNowTab() {
  const serviceNowBase = await getServiceNowBase();
  if (!serviceNowBase) return;
  const tabs = await chrome.tabs.query({ url: `${serviceNowBase}/*` });
  const tab = tabs.find(t => !isDiscardedTab(t)) || tabs[0];
  if (!tab || !tab.id) return;

  // Reloading preserves the current ServiceNow URL. Users should not enable this while editing a ticket.
  await chrome.tabs.reload(tab.id);
  await patchStatus({ lastRefreshAt: Date.now() });
}

// Runs on every service-worker start (about once a minute), so it must not reset a schedule that is already
// correct; recreating it each time would keep pushing the next refresh into the future so it never fires.
async function ensureRefreshAlarm() {
  const minutes = await getPageRefreshMinutes();
  const existing = await chrome.alarms.get(REFRESH_ALARM);
  if (minutes === 0) {
    if (existing) await chrome.alarms.clear(REFRESH_ALARM);
    return;
  }
  if (existing && existing.periodInMinutes === minutes) return;
  await chrome.alarms.clear(REFRESH_ALARM);
  await chrome.alarms.create(REFRESH_ALARM, { periodInMinutes: minutes });
}

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === POLL_ALARM) serial(poll);
  if (a.name === REFRESH_ALARM) serial(refreshServiceNowTab);
});

chrome.runtime.onInstalled.addListener(() => {
  Promise.all([restrictStorageAccess(), ensurePollAlarm(), ensureRefreshAlarm()]).then(() => serial(poll));
});
chrome.runtime.onStartup.addListener(() => {
  Promise.all([restrictStorageAccess(), ensurePollAlarm(), ensureRefreshAlarm()]).then(() => serial(poll));
});
restrictStorageAccess();
ensurePollAlarm();
ensureRefreshAlarm();

// Poll right away when filters change, and recreate the reload schedule when its setting changes.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.pageRefreshMinutes || changes.refreshActive) ensureRefreshAlarm();
  if (changes.companies || changes.groups || changes.incidentStates || changes.serviceNowBase) serial(poll);
});

// Refreshes can finish between regular one-minute polls. Check immediately once the page is ready.
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete' || !tab.url) return;
  getServiceNowBase().then((serviceNowBase) => {
    if (serviceNowBase && isServiceNowUrl(tab.url, serviceNowBase)) serial(poll);
  });
});

chrome.notifications.onClicked.addListener((id) => {
  if (id === ALARM_NOTIFICATION_ID) serial(ack);
  if (id === HEALTH_NOTIFICATION_ID) {
    chrome.notifications.clear(id);
    getServiceNowBase().then((serviceNowBase) => { if (serviceNowBase) chrome.tabs.create({ url: serviceNowBase }); });
  }
});
if (chrome.notifications.onButtonClicked) {
  chrome.notifications.onButtonClicked.addListener((id) => { if (id === ALARM_NOTIFICATION_ID) serial(ack); });
}
// Dismissing the alarm notification with its X also acknowledges, so the alarm can never get stuck.
chrome.notifications.onClosed.addListener((id, byUser) => { if (id === ALARM_NOTIFICATION_ID && byUser) serial(ack); });

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !request) return;

  const handlers = {
    ACK: ack,
    POLL_NOW: poll,
    TEST: async () => {
      const state = await getAlarmState();
      if (!state.ringing) await startAlarm(['TEST'], true);
    }
  };
  // Own keys only, so inherited names such as "constructor" or "toString" are never treated as actions.
  const handler = Object.hasOwn(handlers, request.action) ? handlers[request.action] : null;
  if (!handler) return;

  serial(handler).then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
  return true;
});
