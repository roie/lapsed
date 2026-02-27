// Lapsed - main page script

const params = new URLSearchParams(window.location.search);
const domain = params.get('domain') || 'unknown.com';
const originalUrl = params.get('originalUrl') || ('https://' + domain);

// Display domain
const domainParts = domain.split('.');
const ext = domainParts.length > 1 ? '.' + domainParts.slice(1).join('.') : '';
const name = domainParts[0];
document.getElementById('domainDisplay').innerHTML = `${name}<span>${ext}</span>`;
document.title = `Lapsed · ${domain}`;
document.getElementById('retryBtn').onclick = () => { window.location.href = originalUrl; };

// RDAP Lookup with WHOIS fallback
async function checkRDAP(domain) {
  const statusDisplay = document.getElementById('statusDisplay');
  const statusSub = document.getElementById('statusSub');
  const rdapDetails = document.getElementById('rdapDetails');
  const registrarLinks = document.getElementById('registrarLinks');
  const registrarGrid = document.getElementById('registrarGrid');

  // Try RDAP first
  let data = null;
  let source = 'RDAP';

  try {
    const res = await fetch(`https://rdap.org/domain/${domain}`);

    if (res.status === 404) {
      // Try alternative RDAP servers for some TLDs
      const alts = await tryAlternativeRDAP(domain);
      if (alts) {
        data = alts;
        source = 'RDAP (alt)';
      } else {
        // Domain is available
        statusDisplay.className = 'status-display status-available';
        statusDisplay.querySelector('.status-text').innerHTML = 'Available';
        statusSub.innerHTML = '<span style="color:var(--muted)">No registration found</span>';

        registrarLinks.classList.add('visible');
        const registrars = [
          { name: 'Namecheap', url: `https://www.namecheap.com/domains/registration/results/?domain=${domain}` },
          { name: 'Cloudflare', url: `https://www.cloudflare.com/products/registrar/` },
          { name: 'Google Domains', url: `https://domains.google/intl/en_us/search/?q=${domain}` },
          { name: 'GoDaddy', url: `https://www.godaddy.com/domainsearch/find?domainToCheck=${domain}` },
        ];
        registrarGrid.innerHTML = registrars.map(r =>
          `<a href="${r.url}" target="_blank" rel="noopener" class="btn btn-accent">${r.name}</a>`
        ).join('');
        return;
      }
    } else if (!res.ok) {
      throw new Error('RDAP error: ' + res.status);
    } else {
      data = await res.json();
    }
  } catch (e) {
    // RDAP failed, try WHOIS fallback
    console.log('RDAP failed, trying WHOIS:', e.message);
    const whoisData = await tryWhoisFallback(domain);
    if (whoisData) {
      data = whoisData;
      source = 'WHOIS';
    } else {
      statusDisplay.className = 'status-display status-error';
      statusDisplay.querySelector('.status-text').innerHTML = 'Lookup failed';
      statusSub.textContent = 'Could not reach RDAP or WHOIS. Try again later.';
      return;
    }
  }

  if (!data) {
    statusDisplay.className = 'status-display status-error';
    statusDisplay.querySelector('.status-text').innerHTML = 'No data available';
    statusSub.textContent = 'Could not retrieve domain information.';
    return;
  }

  // Domain is registered - show details
  statusDisplay.className = 'status-display status-taken';
  statusDisplay.querySelector('.status-text').innerHTML = 'Registered';
  
  // Add source indicator
  const sourceIndicator = `<span style="color:var(--muted);font-size:0.6rem;margin-left:8px">via ${source}</span>`;

  // Check for expiry countdown
  const expires = data.events?.find(e => e.eventAction === 'expiration')?.eventDate;
  const expiryInfo = getExpiryInfo(expires);
  if (expiryInfo) {
    statusSub.innerHTML = `<span class="expiry-badge ${expiryInfo.class}">${expiryInfo.text}</span>${sourceIndicator}`;
  } else {
    statusSub.innerHTML = `This domain is currently registered${sourceIndicator}`;
  }

  const rows = [];

  // Try to extract registrant
  const registrant = data.entities?.find(e => e.roles?.includes('registrant'));
  if (registrant) {
    const vcard = registrant.vcardArray?.[1];
    const org = vcard?.find(v => v[0] === 'org')?.[3];
    const fn = vcard?.find(v => v[0] === 'fn')?.[3];
    if (org) rows.push(['Registrant', org]);
    else if (fn && fn !== 'REDACTED FOR PRIVACY') rows.push(['Registrant', fn]);
  }

  const registrar = data.entities?.find(e => e.roles?.includes('registrar'));
  if (registrar) {
    const vcardR = registrar.vcardArray?.[1];
    const fn = vcardR?.find(v => v[0] === 'fn')?.[3];
    if (fn) rows.push(['Registrar', fn]);
  }

  const created = data.events?.find(e => e.eventAction === 'registration')?.eventDate;
  const updated = data.events?.find(e => e.eventAction === 'last changed')?.eventDate;

  if (created) {
    rows.push(['Created', formatDate(created)]);
    const age = getDomainAge(created);
    if (age) rows.push(['Age', age]);
  }
  if (expires) rows.push(['Expires', formatDate(expires)]);
  if (updated) rows.push(['Updated', formatDate(updated)]);

  const statuses = data.status || data.whois?.status;
  if (statuses?.length) rows.push(['Status', statuses.slice(0, 3).join(', ')]);

  const ns = data.nameservers?.slice(0, 2).map(n => n.ldhName?.toLowerCase()).filter(Boolean);
  if (ns?.length) rows.push(['Nameservers', ns.join('\n')]);

  // WHOIS-specific parsing
  if (source === 'WHOIS' && data.whois) {
    const w = data.whois;
    if (w.createdDate) rows.push(['Created', w.createdDate]);
    if (w.expiryDate) rows.push(['Expires', w.expiryDate]);
    if (w.registrar) rows.push(['Registrar', w.registrar]);
  }

  if (rows.length > 0) {
    rdapDetails.classList.add('visible');
    rdapDetails.innerHTML = rows.map(([k, v]) =>
      `<div class="detail-row">
        <div class="detail-key">${k}</div>
        <div class="detail-val">${v.replace(/\n/g, '<br>')}</div>
      </div>`
    ).join('');
  }

  // Add "Check if for sale" links for registered domains
  const forSaleLinks = document.getElementById('forSaleLinks');
  if (forSaleLinks) {
    forSaleLinks.classList.add('visible');
    forSaleLinks.innerHTML = `
      <div class="registrar-label">Check if domain is for sale:</div>
      <div class="registrar-grid">
        <a href="https://sedo.com/search/?q=${domain}" target="_blank" rel="noopener" class="btn btn-warn">Sedo</a>
        <a href="https://www.afternic.com/search?domain=${domain}" target="_blank" rel="noopener" class="btn btn-warn">Afternic</a>
      </div>
    `;
  }
}

