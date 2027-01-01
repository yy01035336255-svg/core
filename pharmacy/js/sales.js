(function (global) {
  'use strict';

  const PH = global.PH || (global.PH = {});
  const mounted = new WeakMap();
  const moneyFormatter = new Intl.NumberFormat('ar-EG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  const quantityFormatter = new Intl.NumberFormat('ar-EG', {
    maximumFractionDigits: 3
  });

  function number(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function money(value) {
    return moneyFormatter.format(number(value));
  }

  function quantity(value) {
    return quantityFormatter.format(number(value));
  }

  function arabicError(error, fallback) {
    const message = error && typeof error.message === 'string' ? error.message : '';
    return /[\u0600-\u06FF]/.test(message) ? message : fallback;
  }

  function makeId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return 'sale-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function icon(name) {
    const paths = {
      plus: '<path d="M12 5v14M5 12h14"/>',
      minus: '<path d="M5 12h14"/>',
      remove: '<path d="M3 6h18M8 6V4h8v2m3 0-.8 14H5.8L5 6m4 4v6m6-6v6"/>',
      print: '<path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6z"/><path d="M18 12h.01"/>'
    };
    return '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + paths[name] + '</svg>';
  }

  function create(tag, className, text) {
    const node = global.document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function itemIdEquals(a, b) {
    return String(a) === String(b);
  }

  function shortageText(item, requested) {
    const available = Math.max(0, number(item && item.qty));
    const missing = Math.max(1, number(requested) - available);
    const unit = item && item.unit ? ' ' + item.unit : '';
    return 'المخزون مش كفاية — متبقي ' + quantity(missing) + unit;
  }

  function mount(el) {
    if (!el || typeof el.querySelector !== 'function') {
      throw new TypeError('محتاجة عنصر صحيح من الصفحة عشان تعرض شاشة الكاشير.');
    }

    const previous = mounted.get(el);
    if (previous) {
      previous.active = false;
      if (typeof previous.unsubscribe === 'function') previous.unsubscribe();
    }

    const state = {
      active: true,
      items: [],
      cart: new Map(),
      paidEdited: false,
      saving: false,
      cancelling: false,
      invoice: null,
      unsubscribe: null
    };
    mounted.set(el, state);

    el.innerHTML = `
      <style>
        .ph-sales{--ph-ink:#171717;--ph-muted:#66645f;--ph-paper:#fffdf6;--ph-card:#fff;--ph-line:#e8e4d8;--ph-yellow:#f2c52b;--ph-yellow-soft:#fff4c1;color:var(--ph-ink);direction:rtl;font-family:system-ui,-apple-system,"Segoe UI",Tahoma,Arial,sans-serif;max-width:1080px;margin:0 auto;padding:18px;background:var(--ph-paper);box-sizing:border-box}
        .ph-sales *{box-sizing:border-box}.ph-sales__header{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:18px}.ph-sales__title{margin:0;font-size:clamp(1.35rem,3vw,1.9rem);font-weight:800}.ph-sales__subtitle{margin:5px 0 0;color:var(--ph-muted);font-size:.92rem}
        .ph-sales__layout{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(300px,.9fr);gap:16px;align-items:start}.ph-sales__card{background:var(--ph-card);border:1px solid var(--ph-line);border-radius:16px;padding:16px;box-shadow:0 5px 18px rgba(30,25,10,.045)}.ph-sales__card h2{font-size:1.08rem;margin:0 0 12px}.ph-sales__search{display:flex;gap:8px}.ph-sales__search input,.ph-sales__paid{width:100%;min-width:0;border:1px solid #cbc7bb;border-radius:10px;padding:12px 13px;background:#fff;color:var(--ph-ink);font:inherit;outline:none}.ph-sales__search input:focus,.ph-sales__paid:focus{border-color:#b68b00;box-shadow:0 0 0 3px rgba(242,197,43,.22)}
        .ph-sales__hint{color:var(--ph-muted);font-size:.86rem;margin:10px 2px 0}.ph-sales__results{display:grid;gap:8px;margin-top:12px}.ph-sales__product{width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:right;border:1px solid var(--ph-line);border-radius:11px;padding:11px 12px;background:#fff;cursor:pointer;color:inherit;font:inherit}.ph-sales__product:hover{border-color:#d7ae20;background:#fffdf2}.ph-sales__product-name{font-weight:700}.ph-sales__product-meta{display:block;margin-top:3px;color:var(--ph-muted);font-size:.82rem}.ph-sales__product-price{white-space:nowrap;font-weight:750}
        .ph-sales__cart{display:grid;gap:10px}.ph-sales__empty{border:1px dashed #d7d1c2;background:#fffef9;border-radius:11px;padding:18px;text-align:center;color:var(--ph-muted)}.ph-sales__line{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;padding:11px 0;border-bottom:1px solid var(--ph-line)}.ph-sales__line:last-child{border-bottom:0}.ph-sales__line-title{font-weight:700;overflow-wrap:anywhere}.ph-sales__line-meta{margin-top:4px;font-size:.83rem;color:var(--ph-muted)}.ph-sales__line-total{font-weight:750;white-space:nowrap}.ph-sales__line-actions{grid-column:1/-1;display:flex;align-items:center;gap:7px}.ph-sales__qty{min-width:38px;text-align:center;font-weight:700}.ph-sales__icon-btn{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border:1px solid var(--ph-line);border-radius:9px;background:#fff;color:var(--ph-ink);cursor:pointer}.ph-sales__icon-btn:hover{background:var(--ph-yellow-soft);border-color:#d7ae20}.ph-sales__remove{margin-right:auto;color:#7b2525}.ph-sales__remove:hover{background:#fff0ed;border-color:#d9a49a}
        .ph-sales__totals{display:grid;gap:10px;margin-top:14px;padding-top:14px;border-top:1px solid var(--ph-line)}.ph-sales__total-row{display:flex;align-items:center;justify-content:space-between;gap:12px}.ph-sales__total-row--grand{font-size:1.15rem;font-weight:850}.ph-sales__paid-row{display:grid;grid-template-columns:1fr minmax(120px,45%);align-items:center;gap:12px}.ph-sales__change{padding:10px 12px;border-radius:10px;background:var(--ph-yellow-soft);font-weight:750}.ph-sales__checkout{width:100%;margin-top:13px;border:0;border-radius:11px;padding:13px 16px;background:var(--ph-yellow);color:var(--ink, #1c1c1c);font:inherit;font-weight:800;cursor:pointer}.ph-sales__checkout:hover:not(:disabled){background:#e7b91d}.ph-sales__checkout:disabled{opacity:.55;cursor:not-allowed}.ph-sales__message{min-height:1.5em;margin:10px 2px 0;color:#783b19;font-size:.91rem}.ph-sales__message[data-kind="error"]{color:#9c2929}.ph-sales__message[data-kind="success"]{color:#216b3a}
        .ph-sales__invoice{display:none;margin-top:16px;border:1px solid var(--ph-line);border-top:5px solid var(--ph-yellow);border-radius:14px;padding:18px;background:#fff}.ph-sales__invoice.is-visible{display:block}.ph-sales__invoice-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}.ph-sales__invoice-name{font-size:1.25rem;font-weight:850}.ph-sales__invoice-date{color:var(--ph-muted);font-size:.85rem;margin-top:5px}.ph-sales__invoice table{width:100%;border-collapse:collapse;margin-top:14px}.ph-sales__invoice th,.ph-sales__invoice td{padding:9px 6px;text-align:right;border-bottom:1px solid var(--ph-line);vertical-align:top}.ph-sales__invoice th{font-size:.86rem;color:var(--ph-muted)}.ph-sales__invoice-foot{display:grid;gap:7px;margin-top:13px;max-width:320px;margin-right:auto}.ph-sales__invoice-actions{display:flex;gap:8px;margin-top:14px}.ph-sales__print{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--ph-ink);border-radius:9px;background:var(--ph-ink);color:white;padding:9px 13px;font:inherit;cursor:pointer}.ph-sales__close-invoice{border:1px solid var(--ph-line);border-radius:9px;background:white;color:var(--ph-ink);padding:9px 13px;font:inherit;cursor:pointer}.ph-sales__void{border:1px solid #b43b32;border-radius:9px;background:#fff7f5;color:#8b2e27;padding:9px 13px;font:inherit;cursor:pointer}.ph-sales__void:hover:not(:disabled){background:#fde9e5}.ph-sales__void:disabled{opacity:.6;cursor:wait}.ph-sales__voided{margin:12px 0 0;padding:10px 12px;border-radius:9px;background:#fff0ed;color:#8b2e27;font-weight:750}
        @media(max-width:760px){.ph-sales{padding:12px}.ph-sales__layout{grid-template-columns:1fr}.ph-sales__header{align-items:flex-start}.ph-sales__card{padding:13px}.ph-sales__paid-row{grid-template-columns:1fr minmax(110px,42%)}}
        @media print{body *{visibility:hidden!important}.ph-sales__invoice.is-visible,.ph-sales__invoice.is-visible *{visibility:visible!important}.ph-sales__invoice:not(.is-visible){display:none!important}.ph-sales__invoice.is-visible{display:block!important;position:fixed!important;inset:0!important;width:100%!important;margin:0!important;padding:24px!important;border:0!important;border-radius:0!important;background:#fff!important;color:var(--ink, #1c1c1c)!important;box-shadow:none!important}.ph-sales__invoice[hidden]{display:none!important}.ph-sales__invoice-actions{display:none!important}}
      </style>
      <section class="ph-sales" dir="rtl" aria-label="شاشة الكاشير">
        <header class="ph-sales__header"><div><h1 class="ph-sales__title">الكاشير</h1><p class="ph-sales__subtitle">ابحث عن الصنف بالاسم أو الباركود، ثم أضفه للسلة.</p></div></header>
        <div class="ph-sales__layout">
          <section class="ph-sales__card" aria-labelledby="ph-sales-search-title">
            <h2 id="ph-sales-search-title">بحث عن صنف</h2>
            <form class="ph-sales__search" data-role="search-form">
              <input data-role="search" type="search" autocomplete="off" placeholder="اسم الصنف أو الباركود" aria-label="اسم الصنف أو الباركود">
            </form>
            <p class="ph-sales__hint">اضغط على الصنف لإضافته للسلة.</p>
            <div class="ph-sales__results" data-role="results" aria-live="polite"></div>
          </section>
          <section class="ph-sales__card" aria-labelledby="ph-sales-cart-title">
            <h2 id="ph-sales-cart-title">السلة</h2>
            <div class="ph-sales__cart" data-role="cart"></div>
            <div class="ph-sales__totals">
              <div class="ph-sales__total-row ph-sales__total-row--grand"><span>الإجمالي</span><span data-role="total">٠٫٠٠</span></div>
              <label class="ph-sales__paid-row"><span>المدفوع</span><input class="ph-sales__paid" data-role="paid" type="number" inputmode="decimal" min="0" step="0.01" value="0" aria-label="المبلغ المدفوع"></label>
              <div class="ph-sales__total-row ph-sales__change"><span>الباقي</span><span data-role="change">٠٫٠٠</span></div>
            </div>
            <button class="ph-sales__checkout" data-action="checkout" type="button" disabled>تم البيع</button>
            <p class="ph-sales__message" data-role="message" role="status" aria-live="polite"></p>
          </section>
        </div>
        <section class="ph-sales__invoice" data-role="invoice" aria-label="الفاتورة" aria-live="polite"></section>
      </section>`;

    const searchInput = el.querySelector('[data-role="search"]');
    const resultsEl = el.querySelector('[data-role="results"]');
    const cartEl = el.querySelector('[data-role="cart"]');
    const totalEl = el.querySelector('[data-role="total"]');
    const paidInput = el.querySelector('[data-role="paid"]');
    const changeEl = el.querySelector('[data-role="change"]');
    const checkoutButton = el.querySelector('[data-action="checkout"]');
    const messageEl = el.querySelector('[data-role="message"]');
    const invoiceEl = el.querySelector('[data-role="invoice"]');

    function showMessage(text, kind) {
      messageEl.textContent = text || '';
      if (kind) messageEl.dataset.kind = kind;
      else delete messageEl.dataset.kind;
    }

    function getCartLines() {
      return Array.from(state.cart.values());
    }

    function cartTotal() {
      return Math.round(getCartLines().reduce((sum, line) => {
        const current = state.items.find((item) => itemIdEquals(item.id, line.itemId));
        const price = current ? number(current.sellPrice) : number(line.item.sellPrice);
        return sum + number(line.qty) * price;
      }, 0) * 100) / 100;
    }

    function renderResults() {
      const query = String(searchInput.value || '').trim().toLocaleLowerCase('ar-EG');
      resultsEl.replaceChildren();
      if (!query) return;

      const matches = state.items.filter((item) => {
        const name = String(item.name || '').toLocaleLowerCase('ar-EG');
        const barcode = String(item.barcode || '').toLocaleLowerCase('ar-EG');
        return name.includes(query) || barcode.includes(query);
      }).slice(0, 30);

      if (!matches.length) {
        resultsEl.appendChild(create('p', 'ph-sales__empty', 'مفيش صنف مطابق للبحث.'));
        return;
      }

      matches.forEach((item) => {
        const button = create('button', 'ph-sales__product');
        button.type = 'button';
        button.dataset.action = 'add';
        button.dataset.itemId = String(item.id);
        const label = create('span');
        const name = create('span', 'ph-sales__product-name', item.name || 'صنف بدون اسم');
        const metaText = [item.barcode ? 'باركود: ' + item.barcode : '', 'المتاح: ' + quantity(item.qty) + (item.unit ? ' ' + item.unit : '')].filter(Boolean).join(' · ');
        const meta = create('span', 'ph-sales__product-meta', metaText);
        label.append(name, meta);
        const price = create('span', 'ph-sales__product-price', money(item.sellPrice));
        button.append(label, price);
        resultsEl.appendChild(button);
      });
    }

    function renderCart() {
      cartEl.replaceChildren();
      const lines = getCartLines();
      if (!lines.length) {
        cartEl.appendChild(create('div', 'ph-sales__empty', 'السلة فاضية. ابحث عن صنف لإضافته.'));
      }

      lines.forEach((line) => {
        const item = state.items.find((candidate) => itemIdEquals(candidate.id, line.itemId)) || line.item;
        const price = number(item.sellPrice);
        const row = create('article', 'ph-sales__line');
        const details = create('div');
        const name = create('div', 'ph-sales__line-title', item.name || 'صنف غير متاح');
        const meta = create('div', 'ph-sales__line-meta', quantity(line.qty) + ' × ' + money(price));
        details.append(name, meta);
        const lineTotal = create('div', 'ph-sales__line-total', money(line.qty * price));
        const actions = create('div', 'ph-sales__line-actions');

        const less = create('button', 'ph-sales__icon-btn');
        less.type = 'button';
        less.dataset.action = 'decrease';
        less.dataset.itemId = String(line.itemId);
        less.setAttribute('aria-label', 'تقليل الكمية');
        less.innerHTML = icon('minus');

        const qtyLabel = create('span', 'ph-sales__qty', quantity(line.qty));
        const more = create('button', 'ph-sales__icon-btn');
        more.type = 'button';
        more.dataset.action = 'increase';
        more.dataset.itemId = String(line.itemId);
        more.setAttribute('aria-label', 'زيادة الكمية');
        more.innerHTML = icon('plus');

        const remove = create('button', 'ph-sales__icon-btn ph-sales__remove');
        remove.type = 'button';
        remove.dataset.action = 'remove';
        remove.dataset.itemId = String(line.itemId);
        remove.setAttribute('aria-label', 'امسح الصنف');
        remove.innerHTML = icon('remove');
        actions.append(less, qtyLabel, more, remove);
        row.append(details, lineTotal, actions);
        cartEl.appendChild(row);
      });

      const total = cartTotal();
      totalEl.textContent = money(total);
      if (!state.paidEdited) paidInput.value = total.toFixed(2);
      const paid = Math.max(0, number(paidInput.value));
      changeEl.textContent = money(Math.max(0, paid - total));
      checkoutButton.disabled = !lines.length || state.saving;
    }

    function refreshItems() {
      return Promise.resolve(PH.store.listItems()).then((items) => {
        if (state.active && Array.isArray(items)) {
          state.items = items;
          renderResults();
          renderCart();
        }
        return state.items;
      });
    }

    function addToCart(item) {
      if (!item || item.id === undefined || item.id === null) return;
      const existing = state.cart.get(String(item.id));
      const nextQty = (existing ? number(existing.qty) : 0) + 1;
      if (nextQty > Math.max(0, number(item.qty))) {
        showMessage(shortageText(item, nextQty), 'error');
        return;
      }
      state.cart.set(String(item.id), {
        itemId: item.id,
        qty: nextQty,
        item: item
      });
      showMessage('', '');
      renderCart();
    }

    function addFromSearch() {
      const query = String(searchInput.value || '').trim().toLocaleLowerCase('ar-EG');
      if (!query) return;
      const matches = state.items.filter((item) => String(item.name || '').toLocaleLowerCase('ar-EG').includes(query) || String(item.barcode || '').toLocaleLowerCase('ar-EG').includes(query));
      if (matches.length === 1) {
        addToCart(matches[0]);
        searchInput.value = '';
        renderResults();
        searchInput.focus();
      }
    }

    function displayInvoice(sale) {
      state.invoice = sale;
      invoiceEl.replaceChildren();
      const head = create('div', 'ph-sales__invoice-head');
      const titleBlock = create('div');
      const pharmacyName = el.dataset && el.dataset.pharmacyName ? el.dataset.pharmacyName : 'الصيدلية';
      titleBlock.appendChild(create('div', 'ph-sales__invoice-name', pharmacyName));
      let formattedAt = sale.at;
      try {
        formattedAt = new Intl.DateTimeFormat('ar-EG', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: 'Africa/Cairo'
        }).format(new Date(sale.at));
      } catch (_) {
        formattedAt = String(sale.at || '');
      }
      titleBlock.appendChild(create('div', 'ph-sales__invoice-date', formattedAt));
      head.appendChild(titleBlock);
      invoiceEl.appendChild(head);
      if (sale.voided === true) {
        invoiceEl.appendChild(create('p', 'ph-sales__voided', 'الفاتورة ملغاة، وتم إرجاع الكميات للمخزون.'));
      }

      const table = create('table');
      const thead = create('thead');
      const headerRow = create('tr');
      ['الصنف', 'الكمية', 'السعر', 'الإجمالي'].forEach((label) => headerRow.appendChild(create('th', '', label)));
      thead.appendChild(headerRow);
      const tbody = create('tbody');
      sale.lines.forEach((line) => {
        const row = create('tr');
        [line.name, quantity(line.qty), money(line.price), money(number(line.qty) * number(line.price))].forEach((text) => row.appendChild(create('td', '', text)));
        tbody.appendChild(row);
      });
      table.append(thead, tbody);
      invoiceEl.appendChild(table);

      const foot = create('div', 'ph-sales__invoice-foot');
      [['الإجمالي', money(sale.total)], ['المدفوع', money(sale.paid)], ['الباقي', money(sale.change)]].forEach(([label, value]) => {
        const row = create('div', 'ph-sales__total-row');
        row.append(create('span', '', label), create('strong', '', value));
        foot.appendChild(row);
      });
      invoiceEl.appendChild(foot);

      const actions = create('div', 'ph-sales__invoice-actions');
      if (sale.voided !== true) {
        const voidButton = create('button', 'ph-sales__void', 'إلغاء الفاتورة');
        voidButton.type = 'button';
        voidButton.dataset.action = 'void-sale';
        voidButton.dataset.saleId = String(sale.id || '');
        voidButton.disabled = state.cancelling;
        actions.appendChild(voidButton);
      }
      const printButton = create('button', 'ph-sales__print');
      printButton.type = 'button';
      printButton.dataset.action = 'print';
      printButton.append(create('span', '', 'طباعة الفاتورة'));
      const printIcon = global.document.createElement('span');
      printIcon.innerHTML = icon('print');
      printButton.appendChild(printIcon);
      const closeButton = create('button', 'ph-sales__close-invoice', 'إغلاق الفاتورة');
      closeButton.type = 'button';
      closeButton.dataset.action = 'close-invoice';
      actions.append(printButton, closeButton);
      invoiceEl.appendChild(actions);
      invoiceEl.classList.add('is-visible');
      invoiceEl.focus({ preventScroll: true });
    }

    async function voidCurrentSale(button) {
      if (state.cancelling || !state.invoice || state.invoice.voided === true) return;
      if (!PH.store || typeof PH.store.voidSale !== 'function') {
        showMessage('إلغاء الفاتورة غير متاح في المخزن الحالي.', 'error');
        return;
      }
      if (typeof global.confirm === 'function' && !global.confirm('إلغاء الفاتورة الحالية وإرجاع الكميات للمخزون؟')) return;

      state.cancelling = true;
      if (button) button.disabled = true;
      showMessage('جاري إلغاء الفاتورة...', '');
      try {
        const result = await Promise.resolve(PH.store.voidSale(state.invoice.id));
        if (result === false) throw new Error('تعذر إلغاء الفاتورة.');
        state.invoice = Object.assign({}, state.invoice, result && typeof result === 'object' ? result : {}, { voided: true });
        displayInvoice(state.invoice);
        showMessage('تم إلغاء الفاتورة وإرجاع الكميات للمخزون.', 'success');
        try {
          await refreshItems();
        } catch (_) {
          showMessage('تم إلغاء الفاتورة لكن تعذر تحديث قائمة المخزون.', 'error');
        }
      } catch (error) {
        showMessage(arabicError(error, 'تعذر إلغاء الفاتورة.'), 'error');
      } finally {
        state.cancelling = false;
        if (button) button.disabled = false;
        renderCart();
      }
    }

    async function completeSale() {
      if (state.saving || !state.cart.size) return;
      state.saving = true;
      renderCart();
      showMessage('جاري حفظ البيع...', '');

      try {
        const latestItems = await Promise.resolve(PH.store.listItems());
        if (!Array.isArray(latestItems)) throw new Error('تعذر قراءة الأصناف من المخزون.');
        state.items = latestItems;
        const cartLines = getCartLines();
        const saleLines = [];

        for (const cartLine of cartLines) {
          const item = latestItems.find((candidate) => itemIdEquals(candidate.id, cartLine.itemId));
          if (!item) {
            showMessage('الصنف لم يعد موجودًا في المخزون. احذفه من السلة وحاول تاني.', 'error');
            return;
          }
          if (number(cartLine.qty) > Math.max(0, number(item.qty))) {
            showMessage(shortageText(item, cartLine.qty), 'error');
            return;
          }
          saleLines.push({
            itemId: item.id,
            name: String(item.name || ''),
            qty: number(cartLine.qty),
            price: number(item.sellPrice)
          });
        }

        const total = Math.round(saleLines.reduce((sum, line) => sum + line.qty * line.price, 0) * 100) / 100;
        const paid = Math.round(Math.max(0, number(paidInput.value)) * 100) / 100;
        if (paid < total) {
          showMessage('المبلغ المدفوع أقل من الإجمالي.', 'error');
          paidInput.focus();
          return;
        }

        const sale = {
          id: makeId(),
          at: new Date().toISOString(),
          lines: saleLines,
          total: total,
          paid: paid,
          change: Math.round((paid - total) * 100) / 100
        };

        const adjusted = [];
        try {
          if (PH.store.__fallback !== true) {
            for (const line of saleLines) {
              const result = await Promise.resolve(PH.store.adjustStock(line.itemId, -line.qty));
              if (result === false) throw new Error('تعذر خصم صنف من المخزون.');
              adjusted.push(line);
            }
          }
          const result = await Promise.resolve(PH.store.addSale(sale));
          if (result === false) throw new Error('تعذر تسجيل البيع.');
        } catch (saveError) {
          for (const line of adjusted.reverse()) {
            try {
              await Promise.resolve(PH.store.adjustStock(line.itemId, line.qty));
            } catch (_) {
              // Keep the original error visible; the store has no transaction API.
            }
          }
          throw saveError;
        }

        state.cart.clear();
        state.paidEdited = false;
        state.invoice = sale;
        displayInvoice(sale);
        showMessage('تم تسجيل البيع وتحديث المخزون.', 'success');
        try {
          await refreshItems();
        } catch (_) {
          showMessage('تم تسجيل البيع لكن تعذر تحديث قائمة المخزون.', 'error');
        }
        renderCart();
      } catch (error) {
        showMessage(arabicError(error, 'حصلت مشكلة أثناء تسجيل البيع. راجع المخزون وحاول تاني.'), 'error');
      } finally {
        state.saving = false;
        renderCart();
      }
    }

    el.addEventListener('input', (event) => {
      if (event.target === searchInput) renderResults();
      if (event.target === paidInput) {
        state.paidEdited = true;
        const total = cartTotal();
        const paid = Math.max(0, number(paidInput.value));
        changeEl.textContent = money(Math.max(0, paid - total));
      }
    });

    el.addEventListener('submit', (event) => {
      if (event.target.matches('[data-role="search-form"]')) {
        event.preventDefault();
        addFromSearch();
      }
    });

    el.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (!button || !el.contains(button)) return;
      const action = button.dataset.action;
      const id = button.dataset.itemId;

      if (action === 'add') {
        const item = state.items.find((candidate) => itemIdEquals(candidate.id, id));
        addToCart(item);
      } else if (action === 'remove') {
        state.cart.delete(String(id));
        showMessage('', '');
        renderCart();
      } else if (action === 'increase') {
        const line = state.cart.get(String(id));
        const item = state.items.find((candidate) => itemIdEquals(candidate.id, id));
        if (!line || !item) return;
        const next = number(line.qty) + 1;
        if (next > Math.max(0, number(item.qty))) {
          showMessage(shortageText(item, next), 'error');
          return;
        }
        line.qty = next;
        showMessage('', '');
        renderCart();
      } else if (action === 'decrease') {
        const line = state.cart.get(String(id));
        if (!line) return;
        if (number(line.qty) <= 1) state.cart.delete(String(id));
        else line.qty = number(line.qty) - 1;
        showMessage('', '');
        renderCart();
      } else if (action === 'checkout') {
        completeSale();
      } else if (action === 'void-sale') {
        voidCurrentSale(button);
      } else if (action === 'print') {
        global.print();
      } else if (action === 'close-invoice') {
        invoiceEl.classList.remove('is-visible');
      }
    });

    async function initialize() {
      try {
        if (!PH.store) throw new Error('التخزين مش جاهز.');
        if (typeof PH.store.init === 'function') await Promise.resolve(PH.store.init());
        if (typeof PH.store.onItems === 'function') {
          const unsubscribe = PH.store.onItems((items, error) => {
            if (!state.active) return;
            if (error) {
              showMessage(arabicError(error, 'تعذر تحديث الأصناف الآن.'), 'error');
              return;
            }
            if (Array.isArray(items)) {
              state.items = items;
              renderResults();
              renderCart();
            } else {
              refreshItems().catch(() => showMessage('تعذر تحديث الأصناف.', 'error'));
            }
          });
          if (typeof unsubscribe === 'function') state.unsubscribe = unsubscribe;
        }
        await refreshItems();
      } catch (error) {
        showMessage(arabicError(error, 'تعذر تحميل الأصناف من المخزون.'), 'error');
      }
    }

    initialize();
    return {
      refresh: refreshItems,
      destroy: function () {
        state.active = false;
        if (typeof state.unsubscribe === 'function') {
          state.unsubscribe();
          state.unsubscribe = null;
        }
      }
    };
  }

  PH.sales = { mount: mount, render: mount };
})(typeof window !== 'undefined' ? window : globalThis);
