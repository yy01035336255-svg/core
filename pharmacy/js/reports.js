/* تقارير الصيدلية والاستيراد والتصدير. يعتمد هذا الملف على PH.store وSheetJS فقط. */
(function (root) {
  'use strict';

  const PH = root.PH = root.PH || {};
  const reports = {};
  const DAY_MS = 24 * 60 * 60 * 1000;
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

  function localDateString(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function dayStart(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function safeNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }

  function money(value) {
    return `${safeNumber(value).toLocaleString('ar-EG', { maximumFractionDigits: 2 })} ج.م`;
  }

  function quantity(value) {
    return safeNumber(value).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
  }

  function parseSaleDate(value) {
    if (!value) return null;
    const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function normalizeText(value) {
    return String(value == null ? '' : value)
      .replace(/[\u064B-\u065F\u0670]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/[٠-٩]/g, (digit) => String(AR_DIGITS.indexOf(digit)))
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '');
  }

  function normalizeDigits(value) {
    return String(value == null ? '' : value)
      .replace(/[٠-٩]/g, (digit) => String(AR_DIGITS.indexOf(digit)))
      .replace(/[٬,]/g, '')
      .replace(/٫/g, '.');
  }

  function parseNumber(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
    if (value == null || String(value).trim() === '') return NaN;
    const number = Number(normalizeDigits(value).trim());
    return Number.isFinite(number) ? number : NaN;
  }

  function parseExpiry(value, XLSX) {
    if (value == null || value === '') return '';
    let date;
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      date = value;
    } else if (typeof value === 'number' && XLSX && XLSX.SSF && XLSX.SSF.parse_date_code) {
      const parts = XLSX.SSF.parse_date_code(value);
      if (!parts || !parts.y || !parts.m || !parts.d) return null;
      date = new Date(parts.y, parts.m - 1, parts.d);
    } else {
      const text = normalizeDigits(value).trim();
      let match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
      if (match) {
        date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
      } else {
        match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
        if (!match) return null;
        date = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
      }
    }
    if (!date || Number.isNaN(date.getTime())) return null;
    const normalized = localDateString(date);
    const parts = normalized.split('-').map(Number);
    if (parts[0] !== date.getFullYear() || parts[1] !== date.getMonth() + 1 || parts[2] !== date.getDate()) return null;
    return normalized;
  }

  function getRowsFromWorkbook(file, XLSX) {
    return file.arrayBuffer().then((buffer) => {
      const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
      const firstSheet = workbook.SheetNames && workbook.SheetNames[0];
      if (!firstSheet) throw new Error('الملف لا يحتوي على ورقة بيانات.');
      const sheet = workbook.Sheets[firstSheet];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true });
      const barcodeColumn = findHeaderIndexes(rows[0] || []).barcode;
      if (barcodeColumn >= 0 && XLSX.utils.encode_cell) {
        rows.forEach((row, rowIndex) => {
          if (rowIndex === 0) return;
          const address = XLSX.utils.encode_cell({ r: rowIndex, c: barcodeColumn });
          const cell = sheet[address];
          if (cell && typeof cell.v === 'number' && cell.w) row[barcodeColumn] = cell.w;
        });
      }
      return rows;
    });
  }

  const HEADER_ALIASES = {
    name: ['الاسم', 'اسم الصنف', 'الصنف', 'اسم المنتج', 'name', 'product'],
    barcode: ['الباركود', 'باركود', 'barcode', 'ean', 'كود الصنف'],
    buyPrice: ['سعر الشراء', 'سعر التكلفة', 'تكلفة الشراء', 'buyprice', 'cost'],
    sellPrice: ['سعر البيع', 'سعر التجزئة', 'sellprice', 'price'],
    qty: ['الكمية', 'المخزون', 'الرصيد', 'qty', 'quantity', 'stock'],
    minQty: ['الحد الادنى', 'الحد الاقل', 'حد الطلب', 'minqty', 'minimum'],
    expiry: ['تاريخ الانتهاء', 'تاريخ الصلاحية', 'الصلاحية', 'expiry', 'expiration']
  };

  function findHeaderIndexes(headerRow) {
    const normalized = headerRow.map(normalizeText);
    const indexes = {};
    Object.keys(HEADER_ALIASES).forEach((field) => {
      const aliases = HEADER_ALIASES[field].map(normalizeText);
      indexes[field] = normalized.findIndex((header) => aliases.includes(header));
    });
    return indexes;
  }

  function validateImportRows(rows, existingItems, XLSX) {
    if (!rows.length) throw new Error('الملف فارغ.');
    const headerIndexes = findHeaderIndexes(rows[0] || []);
    const missing = Object.keys(headerIndexes).filter((field) => headerIndexes[field] < 0);
    if (missing.length) {
      const names = { name: 'الاسم', barcode: 'الباركود', buyPrice: 'سعر الشراء', sellPrice: 'سعر البيع', qty: 'الكمية', minQty: 'الحد الأدنى', expiry: 'تاريخ الانتهاء' };
      throw new Error(`الأعمدة المطلوبة غير موجودة: ${missing.map((field) => names[field]).join('، ')}`);
    }

    const knownBarcodes = new Set((existingItems || []).map((item) => String(item.barcode || '').trim()).filter(Boolean));
    const batchBarcodes = new Set();
    const valid = [];
    const results = [];
    rows.slice(1).forEach((row, index) => {
      const lineNumber = index + 2;
      if (!row || row.every((cell) => String(cell == null ? '' : cell).trim() === '')) return;
      const get = (field) => row[headerIndexes[field]];
      const name = String(get('name') == null ? '' : get('name')).trim();
      const barcode = String(get('barcode') == null ? '' : get('barcode')).trim();
      const buyPrice = parseNumber(get('buyPrice'));
      const sellPrice = parseNumber(get('sellPrice'));
      const qty = parseNumber(get('qty'));
      const minQty = parseNumber(get('minQty'));
      const expiry = parseExpiry(get('expiry'), XLSX);
      const errors = [];

      if (!name) errors.push('الاسم مطلوب');
      if (!Number.isFinite(buyPrice) || buyPrice < 0) errors.push('سعر الشراء غير صالح');
      if (!Number.isFinite(sellPrice) || sellPrice < 0) errors.push('سعر البيع غير صالح');
      if (!Number.isFinite(qty) || qty < 0 || !Number.isInteger(qty)) errors.push('الكمية يجب أن تكون عددًا صحيحًا غير سالب');
      if (!Number.isFinite(minQty) || minQty < 0 || !Number.isInteger(minQty)) errors.push('الحد الأدنى يجب أن يكون عددًا صحيحًا غير سالب');
      if (expiry === null) errors.push('تاريخ الانتهاء غير صالح');
      if (barcode && knownBarcodes.has(barcode)) errors.push('الباركود موجود بالفعل في المخزون');
      if (barcode && batchBarcodes.has(barcode)) errors.push('الباركود مكرر داخل الملف');
      if (barcode) batchBarcodes.add(barcode);

      const rowResult = { lineNumber, name, barcode, errors, item: null };
      if (!errors.length) {
        rowResult.item = { id: '', name, barcode, buyPrice, sellPrice, qty, minQty, expiry: expiry || '', supplierId: '', unit: '' };
        valid.push(rowResult.item);
      }
      results.push(rowResult);
    });
    return { valid, results, invalidCount: results.length - valid.length };
  }

  function formatTable(headers, rows) {
    const head = headers.map((header) => `<th scope="col">${escapeHtml(header)}</th>`).join('');
    const body = rows.length ? rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('') : `<tr><td class="ph-empty" colspan="${headers.length}">لا توجد بيانات</td></tr>`;
    return `<div class="ph-table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  function daysAhead(date, amount) {
    const result = new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount);
    return localDateString(result);
  }

  function ensureStyles() {
    if (document.getElementById('ph-reports-styles')) return;
    const style = document.createElement('style');
    style.id = 'ph-reports-styles';
    style.textContent = `
      .ph-reports{direction:rtl;color:var(--ink, #1c1c1c);font-family:inherit;display:grid;gap:18px}
      .ph-reports *{box-sizing:border-box}
      .ph-reports h2,.ph-reports h3{margin:0;color:var(--ink, #1c1c1c)}
      .ph-reports h2{font-size:1.35rem}.ph-reports h3{font-size:1rem}
      .ph-report-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
      .ph-report-intro{color:var(--muted, #5a5850);margin:4px 0 0;font-size:.92rem}
      .ph-report-section{background:#fff;border:1px solid #e7e1cf;border-radius:14px;padding:16px;box-shadow:0 4px 14px rgba(30,24,8,.04);display:grid;gap:12px}
      .ph-report-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
      .ph-report-card{border:1px solid #eadb8e;background:#fffdf4;border-radius:12px;padding:13px;min-height:96px;display:grid;align-content:space-between;gap:8px}
      .ph-report-card strong{font-size:1.25rem;font-variant-numeric:tabular-nums}
      .ph-report-card span{color:var(--muted, #5a5850);font-size:.88rem}
      .ph-report-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
      .ph-reports button,.ph-reports .ph-file-label{appearance:none;border:1px solid #171717;background:#171717;color:#fff;border-radius:9px;padding:9px 13px;font:inherit;font-weight:600;cursor:pointer;min-height:40px}
      .ph-reports button:hover,.ph-reports .ph-file-label:hover{background:#3a3a3a}
      .ph-reports button:disabled{opacity:.5;cursor:not-allowed}
      .ph-reports button.ph-secondary,.ph-reports .ph-file-label.ph-secondary{background:#fff;color:var(--ink, #1c1c1c);border-color:#c9c3b3}
      .ph-reports button.ph-confirm{background:#f2cc38;border-color:#d3ae1b;color:var(--ink, #1c1c1c)}
      .ph-reports input[type=file]{position:absolute;width:1px;height:1px;opacity:0;overflow:hidden}
      .ph-table-wrap{width:100%;overflow:auto;border:1px solid #e8e4d9;border-radius:10px}
      .ph-reports table{width:100%;border-collapse:collapse;min-width:540px;background:#fff}
      .ph-reports th,.ph-reports td{padding:10px 12px;text-align:right;border-bottom:1px solid #eee9dc;vertical-align:top;font-size:.9rem}
      .ph-reports th{background:#fff8d9;font-weight:700;white-space:nowrap}
      .ph-reports tr:last-child td{border-bottom:0}
      .ph-reports .ph-empty{text-align:center;color:var(--muted, #5a5850);padding:18px}
      .ph-report-note{font-size:.87rem;color:var(--muted, #5a5850);line-height:1.6;margin:0}
      .ph-report-status{border-radius:9px;padding:10px 12px;background:#f6f4ed;color:var(--ink, #1c1c1c);line-height:1.6}
      .ph-report-status[data-kind="error"]{background:#fff0ee;color:#8b211a}
      .ph-report-status[data-kind="success"]{background:#eef8ef;color:#235c2a}
      .ph-import-summary{font-weight:700}
      .ph-row-error{color:#8b211a}
      .ph-reports .ph-alert{border-right:4px solid #e8c735;padding-right:10px}
      @media(max-width:600px){.ph-report-section{padding:12px}.ph-report-heading{align-items:flex-start}.ph-report-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.ph-report-card{min-width:0;padding:11px}.ph-report-card strong{font-size:1.05rem}.ph-reports button,.ph-reports .ph-file-label{flex:1 1 auto;text-align:center}}
    `;
    document.head.appendChild(style);
  }

  function makeId() {
    if (root.crypto && typeof root.crypto.randomUUID === 'function') return root.crypto.randomUUID();
    return `import-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  reports.mount = function mount(el) {
    if (!el || !root.document) return;
    ensureStyles();
    el.innerHTML = `<section class="ph-reports" aria-label="تقارير الصيدلية">
      <header class="ph-report-heading"><div><h2>التقارير والتنبيهات</h2><p class="ph-report-intro">ملخص المبيعات والمخزون، مع استيراد وتصدير ملفات Excel.</p></div>
        <div class="ph-report-actions"><button type="button" class="ph-secondary" data-action="refresh">تحديث التقارير</button></div></header>
      <section class="ph-report-section"><h3>ملخص التقارير</h3><div class="ph-report-cards" data-view="metrics"><div class="ph-report-card"><span>جارٍ تحميل البيانات</span></div></div><p class="ph-report-note" data-view="profit-note"></p></section>
      <section class="ph-report-section"><h3>الأكثر مبيعًا</h3><div data-view="top-items"></div></section>
      <section class="ph-report-section"><h3>تنبيهات المخزون والصلاحية</h3><div data-view="alerts"></div></section>
      <section class="ph-report-section"><h3>Excel</h3>
        <div class="ph-report-actions"><button type="button" data-action="export-items">تصدير الأصناف</button><button type="button" data-action="export-sales" class="ph-secondary">تصدير المبيعات</button>
          <label class="ph-file-label ph-secondary" for="ph-report-import-file">اختيار ملف للاستيراد</label><input id="ph-report-import-file" data-view="import-file" type="file" accept=".xlsx,.xls,.xlsm" aria-label="اختيار ملف Excel للاستيراد"></div>
        <p class="ph-report-note">الاستيراد لا يغيّر المخزون عند اختيار الملف. راجع المعاينة ثم اضغط «تأكيد حفظ الأصناف» لحفظ الصفوف الصحيحة.</p>
        <div class="ph-report-status" data-view="import-status" aria-live="polite">لم يتم اختيار ملف.</div><div data-view="preview"></div><div class="ph-report-actions" data-view="confirm-area"></div>
      </section>
    </section>`;

    const find = (selector) => el.querySelector(selector);
    const metricsEl = find('[data-view="metrics"]');
    const topEl = find('[data-view="top-items"]');
    const alertsEl = find('[data-view="alerts"]');
    const profitNoteEl = find('[data-view="profit-note"]');
    const statusEl = find('[data-view="import-status"]');
    const previewEl = find('[data-view="preview"]');
    const confirmArea = find('[data-view="confirm-area"]');
    const fileInput = find('[data-view="import-file"]');
    let pendingImport = null;

    function setStatus(message, kind) {
      statusEl.textContent = message;
      statusEl.dataset.kind = kind || 'info';
    }

    async function loadReports() {
      metricsEl.innerHTML = `<div class="ph-report-card"><span>جارٍ تحميل البيانات</span></div>`;
      try {
        if (!PH.store || typeof PH.store.listItems !== 'function' || typeof PH.store.listSales !== 'function') {
          throw new Error('مصدر البيانات PH.store غير جاهز.');
        }
        const now = new Date();
        const todayStart = dayStart(now);
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const [itemsRaw, salesRaw] = await Promise.all([
          Promise.resolve(PH.store.listItems()),
          Promise.resolve(PH.store.listSales('', ''))
        ]);
        const items = Array.isArray(itemsRaw) ? itemsRaw : [];
        const sales = (Array.isArray(salesRaw) ? salesRaw : []).filter((sale) => sale && sale.voided !== true);
        const todayKey = localDateString(todayStart);
        const sevenDaysStart = new Date(todayStart.getTime() - 6 * DAY_MS);
        const monthKey = localDateString(monthStart);
        const isInCurrentMonth = (sale) => {
          const date = parseSaleDate(sale.at);
          return date && date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
        };
        const isInLastSeven = (sale) => {
          const date = parseSaleDate(sale.at);
          return date && date >= sevenDaysStart && date < new Date(todayStart.getTime() + DAY_MS);
        };
        const todaySales = sales.filter((sale) => {
          const date = parseSaleDate(sale.at);
          return date && localDateString(date) === todayKey;
        });
        const weekSales = sales.filter(isInLastSeven);
        const monthSales = sales.filter(isInCurrentMonth);
        const sumTotal = (list) => list.reduce((sum, sale) => sum + safeNumber(sale.total), 0);
        const itemById = new Map(items.map((item) => [String(item.id), item]));
        let profit = 0;
        let missingCostCount = 0;
        const bestSellers = new Map();
        sales.forEach((sale) => (Array.isArray(sale.lines) ? sale.lines : []).forEach((line) => {
          const units = safeNumber(line.qty);
          const key = String(line.itemId || line.name || '');
          const existing = bestSellers.get(key) || { name: line.name || 'صنف بدون اسم', qty: 0, revenue: 0 };
          existing.qty += units;
          existing.revenue += units * safeNumber(line.price);
          bestSellers.set(key, existing);
          const item = itemById.get(String(line.itemId));
          if (item && Number.isFinite(Number(item.buyPrice))) profit += units * (safeNumber(line.price) - safeNumber(item.buyPrice));
          else missingCostCount += 1;
        }));
        const inventoryValue = items.reduce((sum, item) => sum + Math.max(0, safeNumber(item.qty)) * Math.max(0, safeNumber(item.buyPrice)), 0);
        const lowStock = items.filter((item) => Number.isFinite(Number(item.qty)) && Number.isFinite(Number(item.minQty)) && Number(item.qty) < Number(item.minQty));
        const today = localDateString(now);
        const nearExpiry = items.filter((item) => item.expiry && String(item.expiry).slice(0, 10) >= today && String(item.expiry).slice(0, 10) <= daysAhead(now, 30));
        const expired = items.filter((item) => item.expiry && String(item.expiry).slice(0, 10) < today);
        metricsEl.innerHTML = [
          ['مبيعات اليوم', money(sumTotal(todaySales))],
          ['آخر ٧ أيام', money(sumTotal(weekSales))],
          ['مبيعات الشهر', money(sumTotal(monthSales))],
          ['إجمالي الربح التقديري', money(profit)],
          ['قيمة المخزون بسعر الشراء', money(inventoryValue)]
        ].map(([label, value]) => `<div class="ph-report-card"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('');
        profitNoteEl.textContent = missingCostCount ? `الربح تقديري ويستخدم سعر الشراء الحالي. تعذّر احتساب تكلفة ${quantity(missingCostCount)} سطر بيع لأن الصنف غير موجود أو سعر شرائه غير متاح.` : 'الربح تقديري: يستخدم سعر الشراء الحالي لكل صنف، وليس تكلفة تاريخية محفوظة وقت البيع.';
        const sortedBest = Array.from(bestSellers.values()).sort((a, b) => b.qty - a.qty).slice(0, 10);
        topEl.innerHTML = formatTable(['الصنف', 'الكمية المباعة', 'قيمة البيع'], sortedBest.map((item) => [escapeHtml(item.name), escapeHtml(quantity(item.qty)), escapeHtml(money(item.revenue))]));
        const lowRows = lowStock.slice(0, 10).map((item) => [escapeHtml(item.name), escapeHtml(quantity(item.qty)), escapeHtml(quantity(item.minQty))]);
        const nearRows = nearExpiry.slice(0, 10).map((item) => [escapeHtml(item.name), escapeHtml(String(item.expiry).slice(0, 10))]);
        const expiredRows = expired.slice(0, 10).map((item) => [escapeHtml(item.name), escapeHtml(String(item.expiry).slice(0, 10))]);
        alertsEl.innerHTML = `<div class="ph-alert"><h3>أقل من الحد الأدنى (${quantity(lowStock.length)})</h3>${formatTable(['الصنف', 'المتاح', 'الحد الأدنى'], lowRows)}</div>
          <div class="ph-alert"><h3>تنتهي خلال ٣٠ يومًا (${quantity(nearExpiry.length)})</h3>${formatTable(['الصنف', 'تاريخ الانتهاء'], nearRows)}</div>
          <div class="ph-alert"><h3>منتهية الصلاحية (${quantity(expired.length)})</h3>${formatTable(['الصنف', 'تاريخ الانتهاء'], expiredRows)}</div>`;
      } catch (error) {
        metricsEl.innerHTML = `<div class="ph-report-status" data-kind="error">${escapeHtml(error.message || 'تعذّر تحميل التقارير.')}</div>`;
        topEl.textContent = 'تعذّر تحميل البيانات.';
        alertsEl.textContent = 'تعذّر تحميل التنبيهات.';
      }
    }

    async function getXLSX() {
      if (root.XLSX) return root.XLSX;
      throw new Error('مكتبة Excel غير محمّلة. تأكد من تحميل pharmacy/vendor/xlsx.full.min.js قبل reports.js.');
    }

    async function exportItems() {
      try {
        const XLSX = await getXLSX();
        const items = await Promise.resolve(PH.store.listItems());
        const headers = ['الاسم', 'الباركود', 'سعر الشراء', 'سعر البيع', 'الكمية', 'الحد الأدنى', 'تاريخ الانتهاء', 'الوحدة', 'معرّف المورد'];
        const rows = (Array.isArray(items) ? items : []).map((item) => [item.name || '', item.barcode || '', safeNumber(item.buyPrice), safeNumber(item.sellPrice), safeNumber(item.qty), safeNumber(item.minQty), item.expiry || '', item.unit || '', item.supplierId || '']);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers, ...rows]), 'الأصناف');
        XLSX.writeFile(wb, `pharmacy-items-${localDateString(new Date())}.xlsx`);
        setStatus(`تم تصدير ${quantity(rows.length)} صنفًا إلى ملف Excel.`, 'success');
      } catch (error) { setStatus(error.message || 'تعذّر تصدير الأصناف.', 'error'); }
    }

    async function exportSales() {
      try {
        const XLSX = await getXLSX();
        const sales = await Promise.resolve(PH.store.listSales('', ''));
        const headers = ['رقم البيع', 'التاريخ', 'معرّف الصنف', 'اسم الصنف', 'الكمية', 'سعر الوحدة', 'الإجمالي', 'المدفوع', 'الباقي'];
        const rows = [];
        (Array.isArray(sales) ? sales : []).filter((sale) => sale && sale.voided !== true).forEach((sale) => {
          const lines = Array.isArray(sale.lines) ? sale.lines : [];
          if (!lines.length) rows.push([sale.id || '', sale.at || '', '', '', 0, 0, safeNumber(sale.total), safeNumber(sale.paid), safeNumber(sale.change)]);
          lines.forEach((line) => rows.push([sale.id || '', sale.at || '', line.itemId || '', line.name || '', safeNumber(line.qty), safeNumber(line.price), safeNumber(sale.total), safeNumber(sale.paid), safeNumber(sale.change)]));
        });
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers, ...rows]), 'المبيعات');
        XLSX.writeFile(wb, `pharmacy-sales-${localDateString(new Date())}.xlsx`);
        setStatus(`تم تصدير ${quantity(rows.length)} سطر مبيعات لكل الفترات.`, 'success');
      } catch (error) { setStatus(error.message || 'تعذّر تصدير المبيعات.', 'error'); }
    }

    function renderPreview(result) {
      const summary = `<p class="ph-import-summary">صفوف صالحة: ${quantity(result.valid.length)}، صفوف بها مشكلة: ${quantity(result.invalidCount)}. لن يُحفظ أي صف قبل التأكيد.</p>`;
      const rows = result.results.map((row) => [
        escapeHtml(row.lineNumber), escapeHtml(row.name), escapeHtml(row.barcode || '—'),
        escapeHtml(row.item ? quantity(row.item.qty) : '—'),
        row.errors.length ? `<span class="ph-row-error">${escapeHtml(row.errors.join('، '))}</span>` : 'صالح'
      ]);
      previewEl.innerHTML = summary + formatTable(['رقم الصف', 'الصنف', 'الباركود', 'الكمية', 'الحالة'], rows);
      confirmArea.innerHTML = '';
      if (result.valid.length) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ph-confirm';
        button.textContent = `تأكيد حفظ الأصناف الصحيحة (${quantity(result.valid.length)})`;
        button.addEventListener('click', () => confirmImport(result));
        confirmArea.appendChild(button);
      }
    }

    async function handleImport(file) {
      pendingImport = null;
      previewEl.innerHTML = '';
      confirmArea.innerHTML = '';
      if (!file) return;
      try {
        const XLSX = await getXLSX();
        const rows = await getRowsFromWorkbook(file, XLSX);
        const items = await Promise.resolve(PH.store.listItems());
        const result = validateImportRows(rows, Array.isArray(items) ? items : [], XLSX);
        pendingImport = result;
        renderPreview(result);
        setStatus('المعاينة جاهزة. لم يتم تعديل المخزون.', 'success');
      } catch (error) {
        setStatus(error.message || 'تعذّر قراءة ملف Excel.', 'error');
      }
    }

    async function confirmImport(result) {
      if (!pendingImport || pendingImport !== result) return;
      if (!PH.store || typeof PH.store.saveItem !== 'function') {
        setStatus('دالة حفظ الأصناف غير متاحة في PH.store.', 'error');
        return;
      }
      const button = confirmArea.querySelector('button');
      if (button) button.disabled = true;
      try {
        const existing = await Promise.resolve(PH.store.listItems());
        const existingBarcodes = new Set((Array.isArray(existing) ? existing : []).map((item) => String(item.barcode || '').trim()).filter(Boolean));
        const unique = [];
        result.valid.forEach((item) => {
          if (item.barcode && existingBarcodes.has(item.barcode)) return;
          if (item.barcode) existingBarcodes.add(item.barcode);
          unique.push(item);
        });
        let saved = 0;
        let failed = 0;
        for (const item of unique) {
          try {
            await Promise.resolve(PH.store.saveItem({ ...item, id: makeId() }));
            saved += 1;
          } catch (_) { failed += 1; }
        }
        const newlyDuplicate = result.valid.length - unique.length;
        setStatus(`تم حفظ ${quantity(saved)} صنف. لم يُحفظ ${quantity(result.invalidCount + newlyDuplicate + failed)} صفًا (منها ${quantity(failed)} تعذّر حفظها).`, failed || newlyDuplicate ? 'error' : 'success');
        pendingImport = null;
        confirmArea.innerHTML = '';
        await loadReports();
      } catch (error) {
        if (button) button.disabled = false;
        setStatus(error.message || 'تعذّر تأكيد حفظ الملف.', 'error');
      }
    }

    find('[data-action="refresh"]').addEventListener('click', loadReports);
    find('[data-action="export-items"]').addEventListener('click', exportItems);
    find('[data-action="export-sales"]').addEventListener('click', exportSales);
    fileInput.addEventListener('change', () => handleImport(fileInput.files && fileInput.files[0]));
    loadReports();
  };

  reports.render = reports.mount;
  PH.reports = reports;
})(typeof window !== 'undefined' ? window : globalThis);
