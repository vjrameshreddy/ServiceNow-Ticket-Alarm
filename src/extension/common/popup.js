const $ = (id) => document.getElementById(id);

const DEFAULT_GROUPS = ['Application Visibility Segmentation'];
const DEFAULT_INCIDENT_STATES = ['1'];
const DEFAULT_SN_BASE = '';
const DEFAULT_REFRESH_MINUTES = 30;
let serviceNowUrlEditing = false;
let stateEditing = false;
let refreshEditing = false;
const REFRESH_ALARM = 'sn_refresh';
let refreshCountdownTimer = null;

// ── Tab switching ─────────────────────────────────────────────────────────────
// Switching tabs only toggles CSS classes — no storage access, no re-render.
function switchTab(name) {
  ['settings', 'history'].forEach(t => {
    $('tab-' + t).classList.toggle('active', t === name);
    $('tabBtn' + t.charAt(0).toUpperCase() + t.slice(1)).classList.toggle('active', t === name);
  });
  // Always scroll the newly activated tab back to the top.
  const panel = $('tab-' + name);
  if (panel) panel.scrollTop = 0;
}

// A corrupt stored list must not break rendering, so non-string entries are dropped.
function onlyStrings(list) {
  return list.filter(v => typeof v === 'string' && v.trim() !== '');
}

async function getCompanies() {
  const { companies } = await chrome.storage.local.get('companies');
  return Array.isArray(companies) ? onlyStrings(companies) : [];
}

function normalizeServiceNowBase(value) {
  try {
    const url = new URL(String(value || '').trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || (url.pathname && url.pathname !== '/')) return null;
    return url.origin;
  } catch (_) {
    return null;
  }
}

async function getServiceNowBase() {
  const { serviceNowBase } = await chrome.storage.local.get('serviceNowBase');
  return normalizeServiceNowBase(serviceNowBase) || DEFAULT_SN_BASE;
}

async function getGroups() {
  const { groups } = await chrome.storage.local.get('groups');
  return Array.isArray(groups) ? onlyStrings(groups) : DEFAULT_GROUPS;
}

async function getIncidentStates() {
  const { incidentStates, incidentState } = await chrome.storage.local.get(['incidentStates', 'incidentState']);
  if (Array.isArray(incidentStates)) {
    const valid = incidentStates.filter(s => typeof s === 'string' && /^\d{1,10}$/.test(s.trim())).map(s => s.trim());
    return valid.length > 0 ? valid : DEFAULT_INCIDENT_STATES;
  }
  const legacy = String(incidentState ?? '').trim();
  return /^\d{1,10}$/.test(legacy) ? [legacy] : DEFAULT_INCIDENT_STATES;
}

async function getAlarmHistory() {
  const { alarmHistory } = await chrome.storage.local.get('alarmHistory');
  return Array.isArray(alarmHistory) ? alarmHistory.filter(e => e && typeof e === 'object') : [];
}

async function getRefreshInterval() {
  const { pageRefreshMinutes } = await chrome.storage.local.get('pageRefreshMinutes');
  const value = String(pageRefreshMinutes ?? '').trim();
  return /^\d{1,4}$/.test(value) && Number(value) > 0 && Number(value) <= 1440 ? Number(value) : DEFAULT_REFRESH_MINUTES;
}

async function isRefreshActive() {
  const { refreshActive, pageRefreshMinutes } = await chrome.storage.local.get(['refreshActive', 'pageRefreshMinutes']);
  if (refreshActive === false) return false;
  if (refreshActive === true) return true;
  // Legacy install: if a positive interval was saved, treat it as active.
  const value = String(pageRefreshMinutes ?? '').trim();
  return /^\d{1,4}$/.test(value) && Number(value) > 0 && Number(value) <= 1440;
}

