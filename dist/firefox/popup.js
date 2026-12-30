const $ = (id) => document.getElementById(id);

const DEFAULT_GROUPS = [];
const DEFAULT_INCIDENT_STATES = ['1'];
const DEFAULT_SN_BASE = '';
const DEFAULT_REFRESH_MINUTES = 30;
let serviceNowUrlEditing = false;
let refreshEditing = false;
const REFRESH_ALARM = 'sn_refresh';
let refreshCountdownTimer = null;

// ── Tab switching ─────────────────────────────────────────────────────────────
function switchTab(name) {
  ['settings', 'history'].forEach(t => {
    $('tab-' + t).classList.toggle('active', t === name);
    $('tabBtn' + t.charAt(0).toUpperCase() + t.slice(1)).classList.toggle('active', t === name);
  });
  const panel = $('tab-' + name);
  if (panel) panel.scrollTop = 0;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
// "^" separates conditions in a ServiceNow encoded query, so a filter value containing it would inject extra
// conditions into the query. Such values are rejected on entry and ignored when read.
function onlyStrings(list) {
  return list.filter(v => typeof v === 'string' && v.trim() !== '' && !v.includes('^'));
}

async function getCompanies() {
  const { companies } = await chrome.storage.local.get('companies');
  return Array.isArray(companies) ? onlyStrings(companies) : [];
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
  const value = String(pageRefreshMinutes ?? '').trim();
  return /^\d{1,4}$/.test(value) && Number(value) > 0 && Number(value) <= 1440;
}

// ── Refresh countdown ─────────────────────────────────────────────────────────
async function renderRefreshCountdown(refreshMinutes) {
  if (refreshCountdownTimer !== null) {
    clearInterval(refreshCountdownTimer);
    refreshCountdownTimer = null;
  }
  const el = $('refreshCountdown');
  if (refreshMinutes === 0) {
    el.textContent = '';
    return;
  }
  const alarm = await chrome.alarms.get(REFRESH_ALARM);
  if (refreshCountdownTimer !== null) { clearInterval(refreshCountdownTimer); refreshCountdownTimer = null; }
  if (!alarm || !Number.isFinite(alarm.scheduledTime)) {
    el.textContent = 'Waiting for schedule…';
    return;
  }
  const scheduledTime = alarm.scheduledTime;
  const update = () => {
    const remainingMs = Math.max(0, scheduledTime - Date.now());
    const remainingSeconds = Math.ceil(remainingMs / 1000);
    if (remainingSeconds === 0) { el.textContent = 'Refresh due…'; return; }
    const hours = Math.floor(remainingSeconds / 3600);
    const minutes = Math.floor((remainingSeconds % 3600) / 60);
    const seconds = remainingSeconds % 60;
    const time = hours > 0
      ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
      : `${minutes}:${String(seconds).padStart(2, '0')}`;
    el.textContent = `Next refresh in ${time}`;
  };
  update();
  refreshCountdownTimer = setInterval(update, 1000);
}

// ── Progress bar ──────────────────────────────────────────────────────────────
async function renderProgressBar() {
  const alarm = await chrome.alarms.get(REFRESH_ALARM);
  const bar = $('progressBar');
  if (!alarm || !Number.isFinite(alarm.scheduledTime)) { bar.style.width = '0%'; return; }
  const intervalMs = (await getRefreshInterval()) * 60 * 1000;
  const remaining = Math.max(0, alarm.scheduledTime - Date.now());
  const pct = intervalMs > 0 ? Math.round((1 - remaining / intervalMs) * 100) : 0;
  bar.style.width = pct + '%';
}

// ── Priority badge helper ─────────────────────────────────────────────────────
function priorityClass(priority) {
  if (!priority) return 'p-other';
  const p = String(priority).toLowerCase();
  if (p.startsWith('p1') || p.includes('critical') || p === '1') return 'p1';
  if (p.startsWith('p2') || p.includes('high') || p === '2') return 'p2';
  if (p.startsWith('p3') || p.includes('medium') || p === '3') return 'p3';
  if (p.startsWith('p4') || p.includes('low') || p === '4') return 'p4';
  return 'p-other';
}

// ── Render chip rows ──────────────────────────────────────────────────────────
function renderChips(containerId, items, onRemove, extraClass) {
  const container = $(containerId);
  container.textContent = '';
  items.forEach(name => {
    const chip = document.createElement('span');
    chip.className = 'chip' + (extraClass ? ' ' + extraClass : '');
    const label = document.createElement('span');
    label.textContent = name;
    const rm = document.createElement('button');
    rm.className = 'chip-remove';
    rm.textContent = '×';
    rm.title = 'Remove';
    rm.addEventListener('click', () => onRemove(name));
    chip.append(label, rm);
    container.append(chip);
  });
}

function renderSuggestions(id, values) {
  const el = $(id);
  el.textContent = '';
  (values || []).forEach(v => {
    const o = document.createElement('option');
    o.value = v;
    el.append(o);
  });
}

// ── Render history ────────────────────────────────────────────────────────────
let historySearchQuery = '';

function renderHistory(entries) {
  const list = $('historyList');
  list.textContent = '';

  const q = historySearchQuery.toLowerCase().trim();
  const filtered = q ? entries.filter(e =>
    (e.number || '').toLowerCase().includes(q) ||
    (e.title || '').toLowerCase().includes(q) ||
    (e.company || '').toLowerCase().includes(q) ||
    (e.group || '').toLowerCase().includes(q) ||
    (e.description || '').toLowerCase().includes(q)
  ) : entries;

  filtered.forEach(entry => {
    const card = document.createElement('div');
    card.className = 'h-card';

    // Card head: number + ext link + priority + time
    const head = document.createElement('div');
    head.className = 'h-card-head';

    const numWrap = document.createElement('div');
    numWrap.className = 'h-card-num';
    const numText = document.createElement('span');
    numText.textContent = entry.number || 'Unknown';
    numWrap.append(numText);

    // External link button — opens incident in ServiceNow
    const extBtn = document.createElement('button');
    extBtn.className = 'h-ext-link';
    extBtn.title = 'Open in ServiceNow';
    extBtn.textContent = '↗';
    extBtn.addEventListener('click', async () => {
      const base = await getServiceNowBase();
      if (base && entry.number) {
        chrome.tabs.create({ url: `${base}/nav_to.do?uri=incident.do?sysparm_query=number=${encodeURIComponent(entry.number)}` });
      }
    });
    numWrap.append(extBtn);
    head.append(numWrap);

    const pBadge = document.createElement('span');
    pBadge.className = 'h-priority ' + priorityClass(entry.priority);
    pBadge.textContent = entry.priority || 'Unknown priority';
    head.append(pBadge);

    const time = document.createElement('span');
    time.className = 'h-time';
    time.textContent = entry.triggeredAt ? new Date(entry.triggeredAt).toLocaleString() : '';
    head.append(time);
    card.append(head);

    // Title
    const title = document.createElement('div');
    title.className = 'h-title';
    title.textContent = entry.title || 'No short description';
    card.append(title);

    // Tag row
    const tags = document.createElement('div');
    tags.className = 'h-tags';
    [
      entry.company && `Company: ${entry.company}`,
      entry.group && `Group: ${entry.group}`,
      entry.incidentState && `State: ${entry.incidentState}`
    ].filter(Boolean).forEach(text => {
      const tag = document.createElement('span');
      tag.className = 'h-tag';
      tag.textContent = text;
      tags.append(tag);
    });
    card.append(tags);

    // Description (always shown if present)
    if (entry.description) {
      const desc = document.createElement('div');
      desc.className = 'h-desc';
      desc.textContent = entry.description;
      card.append(desc);
      if (entry.descriptionTruncated) {
        const note = document.createElement('div');
        note.className = 'h-desc';
        note.style.color = '#8d8d8d';
        note.style.fontSize = '10px';
        note.textContent = 'Description stored up to 4,000 characters.';
        card.append(note);
      }
    }

    // Expand/collapse button — always visible at the bottom of every card
    const expandedContent = document.createElement('div');
    expandedContent.className = 'h-expanded-content';
    const metaLines = [
      `Triggered: ${entry.triggeredAt ? new Date(entry.triggeredAt).toISOString() : 'Unknown'}`,
      `State: ${entry.incidentState || '—'}`,
      `Company: ${entry.company || '—'}`,
      `Group: ${entry.group || '—'}`,
      `Priority: ${entry.priority || '—'}`
    ];
    expandedContent.textContent = metaLines.join('\n');
    const expandBtn = document.createElement('button');
    expandBtn.className = 'h-expand-btn';
    expandBtn.textContent = '▼ Show details';
    expandBtn.addEventListener('click', () => {
      const expanded = card.classList.toggle('expanded');
      expandBtn.textContent = expanded ? '▲ Hide details' : '▼ Show details';
    });
    // expandedContent hidden by CSS; expandBtn always visible at card bottom
    card.append(expandedContent, expandBtn);

    list.append(card);
  });

  const empty = $('historyEmpty');
  empty.style.display = filtered.length === 0 ? 'block' : 'none';

  // Update badge and count
  const badge = $('historyBadge');
  const count = entries.length;
  badge.textContent = count;
  badge.style.display = count > 0 ? 'inline-flex' : 'none';
  $('historyCount').textContent = count === 0 ? '' : `${filtered.length === count ? count : filtered.length + ' of ' + count} ${count === 1 ? 'entry' : 'entries'}`;

  // Update tab label badge text
  $('tabBtnHistory').childNodes.forEach(n => { if (n.nodeType === 3) n.textContent = '🕐 History '; });
}

// ── Info bar ──────────────────────────────────────────────────────────────────
async function renderInfoBar(st, serviceNowBase, incidentStates) {
  const el = $('infoBarText');
  const pill = $('monitoringPill');
  const pillText = $('monitoringPillText');
  if (!serviceNowBase) {
    el.textContent = 'Configure your ServiceNow instance to start monitoring.';
    pill.className = 'pill-status bad';
    pillText.textContent = 'Not configured';
    return;
  }
  if (st.ok === false) {
    el.textContent = `Error: ${st.error}`;
    pill.className = 'pill-status bad';
    pillText.textContent = 'Error';
    return;
  }
  pill.className = 'pill-status';
  pillText.textContent = 'Monitoring Active';
  const stateDisplay = (st.incidentStates && st.incidentStates.join(', ')) || incidentStates.join(', ');
  if (st.at) {
    const time = new Date(st.at).toLocaleTimeString();
    el.textContent = `Last check: ${time} • ${st.newCount ?? 0} active alerts • ${st.matchCount ?? 0} matched`;
    await renderProgressBar();
  } else {
    el.textContent = 'Waiting for first check…';
    $('progressBar').style.width = '0%';
  }
}

// ── Main render ───────────────────────────────────────────────────────────────
async function render() {
  const [companies, groups, incidentStates, alarmHistory, serviceNowBase] = await Promise.all([
    getCompanies(), getGroups(), getIncidentStates(), getAlarmHistory(), getServiceNowBase()
  ]);
  const { status, alarm } = await chrome.storage.session.get(['status', 'alarm']);
  const st = status || {};

  // Info bar + monitoring pill
  await renderInfoBar(st, serviceNowBase, incidentStates);

  // Chips
  renderChips('list', companies, async name => {
    await chrome.storage.local.set({ companies: (await getCompanies()).filter(c => c !== name) });
  });
  renderChips('groupList', groups, async name => {
    await chrome.storage.local.set({ groups: (await getGroups()).filter(g => g !== name) });
  }, null);
  renderChips('stateChips', incidentStates, async name => {
    const updated = (await getIncidentStates()).filter(s => s !== name);
    await chrome.storage.local.set({ incidentStates: updated.length > 0 ? updated : DEFAULT_INCIDENT_STATES });
  }, 'state-chip');

  renderSuggestions('seen', st.seen);
  renderSuggestions('seenGroups', st.seenGroups);

  // URL field
  if (!serviceNowUrlEditing) $('serviceNowUrlInput').value = serviceNowBase;
  $('serviceNowUrlInput').disabled = !serviceNowUrlEditing;
  $('saveServiceNowUrlBtn').textContent = serviceNowUrlEditing ? 'Apply URL' : 'Edit URL';

  // Refresh interval
  const interval = await getRefreshInterval();
  if (!refreshEditing) $('refreshInput').value = interval;
  $('refreshInput').disabled = !refreshEditing;
  $('saveRefreshBtn').textContent = refreshEditing ? 'Save' : 'Edit';

  // Toggle
  const active = await isRefreshActive();
  $('refreshToggleInput').checked = active;
  $('refreshStatus').textContent = active ? 'Running' : 'Stopped';
  renderRefreshCountdown(active ? interval : 0);

  // History
  renderHistory(alarmHistory);

  // Status field (kept hidden for contract-test compatibility)
  const statusEl = $('status');
  if (st.ok === false) { statusEl.className = 'bad'; statusEl.textContent = `Not monitoring: ${st.error}`; }
  else if (st.at) { statusEl.className = 'ok'; statusEl.textContent = `Monitoring OK.`; }
  else { statusEl.className = ''; statusEl.textContent = 'Waiting...'; }

  // Ringing banner
  const ringing = !!(alarm && alarm.ringing);
  $('ring').style.display = ringing ? 'block' : 'none';
  if (ringing) {
    $('ringText').textContent = alarm.test ? 'Test alarm ringing' : `Matching tickets: ${alarm.tickets.join(', ')}`;
  }
}

// ── Company / group actions ───────────────────────────────────────────────────
async function addCompany() {
  const value = $('companyInput').value.trim().slice(0, 100);
  if (!value) return;
  if (value.includes('^')) { $('infoBarText').textContent = 'The ^ character is not allowed in a company name.'; return; }
  const companies = await getCompanies();
  if (!companies.some(c => c.toLowerCase() === value.toLowerCase())) {
    await chrome.storage.local.set({ companies: [...companies, value] });
  }
  $('companyInput').value = '';
}

async function addGroup() {
  const value = $('groupInput').value.trim().slice(0, 100);
  if (!value) return;
  if (value.includes('^')) { $('infoBarText').textContent = 'The ^ character is not allowed in an assignment group name.'; return; }
  const groups = await getGroups();
  if (!groups.some(g => g.toLowerCase() === value.toLowerCase())) {
    await chrome.storage.local.set({ groups: [...groups, value] });
  }
  $('groupInput').value = '';
}

// ── URL save ──────────────────────────────────────────────────────────────────
// Click Edit URL to unlock the field and change the configured instance.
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
    $('infoBarText').textContent = 'Enter a valid HTTPS ServiceNow base URL ending in .service-now.com, for example https://instance.service-now.com.';
    return;
  }
  const originPattern = `${serviceNowBase}/*`;
  let granted = false;
  try {
    granted = await chrome.permissions.request({ origins: [originPattern] });
  } catch (err) {
    $('infoBarText').textContent = `Cannot request permission for ${serviceNowBase}: ${(err && err.message) || 'unknown error'}.`;
    return;
  }
  if (!granted) {
    $('infoBarText').textContent = `Permission was not granted for ${serviceNowBase}.`;
    return;
  }
  const previous = await getServiceNowBase();
  await chrome.storage.local.set({ serviceNowBase });
  serviceNowUrlEditing = false;
  await render();
  if (previous && previous !== serviceNowBase) {
    chrome.permissions.remove({ origins: [`${previous}/*`] }).catch(() => {});
  }
}

