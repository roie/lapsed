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
      status: '' // will be updated by lapsed.js when result is known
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