async function renderRefreshCountdown(refreshMinutes) {
  if (refreshCountdownTimer !== null) {
    clearInterval(refreshCountdownTimer);
    refreshCountdownTimer = null;
  }

  const el = $('refreshCountdown');
  if (refreshMinutes === 0) {
    el.textContent = 'Automatic refresh is disabled.';
    return;
  }

  const alarm = await chrome.alarms.get(REFRESH_ALARM);
  // Overlapping renders can both pass the first clear while awaiting; clear again so no timer leaks.
  if (refreshCountdownTimer !== null) {
    clearInterval(refreshCountdownTimer);
    refreshCountdownTimer = null;
  }
  if (!alarm || !Number.isFinite(alarm.scheduledTime)) {
    el.textContent = 'Automatic refresh is enabled; waiting for its schedule.';
    return;
  }

  const scheduledTime = alarm.scheduledTime;
  const update = () => {
    const remainingMs = Math.max(0, scheduledTime - Date.now());
    const remainingSeconds = Math.ceil(remainingMs / 1000);
    if (remainingSeconds === 0) {
      el.textContent = 'ServiceNow page refresh is due.';
      return;
    }
    const hours = Math.floor(remainingSeconds / 3600);
    const minutes = Math.floor((remainingSeconds % 3600) / 60);
    const seconds = remainingSeconds % 60;
    const time = hours > 0
      ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
      : `${minutes}:${String(seconds).padStart(2, '0')}`;
    el.textContent = `Next ServiceNow page refresh in ${time}.`;
  };

  update();
  refreshCountdownTimer = setInterval(update, 1000);
}

function renderHistoryCount(count) {
  const el = $('historyCount');
  el.textContent = count === 0 ? '' : `${count} ${count === 1 ? 'entry' : 'entries'}`;
  // Update tab label badge
  const badge = count > 0 ? ` (${count})` : '';
  $('tabBtnHistory').textContent = `\uD83D\uDD50 History${badge}`;
}

function renderHistory(entries) {
  const list = $('historyList');
  list.textContent = '';
  entries.forEach((entry) => {
    const item = document.createElement('li');
    const title = document.createElement('div');
    title.textContent = `${entry.number || 'Unknown ticket'} \u2014 ${entry.title || 'No short description'}`;
    const meta = document.createElement('div');
    meta.className = 'history-meta';
    const details = [
      `Triggered: ${entry.triggeredAt ? new Date(entry.triggeredAt).toLocaleString() : 'Unknown time'}`,
      `State: ${entry.incidentState || DEFAULT_INCIDENT_STATES[0]}`,
      entry.company && `Company: ${entry.company}`,
      entry.group && `Group: ${entry.group}`,
      entry.priority && `Priority: ${entry.priority}`
    ].filter(Boolean);
    meta.textContent = details.join(' | ');
    item.append(title, meta);
    if (entry.description) {
      const description = document.createElement('div');
      description.className = 'history-description';
      description.textContent = entry.description;
      item.append(description);
      if (entry.descriptionTruncated) {
        const note = document.createElement('div');
        note.className = 'history-meta';
        note.textContent = 'Description stored up to 4,000 characters.';
        item.append(note);
      }
    }
    list.append(item);
  });
  $('historyEmpty').style.display = entries.length === 0 ? 'block' : 'none';
  renderHistoryCount(entries.length);
}

