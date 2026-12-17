(function () {
  const THEME_KEY = 'nexus_tech_theme_v1';
  const IDLE_TIMEOUT_MS = 15 * 60 * 1000;

  const PRESET_IMAGES = [
    'assets/images/prod-laptop.png',
    'assets/images/prod-gpu.png',
    'assets/images/prod-monitor.png',
    'assets/images/prod-keyboard.png',
    'assets/images/prod-headphones.png',
    'assets/images/prod-phone.png',
    'assets/images/prod-mouse.png',
    'assets/images/prod-watch.png',
    'assets/images/prod-ssd.png',
    'assets/images/hero-setup.png'
  ];

  const state = {
    activeTab: 'overview',
    categories: [],
    products: [],
    orders: [],
    coupons: [],
    stats: null,
    prodSearch: '',
    prodCat: 'all',
    orderSearch: '',
    orderStatus: 'all',
    idleTimer: null
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtMoney(n) {
    return '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function showToast(msg, type = 'info') {
    const c = document.getElementById('toastContainer');
    if (!c) return;
    const el = document.createElement('div');
    el.className = `toast ${type === 'success' ? 'toast-success' : type === 'error' ? 'toast-error' : ''}`;
    el.innerHTML = `<span>${esc(msg)}</span>`;
    c.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 220);
    }, 3200);
  }

  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY) || 'dark';
    document.documentElement.setAttribute('data-theme', saved);
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem(THEME_KEY, next);
  }

  function resetIdleTimer() {
    if (state.idleTimer) clearTimeout(state.idleTimer);
    if (document.getElementById('adminAppShell')?.classList.contains('hidden')) return;
    state.idleTimer = setTimeout(() => {
      NexusAPI.logout();
      closeModals();
      showLoginGate();
      showToast('Session locked due to 15 minutes of inactivity.', 'error');
    }, IDLE_TIMEOUT_MS);
  }

  function openModal(id) {
    document.getElementById('adminBackdrop')?.classList.add('open');
    document.getElementById(id)?.classList.add('open');
  }

  function closeModals() {
    document.getElementById('adminBackdrop')?.classList.remove('open');
    document.querySelectorAll('.modal-wrap.open').forEach((m) => m.classList.remove('open'));
  }

  async function refreshAllData() {
    try {
      const [boot, orders, coupons, stats] = await Promise.all([
        NexusAPI.bootstrap(),
        NexusAPI.getOrders(),
        NexusAPI.getCoupons(),
        NexusAPI.getStats()
      ]);

      state.categories = boot.categories || [];
      state.products = await NexusAPI.getProducts();
      state.orders = orders || [];
      state.coupons = coupons || [];
      state.stats = stats;

      const engineBadge = document.getElementById('adminEngineBadge');
      if (engineBadge) engineBadge.textContent = NexusAPI.getModeLabel();

      populateCategorySelects();
      renderOverview();
      renderProductsTable();
      renderOrdersTable();
      renderCouponsTable();
    } catch (err) {
      if (!NexusAPI.getCurrentUser()) {
        showLoginGate();
      }
      throw err;
    }
  }

  function populateCategorySelects() {
    const filterSel = document.getElementById('adminProdCatFilter');
    const editorSel = document.getElementById('prodCategoryInput');

    if (filterSel) {
      const current = filterSel.value || 'all';
      filterSel.innerHTML =
        `<option value="all">All Categories</option>` +
        state.categories.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
      filterSel.value = current;
    }

    if (editorSel) {
      editorSel.innerHTML = state.categories
        .map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`)
        .join('');
    }
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    const titles = {
      overview: 'Executive Overview & Telemetry',
      products: 'Products & Studio Image Management',
      orders: 'Order Fulfillment Pipeline',
      coupons: 'Promo Rebate Codes',
      system: 'Security Controls & Database Portability'
    };
    const titleEl = document.getElementById('adminPageTitle');
    if (titleEl) titleEl.textContent = titles[tabName] || 'Admin Console';

    document.querySelectorAll('#adminSidebarNav .admin-nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabName);
    });

    document.querySelectorAll('.admin-tab-pane').forEach((pane) => {
      pane.classList.toggle('hidden', pane.id !== `tab-${tabName}`);
    });
  }

  function renderOverview() {
    const kpiGrid = document.getElementById('kpiGrid');
    const st = state.stats || { totalRevenue: 0, totalOrders: 0, totalProducts: 0, lowStockCount: 0, statusCounts: {} };

    if (kpiGrid) {
      const totalUnits = state.products.reduce((s, p) => s + (Number(p.stock) || 0), 0);
      kpiGrid.innerHTML = `
        <div class="kpi-card">
          <span class="text-xs font-bold text-muted">NET REVENUE</span>
          <div class="kpi-value text-mono" style="color: var(--success);">${fmtMoney(st.totalRevenue)}</div>
          <span class="text-xs text-secondary">Excludes cancelled orders</span>
        </div>
        <div class="kpi-card">
          <span class="text-xs font-bold text-muted">TOTAL ORDERS</span>
          <div class="kpi-value text-mono">${st.totalOrders}</div>
          <span class="text-xs text-secondary">${st.statusCounts?.Pending || 0} Pending &bull; ${st.statusCounts?.Processing || 0} Processing</span>
        </div>
        <div class="kpi-card">
          <span class="text-xs font-bold text-muted">ACTIVE HARDWARE SKUS</span>
          <div class="kpi-value text-mono">${st.totalProducts}</div>
          <span class="text-xs text-secondary">${totalUnits} total units in warehouse</span>
        </div>
        <div class="kpi-card">
          <span class="text-xs font-bold text-muted">LOW-STOCK ALERTS</span>
          <div class="kpi-value text-mono" style="color: ${st.lowStockCount > 0 ? 'var(--warning)' : 'var(--text-primary)'};">${st.lowStockCount}</div>
          <span class="text-xs text-secondary">Threshold &le; 8 units</span>
        </div>
      `;
    }

    const chartEl = document.getElementById('categoryChartContainer');
    if (chartEl) {
      const catStats = state.categories.map((cat) => {
        const items = state.products.filter((p) => p.category === cat.id);
        const value = items.reduce((sum, p) => sum + Number(p.price) * Number(p.stock), 0);
        return { name: cat.name, count: items.length, value };
      });
      const maxVal = Math.max(1, ...catStats.map((c) => c.value));

      chartEl.innerHTML = catStats
        .map((c) => {
          const pct = Math.max(4, Math.round((c.value / maxVal) * 100));
          return `
            <div class="bar-row">
              <div class="flex justify-between text-xs">
                <span class="font-bold">${esc(c.name)} <span class="text-muted">(${c.count} SKUs)</span></span>
                <span class="text-mono">${fmtMoney(c.value)}</span>
              </div>
              <div class="bar-track">
                <div class="bar-fill" style="width: ${pct}%;"></div>
              </div>
            </div>
          `;
        })
        .join('');
    }

    const lowEl = document.getElementById('lowStockListContainer');
    if (lowEl) {
      const lows = st.lowStockProducts || [];
      if (lows.length === 0) {
        lowEl.innerHTML = `<p class="text-sm" style="color: var(--success);">&#10003; All hardware SKUs are healthy (&gt; 8 units in stock).</p>`;
      } else {
        lowEl.innerHTML = lows
          .map(
            (p) => `
            <div class="flex items-center justify-between" style="padding: 0.6rem 0; border-bottom: 1px solid var(--border-subtle);">
              <div class="flex items-center gap-2">
                <img src="${esc(p.image)}" alt="${esc(p.name)}" class="table-thumb" style="width:38px; height:38px;" />
                <div>
                  <div class="text-sm font-bold">${esc(p.name)}</div>
                  <div class="text-xs text-mono" style="color: ${p.stock <= 0 ? 'var(--danger)' : 'var(--warning)'};">${p.stock} units remaining</div>
                </div>
              </div>
              <button class="btn btn-secondary btn-sm" data-quick-restock="${esc(p.id)}">+10 Restock</button>
            </div>`
          )
          .join('');
      }
    }

    const recentWrap = document.getElementById('recentOrdersTableWrap');
    if (recentWrap) {
      recentWrap.innerHTML = buildOrdersTableHtml(state.orders.slice(0, 5));
    }
  }

  function renderProductsTable() {
    const wrap = document.getElementById('adminProductsTableWrap');
    if (!wrap) return;

    const q = state.prodSearch.trim().toLowerCase();
    const filtered = state.products.filter((p) => {
      if (state.prodCat !== 'all' && p.category !== state.prodCat) return false;
      if (q && !`${p.name} ${p.sku} ${p.brand}`.toLowerCase().includes(q)) return false;
      return true;
    });

    if (filtered.length === 0) {
      wrap.innerHTML = `<p class="text-sm text-muted" style="padding: 2rem; text-align: center;">No hardware products match your filter.</p>`;
      return;
    }

    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Image</th>
            <th>Product / SKU</th>
            <th>Category</th>
            <th>Price</th>
            <th>Inventory Stock</th>
            <th>Featured</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${filtered
            .map((p) => {
              const catObj = state.categories.find((c) => c.id === p.category);
              const stockColor = p.stock <= 0 ? 'var(--danger)' : p.stock <= 8 ? 'var(--warning)' : 'var(--success)';
              return `
                <tr>
                  <td>
                    <img src="${esc(p.image)}" alt="${esc(p.name)}" class="table-thumb" />
                  </td>
                  <td>
                    <div class="font-bold">${esc(p.name)}</div>
                    <div class="text-xs text-mono text-muted">${esc(p.brand)} &bull; ${esc(p.sku)} ${p.badge ? `&bull; [${esc(p.badge)}]` : ''}</div>
                  </td>
                  <td><span class="pill-badge pill-accent">${esc(catObj ? catObj.name : p.category)}</span></td>
                  <td class="text-mono font-bold">${fmtMoney(p.price)}</td>
                  <td>
                    <div class="flex items-center gap-1">
                      <button class="btn btn-secondary btn-sm" data-stock-delta="-1" data-prod-id="${esc(p.id)}" style="padding: 0.2rem 0.5rem;">&minus;</button>
                      <span class="text-mono font-bold" style="min-width: 32px; text-align:center; color:${stockColor};">${p.stock}</span>
                      <button class="btn btn-secondary btn-sm" data-stock-delta="5" data-prod-id="${esc(p.id)}" style="padding: 0.2rem 0.5rem;" title="Add 5 units">+5</button>
                    </div>
                  </td>
                  <td>${p.featured ? '<span class="pill-badge pill-success">YES</span>' : '<span class="text-xs text-muted">No</span>'}</td>
                  <td>
                    <div class="flex items-center gap-1">
                      <button class="btn btn-secondary btn-sm" data-edit-prod="${esc(p.id)}">Edit</button>
                      <button class="btn btn-danger btn-sm" data-del-prod="${esc(p.id)}">Delete</button>
                    </div>
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  function openProductEditor(productId = null) {
    const prod = productId ? state.products.find((p) => p.id === productId) : null;
    document.getElementById('prodEditorTitle').textContent = prod ? `Edit SKU // ${prod.sku}` : 'Add New Hardware Product';

    document.getElementById('prodEditId').value = prod ? prod.id : '';
    document.getElementById('prodNameInput').value = prod ? prod.name : '';
    document.getElementById('prodSkuInput').value = prod ? prod.sku : 'NX-' + Math.random().toString(36).slice(2, 6).toUpperCase();
    document.getElementById('prodBrandInput').value = prod ? prod.brand : 'NEXUS LABS';
    document.getElementById('prodCategoryInput').value = prod ? prod.category : (state.categories[0]?.id || 'components');
    document.getElementById('prodPriceInput').value = prod ? prod.price : '';
    document.getElementById('prodOrigPriceInput').value = prod ? (prod.originalPrice || prod.price) : '';
    document.getElementById('prodStockInput').value = prod ? prod.stock : 15;
    document.getElementById('prodBadgeInput').value = prod ? (prod.badge || '') : 'NEW';
    document.getElementById('prodFeaturedInput').checked = prod ? Boolean(prod.featured) : true;
    document.getElementById('prodShortDescInput').value = prod ? (prod.shortDesc || '') : '';
    document.getElementById('prodDescInput').value = prod ? (prod.description || '') : '';

    const imgUrl = prod ? prod.image : PRESET_IMAGES[0];
    setEditorImagePreview(imgUrl);

    const specsLines = Object.entries(prod?.specs || {}).map(([k, v]) => `${k}: ${v}`).join('\n');
    document.getElementById('prodSpecsTextarea').value = specsLines;

    const firstOpt = (prod?.options || [])[0];
    document.getElementById('prodOptionGroupInput').value = firstOpt ? firstOpt.name : '';
    document.getElementById('prodOptionsTextarea').value = firstOpt
      ? (firstOpt.choices || []).map((c) => `${c.label} | ${c.priceDelta || 0}`).join('\n')
      : '';

    renderPresetGallery(imgUrl);
    openModal('productEditorModal');
  }

  function setEditorImagePreview(url) {
    const inp = document.getElementById('prodImageUrlInput');
    const img = document.getElementById('prodImagePreview');
    if (inp) inp.value = url;
    if (img) img.src = url;
    document.querySelectorAll('#presetGallery .preset-thumb').forEach((t) => {
      t.classList.toggle('selected', t.getAttribute('data-preset-src') === url);
    });
  }

  function renderPresetGallery(selectedUrl) {
    const gal = document.getElementById('presetGallery');
    if (!gal) return;
    gal.innerHTML = PRESET_IMAGES.map(
      (src) => `<img src="${esc(src)}" data-preset-src="${esc(src)}" class="preset-thumb ${src === selectedUrl ? 'selected' : ''}" alt="Preset" title="${esc(src)}" />`
    ).join('');
  }

  function buildOrdersTableHtml(ordersList) {
    if (!ordersList.length) {
      return `<p class="text-sm text-muted" style="padding: 2rem; text-align: center;">No orders found.</p>`;
    }
    const statuses = ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
    return `
      <table class="data-table">
        <thead>
          <tr>
            <th>Order ID</th>
            <th>Date</th>
            <th>Customer</th>
            <th>Items</th>
            <th>Total</th>
            <th>Fulfillment Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${ordersList
            .map((o) => {
              const itemCount = (o.items || []).reduce((s, i) => s + Number(i.qty || 1), 0);
              return `
                <tr>
                  <td class="text-mono font-bold" style="color: var(--accent-cyan);">${esc(o.id)}</td>
                  <td class="text-xs text-muted">${new Date(o.createdAt).toLocaleString()}</td>
                  <td>
                    <div class="font-bold">${esc(o.customer?.name || 'Guest')}</div>
                    <div class="text-xs text-muted">${esc(o.customer?.email || '')}</div>
                  </td>
                  <td class="text-mono text-xs">${itemCount} item(s)</td>
                  <td class="text-mono font-bold">${fmtMoney(o.total)}</td>
                  <td>
                    <select class="form-control" data-order-status-sel="${esc(o.id)}" style="width: 145px; padding: 0.32rem 0.55rem; font-size: 0.78rem;">
                      ${statuses.map((st) => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                    </select>
                  </td>
                  <td>
                    <div class="flex items-center gap-1">
                      <button class="btn btn-secondary btn-sm" data-inspect-order="${esc(o.id)}">Invoice</button>
                      <button class="btn btn-danger btn-sm" data-delete-order="${esc(o.id)}" title="Delete Record">&#10005;</button>
                    </div>
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  function renderOrdersTable() {
    const wrap = document.getElementById('adminOrdersTableWrap');
    const countLbl = document.getElementById('adminOrdersCountLabel');
    if (!wrap) return;

    const q = state.orderSearch.trim().toLowerCase();
    const filtered = state.orders.filter((o) => {
      if (state.orderStatus !== 'all' && o.status !== state.orderStatus) return false;
      if (q) {
        const hay = `${o.id} ${o.customer?.name} ${o.customer?.email} ${o.customer?.phone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (countLbl) countLbl.textContent = `${filtered.length} order(s)`;
    wrap.innerHTML = buildOrdersTableHtml(filtered);
  }

  function openOrderDetailModal(orderId) {
    const o = state.orders.find((x) => x.id === orderId);
    if (!o) return;
    document.getElementById('orderDetailTitle').textContent = `Order Invoice // ${o.id}`;
    const body = document.getElementById('orderDetailBody');
    if (!body) return;

    body.innerHTML = `
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 1rem; padding: 1rem; border-radius: var(--radius-md); background: var(--bg-elevated); border: 1px solid var(--border-subtle);">
        <div>
          <div class="text-xs text-muted font-bold">CUSTOMER &amp; DISPATCH</div>
          <div class="font-bold mt-1">${esc(o.customer?.name)}</div>
          <div class="text-xs text-secondary">${esc(o.customer?.email)} &bull; ${esc(o.customer?.phone)}</div>
          <div class="text-xs text-secondary mt-1">${esc(o.customer?.address)}</div>
        </div>
        <div>
          <div class="text-xs text-muted font-bold">TELEMETRY &amp; PAYMENT</div>
          <div class="text-xs mt-1">Status: <strong>${esc(o.status)}</strong></div>
          <div class="text-xs mt-1">Shipping: <strong style="text-transform:uppercase;">${esc(o.shippingMethod)}</strong></div>
          <div class="text-xs mt-1">Payment: <strong style="text-transform:uppercase;">${esc(o.paymentMethod)}</strong></div>
          ${o.couponCode ? `<div class="text-xs mt-1">Promo Code: <strong class="text-mono">${esc(o.couponCode)}</strong></div>` : ''}
        </div>
      </div>

      <div class="mt-3">
        ${(o.items || [])
          .map(
            (it) => `
          <div class="flex items-center justify-between" style="padding: 0.65rem 0; border-bottom: 1px solid var(--border-subtle);">
            <div class="flex items-center gap-2">
              <img src="${esc(it.image)}" class="table-thumb" style="width:42px; height:42px;" />
              <div>
                <div class="text-sm font-bold">${esc(it.name)}</div>
                <div class="text-xs text-muted">${esc(it.variant || '')} &bull; Qty: ${it.qty}</div>
              </div>
            </div>
            <div class="text-mono font-bold text-sm">${fmtMoney(it.price * it.qty)}</div>
          </div>`
          )
          .join('')}
      </div>

      <div class="mt-2" style="text-align: right; font-size: var(--fs-sm);">
        <div>Subtotal: <span class="text-mono">${fmtMoney(o.subtotal)}</span></div>
        ${o.discount > 0 ? `<div style="color:var(--success);">Discount: <span class="text-mono">-${fmtMoney(o.discount)}</span></div>` : ''}
        <div>Shipping: <span class="text-mono">${fmtMoney(o.shippingCost)}</span></div>
        <div>Tax: <span class="text-mono">${fmtMoney(o.tax)}</span></div>
        <div class="font-bold mt-1" style="font-size: 1.15rem;">Total: <span class="text-mono" style="color:var(--accent-cyan);">${fmtMoney(o.total)}</span></div>
      </div>
    `;
    openModal('orderDetailModal');
  }

  function renderCouponsTable() {
    const wrap = document.getElementById('adminCouponsTableWrap');
    if (!wrap) return;

    if (!state.coupons.length) {
      wrap.innerHTML = `<p class="text-sm text-muted" style="padding: 1.5rem;">No promo codes configured.</p>`;
      return;
    }

    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Code</th>
            <th>Benefit</th>
            <th>Min Order</th>
            <th>Status</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          ${state.coupons
            .map(
              (c) => `
              <tr>
                <td class="text-mono font-bold" style="color: var(--accent-cyan);">${esc(c.code)}</td>
                <td>
                  <div class="font-bold">${c.type === 'percent' ? `${c.value}% OFF` : `$${c.value} OFF`}</div>
                  <div class="text-xs text-muted">${esc(c.description || '')}</div>
                </td>
                <td class="text-mono text-xs">$${Number(c.minSubtotal || 0)}</td>
                <td>
                  <button class="pill-badge ${c.active ? 'pill-success' : 'pill-warning'}" data-toggle-coupon="${esc(c.code)}" data-coupon-active="${c.active ? '1' : '0'}" title="Click to toggle">
                    ${c.active ? 'ACTIVE' : 'PAUSED'}
                  </button>
                </td>
                <td>
                  <button class="btn btn-danger btn-sm" data-del-coupon="${esc(c.code)}">Delete</button>
                </td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    `;
  }

  async function handleImageFileUpload(file) {
    if (!file) return;
    const dropzone = document.getElementById('imageDropzone');
    const origHtml = dropzone?.innerHTML;
    try {
      if (dropzone) dropzone.innerHTML = `<div class="text-sm font-bold" style="color:var(--accent-cyan);">Verifying &amp; Uploading ${esc(file.name)}...</div>`;
      const uploadedUrl = await NexusAPI.uploadImage(file);
      setEditorImagePreview(uploadedUrl);
      showToast('Verified image uploaded & attached!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      if (dropzone && origHtml) {
        dropzone.innerHTML = origHtml;
        bindDropzoneInput();
      }
    }
  }

  function bindDropzoneInput() {
    const fileInput = document.getElementById('imageFileInput');
    fileInput?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (f) handleImageFileUpload(f);
    });
  }

  function parseSpecsFromText(raw) {
    const specs = {};
    String(raw || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .forEach((line) => {
        const idx = line.indexOf(':');
        if (idx > 0) {
          specs[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
        }
      });
    return specs;
  }

  function parseOptionsFromText(groupName, raw) {
    const title = String(groupName || '').trim();
    const lines = String(raw || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (!title || !lines.length) return [];
    const choices = lines.map((line) => {
      const [labelPart, deltaPart] = line.split('|');
      return {
        label: (labelPart || 'Standard').trim(),
        priceDelta: Number((deltaPart || '0').replace(/[^0-9.-]/g, '')) || 0
      };
    });
    return [{ name: title, choices }];
  }

  function showAdminShell(user) {
    document.getElementById('adminLoginGate')?.classList.add('hidden');
    document.getElementById('adminAppShell')?.classList.remove('hidden');
    const lbl = document.getElementById('adminUserEmailLabel');
    if (lbl) lbl.textContent = user.email;
    resetIdleTimer();
    refreshAllData().catch((err) => showToast(err.message, 'error'));
  }

  function showLoginGate() {
    if (state.idleTimer) clearTimeout(state.idleTimer);
    document.getElementById('adminAppShell')?.classList.add('hidden');
    document.getElementById('adminLoginGate')?.classList.remove('hidden');
    const passInput = document.getElementById('adminPassInput');
    if (passInput) passInput.value = '';
  }

  function bindEvents() {
    document.addEventListener(
      'error',
      (e) => {
        if (e.target && e.target.tagName === 'IMG' && !e.target.dataset.fallbackApplied) {
          e.target.dataset.fallbackApplied = '1';
          e.target.src = 'assets/images/prod-laptop.png';
        }
      },
      true
    );

    ['mousemove', 'keydown', 'click', 'touchstart'].forEach((ev) => {
      document.addEventListener(ev, resetIdleTimer, { passive: true });
    });

    document.getElementById('adminLoginForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('adminLoginSubmitBtn');
      const email = document.getElementById('adminEmailInput')?.value;
      const pass = document.getElementById('adminPassInput')?.value;
      if (btn) btn.disabled = true;
      try {
        const user = await NexusAPI.login(email, pass);
        if (user.role !== 'admin') {
          NexusAPI.logout();
          throw new Error('Administrator privileges required.');
        }
        showToast('Authenticated to NEXUS Admin Console', 'success');
        showAdminShell(user);
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById('adminLogoutBtn')?.addEventListener('click', () => {
      NexusAPI.logout();
      showLoginGate();
      showToast('Session locked and signed out.');
    });

    document.getElementById('adminThemeToggleBtn')?.addEventListener('click', toggleTheme);

    document.getElementById('adminSidebarNav')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tab]');
      if (btn) switchTab(btn.getAttribute('data-tab'));
    });

    document.getElementById('jumpAllOrdersBtn')?.addEventListener('click', () => switchTab('orders'));

    document.getElementById('adminBackdrop')?.addEventListener('click', closeModals);
    document.querySelectorAll('[data-close-admin-modal]').forEach((b) => b.addEventListener('click', closeModals));

    document.getElementById('topAddProductBtn')?.addEventListener('click', () => {
      switchTab('products');
      openProductEditor(null);
    });
    document.getElementById('openNewProdModalBtn')?.addEventListener('click', () => openProductEditor(null));

    document.getElementById('adminProdSearch')?.addEventListener('input', (e) => {
      state.prodSearch = e.target.value;
      renderProductsTable();
    });
    document.getElementById('adminProdCatFilter')?.addEventListener('change', (e) => {
      state.prodCat = e.target.value;
      renderProductsTable();
    });

    document.getElementById('lowStockListContainer')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-quick-restock]');
      if (!btn) return;
      const id = btn.getAttribute('data-quick-restock');
      const prod = state.products.find((p) => p.id === id);
      if (!prod) return;
      try {
        await NexusAPI.updateProduct(id, { stock: Number(prod.stock) + 10 });
        await refreshAllData();
        showToast(`Restocked +10 units of ${prod.name}`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('adminProductsTableWrap')?.addEventListener('click', async (e) => {
      const stockBtn = e.target.closest('[data-stock-delta]');
      if (stockBtn) {
        const id = stockBtn.getAttribute('data-prod-id');
        const delta = Number(stockBtn.getAttribute('data-stock-delta'));
        const prod = state.products.find((p) => p.id === id);
        if (!prod) return;
        try {
          await NexusAPI.updateProduct(id, { stock: Math.max(0, Number(prod.stock) + delta) });
          await refreshAllData();
        } catch (err) {
          showToast(err.message, 'error');
        }
        return;
      }

      const editBtn = e.target.closest('[data-edit-prod]');
      if (editBtn) {
        openProductEditor(editBtn.getAttribute('data-edit-prod'));
        return;
      }

      const delBtn = e.target.closest('[data-del-prod]');
      if (delBtn) {
        const id = delBtn.getAttribute('data-del-prod');
        const prod = state.products.find((p) => p.id === id);
        if (!prod || !confirm(`Delete "${prod.name}" permanently from catalog?`)) return;
        try {
          await NexusAPI.deleteProduct(id);
          await refreshAllData();
          showToast(`Deleted ${prod.name}`, 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    });

    const dropzone = document.getElementById('imageDropzone');
    dropzone?.addEventListener('click', (e) => {
      if (e.target.tagName !== 'INPUT') {
        document.getElementById('imageFileInput')?.click();
      }
    });
    dropzone?.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });
    dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone?.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file) handleImageFileUpload(file);
    });
    bindDropzoneInput();

    document.getElementById('prodImageUrlInput')?.addEventListener('input', (e) => {
      const img = document.getElementById('prodImagePreview');
      if (img) img.src = e.target.value;
    });

    document.getElementById('presetGallery')?.addEventListener('click', (e) => {
      const thumb = e.target.closest('[data-preset-src]');
      if (thumb) setEditorImagePreview(thumb.getAttribute('data-preset-src'));
    });

    document.getElementById('productEditorForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const editId = document.getElementById('prodEditId').value.trim();
      const payload = {
        name: document.getElementById('prodNameInput').value.trim(),
        sku: document.getElementById('prodSkuInput').value.trim(),
        brand: document.getElementById('prodBrandInput').value.trim(),
        category: document.getElementById('prodCategoryInput').value,
        price: Number(document.getElementById('prodPriceInput').value) || 0,
        originalPrice: Number(document.getElementById('prodOrigPriceInput').value) || Number(document.getElementById('prodPriceInput').value) || 0,
        stock: Math.max(0, parseInt(document.getElementById('prodStockInput').value, 10) || 0),
        badge: document.getElementById('prodBadgeInput').value.trim(),
        featured: document.getElementById('prodFeaturedInput').checked,
        image: document.getElementById('prodImageUrlInput').value.trim(),
        shortDesc: document.getElementById('prodShortDescInput').value.trim(),
        description: document.getElementById('prodDescInput').value.trim(),
        specs: parseSpecsFromText(document.getElementById('prodSpecsTextarea').value),
        options: parseOptionsFromText(
          document.getElementById('prodOptionGroupInput').value,
          document.getElementById('prodOptionsTextarea').value
        )
      };

      try {
        if (editId) {
          await NexusAPI.updateProduct(editId, payload);
          showToast(`Updated ${payload.name}`, 'success');
        } else {
          await NexusAPI.createProduct(payload);
          showToast(`Created new SKU: ${payload.name}`, 'success');
        }
        closeModals();
        await refreshAllData();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('adminOrderSearch')?.addEventListener('input', (e) => {
      state.orderSearch = e.target.value;
      renderOrdersTable();
    });
    document.getElementById('adminOrderStatusFilter')?.addEventListener('change', (e) => {
      state.orderStatus = e.target.value;
      renderOrdersTable();
    });

    ['adminOrdersTableWrap', 'recentOrdersTableWrap'].forEach((wrapId) => {
      const el = document.getElementById(wrapId);
      el?.addEventListener('change', async (e) => {
        const sel = e.target.closest('[data-order-status-sel]');
        if (!sel) return;
        const orderId = sel.getAttribute('data-order-status-sel');
        try {
          await NexusAPI.updateOrderStatus(orderId, sel.value);
          await refreshAllData();
          showToast(`Order ${orderId} updated to ${sel.value}`, 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      el?.addEventListener('click', async (e) => {
        const insp = e.target.closest('[data-inspect-order]');
        if (insp) {
          openOrderDetailModal(insp.getAttribute('data-inspect-order'));
          return;
        }
        const del = e.target.closest('[data-delete-order]');
        if (del) {
          const oid = del.getAttribute('data-delete-order');
          if (!confirm(`Delete order record ${oid}?`)) return;
          try {
            await NexusAPI.deleteOrder(oid);
            await refreshAllData();
            showToast(`Order ${oid} removed`, 'success');
          } catch (err) {
            showToast(err.message, 'error');
          }
        }
      });
    });

    document.getElementById('createCouponForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await NexusAPI.createCoupon({
          code: fd.get('code'),
          type: fd.get('type'),
          value: Number(fd.get('value')),
          minSubtotal: Number(fd.get('minSubtotal')),
          description: fd.get('description')
        });
        e.target.reset();
        await refreshAllData();
        showToast('Created new promo code!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('adminCouponsTableWrap')?.addEventListener('click', async (e) => {
      const tog = e.target.closest('[data-toggle-coupon]');
      if (tog) {
        const code = tog.getAttribute('data-toggle-coupon');
        const curActive = tog.getAttribute('data-coupon-active') === '1';
        try {
          await NexusAPI.toggleCoupon(code, !curActive);
          await refreshAllData();
          showToast(`Promo ${code} ${!curActive ? 'activated' : 'paused'}`, 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
        return;
      }

      const del = e.target.closest('[data-del-coupon]');
      if (del) {
        const code = del.getAttribute('data-del-coupon');
        if (!confirm(`Delete promo code ${code}?`)) return;
        try {
          await NexusAPI.deleteCoupon(code);
          await refreshAllData();
          showToast(`Deleted promo code ${code}`, 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    });

    document.getElementById('changeAdminPasswordForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const curPass = String(fd.get('currentPassword') || '');
      const newPass = String(fd.get('newPassword') || '');
      const confPass = String(fd.get('confirmPassword') || '');
      if (newPass !== confPass) {
        showToast('New password and confirmation do not match.', 'error');
        return;
      }
      try {
        await NexusAPI.changePassword(curPass, newPass);
        e.target.reset();
        showToast('Administrator password rotated and session re-keyed!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('exportDbBtn')?.addEventListener('click', async () => {
      try {
        const data = await NexusAPI.exportDb();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `nexus-techshop-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Exported JSON database snapshot', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('importDbFileInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        await NexusAPI.importDb(parsed);
        await refreshAllData();
        showToast('Database backup restored!', 'success');
      } catch (err) {
        showToast('Import failed: ' + err.message, 'error');
      } finally {
        e.target.value = '';
      }
    });

    document.getElementById('factoryResetDbBtn')?.addEventListener('click', async () => {
      if (!confirm('Reset products, orders, and coupons back to the factory seed dataset?')) return;
      try {
        await NexusAPI.resetFactoryDb();
        await refreshAllData();
        showToast('Reset store to factory seed catalog!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  async function initAdmin() {
    initTheme();
    bindEvents();
    const verifiedAdmin = await NexusAPI.verifySession('admin');
    if (verifiedAdmin) {
      showAdminShell(verifiedAdmin);
    } else {
      showLoginGate();
    }
  }

  document.addEventListener('DOMContentLoaded', initAdmin);
})();