// Try alternative RDAP servers for some TLDs
async function tryAlternativeRDAP(domain) {
  const tld = domain.split('.').pop();
  const altServers = {
    'io': 'https://rdap.verisign.com/domain/v1/',
    'ai': 'https://rdap.ai/',
    'co': 'https://rdap.centralnic.com/domain/',
  };
  
  const server = altServers[tld];
  if (!server) return null;
  
  try {
    const res = await fetch(`${server}${domain}`);
    if (res.ok) return await res.json();
  } catch (e) {
    console.log('Alt RDAP failed:', e);
  }
  return null;
}

// WHOIS fallback using whois.iana.org and parsing
async function tryWhoisFallback(domain) {
  try {
    // Use whois.iana.org which provides basic WHOIS info
    const res = await fetch(`https://whois.iana.org/${domain}`);
    if (!res.ok) return null;
    
    const text = await res.text();
    
    // Simple parsing of WHOIS response
    const lines = text.split('\n');
    const whois = {};
    
    for (const line of lines) {
      const [key, ...valueParts] = line.split(':');
      if (!key || !valueParts.length) continue;
      const value = valueParts.join(':').trim();
      const k = key.trim().toLowerCase();
      
      if (k === 'created') whois.createdDate = value;
      if (k === 'expires') whois.expiryDate = value;
      if (k === 'registrar') whois.registrar = value;
      if (k === 'status') {
        if (!whois.status) whois.status = [];
        whois.status.push(value);
      }
    }
    
    // If we got meaningful data, return it
    if (whois.createdDate || whois.expiryDate || whois.registrar) {
      return { whois, events: [] };
    }
  } catch (e) {
    console.log('WHOIS fallback failed:', e);
  }
  return null;
}

