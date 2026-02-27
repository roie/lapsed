// Lapsed - background service worker

chrome.webNavigation.onErrorOccurred.addListener(async (details) => {
  if (details.frameId !== 0) return;

  const domainErrors = [
    "ERR_NAME_NOT_RESOLVED",
    "ERR_CONNECTION_REFUSED",
    "ERR_CONNECTION_TIMED_OUT",
    "ERR_ADDRESS_UNREACHABLE",
    "ERR_INTERNET_DISCONNECTED",
    "ERR_NAME_RESOLUTION_FAILED"
  ];

  const isDomainError = domainErrors.some(e => details.error.includes(e));
  if (!isDomainError) return;

  try {
    const url = new URL(details.url);
    const domain = url.hostname;

    if (domain === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(domain)) return;

    // Add to failure history (max 10 entries)
    const stored = await chrome.storage.local.get(['failureHistory']);
    const history = stored.failureHistory || [];

    // Remove duplicate if exists, then prepend
    const filtered = history.filter(h => h.domain !== domain);
    filtered.unshift({
      domain,
      url: details.url,
      ts: Date.now(),
      status: 'unknown'
    });

    await chrome.storage.local.set({
      failureHistory: filtered.slice(0, 10)
    });

    chrome.tabs.update(details.tabId, {
      url: chrome.runtime.getURL(
        `lapsed.html?domain=${encodeURIComponent(domain)}&originalUrl=${encodeURIComponent(details.url)}`
      )
    });
  } catch (e) {
    console.error('Lapsed error:', e);
  }
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === 'lapsedStatus' && message.domain) {
    updateFailureHistoryStatus(message.domain, message.status)
      .catch(err => console.error('Failed to sync status from lapsed page:', err));
  }
});

async function updateFailureHistoryStatus(domain, status) {
  try {
    const normalized = normalizeStatus(status);
    if (!normalized) return;

    const stored = await chrome.storage.local.get(['failureHistory']);
    const history = stored.failureHistory || [];
    const idx = history.findIndex(item => item.domain === domain);
    if (idx === -1) return;

    if (history[idx].status === normalized) return;
    history[idx].status = normalized;
    await chrome.storage.local.set({ failureHistory: history });
  } catch (e) {
    console.error('Failed to update failure history status:', e);
  }
}

function normalizeStatus(status) {
  const allowed = new Set(['available', 'registered', 'expired', 'error']);
  if (!status || !allowed.has(status)) return null;
  return status;
}