// ── Export helpers ────────────────────────────────────────────────────────────

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  // Revoke after the browser has had time to initiate the download.
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Serialise one cell value for CSV: primitives become strings, objects/arrays
// become JSON-stringified text, so no nested data is lost.
function csvCell(v) {
  let s;
  if (v === null || v === undefined) {
    s = '';
  } else if (typeof v === 'object') {
    s = JSON.stringify(v);
  } else {
    s = String(v);
  }
  // RFC-4180: wrap in double-quotes and escape internal double-quotes.
  return '"' + s.replace(/"/g, '""') + '"';
}

async function exportHistoryCsv() {
  const entries = await getAlarmHistory();
  if (entries.length === 0) {
    $('status').className = '';
    $('status').textContent = 'No history entries to export.';
    return;
  }
  // Preferred column order — human-readable timestamp first, description last so it
  // is easy to read in a spreadsheet. Any extra fields are appended after these.
  const preferredKeys = ['triggeredAt', 'triggeredAtISO', 'number', 'title', 'incidentState',
    'company', 'group', 'priority', 'descriptionTruncated', 'description'];
  // Build the union of all keys present across every record.
  const keySet = new Set();
  entries.forEach(e => Object.keys(e).forEach(k => keySet.add(k)));
  // Start with preferred keys that actually exist, then append any extras.
  const allKeys = preferredKeys.filter(k => keySet.has(k) || k === 'triggeredAtISO');
  keySet.forEach(k => { if (!allKeys.includes(k)) allKeys.push(k); });
  const header = allKeys.map(csvCell).join(',');
  const rows = entries.map(e => allKeys.map(k => {
    // Synthesise a human-readable ISO timestamp from the stored epoch.
    if (k === 'triggeredAtISO') return csvCell(e.triggeredAt ? new Date(e.triggeredAt).toISOString() : '');
    return csvCell(e[k]);
  }).join(','));
  const csv = [header, ...rows].join('\r\n');
  // UTF-8 BOM so Excel opens the file without an encoding conversion dialog.
  triggerDownload(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }), 'sn-alarm-history.csv');
}

async function exportHistoryJson() {
  const entries = await getAlarmHistory();
  if (entries.length === 0) {
    $('status').className = '';
    $('status').textContent = 'No history entries to export.';
    return;
  }
  // Export the complete stored records, unmodified.
  const json = JSON.stringify(entries, null, 2);
  triggerDownload(new Blob([json], { type: 'application/json' }), 'sn-alarm-history.json');
}

// Renders a removable list (built with textContent, never parsed as HTML).
function renderList(listId, items, onRemove) {
  const list = $(listId);
  list.textContent = '';
  items.forEach((name) => {
    const li = document.createElement('li');
    const span = document.createElement('span');
    span.textContent = name;
    const rm = document.createElement('button');
    rm.textContent = '\u00d7';
    rm.title = 'Remove';
    rm.addEventListener('click', () => onRemove(name));
    li.append(span, rm);
    list.append(li);
  });
}

function renderSuggestions(id, values) {
  const el = $(id);
  el.textContent = '';
  (values || []).forEach((v) => {
    const o = document.createElement('option');
    o.value = v;
    el.append(o);
  });
}

async function renderRefreshToggle() {
  const alarm = await chrome.alarms.get(REFRESH_ALARM);
  const running = !!(alarm && Number.isFinite(alarm.scheduledTime));
  const btn = $('toggleRefreshBtn');
  const statusEl = $('refreshStatus');
  btn.textContent = running ? 'Stop' : 'Start';
  btn.className = running ? 'small refresh-stop' : 'small refresh-start';
  statusEl.textContent = running ? 'Running' : 'Stopped';
}

