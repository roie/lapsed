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
  
  // Check for expiry countdown
  const expires = data.events?.find(e => e.eventAction === 'expiration')?.eventDate;
  const expiryInfo = getExpiryInfo(expires);
  
  // Check RDAP status flags
  const statuses = data.status || [];
  const hasClientHold = statuses.includes('clientHold') || statuses.includes('client hold');
  const hasServerHold = statuses.includes('serverHold') || statuses.includes('server hold');
  
  // Determine what to display
  let headline = 'Registered';
  let statusClass = 'status-taken';
  let subHtml = '';
  
  if (hasClientHold) {
    headline = 'On Hold';
    statusClass = 'status-taken';
    subHtml = `<span class="expiry-badge expiry-soon">Suspended by registrar</span><span style="font-size:0.65rem;color:var(--muted);display:block;margin-top:4px">Owner may have billing issues</span>`;
  } else if (hasServerHold) {
    headline = 'Suspended';
    statusClass = 'status-taken';
    subHtml = `<span class="expiry-badge expiry-expired">Suspended by registry</span>`;
  } else if (expiryInfo?.isExpired || (expiryInfo && (expiryInfo.headline === 'Expired' || expiryInfo.headline === 'Redemption Period' || expiryInfo.headline === 'Pending Delete' || expiryInfo.headline === 'Expiry Unresolved'))) {
    headline = expiryInfo.headline;
    statusClass = 'status-taken';
    const badgeClass = (expiryInfo.headline === 'Pending Delete') ? 'expiry-expired' : 'expiry-soon';
    subHtml = `
      <div style="display:flex;flex-direction:column;gap:4px">
        <span class="expiry-badge ${badgeClass}">${expiryInfo.stage} · ${expiryInfo.text}</span>
        <span style="font-size:0.65rem;color:var(--muted)">${expiryInfo.action}</span>
        <span style="font-size:0.55rem;color:var(--muted);margin-top:2px">Timelines vary by registrar</span>
      </div>`;
  } else if (expiryInfo) {
    headline = 'Registered';
    statusClass = 'status-taken';
    subHtml = `<span class="expiry-badge ${expiryInfo.class}">Expires in ${expiryInfo.text}</span>`;
  }
  
  const sourceIndicator = `<span style="color:var(--muted);font-size:0.55rem;margin-left:8px">via ${source}</span>`;
  
  statusDisplay.className = `status-display ${statusClass}`;
  statusDisplay.querySelector('.status-text').innerHTML = headline;
  statusSub.innerHTML = subHtml + sourceIndicator;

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

  const statusFlags = data.status || data.whois?.status;
  if (statusFlags?.length) rows.push(['Status', statusFlags.slice(0, 3).join(', ')]);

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
    
    // If domain is in pending delete or expiry unresolved, show drop-catching links
    const isDropping = expiryInfo && (expiryInfo.headline === 'Pending Delete' || expiryInfo.headline === 'Expiry Unresolved');
    
    if (isDropping) {
      forSaleLinks.innerHTML = `
        <div class="registrar-label" style="color:var(--danger)">⚠️ Domain may drop soon - backorder:</div>
        <div class="registrar-grid">
          <a href="https://www.dropcatch.com/search?q=${domain}" target="_blank" rel="noopener" class="btn btn-warn">DropCatch</a>
          <a href="https://www.namejet.com/Pages/Auction/${domain}" target="_blank" rel="noopener" class="btn btn-warn">NameJet</a>
          <a href="https://sedo.com/search/?q=${domain}" target="_blank" rel="noopener" class="btn btn-ghost">Sedo</a>
        </div>
      `;
    } else {
      forSaleLinks.innerHTML = `
        <div class="registrar-label">Check if domain is for sale:</div>
        <div class="registrar-grid">
          <a href="https://sedo.com/search/?q=${domain}" target="_blank" rel="noopener" class="btn btn-warn">Sedo</a>
          <a href="https://www.afternic.com/search?domain=${domain}" target="_blank" rel="noopener" class="btn btn-warn">Afternic</a>
        </div>
      `;
    }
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

