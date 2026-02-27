// Lapsed - main page script

const params = new URLSearchParams(window.location.search);
const rawDomain = params.get('domain') || 'unknown.com';
const originalUrl = params.get('originalUrl') || ('https://' + rawDomain);

// ── Punycode decode for display ──────────────────────────────
// Convert xn-- encoded domains to unicode for display only
// Keep rawDomain for all API calls (registries expect ACE form)
function decodePunycode(domain) {
  try {
    // Use URL API to decode — works natively in modern browsers
    const url = new URL('https://' + domain);
    return url.hostname; // browsers auto-decode punycode in hostname
  } catch {
    return domain;
  }
}

const displayDomain = decodePunycode(rawDomain);
const domain = rawDomain; // use ASCII form for all lookups

const domainParts = domain.split('.');
const tld = domainParts.length > 1 ? domainParts.slice(1).join('.') : '';
const ext = tld ? '.' + tld : '';

// Display domain (decoded if punycode)
const displayParts = displayDomain.split('.');
const displayName = displayParts[0];
const displayExt = displayParts.length > 1 ? '.' + displayParts.slice(1).join('.') : ext;

document.getElementById('domainDisplay').innerHTML =
  `${displayName}<span class="ext">${displayExt}</span>`;
document.title = `Lapsed · ${displayDomain}`;
document.getElementById('retryBtn').onclick = () => { window.location.href = originalUrl; };

// ── Copy domain on click ─────────────────────────────────────
const domainEl = document.getElementById('domainDisplay');
const copyHint = document.getElementById('copyHint');
let copyTimeout = null;

domainEl.addEventListener('click', () => copyDomain());
domainEl.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') copyDomain(); });

function copyDomain() {
  navigator.clipboard.writeText(domain).then(() => {
    copyHint.textContent = 'Copied!';
    copyHint.classList.add('copied');
    clearTimeout(copyTimeout);
    copyTimeout = setTimeout(() => {
      copyHint.textContent = 'Click to copy';
      copyHint.classList.remove('copied');
    }, 2000);
  });
}

// ── TLD warning — only show on genuine uncertainty ───────────
// Only warn on 404 result, not when RDAP returned real data
function getTLDWarning(tld) {
  // ccTLDs and new gTLDs with known incomplete RDAP
  const knownPartial = new Set([
    'co', 'tk', 'ml', 'ga', 'cf', 'gq', 'pw', 'cc', 'tv', 'ws',
    'nu', 'ms', 'sc', 'vc', 'dm', 'ag', 'ai', 'sh', 'ac'
  ]);
  if (knownPartial.has(tld.toLowerCase())) return tld;
  // New gTLDs (length > 3) often have partial coverage
  const commonGTLDs = new Set(['info', 'name', 'mobi', 'jobs', 'aero', 'coop', 'museum', 'travel']);
  if (tld.length > 3 && !commonGTLDs.has(tld.toLowerCase())) return tld;
  return null;
}

// ── Status helpers ───────────────────────────────────────────
function setStatus(type, headline, sub) {
  document.getElementById('statusDot').className = `status-dot ${type}`;
  document.getElementById('statusHeadline').className = `status-headline ${type}`;
  document.getElementById('statusHeadline').innerHTML = headline;
  document.getElementById('statusSub').innerHTML = sub || '';
}

