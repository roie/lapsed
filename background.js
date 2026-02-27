// Lapsed - background service worker
// Listens for failed navigations and triggers domain lookup

chrome.webNavigation.onErrorOccurred.addListener(async (details) => {
  // Only handle main frame errors (not iframes, subresources, etc.)
  if (details.frameId !== 0) return;

  // Only care about DNS/connection failures (domain doesn't resolve or can't connect)
  const domainErrors = [
    "net::ERR_NAME_NOT_RESOLVED",
    "net::ERR_CONNECTION_REFUSED",
    "net::ERR_CONNECTION_TIMED_OUT",
    "net::ERR_INTERNET_DISCONNECTED",
    "net::ERR_ADDRESS_UNREACHABLE",
    "net::ERR_NAME_RESOLUTION_FAILED"
  ];

  const isDomainError = domainErrors.some(e => details.error.includes(e.replace("net::", "")));
  if (!isDomainError) return;

  try {
    const url = new URL(details.url);
    const domain = url.hostname;

    // Skip localhost and IPs
    if (domain === "localhost" || /^\d{1,3}(\.\d{1,3}){3}$/.test(domain)) return;

    // Store the failed domain so popup can read it
    await chrome.storage.local.set({
      lastFailedDomain: domain,
      lastFailedUrl: details.url,
      lastFailedTimestamp: Date.now()
    });

    // Open the Lapsed popup in a new tab
    chrome.tabs.update(details.tabId, {
      url: chrome.runtime.getURL(`lapsed.html?domain=${encodeURIComponent(domain)}&originalUrl=${encodeURIComponent(details.url)}`)
    });
  } catch (e) {
    console.error("Lapsed error:", e);
  }
});
