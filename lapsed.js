// Lapsed - main page script

const params = new URLSearchParams(window.location.search);
const domain = params.get('domain') || 'unknown.com';
const originalUrl = params.get('originalUrl') || ('https://' + domain);

// Display domain
const domainParts = domain.split('.');
const ext = domainParts.length > 1 ? '.' + domainParts.slice(1).join('.') : '';
const name = domainParts[0];
document.getElementById('domainDisplay').innerHTML = `${name}<span class="ext">${ext}</span>`;
document.title = `Lapsed · ${domain}`;
document.getElementById('retryBtn').onclick = () => { window.location.href = originalUrl; };

// ── Status helpers ──────────────────────────────────────────
function setStatus(type, headline, sub) {
  const dot = document.getElementById('statusDot');
  const h = document.getElementById('statusHeadline');
  const s = document.getElementById('statusSub');
  dot.className = `status-dot ${type}`;
  h.className = `status-headline ${type}`;
  h.innerHTML = headline;
  s.innerHTML = sub || '';
}

// ── RDAP ────────────────────────────────────────────────────
async function checkRDAP(domain) {
  let data = null;

  try {
    const res = await fetch(`https://rdap.org/domain/${domain}`);

    if (res.status === 404) {
      const alt = await tryAlternativeRDAP(domain);
      if (alt) {
        data = alt;
      } else {
        setStatus('available', '✓ Available', 'No registration found in the registry');
        showRegisterLinks(domain);
        return;
      }
    } else if (!res.ok) {
      throw new Error('RDAP ' + res.status);
    } else {
      data = await res.json();
    }
  } catch (e) {
    const whois = await tryWhoisFallback(domain);
    if (whois) {
      data = whois;
    } else {
      setStatus('error', 'Lookup failed', 'Could not reach domain registry. Try again later.');
      return;
    }
  }

  if (!data) {
    setStatus('error', 'No data', 'Could not retrieve domain information.');
    return;
  }

  // Expiry logic
  const expires = data.events?.find(e => e.eventAction === 'expiration')?.eventDate;
  const expiryInfo = getExpiryInfo(expires);
  const statuses = data.status || [];
  const hasClientHold = statuses.some(s => s.toLowerCase().includes('clienthold') || s.toLowerCase().includes('client hold'));
  const hasServerHold = statuses.some(s => s.toLowerCase().includes('serverhold') || s.toLowerCase().includes('server hold'));

  // Determine headline + sub
  let headline, sub;

  if (hasClientHold) {
    headline = 'On Hold';
    sub = 'Suspended by registrar · owner may have billing issues';
  } else if (hasServerHold) {
    headline = 'Suspended';
    sub = 'Suspended by registry';
  } else if (expiryInfo?.isExpired) {
    headline = expiryInfo.headline;
    sub = `${expiryInfo.stage} · expired ${expiryInfo.daysExpired} days ago · ${expiryInfo.action}`;
  } else if (expiryInfo && expiryInfo.daysUntil <= 30) {
    headline = 'Registered';
    sub = `Expires in ${expiryInfo.daysUntil} days — renewing soon`;
  } else {
    headline = 'Registered';
    sub = expires ? `Valid until ${formatDate(expires)}` : 'Owned and registered';
  }

  setStatus('registered', headline, sub);

  // Build RDAP table
  const rows = [];

  const registrant = data.entities?.find(e => e.roles?.includes('registrant'));
  if (registrant) {
    const vcard = registrant.vcardArray?.[1];
    const org = vcard?.find(v => v[0] === 'org')?.[3];
    const fn = vcard?.find(v => v[0] === 'fn')?.[3];
    if (org) rows.push(['Registrant', org, '']);
    else if (fn && fn !== 'REDACTED FOR PRIVACY') rows.push(['Registrant', fn, '']);
  }

  const registrar = data.entities?.find(e => e.roles?.includes('registrar'));
  if (registrar) {
    const fn = registrar.vcardArray?.[1]?.find(v => v[0] === 'fn')?.[3];
    if (fn) rows.push(['Registrar', fn, '']);
  }

  const created = data.events?.find(e => e.eventAction === 'registration')?.eventDate;
  const updated = data.events?.find(e => e.eventAction === 'last changed')?.eventDate;

  if (created) {
    const age = getDomainAge(created);
    rows.push(['Created', formatDate(created) + (age ? `  (${age})` : ''), '']);
  }

  if (expires) {
    let expiryClass = '';
    if (expiryInfo?.isExpired) {
      expiryClass = expiryInfo.daysExpired > 60 ? 'expiry-danger' : 'expiry-warn';
    } else if (expiryInfo?.daysUntil <= 30) {
      expiryClass = 'expiry-warn';
    } else {
      expiryClass = 'expiry-ok';
    }
    const label = expiryInfo?.isExpired
      ? `${formatDate(expires)}  (${expiryInfo.daysExpired} days ago)`
      : formatDate(expires);
    rows.push(['Expires', label, expiryClass]);
  }

  if (updated) rows.push(['Updated', formatDate(updated), '']);
  if (statuses.length) rows.push(['Status', statuses.slice(0, 3).join(', '), '']);

  const ns = data.nameservers?.slice(0, 3).map(n => n.ldhName?.toLowerCase()).filter(Boolean);
  if (ns?.length) rows.push(['Nameservers', ns.join('<br>'), '']);

  // WHOIS fallback fields
  if (data.whois) {
    const w = data.whois;
    if (w.createdDate && !created) rows.push(['Created', w.createdDate, '']);
    if (w.expiryDate && !expires) rows.push(['Expires', w.expiryDate, '']);
    if (w.registrar && !registrar) rows.push(['Registrar', w.registrar, '']);
  }

  if (rows.length) {
    const section = document.getElementById('rdapSection');
    const table = document.getElementById('rdapTable');
    section.style.display = '';
    table.innerHTML = rows.map(([k, v, cls]) =>
      `<tr class="${cls}"><td>${k}</td><td>${v}</td></tr>`
    ).join('');
  }

  // Action links
  const isDropping = expiryInfo?.isExpired && expiryInfo.daysExpired > 60;
  const actionSection = document.getElementById('actionSection');
  const actionLabel = document.getElementById('actionLabel');
  const actionLinks = document.getElementById('actionLinks');
  const actionNote = document.getElementById('actionNote');
  actionSection.style.display = '';

  if (isDropping) {
    actionLabel.textContent = 'Domain dropping soon — backorder';
    actionLinks.innerHTML = `
      <a href="https://www.dropcatch.com/search?q=${domain}" target="_blank" rel="noopener" class="pill warn">DropCatch</a>
      <a href="https://www.namejet.com/Pages/Auction/${domain}" target="_blank" rel="noopener" class="pill warn">NameJet</a>
      <a href="https://sedo.com/search/?q=${domain}" target="_blank" rel="noopener" class="pill">Sedo</a>
    `;
    actionNote.textContent = 'Timelines vary by registrar and TLD.';
  } else {
    actionLabel.textContent = 'Check if for sale';
    actionLinks.innerHTML = `
      <a href="https://sedo.com/search/?q=${domain}" target="_blank" rel="noopener" class="pill">Sedo</a>
      <a href="https://www.afternic.com/search?domain=${domain}" target="_blank" rel="noopener" class="pill">Afternic</a>
    `;
  }
}