// ── RDAP ─────────────────────────────────────────────────────
async function checkRDAP(domain) {
  let data = null;
  let got404 = false;

  try {
    const res = await fetch(`https://rdap.org/domain/${domain}`);

    if (res.status === 404) {
      got404 = true;
      const alt = await tryAlternativeRDAP(domain);
      if (alt) {
        data = alt;
      } else {
        // Only show TLD warning when we actually got 404 and TLD is suspect
        const warnTLD = getTLDWarning(tld);
        if (warnTLD) {
          const warnEl = document.getElementById('rdapWarn');
          warnEl.textContent = `RDAP coverage for .${warnTLD} is incomplete. This result may be inaccurate — verify manually before registering.`;
          warnEl.style.display = '';
          setStatus('error', 'Unknown', `Registry returned no data for .${warnTLD}`);
        } else {
          setStatus('available', 'Available', 'No registration found in the registry');
        }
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

  // ── Expiry + status logic ────────────────────────────────
  const expires = data.events?.find(e => e.eventAction === 'expiration')?.eventDate;
  const expiryInfo = getExpiryInfo(expires);
  const statuses = data.status || [];

  const hasClientHold = statuses.some(s => s.toLowerCase().includes('clienthold') || s.toLowerCase().includes('client hold'));
  const hasServerHold = statuses.some(s => s.toLowerCase().includes('serverhold') || s.toLowerCase().includes('server hold'));
  const rdapPendingDelete = statuses.some(s => s.toLowerCase().includes('pendingdelete') || s.toLowerCase().includes('pending delete'));
  const rdapRedemption = statuses.some(s => s.toLowerCase().includes('redemption'));

  let headline, sub;

  if (hasClientHold) {
    headline = 'On Hold';
    sub = 'Suspended by registrar · owner may have billing issues';
  } else if (hasServerHold) {
    headline = 'Suspended';
    sub = 'Suspended by registry';
  } else if (rdapPendingDelete || (expiryInfo?.isExpired && expiryInfo.daysExpired > 60)) {
    headline = 'Pending Delete';
    sub = expiryInfo
      ? `Expired ${expiryInfo.daysExpired} days ago · cannot be renewed · dropping soon`
      : 'Cannot be renewed · dropping soon';
  } else if (rdapRedemption || (expiryInfo?.isExpired && expiryInfo.daysExpired > 30)) {
    headline = 'Redemption Period';
    sub = expiryInfo
      ? `Expired ${expiryInfo.daysExpired} days ago · expensive to reclaim, likely abandoned`
      : 'Expensive to reclaim';
  } else if (expiryInfo?.isExpired) {
    headline = 'Expired';
    sub = `Expired ${expiryInfo.daysExpired} days ago · owner can still renew`;
  } else if (expiryInfo && expiryInfo.daysUntil <= 30) {
    headline = 'Registered';
    sub = `Expires in ${expiryInfo.daysUntil} days`;
  } else {
    headline = 'Registered';
    sub = expires ? `Valid until ${formatDate(expires)}` : 'Owned and registered';
  }

  setStatus('registered', headline, sub);

  // ── RDAP table ───────────────────────────────────────────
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
    let cls = 'expiry-row';
    if (expiryInfo?.isExpired) cls += expiryInfo.daysExpired > 30 ? ' expiry-danger' : ' expiry-warn';
    else if (expiryInfo?.daysUntil <= 30) cls += ' expiry-warn';
    else cls += ' expiry-ok';

    const rel = relativeTime(expires);
    const label = expiryInfo?.isExpired
      ? `${formatDate(expires)}  (${expiryInfo.daysExpired}d ago)`
      : `${formatDate(expires)}  (${rel})`;
    rows.push(['Expires', label, cls]);
  }

  if (updated) {
    const rel = relativeTime(updated);
    rows.push(['Updated', `${formatDate(updated)}  (${rel})`, '']);
  }
  if (statuses.length) rows.push(['Status', statuses.slice(0, 3).join(', '), '']);

  const ns = data.nameservers?.slice(0, 3).map(n => n.ldhName?.toLowerCase()).filter(Boolean);
  if (ns?.length) rows.push(['Nameservers', ns.join('<br>'), '']);

  if (data.whois) {
    const w = data.whois;
    if (w.createdDate && !created) rows.push(['Created', w.createdDate, '']);
    if (w.expiryDate && !expires) rows.push(['Expires', w.expiryDate, '']);
    if (w.registrar && !registrar) rows.push(['Registrar', w.registrar, '']);
  }

  if (rows.length) {
    document.getElementById('rdapSection').style.display = '';
    document.getElementById('rdapTable').innerHTML = rows.map(([k, v, cls]) =>
      `<tr class="${cls}"><td>${k}</td><td>${v}</td></tr>`
    ).join('');
  }

  // ── Action links ─────────────────────────────────────────
  const isDropping = rdapPendingDelete || (expiryInfo?.isExpired && expiryInfo.daysExpired > 60);
  const isExpired = expiryInfo?.isExpired && !isDropping;

  const actionSection = document.getElementById('actionSection');
  const actionLabel = document.getElementById('actionLabel');
  const actionLinks = document.getElementById('actionLinks');
  const actionNote = document.getElementById('actionNote');
  const dropDateEl = document.getElementById('dropDate');
  actionSection.style.display = '';

  if (isDropping) {
    actionLabel.textContent = 'Domain dropping soon - backorder';

    if (expires) {
      const estimatedDrop = new Date(new Date(expires).getTime() + 75 * 86400000);
      const isEstimate = !rdapPendingDelete;
      const alreadyDropped = estimatedDrop < new Date();

      dropDateEl.style.display = '';

      if (alreadyDropped) {
        // Status shifts — may have already dropped
        setStatus('registered', 'Past Drop Window',
          'Estimated drop date has passed - may already be available');
        actionLabel.textContent = 'May have already dropped - check now';
        dropDateEl.textContent =
          `Estimated drop was: ${formatDate(estimatedDrop.toISOString(), true)}${isEstimate ? ' (estimated)' : ''}`;
        actionLinks.innerHTML = `
          <a href="https://www.namecheap.com/domains/registration/results/?domain=${domain}" target="_blank" rel="noopener" class="pill primary" title="Check if ${domain} is available to register on Namecheap">Namecheap</a>
          <a href="https://www.godaddy.com/domainsearch/find?domainToCheck=${domain}" target="_blank" rel="noopener" class="pill primary" title="Check if ${domain} is available on GoDaddy">GoDaddy</a>
          <a href="https://www.dynadot.com/domain/search?q=${domain}" target="_blank" rel="noopener" class="pill primary" title="Check if ${domain} is available on Dynadot">Dynadot</a>
          <a href="https://porkbun.com/checkout/search?q=${domain}" target="_blank" rel="noopener" class="pill primary" title="Check if ${domain} is available on Porkbun">Porkbun</a>
          <a href="https://www.dropcatch.com/search?q=${domain}" target="_blank" rel="noopener" class="pill" title="Check if ${domain} was caught at auction on DropCatch">DropCatch</a>
          <a href="https://www.namejet.com/Pages/Auction/${domain}" target="_blank" rel="noopener" class="pill" title="Check NameJet auction for ${domain}">NameJet</a>
        `;
        actionNote.innerHTML = 'If not available to register, it may have been caught at auction. Links may include affiliate referrals - supports Lapsed.';
      } else {
        dropDateEl.textContent =
          `Estimated drop: ${formatDate(estimatedDrop.toISOString(), true)}${isEstimate ? ' (estimated)' : ''}`;
        actionLinks.innerHTML = `
          <a href="https://www.dropcatch.com/search?q=${domain}" target="_blank" rel="noopener" class="pill" title="Backorder ${domain} on DropCatch">DropCatch</a>
          <a href="https://www.namejet.com/Pages/Auction/${domain}" target="_blank" rel="noopener" class="pill" title="Backorder ${domain} on NameJet">NameJet</a>
          <a href="https://www.dynadot.com/market/backorder?domain=${domain}" target="_blank" rel="noopener" class="pill" title="Backorder ${domain} on Dynadot">Dynadot</a>
          <a href="https://sedo.com/search/?q=${domain}" target="_blank" rel="noopener" class="pill" title="Check ${domain} on Sedo marketplace">Sedo</a>
        `;
        actionNote.innerHTML = 'Timelines vary by registrar and TLD. Links may include affiliate referrals - supports Lapsed.';
      }
    }
  } else if (isExpired) {
    actionLabel.textContent = 'Check if for sale';
    actionLinks.innerHTML = `
      <a href="https://sedo.com/search/?q=${domain}" target="_blank" rel="noopener" class="pill" title="Search for ${domain} on Sedo marketplace">Sedo</a>
      <a href="https://www.afternic.com/search?domain=${domain}" target="_blank" rel="noopener" class="pill" title="Search for ${domain} on Afternic">Afternic</a>
      <a href="https://www.dynadot.com/market/backorder?domain=${domain}" target="_blank" rel="noopener" class="pill" title="Backorder ${domain} on Dynadot">Dynadot</a>
    `;
    actionNote.innerHTML = 'Links may include affiliate referrals - supports Lapsed.';
  } else {
    actionLabel.textContent = 'Check if for sale';
    actionLinks.innerHTML = `
      <a href="https://sedo.com/search/?q=${domain}" target="_blank" rel="noopener" class="pill" title="Search for ${domain} on Sedo marketplace">Sedo</a>
      <a href="https://www.afternic.com/search?domain=${domain}" target="_blank" rel="noopener" class="pill" title="Search for ${domain} on Afternic">Afternic</a>
    `;
    actionNote.innerHTML = 'Links may include affiliate referrals - supports Lapsed.';
  }
}

// ── Register links ───────────────────────────────────────────
function showRegisterLinks(domain) {
  document.getElementById('actionSection').style.display = '';
  document.getElementById('actionLabel').textContent = 'Register this domain';
  // Replace href values with your affiliate URLs when ready
  document.getElementById('actionLinks').innerHTML = `
    <a href="https://www.namecheap.com/domains/registration/results/?domain=${domain}" target="_blank" rel="noopener" class="pill primary" title="Register ${domain} on Namecheap">Namecheap</a>
    <a href="https://www.godaddy.com/domainsearch/find?domainToCheck=${domain}" target="_blank" rel="noopener" class="pill primary" title="Register ${domain} on GoDaddy">GoDaddy</a>
    <a href="https://www.dynadot.com/domain/search?q=${domain}" target="_blank" rel="noopener" class="pill primary" title="Register ${domain} on Dynadot">Dynadot</a>
    <a href="https://porkbun.com/checkout/search?q=${domain}" target="_blank" rel="noopener" class="pill primary" title="Register ${domain} on Porkbun">Porkbun</a>
    <a href="https://www.namesilo.com/domain/search-domains?query=${domain}" target="_blank" rel="noopener" class="pill primary" title="Register ${domain} on NameSilo">NameSilo</a>
  `;
  document.getElementById('actionNote').innerHTML = 'Links may include affiliate referrals - supports Lapsed.';
}

// ── Alternative RDAP servers ─────────────────────────────────
async function tryAlternativeRDAP(domain) {
  const altServers = {
    'co': 'https://rdap.centralnic.com/domain/',
    'io': 'https://rdap.nic.io/domain/',
    'app': 'https://rdap.nic.google/domain/',
    'dev': 'https://rdap.nic.google/domain/',
    'page': 'https://rdap.nic.google/domain/',
    'ai': 'https://rdap.nic.ai/domain/',
  };
  const server = altServers[tld.toLowerCase()];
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

// ── Wayback ──────────────────────────────────────────────────
// Uses only wayback/available — no CDX needed, no extra permissions
async function checkWayback(domain) {
  try {
    const res = await fetch(`https://archive.org/wayback/available?url=${domain}`);
    const data = await res.json();
    const snap = data?.archived_snapshots?.closest;
    if (!snap?.available) return;

    const ts = snap.timestamp;
    const year = ts.slice(0, 4);
    const date = `${year}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
    const url = `https://web.archive.org/web/${ts}/https://${domain}`;

    document.getElementById('waybackSection').style.display = '';
    document.getElementById('waybackBlock').innerHTML = `
      <span>Last snapshot ${date}</span>
      <a href="${url}" target="_blank" rel="noopener" class="pill">View ${year} snapshot</a>
    `;
  } catch (e) { /* hide section */ }
}

// ── DNS via DNS-over-HTTPS ───────────────────────────────────
// chrome.dns only resolves A records; use Google DoH for A, MX, NS properly
async function checkDNS(domain) {
  const types = ['A', 'MX', 'NS'];
  const results = {};

  await Promise.all(types.map(async (type) => {
    try {
      const res = await fetch(
        `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=${type}`
      );
      if (!res.ok) return;
      const data = await res.json();
      // Status 0 = NOERROR, filter out NXDOMAIN (3) etc.
      if (data.Status !== 0 || !data.Answer?.length) return;
      results[type] = data.Answer.map(r => r.data).filter(Boolean);
    } catch (e) { /* silent */ }
  }));

  if (!Object.keys(results).length) return;

  document.getElementById('dnsSection').style.display = '';

  document.getElementById('dnsTable').innerHTML = Object.entries(results).map(([type, addrs]) =>
    addrs.slice(0, 3).map((val, i) =>
      `<tr><td>${i === 0 ? type : ''}</td><td>${val}</td></tr>`
    ).join('')
  ).join('');

  const insight = document.getElementById('dnsInsight');
  if (results.A?.length) {
    insight.innerHTML = `<div class="dns-insight alive">DNS resolves to ${results.A[0]} - server is reachable but the site is down. Domain is actively owned.</div>`;
  } else if (results.MX?.length) {
    insight.innerHTML = `<div class="dns-insight alive">Has mail servers but no web presence. Domain is used for email - actively owned.</div>`;
  } else if (results.NS?.length) {
    insight.innerHTML = `<div class="dns-insight parked">NS records exist but no A or MX - domain may be parked or unconfigured.</div>`;
  }
}

// ── Helpers ──────────────────────────────────────────────────
function formatDate(iso, utc = false) {
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      year: 'numeric', month: 'short', day: 'numeric',
      ...(utc ? { timeZone: 'UTC' } : {})
    });
  } catch { return iso; }
}

// Returns a human-readable relative string: "in 23 days", "14 days ago", "3 years ago"
function relativeTime(iso) {
  try {
    const diff = new Date(iso) - Date.now();
    const days = Math.round(Math.abs(diff) / 86400000);
    const past = diff < 0;

    if (days === 0) return 'today';
    if (days < 31) return past ? `${days}d ago` : `in ${days}d`;
    if (days < 365) {
      const m = Math.round(days / 30);
      return past ? `${m}mo ago` : `in ${m}mo`;
    }
    const y = Math.round(days / 365);
    return past ? `${y}y ago` : `in ${y}y`;
  } catch { return ''; }
}

function getExpiryInfo(isoDate) {
  if (!isoDate) return null;
  try {
    const diff = new Date(isoDate) - Date.now();
    const days = Math.ceil(diff / 86400000);
    if (days >= 0) return { daysUntil: days };
    return { isExpired: true, daysExpired: Math.abs(days) };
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