// ── State chips ───────────────────────────────────────────────────────────────
async function addIncidentState() {
  const raw = $('stateInput').value.trim();
  if (!raw) return;
  // Accept comma-separated values in one paste
  const parts = raw.split(',').map(s => s.trim()).filter(s => s !== '');
  for (const part of parts) {
    if (!/^\d{1,10}$/.test(part)) {
      $('infoBarText').textContent = `"${part}" is not a valid state value. Use a number e.g. 1, 2, 3.`;
      return;
    }
  }
  const existing = await getIncidentStates();
  const merged = [...new Set([...existing, ...parts])];
  await chrome.storage.local.set({ incidentStates: merged });
  $('stateInput').value = '';
  await render();
}

// ── Refresh interval save ─────────────────────────────────────────────────────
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
    $('infoBarText').textContent = 'Enter a whole number from 0 to 1440 minutes.';
    return;
  }
  refreshEditing = false;
  await chrome.storage.local.set({ pageRefreshMinutes: Number(value) });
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

// ── Export helpers ────────────────────────────────────────────────────────────
function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function csvCell(v) {
  let s;
  if (v === null || v === undefined) { s = ''; }
  else if (typeof v === 'object') { s = JSON.stringify(v); }
  else { s = String(v); }
  // Ticket text is written by other ServiceNow users. A cell starting with = + - @ (or tab/CR) would run as a
  // formula when the CSV is opened in a spreadsheet (CSV injection, CWE-1236), so it is made literal text.
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

async function exportHistoryCsv() {
  const entries = await getAlarmHistory();
  if (entries.length === 0) { $('infoBarText').textContent = 'No history entries to export.'; return; }
  const preferredKeys = ['triggeredAt', 'triggeredAtISO', 'number', 'title', 'incidentState',
    'company', 'group', 'priority', 'descriptionTruncated', 'description'];
  const keySet = new Set();
  entries.forEach(e => Object.keys(e).forEach(k => keySet.add(k)));
  const allKeys = preferredKeys.filter(k => keySet.has(k) || k === 'triggeredAtISO');
  keySet.forEach(k => { if (!allKeys.includes(k)) allKeys.push(k); });
  const header = allKeys.map(csvCell).join(',');
  const rows = entries.map(e => allKeys.map(k => {
    if (k === 'triggeredAtISO') return csvCell(e.triggeredAt ? new Date(e.triggeredAt).toISOString() : '');
    return csvCell(e[k]);
  }).join(','));
  const csv = [header, ...rows].join('\r\n');
  triggerDownload(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }), 'sn-alarm-history.csv');
}

