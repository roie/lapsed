# 👻 Lapsed

**Domain intelligence that triggers automatically when a page fails to load.**

When you visit a website and it doesn't load, Lapsed intercepts the failure and instantly shows you:
- ✅ Whether the domain is **available** or **registered** (via RDAP)
- 📋 Registration details if taken (registrar, creation date, expiry)
- 🔗 Quick links to register it if available (Namecheap, Cloudflare, GoDaddy)
- 📷 **Wayback Machine snapshot** — see what the site used to look like

---

## Installation (Developer Mode)

1. Open Chrome and go to `chrome://extensions`
2. Toggle **Developer mode** on (top right)
3. Click **Load unpacked**
4. Select this `lapsed/` folder
5. Done! Lapsed is now active.

---

## How it works

- **Automatic:** Navigate to any URL. If DNS fails (ERR_NAME_NOT_RESOLVED), Lapsed automatically replaces the error page with its own interface.
- **Manual:** Click the Lapsed icon in your toolbar to manually check any domain.

---

## Icons

The `icons/` folder needs PNG icons at 16×16, 48×48, and 128×128 pixels.  
You can generate a simple ghost icon or use any PNG — just name them `icon16.png`, `icon48.png`, `icon128.png`.

---

## APIs Used

- **RDAP:** `https://rdap.org/domain/{domain}` — free, no key needed
- **Wayback Machine:** `https://archive.org/wayback/available?url={domain}` — free, no key needed

---

## Permissions

- `webNavigation` — to detect failed page loads
- `tabs` — to redirect the failed tab to Lapsed
- `storage` — to remember recent failures
- `host_permissions` for rdap.org and archive.org
