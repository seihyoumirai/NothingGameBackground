const TARGET_ORIGIN = 'https://nothing-game-9z1.pages.dev';
const HEARTBEAT_URL = TARGET_ORIGIN + '/api/heartbeat';
const ALARM_NAME = 'nothing-game-heartbeat';
const MIN_ALARM_MINUTES = 0.5;

function getPeriodMinutes(intervalMs) {
  const ms = Number(intervalMs);
  if (!Number.isFinite(ms) || ms <= 0) return MIN_ALARM_MINUTES;
  return Math.max(MIN_ALARM_MINUTES, ms / 60000);
}

async function startSession(id, intervalMs) {
  if (typeof id !== 'string' || !id || id.length > 256) return;
  const periodInMinutes = getPeriodMinutes(intervalMs);
  await chrome.storage.local.set({
    nothingGameSessionId: id,
    nothingGameHeartbeatInterval: intervalMs,
    nothingGameHeartbeatActive: true,
    nothingGameHeartbeatPeriod: periodInMinutes,
    nothingGameHeartbeatError: null
  });
  await chrome.alarms.clear(ALARM_NAME);
  await chrome.alarms.create(ALARM_NAME, {
    delayInMinutes: periodInMinutes,
    periodInMinutes
  });
  await sendHeartbeat();
}

async function stopSession() {
  await chrome.alarms.clear(ALARM_NAME);
  await chrome.storage.local.remove([
    'nothingGameSessionId',
    'nothingGameHeartbeatInterval',
    'nothingGameHeartbeatActive',
    'nothingGameHeartbeatPeriod',
    'nothingGameHeartbeatError',
    'nothingGameLastHeartbeatAt',
    'nothingGameLastHeartbeatCount'
  ]);
}

async function sendHeartbeat() {
  const state = await chrome.storage.local.get([
    'nothingGameSessionId',
    'nothingGameHeartbeatActive'
  ]);
  const id = state.nothingGameSessionId;
  if (!state.nothingGameHeartbeatActive || typeof id !== 'string' || !id) {
    await chrome.alarms.clear(ALARM_NAME);
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(HEARTBEAT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal
    });
    let data = null;
    try { data = await response.json(); } catch {}
    if (!response.ok) {
      const error = data && data.error ? data.error : 'HTTP ' + response.status;
      throw new Error(error);
    }
    await chrome.storage.local.set({
      nothingGameHeartbeatError: null,
      nothingGameLastHeartbeatAt: Date.now(),
      nothingGameLastHeartbeatCount: data && Number.isFinite(data.count) ? data.count : null
    });
  } catch (error) {
    await chrome.storage.local.set({
      nothingGameHeartbeatError: String(error && error.message ? error.message : error),
      nothingGameHeartbeatErrorAt: Date.now()
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function restoreAlarm() {
  const state = await chrome.storage.local.get([
    'nothingGameSessionId',
    'nothingGameHeartbeatActive',
    'nothingGameHeartbeatPeriod'
  ]);
  if (!state.nothingGameHeartbeatActive || !state.nothingGameSessionId) {
    await chrome.alarms.clear(ALARM_NAME);
    return;
  }
  const existing = await chrome.alarms.get(ALARM_NAME);
  if (!existing) {
    const periodInMinutes = Math.max(MIN_ALARM_MINUTES, Number(state.nothingGameHeartbeatPeriod) || MIN_ALARM_MINUTES);
    await chrome.alarms.create(ALARM_NAME, { delayInMinutes: periodInMinutes, periodInMinutes });
  }
  await sendHeartbeat();
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!sender.url || new URL(sender.url).origin !== TARGET_ORIGIN) return;
  if (message && message.type === 'SESSION_START') {
    startSession(message.id, message.interval)
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }
  if (message && message.type === 'SESSION_STOP') {
    stopSession()
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) sendHeartbeat();
});

chrome.runtime.onInstalled.addListener(() => restoreAlarm());
chrome.runtime.onStartup.addListener(() => restoreAlarm());
restoreAlarm();