async function render() {
  const [companies, groups, incidentStates, alarmHistory, serviceNowBase] = await Promise.all([getCompanies(), getGroups(), getIncidentStates(), getAlarmHistory(), getServiceNowBase()]);
  const { status, alarm } = await chrome.storage.session.get(['status', 'alarm']);
  const st = status || {};

  renderList('list', companies, async (name) => {
    await chrome.storage.local.set({ companies: (await getCompanies()).filter(c => c !== name) });
  });
  renderList('groupList', groups, async (name) => {
    await chrome.storage.local.set({ groups: (await getGroups()).filter(g => g !== name) });
  });
  renderSuggestions('seen', st.seen);
  renderSuggestions('seenGroups', st.seenGroups);
  // Session status changes every poll and re-renders; never overwrite what the user is typing.
  if (!serviceNowUrlEditing) $('serviceNowUrlInput').value = serviceNowBase;
  $('serviceNowUrlInput').disabled = !serviceNowUrlEditing;
  $('saveServiceNowUrlBtn').textContent = serviceNowUrlEditing ? 'Apply URL' : 'Edit URL';
  if (!stateEditing) $('stateInput').value = incidentStates.join(', ');
  $('stateInput').disabled = !stateEditing;
  $('saveStateBtn').textContent = stateEditing ? 'Save' : 'Edit';
  const interval = await getRefreshInterval();
  if (!refreshEditing) $('refreshInput').value = interval;
  $('refreshInput').disabled = !refreshEditing;
  $('saveRefreshBtn').textContent = refreshEditing ? 'Save' : 'Edit';
  await renderRefreshToggle();
  // renderRefreshCountdown reads the alarm internally via chrome.alarms.get(REFRESH_ALARM).
  renderRefreshCountdown(await isRefreshActive() ? interval : 0);
  renderHistory(alarmHistory); // also calls renderHistoryCount

  // Status line
  const el = $('status');
  const stateDisplay = (st.incidentStates && st.incidentStates.join(', ')) || incidentStates.join(', ');
  if (!serviceNowBase) {
    el.className = '';
    el.textContent = 'Click Edit URL and configure your ServiceNow instance to start monitoring.';
  } else if (companies.length === 0) {
    el.className = '';
    el.textContent = 'Add at least one company to start monitoring.';
  } else if (st.ok === false) {
    el.className = 'bad';
    el.textContent = `Not monitoring: ${st.error}`;
  } else if (st.at) {
    el.className = 'ok';
    el.textContent = `Monitoring OK. Last check ${new Date(st.at).toLocaleTimeString()} - ` +
      `${st.newCount} in state ${stateDisplay}, ${st.matchCount} for your companies/groups on ${st.serviceNowBase || serviceNowBase}.`;
  } else {
    el.className = '';
    el.textContent = 'Waiting for first check...';
  }

  // Ringing banner
  const ringing = !!(alarm && alarm.ringing);
  $('ring').style.display = ringing ? 'block' : 'none';
  if (ringing) {
    $('ringText').textContent = alarm.test ? 'Test alarm ringing' : `Matching tickets: ${alarm.tickets.join(', ')}`;
  }
}

async function addCompany() {
  const value = $('companyInput').value.trim().slice(0, 100);
  if (!value) return;
  const companies = await getCompanies();
  if (!companies.some(c => c.toLowerCase() === value.toLowerCase())) {
    await chrome.storage.local.set({ companies: [...companies, value] });
  }
  $('companyInput').value = '';
}

async function saveServiceNowBase() {
  if (!serviceNowUrlEditing) {
    serviceNowUrlEditing = true;
    $('serviceNowUrlInput').disabled = false;
    $('saveServiceNowUrlBtn').textContent = 'Apply URL';
    $('serviceNowUrlInput').focus();
    return;
  }

  const serviceNowBase = normalizeServiceNowBase($('serviceNowUrlInput').value);
  if (!serviceNowBase) {
    $('status').className = 'bad';
    $('status').textContent = 'Enter a valid HTTPS ServiceNow base URL, for example https://instance.service-now.com.';
    return;
  }
  const originPattern = `${serviceNowBase}/*`;
  let granted = false;
  try {
    granted = await chrome.permissions.request({ origins: [originPattern] });
  } catch (err) {
    $('status').className = 'bad';
    $('status').textContent = `Cannot request permission for ${serviceNowBase}: ${(err && err.message) || 'unknown error'}.`;
    return;
  }
  if (!granted) {
    $('status').className = 'bad';
    $('status').textContent = `Permission was not granted for ${serviceNowBase}.`;
    return;
  }
  const previous = await getServiceNowBase();
  await chrome.storage.local.set({ serviceNowBase });
  serviceNowUrlEditing = false;
  // An unchanged URL fires no storage event, so re-render explicitly to lock the field again.
  await render();
  if (previous && previous !== serviceNowBase) {
    chrome.permissions.remove({ origins: [`${previous}/*`] }).catch(() => {});
  }
}

