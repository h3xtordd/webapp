(function () {
  const STORAGE_KEY_DB = 'nexus_tech_local_db_v2';
  const STORAGE_KEY_CUST_AUTH = 'nexus_tech_cust_auth_v2';
  const SESSION_KEY_ADMIN_AUTH = 'nexus_tech_admin_auth_v2';
  const STORAGE_KEY_LOCKOUT = 'nexus_tech_login_lock_v2';

  const SEED_USERS = [
    {
      id: 'usr-admin-1',
      name: 'System Administrator',
      email: 'admin@nexustech.io',
      passwordHash: 'pbkdf2:100000:6c5a15a705717d664f975abbddfcf0d8:3b7d624fbd89b0138c39d48a18cc02677a5eb823369735fcc670417a20adc1b0',
      role: 'admin'
    },
    {
      id: 'usr-cust-1',
      name: 'Alex Mercer',
      email: 'alex.mercer@example.com',
      passwordHash: 'pbkdf2:100000:c8b7a0637bfbc4b8137cf9f7db0414ce:828ade9cda01fdafdfe1239b9ea2dba0e58843790ba50dbc51833afb424c90e6',
      role: 'customer'
    }
  ];

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function bytesToHex(bytes) {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function randomHex(byteLen) {
    const arr = new Uint8Array(byteLen);
    crypto.getRandomValues(arr);
    return bytesToHex(arr);
  }

  async function pbkdf2Hex(password, saltHex, iterations = 100000) {
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: enc.encode(saltHex), iterations, hash: 'SHA-256' },
      keyMaterial,
      256
    );
    return bytesToHex(new Uint8Array(bits));
  }

  async function makeLocalPbkdf2(password) {
    const salt = randomHex(16);
    const dk = await pbkdf2Hex(password, salt, 100000);
    return `pbkdf2:100000:${salt}:${dk}`;
  }

  async function verifyLocalPbkdf2(password, stored) {
    if (!stored || !stored.startsWith('pbkdf2:')) return false;
    const parts = stored.split(':');
    if (parts.length !== 4) return false;
    const iters = Math.max(1000, parseInt(parts[1], 10) || 100000);
    const actual = await pbkdf2Hex(password, parts[2], iters);
    if (actual.length !== parts[3].length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i++) {
      diff |= actual.charCodeAt(i) ^ parts[3].charCodeAt(i);
    }
    return diff === 0;
  }

  async function signLocalSession(user) {
    const enc = new TextEncoder();
    const digest = await crypto.subtle.digest('SHA-256', enc.encode(`${user.id}:${user.role}:${user.passwordHash}`));
    return bytesToHex(new Uint8Array(digest));
  }

  function checkLocalRateLimit() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY_LOCKOUT) || '[]');
      const now = Date.now();
      const recent = raw.filter((ts) => now - ts < 600000);
      localStorage.setItem(STORAGE_KEY_LOCKOUT, JSON.stringify(recent));
      if (recent.length >= 5) {
        throw new Error('Too many failed sign-in attempts. Please wait 10 minutes.');
      }
    } catch (e) {
      if (e.message && e.message.includes('Too many')) throw e;
    }
  }

  function recordLocalAttempt(success) {
    if (success) {
      localStorage.removeItem(STORAGE_KEY_LOCKOUT);
      return;
    }
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY_LOCKOUT) || '[]');
      raw.push(Date.now());
      localStorage.setItem(STORAGE_KEY_LOCKOUT, JSON.stringify(raw.slice(-10)));
    } catch {}
  }

  function loadLocalDb() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_DB);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.products)) {
          if (!Array.isArray(parsed.users) || !parsed.users.length) {
            parsed.users = clone(SEED_USERS);
          }
          return parsed;
        }
      }
    } catch {}
    const seeded = clone(window.NEXUS_SEED_DATA || { categories: [], products: [], coupons: [], orders: [] });
    seeded.users = clone(SEED_USERS);
    saveLocalDb(seeded);
    return seeded;
  }

  function saveLocalDb(db) {
    try {
      localStorage.setItem(STORAGE_KEY_DB, JSON.stringify(db));
    } catch {}
  }

  function persistSession(user, token) {
    const exp = Date.now() + (user.role === 'admin' ? 7200000 : 86400000);
    const payload = JSON.stringify({ user, token, exp });
    if (user.role === 'admin') {
      sessionStorage.setItem(SESSION_KEY_ADMIN_AUTH, payload);
      localStorage.removeItem(STORAGE_KEY_CUST_AUTH);
    } else {
      localStorage.setItem(STORAGE_KEY_CUST_AUTH, payload);
    }
  }

  async function requireLocalAdmin() {
    const session = NexusAPI.getAuthSession();
    if (!session || !session.user || session.user.role !== 'admin') {
      throw new Error('Administrator authentication required.');
    }
    const db = loadLocalDb();
    const record = (db.users || []).find((u) => u.id === session.user.id && u.role === 'admin');
    if (!record) throw new Error('Invalid administrator session.');
    const expectedSig = await signLocalSession(record);
    if (session.token !== expectedSig) {
      NexusAPI.logout();
      throw new Error('Administrator session expired or invalidated.');
    }
    return record;
  }

  async function fileToOptimizedDataUrl(file, maxDim = 1000, quality = 0.86) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image file.'));
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
          resolve(canvas.toDataURL(outMime, quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  const NexusAPI = {
    mode: 'detecting',
    apiBase: 'api',
    _initPromise: null,

    async init() {
      if (this._initPromise) return this._initPromise;
      this._initPromise = (async () => {
        if (window.location.protocol === 'file:') {
          this.mode = 'local-db';
          loadLocalDb();
          return this.mode;
        }
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 1400);
          const res = await fetch(`${this.apiBase}/health`, { signal: ctrl.signal, cache: 'no-store' });
          clearTimeout(timer);
          if (res.ok) {
            const data = await res.json();
            if (data && data.ok) {
              this.mode = data.engine === 'node' ? 'live-node' : 'live-php';
              return this.mode;
            }
          }
        } catch {}
        this.mode = 'local-db';
        loadLocalDb();
        return this.mode;
      })();
      return this._initPromise;
    },

    isLive() {
      return this.mode === 'live-php' || this.mode === 'live-node';
    },

    getModeLabel() {
      if (this.mode === 'live-php') return 'Secured REST API (PHP)';
      if (this.mode === 'live-node') return 'Secured REST API (Node)';
      return 'Static / Encrypted Local DB';
    },

    async _request(path, options = {}) {
      const auth = this.getAuthSession();
      const method = (options.method || 'GET').toUpperCase();
      const headers = { ...(options.headers || {}) };
      if (!(options.body instanceof FormData) && !headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        headers['X-Nexus-Client'] = '1';
      }
      if (auth && auth.token) {
        headers['Authorization'] = `Bearer ${auth.token}`;
      }
      const res = await fetch(`${this.apiBase}/${path}`, { ...options, method, headers });
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      if (!res.ok || data.ok === false) {
        if (res.status === 401 && path !== 'auth/login' && path !== 'auth/change-password') {
          this.logout();
        }
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data;
    },

    getAuthSession() {
      try {
        const adminRaw = sessionStorage.getItem(SESSION_KEY_ADMIN_AUTH);
        if (adminRaw) {
          const parsed = JSON.parse(adminRaw);
          if (parsed && parsed.exp > Date.now()) return parsed;
          sessionStorage.removeItem(SESSION_KEY_ADMIN_AUTH);
        }
        const custRaw = localStorage.getItem(STORAGE_KEY_CUST_AUTH);
        if (custRaw) {
          const parsed = JSON.parse(custRaw);
          if (parsed && parsed.exp > Date.now()) return parsed;
          localStorage.removeItem(STORAGE_KEY_CUST_AUTH);
        }
      } catch {}
      return null;
    },

    getCurrentUser() {
      const s = this.getAuthSession();
      return s ? s.user : null;
    },

    logout() {
      sessionStorage.removeItem(SESSION_KEY_ADMIN_AUTH);
      localStorage.removeItem(STORAGE_KEY_CUST_AUTH);
    },

    async verifySession(requiredRole = null) {
      await this.init();
      const session = this.getAuthSession();
      if (!session || !session.user) return null;
      if (this.isLive()) {
        try {
          const res = await this._request('auth/me');
          if (requiredRole && res.user.role !== requiredRole) {
            return null;
          }
          return res.user;
        } catch {
          this.logout();
          return null;
        }
      }
      const db = loadLocalDb();
      const record = (db.users || []).find((u) => u.id === session.user.id);
      if (!record) {
        this.logout();
        return null;
      }
      const expected = await signLocalSession(record);
      if (session.token !== expected || (requiredRole && record.role !== requiredRole)) {
        if (session.token !== expected) this.logout();
        return null;
      }
      return { id: record.id, name: record.name, email: record.email, role: record.role };
    },

    async login(email, password) {
      await this.init();
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (this.isLive()) {
        const data = await this._request('auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: cleanEmail, password })
        });
        persistSession(data.user, data.token);
        return data.user;
      }

      checkLocalRateLimit();
      const db = loadLocalDb();
      const user = (db.users || []).find((u) => u.email.toLowerCase() === cleanEmail);
      if (!user || !(await verifyLocalPbkdf2(String(password || ''), user.passwordHash))) {
        recordLocalAttempt(false);
        throw new Error('Invalid email or password.');
      }
      recordLocalAttempt(true);
      const safeUser = { id: user.id, name: user.name, email: user.email, role: user.role };
      const sig = await signLocalSession(user);
      persistSession(safeUser, sig);
      return safeUser;
    },

    async register(name, email, password) {
      await this.init();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanName = String(name || '').trim();
      if (!cleanName || !cleanEmail || String(password || '').length < 8) {
        throw new Error('Name, valid email, and minimum 8-character password are required.');
      }
      if (this.isLive()) {
        const data = await this._request('auth/register', {
          method: 'POST',
          body: JSON.stringify({ name: cleanName, email: cleanEmail, password })
        });
        persistSession(data.user, data.token);
        return data.user;
      }

      const db = loadLocalDb();
      db.users = db.users || [];
      if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
        throw new Error('An account with this email already exists.');
      }
      const newUser = {
        id: 'usr-' + randomHex(6),
        name: cleanName,
        email: cleanEmail,
        passwordHash: await makeLocalPbkdf2(password),
        role: 'customer'
      };
      db.users.push(newUser);
      saveLocalDb(db);
      const safeUser = { id: newUser.id, name: newUser.name, email: newUser.email, role: 'customer' };
      const sig = await signLocalSession(newUser);
      persistSession(safeUser, sig);
      return safeUser;
    },

    async changePassword(currentPassword, newPassword) {
      await this.init();
      if (String(newPassword || '').length < 8) {
        throw new Error('New password must be at least 8 characters.');
      }
      const session = this.getAuthSession();
      if (!session || !session.user) {
        throw new Error('Authentication required.');
      }
      if (this.isLive()) {
        const res = await this._request('auth/change-password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword })
        });
        persistSession(session.user, res.token);
        return { ok: true };
      }

      const db = loadLocalDb();
      const user = (db.users || []).find((u) => u.id === session.user.id);
      if (!user || !(await verifyLocalPbkdf2(currentPassword, user.passwordHash))) {
        throw new Error('Current password is incorrect.');
      }
      user.passwordHash = await makeLocalPbkdf2(newPassword);
      saveLocalDb(db);
      const sig = await signLocalSession(user);
      persistSession(session.user, sig);
      return { ok: true };
    },

    async bootstrap() {
      await this.init();
      if (this.isLive()) {
        return this._request('bootstrap');
      }
      const db = loadLocalDb();
      return {
        ok: true,
        categories: db.categories || [],
        products: db.products || [],
        coupons: (db.coupons || []).filter((c) => c.active)
      };
    },

    async uploadImage(file) {
      await this.init();
      const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
      if (!file || !allowed.includes(file.type)) {
        throw new Error('Allowed image formats: PNG, JPG, WEBP, GIF.');
      }
      if (file.size > 5 * 1024 * 1024) {
        throw new Error('Image exceeds 5MB limit.');
      }
      const dataUrl = await fileToOptimizedDataUrl(file, 1000, 0.86);
      if (this.isLive()) {
        const res = await this._request('upload', {
          method: 'POST',
          body: JSON.stringify({ filename: file.name, dataUrl })
        });
        return res.url;
      }
      await requireLocalAdmin();
      return dataUrl;
    },

    async getProducts() {
      await this.init();
      if (this.isLive()) {
        const res = await this._request('products');
        return res.products || [];
      }
      return loadLocalDb().products || [];
    },

    async createProduct(payload) {
      await this.init();
      if (this.isLive()) {
        const res = await this._request('products', { method: 'POST', body: JSON.stringify(payload) });
        return res.product;
      }
      await requireLocalAdmin();
      const db = loadLocalDb();
      const newProd = {
        id: 'prod-' + randomHex(5),
        sku: payload.sku || 'NX-' + randomHex(2).toUpperCase(),
        name: String(payload.name || '').trim(),
        category: payload.category || 'components',
        brand: String(payload.brand || 'NEXUS LABS').trim(),
        price: Math.max(0, Number(payload.price) || 0),
        originalPrice: Math.max(0, Number(payload.originalPrice || payload.price) || 0),
        stock: Math.max(0, parseInt(payload.stock, 10) || 0),
        rating: 5.0,
        reviewCount: 1,
        featured: Boolean(payload.featured),
        badge: String(payload.badge || '').trim(),
        image: payload.image || 'assets/images/prod-laptop.png',
        shortDesc: String(payload.shortDesc || '').trim(),
        description: String(payload.description || '').trim(),
        specs: payload.specs || {},
        options: payload.options || [],
        reviews: []
      };
      db.products.unshift(newProd);
      saveLocalDb(db);
      return newProd;
    },

    async updateProduct(id, payload) {
      await this.init();
      if (this.isLive()) {
        const res = await this._request(`products/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        return res.product;
      }
      await requireLocalAdmin();
      const db = loadLocalDb();
      const idx = db.products.findIndex((p) => p.id === id);
      if (idx === -1) throw new Error('Product not found.');
      db.products[idx] = { ...db.products[idx], ...payload, id };
      saveLocalDb(db);
      return db.products[idx];
    },

    async deleteProduct(id) {
      await this.init();
      if (this.isLive()) {
        return this._request(`products/${encodeURIComponent(id)}`, { method: 'DELETE' });
      }
      await requireLocalAdmin();
      const db = loadLocalDb();
      db.products = db.products.filter((p) => p.id !== id);
      saveLocalDb(db);
      return { ok: true };
    },

    async addReview(productId, reviewPayload) {
      await this.init();
      if (this.isLive()) {
        const res = await this._request(`products/${encodeURIComponent(productId)}/reviews`, {
          method: 'POST',
          body: JSON.stringify(reviewPayload)
        });
        return res.product;
      }
      const db = loadLocalDb();
      const prod = db.products.find((p) => p.id === productId);
      if (!prod) throw new Error('Product not found.');
      const rating = Math.max(1, Math.min(5, Number(reviewPayload.rating) || 5));
      const rev = {
        id: 'rev-' + randomHex(4),
        author: String(reviewPayload.author || 'Verified Buyer').trim() || 'Verified Buyer',
        rating,
        date: new Date().toISOString().slice(0, 10),
        comment: String(reviewPayload.comment || '').trim()
      };
      prod.reviews = prod.reviews || [];
      prod.reviews.unshift(rev);
      const prevCount = Number(prod.reviewCount) || 0;
      const prevRating = Number(prod.rating) || 5;
      prod.reviewCount = prevCount + 1;
      prod.rating = Number((((prevRating * prevCount) + rating) / prod.reviewCount).toFixed(1));
      saveLocalDb(db);
      return prod;
    },

    async getOrders(email = '') {
      await this.init();
      if (this.isLive()) {
        const q = email ? `?email=${encodeURIComponent(email)}` : '';
        const res = await this._request(`orders${q}`);
        return res.orders || [];
      }
      const session = this.getAuthSession();
      if (!session || !session.user) {
        throw new Error('Sign in required to view order history.');
      }
      const orders = loadLocalDb().orders || [];
      if (session.user.role === 'admin') {
        if (!email) return orders;
        return orders.filter((o) => (o.customer?.email || '').toLowerCase() === email.toLowerCase());
      }
      return orders.filter((o) => (o.customer?.email || '').toLowerCase() === session.user.email.toLowerCase());
    },

    async getOrder(orderId) {
      await this.init();
      if (this.isLive()) {
        const res = await this._request(`orders/${encodeURIComponent(orderId)}`);
        return res.order;
      }
      const order = (loadLocalDb().orders || []).find((o) => o.id.toLowerCase() === String(orderId).trim().toLowerCase());
      if (!order) throw new Error('Order ID not found.');
      const user = this.getCurrentUser();
      const isOwner = user && (user.role === 'admin' || user.email.toLowerCase() === (order.customer?.email || '').toLowerCase());
      if (isOwner) return order;
      return {
        ...order,
        customer: {
          name: (order.customer?.name || 'Customer').split(' ')[0],
          email: '***',
          phone: '***',
          address: 'Protected — Sign in to view full delivery address'
        }
      };
    },

    async createOrder(orderPayload) {
      await this.init();
      if (this.isLive()) {
        const res = await this._request('orders', { method: 'POST', body: JSON.stringify(orderPayload) });
        return res.order;
      }
      const db = loadLocalDb();
      let subtotal = 0;
      const validatedItems = [];
      for (const item of orderPayload.items || []) {
        const prod = db.products.find((p) => p.id === item.productId);
        if (!prod) throw new Error('Item not found.');
        const qty = Math.max(1, parseInt(item.qty, 10) || 1);
        if (prod.stock < qty) throw new Error(`Insufficient stock for ${prod.name}.`);
        const variantReq = String(item.variant || 'Standard Edition');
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
      let couponCode = String(orderPayload.couponCode || '').toUpperCase();
      let discount = 0;
      if (couponCode) {
        const found = (db.coupons || []).find((c) => c.active && c.code.toUpperCase() === couponCode && subtotal >= Number(c.minSubtotal || 0));
        if (found) {
          const raw = found.type === 'percent' ? subtotal * (Number(found.value) / 100) : Number(found.value);
          discount = Math.min(subtotal, Number(raw.toFixed(2)));
        } else {
          couponCode = '';
        }
      }
      const afterDisc = Math.max(0, subtotal - discount);
      const shippingMethod = orderPayload.shippingMethod === 'express' ? 'express' : 'standard';
      const shippingCost = afterDisc > 0 && shippingMethod === 'express' && afterDisc < 500 ? 25 : 0;
      const tax = Number((afterDisc * 0.08).toFixed(2));
      const total = Number((afterDisc + shippingCost + tax).toFixed(2));

      const newOrder = {
        id: `NX-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
        createdAt: new Date().toISOString(),
        status: 'Pending',
        customer: orderPayload.customer,
        shippingMethod,
        paymentMethod: orderPayload.paymentMethod || 'card',
        couponCode,
        subtotal,
        discount,
        shippingCost,
        tax,
        total,
        items: validatedItems
      };
      db.orders.unshift(newOrder);
      saveLocalDb(db);
      return newOrder;
    },

    async updateOrderStatus(orderId, status) {
      await this.init();
      if (this.isLive()) {
        const res = await this._request(`orders/${encodeURIComponent(orderId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status })
        });
        return res.order;
      }
      await requireLocalAdmin();
      const db = loadLocalDb();
      const order = db.orders.find((o) => o.id === orderId);
      if (!order) throw new Error('Order not found.');
      if (order.status !== 'Cancelled' && status === 'Cancelled') {
        for (const item of order.items || []) {
          const prod = db.products.find((p) => p.id === item.productId);
          if (prod) prod.stock += Number(item.qty) || 1;
        }
      }
      order.status = status;
      saveLocalDb(db);
      return order;
    },

    async deleteOrder(orderId) {
      await this.init();
      if (this.isLive()) {
        return this._request(`orders/${encodeURIComponent(orderId)}`, { method: 'DELETE' });
      }
      await requireLocalAdmin();
      const db = loadLocalDb();
      db.orders = db.orders.filter((o) => o.id !== orderId);
      saveLocalDb(db);
      return { ok: true };
    },

    async getCoupons() {
      await this.init();
      if (this.isLive()) {
        const res = await this._request('coupons');
        return res.coupons || [];
      }
      await requireLocalAdmin();
      return loadLocalDb().coupons || [];
    },

    async createCoupon(payload) {
      await this.init();
      if (this.isLive()) {
        const res = await this._request('coupons', { method: 'POST', body: JSON.stringify(payload) });
        return res.coupon;
      }
      await requireLocalAdmin();
      const db = loadLocalDb();
      const code = String(payload.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (!code) throw new Error('Coupon code is required.');
      if (db.coupons.some((c) => c.code.toUpperCase() === code)) throw new Error('Coupon code already exists.');
      const coupon = {
        code,
        type: payload.type === 'fixed' ? 'fixed' : 'percent',
        value: Math.max(1, Number(payload.value) || 10),
        minSubtotal: Math.max(0, Number(payload.minSubtotal) || 0),
        active: true,
        description: String(payload.description || '').trim()
      };
      db.coupons.push(coupon);
      saveLocalDb(db);
      return coupon;
    },

    async toggleCoupon(code, active) {
      await this.init();
      if (this.isLive()) {
        const res = await this._request(`coupons/${encodeURIComponent(code)}`, {
          method: 'PATCH',
          body: JSON.stringify({ active })
        });
        return res.coupon;
      }
      await requireLocalAdmin();
      const db = loadLocalDb();
      const c = db.coupons.find((x) => x.code.toLowerCase() === code.toLowerCase());
      if (!c) throw new Error('Coupon not found.');
      c.active = Boolean(active);
      saveLocalDb(db);
      return c;
    },

    async deleteCoupon(code) {
      await this.init();
      if (this.isLive()) {
        return this._request(`coupons/${encodeURIComponent(code)}`, { method: 'DELETE' });
      }
      await requireLocalAdmin();
      const db = loadLocalDb();
      db.coupons = db.coupons.filter((c) => c.code.toLowerCase() !== code.toLowerCase());
      saveLocalDb(db);
      return { ok: true };
    },

    async getStats() {
      await this.init();
      if (this.isLive()) {
        return this._request('stats');
      }
      await requireLocalAdmin();
      const db = loadLocalDb();
      const statusCounts = { Pending: 0, Processing: 0, Shipped: 0, Delivered: 0, Cancelled: 0 };
      let revenue = 0;
      for (const o of db.orders || []) {
        if (statusCounts[o.status] !== undefined) statusCounts[o.status]++;
        if (o.status !== 'Cancelled') revenue += Number(o.total) || 0;
      }
      const lowStockProducts = (db.products || []).filter((p) => Number(p.stock) <= 8);
      return {
        ok: true,
        totalRevenue: Number(revenue.toFixed(2)),
        totalOrders: (db.orders || []).length,
        totalProducts: (db.products || []).length,
        lowStockCount: lowStockProducts.length,
        statusCounts,
        lowStockProducts
      };
    },

    async exportDb() {
      await this.init();
      if (this.isLive()) {
        const res = await this._request('db/export');
        return res.data;
      }
      await requireLocalAdmin();
      const { users, ...exportData } = loadLocalDb();
      return exportData;
    },

    async importDb(data) {
      await this.init();
      if (!data || !Array.isArray(data.products)) {
        throw new Error('Invalid backup JSON file.');
      }
      if (this.isLive()) {
        return this._request('db/import', { method: 'POST', body: JSON.stringify({ data }) });
      }
      await requireLocalAdmin();
      const db = loadLocalDb();
      db.products = data.products;
      if (data.categories) db.categories = data.categories;
      if (data.coupons) db.coupons = data.coupons;
      if (data.orders) db.orders = data.orders;
      saveLocalDb(db);
      return { ok: true };
    },

    async resetFactoryDb() {
      const seed = clone(window.NEXUS_SEED_DATA);
      return this.importDb(seed);
    }
  };

  window.NexusAPI = NexusAPI;
})();
