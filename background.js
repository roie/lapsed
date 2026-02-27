// Lapsed - background service worker

const DOMAIN_ERRORS = new Set([
  'ERR_NAME_NOT_RESOLVED',
  'ERR_CONNECTION_REFUSED',
  'ERR_CONNECTION_TIMED_OUT',
  'ERR_ADDRESS_UNREACHABLE',
  'ERR_INTERNET_DISCONNECTED',
  'ERR_NAME_RESOLUTION_FAILED'
]);

const STORAGE_KEY = 'failureHistory';
const HISTORY_LIMIT = 10;
const STATUS_BUCKETS = new Set(['available', 'registered', 'expired', 'error']);

chrome.webNavigation.onErrorOccurred.addListener((details) => {
  handleNavigationError(details).catch(err => console.error('Lapsed error:', err));
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== 'lapsedStatus') return;
  if (!message.domain) return;
  updateFailureHistoryStatus(message.domain, message.status, message.label)
    .catch(err => console.error('Failed to sync status from lapsed page:', err));
});

async function handleNavigationError(details) {
  if (details.frameId !== 0) return;
  if (!isDomainError(details.error)) return;

  const domain = extractDomain(details.url);
  if (!domain || isLocalhost(domain)) return;

  await prependToHistory({
    domain,
    url: details.url,
    ts: Date.now(),
    status: 'pending',
    statusLabel: 'Checking'
  });

  chrome.tabs.update(details.tabId, {
    url: chrome.runtime.getURL(
      `lapsed.html?domain=${encodeURIComponent(domain)}&originalUrl=${encodeURIComponent(details.url)}`
    )
  });
}

async function prependToHistory(entry) {
  const stored = await chrome.storage.local.get([STORAGE_KEY]);
  const history = stored[STORAGE_KEY] || [];
  const filtered = history.filter(item => item.domain !== entry.domain);
  filtered.unshift(entry);
  await chrome.storage.local.set({ [STORAGE_KEY]: filtered.slice(0, HISTORY_LIMIT) });
}

async function updateFailureHistoryStatus(domain, status, label) {
  const normalized = normalizeStatus(status);
  if (!normalized) return;

  const stored = await chrome.storage.local.get([STORAGE_KEY]);
  const history = stored[STORAGE_KEY] || [];
  const idx = history.findIndex(item => item.domain === domain);
  if (idx === -1) return;
  if (history[idx].status === normalized) return;

  history[idx].status = normalized;
  history[idx].statusLabel = label || defaultStatusLabel(normalized);
  await chrome.storage.local.set({ [STORAGE_KEY]: history });
}

function normalizeStatus(status) {
  if (!status || !STATUS_BUCKETS.has(status)) return null;
  return status;
}

function defaultStatusLabel(status) {
  switch (status) {
    case 'available': return 'Available';
    case 'registered': return 'Registered';
    case 'expired': return 'Expired';
    case 'error':
    default: return 'Unknown';
  }
}

function isDomainError(error) {
  if (!error) return false;
  return Array.from(DOMAIN_ERRORS).some(code => error.includes(code));
}

function extractDomain(urlString) {
  try {
    return new URL(urlString).hostname;
  } catch {
    return null;
  }
}

function isLocalhost(hostname) {
  if (hostname === 'localhost') return true;
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname);
}
