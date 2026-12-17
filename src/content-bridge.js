(() => {
  const SOURCE = 'nothing-game-background-heartbeat-v1';
  const TARGET_ORIGIN = 'https://nothing-game-9z1.pages.dev';

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== TARGET_ORIGIN) return;
    const data = event.data;
    if (!data || data.source !== SOURCE) return;
    if (data.type === 'start') {
      if (typeof data.id !== 'string' || !data.id || data.id.length > 256) return;
      const interval = Number(data.interval);
      chrome.runtime.sendMessage({
        type: 'SESSION_START',
        id: data.id,
        interval: Number.isFinite(interval) ? interval : 5000
      }).catch(() => {});
    } else if (data.type === 'stop') {
      chrome.runtime.sendMessage({ type: 'SESSION_STOP', id: data.id }).catch(() => {});
    }
  });
})();
