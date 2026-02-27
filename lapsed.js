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

// RDAP Lookup
async function checkRDAP(domain) {
  const statusDisplay = document.getElementById('statusDisplay');
  const statusSub = document.getElementById('statusSub');
  const rdapDetails = document.getElementById('rdapDetails');
  const registrarLinks = document.getElementById('registrarLinks');
  const registrarGrid = document.getElementById('registrarGrid');

  try {
    const res = await fetch(`https://rdap.org/domain/${domain}`);

    if (res.status === 404) {
      statusDisplay.className = 'status-display status-available';
      statusDisplay.querySelector('.status-text').innerHTML = 'Available';
      statusSub.textContent = 'No registration found in RDAP registry';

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

    if (!res.ok) throw new Error('RDAP error: ' + res.status);

    const data = await res.json();

    statusDisplay.className = 'status-display status-taken';
    statusDisplay.querySelector('.status-text').innerHTML = 'Registered';
    statusSub.textContent = 'This domain is currently registered';

    const rows = [];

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
    const expires = data.events?.find(e => e.eventAction === 'expiration')?.eventDate;
    const updated = data.events?.find(e => e.eventAction === 'last changed')?.eventDate;

    if (created) rows.push(['Created', formatDate(created)]);
    if (expires) rows.push(['Expires', formatDate(expires)]);
    if (updated) rows.push(['Updated', formatDate(updated)]);

    const statuses = data.status;
    if (statuses?.length) rows.push(['Status', statuses.slice(0, 3).join(', ')]);

    const ns = data.nameservers?.slice(0, 2).map(n => n.ldhName?.toLowerCase()).filter(Boolean);
    if (ns?.length) rows.push(['Nameservers', ns.join('\n')]);

    if (rows.length > 0) {
      rdapDetails.classList.add('visible');
      rdapDetails.innerHTML = rows.map(([k, v]) =>
        `<div class="detail-row">
          <div class="detail-key">${k}</div>
          <div class="detail-val">${v.replace(/\n/g, '<br>')}</div>
        </div>`
      ).join('');
    }

  } catch (e) {
    statusDisplay.className = 'status-display status-error';
    statusDisplay.querySelector('.status-text').innerHTML = 'Lookup failed';
    statusSub.textContent = 'Could not reach RDAP registry. ' + e.message;
  }
}

// Wayback Machine
async function checkWayback(domain) {
  const thumb = document.getElementById('waybackThumb');
  const meta = document.getElementById('waybackMeta');

  try {
    const res = await fetch(`https://archive.org/wayback/available?url=${domain}`);
    const data = await res.json();
    const snap = data?.archived_snapshots?.closest;

    if (snap && snap.available) {
      const ts = snap.timestamp;
      const year = ts.slice(0, 4), month = ts.slice(4, 6), day = ts.slice(6, 8);
      const iframeUrl = snap.url.replace('http://', 'https://');

      thumb.innerHTML = `<iframe src="${iframeUrl}" sandbox="allow-scripts allow-same-origin" loading="lazy" title="Wayback Machine snapshot"></iframe>`;
      meta.innerHTML = `
        <div class="wayback-date">Last snapshot: <span>${year}-${month}-${day}</span></div>
        <a href="https://web.archive.org/web/*/${domain}" target="_blank" rel="noopener" class="btn btn-warn">View all snapshots →</a>
      `;
    } else {
      thumb.innerHTML = `
        <div class="thumb-placeholder">
          <div class="emoji">📭</div>
          <div>No archived snapshots found<br>for <strong>${domain}</strong></div>
        </div>`;
      meta.innerHTML = `<div class="wayback-date" style="color:var(--muted)">No Wayback Machine history</div>`;
    }
  } catch (e) {
    thumb.innerHTML = `
      <div class="thumb-placeholder">
        <div class="emoji">🔌</div>
        <div>Could not reach archive.org</div>
      </div>`;
  }
}

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch { return iso; }
}

checkRDAP(domain);
checkWayback(domain);
