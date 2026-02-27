// Lapsed - popup script

function openLapsed(domain, originalUrl) {
  const url = chrome.runtime.getURL(
    `lapsed.html?domain=${encodeURIComponent(domain)}&originalUrl=${encodeURIComponent(originalUrl || 'https://' + domain)}`
  );
  chrome.tabs.create({ url });
  window.close();
}

// Manual check
document.getElementById('checkBtn').addEventListener('click', () => {
  const val = document.getElementById('domainInput').value.trim()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .toLowerCase();
  if (val) openLapsed(val, 'https://' + val);
});

document.getElementById('domainInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('checkBtn').click();
});

// Load recent failures
chrome.storage.local.get(['failureHistory'], (data) => {
  const history = (data.failureHistory || []).slice(0, 6);
  const list = document.getElementById('recentList');

  if (!history.length) return;

  list.innerHTML = history.map(item => {
    const ago = timeAgo(item.ts);
    const status = item.status || '';
    const dotCls = status === 'available' ? 'available'
      : status === 'registered' ? 'registered'
        : status === 'expired' ? 'expired'
          : '';
    return `
      <div class="recent-item" data-domain="${item.domain}" data-url="${item.url || ''}">
        <span class="recent-domain">${item.domain}</span>
        <span class="recent-meta">
          <span class="recent-time">${ago}</span>
          <span class="recent-status ${dotCls}"></span>
        </span>
      </div>`;
  }).join('');

  list.querySelectorAll('.recent-item').forEach(el => {
    el.addEventListener('click', () => openLapsed(el.dataset.domain, el.dataset.url));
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
