/**
 * NEXUS // TECH — Storefront Application Controller (js/store.js)
 */
(function () {
  const CART_KEY = 'nexus_tech_cart_v1';
  const WISH_KEY = 'nexus_tech_wishlist_v1';
  const RECENT_ORDERS_KEY = 'nexus_tech_my_orders_v1';
  const THEME_KEY = 'nexus_tech_theme_v1';

  const state = {
    categories: [],
    products: [],
    coupons: [],
    selectedCategory: 'all',
    searchQuery: '',
    maxPrice: 3000,
    inStockOnly: false,
    sortBy: 'featured',
    viewMode: 'grid', // 'grid' | 'list'
    cart: JSON.parse(localStorage.getItem(CART_KEY) || '[]'),
    wishlist: JSON.parse(localStorage.getItem(WISH_KEY) || '[]'),
    compareIds: [],
    appliedCoupon: null,
    activeModalProduct: null,
    selectedOptions: {} // { optionIndex: choiceIndex }
  };

  // Helpers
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

  function fmtMoneyShort(n) {
    const val = Number(n || 0);
    return Number.isInteger(val)
      ? '$' + val.toLocaleString('en-US')
      : fmtMoney(val);
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast ${type === 'success' ? 'toast-success' : type === 'error' ? 'toast-error' : ''}`;
    el.innerHTML = `<span>${esc(message)}</span>`;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      setTimeout(() => el.remove(), 220);
    }, 3100);
  }

  function saveCart() {
    localStorage.setItem(CART_KEY, JSON.stringify(state.cart));
    renderCart();
  }

  function saveWishlist() {
    localStorage.setItem(WISH_KEY, JSON.stringify(state.wishlist));
    renderWishlist();
    renderCatalog();
  }

  // Theme Initialization
  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY) || 'dark';
    document.documentElement.setAttribute('data-theme', saved);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem(THEME_KEY, next);
    showToast(`Switched to ${next === 'dark' ? 'OLED Dark' : 'High-Contrast Light'} theme`);
  }

  // Overlays (Drawers & Modals)
  function closeAllOverlays() {
    document.getElementById('globalBackdrop')?.classList.remove('open');
    document.querySelectorAll('.drawer.open, .modal-wrap.open').forEach((el) => el.classList.remove('open'));
  }

  function openDrawer(id) {
    closeAllOverlays();
    document.getElementById('globalBackdrop')?.classList.add('open');
    document.getElementById(id)?.classList.add('open');
  }

  function openModal(id) {
    closeAllOverlays();
    document.getElementById('globalBackdrop')?.classList.add('open');
    document.getElementById(id)?.classList.add('open');
  }

  // Category Strip
  function renderCategories() {
    const strip = document.getElementById('categoryStrip');
    if (!strip) return;

    const totalCount = state.products.length;
    const pills = [
      `<button class="cat-pill ${state.selectedCategory === 'all' ? 'active' : ''}" data-cat="all">
        <span>All Hardware</span>
        <span class="text-mono text-xs" style="opacity:0.75;">(${totalCount})</span>
      </button>`
    ];

    for (const cat of state.categories) {
      const count = state.products.filter((p) => p.category === cat.id).length;
      pills.push(`
        <button class="cat-pill ${state.selectedCategory === cat.id ? 'active' : ''}" data-cat="${esc(cat.id)}">
          <span>${esc(cat.name)}</span>
          <span class="text-mono text-xs" style="opacity:0.75;">(${count})</span>
        </button>
      `);
    }
    strip.innerHTML = pills.join('');
  }

  // Filtered & Sorted Products
  function getFilteredProducts() {
    const q = state.searchQuery.trim().toLowerCase();
    return state.products
      .filter((p) => {
        if (state.selectedCategory !== 'all' && p.category !== state.selectedCategory) return false;
        if (Number(p.price) > state.maxPrice) return false;
        if (state.inStockOnly && Number(p.stock) <= 0) return false;
        if (q) {
          const hay = `${p.name} ${p.brand} ${p.sku} ${p.category} ${p.shortDesc}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        switch (state.sortBy) {
          case 'price-asc':
            return Number(a.price) - Number(b.price);
          case 'price-desc':
            return Number(b.price) - Number(a.price);
          case 'rating':
            return Number(b.rating || 0) - Number(a.rating || 0);
          case 'name':
            return a.name.localeCompare(b.name);
          default:
            return (b.featured ? 1 : 0) - (a.featured ? 1 : 0);
        }
      });
  }

  function getBadgeClass(badge) {
    const b = String(badge || '').toUpperCase();
    if (!b) return 'pill-accent';
    if (b.includes('SALE') || b.includes('HOT')) return 'pill-danger';
    if (b.includes('LOW')) return 'pill-warning';
    if (b.includes('NEW')) return 'pill-info';
    return 'pill-accent';
  }

  // Render Catalog Grid
  function renderCatalog() {
    const grid = document.getElementById('catalogGrid');
    const summary = document.getElementById('catalogResultSummary');
    if (!grid) return;

    grid.classList.toggle('list-view', state.viewMode === 'list');
    const list = getFilteredProducts();

    if (summary) {
      summary.textContent = `Showing ${list.length} of ${state.products.length} precision hardware items`;
    }

    if (list.length === 0) {
      grid.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 3.5rem 1.5rem; background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: var(--radius-md);">
          <h3 style="font-size: 1.15rem; font-weight: 700;">No matching hardware found</h3>
          <p class="text-sm text-secondary mt-1">Try broadening your search, raising the max price slider, or resetting filters.</p>
          <button class="btn btn-secondary btn-sm mt-2" id="resetFiltersBtn">Reset All Filters</button>
        </div>
      `;
      document.getElementById('resetFiltersBtn')?.addEventListener('click', resetFilters);
      return;
    }

    grid.innerHTML = list
      .map((p) => {
        const inWish = state.wishlist.includes(p.id);
        const inCompare = state.compareIds.includes(p.id);
        const stock = Number(p.stock) || 0;
        const hasDiscount = Number(p.originalPrice) > Number(p.price);

        const stockTag =
          stock <= 0
            ? `<span class="text-xs font-bold" style="color: var(--danger);">Out of Stock</span>`
            : stock <= 8
            ? `<span class="text-xs font-bold" style="color: var(--warning);">Only ${stock} left</span>`
            : `<span class="text-xs" style="color: var(--success);">● In Stock (${stock})</span>`;

        return `
          <div class="product-card-wrap">
            <article class="product-card">
              <div class="product-media" data-open-product="${esc(p.id)}">
                <img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" onerror="this.src='assets/images/prod-laptop.png'" />
                <div class="product-badges">
                  ${p.badge ? `<span class="pill-badge ${getBadgeClass(p.badge)}">${esc(p.badge)}</span>` : ''}
                </div>
                <div class="product-quick-actions">
                  <button class="quick-circle-btn ${inWish ? 'wish-active' : ''}" data-toggle-wish="${esc(p.id)}" title="Save to Wishlist" aria-label="Wishlist">
                    ♥
                  </button>
                  <button class="quick-circle-btn ${inCompare ? 'active' : ''}" data-toggle-compare="${esc(p.id)}" title="Compare Specs" aria-label="Compare">
                    ⇄
                  </button>
                </div>
              </div>

              <div class="product-body">
                <div class="product-meta-top">
                  <span>${esc(p.brand || 'NEXUS')} • ${esc(p.sku)}</span>
                  <span style="color: var(--warning);">★ ${Number(p.rating || 5).toFixed(1)} (${Number(p.reviewCount || 0)})</span>
                </div>

                <h3 class="product-title" data-open-product="${esc(p.id)}">${esc(p.name)}</h3>
                <p class="product-desc">${esc(p.shortDesc || p.description)}</p>

                <div class="flex items-center justify-between mt-1">
                  ${stockTag}
                  <button class="text-xs text-mono" style="color: var(--accent-cyan);" data-open-product="${esc(p.id)}">Configure →</button>
                </div>

                <div class="product-footer">
                  <div class="price-block">
                    <span class="price-current">${fmtMoneyShort(p.price)}</span>
                    ${hasDiscount ? `<span class="price-original">${fmtMoneyShort(p.originalPrice)}</span>` : ''}
                  </div>
                  <button class="btn btn-primary btn-sm" data-quick-add="${esc(p.id)}" ${stock <= 0 ? 'disabled' : ''}>
                    ${stock <= 0 ? 'Sold Out' : '+ Add to Cart'}
                  </button>
                </div>
              </div>
            </article>
          </div>
        `;
      })
      .join('');
  }

  function resetFilters() {
    state.selectedCategory = 'all';
    state.searchQuery = '';
    state.maxPrice = 3000;
    state.inStockOnly = false;
    state.sortBy = 'featured';

    const searchInput = document.getElementById('globalSearchInput');
    const priceInput = document.getElementById('priceRangeInput');
    const priceLabel = document.getElementById('priceRangeLabel');
    const stockCheck = document.getElementById('inStockOnlyCheck');
    const sortSel = document.getElementById('sortSelect');

    if (searchInput) searchInput.value = '';
    if (priceInput) priceInput.value = '3000';
    if (priceLabel) priceLabel.textContent = '$3,000';
    if (stockCheck) stockCheck.checked = false;
    if (sortSel) sortSel.value = 'featured';

    renderCategories();
    renderCatalog();
  }

  // Product Detail & Interactive Spec Configurator Modal
  function openProductDetail(productId) {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) return;
    state.activeModalProduct = prod;
    state.selectedOptions = {};
    (prod.options || []).forEach((_, idx) => {
      state.selectedOptions[idx] = 0;
    });
    renderProductModalContent();
    openModal('productModal');
  }

  function getConfiguredVariantAndPrice(prod) {
    let delta = 0;
    const labels = [];
    (prod.options || []).forEach((opt, oIdx) => {
      const cIdx = state.selectedOptions[oIdx] || 0;
      const choice = (opt.choices || [])[cIdx];
      if (choice) {
        delta += Number(choice.priceDelta) || 0;
        labels.push(choice.label);
      }
    });
    return {
      finalPrice: Number(prod.price) + delta,
      variantLabel: labels.length ? labels.join(' • ') : 'Standard Edition'
    };
  }

  function renderProductModalContent() {
    const prod = state.activeModalProduct;
    if (!prod) return;

    const skuEl = document.getElementById('modalProdSku');
    const bodyEl = document.getElementById('productModalBody');
    if (skuEl) skuEl.textContent = `${prod.brand} // SKU: ${prod.sku}`;
    if (!bodyEl) return;

    const { finalPrice, variantLabel } = getConfiguredVariantAndPrice(prod);
    const stock = Number(prod.stock) || 0;

    const optionsHtml = (prod.options || [])
      .map((opt, oIdx) => {
        const chips = (opt.choices || [])
          .map((ch, cIdx) => {
            const active = (state.selectedOptions[oIdx] || 0) === cIdx;
            const deltaTxt = Number(ch.priceDelta) > 0 ? ` (+$${ch.priceDelta})` : '';
            return `<button type="button" class="choice-chip ${active ? 'active' : ''}" data-opt-idx="${oIdx}" data-choice-idx="${cIdx}">
              ${esc(ch.label)}${esc(deltaTxt)}
            </button>`;
          })
          .join('');
        return `
          <div class="mt-2">
            <div class="form-label">${esc(opt.name)}</div>
            <div class="option-choices">${chips}</div>
          </div>
        `;
      })
      .join('');

    const specsEntries = Object.entries(prod.specs || {});
    const specsHtml = specsEntries.length
      ? `<table class="specs-table">
          <tbody>
            ${specsEntries.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="text-mono">${esc(v)}</td></tr>`).join('')}
          </tbody>
        </table>`
      : `<p class="text-xs text-muted mt-1">Standard factory specifications.</p>`;

    const reviews = prod.reviews || [];
    const reviewsHtml = reviews.length
      ? reviews
          .map(
            (r) => `
          <div style="padding: 0.75rem 0; border-bottom: 1px solid var(--border-subtle);">
            <div class="flex items-center justify-between text-xs">
              <strong>${esc(r.author)}</strong>
              <span class="text-muted">${esc(r.date)} • <span style="color: var(--warning);">${'★'.repeat(Number(r.rating) || 5)}</span></span>
            </div>
            <p class="text-sm text-secondary mt-1">${esc(r.comment)}</p>
          </div>`
          )
          .join('')
      : `<p class="text-sm text-muted mt-1">No reviews yet — be the first to benchmark this hardware.</p>`;

    bodyEl.innerHTML = `
      <div class="detail-grid">
        <div>
          <div class="detail-image-stage">
            <img src="${esc(prod.image)}" alt="${esc(prod.name)}" onerror="this.src='assets/images/prod-laptop.png'" />
          </div>
          <div class="mt-3">
            <h4 class="form-label">Technical Specifications</h4>
            ${specsHtml}
          </div>
        </div>

        <div class="flex" style="flex-direction: column;">
          <div class="flex items-center gap-2">
            ${prod.badge ? `<span class="pill-badge ${getBadgeClass(prod.badge)}">${esc(prod.badge)}</span>` : ''}
            <span class="text-xs" style="color: var(--warning);">★ ${Number(prod.rating || 5).toFixed(1)} (${Number(prod.reviewCount || 0)} verified ratings)</span>
          </div>

          <h2 style="font-size: 1.55rem; font-weight: 800; margin-top: 0.5rem; line-height: 1.2;">${esc(prod.name)}</h2>
          <p class="text-sm text-secondary mt-2">${esc(prod.description || prod.shortDesc)}</p>

          ${optionsHtml}

          <div class="mt-3" style="padding: 1rem; border-radius: var(--radius-md); background: var(--bg-elevated); border: 1px solid var(--border-subtle);">
            <div class="flex items-center justify-between">
              <div>
                <div class="text-xs text-muted">CONFIGURED PRICE</div>
                <div style="font-size: 1.65rem; font-weight: 800;" class="text-mono">${fmtMoney(finalPrice)}</div>
                <div class="text-xs text-secondary">${esc(variantLabel)}</div>
              </div>
              <div class="text-xs font-bold" style="color: ${stock > 0 ? 'var(--success)' : 'var(--danger)'};">
                ${stock > 0 ? `● ${stock} Units Ready` : 'Out of Stock'}
              </div>
            </div>

            <div class="flex gap-2 mt-2">
              <button class="btn btn-gradient w-full" id="modalAddConfiguredBtn" ${stock <= 0 ? 'disabled' : ''}>
                ${stock <= 0 ? 'Currently Out of Stock' : 'Add Configured Build to Cart'}
              </button>
              <button class="btn btn-secondary" id="modalCompareToggleBtn" title="Add to Compare">⇄</button>
            </div>
          </div>

          <!-- Customer Reviews & Review Form -->
          <div class="mt-3">
            <h4 class="form-label">Customer Benchmarks & Reviews (${reviews.length})</h4>
            <div style="max-height: 190px; overflow-y: auto; margin-top: 0.35rem;">
              ${reviewsHtml}
            </div>

            <form id="addReviewForm" class="mt-2" style="padding-top: 0.75rem; border-top: 1px solid var(--border-subtle);">
              <div class="form-label">Write a Hardware Review</div>
              <div class="flex gap-1 mt-1">
                <input type="text" name="author" class="form-control" placeholder="Your Name" required style="flex: 1;" value="${esc(NexusAPI.getCurrentUser()?.name || '')}" />
                <select name="rating" class="form-control" style="width: 115px;">
                  <option value="5">★★★★★ (5)</option>
                  <option value="4">★★★★☆ (4)</option>
                  <option value="3">★★★☆☆ (3)</option>
                  <option value="2">★★☆☆☆ (2)</option>
                  <option value="1">★☆☆☆☆ (1)</option>
                </select>
              </div>
              <div class="flex gap-1 mt-1">
                <input type="text" name="comment" class="form-control" placeholder="Share thermals, build quality, FPS..." required />
                <button type="submit" class="btn btn-secondary btn-sm">Post</button>
              </div>
            </form>
          </div>
        </div>
      </div>
    `;

    // Bind Option Choice Chips
    bodyEl.querySelectorAll('[data-opt-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const oIdx = Number(btn.getAttribute('data-opt-idx'));
        const cIdx = Number(btn.getAttribute('data-choice-idx'));
        state.selectedOptions[oIdx] = cIdx;
        renderProductModalContent();
      });
    });

    // Bind Add Configured Item
    document.getElementById('modalAddConfiguredBtn')?.addEventListener('click', () => {
      addToCart(prod, variantLabel, finalPrice);
      openDrawer('cartDrawer');
    });

    document.getElementById('modalCompareToggleBtn')?.addEventListener('click', () => {
      toggleCompare(prod.id);
    });

    // Bind Add Review
    document.getElementById('addReviewForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const updated = await NexusAPI.addReview(prod.id, {
          author: fd.get('author'),
          rating: Number(fd.get('rating')),
          comment: fd.get('comment')
        });
        const idx = state.products.findIndex((x) => x.id === prod.id);
        if (idx !== -1) state.products[idx] = updated;
        state.activeModalProduct = updated;
        renderProductModalContent();
        renderCatalog();
        showToast('Review posted! Thank you for your feedback.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  // Cart Operations
  function addToCart(prod, variant = '', customPrice = null) {
    const stock = Number(prod.stock) || 0;
    if (stock <= 0) {
      showToast('This item is currently out of stock.', 'error');
      return;
    }
    const defaultVariant =
      variant ||
      (prod.options && prod.options[0] && prod.options[0].choices && prod.options[0].choices[0]
        ? prod.options[0].choices[0].label
        : 'Standard Edition');
    const unitPrice = customPrice !== null ? Number(customPrice) : Number(prod.price);
    const key = `${prod.id}::${defaultVariant}`;

    const existing = state.cart.find((item) => item.key === key);
    if (existing) {
      if (existing.qty + 1 > stock) {
        showToast(`Maximum available stock (${stock}) reached.`, 'error');
        return;
      }
      existing.qty += 1;
    } else {
      state.cart.push({
        key,
        productId: prod.id,
        name: prod.name,
        variant: defaultVariant,
        price: unitPrice,
        qty: 1,
        image: prod.image
      });
    }
    saveCart();
    showToast(`Added ${prod.name} to cart`, 'success');
  }

  function computeCartTotals(shippingMethod = 'standard') {
    const subtotal = state.cart.reduce((sum, item) => sum + Number(item.price) * Number(item.qty), 0);
    let discount = 0;

    if (state.appliedCoupon) {
      const c = state.appliedCoupon;
      if (subtotal >= Number(c.minSubtotal || 0)) {
        discount = c.type === 'percent' ? subtotal * (Number(c.value) / 100) : Number(c.value);
        discount = Math.min(subtotal, Number(discount.toFixed(2)));
      } else {
        state.appliedCoupon = null;
      }
    }

    const afterDiscount = Math.max(0, subtotal - discount);
    const shippingCost = afterDiscount === 0 ? 0 : shippingMethod === 'express' ? (afterDiscount >= 500 ? 0 : 25) : 0;
    const tax = Number((afterDiscount * 0.08).toFixed(2));
    const total = Number((afterDiscount + shippingCost + tax).toFixed(2));

    return { subtotal, discount, shippingCost, tax, total };
  }

  function renderCart() {
    const count = state.cart.reduce((s, i) => s + Number(i.qty), 0);
    const badge = document.getElementById('cartCountBadge');
    const headerCount = document.getElementById('cartHeaderCount');
    if (badge) badge.textContent = String(count);
    if (headerCount) headerCount.textContent = String(count);

    const container = document.getElementById('cartItemsContainer');
    const shipBanner = document.getElementById('freeShipBanner');
    const promoSection = document.getElementById('cartPromoSection');
    const proceedBtn = document.getElementById('proceedCheckoutBtn');
    if (!container) return;

    const { subtotal, discount } = computeCartTotals('standard');

    if (shipBanner) {
      if (subtotal >= 500) {
        shipBanner.innerHTML = `<span style="color: var(--success); font-weight: 700;">✓ Unlocked FREE Express Air Shipping!</span>`;
      } else {
        const diff = fmtMoney(500 - subtotal);
        shipBanner.innerHTML = `Add <strong>${diff}</strong> more to unlock <strong>FREE Express Air Shipping</strong>.`;
      }
    }

    if (state.cart.length === 0) {
      container.innerHTML = `
        <div style="text-align: center; padding: 2.5rem 1rem;">
          <p class="text-secondary font-bold">Your hardware cart is empty.</p>
          <p class="text-xs text-muted mt-1">Explore GPUs, OLED laptops, and peripherals to start building.</p>
        </div>
      `;
      if (promoSection) promoSection.classList.add('hidden');
      if (proceedBtn) proceedBtn.disabled = true;
    } else {
      if (promoSection) promoSection.classList.remove('hidden');
      if (proceedBtn) proceedBtn.disabled = false;

      container.innerHTML = state.cart
        .map(
          (item, idx) => `
          <div class="cart-item">
            <img src="${esc(item.image)}" alt="${esc(item.name)}" onerror="this.src='assets/images/prod-laptop.png'" />
            <div style="flex: 1; min-width: 0;">
              <div class="font-bold text-sm" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${esc(item.name)}</div>
              <div class="text-xs text-muted">${esc(item.variant)}</div>
              <div class="flex items-center justify-between mt-1">
                <div class="qty-stepper">
                  <button type="button" data-cart-dec="${idx}">−</button>
                  <span>${item.qty}</span>
                  <button type="button" data-cart-inc="${idx}">+</button>
                </div>
                <span class="text-mono font-bold text-sm">${fmtMoney(item.price * item.qty)}</span>
              </div>
            </div>
            <button type="button" class="text-muted text-xs" data-cart-rm="${idx}" title="Remove">✕</button>
          </div>`
        )
        .join('');
    }

    const activeCouponBadge = document.getElementById('activeCouponBadge');
    if (activeCouponBadge) {
      activeCouponBadge.innerHTML = state.appliedCoupon
        ? `<span style="color: var(--success);">✓ Code <strong>${esc(state.appliedCoupon.code)}</strong> active (${esc(state.appliedCoupon.description || 'Discount applied')}) <button type="button" id="removeCouponBtn" style="text-decoration:underline; margin-left:4px;">Remove</button></span>`
        : '';
      document.getElementById('removeCouponBtn')?.addEventListener('click', () => {
        state.appliedCoupon = null;
        renderCart();
      });
    }

    document.getElementById('cartSubtotalVal').textContent = fmtMoney(subtotal);
    const discRow = document.getElementById('cartDiscountRow');
    if (discount > 0) {
      discRow?.classList.remove('hidden');
      document.getElementById('cartDiscountVal').textContent = '-' + fmtMoney(discount);
    } else {
      discRow?.classList.add('hidden');
    }
    document.getElementById('cartTotalVal').textContent = fmtMoney(Math.max(0, subtotal - discount));
  }

  // Wishlist Operations
  function toggleWishlist(productId) {
    const idx = state.wishlist.indexOf(productId);
    if (idx === -1) {
      state.wishlist.push(productId);
      showToast('Saved to wishlist', 'success');
    } else {
      state.wishlist.splice(idx, 1);
      showToast('Removed from wishlist');
    }
    saveWishlist();
  }

  function renderWishlist() {
    const badge = document.getElementById('wishlistCountBadge');
    const container = document.getElementById('wishlistItemsContainer');
    if (badge) {
      badge.textContent = String(state.wishlist.length);
      badge.classList.toggle('hidden', state.wishlist.length === 0);
    }
    if (!container) return;

    const items = state.wishlist
      .map((id) => state.products.find((p) => p.id === id))
      .filter(Boolean);

    if (items.length === 0) {
      container.innerHTML = `<p class="text-sm text-muted" style="text-align:center; padding: 2.5rem 1rem;">No saved hardware yet. Click ♥ on any product card to bookmark it.</p>`;
      return;
    }

    container.innerHTML = items
      .map(
        (p) => `
        <div class="cart-item">
          <img src="${esc(p.image)}" alt="${esc(p.name)}" onerror="this.src='assets/images/prod-laptop.png'" />
          <div style="flex:1;">
            <div class="font-bold text-sm">${esc(p.name)}</div>
            <div class="text-mono text-sm mt-1">${fmtMoneyShort(p.price)}</div>
            <div class="flex gap-1 mt-1">
              <button class="btn btn-primary btn-sm" data-wish-move="${esc(p.id)}">Move to Cart</button>
              <button class="btn btn-ghost btn-sm" data-toggle-wish="${esc(p.id)}">Remove</button>
            </div>
          </div>
        </div>`
      )
      .join('');
  }

  // Product Comparison
  function toggleCompare(productId) {
    const idx = state.compareIds.indexOf(productId);
    if (idx !== -1) {
      state.compareIds.splice(idx, 1);
    } else {
      if (state.compareIds.length >= 3) {
        showToast('You can compare up to 3 hardware items side-by-side.', 'error');
        return;
      }
      state.compareIds.push(productId);
      showToast('Added to comparison dock');
    }
    renderCompareDock();
    renderCatalog();
  }

  function renderCompareDock() {
    const dock = document.getElementById('compareDock');
    const countTxt = document.getElementById('compareCountText');
    if (countTxt) countTxt.textContent = String(state.compareIds.length);
    dock?.classList.toggle('visible', state.compareIds.length > 0);
  }

  function openCompareModal() {
    const prods = state.compareIds.map((id) => state.products.find((p) => p.id === id)).filter(Boolean);
    const body = document.getElementById('compareModalBody');
    if (!body || prods.length === 0) return;

    const allSpecKeys = Array.from(
      new Set(prods.flatMap((p) => Object.keys(p.specs || {})))
    );

    body.innerHTML = `
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Specification</th>
              ${prods.map((p) => `<th>${esc(p.name)}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="text-muted">Preview</td>
              ${prods
                .map(
                  (p) => `<td><img src="${esc(p.image)}" alt="${esc(p.name)}" style="width:110px; height:76px; object-fit:cover; border-radius:8px;" /></td>`
                )
                .join('')}
            </tr>
            <tr>
              <td class="text-muted">Price</td>
              ${prods.map((p) => `<td class="text-mono font-bold">${fmtMoneyShort(p.price)}</td>`).join('')}
            </tr>
            <tr>
              <td class="text-muted">Brand / SKU</td>
              ${prods.map((p) => `<td class="text-mono text-xs">${esc(p.brand)} • ${esc(p.sku)}</td>`).join('')}
            </tr>
            <tr>
              <td class="text-muted">Rating</td>
              ${prods.map((p) => `<td style="color:var(--warning);">★ ${Number(p.rating || 5).toFixed(1)} (${p.reviewCount || 0})</td>`).join('')}
            </tr>
            ${allSpecKeys
              .map(
                (key) => `
              <tr>
                <td class="text-muted">${esc(key)}</td>
                ${prods.map((p) => `<td class="text-mono text-xs">${esc((p.specs || {})[key] || '—')}</td>`).join('')}
              </tr>`
              )
              .join('')}
            <tr>
              <td class="text-muted">Action</td>
              ${prods
                .map(
                  (p) => `<td><button class="btn btn-primary btn-sm" data-quick-add="${esc(p.id)}" ${p.stock <= 0 ? 'disabled' : ''}>+ Add to Cart</button></td>`
                )
                .join('')}
            </tr>
          </tbody>
        </table>
      </div>
    `;
    openModal('compareModal');
  }

  // Frictionless Checkout Flow
  function openCheckoutModal() {
    if (state.cart.length === 0) return;
    const user = NexusAPI.getCurrentUser();
    const title = document.getElementById('checkoutModalTitle');
    const body = document.getElementById('checkoutModalBody');
    if (title) title.textContent = 'Secure Hardware Checkout';
    if (!body) return;

    let shippingMethod = 'standard';

    function renderFormSummary() {
      const totals = computeCartTotals(shippingMethod);
      const sumBox = document.getElementById('checkoutTotalsSummary');
      if (!sumBox) return;
      sumBox.innerHTML = `
        <div class="flex justify-between text-sm"><span>Items Subtotal</span><span class="text-mono">${fmtMoney(totals.subtotal)}</span></div>
        ${totals.discount > 0 ? `<div class="flex justify-between text-sm mt-1" style="color:var(--success);"><span>Discount (${esc(state.appliedCoupon?.code)})</span><span class="text-mono">-${fmtMoney(totals.discount)}</span></div>` : ''}
        <div class="flex justify-between text-sm mt-1"><span>Shipping (${shippingMethod === 'express' ? 'Express Air' : 'Standard Insured'})</span><span class="text-mono">${totals.shippingCost === 0 ? 'FREE' : fmtMoney(totals.shippingCost)}</span></div>
        <div class="flex justify-between text-sm mt-1"><span>Estimated Tax (8%)</span><span class="text-mono">${fmtMoney(totals.tax)}</span></div>
        <div class="flex justify-between font-bold mt-2" style="font-size: 1.15rem; padding-top: 0.65rem; border-top: 1px solid var(--border-subtle);">
          <span>Total Due</span>
          <span class="text-mono" style="color: var(--accent-cyan);">${fmtMoney(totals.total)}</span>
        </div>
      `;
    }

    body.innerHTML = `
      <div class="flex items-center justify-between" style="margin-bottom: 1rem;">
        <span class="text-xs text-secondary">Complete your dispatch & payment details below.</span>
        <button type="button" class="btn btn-secondary btn-sm" id="fillDemoCheckoutBtn">⚡ Auto-Fill Demo Details</button>
      </div>

      <form id="checkoutForm" class="flex" style="flex-direction: column; gap: 0.9rem;">
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 0.85rem;">
          <div class="form-group">
            <label class="form-label">Full Name *</label>
            <input type="text" name="name" class="form-control" required value="${esc(user?.name || '')}" placeholder="Alex Mercer" />
          </div>
          <div class="form-group">
            <label class="form-label">Email for Telemetry *</label>
            <input type="email" name="email" class="form-control" required value="${esc(user?.email || '')}" placeholder="alex@domain.com" />
          </div>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 0.85rem;">
          <div class="form-group">
            <label class="form-label">Phone Number *</label>
            <input type="tel" name="phone" class="form-control" required placeholder="+1 (555) 234-8891" />
          </div>
          <div class="form-group">
            <label class="form-label">Shipping Speed</label>
            <select name="shippingMethod" id="checkoutShipSelect" class="form-control">
              <option value="standard">Standard Insured Courier (FREE)</option>
              <option value="express">Express Air Priority (FREE $500+ / $25)</option>
            </select>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Delivery Street Address, City & Postal Code *</label>
          <input type="text" name="address" class="form-control" required placeholder="742 Evergreen Terrace, Suite 4B, Seattle, WA 98101" />
        </div>

        <div class="form-group">
          <label class="form-label">Payment Method</label>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 0.6rem;">
            <label class="choice-chip active" style="display:flex; align-items:center; gap:0.45rem; cursor:pointer;">
              <input type="radio" name="paymentMethod" value="card" checked />
              <span>💳 Credit / Debit</span>
            </label>
            <label class="choice-chip" style="display:flex; align-items:center; gap:0.45rem; cursor:pointer;">
              <input type="radio" name="paymentMethod" value="qr" />
              <span>📱 Instant QR Pay</span>
            </label>
            <label class="choice-chip" style="display:flex; align-items:center; gap:0.45rem; cursor:pointer;">
              <input type="radio" name="paymentMethod" value="cod" />
              <span>📦 Cash on Delivery</span>
            </label>
          </div>
        </div>

        <div id="checkoutTotalsSummary" style="padding: 1rem; border-radius: var(--radius-md); background: var(--bg-elevated); border: 1px solid var(--border-subtle);"></div>

        <button type="submit" class="btn btn-gradient w-full" id="placeOrderSubmitBtn" style="padding-block: 0.85rem; font-size: 1rem;">
          Authorize & Place Hardware Order
        </button>
      </form>
    `;

    renderFormSummary();

    // Payment chip highlight
    body.querySelectorAll('input[name="paymentMethod"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        body.querySelectorAll('input[name="paymentMethod"]').forEach((r) => r.closest('label')?.classList.toggle('active', r.checked));
      });
    });

    document.getElementById('checkoutShipSelect')?.addEventListener('change', (e) => {
      shippingMethod = e.target.value;
      renderFormSummary();
    });

    document.getElementById('fillDemoCheckoutBtn')?.addEventListener('click', () => {
      const f = document.getElementById('checkoutForm');
      if (!f) return;
      if (!f.elements.name.value) f.elements.name.value = 'Alex Mercer';
      if (!f.elements.email.value) f.elements.email.value = 'alex.mercer@example.com';
      f.elements.phone.value = '+1 (555) 234-8891';
      f.elements.address.value = '742 Evergreen Terrace, Suite 4B, Seattle, WA 98101';
    });

    document.getElementById('checkoutForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('placeOrderSubmitBtn');
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Processing Encrypted Order...';
      }
      const fd = new FormData(e.target);
      const totals = computeCartTotals(shippingMethod);

      try {
        const createdOrder = await NexusAPI.createOrder({
          customer: {
            name: fd.get('name'),
            email: fd.get('email'),
            phone: fd.get('phone'),
            address: fd.get('address')
          },
          shippingMethod,
          paymentMethod: fd.get('paymentMethod'),
          couponCode: state.appliedCoupon ? state.appliedCoupon.code : '',
          ...totals,
          items: state.cart.map(({ key, ...rest }) => rest)
        });

        // Remember recent order IDs locally
        const recent = JSON.parse(localStorage.getItem(RECENT_ORDERS_KEY) || '[]');
        recent.unshift(createdOrder.id);
        localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(recent.slice(0, 10)));

        // Refresh products stock
        state.products = await NexusAPI.getProducts();
        state.cart = [];
        state.appliedCoupon = null;
        saveCart();
        renderCatalog();

        if (title) title.textContent = 'Order Confirmed // Dispatch Scheduled';
        body.innerHTML = `
          <div style="text-align: center; padding: 1rem 0.5rem;">
            <div style="width: 58px; height: 58px; border-radius: 50%; background: var(--success-bg); color: var(--success); display: grid; place-items: center; margin: 0 auto; font-size: 1.6rem; font-weight: 800;">✓</div>
            <h3 style="font-size: 1.35rem; font-weight: 800; margin-top: 0.9rem;">Thank you, ${esc(createdOrder.customer.name)}!</h3>
            <p class="text-sm text-secondary mt-1">Your order has been logged in our fulfillment system and stock has been reserved.</p>

            <div class="mt-3" style="padding: 1rem; border-radius: var(--radius-md); background: var(--bg-elevated); border: 1px solid var(--border-accent); text-align: left;">
              <div class="flex justify-between items-center">
                <span class="text-xs text-muted">ORDER TRACKING ID</span>
                <span class="pill-badge pill-info">${esc(createdOrder.status)}</span>
              </div>
              <div class="text-mono font-bold mt-1" style="font-size: 1.3rem; color: var(--accent-cyan);">${esc(createdOrder.id)}</div>
              <div class="text-xs text-secondary mt-1">Total Charged: <strong>${fmtMoney(createdOrder.total)}</strong> • Ship to: ${esc(createdOrder.customer.address)}</div>
            </div>

            <div class="flex justify-center gap-2 mt-3" style="flex-wrap: wrap;">
              <button class="btn btn-primary" id="trackThisNewOrderBtn">Track Live Status</button>
              <a href="admin.html" class="btn btn-secondary">View in Admin Console</a>
              <button class="btn btn-ghost" data-close-overlay>Continue Shopping</button>
            </div>
          </div>
        `;

        body.querySelector('[data-close-overlay]')?.addEventListener('click', closeAllOverlays);
        document.getElementById('trackThisNewOrderBtn')?.addEventListener('click', () => {
          openOrderTracker(createdOrder.id);
        });
        showToast(`Order ${createdOrder.id} confirmed!`, 'success');
      } catch (err) {
        if (btn) {
          btn.disabled = false;
          btn.textContent = 'Authorize & Place Hardware Order';
        }
        showToast(err.message, 'error');
      }
    });

    openModal('checkoutModal');
  }

  // Order Tracking Lookup
  async function openOrderTracker(prefillId = '') {
    openModal('trackModal');
    const input = document.getElementById('trackOrderIdInput');
    if (prefillId && input) {
      input.value = prefillId;
      await runOrderLookup(prefillId);
    } else {
      const recent = JSON.parse(localStorage.getItem(RECENT_ORDERS_KEY) || '[]');
      const user = NexusAPI.getCurrentUser();
      if (user?.email) {
        await runOrderLookup(user.email);
      } else if (recent[0] && input) {
        input.value = recent[0];
        await runOrderLookup(recent[0]);
      }
    }
  }

  async function runOrderLookup(query) {
    const container = document.getElementById('trackResultContainer');
    if (!container) return;
    const q = String(query || '').trim();
    if (!q) return;

    container.innerHTML = `<p class="text-sm text-muted">Querying telemetry...</p>`;
    try {
      let orders = [];
      if (q.includes('@')) {
        orders = await NexusAPI.getOrders(q);
      } else {
        const single = await NexusAPI.getOrder(q);
        if (single) orders = [single];
      }

      if (!orders.length) {
        container.innerHTML = `<p class="text-sm" style="color:var(--danger);">No orders found matching "${esc(q)}".</p>`;
        return;
      }

      const steps = ['Pending', 'Processing', 'Shipped', 'Delivered'];
      container.innerHTML = orders
        .map((o) => {
          const stepIdx = steps.indexOf(o.status);
          const statusBadgeClass =
            o.status === 'Delivered'
              ? 'pill-success'
              : o.status === 'Cancelled'
              ? 'pill-danger'
              : o.status === 'Shipped'
              ? 'pill-info'
              : 'pill-warning';

          const timelineHtml =
            o.status === 'Cancelled'
              ? `<div class="text-xs font-bold mt-2" style="color: var(--danger);">✕ This order was cancelled and stock restored.</div>`
              : `<div style="display:grid; grid-template-columns: repeat(4, 1fr); gap: 0.4rem; margin-top: 0.9rem;">
                  ${steps
                    .map(
                      (st, idx) => `
                    <div style="text-align:center;">
                      <div style="height: 5px; border-radius: 99px; background: ${idx <= stepIdx ? 'var(--accent-primary)' : 'var(--border-strong)'};"></div>
                      <span class="text-xs ${idx <= stepIdx ? 'font-bold' : 'text-muted'}" style="display:block; margin-top:0.3rem;">${st}</span>
                    </div>`
                    )
                    .join('')}
                </div>`;

          return `
            <div style="padding: 1.1rem; border-radius: var(--radius-md); background: var(--bg-elevated); border: 1px solid var(--border-subtle); margin-bottom: 0.9rem;">
              <div class="flex justify-between items-center" style="flex-wrap: wrap; gap: 0.5rem;">
                <div>
                  <span class="text-mono font-bold" style="color: var(--accent-cyan); font-size: 1.05rem;">${esc(o.id)}</span>
                  <span class="text-xs text-muted" style="margin-left: 0.5rem;">${new Date(o.createdAt).toLocaleDateString()}</span>
                </div>
                <span class="pill-badge ${statusBadgeClass}">${esc(o.status)}</span>
              </div>
              ${timelineHtml}
              <div class="mt-2" style="padding-top: 0.7rem; border-top: 1px solid var(--border-subtle);">
                ${(o.items || [])
                  .map(
                    (it) => `<div class="flex justify-between text-xs mt-1">
                      <span>${it.qty}× ${esc(it.name)} <span class="text-muted">(${esc(it.variant || '')})</span></span>
                      <span class="text-mono">${fmtMoney(it.price * it.qty)}</span>
                    </div>`
                  )
                  .join('')}
                <div class="flex justify-between font-bold text-sm mt-2">
                  <span>Order Total</span>
                  <span class="text-mono">${fmtMoney(o.total)}</span>
                </div>
              </div>
            </div>
          `;
        })
        .join('');
    } catch (err) {
      container.innerHTML = `<p class="text-sm" style="color:var(--danger);">${esc(err.message)}</p>`;
    }
  }

  // Customer Account Modal
  function openAccountModal(mode = 'login') {
    const user = NexusAPI.getCurrentUser();
    const body = document.getElementById('accountModalBody');
    const title = document.getElementById('accountModalTitle');
    if (!body) return;

    if (user) {
      if (title) title.textContent = 'Member Profile';
      body.innerHTML = `
        <div style="padding: 1rem; border-radius: var(--radius-md); background: var(--bg-elevated); border: 1px solid var(--border-subtle);">
          <div class="flex items-center justify-between">
            <div>
              <div class="font-bold">${esc(user.name)}</div>
              <div class="text-xs text-mono text-muted">${esc(user.email)}</div>
            </div>
            <span class="pill-badge pill-accent">${esc(user.role)}</span>
          </div>
        </div>

        <div class="flex" style="flex-direction: column; gap: 0.6rem; margin-top: 1.1rem;">
          <button class="btn btn-secondary w-full" id="acctViewOrdersBtn">View My Orders</button>
          ${user.role === 'admin' ? `<a href="admin.html" class="btn btn-primary w-full">Launch Admin Backend Console</a>` : ''}
          <button class="btn btn-danger w-full" id="acctLogoutBtn">Sign Out</button>
        </div>
      `;

      document.getElementById('acctViewOrdersBtn')?.addEventListener('click', () => openOrderTracker(user.email));
      document.getElementById('acctLogoutBtn')?.addEventListener('click', () => {
        NexusAPI.logout();
        updateUserHeaderState();
        closeAllOverlays();
        showToast('Signed out successfully');
      });
      openModal('accountModal');
      return;
    }

    const isReg = mode === 'register';
    if (title) title.textContent = isReg ? 'Create NEXUS Account' : 'Sign In to NEXUS';

    body.innerHTML = `
      <form id="customerAuthForm" class="flex" style="flex-direction: column; gap: 0.85rem;">
        ${
          isReg
            ? `<div class="form-group">
                <label class="form-label">Full Name</label>
                <input type="text" name="name" class="form-control" required placeholder="Alex Mercer" />
              </div>`
            : ''
        }
        <div class="form-group">
          <label class="form-label">Email Address</label>
          <input type="email" name="email" class="form-control" required placeholder="alex.mercer@example.com" />
        </div>
        <div class="form-group">
          <label class="form-label">Password</label>
          <input type="password" name="password" class="form-control" required placeholder="••••••••" />
        </div>
        <button type="submit" class="btn btn-primary w-full">${isReg ? 'Create Account' : 'Sign In'}</button>
      </form>

      ${
        !isReg
          ? `<button type="button" class="btn btn-secondary btn-sm w-full mt-2" id="demoCustomerLoginBtn">
              ⚡ Instant Demo Sign-In (alex.mercer@example.com)
            </button>`
          : ''
      }

      <div class="text-center text-xs text-secondary mt-3" style="text-align: center;">
        ${
          isReg
            ? `Already have an account? <button type="button" style="color:var(--accent-cyan); font-weight:700;" id="switchToLoginBtn">Sign In</button>`
            : `New to NEXUS? <button type="button" style="color:var(--accent-cyan); font-weight:700;" id="switchToRegBtn">Create Account</button>`
        }
      </div>
    `;

    document.getElementById('switchToRegBtn')?.addEventListener('click', () => openAccountModal('register'));
    document.getElementById('switchToLoginBtn')?.addEventListener('click', () => openAccountModal('login'));

    document.getElementById('demoCustomerLoginBtn')?.addEventListener('click', async () => {
      try {
        const u = await NexusAPI.login('alex.mercer@example.com', 'password123');
        updateUserHeaderState();
        closeAllOverlays();
        showToast(`Welcome back, ${u.name}!`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('customerAuthForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const u = isReg
          ? await NexusAPI.register(fd.get('name'), fd.get('email'), fd.get('password'))
          : await NexusAPI.login(fd.get('email'), fd.get('password'));
        updateUserHeaderState();
        closeAllOverlays();
        showToast(`Signed in as ${u.name}`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    openModal('accountModal');
  }

  function updateUserHeaderState() {
    const user = NexusAPI.getCurrentUser();
    const banner = document.getElementById('welcomeUserBanner');
    if (banner) {
      banner.textContent = user ? `SIGNED IN: ${user.name.toUpperCase()} (${user.role.toUpperCase()})` : '';
    }
  }

  // Live Instant Search Dropdown
  function renderSearchDropdown(query) {
    const dropdown = document.getElementById('searchDropdown');
    if (!dropdown) return;
    const q = query.trim().toLowerCase();
    if (!q) {
      dropdown.classList.remove('open');
      return;
    }

    const matches = state.products
      .filter((p) => `${p.name} ${p.brand} ${p.sku} ${p.category}`.toLowerCase().includes(q))
      .slice(0, 6);

    if (matches.length === 0) {
      dropdown.innerHTML = `<div class="p-2 text-xs text-muted" style="padding: 0.8rem 1rem;">No hardware matching "${esc(query)}"</div>`;
    } else {
      dropdown.innerHTML = matches
        .map(
          (p) => `
          <div class="search-result-item" data-search-pick="${esc(p.id)}">
            <img src="${esc(p.image)}" alt="${esc(p.name)}" onerror="this.src='assets/images/prod-laptop.png'" />
            <div style="flex:1; min-width:0;">
              <div class="font-bold text-sm" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(p.name)}</div>
              <div class="text-xs text-muted text-mono">${esc(p.brand)} • ${esc(p.sku)}</div>
            </div>
            <span class="text-mono font-bold text-sm">${fmtMoneyShort(p.price)}</span>
          </div>`
        )
        .join('');
    }
    dropdown.classList.add('open');
  }

  // Promo Countdown Ticker
  function startCountdown() {
    const el = document.getElementById('promoCountdown');
    if (!el) return;
    let seconds = 14 * 3600 + 42 * 60 + 19;
    setInterval(() => {
      seconds = seconds > 0 ? seconds - 1 : 86400;
      const h = String(Math.floor(seconds / 3600)).padStart(2, '0');
      const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
      const s = String(seconds % 60).padStart(2, '0');
      el.textContent = `ENDS IN ${h}:${m}:${s}`;
    }, 1000);
  }

  // Bind Global Events
  function bindEvents() {
    // Theme Toggle
    document.getElementById('themeToggleBtn')?.addEventListener('click', toggleTheme);

    // Close overlays
    document.getElementById('globalBackdrop')?.addEventListener('click', closeAllOverlays);
    document.querySelectorAll('[data-close-overlay]').forEach((btn) => btn.addEventListener('click', closeAllOverlays));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeAllOverlays();
        document.getElementById('searchDropdown')?.classList.remove('open');
      }
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName || '')) {
        e.preventDefault();
        document.getElementById('globalSearchInput')?.focus();
      }
    });

    // Header Drawers & Modals
    document.getElementById('cartDrawerBtn')?.addEventListener('click', () => openDrawer('cartDrawer'));
    document.getElementById('wishlistDrawerBtn')?.addEventListener('click', () => openDrawer('wishlistDrawer'));
    document.getElementById('openTrackModalBtn')?.addEventListener('click', () => openOrderTracker());
    document.getElementById('footerTrackBtn')?.addEventListener('click', () => openOrderTracker());
    document.getElementById('accountBtn')?.addEventListener('click', () => openAccountModal());
    document.getElementById('footerAccountBtn')?.addEventListener('click', () => openAccountModal());

    // Hero CTA & Promo Code Copy
    document.getElementById('heroInspectFlagshipBtn')?.addEventListener('click', () => {
      const blade = state.products.find((p) => p.id === 'prod-nx-blade16') || state.products[0];
      if (blade) openProductDetail(blade.id);
    });

    document.querySelectorAll('[data-copy-code]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.getAttribute('data-copy-code');
        navigator.clipboard?.writeText(code).catch(() => {});
        const couponInput = document.getElementById('couponInput');
        if (couponInput) couponInput.value = code;
        showToast(`Copied promo code ${code}! Apply it in your cart.`, 'success');
      });
    });

    // Search Input
    const searchInput = document.getElementById('globalSearchInput');
    searchInput?.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderCatalog();
      renderSearchDropdown(state.searchQuery);
    });

    document.getElementById('searchDropdown')?.addEventListener('click', (e) => {
      const row = e.target.closest('[data-search-pick]');
      if (row) {
        document.getElementById('searchDropdown')?.classList.remove('open');
        openProductDetail(row.getAttribute('data-search-pick'));
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.search-wrapper')) {
        document.getElementById('searchDropdown')?.classList.remove('open');
      }
    });

    // Category Strip Delegation
    document.getElementById('categoryStrip')?.addEventListener('click', (e) => {
      const pill = e.target.closest('[data-cat]');
      if (!pill) return;
      state.selectedCategory = pill.getAttribute('data-cat');
      renderCategories();
      renderCatalog();
    });

    // Footer Category Links
    document.querySelectorAll('[data-footer-cat]').forEach((link) => {
      link.addEventListener('click', () => {
        state.selectedCategory = link.getAttribute('data-footer-cat');
        renderCategories();
        renderCatalog();
      });
    });

    // Toolbar Filters
    document.getElementById('priceRangeInput')?.addEventListener('input', (e) => {
      state.maxPrice = Number(e.target.value);
      const lbl = document.getElementById('priceRangeLabel');
      if (lbl) lbl.textContent = fmtMoneyShort(state.maxPrice);
      renderCatalog();
    });

    document.getElementById('inStockOnlyCheck')?.addEventListener('change', (e) => {
      state.inStockOnly = e.target.checked;
      renderCatalog();
    });

    document.getElementById('sortSelect')?.addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      renderCatalog();
    });

    document.getElementById('gridViewBtn')?.addEventListener('click', () => {
      state.viewMode = 'grid';
      document.getElementById('gridViewBtn').style.borderColor = 'var(--accent-primary)';
      document.getElementById('listViewBtn').style.borderColor = 'var(--border-subtle)';
      renderCatalog();
    });

    document.getElementById('listViewBtn')?.addEventListener('click', () => {
      state.viewMode = 'list';
      document.getElementById('listViewBtn').style.borderColor = 'var(--accent-primary)';
      document.getElementById('gridViewBtn').style.borderColor = 'var(--border-subtle)';
      renderCatalog();
    });

    // Catalog Card Delegation
    document.getElementById('catalogGrid')?.addEventListener('click', (e) => {
      const wishBtn = e.target.closest('[data-toggle-wish]');
      if (wishBtn) {
        e.stopPropagation();
        toggleWishlist(wishBtn.getAttribute('data-toggle-wish'));
        return;
      }
      const cmpBtn = e.target.closest('[data-toggle-compare]');
      if (cmpBtn) {
        e.stopPropagation();
        toggleCompare(cmpBtn.getAttribute('data-toggle-compare'));
        return;
      }
      const addBtn = e.target.closest('[data-quick-add]');
      if (addBtn) {
        e.stopPropagation();
        const prod = state.products.find((p) => p.id === addBtn.getAttribute('data-quick-add'));
        if (prod) addToCart(prod);
        return;
      }
      const openEl = e.target.closest('[data-open-product]');
      if (openEl) {
        openProductDetail(openEl.getAttribute('data-open-product'));
      }
    });

    // Compare Modal Quick Add & Dock Buttons
    document.getElementById('openCompareModalBtn')?.addEventListener('click', openCompareModal);
    document.getElementById('clearCompareBtn')?.addEventListener('click', () => {
      state.compareIds = [];
      renderCompareDock();
      renderCatalog();
    });
    document.getElementById('compareModalBody')?.addEventListener('click', (e) => {
      const addBtn = e.target.closest('[data-quick-add]');
      if (addBtn) {
        const prod = state.products.find((p) => p.id === addBtn.getAttribute('data-quick-add'));
        if (prod) addToCart(prod);
      }
    });

    // Wishlist Drawer Delegation
    document.getElementById('wishlistItemsContainer')?.addEventListener('click', (e) => {
      const moveBtn = e.target.closest('[data-wish-move]');
      if (moveBtn) {
        const id = moveBtn.getAttribute('data-wish-move');
        const prod = state.products.find((p) => p.id === id);
        if (prod) {
          addToCart(prod);
          openDrawer('cartDrawer');
        }
        return;
      }
      const rmBtn = e.target.closest('[data-toggle-wish]');
      if (rmBtn) toggleWishlist(rmBtn.getAttribute('data-toggle-wish'));
    });

    // Cart Drawer Delegation
    document.getElementById('cartItemsContainer')?.addEventListener('click', (e) => {
      const inc = e.target.closest('[data-cart-inc]');
      if (inc) {
        const idx = Number(inc.getAttribute('data-cart-inc'));
        const item = state.cart[idx];
        const prod = state.products.find((p) => p.id === item?.productId);
        if (item && prod && item.qty + 1 > Number(prod.stock)) {
          showToast(`Only ${prod.stock} units available in stock.`, 'error');
          return;
        }
        if (item) item.qty += 1;
        saveCart();
        return;
      }
      const dec = e.target.closest('[data-cart-dec]');
      if (dec) {
        const idx = Number(dec.getAttribute('data-cart-dec'));
        if (state.cart[idx]) {
          state.cart[idx].qty -= 1;
          if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
          saveCart();
        }
        return;
      }
      const rm = e.target.closest('[data-cart-rm]');
      if (rm) {
        state.cart.splice(Number(rm.getAttribute('data-cart-rm')), 1);
        saveCart();
      }
    });

    // Apply Promo Code
    document.getElementById('applyCouponBtn')?.addEventListener('click', () => {
      const code = (document.getElementById('couponInput')?.value || '').trim().toUpperCase();
      if (!code) return;
      const found = state.coupons.find((c) => c.code.toUpperCase() === code && c.active !== false);
      if (!found) {
        showToast(`Invalid or expired promo code "${code}".`, 'error');
        return;
      }
      const { subtotal } = computeCartTotals('standard');
      if (subtotal < Number(found.minSubtotal || 0)) {
        showToast(`Code ${found.code} requires at least ${fmtMoneyShort(found.minSubtotal)} subtotal.`, 'error');
        return;
      }
      state.appliedCoupon = found;
      renderCart();
      showToast(`Applied promo code ${found.code}!`, 'success');
    });

    // Checkout Trigger
    document.getElementById('proceedCheckoutBtn')?.addEventListener('click', openCheckoutModal);

    // Order Lookup Form & Demo Order Buttons
    document.getElementById('orderLookupForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      runOrderLookup(document.getElementById('trackOrderIdInput')?.value);
    });

    document.querySelectorAll('[data-sample-order]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const oid = btn.getAttribute('data-sample-order');
        const inp = document.getElementById('trackOrderIdInput');
        if (inp) inp.value = oid;
        runOrderLookup(oid);
      });
    });

    // Newsletter
    document.getElementById('newsletterForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      e.target.reset();
      showToast('Subscribed to hardware restock dispatches!', 'success');
    });
  }

  // Bootstrap Application
  async function bootstrapApp() {
    initTheme();
    bindEvents();
    startCountdown();

    try {
      const data = await NexusAPI.bootstrap();
      state.categories = data.categories || [];
      state.products = data.products || [];
      state.coupons = data.coupons || [];

      const statusLabel = document.getElementById('engineStatusLabel');
      if (statusLabel) statusLabel.textContent = NexusAPI.getModeLabel();

      updateUserHeaderState();
      renderCategories();
      renderCatalog();
      renderCart();
      renderWishlist();
    } catch (err) {
      console.error('Bootstrap error:', err);
      showToast('Error initializing catalog: ' + err.message, 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', bootstrapApp);
})();
