/* ============================================================================
   Axis Sales Corporation — Interactive Storefront Logic (414-SKU SKF Catalog)
   Items without a listed price display "Price on Request" + Ask Price RFQ.
   ============================================================================ */

(() => {
  const OWNER_EMAIL = 'axissalescorporation.in@gmail.com';
  const OWNER_WHATSAPP = '919868303461';
  const COMPANY_GSTIN = '07ABPFA3221P1Z5';
  const COMPANY_UDYAM = 'UDYAM-DL-01-0016123';
  const FORMSUBMIT_ENDPOINT = `https://formsubmit.co/ajax/${OWNER_EMAIL}`;

  // Manual ICICI Bank Transfer + Dynamic UPI QR config (0% gateway fee)
  const PAYMENT_CONFIG = {
    showBankDetailsOnFrontend: true,
    bankName: 'ICICI Bank',
    accountName: 'AXIS SALES CORPORATION',
    accountNumber: '401905000236',
    ifscCode: 'ICIC0004019',
    branch: 'East Punjabi Bagh, New Delhi – 110026',
    // Enter a verified UPI ID (e.g. from ICICI iMobile / BHIM) to activate auto-amount QR:
    upiId: '',
    upiPayeeName: 'AXIS SALES CORPORATION'
  };

  const CATEGORIES = window.AXIS_CATEGORIES || [];
  const PRODUCTS = window.AXIS_PRODUCTS || [];
  const STORAGE_CART = 'axis_sales_skf_cart_v1';
  const STORAGE_ORDERS = 'axis_sales_skf_orders_v1';
  const STORAGE_GST = 'axis_sales_gst_v1';
  const PAGE_SIZE = 24;

  const state = {
    category: 'all',
    search: '',
    grades: new Set(),
    pricedOnly: false,
    porOnly: false,
    sort: 'featured',
    view: 'grid',
    visibleCount: PAGE_SIZE,
    includeGst: loadJson(STORAGE_GST, true),
    cart: loadJson(STORAGE_CART, {}),
    orders: loadJson(STORAGE_ORDERS, [])
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_CART, JSON.stringify(state.cart));
      localStorage.setItem(STORAGE_ORDERS, JSON.stringify(state.orders));
      localStorage.setItem(STORAGE_GST, JSON.stringify(state.includeGst));
    } catch {
      // ignore quota issues
    }
  }

  const fmt = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
  const getProduct = (sku) => PRODUCTS.find((p) => p.sku === sku);
  const getCategoryName = (id) => (CATEGORIES.find((c) => c.id === id) || {}).name || id;

  function esc(str) {
    return String(str ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }

  function normalizeCode(s) {
    return String(s || '').toLowerCase().replace(/\s+/g, '').replaceAll('-', '').replaceAll('/pc', '');
  }

  /* ---------- Toast ---------- */
  function toast(message) {
    const wrap = document.getElementById('toastWrap');
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<span style="color:#fbbf24;">●</span><span>${esc(message)}</span>`;
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'all 0.2s';
      setTimeout(() => el.remove(), 220);
    }, 2600);
  }

  /* ---------- Filtering & Sorting ---------- */
  function getFilteredProducts() {
    const q = state.search.trim().toLowerCase();
    const qNorm = normalizeCode(q);
    let list = PRODUCTS.filter((p) => {
      if (state.category !== 'all' && p.category !== state.category) return false;
      if (state.grades.size > 0 && !state.grades.has(p.grade)) return false;
      if (state.pricedOnly && p.price === null) return false;
      if (state.porOnly && p.price !== null) return false;
      if (q) {
        const hay = [
          p.sku,
          p.shortSku,
          p.name,
          getCategoryName(p.category),
          p.dims,
          p.grade,
          p.description,
          ...Object.values(p.specs || {})
        ].join(' ').toLowerCase();
        const codeMatch = normalizeCode(p.sku).includes(qNorm) || normalizeCode(p.shortSku).includes(qNorm);
        if (!hay.includes(q) && !codeMatch) return false;
      }
      return true;
    });

    if (state.sort === 'price-asc') {
      list = [...list].sort((a, b) => (a.price ?? 1e12) - (b.price ?? 1e12));
    } else if (state.sort === 'price-desc') {
      list = [...list].sort((a, b) => (b.price ?? -1) - (a.price ?? -1));
    } else if (state.sort === 'sku-asc') {
      list = [...list].sort((a, b) => a.sku.localeCompare(b.sku, undefined, { numeric: true }));
    }
    return list;
  }

  /* ---------- Categories ---------- */
  function renderCategories() {
    const grid = document.getElementById('categoriesGrid');
    const use3d = window.AXIS_3D && window.AXIS_3D.isSupported();
    grid.innerHTML = CATEGORIES.map((cat, idx) => {
      const catProds = PRODUCTS.filter((p) => p.category === cat.id);
      const priced = catProds.filter((p) => p.price !== null).length;
      const active = state.category === cat.id ? 'is-active' : '';
      const media = use3d
        ? `<canvas class="axis-3d-canvas" data-cat-3d="${cat.id}" data-cat-phase="${(idx * 0.95).toFixed(2)}" aria-label="${esc(cat.name)} 3D model"></canvas><span class="card-3d-chip">3D SOLID</span>`
        : `<img src="${cat.image}" alt="${esc(cat.name)}" loading="lazy" />`;
      return `
        <button type="button" class="cat-card ${active}" data-cat-select="${cat.id}">
          <div class="cat-card__media">
            ${media}
            <span class="cat-card__badge">${esc(cat.codeRange)}</span>
          </div>
          <div class="cat-card__body">
            <div class="cat-card__title">${esc(cat.name)}</div>
            <div class="cat-card__desc">${esc(cat.short)}</div>
            <div class="cat-card__foot">
              <span>${catProds.length} SKUs · ${priced} priced</span>
              <span>Browse →</span>
            </div>
          </div>
        </button>
      `;
    }).join('');

    if (use3d) {
      grid.querySelectorAll('canvas[data-cat-3d]').forEach((cv) => {
        window.AXIS_3D.mount(cv, cv.getAttribute('data-cat-3d'), {
          phase: Number(cv.getAttribute('data-cat-phase')) || 0,
          speed: 0.62,
          zoom: 6.35
        });
      });
    }

    const side = document.getElementById('sidebarCategories');
    const allBtn = `
      <button type="button" class="filter-option ${state.category === 'all' ? 'is-active' : ''}" data-cat-select="all">
        <span>All Categories</span>
        <span class="filter-count">${PRODUCTS.length}</span>
      </button>
    `;
    side.innerHTML = allBtn + CATEGORIES.map((cat) => {
      const count = PRODUCTS.filter((p) => p.category === cat.id).length;
      return `
        <button type="button" class="filter-option ${state.category === cat.id ? 'is-active' : ''}" data-cat-select="${cat.id}">
          <span>${esc(cat.name)}</span>
          <span class="filter-count">${count}</span>
        </button>
      `;
    }).join('');

    document.querySelectorAll('.nav-link[data-nav-cat]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.navCat === state.category);
    });
  }

  /* ---------- Active Filter Chips ---------- */
  function renderActiveChips() {
    const chips = [];
    if (state.category !== 'all') {
      chips.push(`<span class="chip">Category: ${esc(getCategoryName(state.category))} <button type="button" data-clear-chip="category" aria-label="Remove category">&times;</button></span>`);
    }
    if (state.search.trim()) {
      chips.push(`<span class="chip">Search: "${esc(state.search.trim())}" <button type="button" data-clear-chip="search" aria-label="Remove search">&times;</button></span>`);
    }
    if (state.pricedOnly) {
      chips.push(`<span class="chip">Priced Only <button type="button" data-clear-chip="priced" aria-label="Remove priced filter">&times;</button></span>`);
    }
    if (state.porOnly) {
      chips.push(`<span class="chip">Price on Request <button type="button" data-clear-chip="por" aria-label="Remove POR filter">&times;</button></span>`);
    }
    state.grades.forEach((g) => {
      chips.push(`<span class="chip">${esc(g)} <button type="button" data-clear-chip="grade" data-val="${esc(g)}" aria-label="Remove grade">&times;</button></span>`);
    });
    document.getElementById('activeChips').innerHTML = chips.join('');
  }

  /* ---------- Render Products ---------- */
  function renderProducts() {
    const fullList = getFilteredProducts();
    const list = fullList.slice(0, state.visibleCount);
    const remaining = fullList.length - list.length;

    document.getElementById('resultCount').textContent = `${list.length} of ${fullList.length}`;
    renderActiveChips();

    const container = document.getElementById('productsContainer');
    if (fullList.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="1.6" style="margin:0 auto;"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
          <h3>No matching SKF parts found</h3>
          <p>Try clearing a filter or submit a quote request for any special size.</p>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
            <button type="button" class="btn btn--outline btn--sm" id="emptyResetBtn">Reset Filters</button>
            <button type="button" class="btn btn--primary btn--sm" data-open-rfq>Request Quote</button>
          </div>
        </div>
      `;
      const btn = document.getElementById('emptyResetBtn');
      if (btn) btn.addEventListener('click', resetFilters);
      return;
    }

    const loadMoreHtml = remaining > 0 ? `
      <div class="load-more-wrap">
        <button type="button" class="btn btn--dark btn--sm" id="loadMoreBtn">
          Load ${Math.min(remaining, PAGE_SIZE)} More (${remaining} remaining)
        </button>
        <button type="button" class="btn btn--outline btn--sm" id="showAllBtn">
          Show All ${fullList.length} SKUs
        </button>
      </div>
    ` : '';

    if (state.view === 'table') {
      container.innerHTML = `
        <div class="table-wrap">
          <table class="sku-table">
            <thead>
              <tr>
                <th>Product &amp; SKF Designation</th>
                <th>Dimensions / Spec</th>
                <th>Status</th>
                <th>Unit Price</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${list.map((p) => `
                <tr>
                  <td>
                    <div class="table-prod" data-open-pdp="${esc(p.sku)}">
                      <img src="${p.image}" alt="${esc(p.name)}" loading="lazy" />
                      <div>
                        <div style="font-weight:700;">${esc(p.name)}</div>
                        <div class="mono" style="font-size:11.5px;color:var(--ink-muted);">${esc(p.grade)}${p.specs && p.specs['Net Weight'] ? ' · ' + esc(p.specs['Net Weight']) : ''}</div>
                      </div>
                    </div>
                  </td>
                  <td class="mono" style="font-size:12px;">${esc(p.dims)}</td>
                  <td>
                    <span class="stock-pill ${p.price !== null ? 'stock-pill--in' : 'stock-pill--por'}">
                      ${p.price !== null ? 'Available' : 'Quote Only'}
                    </span>
                  </td>
                  <td class="mono" style="font-weight:700;white-space:nowrap;">
                    ${p.price !== null
                      ? `${fmt(p.price)}<span class="price-unit">/${esc(p.unit)}</span>`
                      : '<span class="price-por">Price on Request</span>'}
                  </td>
                  <td>
                    ${p.price !== null ? `
                      <div style="display:flex;gap:6px;align-items:center;">
                        <input type="number" min="1" value="1" class="table-qty" data-qty-input="${esc(p.sku)}" aria-label="Quantity for ${esc(p.sku)}" style="width:54px;height:34px;border:1px solid var(--border-strong);border-radius:7px;text-align:center;font-family:var(--font-mono);font-size:13px;" />
                        <button type="button" class="btn btn--dark btn--sm" data-add-sku="${esc(p.sku)}">Add</button>
                      </div>
                    ` : `
                      <button type="button" class="btn btn--outline btn--sm" data-ask-price="${esc(p.sku)}">Ask Price</button>
                    `}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        ${loadMoreHtml}
      `;

      if (use3d) {
        container.querySelectorAll('canvas[data-prod-3d]').forEach((cv) => {
          window.AXIS_3D.mount(cv, cv.getAttribute('data-prod-3d'), {
            phase: Number(cv.getAttribute('data-prod-phase')) || 0,
            speed: 0.6,
            zoom: 6.45
          });
        });
      }
    } else {
      const use3d = window.AXIS_3D && window.AXIS_3D.isSupported();
      container.innerHTML = `
        <div class="products-grid">
          ${list.map((p, idx) => `
            <article class="product-card">
              <div class="product-card__media" data-open-pdp="${esc(p.sku)}">
                ${use3d
                  ? `<canvas class="axis-3d-canvas" data-prod-3d="${p.category}" data-prod-phase="${((idx * 0.72) % 6.28).toFixed(2)}" aria-label="${esc(p.name)} 3D model"></canvas>`
                  : `<img src="${p.image}" alt="${esc(p.name)}" loading="lazy" />`}
                <div class="product-card__topbadges">
                  <span class="sku-pill">${esc(p.shortSku)}</span>
                  <span class="stock-pill ${p.price !== null ? 'stock-pill--in' : 'stock-pill--por'}">
                    ${p.price !== null ? 'In Stock' : 'On Request'}
                  </span>
                </div>
                <span class="card-3d-chip">${use3d ? '3D SOLID' : 'VIEW 3D'}</span>
              </div>
              <div class="product-card__body">
                <span class="product-card__cat">${esc(getCategoryName(p.category))} · SKF</span>
                <h3 class="product-card__title" data-open-pdp="${esc(p.sku)}">${esc(p.name)}</h3>
                <span class="product-card__dims">${esc(p.dims)}</span>
                <div class="product-card__pricing">
                  ${p.price !== null ? `
                    <div>
                      <span class="price-main">${fmt(p.price)}</span>
                      <span class="price-unit">/ ${esc(p.unit)}</span>
                    </div>
                    <span class="rsp-tag">excl. GST</span>
                  ` : `
                    <span class="price-por">Price on Request</span>
                    <span class="rsp-tag">Check Stock</span>
                  `}
                </div>
                ${p.price !== null ? `
                  <div class="product-card__actions">
                    <div class="qty-stepper">
                      <button type="button" data-step-target="${esc(p.sku)}" data-step="-1" aria-label="Decrease quantity">−</button>
                      <input type="number" min="1" value="1" data-qty-input="${esc(p.sku)}" aria-label="Quantity for ${esc(p.sku)}" />
                      <button type="button" data-step-target="${esc(p.sku)}" data-step="1" aria-label="Increase quantity">+</button>
                    </div>
                    <button type="button" class="btn btn--dark btn--sm" data-add-sku="${esc(p.sku)}">Add to Cart</button>
                  </div>
                ` : `
                  <div style="margin-top:12px;">
                    <button type="button" class="btn btn--outline btn--sm btn--full" data-ask-price="${esc(p.sku)}">Ask Price / Request Quote</button>
                  </div>
                `}
              </div>
            </article>
          `).join('')}
        </div>
        ${loadMoreHtml}
      `;

      if (use3d) {
        container.querySelectorAll('canvas[data-prod-3d]').forEach((cv) => {
          window.AXIS_3D.mount(cv, cv.getAttribute('data-prod-3d'), {
            phase: Number(cv.getAttribute('data-prod-phase')) || 0,
            speed: 0.6,
            zoom: 6.45
          });
        });
      }
    }

    const loadMoreBtn = document.getElementById('loadMoreBtn');
    if (loadMoreBtn) loadMoreBtn.addEventListener('click', () => {
      state.visibleCount += PAGE_SIZE;
      renderProducts();
    });
    const showAllBtn = document.getElementById('showAllBtn');
    if (showAllBtn) showAllBtn.addEventListener('click', () => {
      state.visibleCount = fullList.length;
      renderProducts();
    });
  }

  /* ---------- Cart ---------- */
  function getCartMetrics() {
    let itemsCount = 0;
    let subtotal = 0;
    const rows = [];

    Object.entries(state.cart).forEach(([sku, qty]) => {
      const product = getProduct(sku);
      if (!product || product.price === null || qty <= 0) return;
      const unitPrice = product.price;
      const lineTotal = unitPrice * qty;
      itemsCount += qty;
      subtotal += lineTotal;
      rows.push({ product, qty, unitPrice, lineTotal });
    });

    const gst = state.includeGst ? subtotal * 0.18 : 0;
    const total = subtotal + gst;
    return { itemsCount, subtotal, gst, total, rows };
  }

  function renderCart() {
    const m = getCartMetrics();
    document.getElementById('cartBadge').textContent = String(m.itemsCount);
    document.getElementById('cartDrawerCount').textContent = String(m.itemsCount);

    const body = document.getElementById('cartItems');
    const foot = document.getElementById('cartFooter');

    if (m.rows.length === 0) {
      body.innerHTML = `
        <div class="cart-empty">
          <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="1.5" style="margin:0 auto;">
            <circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>
            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
          </svg>
          <h3>Your order cart is empty</h3>
          <p style="font-size:13.5px;margin:0 0 18px;">Add SKF sleeves, lock nuts, washers, locating rings, or oil seals from the catalog.</p>
          <button type="button" class="btn btn--primary btn--sm" data-close-all>Browse SKF Catalog</button>
        </div>
      `;
      foot.style.display = 'none';
      return;
    }

    foot.style.display = 'block';
    document.getElementById('gstToggle').checked = state.includeGst;
    document.getElementById('cartGstRow').style.display = state.includeGst ? 'flex' : 'none';
    document.getElementById('cartSubtotal').textContent = fmt(m.subtotal);
    document.getElementById('cartGst').textContent = fmt(m.gst);
    document.getElementById('cartTotal').textContent = fmt(m.total);

    body.innerHTML = m.rows.map(({ product, qty, unitPrice, lineTotal }) => `
      <div class="cart-item">
        <img src="${product.image}" alt="${esc(product.name)}" />
        <div>
          <div class="cart-item__title">${esc(product.name)}</div>
          <div class="cart-item__sku">${esc(product.shortSku)} · ${fmt(unitPrice)}/${esc(product.unit)}</div>
          <div class="cart-item__row">
            <div class="qty-stepper" style="height:32px;">
              <button type="button" data-cart-step="${esc(product.sku)}" data-step="-1" aria-label="Decrease">−</button>
              <input type="number" min="1" value="${qty}" data-cart-qty="${esc(product.sku)}" aria-label="Cart qty" />
              <button type="button" data-cart-step="${esc(product.sku)}" data-step="1" aria-label="Increase">+</button>
            </div>
            <div style="text-align:right;">
              <div class="cart-item__total">${fmt(lineTotal)}</div>
              <button type="button" class="cart-remove" data-cart-remove="${esc(product.sku)}">Remove</button>
            </div>
          </div>
        </div>
      </div>
    `).join('');
  }

  function addToCart(sku, qty = 1, openDrawer = false) {
    const product = getProduct(sku);
    if (!product) return;
    if (product.price === null) {
      openRfqForSku(product.sku);
      return;
    }
    const n = Math.max(1, parseInt(qty, 10) || 1);
    state.cart[sku] = (state.cart[sku] || 0) + n;
    saveState();
    renderCart();
    const badge = document.getElementById('cartBadge');
    if (badge) {
      badge.classList.remove('is-bump');
      void badge.offsetWidth;
      badge.classList.add('is-bump');
    }
    toast(`Added ${n} × ${product.shortSku} to cart`);
    if (openDrawer) openPanel('cartDrawer');
  }

  /* ---------- Modals & Drawers (with Distinct Close Animation) ---------- */
  const backdrop = document.getElementById('backdrop');

  function closeAll(immediate = false) {
    backdrop.classList.remove('is-open');
    document.querySelectorAll('.drawer.is-open, .modal.is-open').forEach((el) => {
      if (immediate) {
        el.classList.remove('is-open', 'is-closing');
        if (el.classList.contains('drawer')) el.setAttribute('aria-hidden', 'true');
        return;
      }
      el.classList.add('is-closing');
      el.classList.remove('is-open');
      setTimeout(() => {
        el.classList.remove('is-closing');
        if (el.classList.contains('drawer')) el.setAttribute('aria-hidden', 'true');
      }, 220);
    });
    document.body.style.overflow = '';
  }

  function openPanel(id) {
    closeAll(true);
    const el = document.getElementById(id);
    if (!el) return;
    backdrop.classList.add('is-open');
    el.classList.remove('is-closing');
    el.classList.add('is-open');
    if (el.classList.contains('drawer')) el.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function openRfqForSku(sku) {
    const p = getProduct(sku);
    const ta = document.getElementById('rfqParts');
    const line = p ? `${p.sku} (${p.dims}) - Qty: ` : `${sku} - Qty: `;
    ta.value = line;
    openPanel('rfqModal');
    setTimeout(() => ta.focus(), 100);
  }

  /* ---------- Product Detail Modal ---------- */
  function openProductDetail(sku) {
    const p = getProduct(sku);
    if (!p) return;
    document.getElementById('pdpModalTitle').textContent = p.name;
    const specRows = Object.entries(p.specs || {})
      .map(([k, v]) => `<tr><th>${esc(k)}</th><td class="mono">${esc(v)}</td></tr>`)
      .join('');

    const actionBlock = p.price !== null ? `
      <div style="display:flex;align-items:baseline;gap:10px;margin-bottom:14px;flex-wrap:wrap;">
        <span class="price-main" style="font-size:26px;">${fmt(p.price)}</span>
        <span class="price-unit">per ${esc(p.unit)} (excl. GST)</span>
        <span class="stock-pill stock-pill--in" style="margin-left:auto;">Available</span>
      </div>
      <div style="display:grid;grid-template-columns:110px 1fr;gap:10px;">
        <div class="qty-stepper" style="height:44px;">
          <button type="button" id="pdpDec">−</button>
          <input type="number" min="1" value="1" id="pdpQty" />
          <button type="button" id="pdpInc">+</button>
        </div>
        <button type="button" class="btn btn--primary" id="pdpAddBtn">Add to Order Cart</button>
      </div>
    ` : `
      <div class="proto-note" style="margin:0 0 14px;background:#f1f5f9;border-color:#cbd5e1;color:#1e293b;">
        <strong>Price on Request:</strong> Contact Axis Sales Corporation for current pricing and availability on this SKF designation.
      </div>
      <button type="button" class="btn btn--primary btn--full" id="pdpQuoteBtn">Ask Price / Request Quote</button>
    `;

    const use3d = window.AXIS_3D && window.AXIS_3D.isSupported();
    document.getElementById('pdpModalBody').innerHTML = `
      <div class="pdp-grid">
        <div class="pdp-img" id="pdp3dStage">
          ${use3d
            ? `<canvas class="axis-3d-canvas" id="pdp3dCanvas" aria-label="${esc(p.name)} interactive 3D model"></canvas>
               <img src="${p.image}" alt="${esc(p.name)}" id="pdpPhotoImg" style="display:none;" />
               <div class="pdp-3d-controls">
                 <div style="display:flex;gap:5px;">
                   <button type="button" class="pdp-3d-btn is-active" id="pdpShow3d">3D Model</button>
                   <button type="button" class="pdp-3d-btn" id="pdpShowPhoto">Photo</button>
                 </div>
                 <div style="display:flex;gap:5px;" id="pdp3dActions">
                   <button type="button" class="pdp-3d-btn" id="pdpToggleSpin">Pause</button>
                   <button type="button" class="pdp-3d-btn" id="pdpReset3d">Reset</button>
                 </div>
               </div>`
            : `<img src="${p.image}" alt="${esc(p.name)}" id="pdpPhotoImg" />`}
        </div>
        <div>
          <span class="product-card__cat">${esc(getCategoryName(p.category))} · ${esc(p.grade)}</span>
          <h3 class="pdp-title">${esc(p.name)}</h3>
          <p class="pdp-desc">${esc(p.description)}</p>
          ${actionBlock}
          <table class="spec-table">${specRows}</table>
        </div>
      </div>
    `;

    if (p.price !== null) {
      const qtyEl = document.getElementById('pdpQty');
      document.getElementById('pdpDec').onclick = () => { qtyEl.value = Math.max(1, (parseInt(qtyEl.value, 10) || 1) - 1); };
      document.getElementById('pdpInc').onclick = () => { qtyEl.value = (parseInt(qtyEl.value, 10) || 1) + 1; };
      document.getElementById('pdpAddBtn').onclick = () => addToCart(p.sku, parseInt(qtyEl.value, 10) || 1, true);
    } else {
      document.getElementById('pdpQuoteBtn').onclick = () => openRfqForSku(p.sku);
    }

    openPanel('productModal');

    // Mount real interactive Three.js solid 3D model inside modal
    const pdpCanvas = document.getElementById('pdp3dCanvas');
    const pdpPhoto = document.getElementById('pdpPhotoImg');
    if (use3d && pdpCanvas) {
      window.AXIS_3D.mount(pdpCanvas, p.category, {
        interactive: true,
        allowZoom: true,
        zoom: 5.95,
        speed: 0.68
      });

      const show3dBtn = document.getElementById('pdpShow3d');
      const showPhotoBtn = document.getElementById('pdpShowPhoto');
      const actionsWrap = document.getElementById('pdp3dActions');
      const spinBtn = document.getElementById('pdpToggleSpin');
      const resetBtn = document.getElementById('pdpReset3d');

      show3dBtn?.addEventListener('click', () => {
        pdpCanvas.style.display = 'block';
        pdpPhoto.style.display = 'none';
        actionsWrap.style.display = 'flex';
        show3dBtn.classList.add('is-active');
        showPhotoBtn.classList.remove('is-active');
      });
      showPhotoBtn?.addEventListener('click', () => {
        pdpCanvas.style.display = 'none';
        pdpPhoto.style.display = 'block';
        actionsWrap.style.display = 'none';
        showPhotoBtn.classList.add('is-active');
        show3dBtn.classList.remove('is-active');
      });
      spinBtn?.addEventListener('click', () => {
        const running = window.AXIS_3D.toggleSpin(pdpCanvas);
        spinBtn.textContent = running ? 'Pause' : 'Spin';
      });
      resetBtn?.addEventListener('click', () => {
        window.AXIS_3D.resetView(pdpCanvas);
        if (spinBtn) spinBtn.textContent = 'Pause';
      });
    }
  }

  /* ---------- Checkout Modal ---------- */
  function openCheckout() {
    const m = getCartMetrics();
    if (m.rows.length === 0) {
      toast('Add at least one item before checking out.');
      return;
    }

    document.getElementById('checkoutTitle').textContent = 'Complete Your Order';
    document.getElementById('checkoutModalBody').innerHTML = `
      <form id="checkoutForm" class="checkout-layout">
        <div>
          <h3 style="margin:0 0 12px;font-size:15px;">1. Buyer &amp; GST Billing Details</h3>
          <div class="form-grid" style="margin-bottom:20px;">
            <div class="field">
              <label for="coName">Contact Person *</label>
              <input id="coName" required placeholder="Full Name" />
            </div>
            <div class="field">
              <label for="coPhone">Phone / WhatsApp *</label>
              <input id="coPhone" type="tel" required placeholder="+91 98XXX XXXXX" />
            </div>
            <div class="field">
              <label for="coCompany">Company / Shop Name</label>
              <input id="coCompany" placeholder="Optional for B2C" />
            </div>
            <div class="field">
              <label for="coGstin">GSTIN (for Tax Invoice)</label>
              <input id="coGstin" placeholder="e.g. 27ABCDE1234F1Z5" style="text-transform:uppercase;" />
            </div>
            <div class="field field--full">
              <label for="coAddress">Delivery / Dispatch Address *</label>
              <textarea id="coAddress" rows="2" required placeholder="Street, industrial area, city, state & PIN code"></textarea>
            </div>
            <div class="field">
              <label for="coPo">PO Number (Optional)</label>
              <input id="coPo" placeholder="e.g. PO-0142" />
            </div>
            <div class="field">
              <label for="coDispatch">Preferred Dispatch</label>
              <select id="coDispatch">
                <option>Transport / Cargo</option>
                <option>Express Courier</option>
                <option>Self Pickup at Counter</option>
              </select>
            </div>
          </div>

          <h3 style="margin:0 0 8px;font-size:15px;">2. Payment Mode</h3>
          <div class="pay-options">
            <label class="pay-option">
              <input type="radio" name="payMode" value="Bank Transfer (NEFT / RTGS / IMPS)" checked />
              <div>
                <div class="pay-option__title">Bank Transfer — ICICI Bank (NEFT / RTGS / IMPS)</div>
                <div class="pay-option__desc">Transfer the exact locked amount below, then enter your Transaction ID / UTR (required).</div>
              </div>
            </label>
            <label class="pay-option">
              <input type="radio" name="payMode" value="Dynamic UPI QR (Scan & Pay)" />
              <div>
                <div class="pay-option__title">UPI QR — Scan &amp; Pay (Exact Bill Amount)</div>
                <div class="pay-option__desc">${PAYMENT_CONFIG.upiId ? 'Auto-fills exact order total in GPay, PhonePe, Paytm or BHIM.' : 'Ready to enable — add your ICICI UPI ID (from iMobile/BHIM) to go live.'}</div>
              </div>
            </label>
            <label class="pay-option">
              <input type="radio" name="payMode" value="Approved Credit Account / Pay on Dispatch" />
              <div>
                <div class="pay-option__title">Dealer Credit / Pay on Dispatch</div>
                <div class="pay-option__desc">For registered regular buyers &amp; local workshops.</div>
              </div>
            </label>
          </div>

          <div id="payDetailsPanel" class="pay-details-card"></div>

          <div class="field" id="utrFieldWrap" style="margin-top:12px;">
            <label for="coUtr">Transaction ID / UTR Reference No. <span style="color:#dc2626;">*</span></label>
            <input id="coUtr" required minlength="6" placeholder="Enter your 12-digit UTR / Bank Transaction ID" class="mono" />
            <span style="font-size:11.5px;color:var(--ink-muted);">Mandatory for Bank Transfer orders so Axis Sales Corporation can verify your payment against the bank statement before dispatch.</span>
          </div>

          <div class="proto-note">
            <strong>Manual Verification:</strong> Payment is confirmed once our team matches your exact amount and Transaction ID / UTR in our ICICI Bank statement.
          </div>
        </div>

        <aside class="checkout-summary">
          <h3 style="margin:0 0 12px;font-size:15px;">Order Summary (${m.itemsCount} item${m.itemsCount === 1 ? '' : 's'})</h3>
          <div style="max-height:240px;overflow-y:auto;margin-bottom:14px;padding-right:4px;">
            ${m.rows.map(({ product, qty, lineTotal }) => `
              <div style="display:flex;justify-content:space-between;gap:10px;font-size:12.5px;padding:7px 0;border-bottom:1px solid var(--border);">
                <div>
                  <div style="font-weight:700;">${esc(product.shortSku)}</div>
                  <div style="color:var(--ink-muted);">${qty} × ${fmt(product.price)}/${esc(product.unit)}</div>
                </div>
                <div class="mono" style="font-weight:600;">${fmt(lineTotal)}</div>
              </div>
            `).join('')}
          </div>
          <div class="summary-row"><span>Subtotal (excl. GST)</span><span class="mono">${fmt(m.subtotal)}</span></div>
          ${state.includeGst ? `<div class="summary-row"><span>Est. GST (18%)</span><span class="mono">${fmt(m.gst)}</span></div>` : ''}
          <div class="summary-row summary-row--total"><span>Grand Total</span><span class="mono">${fmt(m.total)}</span></div>
          <button type="submit" class="btn btn--primary btn--full" style="margin-top:14px;">Submit Order &amp; Verify Payment</button>
        </aside>
      </form>
    `;

    const payPanel = document.getElementById('payDetailsPanel');
    const utrWrap = document.getElementById('utrFieldWrap');
    const utrInput = document.getElementById('coUtr');
    const exactTotal = Math.round(m.total);

    function renderPayDetails() {
      const selected = (document.querySelector('input[name="payMode"]:checked') || {}).value || '';
      if (selected.includes('UPI QR')) {
        payPanel.style.display = 'block';
        if (PAYMENT_CONFIG.upiId) {
          utrWrap.style.display = 'flex';
          if (utrInput) utrInput.required = true;
          const upiLink = `upi://pay?pa=${encodeURIComponent(PAYMENT_CONFIG.upiId)}&pn=${encodeURIComponent(PAYMENT_CONFIG.upiPayeeName)}&am=${exactTotal}&cu=INR&tn=${encodeURIComponent('Axis Sales Order')}`;
          const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(upiLink)}`;
          payPanel.innerHTML = `
            <div class="pay-qr-wrap">
              <div class="pay-qr-box"><img src="${qrUrl}" alt="Dynamic UPI QR for ${fmt(exactTotal)}" /></div>
              <div>
                <div style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.08em;color:var(--accent);font-weight:700;">Amount Locked in QR</div>
                <div class="mono" style="font-size:21px;font-weight:800;margin-bottom:6px;">${fmt(exactTotal)}</div>
                <div class="pay-kv"><span class="pay-kv__lbl">UPI ID</span><span style="display:flex;align-items:center;"><span class="pay-kv__val">${esc(PAYMENT_CONFIG.upiId)}</span><button type="button" class="copy-mini" data-copy-val="${esc(PAYMENT_CONFIG.upiId)}">Copy</button></span></div>
                <div style="font-size:11.5px;color:var(--ink-muted);margin-top:6px;">Scan with GPay, PhonePe, Paytm or BHIM — the exact bill amount auto-fills. Enter your 12-digit UTR below.</div>
              </div>
            </div>
          `;
        } else {
          utrWrap.style.display = 'none';
          if (utrInput) utrInput.required = false;
          payPanel.innerHTML = `
            <div style="display:flex;gap:12px;align-items:flex-start;">
              <div style="width:42px;height:42px;border-radius:9px;background:var(--accent-soft);color:var(--accent);border:1px solid var(--accent-border);display:grid;place-items:center;flex-shrink:0;">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="3" height="3"/><line x1="21" y1="14" x2="21" y2="21"/><line x1="14" y1="21" x2="18" y2="21"/></svg>
              </div>
              <div style="font-size:12.5px;line-height:1.5;color:var(--ink-secondary);">
                <strong style="color:var(--ink);">Dynamic UPI QR needs 1 active UPI ID</strong><br/>
                Generate a free UPI ID on <strong>ICICI iMobile</strong> or <strong>BHIM</strong> linked to account <span class="mono">401905000236</span>, then paste it into <span class="mono">PAYMENT_CONFIG.upiId</span>. The QR will automatically lock <strong>${fmt(exactTotal)}</strong>.<br/>
                <span style="color:var(--accent-hover);font-weight:700;">For now, please select Bank Transfer (NEFT / RTGS / IMPS) above.</span>
              </div>
            </div>
          `;
        }
      } else if (selected.includes('Bank Transfer') && PAYMENT_CONFIG.showBankDetailsOnFrontend) {
        payPanel.style.display = 'block';
        utrWrap.style.display = 'flex';
        if (utrInput) utrInput.required = true;
        payPanel.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;margin-bottom:10px;border-radius:8px;background:var(--accent);color:#fff;">
            <div>
              <div style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.08em;opacity:0.9;font-weight:700;">Exact Amount to Transfer (Locked)</div>
              <div class="mono" style="font-size:20px;font-weight:800;line-height:1.15;">${fmt(exactTotal)}</div>
            </div>
            <button type="button" class="copy-mini" style="margin:0;border-color:#fff;color:var(--accent);" data-copy-val="${exactTotal}">Copy Amount</button>
          </div>
          <div style="font-weight:800;font-size:13px;margin-bottom:6px;color:var(--ink);">Transfer via NEFT / RTGS / IMPS to:</div>
          <div class="pay-kv">
            <span class="pay-kv__lbl">Account Name</span>
            <span style="display:flex;align-items:center;">
              <span class="pay-kv__val">${esc(PAYMENT_CONFIG.accountName)}</span>
              <button type="button" class="copy-mini" data-copy-val="${esc(PAYMENT_CONFIG.accountName)}">Copy</button>
            </span>
          </div>
          <div class="pay-kv"><span class="pay-kv__lbl">Bank</span><span class="pay-kv__val">${esc(PAYMENT_CONFIG.bankName)}</span></div>
          <div class="pay-kv">
            <span class="pay-kv__lbl">Account No.</span>
            <span style="display:flex;align-items:center;">
              <span class="pay-kv__val">${esc(PAYMENT_CONFIG.accountNumber)}</span>
              <button type="button" class="copy-mini" data-copy-val="${esc(PAYMENT_CONFIG.accountNumber)}">Copy</button>
            </span>
          </div>
          <div class="pay-kv">
            <span class="pay-kv__lbl">IFSC Code</span>
            <span style="display:flex;align-items:center;">
              <span class="pay-kv__val">${esc(PAYMENT_CONFIG.ifscCode)}</span>
              <button type="button" class="copy-mini" data-copy-val="${esc(PAYMENT_CONFIG.ifscCode)}">Copy</button>
            </span>
          </div>
          <div class="pay-kv"><span class="pay-kv__lbl">Branch</span><span class="pay-kv__val">${esc(PAYMENT_CONFIG.branch)}</span></div>
        `;
      } else {
        payPanel.style.display = 'none';
        utrWrap.style.display = 'none';
        if (utrInput) utrInput.required = false;
      }
    }

    document.querySelectorAll('input[name="payMode"]').forEach((r) => r.addEventListener('change', renderPayDetails));
    renderPayDetails();

    document.getElementById('checkoutForm').onsubmit = (e) => {
      e.preventDefault();
      const payMode = document.querySelector('input[name="payMode"]:checked').value;
      if (payMode.includes('UPI QR') && !PAYMENT_CONFIG.upiId) {
        toast('UPI QR awaits your ICICI UPI ID — please select Bank Transfer.');
        return;
      }
      const utr = (document.getElementById('coUtr') ? document.getElementById('coUtr').value.trim() : '');
      if (payMode.includes('Bank Transfer') && utr.length < 6) {
        toast('Please enter a valid Transaction ID / UTR number.');
        document.getElementById('coUtr')?.focus();
        return;
      }
      const orderId = `ASC-${String(Math.floor(100000 + Math.random() * 900000))}`;
      const order = {
        id: orderId,
        date: new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
        customer: document.getElementById('coName').value.trim(),
        company: document.getElementById('coCompany').value.trim(),
        phone: document.getElementById('coPhone').value.trim(),
        gstin: document.getElementById('coGstin').value.trim().toUpperCase(),
        address: document.getElementById('coAddress').value.trim(),
        po: document.getElementById('coPo').value.trim(),
        dispatch: document.getElementById('coDispatch').value,
        payMode,
        utr,
        includeGst: state.includeGst,
        subtotal: m.subtotal,
        gst: m.gst,
        total: m.total,
        items: m.rows.map(({ product, qty, unitPrice, lineTotal }) => ({
          sku: product.sku,
          shortSku: product.shortSku,
          name: product.name,
          unit: product.unit,
          qty,
          unitPrice,
          lineTotal
        }))
      };

      state.orders.unshift(order);
      state.cart = {};
      saveState();
      renderCart();
      showOrderConfirmation(order);
      sendOrderEmail(order);
    };

    openPanel('checkoutModal');
  }

  function buildOrderPlainText(order) {
    const itemLines = order.items
      .map((it, idx) => `${idx + 1}. ${it.shortSku || it.sku} (${it.name}) | Qty: ${it.qty} ${it.unit} | Rate: ${fmt(it.unitPrice)} | Total: ${fmt(it.lineTotal)}`)
      .join('\n');
    return [
      `NEW ORDER — AXIS SALES CORPORATION`,
      `Order ID: ${order.id}`,
      `Date: ${order.date}`,
      ``,
      `BUYER DETAILS`,
      `Name: ${order.customer}`,
      `Company: ${order.company || '-'}`,
      `Phone / WhatsApp: ${order.phone}`,
      `GSTIN: ${order.gstin || '-'}`,
      `PO Number: ${order.po || '-'}`,
      `Dispatch: ${order.dispatch}`,
      `Payment Mode: ${order.payMode}`,
      `UTR / Ref No.: ${order.utr || 'Pending'}`,
      `Delivery Address: ${order.address}`,
      ``,
      `ORDERED ITEMS`,
      itemLines,
      ``,
      `Subtotal (excl. GST): ${fmt(order.subtotal)}`,
      order.includeGst ? `Estimated GST (18%): ${fmt(order.gst)}` : `GST: Excluded`,
      `Grand Total: ${fmt(order.total)}`
    ].join('\n');
  }

  async function sendOrderEmail(order) {
    const statusEl = document.getElementById('emailStatusBox');
    if (!statusEl) return;

    const itemSummary = order.items
      .map((it) => `${it.shortSku || it.sku} × ${it.qty} ${it.unit} (${fmt(it.lineTotal)})`)
      .join(' | ');

    const payload = {
      _subject: `New Order ${order.id} — Axis Sales Corporation (${fmt(order.total)})`,
      _template: 'table',
      _captcha: 'false',
      'Order ID': order.id,
      'Order Date': order.date,
      'Customer Name': order.customer,
      'Phone / WhatsApp': order.phone,
      'Company / Shop': order.company || 'N/A',
      'GSTIN': order.gstin || 'N/A',
      'PO Number': order.po || 'N/A',
      'Delivery Address': order.address,
      'Preferred Dispatch': order.dispatch,
      'Payment Mode': order.payMode,
      'UTR / Reference No.': order.utr || 'Pending',
      'Ordered SKF Items': itemSummary,
      'Subtotal (excl. GST)': fmt(order.subtotal),
      'Estimated GST (18%)': order.includeGst ? fmt(order.gst) : 'Excluded',
      'Grand Total': fmt(order.total)
    };

    try {
      const res = await fetch(FORMSUBMIT_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      const msg = String(data.message || '');
      const needsActivation = /confirm|activat/i.test(msg);

      if (res.ok && (data.success === 'true' || data.success === true)) {
        statusEl.style.background = 'var(--success-soft)';
        statusEl.style.borderColor = '#a7f3d0';
        statusEl.style.color = '#065f46';
        statusEl.innerHTML = `<strong>✓ Order email sent to ${esc(OWNER_EMAIL)}</strong><br/><span style="font-size:12px;">Check Inbox (and Spam/Promotions for the first test).</span>`;
        toast('Order email sent to owner inbox!');
      } else if (needsActivation) {
        statusEl.style.background = 'var(--accent-soft)';
        statusEl.style.borderColor = 'var(--accent-border)';
        statusEl.style.color = '#78350f';
        statusEl.innerHTML = `<strong>Action needed (one-time setup):</strong> Check <strong>${esc(OWNER_EMAIL)}</strong> (including Spam) for the <em>FormSubmit Activate Form</em> email, click <strong>Activate Form</strong>, then place another test order to receive formatted order emails automatically.`;
      } else {
        throw new Error(msg || `HTTP ${res.status}`);
      }
    } catch (err) {
      const mailtoUrl = `mailto:${OWNER_EMAIL}?subject=${encodeURIComponent(`New Order ${order.id} — Axis Sales Corporation`)}&body=${encodeURIComponent(buildOrderPlainText(order))}`;
      statusEl.style.background = '#fef2f2';
      statusEl.style.borderColor = '#fecaca';
      statusEl.style.color = '#991b1b';
      statusEl.innerHTML = `<strong>Could not auto-send email:</strong> ${esc(err.message || 'Network error')}. <br/><a href="${mailtoUrl}" style="text-decoration:underline;font-weight:700;">Click here to send this order via your Email app</a>.`;
    }
  }

  function showOrderConfirmation(order) {
    const plainOrder = buildOrderPlainText(order);
    const mailtoUrl = `mailto:${OWNER_EMAIL}?subject=${encodeURIComponent(`New Order ${order.id} — Axis Sales Corporation`)}&body=${encodeURIComponent(plainOrder)}`;
    const waUrl = `https://wa.me/${OWNER_WHATSAPP}?text=${encodeURIComponent(plainOrder)}`;
    document.getElementById('checkoutTitle').textContent = 'Order Received';
    document.getElementById('checkoutModalBody').innerHTML = `
      <div class="order-confirm">
        <div class="order-confirm__badge">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><polyline points="20 6 9 17 4 12"/></svg>
        </div>
        <h3 style="margin:0;font-size:21px;">Thank you, ${esc(order.customer)}!</h3>
        <div class="order-confirm__id">${esc(order.id)}</div>
        <div style="display:flex;justify-content:center;gap:8px;align-items:center;margin-bottom:14px;">
          <span class="stock-pill stock-pill--por">${order.payMode.includes('Bank Transfer') ? 'Payment Pending Manual Verification' : 'Order Pending Dispatch'}</span>
        </div>
        <div id="emailStatusBox" class="proto-note" style="text-align:left;max-width:520px;margin:0 auto 16px;">
          <strong>Sending order email to ${esc(OWNER_EMAIL)}…</strong>
        </div>
        <p style="color:var(--ink-muted);font-size:13.5px;max-width:460px;margin:0 auto 18px;">
          Your order for <strong>Axis Sales Corporation</strong> (GSTIN: <span class="mono">${esc(COMPANY_GSTIN)}</span>) is saved in <strong>Orders</strong>. Send it on WhatsApp below for fastest confirmation.
        </p>

        <div style="text-align:left;border:1px solid var(--border);border-radius:var(--radius);padding:16px;background:var(--bg-subtle);margin-bottom:18px;">
          <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:12px;margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid var(--border);color:var(--ink-muted);">
            <div>
              <strong style="color:var(--ink);">M/S Axis Sales Corporation</strong><br/>
              <span>CN-588, Badli Road, Delhi – 110042 · G.B. Road Branch – 110006</span>
            </div>
            <span class="mono" style="text-align:right;">GSTIN: ${esc(COMPANY_GSTIN)}<br/>MSME: ${esc(COMPANY_UDYAM)} · +91 98683 03461</span>
          </div>
          <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:12.5px;margin-bottom:10px;padding-bottom:10px;border-bottom:1px solid var(--border);">
            <span><strong>Date:</strong> ${esc(order.date)}</span>
            <span><strong>Payment:</strong> ${esc(order.payMode)}</span>
            ${order.utr ? `<span><strong>UTR:</strong> <span class="mono">${esc(order.utr)}</span></span>` : ''}
            <span><strong>Dispatch:</strong> ${esc(order.dispatch)}</span>
          </div>
          ${order.items.map((it) => `
            <div style="display:flex;justify-content:space-between;font-size:13px;padding:4px 0;">
              <span><strong class="mono">${esc(it.shortSku || it.sku)}</strong> — ${it.qty} ${esc(it.unit)}</span>
              <span class="mono">${fmt(it.lineTotal)}</span>
            </div>
          `).join('')}
          <div class="summary-row summary-row--total" style="margin-top:10px;">
            <span>Total ${order.includeGst ? '(incl. est. GST)' : '(excl. GST)'}</span>
            <span class="mono">${fmt(order.total)}</span>
          </div>
        </div>

        <div class="no-print" style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
          <a href="${waUrl}" target="_blank" rel="noopener" class="btn btn--whatsapp btn--sm">Send Order on WhatsApp</a>
          <a href="${mailtoUrl}" class="btn btn--outline btn--sm">Open in Mail App</a>
          <button type="button" class="btn btn--outline btn--sm" onclick="window.print()">Print Order Slip</button>
          <button type="button" class="btn btn--primary btn--sm" data-close-all>Continue Browsing</button>
        </div>
      </div>
    `;
  }

  /* ---------- Orders History ---------- */
  function openOrdersModal() {
    const body = document.getElementById('ordersModalBody');
    if (state.orders.length === 0) {
      body.innerHTML = `
        <div class="cart-empty" style="padding:32px 12px;">
          <h3>No prototype orders placed yet</h3>
          <p style="font-size:13.5px;margin:0 0 14px;">Place a test order through checkout to see saved order history and one-click reordering here.</p>
          <button type="button" class="btn btn--primary btn--sm" data-close-all>Start Test Order</button>
        </div>
      `;
    } else {
      body.innerHTML = `
        <div class="proto-note" style="margin:0 0 16px;">
          Stored locally in this browser for prototype testing. Live customer login &amp; GST invoice downloads will connect to your account backend later.
        </div>
        ${state.orders.map((o) => `
          <div class="order-history-card">
            <div class="order-history-card__top">
              <strong class="mono">${esc(o.id)}</strong>
              <span class="stock-pill stock-pill--in">Order Placed</span>
            </div>
            <div style="font-size:12.5px;color:var(--ink-muted);margin-bottom:8px;">
              ${esc(o.date)} · ${o.items.length} line item${o.items.length === 1 ? '' : 's'} · ${esc(o.dispatch)}
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong class="mono" style="font-size:15px;">${fmt(o.total)}</strong>
              <button type="button" class="btn btn--outline btn--sm" data-reorder="${esc(o.id)}">Reorder Items</button>
            </div>
          </div>
        `).join('')}
      `;
    }
    openPanel('ordersModal');
  }

  /* ---------- Search Popover ---------- */
  const searchInput = document.getElementById('globalSearch');
  const searchClear = document.getElementById('searchClear');
  const searchPop = document.getElementById('searchPop');

  function updateSearchPopover(query) {
    const q = query.trim().toLowerCase();
    const qNorm = normalizeCode(q);
    searchClear.classList.toggle('is-visible', q.length > 0);
    if (!q) {
      searchPop.classList.remove('is-open');
      return;
    }
    const matches = PRODUCTS.filter((p) => {
      const hay = `${p.sku} ${p.shortSku} ${p.name} ${getCategoryName(p.category)} ${p.dims}`.toLowerCase();
      return hay.includes(q) || normalizeCode(p.shortSku).includes(qNorm);
    }).slice(0, 8);

    if (matches.length === 0) {
      searchPop.innerHTML = `<div style="padding:14px;font-size:13px;color:var(--ink-muted);">No exact match for "${esc(query)}". Press Enter to search all specs or request a quote.</div>`;
    } else {
      searchPop.innerHTML = matches.map((p) => `
        <button type="button" class="search-pop-item" data-open-pdp="${esc(p.sku)}">
          <img src="${p.image}" alt="${esc(p.name)}" />
          <div>
            <div class="search-pop-item__title">${esc(p.name)}</div>
            <div class="search-pop-item__meta mono">${esc(p.dims)}</div>
          </div>
          <div class="search-pop-item__price mono">${p.price !== null ? fmt(p.price) : 'Quote'}</div>
        </button>
      `).join('');
    }
    searchPop.classList.add('is-open');
  }

  /* ---------- Actions ---------- */
  function selectCategory(catId, scrollToCatalog = false) {
    state.category = catId;
    state.visibleCount = PAGE_SIZE;
    renderCategories();
    renderProducts();
    if (scrollToCatalog) {
      document.getElementById('catalog').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function resetFilters() {
    state.category = 'all';
    state.search = '';
    state.grades.clear();
    state.pricedOnly = false;
    state.porOnly = false;
    state.sort = 'featured';
    state.visibleCount = PAGE_SIZE;
    searchInput.value = '';
    searchClear.classList.remove('is-visible');
    searchPop.classList.remove('is-open');
    document.querySelectorAll('.grade-check').forEach((c) => { c.checked = false; });
    document.getElementById('pricedOnly').checked = false;
    document.getElementById('porOnly').checked = false;
    document.getElementById('sortSelect').value = 'featured';
    renderCategories();
    renderProducts();
  }

  /* ---------- Event Wiring ---------- */
  document.getElementById('protoClose').addEventListener('click', () => {
    document.getElementById('protoBar').style.display = 'none';
  });

  window.addEventListener('scroll', () => {
    document.getElementById('siteHeader').classList.toggle('is-scrolled', window.scrollY > 12);
  }, { passive: true });

  document.getElementById('openCartBtn').addEventListener('click', () => openPanel('cartDrawer'));
  document.getElementById('proceedCheckoutBtn').addEventListener('click', openCheckout);
  document.getElementById('resetFiltersBtn').addEventListener('click', resetFilters);
  document.getElementById('showAllCatsBtn').addEventListener('click', () => selectCategory('all', true));

  document.getElementById('gstToggle').addEventListener('change', (e) => {
    state.includeGst = e.target.checked;
    saveState();
    renderCart();
  });

  document.getElementById('sortSelect').addEventListener('change', (e) => {
    state.sort = e.target.value;
    renderProducts();
  });

  document.getElementById('pricedOnly').addEventListener('change', (e) => {
    state.pricedOnly = e.target.checked;
    if (state.pricedOnly) { state.porOnly = false; document.getElementById('porOnly').checked = false; }
    state.visibleCount = PAGE_SIZE;
    renderProducts();
  });

  document.getElementById('porOnly').addEventListener('change', (e) => {
    state.porOnly = e.target.checked;
    if (state.porOnly) { state.pricedOnly = false; document.getElementById('pricedOnly').checked = false; }
    state.visibleCount = PAGE_SIZE;
    renderProducts();
  });

  document.querySelectorAll('.grade-check').forEach((chk) => {
    chk.addEventListener('change', () => {
      if (chk.checked) state.grades.add(chk.value);
      else state.grades.delete(chk.value);
      state.visibleCount = PAGE_SIZE;
      renderProducts();
    });
  });

  document.getElementById('viewGridBtn').addEventListener('click', () => {
    state.view = 'grid';
    document.getElementById('viewGridBtn').classList.add('is-active');
    document.getElementById('viewTableBtn').classList.remove('is-active');
    renderProducts();
  });

  document.getElementById('viewTableBtn').addEventListener('click', () => {
    state.view = 'table';
    document.getElementById('viewTableBtn').classList.add('is-active');
    document.getElementById('viewGridBtn').classList.remove('is-active');
    renderProducts();
  });

  searchInput.addEventListener('input', (e) => {
    state.search = e.target.value;
    state.visibleCount = PAGE_SIZE;
    updateSearchPopover(e.target.value);
    renderProducts();
  });

  searchClear.addEventListener('click', () => {
    state.search = '';
    state.visibleCount = PAGE_SIZE;
    searchInput.value = '';
    updateSearchPopover('');
    renderProducts();
  });

  document.getElementById('headerSearchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    searchPop.classList.remove('is-open');
    state.search = searchInput.value;
    state.visibleCount = PAGE_SIZE;
    renderProducts();
    document.getElementById('catalog').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-box')) searchPop.classList.remove('is-open');

    if (e.target.closest('[data-close-all]') || e.target === backdrop) { closeAll(); return; }
    if (e.target.closest('[data-open-rfq]')) { openPanel('rfqModal'); return; }
    if (e.target.closest('[data-open-orders]')) { openOrdersModal(); return; }

    const askBtn = e.target.closest('[data-ask-price]');
    if (askBtn) { openRfqForSku(askBtn.dataset.askPrice); return; }

    const copyBtn = e.target.closest('[data-copy-val]');
    if (copyBtn) {
      const val = copyBtn.dataset.copyVal;
      navigator.clipboard?.writeText(val).then(() => toast(`Copied: ${val}`)).catch(() => toast(val));
      return;
    }

    const navCat = e.target.closest('[data-nav-cat]');
    if (navCat) { selectCategory(navCat.dataset.navCat, true); return; }

    const catSel = e.target.closest('[data-cat-select]');
    if (catSel) {
      selectCategory(catSel.dataset.catSelect, Boolean(catSel.closest('#categoriesGrid')));
      return;
    }

    const chipClear = e.target.closest('[data-clear-chip]');
    if (chipClear) {
      const kind = chipClear.dataset.clearChip;
      if (kind === 'category') state.category = 'all';
      if (kind === 'search') { state.search = ''; searchInput.value = ''; searchClear.classList.remove('is-visible'); }
      if (kind === 'priced') { state.pricedOnly = false; document.getElementById('pricedOnly').checked = false; }
      if (kind === 'por') { state.porOnly = false; document.getElementById('porOnly').checked = false; }
      if (kind === 'grade') {
        state.grades.delete(chipClear.dataset.val);
        document.querySelectorAll('.grade-check').forEach((c) => { c.checked = state.grades.has(c.value); });
      }
      state.visibleCount = PAGE_SIZE;
      renderCategories();
      renderProducts();
      return;
    }

    const stepBtn = e.target.closest('[data-step-target]');
    if (stepBtn) {
      const sku = stepBtn.dataset.stepTarget;
      const input = document.querySelector(`[data-qty-input="${CSS.escape(sku)}"]`);
      if (input) input.value = Math.max(1, (parseInt(input.value, 10) || 1) + Number(stepBtn.dataset.step));
      return;
    }

    const addBtn = e.target.closest('[data-add-sku]');
    if (addBtn) {
      const sku = addBtn.dataset.addSku;
      const input = document.querySelector(`[data-qty-input="${CSS.escape(sku)}"]`);
      addToCart(sku, input ? parseInt(input.value, 10) || 1 : 1, false);
      return;
    }

    const pdpBtn = e.target.closest('[data-open-pdp]');
    if (pdpBtn) {
      searchPop.classList.remove('is-open');
      openProductDetail(pdpBtn.dataset.openPdp);
      return;
    }

    const cartStep = e.target.closest('[data-cart-step]');
    if (cartStep) {
      const sku = cartStep.dataset.cartStep;
      const next = (state.cart[sku] || 1) + Number(cartStep.dataset.step);
      if (next <= 0) delete state.cart[sku];
      else state.cart[sku] = next;
      saveState();
      renderCart();
      return;
    }

    const cartRemove = e.target.closest('[data-cart-remove]');
    if (cartRemove) {
      delete state.cart[cartRemove.dataset.cartRemove];
      saveState();
      renderCart();
      toast('Item removed from cart');
      return;
    }

    const sample = e.target.closest('[data-quick-sample]');
    if (sample) {
      const ta = document.getElementById('quickOrderInput');
      ta.value = (ta.value.trim() ? ta.value.trim() + '\n' : '') + sample.dataset.quickSample;
      ta.focus();
      return;
    }

    const reorder = e.target.closest('[data-reorder]');
    if (reorder) {
      const order = state.orders.find((o) => o.id === reorder.dataset.reorder);
      if (order) {
        order.items.forEach((it) => {
          const p = getProduct(it.sku);
          if (p && p.price !== null) state.cart[it.sku] = (state.cart[it.sku] || 0) + it.qty;
        });
        saveState();
        renderCart();
        openPanel('cartDrawer');
        toast(`Loaded items from ${order.id}`);
      }
    }
  });

  document.addEventListener('change', (e) => {
    const cartQty = e.target.closest('[data-cart-qty]');
    if (cartQty) {
      const sku = cartQty.dataset.cartQty;
      state.cart[sku] = Math.max(1, parseInt(cartQty.value, 10) || 1);
      saveState();
      renderCart();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAll();
  });

  /* ---------- Quick Order ---------- */
  document.getElementById('quickOrderForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = document.getElementById('quickOrderInput').value.trim();
    const feedback = document.getElementById('quickFeedback');
    if (!raw) {
      feedback.textContent = 'Paste at least one SKF designation and quantity first.';
      return;
    }

    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let addedLines = 0;
    const missing = [];
    const porItems = [];

    lines.forEach((line) => {
      const parts = line.split(/[,:\t;]+/);
      const code = (parts[0] || '').trim();
      const qty = Math.max(1, parseInt((parts[1] || '1').trim(), 10) || 1);
      const norm = normalizeCode(code);
      const match = PRODUCTS.find((p) => normalizeCode(p.shortSku) === norm || normalizeCode(p.sku) === norm);
      if (match) {
        if (match.price === null) {
          porItems.push(match.shortSku);
        } else {
          state.cart[match.sku] = (state.cart[match.sku] || 0) + qty;
          addedLines += 1;
        }
      } else if (code) {
        missing.push(code);
      }
    });

    saveState();
    renderCart();

    const notes = [];
    if (addedLines > 0) notes.push(`Added ${addedLines} SKU line(s)`);
    if (porItems.length) notes.push(`Quote-only: ${porItems.join(', ')}`);
    if (missing.length) notes.push(`Not found: ${missing.join(', ')}`);
    feedback.textContent = notes.join(' · ') || 'No matching SKUs found.';
    if (addedLines > 0) openPanel('cartDrawer');
  });

  /* ---------- RFQ Form ---------- */
  document.getElementById('rfqForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const btn = form.querySelector('button[type="submit"]');
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Sending quote request…';

    const payload = {
      _subject: `New Bulk Quote / Price Request — Axis Sales Corporation`,
      _template: 'table',
      _captcha: 'false',
      'Customer Name': document.getElementById('rfqName').value.trim(),
      'Company / Workshop': document.getElementById('rfqCompany').value.trim() || 'N/A',
      'Phone / WhatsApp': document.getElementById('rfqPhone').value.trim(),
      'Customer Email': document.getElementById('rfqEmail').value.trim() || 'N/A',
      'Requested SKF Parts': document.getElementById('rfqParts').value.trim()
    };

    try {
      const res = await fetch(FORMSUBMIT_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      const msg = String(data.message || '');
      if (res.ok && (data.success === 'true' || data.success === true)) {
        toast(`Quote request emailed to ${OWNER_EMAIL}!`);
      } else if (/confirm|activat/i.test(msg)) {
        toast('Check Gmail for one-time FormSubmit activation link!');
      } else {
        throw new Error(msg || `HTTP ${res.status}`);
      }
      form.reset();
      closeAll();
    } catch (err) {
      toast(`Email failed: ${err.message || 'Check connection'}`);
    } finally {
      btn.disabled = false;
      btn.textContent = origText;
    }
  });

  /* ---------- Hero Solid 3D Carousel ---------- */
  function initHeroSlider() {
    const track = document.getElementById('heroSliderTrack');
    const dotsWrap = document.getElementById('heroSliderDots');
    const prevBtn = document.getElementById('heroPrev');
    const nextBtn = document.getElementById('heroNext');
    if (!track || !dotsWrap || CATEGORIES.length === 0) return;

    const use3d = window.AXIS_3D && window.AXIS_3D.isSupported();
    let idx = 0;
    let timer = null;

    if (use3d) {
      track.innerHTML = `
        <div class="hero-slide is-active">
          <div class="hero-slide__stage">
            <span class="hero-slide__tag" id="heroSlideTag">${esc(CATEGORIES[0].codeRange)}</span>
            <canvas class="axis-3d-canvas" id="hero3dCanvas" aria-label="Interactive 3D SKF component viewer"></canvas>
            <span class="axis-3d-hint">SOLID 3D · DRAG TO ROTATE</span>
          </div>
          <div class="hero-slide__meta">
            <div>
              <h3 class="hero-slide__title" id="heroSlideTitle">${esc(CATEGORIES[0].name)}</h3>
              <p class="hero-slide__desc" id="heroSlideDesc">${esc(CATEGORIES[0].short)}</p>
            </div>
            <button type="button" class="btn btn--dark btn--sm" id="heroSlideBtn" data-cat-select="${CATEGORIES[0].id}">View →</button>
          </div>
        </div>
      `;
      const heroCanvas = document.getElementById('hero3dCanvas');
      window.AXIS_3D.mount(heroCanvas, CATEGORIES[0].id, {
        interactive: true,
        zoom: 6.25,
        speed: 0.7
      });
    } else {
      track.innerHTML = CATEGORIES.map((cat, i) => `
        <div class="hero-slide ${i === 0 ? 'is-active' : ''}" data-slide="${i}">
          <div class="hero-slide__stage">
            <span class="hero-slide__tag">${esc(cat.codeRange)}</span>
            <img src="${cat.image}" alt="${esc(cat.name)}" />
          </div>
          <div class="hero-slide__meta">
            <div>
              <h3 class="hero-slide__title">${esc(cat.name)}</h3>
              <p class="hero-slide__desc">${esc(cat.short)}</p>
            </div>
            <button type="button" class="btn btn--dark btn--sm" data-cat-select="${cat.id}">View →</button>
          </div>
        </div>
      `).join('');
    }

    dotsWrap.innerHTML = CATEGORIES.map((_, i) => `
      <button type="button" class="hero-dot ${i === 0 ? 'is-active' : ''}" data-dot="${i}" aria-label="Slide ${i + 1}"></button>
    `).join('');

    function go(next) {
      idx = (next + CATEGORIES.length) % CATEGORIES.length;
      const cat = CATEGORIES[idx];
      if (use3d) {
        const heroCanvas = document.getElementById('hero3dCanvas');
        window.AXIS_3D.setCategory(heroCanvas, cat.id);
        document.getElementById('heroSlideTag').textContent = cat.codeRange;
        document.getElementById('heroSlideTitle').textContent = cat.name;
        document.getElementById('heroSlideDesc').textContent = cat.short;
        document.getElementById('heroSlideBtn').dataset.catSelect = cat.id;
      } else {
        track.querySelectorAll('.hero-slide').forEach((s, i) => s.classList.toggle('is-active', i === idx));
      }
      dotsWrap.querySelectorAll('.hero-dot').forEach((d, i) => d.classList.toggle('is-active', i === idx));
    }

    function restart() {
      if (timer) clearInterval(timer);
      timer = setInterval(() => go(idx + 1), 4600);
    }

    prevBtn?.addEventListener('click', () => { go(idx - 1); restart(); });
    nextBtn?.addEventListener('click', () => { go(idx + 1); restart(); });
    dotsWrap.addEventListener('click', (e) => {
      const dot = e.target.closest('[data-dot]');
      if (dot) { go(Number(dot.dataset.dot)); restart(); }
    });
    track.addEventListener('mouseenter', () => { if (timer) clearInterval(timer); });
    track.addEventListener('mouseleave', restart);
    track.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cat-select]');
      if (btn) selectCategory(btn.dataset.catSelect, true);
    });

    restart();
  }

  /* ---------- Init ---------- */
  initHeroSlider();
  renderCategories();
  renderProducts();
  renderCart();
})();
