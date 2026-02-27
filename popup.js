// Lapsed - popup script

document.getElementById('checkBtn').addEventListener('click', () => {
  const val = document.getElementById('domainInput').value.trim()
    .replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (val) {
    chrome.tabs.create({
      url: chrome.runtime.getURL(`lapsed.html?domain=${encodeURIComponent(val)}&originalUrl=${encodeURIComponent('https://' + val)}`)
    });
    window.close();
  }
});

document.getElementById('domainInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('checkBtn').click();
});

// Load recent failures from storage
chrome.storage.local.get(['lastFailedDomain', 'lastFailedUrl', 'lastFailedTimestamp', 'failureHistory'], (data) => {
  const history = data.failureHistory || [];
  if (data.lastFailedDomain) {
    const exists = history.find(h => h.domain === data.lastFailedDomain);
    if (!exists) {
      history.unshift({ domain: data.lastFailedDomain, url: data.lastFailedUrl, ts: data.lastFailedTimestamp });
    }
  }
  const recent = history.slice(0, 5);
  if (recent.length === 0) return;

  const list = document.getElementById('recentList');
  list.innerHTML = recent.map(item => {
    const ago = timeAgo(item.ts);
    return `<div class="recent-item" data-domain="${item.domain}" data-url="${item.url}">
      <div class="recent-domain">${item.domain}</div>
      <div class="recent-time">${ago}</div>
    </div>`;
  }).join('');

  list.querySelectorAll('.recent-item').forEach(el => {
    el.addEventListener('click', () => {
      chrome.tabs.create({
        url: chrome.runtime.getURL(`lapsed.html?domain=${encodeURIComponent(el.dataset.domain)}&originalUrl=${encodeURIComponent(el.dataset.url)}`)
      });
      window.close();
    });
  });
});

function timeAgo(ts) {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}