// Wayback Machine (urlscan.io removed due to CORS issues in extensions)
async function checkWayback(domain) {
  const thumb = document.getElementById('waybackThumb');
  const meta = document.getElementById('waybackMeta');

  // Clear and show loading
  thumb.innerHTML = `<div class="thumb-placeholder" id="waybackPlaceholder"><div class="emoji">⏳</div><div>Checking...</div></div>`;
  thumb.id = 'waybackContainer';
  meta.innerHTML = '';

  // Try Wayback Machine
  try {
    const res = await fetch(`https://archive.org/wayback/available?url=${domain}`);
    const data = await res.json();
    const snap = data?.archived_snapshots?.closest;

    if (snap && snap.available) {
      const ts = snap.timestamp;
      const year = ts.slice(0, 4), month = ts.slice(4, 6), day = ts.slice(6, 8);
      const dateStr = `${year}-${month}-${day}`;
      const waybackUrl = `https://web.archive.org/web/${ts}/https://${domain}`;
      
      // Try to get snapshot count
      let snapshotCount = '';
      try {
        const countRes = await fetch(`https://web.archive.org/cdx/search/cdx?url=${domain}&output=json&filter=statuscode:200&limit=1`);
        if (countRes.ok) {
          const countData = await countRes.json();
          if (countData.length > 1) {
            const total = countData.length - 1; // subtract header row
            snapshotCount = total > 1000 ? '1000+' : total;
          }
        }
      } catch (e) {
        // Ignore count fetch error
      }
      
      thumb.innerHTML = `
        <div class="thumb-placeholder" id="waybackClickable">
          <div class="emoji">📜</div>
          <div style="font-size:0.8rem">Archived<br><span style="color:var(--accent)">${dateStr}</span></div>
          ${snapshotCount ? `<div style="font-size:0.65rem;color:var(--muted);margin-top:4px">${snapshotCount} total snapshots</div>` : ''}
          <div class="btn btn-warn" style="margin-top:10px">View Snapshot →</div>
        </div>`;
      thumb.addEventListener('click', () => window.open(waybackUrl, '_blank'));
      meta.innerHTML = `
        <div class="wayback-date">
          <span style="color:var(--accent)">✓</span> Snapshot from ${dateStr}
        </div>
        <a href="https://web.archive.org/web/*/https://${domain}" target="_blank" rel="noopener" class="btn btn-ghost">View all →</a>
      `;
      return;
    }
  } catch (e) {
    console.log('Wayback check failed:', e);
  }

  // No history found
  thumb.innerHTML = `
    <div class="thumb-placeholder">
      <div class="emoji">📭</div>
      <div>No archived snapshots found<br>for <strong>${domain}</strong></div>
    </div>`;
  meta.innerHTML = `
    <div class="wayback-date" style="color:var(--muted)">No history available</div>
    <a href="https://web.archive.org/web/*/https://${domain}" target="_blank" rel="noopener" class="btn btn-ghost">Check Wayback →</a>
  `;
}

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch { return iso; }
}

function getExpiryInfo(isoDate) {
  if (!isoDate) return null;
  try {
    const expiryDate = new Date(isoDate);
    const now = new Date();
    const diffTime = expiryDate - now;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays < 0) {
      return { text: `Expired ${Math.abs(diffDays)} days ago`, class: 'expiry-expired' };
    } else if (diffDays <= 30) {
      return { text: `Expires in ${diffDays} days`, class: 'expiry-soon' };
    } else if (diffDays <= 90) {
      return { text: `Expires in ${diffDays} days`, class: 'expiry-soon' };
    } else {
      return { text: `Expires in ${diffDays} days`, class: 'expiry-healthy' };
    }
  } catch { return null; }
}

function getDomainAge(isoDate) {
  if (!isoDate) return null;
  try {
    const created = new Date(isoDate);
    const now = new Date();
    const diffTime = now - created;
    const years = Math.floor(diffTime / (1000 * 60 * 60 * 24 * 365));
    const months = Math.floor((diffTime % (1000 * 60 * 60 * 24 * 365)) / (1000 * 60 * 60 * 24 * 30));
    
    if (years > 0) {
      return `${years} year${years > 1 ? 's' : ''} old`;
    } else if (months > 0) {
      return `${months} month${months > 1 ? 's' : ''} old`;
    } else {
      return 'Just registered';
    }
  } catch { return null; }
}

checkRDAP(domain);
checkWayback(domain);