// ── Alternative RDAP servers ─────────────────────────────────
async function tryAlternativeRDAP(domain) {
  const tld = domain.split('.').pop();
  const altServers = {
    'io': 'https://rdap.verisign.com/domain/v1/',
    'co': 'https://rdap.centralnic.com/domain/',
  };
  const server = altServers[tld];
  if (!server) return null;
  try {
    const res = await fetch(`${server}${domain}`);
    if (res.ok) return await res.json();
  } catch (e) { /* silent */ }
  return null;
}

// ── WHOIS fallback ───────────────────────────────────────────
async function tryWhoisFallback(domain) {
  try {
    const res = await fetch(`https://whois.iana.org/${domain}`);
    if (!res.ok) return null;
    const text = await res.text();
    const whois = {};
    for (const line of text.split('\n')) {
      const [key, ...vals] = line.split(':');
      if (!key || !vals.length) continue;
      const value = vals.join(':').trim();
      const k = key.trim().toLowerCase();
      if (k === 'created') whois.createdDate = value;
      if (k === 'expires') whois.expiryDate = value;
      if (k === 'registrar') whois.registrar = value;
      if (k === 'status') { whois.status = whois.status || []; whois.status.push(value); }
    }
    if (whois.createdDate || whois.expiryDate || whois.registrar) return { whois, events: [] };
  } catch (e) { /* silent */ }
  return null;
}

// ── Register links ───────────────────────────────────────────
function showRegisterLinks(domain) {
  const actionSection = document.getElementById('actionSection');
  const actionLabel = document.getElementById('actionLabel');
  const actionLinks = document.getElementById('actionLinks');
  actionSection.style.display = '';
  actionLabel.textContent = 'Register this domain';
  actionLinks.innerHTML = `
    <a href="https://www.namecheap.com/domains/registration/results/?domain=${domain}" target="_blank" rel="noopener" class="pill primary">Namecheap</a>
    <a href="https://www.cloudflare.com/products/registrar/" target="_blank" rel="noopener" class="pill primary">Cloudflare</a>
    <a href="https://www.godaddy.com/domainsearch/find?domainToCheck=${domain}" target="_blank" rel="noopener" class="pill primary">GoDaddy</a>
  `;
}

