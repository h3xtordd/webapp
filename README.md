# NEXUS // TECH — Full-Stack TechShop Web Application

A complete, production-styled **Tech E-Commerce Storefront + Admin Backend Console + REST API** engineered for instant GitHub upload, local full-stack execution (PHP / XAMPP / Node.js), and zero-config static hosting (GitHub Pages).

---

## Key Features

### 1. Modern 2026 CSS Architecture (`css/styles.css`)
- **Native CSS Cascade Layers (`@layer`)**: Cleanly isolated `reset`, `tokens`, `base`, `layout`, `components`, `admin`, and `utilities` layers with zero preprocessor build steps.
- **Bento Grid Showcase**: Asymmetric 12-column flagship hardware showcase with live rebate countdown and system status telemetry.
- **CSS Container Queries (`@container`)**: Modular product cards automatically adapt from vertical grid cards to wide horizontal specification cards when toggling Grid / List view.
- **OLED Dark & High-Contrast Light Themes**: Instant theme switching persisted in `localStorage`, paired with fluid `clamp()` typography and `prefers-reduced-motion` accessibility.

### 2. Full Storefront (`index.html` + `js/store.js`)
- **10 Bundled Local Studio Product & Hero Images (`assets/images/*.png`)**: 100% self-contained inside the repository—no broken external image links.
- **Live Instant Search (`/`)**: Keyboard-accessible search dropdown with thumbnails, SKUs, and direct product launch.
- **Interactive Hardware Configurator**: Select RAM/Storage, Switch Weights, Editions, or Finishes with real-time dynamic pricing and variant SKU tracking.
- **Side-by-Side Specs Comparison**: Compare up to 3 hardware products across technical specifications, price, and ratings.
- **Wishlist, Slide-Over Cart & Promo Rebates**: Built-in promo codes (`NEXUS10`, `CYBER50`, `VIP20`), free express shipping progress indicator, and real-time stock validation.
- **Frictionless Checkout & Live Order Telemetry**: Generates unique order tracking IDs (`NX-2026-XXXX`), deducts inventory stock live, and includes visual 4-stage order tracking (`Pending` → `Processing` → `Shipped` → `Delivered`) + verified customer reviews.

### 3. Full Admin Backend Console (`admin.html` + `js/admin.js`)
- **Role-Protected Admin Login**: Authenticated admin dashboard with executive KPIs (Net Revenue, Orders, Active SKUs, Low-Stock Alerts) and Category Value visual bar charts.
- **Full Product CRUD + Real Image Upload**: Drag-and-drop or file-picker image uploader (`POST /api/upload` saving directly to `assets/images/uploads/`), bundled preset image gallery, inline stock steppers (`-1` / `+5` / `+10 Restock`), technical specs editor, and variant configurator builder.
- **Order Fulfillment Pipeline**: Filter/search orders, inspect itemized customer invoices, and update order statuses (cancelling an order automatically restores reserved product stock).
- **Promo Code Manager & JSON Database Backup/Restore**: Create/pause/delete coupons and export/import full JSON snapshots.

---

## Default Credentials

| Portal | Email | Password |
| :--- | :--- | :--- |
| **Admin Console (`admin.html`)** | `admin@nexustech.io` | `admin123` |
| **Demo Customer (`index.html`)** | `alex.mercer@example.com` | `password123` |

---

## Quick Start (3 Ways to Run)

### Option A: One-Click Windows Full-Stack Server
Double-click **`start-server.bat`** (auto-detects PHP / XAMPP or Node.js and launches `http://localhost:8080`).

### Option B: Run with Node.js (Zero Dependencies) or PHP CLI / XAMPP
```bash
# Using Node.js (v18+, no npm install required):
node backend/server.js

# Or using PHP CLI:
php -S localhost:8080 backend/router.php
```
Then open:
- **Storefront**: `http://localhost:8080/index.html`
- **Admin Console**: `http://localhost:8080/admin.html`

*(You can also copy the project folder straight into XAMPP `htdocs/` — `.htaccess` automatically routes `/api/*` to `backend/api.php`.)*

### Option C: GitHub Pages / Direct Static Open
`js/api.js` features a **Dual-Mode Hybrid Engine**: if deployed statically to **GitHub Pages** (or opened directly via `index.html`), it automatically activates its persistent browser database pre-seeded with `js/seed-data.js` so **100% of Storefront and Admin CRUD + Image Upload features work without a backend server**.

---

## Upload to GitHub

```bash
git init
git add .
git commit -m "feat: full-stack NEXUS TechShop storefront, admin console, local images, and dual-mode REST API"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

---

## Project Structure

```text
├── index.html                  # Customer Storefront SPA
├── admin.html                  # Admin Backend Management Console
├── css/
│   └── styles.css              # Modern CSS (@layer, @container, Bento Grid, Dark/Light themes)
├── js/
│   ├── seed-data.js            # Initial hardware catalog, specs, variants, coupons & sample orders
│   ├── api.js                  # Dual-Mode API client (Live REST API + GitHub Pages Local DB fallback)
│   ├── store.js                # Storefront UI, configurator, compare, cart, checkout & tracking
│   └── admin.js                # Admin analytics, Product CRUD + Image Upload, Orders & DB Backup
├── assets/
│   └── images/                 # 10 local studio PNG hardware assets + uploads/ directory
├── backend/
│   ├── api.php                 # Full PHP REST API + file image upload
│   ├── router.php              # PHP built-in server router
│   ├── server.js               # Zero-dependency Node.js REST API + static server
│   └── data/db.json            # Persistent JSON database
├── .htaccess                   # Apache / XAMPP API rewrite rule
├── .gitignore                  # Clean Git tracking rules
├── package.json                # Node scripts metadata
└── start-server.bat            # 1-click Windows full-stack server launcher
```
