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

// Wayback Machine + urlscan.io
async function checkWayback(domain) {
  const thumb = document.getElementById('waybackThumb');
  const meta = document.getElementById('waybackMeta');

  // Clear and show loading
  thumb.innerHTML = `<div class="thumb-placeholder"><div class="emoji">⏳</div><div>Checking...</div></div>`;
  meta.innerHTML = '';

  // Try urlscan.io first (more reliable for screenshots)
  try {
    const res = await fetch(`https://urlscan.io/api/v1/search/?q=domain:${domain}&size=1`);
    const data = await res.json();
    const result = data?.results?.[0];

    if (result) {
      const urlscanUrl = result.result;
      const urlscanThumb = result.screenshot;
      
      thumb.innerHTML = `<img src="${urlscanThumb}" alt="urlscan screenshot" loading="eager" />`;
      thumb.onclick = () => window.open(urlscanUrl, '_blank');
      thumb.style.cursor = 'pointer';
      meta.innerHTML = `
        <div class="wayback-date">urlscan.io snapshot</div>
        <a href="https://urlscan.io/search/?q=${domain}" target="_blank" rel="noopener" class="btn btn-warn">View all →</a>
      `;
      
      const img = thumb.querySelector('img');
      img.onerror = () => showNoHistory(domain);
      return;
    }
  } catch (e) {
    console.log('urlscan check failed:', e);
  }

  // Try Wayback Machine as fallback
  try {
    const res = await fetch(`https://archive.org/wayback/available?url=${domain}`);
    const data = await res.json();
    const snap = data?.archived_snapshots?.closest;

    if (snap && snap.available) {
      const ts = snap.timestamp;
      const year = ts.slice(0, 4), month = ts.slice(4, 6), day = ts.slice(6, 8);
      const waybackUrl = `https://web.archive.org/web/${ts}/${domain}`;
      
      // Wayback thumbnails are unreliable, just show a link card instead
      thumb.innerHTML = `
        <div class="thumb-placeholder" style="cursor:pointer" onclick="window.open('${waybackUrl}', '_blank')">
          <div class="emoji">📜</div>
          <div style="font-size:0.8rem">Archived on<br><span>${year}-${month}-${day}</span></div>
          <div class="btn btn-warn" style="margin-top:10px">View Snapshot →</div>
        </div>`;
      meta.innerHTML = `
        <div class="wayback-date">Wayback Machine snapshot found</div>
        <a href="https://web.archive.org/web/*/${domain}" target="_blank" rel="noopener" class="btn btn-ghost">View all →</a>
      `;
      return;
    }
  } catch (e) {
    console.log('Wayback check failed:', e);
  }

  // No history found
  showNoHistory(domain);

  function showNoHistory(d) {
    thumb.innerHTML = `
      <div class="thumb-placeholder">
        <div class="emoji">📭</div>
        <div>No archived snapshots found<br>for <strong>${d}</strong></div>
      </div>`;
    meta.innerHTML = `
      <div class="wayback-date" style="color:var(--muted)">No history available</div>
      <div style="display:flex;gap:8px">
        <a href="https://web.archive.org/web/*/${d}" target="_blank" rel="noopener" class="btn btn-ghost">Wayback</a>
        <a href="https://urlscan.io/search/?q=${d}" target="_blank" rel="noopener" class="btn btn-ghost">urlscan</a>
      </div>
    `;
  }
}

