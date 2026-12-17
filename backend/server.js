const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 8080;
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const SECRET_FILE = path.join(DATA_DIR, '.secret.key');
const UPLOAD_DIR = path.join(ROOT_DIR, 'assets', 'images', 'uploads');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true, mode: 0o755 });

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
  '.ico': 'image/x-icon'
};

const loginAttempts = new Map();

function getSecretKey() {
  if (fs.existsSync(SECRET_FILE)) {
    const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (existing.length >= 64) return existing;
  }
  const secret = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, secret, { encoding: 'utf8', mode: 0o600 });
  return secret;
}

const SECRET_KEY = getSecretKey();

function base64UrlEncode(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

function hashPasswordPbkdf2(password, saltHex = null, iterations = 100000) {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const dk = crypto.pbkdf2Sync(password, salt, iterations, 32, 'sha256').toString('hex');
  return `pbkdf2:${iterations}:${salt}:${dk}`;
}

function verifyPasswordHash(password, stored) {
  if (!stored || typeof stored !== 'string') return false;
  if (stored.startsWith('pbkdf2:')) {
    const parts = stored.split(':');
    if (parts.length !== 4) return false;
    const iters = Math.max(1000, parseInt(parts[1], 10) || 100000);
    const salt = parts[2];
    const expected = Buffer.from(parts[3], 'hex');
    const actual = crypto.pbkdf2Sync(password, salt, iters, 32, 'sha256');
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  }
  if (/^[a-f0-9]{64}$/i.test(stored)) {
    const expected = Buffer.from(stored, 'hex');
    const actual = crypto.createHash('sha256').update(password).digest();
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  }
  return false;
}

function passwordVersionTag(hash) {
  return crypto.createHash('sha256').update(String(hash || '')).digest('hex').slice(0, 12);
}

function issueToken(user) {
  const ttl = user.role === 'admin' ? 7200 : 86400;
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(JSON.stringify({
    uid: user.id,
    email: user.email,
    role: user.role,
    pwv: passwordVersionTag(user.passwordHash),
    iat: now,
    exp: now + ttl,
    jti: crypto.randomBytes(8).toString('hex')
  }));
  const sig = base64UrlEncode(crypto.createHmac('sha256', SECRET_KEY).update(`${header}.${payload}`).digest());
  return `${header}.${payload}.${sig}`;
}

function authenticateUser(req, db) {
  const auth = String(req.headers.authorization || '').trim();
  const match = auth.match(/^Bearer\s+([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/);
  if (!match) return null;
  const [h, p, s] = match[1].split('.');
  const expectedSig = base64UrlEncode(crypto.createHmac('sha256', SECRET_KEY).update(`${h}.${p}`).digest());
  const sigBufA = Buffer.from(s);
  const sigBufB = Buffer.from(expectedSig);
  if (sigBufA.length !== sigBufB.length || !crypto.timingSafeEqual(sigBufA, sigBufB)) return null;
  try {
    const claims = JSON.parse(base64UrlDecode(p).toString('utf8'));
    if (!claims.uid || !claims.exp || claims.exp < Math.floor(Date.now() / 1000)) return null;
    const user = (db.users || []).find((u) => u.id === claims.uid);
    if (!user || claims.pwv !== passwordVersionTag(user.passwordHash)) return null;
    return user;
  } catch {
    return null;
  }
}

function detectImageType(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) return 'gif';
  if (
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
    buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
  ) return 'webp';
  return null;
}

function cleanText(val, maxLen = 300) {
  return String(val ?? '').replace(/<[^>]*>/g, '').trim().slice(0, maxLen);
}

function maskOrderForPublic(order) {
  const email = String(order.customer?.email || '');
  const at = email.indexOf('@');
  const maskedEmail = at > 1 ? `${email.slice(0, 2)}***${email.slice(at)}` : '***';
  const parts = String(order.customer?.name || 'Customer').trim().split(/\s+/);
  const maskedName = parts[0] + (parts[1] ? ` ${parts[1][0]}.` : '');
  return {
    ...order,
    customer: {
      name: maskedName,
      email: maskedEmail,
      phone: '***',
      address: 'Protected — Sign in to view full delivery address'
    }
  };
}

function readDb() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {
    return { categories: [], products: [], coupons: [], orders: [], users: [] };
  }
}

function writeDb(data) {
  const tmp = `${DB_FILE}.tmp.${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

function securityHeaders(req) {
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
  };
  const origin = req.headers.origin;
  const hostOrigin = `http://${req.headers.host || `localhost:${PORT}`}`;
  if (origin && origin === hostOrigin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }
  headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
  headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-Nexus-Client';
  return headers;
}

function sendJson(req, res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    ...securityHeaders(req),
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    ...extraHeaders
  });
  res.end(JSON.stringify(payload));
}