// ── Wayback ──────────────────────────────────────────────────
async function checkWayback(domain) {
  try {
    const res = await fetch(`https://archive.org/wayback/available?url=${domain}`);
    const data = await res.json();
    const snap = data?.archived_snapshots?.closest;
    if (!snap?.available) return;

    const ts = snap.timestamp;
    const date = `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
    const url = `https://web.archive.org/web/${ts}/https://${domain}`;

    // Try to get first-ever snapshot date via CDX
    let firstSeen = '';
    try {
      const cdxRes = await fetch(`https://web.archive.org/cdx/search/cdx?url=${domain}&output=json&limit=1&fl=timestamp&from=19900101`);
      const cdx = await cdxRes.json();
      if (cdx?.length > 1) {
        const t = cdx[1][0];
        firstSeen = `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
      }
    } catch (e) { /* silent */ }

    const section = document.getElementById('waybackSection');
    const block = document.getElementById('waybackBlock');
    section.style.display = '';
    block.innerHTML = `
      <span>Last snapshot <b>${date}</b>${firstSeen ? ` · First seen <b>${firstSeen}</b>` : ''}</span>
      <a href="${url}" target="_blank" rel="noopener" class="pill">View snapshot →</a>
    `;
  } catch (e) { /* hide section */ }
}

// ── DNS ──────────────────────────────────────────────────────
async function checkDNS(domain) {
  if (!chrome?.dns) return;

  const results = {};
  for (const type of ['A', 'MX', 'NS']) {
    try {
      const result = await new Promise((resolve, reject) => {
        chrome.dns.resolve(domain, (r) => {
          if (chrome.runtime.lastError) reject(chrome.runtime.lastError);
          else resolve(r);
        });
      });
      if (result?.resultCode === 0 && result.addresses?.length) {
        results[type] = result.addresses;
      }
    } catch (e) { /* no record */ }
  }

  if (!Object.keys(results).length) return;

  const section = document.getElementById('dnsSection');
  const table = document.getElementById('dnsTable');
  const insight = document.getElementById('dnsInsight');
  section.style.display = '';

  table.innerHTML = Object.entries(results).map(([type, addrs]) =>
    addrs.map((val, i) =>
      `<tr><td>${i === 0 ? type : ''}</td><td>${val}</td></tr>`
    ).join('')
  ).join('');

  if (results.A?.length) {
    insight.innerHTML = `<div class="dns-insight alive">✓ Resolves to ${results.A[0]} — server reachable but site is down. Domain is actively owned.</div>`;
  } else if (results.MX?.length) {
    insight.innerHTML = `<div class="dns-insight alive">✓ Has mail servers but no web presence. Domain is used for email — actively owned.</div>`;
  } else if (results.NS?.length) {
    insight.innerHTML = `<div class="dns-insight parked">DNS configured but no A or MX records — domain may be parked.</div>`;
  }
}

// ── Helpers ──────────────────────────────────────────────────
function formatDate(iso) {
  try {
    return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch { return iso; }
}

function getExpiryInfo(isoDate) {
  if (!isoDate) return null;
  try {
    const diff = new Date(isoDate) - Date.now();
    const days = Math.ceil(diff / 86400000);
    if (days >= 0) return { daysUntil: days };
    const daysExpired = Math.abs(days);
    let headline, stage, action;
    if (daysExpired <= 30) { headline = 'Expired'; stage = 'Grace period'; action = 'Owner can still renew'; }
    else if (daysExpired <= 60) { headline = 'Redemption Period'; stage = 'Redemption'; action = 'Expensive to reclaim, likely abandoned'; }
    else if (daysExpired <= 75) { headline = 'Pending Delete'; stage = 'Pending delete'; action = 'Cannot be renewed · dropping soon'; }
    else { headline = 'Past Expiry'; stage = 'Past drop window'; action = "Registry hasn't released it yet"; }
    return { isExpired: true, daysExpired, headline, stage, action };
  } catch { return null; }
}

function getDomainAge(isoDate) {
  try {
    const ms = Date.now() - new Date(isoDate);
    const years = Math.floor(ms / (86400000 * 365));
    const months = Math.floor(ms / (86400000 * 30));
    if (years >= 1) return `${years}y old`;
    if (months >= 1) return `${months}mo old`;
    return 'just registered';
  } catch { return null; }
}

// ── Run ──────────────────────────────────────────────────────
checkRDAP(domain);
checkWayback(domain);
checkDNS(domain);