// Wayback Machine
async function checkWayback(domain) {
  const waybackCard = document.getElementById('waybackCard');
  const thumb = document.getElementById('waybackThumb');
  const meta = document.getElementById('waybackMeta');

  // Clear and show loading
  thumb.innerHTML = `<div class="thumb-placeholder" id="waybackPlaceholder"><div class="emoji">⏳</div><div>Checking...</div></div>`;
  thumb.id = 'waybackContainer';
  meta.innerHTML = '';

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // Try Wayback Machine
  try {
    const res = await fetch(`https://archive.org/wayback/available?url=${domain}`);
    const data = await res.json();
    const snap = data?.archived_snapshots?.closest;

    if (snap && snap.available) {
      const ts = snap.timestamp;
      const year = ts.slice(0, 4);
      const month = parseInt(ts.slice(4, 6));
      const day = ts.slice(6, 8);
      const monthName = monthNames[month - 1];
      const waybackUrl = `https://web.archive.org/web/${ts}/https://${domain}`;
      
      thumb.innerHTML = `
        <div class="thumb-placeholder" id="waybackClickable">
          <div class="emoji">📜</div>
          <div style="font-size:0.8rem">Last snapshot</div>
          <div style="font-size:1rem;color:var(--accent);margin-top:2px">${monthName} ${day}, ${year}</div>
          <div class="btn btn-warn" style="margin-top:10px">View →</div>
        </div>`;
      thumb.addEventListener('click', () => window.open(waybackUrl, '_blank'));
      meta.innerHTML = `
        <div class="wayback-date" style="color:var(--accent)">✓ Available</div>
        <a href="https://web.archive.org/web/*/https://${domain}" target="_blank" rel="noopener" class="btn btn-ghost">View All →</a>
      `;
      return;
    }
  } catch (e) {
    console.log('Wayback check failed:', e);
  }

  // No history found - hide the entire card
  waybackCard.style.display = 'none';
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
      const daysExpired = Math.abs(diffDays);
      let stage, action, className, headline;
      
      if (daysExpired <= 30) {
        headline = 'Expired';
        stage = 'Grace period';
        action = 'Owner can still renew';
        className = 'expiry-soon';
      } else if (daysExpired <= 60) {
        headline = 'Redemption Period';
        stage = 'Redemption period';
        action = 'Expensive to reclaim · likely abandoned';
        className = 'expiry-soon';
      } else if (daysExpired <= 75) {
        headline = 'Pending Delete';
        stage = 'Pending delete';
        action = 'Cannot be renewed · dropping soon';
        className = 'expiry-expired';
      } else {
        headline = 'Expiry Unresolved';
        stage = 'Past drop window';
        action = 'Registry hasn\'t released it yet';
        className = 'expiry-healthy';
      }
      
      return { 
        text: `${daysExpired} days ago`, 
        class: className,
        headline,
        stage,
        action,
        daysExpired,
        isExpired: true
      };
    } else if (diffDays <= 30) {
      return { text: `${diffDays} days`, class: 'expiry-soon', headline: 'Registered', stage: 'Active', action: 'Expires soon' };
    } else if (diffDays <= 90) {
      return { text: `${diffDays} days`, class: 'expiry-soon', headline: 'Registered', stage: 'Active', action: 'Not expiring soon' };
    } else {
      return { text: `${diffDays} days`, class: 'expiry-healthy', headline: 'Registered', stage: 'Active', action: 'Healthy' };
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

// DNS Lookup using Chrome's dns API
async function checkDNS(domain) {
  const dnsContent = document.getElementById('dnsContent');
  
  if (!chrome.dns) {
    dnsContent.innerHTML = '<div style="color:var(--muted);font-size:0.7rem">DNS API not available</div>';
    return;
  }

  const recordTypes = [
    { type: 'A', name: 'A' },
    { type: 'AAAA', name: 'AAAA' },
    { type: 'MX', name: 'MX' },
    { type: 'NS', name: 'NS' },
    { type: 'TXT', name: 'TXT' }
  ];

  const results = { A: [], AAAA: [], MX: [], NS: [], TXT: [] };

  for (const rec of recordTypes) {
    try {
      const promise = new Promise((resolve, reject) => {
        chrome.dns.resolve(domain, (result) => {
          if (chrome.runtime.lastError) {
            reject(chrome.runtime.lastError);
          } else {
            resolve(result);
          }
        });
      });
      
      const result = await promise;
      if (result && result.resultCode === 0 && result.addresses) {
        results[rec.type] = result.addresses;
      }
    } catch (e) {
      // DNS query failed for this type - that's okay
    }
  }

  // Build output
  let html = '';
  let hasRecords = false;

  // A record - check if resolves
  if (results.A?.length) {
    hasRecords = true;
    const ip = results.A[0];
    html += `<div class="dns-row"><div class="dns-type">A</div><div class="dns-value">${ip}</div></div>`;
    results.A.slice(1).forEach(ip => {
      html += `<div class="dns-row"><div class="dns-type"></div><div class="dns-value">${ip}</div></div>`;
    });
  }

  // AAAA record
  if (results.AAAA?.length) {
    hasRecords = true;
    results.AAAA.forEach(ip => {
      html += `<div class="dns-row"><div class="dns-type">AAAA</div><div class="dns-value">${ip}</div></div>`;
    });
  }

  // MX record - important signal
  if (results.MX?.length) {
    hasRecords = true;
    results.MX.forEach(mx => {
      html += `<div class="dns-row"><div class="dns-type">MX</div><div class="dns-value">${mx}</div></div>`;
    });
  }

  // NS records
  if (results.NS?.length) {
    hasRecords = true;
    results.NS.forEach(ns => {
      html += `<div class="dns-row"><div class="dns-type">NS</div><div class="dns-value">${ns}</div></div>`;
    });
  }

  // TXT
  if (results.TXT?.length) {
    hasRecords = true;
    results.TXT.forEach(txt => {
      const truncated = txt.length > 50 ? txt.substring(0, 50) + '...' : txt;
      html += `<div class="dns-row"><div class="dns-type">TXT</div><div class="dns-value" style="font-size:0.6rem">${truncated}</div></div>`;
    });
  }

  // Show insight based on DNS state
  if (hasRecords) {
    if (results.A?.length) {
      // Has A record - server is reachable but site is down
      html += `<div class="dns-insight dns-alive">
        ✓ Domain resolves to IP (${results.A[0]})<br>
        Server is reachable but site is down — domain is owned
      </div>`;
    } else if (results.MX?.length) {
      // Has MX but no A - domain has email but no website
      html += `<div class="dns-insight dns-alive">
        ✓ Domain has mail servers but no website<br>
        Domain is actively used for email — someone owns it
      </div>`;
    } else {
      // Has other records but no A or MX
      html += `<div class="dns-insight dns-alive">
        ✓ DNS records exist<br>
        Domain is configured but not serving web/email
      </div>`;
    }
  } else {
    // No DNS at all
    html += `<div class="dns-insight dns-dead">
      ✗ No DNS records found<br>
      Domain doesn't resolve — likely expired or misconfigured
    </div>`;
  }

  dnsContent.innerHTML = html;
}

checkRDAP(domain);
checkWayback(domain);
