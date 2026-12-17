/**
 * NEXUS // TECH — Zero-Dependency Node.js Full-Stack Server (Node 18+)
 * Serves static frontend + exact same /api/* REST endpoints & backend/data/db.json as PHP!
 * Run: node backend/server.js
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 8080;
const ROOT_DIR = path.resolve(__dirname, '..');
const DB_FILE = path.join(__dirname, 'data', 'db.json');
const UPLOAD_DIR = path.join(ROOT_DIR, 'assets', 'images', 'uploads');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function readDb() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {
    return { categories: [], products: [], coupons: [], orders: [], users: [] };
  }
}

function writeDb(data) {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end(JSON.stringify(payload));
}

function parseBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size < 15 * 1024 * 1024) chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function sha256(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    });
    return res.end();
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  // API Handler
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    const route = pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');
    const parts = route ? route.split('/') : [];
    const resource = parts[0] || 'health';
    const id = parts[1] ? decodeURIComponent(parts[1]) : null;
    const sub = parts[2] || null;
    const method = req.method.toUpperCase();

    if (resource === 'health') {
      return sendJson(res, 200, { ok: true, engine: 'node', version: process.version, timestamp: new Date().toISOString() });
    }

    const db = readDb();

    if (resource === 'bootstrap' && method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        categories: db.categories || [],
        products: db.products || [],
        coupons: (db.coupons || []).filter((c) => c.active)
      });
    }

    if (resource === 'auth' && method === 'POST') {
      const body = await parseBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const pass = String(body.password || '');

      if (id === 'login') {
        const hash = sha256(pass);
        const user = (db.users || []).find((u) => u.email.toLowerCase() === email && u.passwordHash === hash);
        if (!user) return sendJson(res, 401, { ok: false, error: 'Invalid email or password.' });
        const safeUser = { id: user.id, name: user.name, email: user.email, role: user.role };
        const token = Buffer.from(JSON.stringify({ uid: user.id, role: user.role })).toString('base64');
        return sendJson(res, 200, { ok: true, user: safeUser, token });
      }

      if (id === 'register') {
        const name = String(body.name || '').trim();
        if (!name || !email || pass.length < 4) {
          return sendJson(res, 400, { ok: false, error: 'Name, email, and 4+ char password required.' });
        }
        if ((db.users || []).some((u) => u.email.toLowerCase() === email)) {
          return sendJson(res, 409, { ok: false, error: 'Email already registered.' });
        }
        const newUser = {
          id: 'usr-' + crypto.randomBytes(4).toString('hex'),
          name,
          email,
          passwordHash: sha256(pass),
          role: 'customer'
        };
        db.users = db.users || [];
        db.users.push(newUser);
        writeDb(db);
        const safeUser = { id: newUser.id, name, email, role: 'customer' };
        const token = Buffer.from(JSON.stringify({ uid: newUser.id, role: 'customer' })).toString('base64');
        return sendJson(res, 201, { ok: true, user: safeUser, token });
      }
    }

    if (resource === 'upload' && method === 'POST') {
      const body = await parseBody(req);
      const dataUrl = String(body.dataUrl || '');
      const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      const mimeMap = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
      if (!match || !mimeMap[match[1].toLowerCase()]) {
        return sendJson(res, 400, { ok: false, error: 'Valid PNG, JPG, WEBP, or GIF dataUrl required.' });
      }
      const ext = mimeMap[match[1].toLowerCase()];
      const filename = `img-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
      fs.writeFileSync(path.join(UPLOAD_DIR, filename), Buffer.from(match[2], 'base64'));
      return sendJson(res, 201, { ok: true, url: `assets/images/uploads/${filename}` });
    }

    if (resource === 'products') {
      if (method === 'GET') {
        if (id) {
          const prod = (db.products || []).find((p) => p.id === id);
          return prod ? sendJson(res, 200, { ok: true, product: prod }) : sendJson(res, 404, { ok: false, error: 'Not found' });
        }
        return sendJson(res, 200, { ok: true, products: db.products || [] });
      }

      if (method === 'POST' && id && sub === 'reviews') {
        const body = await parseBody(req);
        const prod = (db.products || []).find((p) => p.id === id);
        if (!prod) return sendJson(res, 404, { ok: false, error: 'Product not found.' });
        const rating = Math.max(1, Math.min(5, Number(body.rating) || 5));
        const comment = String(body.comment || '').trim();
        if (!comment) return sendJson(res, 400, { ok: false, error: 'Review comment required.' });
        const rev = {
          id: 'rev-' + crypto.randomBytes(3).toString('hex'),
          author: String(body.author || 'Verified Buyer').trim() || 'Verified Buyer',
          rating,
          date: new Date().toISOString().slice(0, 10),
          comment
        };
        prod.reviews = prod.reviews || [];
        prod.reviews.unshift(rev);
        const prevCount = Number(prod.reviewCount) || 0;
        const prevRating = Number(prod.rating) || 5;
        prod.reviewCount = prevCount + 1;
        prod.rating = Number((((prevRating * prevCount) + rating) / prod.reviewCount).toFixed(1));
        writeDb(db);
        return sendJson(res, 201, { ok: true, product: prod, review: rev });
      }

      if (method === 'POST' && !id) {
        const body = await parseBody(req);
        if (!body.name) return sendJson(res, 400, { ok: false, error: 'Product name required.' });
        const newProd = {
          id: 'prod-' + crypto.randomBytes(4).toString('hex'),
          sku: String(body.sku || 'NX-' + crypto.randomBytes(2).toString('hex').toUpperCase()),
          name: String(body.name).trim(),
          category: String(body.category || 'components'),
          brand: String(body.brand || 'NEXUS LABS').trim(),
          price: Number(body.price) || 0,
          originalPrice: Number(body.originalPrice || body.price) || 0,
          stock: Math.max(0, parseInt(body.stock, 10) || 0),
          rating: 5.0,
          reviewCount: 1,
          featured: Boolean(body.featured),
          badge: String(body.badge || '').trim(),
          image: String(body.image || 'assets/images/prod-laptop.png').trim(),
          shortDesc: String(body.shortDesc || '').trim(),
          description: String(body.description || '').trim(),
          specs: body.specs && typeof body.specs === 'object' ? body.specs : {},
          options: Array.isArray(body.options) ? body.options : [],
          reviews: []
        };
        db.products.unshift(newProd);
        writeDb(db);
        return sendJson(res, 201, { ok: true, product: newProd });
      }

      if ((method === 'PUT' || method === 'PATCH') && id) {
        const body = await parseBody(req);
        const idx = (db.products || []).findIndex((p) => p.id === id);
        if (idx === -1) return sendJson(res, 404, { ok: false, error: 'Product not found.' });
        db.products[idx] = { ...db.products[idx], ...body, id };
        writeDb(db);
        return sendJson(res, 200, { ok: true, product: db.products[idx] });
      }

      if (method === 'DELETE' && id) {
        db.products = (db.products || []).filter((p) => p.id !== id);
        writeDb(db);
        return sendJson(res, 200, { ok: true, deletedId: id });
      }
    }

    if (resource === 'orders') {
      if (method === 'GET') {
        if (id) {
          const order = (db.orders || []).find((o) => o.id.toLowerCase() === id.toLowerCase());
          return order ? sendJson(res, 200, { ok: true, order }) : sendJson(res, 404, { ok: false, error: 'Order not found.' });
        }
        const email = (parsedUrl.searchParams.get('email') || '').trim().toLowerCase();
        const orders = email
          ? (db.orders || []).filter((o) => (o.customer?.email || '').toLowerCase() === email)
          : (db.orders || []);
        return sendJson(res, 200, { ok: true, orders });
      }

      if (method === 'POST') {
        const body = await parseBody(req);
        const items = Array.isArray(body.items) ? body.items : [];
        if (!items.length) return sendJson(res, 400, { ok: false, error: 'Cart is empty.' });

        for (const item of items) {
          const prod = (db.products || []).find((p) => p.id === item.productId);
          if (prod) {
            if (prod.stock < item.qty) {
              return sendJson(res, 400, { ok: false, error: `Insufficient stock for ${prod.name}.` });
            }
            prod.stock = Math.max(0, prod.stock - item.qty);
          }
        }

        const newOrder = {
          id: `NX-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
          createdAt: new Date().toISOString(),
          status: 'Pending',
          customer: body.customer || {},
          shippingMethod: body.shippingMethod || 'standard',
          paymentMethod: body.paymentMethod || 'card',
          couponCode: body.couponCode || '',
          subtotal: Number(body.subtotal) || 0,
          discount: Number(body.discount) || 0,
          shippingCost: Number(body.shippingCost) || 0,
          tax: Number(body.tax) || 0,
          total: Number(body.total) || 0,
          items
        };
        db.orders.unshift(newOrder);
        writeDb(db);
        return sendJson(res, 201, { ok: true, order: newOrder });
      }

      if ((method === 'PATCH' || method === 'PUT') && id) {
        const body = await parseBody(req);
        const order = (db.orders || []).find((o) => o.id === id);
        if (!order) return sendJson(res, 404, { ok: false, error: 'Order not found.' });
        if (body.status && order.status !== 'Cancelled' && body.status === 'Cancelled') {
          for (const item of order.items || []) {
            const prod = (db.products || []).find((p) => p.id === item.productId);
            if (prod) prod.stock += Number(item.qty) || 1;
          }
        }
        if (body.status) order.status = body.status;
        writeDb(db);
        return sendJson(res, 200, { ok: true, order });
      }

      if (method === 'DELETE' && id) {
        db.orders = (db.orders || []).filter((o) => o.id !== id);
        writeDb(db);
        return sendJson(res, 200, { ok: true, deletedId: id });
      }
    }

    if (resource === 'coupons') {
      if (method === 'GET') return sendJson(res, 200, { ok: true, coupons: db.coupons || [] });
      if (method === 'POST') {
        const body = await parseBody(req);
        const code = String(body.code || '').trim().toUpperCase();
        if (!code) return sendJson(res, 400, { ok: false, error: 'Code required.' });
        if ((db.coupons || []).some((c) => c.code.toUpperCase() === code)) {
          return sendJson(res, 409, { ok: false, error: 'Coupon already exists.' });
        }
        const coupon = {
          code,
          type: body.type === 'fixed' ? 'fixed' : 'percent',
          value: Math.max(1, Number(body.value) || 10),
          minSubtotal: Math.max(0, Number(body.minSubtotal) || 0),
          active: body.active !== false,
          description: String(body.description || '').trim()
        };
        db.coupons.push(coupon);
        writeDb(db);
        return sendJson(res, 201, { ok: true, coupon });
      }
      if (method === 'PATCH' && id) {
        const body = await parseBody(req);
        const coupon = (db.coupons || []).find((c) => c.code.toLowerCase() === id.toLowerCase());
        if (!coupon) return sendJson(res, 404, { ok: false, error: 'Coupon not found.' });
        if (typeof body.active === 'boolean') coupon.active = body.active;
        writeDb(db);
        return sendJson(res, 200, { ok: true, coupon });
      }
      if (method === 'DELETE' && id) {
        db.coupons = (db.coupons || []).filter((c) => c.code.toLowerCase() !== id.toLowerCase());
        writeDb(db);
        return sendJson(res, 200, { ok: true, deletedCode: id });
      }
    }

    if (resource === 'stats' && method === 'GET') {
      const statusCounts = { Pending: 0, Processing: 0, Shipped: 0, Delivered: 0, Cancelled: 0 };
      let revenue = 0;
      for (const o of db.orders || []) {
        if (statusCounts[o.status] !== undefined) statusCounts[o.status]++;
        if (o.status !== 'Cancelled') revenue += Number(o.total) || 0;
      }
      const lowStockProducts = (db.products || []).filter((p) => Number(p.stock) <= 8);
      return sendJson(res, 200, {
        ok: true,
        totalRevenue: Number(revenue.toFixed(2)),
        totalOrders: (db.orders || []).length,
        totalProducts: (db.products || []).length,
        lowStockCount: lowStockProducts.length,
        statusCounts,
        lowStockProducts
      });
    }

    if (resource === 'db') {
      if (id === 'export' && method === 'GET') {
        const { users, ...exportData } = db;
        return sendJson(res, 200, { ok: true, data: exportData });
      }
      if (id === 'import' && method === 'POST') {
        const body = await parseBody(req);
        if (!body.data || !Array.isArray(body.data.products)) {
          return sendJson(res, 400, { ok: false, error: 'Invalid backup payload.' });
        }
        db.products = body.data.products;
        if (body.data.categories) db.categories = body.data.categories;
        if (body.data.coupons) db.coupons = body.data.coupons;
        if (body.data.orders) db.orders = body.data.orders;
        writeDb(db);
        return sendJson(res, 200, { ok: true });
      }
    }

    return sendJson(res, 404, { ok: false, error: 'Endpoint not found.' });
  }

  // Static File Server
  let safePath = path.normalize(pathname === '/' ? '/index.html' : pathname).replace(/^(\.\.[\/\\])+/, '');
  const fullPath = path.join(ROOT_DIR, safePath);
  if (!fullPath.startsWith(ROOT_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('404 Not Found');
  }
  const ext = path.extname(fullPath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(fullPath).pipe(res);
});

server.listen(PORT, () => {
  console.log(`NEXUS // TECH Full-Stack Server running at http://localhost:${PORT}`);
  console.log(`Storefront: http://localhost:${PORT}/index.html`);
  console.log(`Admin Panel: http://localhost:${PORT}/admin.html`);
});