async function exportHistoryJson() {
  const entries = await getAlarmHistory();
  if (entries.length === 0) { $('infoBarText').textContent = 'No history entries to export.'; return; }
  triggerDownload(new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' }), 'sn-alarm-history.json');
}

// ── Event listeners ───────────────────────────────────────────────────────────
$('tabBtnSettings').addEventListener('click', () => switchTab('settings'));
$('tabBtnHistory').addEventListener('click', () => switchTab('history'));

$('addBtn').addEventListener('click', addCompany);
$('companyInput').addEventListener('keydown', e => { if (e.key === 'Enter') addCompany(); });

$('addGroupBtn').addEventListener('click', addGroup);
$('groupInput').addEventListener('keydown', e => { if (e.key === 'Enter') addGroup(); });

$('saveServiceNowUrlBtn').addEventListener('click', saveServiceNowBase);
$('serviceNowUrlInput').addEventListener('keydown', e => { if (e.key === 'Enter') saveServiceNowBase(); });

$('saveStateBtn').addEventListener('click', addIncidentState);
$('stateInput').addEventListener('keydown', e => { if (e.key === 'Enter') addIncidentState(); });

$('saveRefreshBtn').addEventListener('click', saveRefreshInterval);
$('refreshInput').addEventListener('keydown', e => { if (e.key === 'Enter') saveRefreshInterval(); });

$('refreshToggleInput').addEventListener('change', async () => {
  if ($('refreshToggleInput').checked) { await startRefresh(); } else { await stopRefresh(); }
});

$('checkBtn').addEventListener('click', () => chrome.runtime.sendMessage({ action: 'POLL_NOW' }));
$('checkBtnSettings').addEventListener('click', () => chrome.runtime.sendMessage({ action: 'POLL_NOW' }));
$('testBtn').addEventListener('click', () => chrome.runtime.sendMessage({ action: 'TEST' }));
$('ackBtn').addEventListener('click', () => chrome.runtime.sendMessage({ action: 'ACK' }));

$('clearHistoryBtn').addEventListener('click', () => chrome.storage.local.set({ alarmHistory: [] }));
$('exportCsvBtn').addEventListener('click', exportHistoryCsv);
$('exportJsonBtn').addEventListener('click', exportHistoryJson);

$('historySearch').addEventListener('input', async () => {
  historySearchQuery = $('historySearch').value;
  const entries = await getAlarmHistory();
  renderHistory(entries);
});

$('footerNote').textContent = `v${chrome.runtime.getManifest().version} • ServiceNow Ticket Alarm Extension`;
chrome.storage.onChanged.addListener(render);
render();
