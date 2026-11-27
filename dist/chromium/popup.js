const $ = (id) => document.getElementById(id);

const DEFAULT_GROUPS = ['Application Visibility Segmentation'];
const DEFAULT_INCIDENT_STATE = '1';
const DEFAULT_SN_BASE = '';
let serviceNowUrlEditing = false;
const REFRESH_ALARM = 'sn_refresh';
let refreshCountdownTimer = null;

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

async function getIncidentState() {
  const { incidentState } = await chrome.storage.local.get('incidentState');
  const state = String(incidentState ?? DEFAULT_INCIDENT_STATE).trim();
  return /^\d{1,10}$/.test(state) ? state : DEFAULT_INCIDENT_STATE;
}

async function getAlarmHistory() {
  const { alarmHistory } = await chrome.storage.local.get('alarmHistory');
  return Array.isArray(alarmHistory) ? alarmHistory.filter(e => e && typeof e === 'object') : [];
}

async function getPageRefreshMinutes() {
  const { pageRefreshMinutes } = await chrome.storage.local.get('pageRefreshMinutes');
  const value = String(pageRefreshMinutes ?? '').trim();
  return /^\d{1,4}$/.test(value) && Number(value) <= 1440 ? Number(value) : 0;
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

function renderHistory(entries) {
  const list = $('historyList');
  list.textContent = '';
  entries.forEach((entry) => {
    const item = document.createElement('li');
    const title = document.createElement('div');
    title.textContent = `${entry.number || 'Unknown ticket'} — ${entry.title || 'No short description'}`;
    const meta = document.createElement('div');
    meta.className = 'history-meta';
    const details = [
      `Triggered: ${entry.triggeredAt ? new Date(entry.triggeredAt).toLocaleString() : 'Unknown time'}`,
      `State: ${entry.incidentState || DEFAULT_INCIDENT_STATE}`,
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

async function render() {
  const [companies, groups, incidentState, alarmHistory, pageRefreshMinutes, serviceNowBase] = await Promise.all([getCompanies(), getGroups(), getIncidentState(), getAlarmHistory(), getPageRefreshMinutes(), getServiceNowBase()]);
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
  if (document.activeElement !== $('stateInput')) $('stateInput').value = incidentState;
  if (document.activeElement !== $('refreshInput')) $('refreshInput').value = pageRefreshMinutes;
  renderRefreshCountdown(pageRefreshMinutes);
  renderHistory(alarmHistory);

  // Status line
  const el = $('status');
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
      `${st.newCount} in state ${st.incidentState || incidentState}, ${st.matchCount} for your companies/groups on ${st.serviceNowBase || serviceNowBase}.`;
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

async function saveIncidentState() {
  const value = $('stateInput').value.trim();
  if (!/^\d{1,10}$/.test(value)) {
    $('status').className = 'bad';
    $('status').textContent = 'Enter a numeric ServiceNow incident state value (for example, 1 for New).';
    return;
  }
  await chrome.storage.local.set({ incidentState: value });
}

async function savePageRefreshMinutes() {
  const value = $('refreshInput').value.trim();
  if (!/^\d{1,4}$/.test(value) || Number(value) > 1440) {
    $('status').className = 'bad';
    $('status').textContent = 'Enter a whole number from 0 to 1440 minutes. Use 0 to disable page refreshes.';
    return;
  }
  await chrome.storage.local.set({ pageRefreshMinutes: Number(value) });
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

$('addBtn').addEventListener('click', addCompany);
$('companyInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addCompany(); });
$('saveServiceNowUrlBtn').addEventListener('click', saveServiceNowBase);
$('serviceNowUrlInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveServiceNowBase(); });
$('saveStateBtn').addEventListener('click', saveIncidentState);
$('stateInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveIncidentState(); });
$('saveRefreshBtn').addEventListener('click', savePageRefreshMinutes);
$('refreshInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') savePageRefreshMinutes(); });
$('addGroupBtn').addEventListener('click', addGroup);
$('clearHistoryBtn').addEventListener('click', () => chrome.storage.local.set({ alarmHistory: [] }));
$('groupInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addGroup(); });
$('ackBtn').addEventListener('click', () => chrome.runtime.sendMessage({ action: 'ACK' }));
$('testBtn').addEventListener('click', () => chrome.runtime.sendMessage({ action: 'TEST' }));
$('checkBtn').addEventListener('click', () => chrome.runtime.sendMessage({ action: 'POLL_NOW' }));

chrome.storage.onChanged.addListener(render);
render();