function parseBody(req, maxBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function checkRateLimit(ip) {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const recent = (loginAttempts.get(ip) || []).filter((ts) => now - ts < windowMs);
  loginAttempts.set(ip, recent);
  if (recent.length >= 5) {
    return Math.ceil((windowMs - (now - recent[0])) / 1000);
  }
  return 0;
}

function recordAttempt(ip, success) {
  if (success) {
    loginAttempts.delete(ip);
    return;
  }
  const arr = loginAttempts.get(ip) || [];
  arr.push(Date.now());
  loginAttempts.set(ip, arr);
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, securityHeaders(req));
    return res.end();
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;
  const method = req.method.toUpperCase();

  if (pathname === '/api' || pathname.startsWith('/api/')) {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && req.headers['x-nexus-client'] !== '1') {
      return sendJson(req, res, 403, { ok: false, error: 'Forbidden cross-origin request.' });
    }

    const route = pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');
    const parts = route ? route.split('/') : [];
    const resource = parts[0] || 'health';
    const id = parts[1] ? decodeURIComponent(parts[1]) : null;
    const sub = parts[2] || null;
    const clientIp = req.socket.remoteAddress || '127.0.0.1';

    if (resource === 'health') {
      return sendJson(req, res, 200, { ok: true, engine: 'node', timestamp: new Date().toISOString() });
    }

    const db = readDb();

    if (resource === 'bootstrap' && method === 'GET') {
      return sendJson(req, res, 200, {
        ok: true,
        categories: db.categories || [],
        products: db.products || [],
        coupons: (db.coupons || []).filter((c) => c.active)
      });
    }

    if (resource === 'auth') {
      if (id === 'me' && method === 'GET') {
        const u = authenticateUser(req, db);
        if (!u) return sendJson(req, res, 401, { ok: false, error: 'Session expired.' });
        return sendJson(req, res, 200, { ok: true, user: { id: u.id, name: u.name, email: u.email, role: u.role } });
      }

      let body;
      try {
        body = await parseBody(req, 16384);
      } catch {
        return sendJson(req, res, 413, { ok: false, error: 'Payload too large.' });
      }

      if (id === 'login' && method === 'POST') {
        const retry = checkRateLimit(clientIp);
        if (retry > 0) {
          return sendJson(req, res, 429, { ok: false, error: 'Too many failed sign-in attempts. Please wait 10 minutes.' }, { 'Retry-After': String(retry) });
        }
        const email = cleanText(body.email, 180).toLowerCase();
        const pass = String(body.password || '');
        if (!email || !pass || pass.length > 200) {
          return sendJson(req, res, 400, { ok: false, error: 'Email and password are required.' });
        }
        const user = (db.users || []).find((u) => u.email.toLowerCase() === email && verifyPasswordHash(pass, u.passwordHash));
        if (!user) {
          recordAttempt(clientIp, false);
          return sendJson(req, res, 401, { ok: false, error: 'Invalid email or password.' });
        }
        recordAttempt(clientIp, true);
        const safeUser = { id: user.id, name: user.name, email: user.email, role: user.role };
        return sendJson(req, res, 200, { ok: true, user: safeUser, token: issueToken(user) });
      }

      if (id === 'register' && method === 'POST') {
        const retry = checkRateLimit(clientIp);
        if (retry > 0) {
          return sendJson(req, res, 429, { ok: false, error: 'Too many requests.' }, { 'Retry-After': String(retry) });
        }
        const name = cleanText(body.name, 120);
        const email = cleanText(body.email, 180).toLowerCase();
        const pass = String(body.password || '');
        if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || pass.length < 8 || pass.length > 200) {
          return sendJson(req, res, 400, { ok: false, error: 'Valid name, email, and password (minimum 8 characters) required.' });
        }
        if ((db.users || []).some((u) => u.email.toLowerCase() === email)) {
          return sendJson(req, res, 409, { ok: false, error: 'An account with this email already exists.' });
        }
        const newUser = {
          id: 'usr-' + crypto.randomBytes(6).toString('hex'),
          name,
          email,
          passwordHash: hashPasswordPbkdf2(pass),
          role: 'customer'
        };
        db.users = db.users || [];
        db.users.push(newUser);
        writeDb(db);
        const safeUser = { id: newUser.id, name, email, role: 'customer' };
        return sendJson(req, res, 201, { ok: true, user: safeUser, token: issueToken(newUser) });
      }

      if (id === 'change-password' && method === 'POST') {
        const authUser = authenticateUser(req, db);
        if (!authUser) return sendJson(req, res, 401, { ok: false, error: 'Authentication required.' });
        const currentPass = String(body.currentPassword || '');
        const newPass = String(body.newPassword || '');
        if (newPass.length < 8 || newPass.length > 200) {
          return sendJson(req, res, 400, { ok: false, error: 'New password must be at least 8 characters.' });
        }
        if (!verifyPasswordHash(currentPass, authUser.passwordHash)) {
          return sendJson(req, res, 401, { ok: false, error: 'Current password is incorrect.' });
        }
        authUser.passwordHash = hashPasswordPbkdf2(newPass);
        writeDb(db);
        return sendJson(req, res, 200, { ok: true, token: issueToken(authUser) });
      }
    }

    if (resource === 'upload' && method === 'POST') {
      const admin = authenticateUser(req, db);
      if (!admin) return sendJson(req, res, 401, { ok: false, error: 'Authentication required.' });
      if (admin.role !== 'admin') return sendJson(req, res, 403, { ok: false, error: 'Administrator privileges required.' });

      let body;
      try {
        body = await parseBody(req, 7 * 1024 * 1024);
      } catch {
        return sendJson(req, res, 413, { ok: false, error: 'Image exceeds 5MB upload limit.' });
      }
      const match = String(body.dataUrl || '').match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/);
      if (!match) return sendJson(req, res, 400, { ok: false, error: 'Valid base64 image required.' });
      const buffer = Buffer.from(match[1], 'base64');
      if (buffer.length > 5 * 1024 * 1024) {
        return sendJson(req, res, 413, { ok: false, error: 'Image exceeds 5MB upload limit.' });
      }
      const ext = detectImageType(buffer);
      if (!ext) {
        return sendJson(req, res, 400, { ok: false, error: 'Invalid image signature. Allowed: PNG, JPG, WEBP, GIF.' });
      }
      const filename = `img-${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${ext}`;
      fs.writeFileSync(path.join(UPLOAD_DIR, filename), buffer);
      return sendJson(req, res, 201, { ok: true, url: `assets/images/uploads/${filename}` });
    }

    if (resource === 'products') {
      if (method === 'GET') {
        if (id) {
          const prod = (db.products || []).find((p) => p.id === id);
          return prod ? sendJson(req, res, 200, { ok: true, product: prod }) : sendJson(req, res, 404, { ok: false, error: 'Not found' });
        }
        return sendJson(req, res, 200, { ok: true, products: db.products || [] });
      }

      if (method === 'POST' && id && sub === 'reviews') {
        const body = await parseBody(req, 16384);
        const prod = (db.products || []).find((p) => p.id === id);
        if (!prod) return sendJson(req, res, 404, { ok: false, error: 'Product not found.' });
        const rating = Math.max(1, Math.min(5, Number(body.rating) || 5));
        const comment = cleanText(body.comment, 600);
        if (!comment) return sendJson(req, res, 400, { ok: false, error: 'Review comment required.' });
        const rev = {
          id: 'rev-' + crypto.randomBytes(4).toString('hex'),
          author: cleanText(body.author, 80) || 'Verified Buyer',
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
        return sendJson(req, res, 201, { ok: true, product: prod, review: rev });
      }

      const admin = authenticateUser(req, db);
      if (!admin) return sendJson(req, res, 401, { ok: false, error: 'Authentication required.' });
      if (admin.role !== 'admin') return sendJson(req, res, 403, { ok: false, error: 'Administrator privileges required.' });

      if (method === 'POST' && !id) {
        const body = await parseBody(req, 65536);
        const name = cleanText(body.name, 180);
        if (!name) return sendJson(req, res, 400, { ok: false, error: 'Product name required.' });
        const newProd = {
          id: 'prod-' + crypto.randomBytes(5).toString('hex'),
          sku: cleanText(body.sku || 'NX-' + crypto.randomBytes(2).toString('hex').toUpperCase(), 40),
          name,
          category: cleanText(body.category || 'components', 40),
          brand: cleanText(body.brand || 'NEXUS LABS', 80),
          price: Math.max(0, Number(body.price) || 0),
          originalPrice: Math.max(0, Number(body.originalPrice || body.price) || 0),
          stock: Math.max(0, parseInt(body.stock, 10) || 0),
          rating: 5.0,
          reviewCount: 1,
          featured: Boolean(body.featured),
          badge: cleanText(body.badge, 30),
          image: cleanText(body.image || 'assets/images/prod-laptop.png', 500),
          shortDesc: cleanText(body.shortDesc, 300),
          description: cleanText(body.description, 2000),
          specs: body.specs && typeof body.specs === 'object' ? body.specs : {},
          options: Array.isArray(body.options) ? body.options : [],
          reviews: []
        };
        db.products.unshift(newProd);
        writeDb(db);
        return sendJson(req, res, 201, { ok: true, product: newProd });
      }

      if ((method === 'PUT' || method === 'PATCH') && id) {
        const body = await parseBody(req, 65536);
        const idx = (db.products || []).findIndex((p) => p.id === id);
        if (idx === -1) return sendJson(req, res, 404, { ok: false, error: 'Product not found.' });
        const cur = db.products[idx];
        if (body.name !== undefined) cur.name = cleanText(body.name, 180);
        if (body.sku !== undefined) cur.sku = cleanText(body.sku, 40);
        if (body.brand !== undefined) cur.brand = cleanText(body.brand, 80);
        if (body.category !== undefined) cur.category = cleanText(body.category, 40);
        if (body.badge !== undefined) cur.badge = cleanText(body.badge, 30);
        if (body.image !== undefined) cur.image = cleanText(body.image, 500);
        if (body.shortDesc !== undefined) cur.shortDesc = cleanText(body.shortDesc, 300);
        if (body.description !== undefined) cur.description = cleanText(body.description, 2000);
        if (body.price !== undefined) cur.price = Math.max(0, Number(body.price) || 0);
        if (body.originalPrice !== undefined) cur.originalPrice = Math.max(0, Number(body.originalPrice) || 0);
        if (body.stock !== undefined) cur.stock = Math.max(0, parseInt(body.stock, 10) || 0);
        if (body.featured !== undefined) cur.featured = Boolean(body.featured);
        if (body.specs && typeof body.specs === 'object') cur.specs = body.specs;
        if (Array.isArray(body.options)) cur.options = body.options;
        writeDb(db);
        return sendJson(req, res, 200, { ok: true, product: cur });
      }

      if (method === 'DELETE' && id) {
        db.products = (db.products || []).filter((p) => p.id !== id);
        writeDb(db);
        return sendJson(req, res, 200, { ok: true, deletedId: id });
      }
    }

    if (resource === 'orders') {
      if (method === 'GET') {
        const authUser = authenticateUser(req, db);
        if (id) {
          const order = (db.orders || []).find((o) => o.id.toLowerCase() === id.toLowerCase());
          if (!order) return sendJson(req, res, 404, { ok: false, error: 'Order not found.' });
          const isOwner = authUser && (authUser.role === 'admin' || (order.customer?.email || '').toLowerCase() === authUser.email.toLowerCase());
          return sendJson(req, res, 200, { ok: true, order: isOwner ? order : maskOrderForPublic(order) });
        }
        if (!authUser) return sendJson(req, res, 401, { ok: false, error: 'Sign in required to view order history.' });
        let email = (parsedUrl.searchParams.get('email') || '').trim().toLowerCase();
        if (authUser.role !== 'admin') email = authUser.email.toLowerCase();
        const orders = email
          ? (db.orders || []).filter((o) => (o.customer?.email || '').toLowerCase() === email)
          : (db.orders || []);
        return sendJson(req, res, 200, { ok: true, orders });
      }

      if (method === 'POST') {
        const body = await parseBody(req, 65536);
        const rawItems = Array.isArray(body.items) ? body.items : [];
        if (!rawItems.length || rawItems.length > 50) {
          return sendJson(req, res, 400, { ok: false, error: 'Order must contain 1 to 50 items.' });
        }
        const custName = cleanText(body.customer?.name, 120);
        const custEmail = cleanText(body.customer?.email, 180).toLowerCase();
        const custPhone = cleanText(body.customer?.phone, 40);
        const custAddr = cleanText(body.customer?.address, 300);
        if (!custName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(custEmail) || !custAddr) {
          return sendJson(req, res, 400, { ok: false, error: 'Valid customer name, email, and address required.' });
        }

        const validatedItems = [];
        let subtotal = 0;
        for (const item of rawItems) {
          const qty = parseInt(item.qty, 10) || 0;
          if (qty < 1 || qty > 99) return sendJson(req, res, 400, { ok: false, error: 'Invalid item quantity.' });
          const prod = (db.products || []).find((p) => p.id === item.productId);
          if (!prod) return sendJson(req, res, 400, { ok: false, error: 'Product not found.' });
          if (prod.stock < qty) return sendJson(req, res, 400, { ok: false, error: `Insufficient stock for ${prod.name}.` });

          const variantReq = cleanText(item.variant || 'Standard Edition', 180);
          let delta = 0;
          for (const opt of prod.options || []) {
            for (const ch of opt.choices || []) {
              if (ch.label && variantReq.includes(ch.label)) {
                delta += Number(ch.priceDelta) || 0;
                break;
              }
            }
          }
          const unitPrice = Number((Number(prod.price) + delta).toFixed(2));
          prod.stock = Math.max(0, prod.stock - qty);
          subtotal += unitPrice * qty;
          validatedItems.push({
            productId: prod.id,
            name: prod.name,
            variant: variantReq,
            price: unitPrice,
            qty,
            image: prod.image
          });
        }

        subtotal = Number(subtotal.toFixed(2));
        let couponCode = cleanText(body.couponCode, 32).toUpperCase();
        let discount = 0;
        if (couponCode) {
          const found = (db.coupons || []).find((c) => c.active && c.code.toUpperCase() === couponCode && subtotal >= Number(c.minSubtotal || 0));
          if (found) {
            const rawDisc = found.type === 'percent' ? subtotal * (Number(found.value) / 100) : Number(found.value);
            discount = Math.min(subtotal, Number(rawDisc.toFixed(2)));
          } else {
            couponCode = '';
          }
        }

        const afterDisc = Math.max(0, subtotal - discount);
        const shippingMethod = body.shippingMethod === 'express' ? 'express' : 'standard';
        const paymentMethod = ['card', 'qr', 'cod'].includes(body.paymentMethod) ? body.paymentMethod : 'card';
        const shippingCost = afterDisc > 0 && shippingMethod === 'express' && afterDisc < 500 ? 25 : 0;
        const tax = Number((afterDisc * 0.08).toFixed(2));
        const total = Number((afterDisc + shippingCost + tax).toFixed(2));

        const newOrder = {
          id: `NX-${new Date().getUTCFullYear()}-${crypto.randomInt(1000, 9999)}`,
          createdAt: new Date().toISOString(),
          status: 'Pending',
          customer: { name: custName, email: custEmail, phone: custPhone, address: custAddr },
          shippingMethod,
          paymentMethod,
          couponCode,
          subtotal,
          discount,
          shippingCost,
          tax,
          total,
          items: validatedItems
        };
        db.orders.unshift(newOrder);
        writeDb(db);
        return sendJson(req, res, 201, { ok: true, order: newOrder });
      }

      const admin = authenticateUser(req, db);
      if (!admin) return sendJson(req, res, 401, { ok: false, error: 'Authentication required.' });
      if (admin.role !== 'admin') return sendJson(req, res, 403, { ok: false, error: 'Administrator privileges required.' });

      if ((method === 'PATCH' || method === 'PUT') && id) {
        const body = await parseBody(req, 8192);
        const allowed = ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
        if (!allowed.includes(body.status)) return sendJson(req, res, 400, { ok: false, error: 'Invalid status.' });
        const order = (db.orders || []).find((o) => o.id === id);
        if (!order) return sendJson(req, res, 404, { ok: false, error: 'Order not found.' });
        if (order.status !== 'Cancelled' && body.status === 'Cancelled') {
          for (const item of order.items || []) {
            const prod = (db.products || []).find((p) => p.id === item.productId);
            if (prod) prod.stock += Number(item.qty) || 1;
          }
        }
        order.status = body.status;
        writeDb(db);
        return sendJson(req, res, 200, { ok: true, order });
      }

      if (method === 'DELETE' && id) {
        db.orders = (db.orders || []).filter((o) => o.id !== id);
        writeDb(db);
        return sendJson(req, res, 200, { ok: true, deletedId: id });
      }
    }

    if (resource === 'coupons') {
      const admin = authenticateUser(req, db);
      if (!admin) return sendJson(req, res, 401, { ok: false, error: 'Authentication required.' });
      if (admin.role !== 'admin') return sendJson(req, res, 403, { ok: false, error: 'Administrator privileges required.' });

      if (method === 'GET') return sendJson(req, res, 200, { ok: true, coupons: db.coupons || [] });
      if (method === 'POST') {
        const body = await parseBody(req, 8192);
        const code = cleanText(body.code, 32).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        if (!code) return sendJson(req, res, 400, { ok: false, error: 'Code required.' });
        if ((db.coupons || []).some((c) => c.code.toUpperCase() === code)) {
          return sendJson(req, res, 409, { ok: false, error: 'Coupon already exists.' });
        }
        const type = body.type === 'fixed' ? 'fixed' : 'percent';
        const value = Math.max(1, Number(body.value) || 10);
        if (type === 'percent' && value > 90) {
          return sendJson(req, res, 400, { ok: false, error: 'Percentage discount cannot exceed 90%.' });
        }
        const coupon = {
          code,
          type,
          value,
          minSubtotal: Math.max(0, Number(body.minSubtotal) || 0),
          active: body.active !== false,
          description: cleanText(body.description, 180)
        };
        db.coupons.push(coupon);
        writeDb(db);
        return sendJson(req, res, 201, { ok: true, coupon });
      }
      if (method === 'PATCH' && id) {
        const body = await parseBody(req, 4096);
        const coupon = (db.coupons || []).find((c) => c.code.toLowerCase() === id.toLowerCase());
        if (!coupon) return sendJson(req, res, 404, { ok: false, error: 'Coupon not found.' });
        if (typeof body.active === 'boolean') coupon.active = body.active;
        writeDb(db);
        return sendJson(req, res, 200, { ok: true, coupon });
      }
      if (method === 'DELETE' && id) {
        db.coupons = (db.coupons || []).filter((c) => c.code.toLowerCase() !== id.toLowerCase());
        writeDb(db);
        return sendJson(req, res, 200, { ok: true, deletedCode: id });
      }
    }

    if (resource === 'stats' && method === 'GET') {
      const admin = authenticateUser(req, db);
      if (!admin) return sendJson(req, res, 401, { ok: false, error: 'Authentication required.' });
      if (admin.role !== 'admin') return sendJson(req, res, 403, { ok: false, error: 'Administrator privileges required.' });

      const statusCounts = { Pending: 0, Processing: 0, Shipped: 0, Delivered: 0, Cancelled: 0 };
      let revenue = 0;
      for (const o of db.orders || []) {
        if (statusCounts[o.status] !== undefined) statusCounts[o.status]++;
        if (o.status !== 'Cancelled') revenue += Number(o.total) || 0;
      }
      const lowStockProducts = (db.products || []).filter((p) => Number(p.stock) <= 8);
      return sendJson(req, res, 200, {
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
      const admin = authenticateUser(req, db);
      if (!admin) return sendJson(req, res, 401, { ok: false, error: 'Authentication required.' });
      if (admin.role !== 'admin') return sendJson(req, res, 403, { ok: false, error: 'Administrator privileges required.' });

      if (id === 'export' && method === 'GET') {
        const { users, ...exportData } = db;
        return sendJson(req, res, 200, { ok: true, data: exportData });
      }
      if (id === 'import' && method === 'POST') {
        const body = await parseBody(req, 5 * 1024 * 1024);
        if (!body.data || !Array.isArray(body.data.products)) {
          return sendJson(req, res, 400, { ok: false, error: 'Invalid backup payload.' });
        }
        db.products = body.data.products;
        if (Array.isArray(body.data.categories)) db.categories = body.data.categories;
        if (Array.isArray(body.data.coupons)) db.coupons = body.data.coupons;
        if (Array.isArray(body.data.orders)) db.orders = body.data.orders;
        writeDb(db);
        return sendJson(req, res, 200, { ok: true });
      }
    }

    return sendJson(req, res, 404, { ok: false, error: 'Endpoint not found.' });
  }

  if (
    /^\/(backend|\.git|\.htaccess|package\.json|start-server\.bat)/i.test(pathname) ||
    pathname.includes('/.') ||
    pathname.includes('..')
  ) {
    res.writeHead(403, { ...securityHeaders(req), 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Forbidden');
  }

  const targetRel = pathname === '/' ? '/index.html' : pathname;
  const fullPath = path.resolve(ROOT_DIR, '.' + targetRel);
  if (!fullPath.startsWith(ROOT_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404, { ...securityHeaders(req), 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('404 Not Found');
  }
  const ext = path.extname(fullPath).toLowerCase();
  if (fullPath.includes(path.join('assets', 'images', 'uploads')) && !['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) {
    res.writeHead(403, { ...securityHeaders(req), 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Forbidden');
  }
  res.writeHead(200, { ...securityHeaders(req), 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(fullPath).pipe(res);
});

server.listen(PORT, () => {
  console.log(`NEXUS // TECH Hardened Full-Stack Server running at http://localhost:${PORT}`);
});