async function saveIncidentStates() {
  if (!stateEditing) {
    stateEditing = true;
    $('stateInput').disabled = false;
    $('saveStateBtn').textContent = 'Save';
    $('stateInput').focus();
    return;
  }
  const raw = $('stateInput').value;
  const parts = raw.split(',').map(s => s.trim()).filter(s => s !== '');
  if (parts.length === 0) {
    $('status').className = 'bad';
    $('status').textContent = 'Enter at least one numeric ServiceNow incident state value (for example, 1 for New).';
    return;
  }
  for (const part of parts) {
    if (!/^\d{1,10}$/.test(part)) {
      $('status').className = 'bad';
      $('status').textContent = `"${part}" is not a valid state value. Each value must be a number (for example: 1, 2, 3).`;
      return;
    }
  }
  stateEditing = false;
  await chrome.storage.local.set({ incidentStates: parts });
  // An unchanged value fires no storage event, so re-render explicitly to lock the field again.
  await render();
}

async function saveRefreshInterval() {
  if (!refreshEditing) {
    refreshEditing = true;
    $('refreshInput').disabled = false;
    $('saveRefreshBtn').textContent = 'Save';
    $('refreshInput').focus();
    return;
  }
  const value = $('refreshInput').value.trim();
  if (!/^\d{1,4}$/.test(value) || Number(value) > 1440) {
    $('status').className = 'bad';
    $('status').textContent = 'Enter a whole number from 0 to 1440 minutes. Use 0 to disable page refreshes.';
    return;
  }
  refreshEditing = false;
  await chrome.storage.local.set({ pageRefreshMinutes: Number(value) });
  // An unchanged value fires no storage event, so re-render explicitly to lock the field again.
  await render();
}

async function startRefresh() {
  const interval = await getRefreshInterval();
  const saveInterval = interval > 0 ? interval : DEFAULT_REFRESH_MINUTES;
  await chrome.storage.local.set({ pageRefreshMinutes: saveInterval, refreshActive: true });
}

async function stopRefresh() {
  await chrome.storage.local.set({ refreshActive: false });
}

async function addGroup() {
  const value = $('groupInput').value.trim().slice(0, 100);
  if (!value) return;
  const groups = await getGroups();
  if (!groups.some(g => g.toLowerCase() === value.toLowerCase())) {
    await chrome.storage.local.set({ groups: [...groups, value] });
  }
  $('groupInput').value = '';
}

$('tabBtnSettings').addEventListener('click', () => switchTab('settings'));
$('tabBtnHistory').addEventListener('click', () => switchTab('history'));
$('addBtn').addEventListener('click', addCompany);
$('companyInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addCompany(); });
$('saveServiceNowUrlBtn').addEventListener('click', saveServiceNowBase);
$('serviceNowUrlInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveServiceNowBase(); });
$('saveStateBtn').addEventListener('click', saveIncidentStates);
$('stateInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveIncidentStates(); });
$('saveRefreshBtn').addEventListener('click', saveRefreshInterval);
$('refreshInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveRefreshInterval(); });
$('toggleRefreshBtn').addEventListener('click', async () => {
  const alarm = await chrome.alarms.get(REFRESH_ALARM);
  if (alarm && Number.isFinite(alarm.scheduledTime)) {
    await stopRefresh();
  } else {
    await startRefresh();
  }
});
$('addGroupBtn').addEventListener('click', addGroup);
$('clearHistoryBtn').addEventListener('click', () => chrome.storage.local.set({ alarmHistory: [] }));
$('exportCsvBtn').addEventListener('click', exportHistoryCsv);
$('exportJsonBtn').addEventListener('click', exportHistoryJson);
$('groupInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addGroup(); });
$('ackBtn').addEventListener('click', () => chrome.runtime.sendMessage({ action: 'ACK' }));
$('testBtn').addEventListener('click', () => chrome.runtime.sendMessage({ action: 'TEST' }));
$('checkBtn').addEventListener('click', () => chrome.runtime.sendMessage({ action: 'POLL_NOW' }));

chrome.storage.onChanged.addListener(render);
render();
