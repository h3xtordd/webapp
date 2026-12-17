/**
 * NEXUS // TECH — Unified Dual-Mode API Client (js/api.js)
 * Automatically connects to Live REST Backend (/api/* via PHP or Node.js).
 * Seamlessly falls back to persistent Local DB Engine when hosted on GitHub Pages or opened directly.
 */
(function () {
  const STORAGE_KEY_DB = 'nexus_tech_local_db_v1';
  const STORAGE_KEY_AUTH = 'nexus_tech_auth_v1';

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadLocalDb() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_DB);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.products)) return parsed;
      }
    } catch (e) {
      console.warn('Local DB parse fallback:', e);
    }
    const seeded = clone(window.NEXUS_SEED_DATA || { categories: [], products: [], coupons: [], orders: [], users: [] });
    // Ensure default demo passwords in local mode
    seeded.users = [
      { id: 'usr-admin-1', name: 'System Administrator', email: 'admin@nexustech.io', password: 'admin123', role: 'admin' },
      { id: 'usr-cust-1', name: 'Alex Mercer', email: 'alex.mercer@example.com', password: 'password123', role: 'customer' }
    ];
    saveLocalDb(seeded);
    return seeded;
  }

  function saveLocalDb(db) {
    try {
      localStorage.setItem(STORAGE_KEY_DB, JSON.stringify(db));
    } catch (e) {
      console.error('LocalStorage quota warning:', e);
    }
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
    mode: 'detecting', // 'live-php' | 'live-node' | 'local-db'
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
        } catch {
          // Static hosting (GitHub Pages, Netlify static, Live Server, etc.)
        }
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
      if (this.mode === 'live-php') return 'Live REST API (PHP)';
      if (this.mode === 'live-node') return 'Live REST API (Node)';
      return 'Static / Local DB Mode';
    },

    async _request(path, options = {}) {
      const auth = this.getAuthSession();
      const headers = { ...(options.headers || {}) };
      if (!(options.body instanceof FormData) && !headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }
      if (auth && auth.token) {
        headers['Authorization'] = `Bearer ${auth.token}`;
      }
      const res = await fetch(`${this.apiBase}/${path}`, { ...options, headers });
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      if (!res.ok || data.ok === false) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data;
    },

    // Auth Session Helpers
    getAuthSession() {
      try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY_AUTH) || 'null');
      } catch {
        return null;
      }
    },

    getCurrentUser() {
      const s = this.getAuthSession();
      return s ? s.user : null;
    },

    logout() {
      localStorage.removeItem(STORAGE_KEY_AUTH);
    },

    async login(email, password) {
      await this.init();
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (this.isLive()) {
        const data = await this._request('auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: cleanEmail, password })
        });
        localStorage.setItem(STORAGE_KEY_AUTH, JSON.stringify({ user: data.user, token: data.token }));
        return data.user;
      }

      const db = loadLocalDb();
      const user = (db.users || []).find(
        (u) => u.email.toLowerCase() === cleanEmail && (u.password === password || (u.role === 'admin' && password === 'admin123'))
      );
      if (!user) throw new Error('Invalid email or password.');
      const safeUser = { id: user.id, name: user.name, email: user.email, role: user.role };
      localStorage.setItem(STORAGE_KEY_AUTH, JSON.stringify({ user: safeUser, token: 'local-token-' + user.id }));
      return safeUser;
    },

    async register(name, email, password) {
      await this.init();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanName = String(name || '').trim();
      if (!cleanName || !cleanEmail || String(password || '').length < 4) {
        throw new Error('Name, valid email, and 4+ character password are required.');
      }
      if (this.isLive()) {
        const data = await this._request('auth/register', {
          method: 'POST',
          body: JSON.stringify({ name: cleanName, email: cleanEmail, password })
        });
        localStorage.setItem(STORAGE_KEY_AUTH, JSON.stringify({ user: data.user, token: data.token }));
        return data.user;
      }

      const db = loadLocalDb();
      db.users = db.users || [];
      if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
        throw new Error('An account with this email already exists.');
      }
      const newUser = {
        id: 'usr-' + Math.random().toString(36).slice(2, 9),
        name: cleanName,
        email: cleanEmail,
        password,
        role: 'customer'
      };
      db.users.push(newUser);
      saveLocalDb(db);
      const safeUser = { id: newUser.id, name: newUser.name, email: newUser.email, role: 'customer' };
      localStorage.setItem(STORAGE_KEY_AUTH, JSON.stringify({ user: safeUser, token: 'local-token-' + newUser.id }));
      return safeUser;
    },

    // Storefront Bootstrap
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

    // Image Upload
    async uploadImage(file) {
      await this.init();
      if (!file || !file.type.startsWith('image/')) {
        throw new Error('Please choose a valid image file (PNG, JPG, WEBP, GIF).');
      }
      const dataUrl = await fileToOptimizedDataUrl(file, 1000, 0.86);
      if (this.isLive()) {
        const res = await this._request('upload', {
          method: 'POST',
          body: JSON.stringify({ filename: file.name, dataUrl })
        });
        return res.url;
      }
      return dataUrl;
    },

    // Products CRUD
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
      const db = loadLocalDb();
      const newProd = {
        id: 'prod-' + Math.random().toString(36).slice(2, 9),
        sku: payload.sku || 'NX-' + Math.random().toString(36).slice(2, 6).toUpperCase(),
        name: String(payload.name || '').trim(),
        category: payload.category || 'components',
        brand: String(payload.brand || 'NEXUS LABS').trim(),
        price: Number(payload.price) || 0,
        originalPrice: Number(payload.originalPrice || payload.price) || 0,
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
        id: 'rev-' + Math.random().toString(36).slice(2, 8),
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

    // Orders
    async getOrders(email = '') {
      await this.init();
      if (this.isLive()) {
        const q = email ? `?email=${encodeURIComponent(email)}` : '';
        const res = await this._request(`orders${q}`);
        return res.orders || [];
      }
      const orders = loadLocalDb().orders || [];
      if (!email) return orders;
      return orders.filter((o) => (o.customer?.email || '').toLowerCase() === email.toLowerCase());
    },

    async getOrder(orderId) {
      await this.init();
      if (this.isLive()) {
        const res = await this._request(`orders/${encodeURIComponent(orderId)}`);
        return res.order;
      }
      const order = (loadLocalDb().orders || []).find((o) => o.id.toLowerCase() === String(orderId).trim().toLowerCase());
      if (!order) throw new Error('Order ID not found.');
      return order;
    },

    async createOrder(orderPayload) {
      await this.init();
      if (this.isLive()) {
        const res = await this._request('orders', { method: 'POST', body: JSON.stringify(orderPayload) });
        return res.order;
      }
      const db = loadLocalDb();
      for (const item of orderPayload.items || []) {
        const prod = db.products.find((p) => p.id === item.productId);
        if (prod) {
          if (prod.stock < item.qty) throw new Error(`Insufficient stock for ${prod.name}.`);
          prod.stock = Math.max(0, prod.stock - item.qty);
        }
      }
      const newOrder = {
        id: `NX-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
        createdAt: new Date().toISOString(),
        status: 'Pending',
        ...orderPayload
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
      const db = loadLocalDb();
      db.orders = db.orders.filter((o) => o.id !== orderId);
      saveLocalDb(db);
      return { ok: true };
    },

    // Coupons
    async getCoupons() {
      await this.init();
      if (this.isLive()) {
        const res = await this._request('coupons');
        return res.coupons || [];
      }
      return loadLocalDb().coupons || [];
    },

    async createCoupon(payload) {
      await this.init();
      if (this.isLive()) {
        const res = await this._request('coupons', { method: 'POST', body: JSON.stringify(payload) });
        return res.coupon;
      }
      const db = loadLocalDb();
      const code = String(payload.code || '').trim().toUpperCase();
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
      const db = loadLocalDb();
      db.coupons = db.coupons.filter((c) => c.code.toLowerCase() !== code.toLowerCase());
      saveLocalDb(db);
      return { ok: true };
    },

    // Analytics Stats
    async getStats() {
      await this.init();
      if (this.isLive()) {
        return this._request('stats');
      }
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

    // Backup / Restore / Factory Reset
    async exportDb() {
      await this.init();
      if (this.isLive()) {
        const res = await this._request('db/export');
        return res.data;
      }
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
