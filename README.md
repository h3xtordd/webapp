# NEXUS // TECH — Hardened Full-Stack TechShop Web Application

A complete, security-hardened **Tech E-Commerce Storefront + Admin Backend Console + REST API** engineered for GitHub upload, local full-stack execution (PHP / XAMPP / Node.js), and static hosting (GitHub Pages).

---

## Security Architecture

- **PBKDF2-HMAC-SHA256 Password Hashing**: 100,000 iterations with per-user 128-bit cryptographic salts across PHP, Node.js, and Web Crypto Local DB modes—zero plaintext passwords in code or browser storage.
- **HMAC-SHA256 Signed Session Tokens (`HS256` JWT)**: Auto-generated 256-bit server secret (`backend/data/.secret.key`, excluded from Git via `.gitignore`) with constant-time signature verification (`hash_equals` / `crypto.timingSafeEqual`), 2-hour admin TTL, `sessionStorage` isolation, 15-minute inactivity auto-lock, and password-version (`pwv`) claims that immediately revoke older tokens upon password rotation.
- **Strict Role-Based Access Control (RBAC)**: Every administrative endpoint (`/api/products` mutations, `/api/upload`, `/api/orders` management, `/api/coupons`, `/api/stats`, `/api/db/*`) enforces verified administrator credentials.
- **Brute-Force Rate Limiting**: IP-based lockout (`429 Too Many Requests` + `Retry-After`) after 5 failed login attempts within 10 minutes.
- **Server-Side Price & Stock Integrity**: Checkout ignores client-supplied totals and recalculates base prices, variant `priceDelta`, coupon eligibility, shipping, and tax directly from the server database while atomically reserving inventory.
- **Hardened Image Uploads & File Protection**: Binary magic-byte/dimension inspection (`getimagesizefromstring` / header verification), 5MB limit, randomized filenames, script execution disabled in `assets/images/uploads/.htaccess`, and `403 Forbidden` blocking direct HTTP access to `/backend/*`, dotfiles, and configuration files.
- **Strict Content Security Policy (CSP) & Security Headers**: `script-src 'self'` blocking inline XSS/eval, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `X-Nexus-Client` CSRF header enforcement on all mutating verbs.

---

## Default Credentials

> Rotate the default administrator password immediately after deployment via **Admin Console → Security & Database → Rotate Administrator Password**.

| Portal | Email | Password |
| :--- | :--- | :--- |
| **Admin Console (`admin.html`)** | `admin@nexustech.io` | `admin123` |
| **Demo Customer (`index.html`)** | `alex.mercer@example.com` | `password123` |

---

## Quick Start

### 1. One-Click Windows Full-Stack Server
Double-click **`start-server.bat`** (auto-detects PHP / XAMPP or Node.js and launches `http://localhost:8080`).

### 2. Run via CLI (Node.js or PHP)
```bash
node backend/server.js
# or
php -S localhost:8080 backend/router.php
```
- **Storefront**: `http://localhost:8080/index.html`
- **Admin Console**: `http://localhost:8080/admin.html`

### 3. Upload to GitHub
```bash
git init
git add .
git commit -m "feat: hardened full-stack NEXUS TechShop webapp"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```