// DNS Lookup via Cloudflare DoH
async function checkDNS(domain) {
  const dnsContent = document.getElementById('dnsContent');
  const dnsTypes = ['A', 'AAAA', 'MX', 'NS', 'TXT', 'CNAME'];
  
  try {
    const results = {};
    let hasRecords = false;
    
    // Query multiple record types
    for (const type of dnsTypes) {
      try {
        const res = await fetch(`https://cloudflare-dns.com/dns-query?type=${type}&name=${domain}`, {
          headers: { 'accept': 'application/dns-json' }
        });
        if (res.ok) {
          const data = await res.json();
          if (data.Answer && data.Answer.length > 0) {
            results[type] = data.Answer.map(a => a.data).filter(d => d);
            hasRecords = true;
          }
        }
      } catch (e) {
        console.log(`DNS ${type} query failed:`, e);
      }
    }
    
    if (!hasRecords) {
      dnsContent.innerHTML = `
        <div class="thumb-placeholder" style="padding:10px">
          <div class="emoji" style="font-size:1.2rem">❌</div>
          <div style="font-size:0.7rem">No DNS records found<br>Domain may not be configured</div>
        </div>`;
      return;
    }
    
    // Build output
    let html = '';
    
    // A record - check if resolves
    if (results.A?.length) {
      const ip = results.A[0];
      const parkedInfo = await checkParkedDomain(ip);
      
      if (parkedInfo) {
        html += `<div class="dns-row">
          <div class="dns-type">A</div>
          <div class="dns-value">${ip} <span class="dns-badge" style="background:var(--warn-dim);color:var(--warn)">Parked</span></div>
        </div>`;
        html += `<div class="dns-row" style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border)">
          <div class="dns-type" style="color:var(--warn)">💡</div>
          <div class="dns-value" style="color:var(--warn)">${parkedInfo}</div>
        </div>`;
      } else {
        html += `<div class="dns-row"><div class="dns-type">A</div><div class="dns-value">${ip}</div></div>`;
        results.A.slice(1).forEach(ip => {
          html += `<div class="dns-row"><div class="dns-type"></div><div class="dns-value">${ip}</div></div>`;
        });
      }
    }
    
    // AAAA record
    if (results.AAAA?.length) {
      results.AAAA.forEach(ip => {
        html += `<div class="dns-row"><div class="dns-type">AAAA</div><div class="dns-value">${ip}</div></div>`;
      });
    }
    
    // MX record - important signal
    if (results.MX?.length) {
      results.MX.sort((a, b) => {
        const prefA = parseInt(a.split(' ')[0]);
        const prefB = parseInt(b.split(' ')[0]);
        return prefA - prefB;
      });
      results.MX.forEach(mx => {
        const [pref, server] = mx.split(' ');
        html += `<div class="dns-row"><div class="dns-type">MX</div><div class="dns-value">${server}<span class="dns-badge active">has mail</span></div></div>`;
      });
    }
    
    // NS records
    if (results.NS?.length) {
      results.NS.forEach(ns => {
        html += `<div class="dns-row"><div class="dns-type">NS</div><div class="dns-value">${ns}</div></div>`;
      });
    }
    
    // CNAME
    if (results.CNAME?.length) {
      results.CNAME.forEach(cname => {
        html += `<div class="dns-row"><div class="dns-type">CNAME</div><div class="dns-value">${cname}</div></div>`;
      });
    }
    
    // TXT - show first one if exists (often SPF/DMARC)
    if (results.TXT?.length) {
      const txt = results.TXT[0].substring(0, 50) + (results.TXT[0].length > 50 ? '...' : '');
      html += `<div class="dns-row"><div class="dns-type">TXT</div><div class="dns-value" style="font-size:0.6rem">${txt}</div></div>`;
    }
    
    // Add interpretation
    if (!results.A?.length && results.MX?.length) {
      html += `<div class="dns-row" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border)">
        <div class="dns-type" style="color:var(--accent)">💡</div>
        <div class="dns-value" style="color:var(--accent)">Domain has mail servers but no website — likely active</div>
      </div>`;
    }
    
    dnsContent.innerHTML = html;
    
  } catch (e) {
    dnsContent.innerHTML = `
      <div class="thumb-placeholder" style="padding:10px">
        <div class="emoji" style="font-size:1.2rem">🔌</div>
        <div style="font-size:0.7rem">Could not query DNS</div>
      </div>`;
  }
}

// Check if IP belongs to known parking services
async function checkParkedDomain(ip) {
  // Known parking service IP ranges (partial list - common ones)
  const parkingPatterns = [
    // GoDaddy parking
    { ip: '208.109.0.0/16', name: 'GoDaddy Parking' },
    { ip: '184.168.0.0/16', name: 'GoDaddy Parking' },
    { ip: '173.201.0.0/16', name: 'GoDaddy Parking' },
    // Sedo
    { ip: '91.121.0.0/16', name: 'Sedo' },
    { ip: '82.98.0.0/16', name: 'Sedo' },
    // Namecheap parking
    { ip: '216.99.0.0/16', name: 'Namecheap Parking' },
    { ip: '198.99.0.0/16', name: 'Namecheap Parking' },
    // Domain.com parking
    { ip: '65.55.0.0/16', name: 'Domain.com Parking' },
    // Hover
    { ip: '107.6.0.0/16', name: 'Hover/DreamHost Parking' },
    // Cloudflare (some parked domains go through Cloudflare)
    // We'll check hostname instead
  ];
  
  try {
    // Try reverse DNS to get hostname
    const res = await fetch(`https://cloudflare-dns.com/dns-query?type=PTR&name=${ip.split('.').reverse().join('.')}.in-addr.arpa`, {
      headers: { 'accept': 'application/dns-json' }
    });
    
    if (res.ok) {
      const data = await res.json();
      const ptr = data.Answer?.[0]?.data?.replace(/\.$/, '').toLowerCase() || '';
      
      // Check for parking service patterns in hostname
      if (ptr.includes('sedo') || ptr.includes('sedoparking')) {
        return 'Listed on Sedo - may be for sale';
      }
      if (ptr.includes('godaddy') || ptr.includes('parking')) {
        return 'GoDaddy parked domain - possibly for sale';
      }
      if (ptr.includes('namecheap') || ptr.includes('whoisguard')) {
        return 'Namecheap parked domain';
      }
      if (ptr.includes('domain.com') || ptr.includes('domainsponsor')) {
        return 'Domain parking service';
      }
    }
    
    // Also check if IP is in known ranges (simplified check)
    // In production, you'd use a more complete IP range database
    
  } catch (e) {
    console.log('Parked check failed:', e);
  }
  
  return null;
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
checkDNS(domain);
