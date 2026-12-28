/* ============================================================
   أداة المحل — منطق التطبيق
   حاسبة الربح + فاتورة صيانة بكود QR
   ============================================================ */
(function () {
  'use strict';

  var MIN_MARGIN = 15;          // أقل هامش آمن
  var MAX_ABS = 1e9;            // أقصى رقم مقبول
  var STORE_NO = 'shop_inv_no';
  var AR = '٠١٢٣٤٥٦٧٨٩';
  var FA = '۰۱۲۳۴۵۶۷۸۹';

  function $(id) { return document.getElementById(id); }

  /* ---------------- الأرقام ---------------- */

  function toLatinDigits(s) {
    return s.replace(/[٠-٩]/g, function (d) { return String(AR.indexOf(d)); })
            .replace(/[۰-۹]/g, function (d) { return String(FA.indexOf(d)); });
  }

  // يحوّل نص مكتوب بأي شكل إلى رقم. NaN لو مش رقم مفهوم.
  function parseNum(raw) {
    if (raw === null || raw === undefined) return NaN;
    var s = toLatinDigits(String(raw)).trim();
    if (!s) return NaN;

    s = s.replace(/[٬\u066C\u00A0\s\u200E\u200F\u202A-\u202E]/g, '');
    s = s.replace(/٫/g, '.');
    s = s.replace(/^[−-]/, '');
    s = s.replace(/[^0-9.,]/g, '');
    if (!s) return NaN;

    var hasC = s.indexOf(',') > -1, hasD = s.indexOf('.') > -1;

    if (hasC && hasD) {
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
        s = s.replace(/\./g, '').replace(/,/g, '.');
      } else {
        s = s.replace(/,/g, '');
      }
    } else if (hasC) {
      var cp = s.split(',');
      if (cp.length === 2 && cp[1].length === 3 && cp[0].length >= 1 && cp[0].length <= 3) {
        s = cp.join('');                       // 1,200 = ألف ومئتين
      } else if (cp.length === 2) {
        s = cp[0] + '.' + cp[1];               // 12,5 = 12.5
      } else {
        s = cp.join('');                       // 1,234,567
      }
    } else if (hasD) {
      var dp = s.split('.');
      if (dp.length === 2 && dp[1].length === 3 && dp[0].length >= 1 && dp[0].length <= 3 && dp[0] !== '0') {
        s = dp.join('');                       // 1.200 = 1200
      } else if (dp.length > 2) {
        var allGroups = dp.slice(1).every(function (g) { return g.length === 3; });
        s = allGroups ? dp.join('') : dp[0] + '.' + dp.slice(1).join('');
      }
    }

    var n = parseFloat(s);
    if (!isFinite(n) || Math.abs(n) > MAX_ABS) return NaN;
    return n;
  }

  function fmt(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '—';
    var r = Math.round(n * 100) / 100;
    return r.toLocaleString('en-US', {
      minimumFractionDigits: Number.isInteger(r) ? 0 : 2,
      maximumFractionDigits: 2
    });
  }

  function money(n) { return '\u200E' + fmt(n) + ' ج.م'; }

  function pct(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '—';
    return '\u200E' + (Math.round(n * 10) / 10) + '%';
  }

  /* ---------------- قراءة الحقول ---------------- */

  function setFieldError(id, msg) {
    var err = $(id + 'Err'), input = $(id);
    if (!err || !input) return;
    if (msg) {
      err.textContent = msg;
      err.hidden = false;
      input.setAttribute('aria-invalid', 'true');
    } else {
      err.textContent = '';
      err.hidden = true;
      input.removeAttribute('aria-invalid');
    }
  }

  // يرجع {value, empty, bad}
  function readNum(id) {
    var el = $(id);
    var raw = el.value.trim();
    if (!raw) { setFieldError(id, ''); return { value: NaN, empty: true, bad: false }; }

    var clean = toLatinDigits(raw).replace(/[٬\u066C\u00A0\s\u200E\u200F٫]/g, '');
    var junk = /[^0-9.,−-]/.test(clean);
    var neg = /^[−-]/.test(clean);
    var v = parseNum(raw);

    if (junk) { setFieldError(id, 'اكتب أرقام بس'); return { value: NaN, empty: false, bad: true }; }
    if (neg || (!isNaN(v) && v < 0)) { setFieldError(id, 'الرقم مينفعش يكون سالب'); return { value: NaN, empty: false, bad: true }; }
    if (isNaN(v)) { setFieldError(id, 'الرقم مش مفهوم'); return { value: NaN, empty: false, bad: true }; }

    setFieldError(id, '');
    return { value: v, empty: false, bad: false };
  }

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  /* ---------------- التبويبات ---------------- */

  var tabs = [$('tabCalc'), $('tabInv')];
  var panels = { tabCalc: $('panelCalc'), tabInv: $('panelInv') };

  function showTab(id, focusPanel) {
    tabs.forEach(function (tab) {
      var on = tab.id === id;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      panels[tab.id].classList.toggle('active', on);
    });
    if (focusPanel) {
      panels[id].focus({ preventScroll: true });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () { showTab(tab.id); });
    tab.addEventListener('keydown', function (e) {
      var i = tabs.indexOf(tab);
      var next = -1;
      if (e.key === 'ArrowLeft') next = (i + 1) % tabs.length;
      else if (e.key === 'ArrowRight') next = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      if (next > -1) {
        e.preventDefault();
        tabs[next].focus();
        showTab(tabs[next].id);
      }
    });
  });

  /* ---------------- حاسبة الربح ---------------- */

  function calcState() {
    var buy = readNum('buy');
    var extra = readNum('extra');
    var sell = readNum('sell');
    var bad = buy.bad || extra.bad || sell.bad;

    var cost = (isNaN(buy.value) ? 0 : buy.value) + (isNaN(extra.value) ? 0 : extra.value);
    var hasCost = !isNaN(buy.value) || !isNaN(extra.value);
    var profit = (isNaN(sell.value) || bad) ? NaN : sell.value - cost;
    var margin = (isFinite(profit) && sell.value > 0) ? (profit / sell.value) * 100 : NaN;

    return { buy: buy, extra: extra, sell: sell, bad: bad, cost: cost, hasCost: hasCost, profit: profit, margin: margin };
  }

  function recalc() {
    var s = calcState();

    $('costOut').textContent = s.hasCost ? money(s.cost) : '—';

    var pEl = $('profitOut'), mEl = $('marginOut'), minEl = $('minOut'), alertEl = $('calcAlert');
    pEl.classList.remove('neg');
    mEl.classList.remove('neg');
    alertEl.classList.remove('show', 'bad');
    alertEl.textContent = '';

    minEl.textContent = s.hasCost ? money(s.cost / (1 - MIN_MARGIN / 100)) : '—';

    if (s.bad) {
      pEl.textContent = '—';
      mEl.textContent = '—';
      alertEl.innerHTML = '<span class="tag">راجع الحقول:</span> فيه خانة فيها حروف أو رقم مش مفهوم، علّمناها بالأحمر.';
      alertEl.classList.add('show', 'bad');
      return;
    }

    if (isNaN(s.sell.value)) {
      pEl.textContent = '—';
      mEl.textContent = '—';
      return;
    }

    pEl.textContent = money(s.profit);
    if (s.profit < 0) pEl.classList.add('neg');

    mEl.textContent = pct(s.margin);
    if (isFinite(s.margin) && s.margin < MIN_MARGIN) mEl.classList.add('neg');

    var minPrice = money(s.cost / (1 - MIN_MARGIN / 100));

    if (s.profit < 0) {
      alertEl.innerHTML = '<span class="tag">خسارة:</span> البيع أقل من التكلفة بـ ' + money(Math.abs(s.profit)) +
        '. راجع السعر قبل ما تسلّم الجهاز.';
      alertEl.classList.add('show', 'bad');
    } else if (isFinite(s.margin) && Math.round(s.margin * 10) / 10 < MIN_MARGIN) {
      alertEl.innerHTML = '<span class="tag">الهامش ضعيف:</span> ' + pct(s.margin) + ' بس، والحد الآمن ' +
        MIN_MARGIN + '%. أقل سعر يحقق الهامش هو ' + minPrice + '.';
      alertEl.classList.add('show');
    } else if (isFinite(s.margin)) {
      alertEl.innerHTML = '<span class="tag">الهامش تمام:</span> ' + pct(s.margin) + ' والربح ' + money(s.profit) + '.';
      alertEl.classList.add('show');
    }
  }

  ['buy', 'extra', 'sell'].forEach(function (id) {
    $(id).addEventListener('input', recalc);
    $(id).addEventListener('blur', recalc);
  });

  $('clearCalc').addEventListener('click', function () {
    ['buy', 'extra', 'sell'].forEach(function (id) { $(id).value = ''; setFieldError(id, ''); });
    recalc();
    $('buy').focus();
  });

  $('calcToInv').addEventListener('click', function () {
    var s = calcState();
    if (s.bad) { toast('فيه رقم مش مفهوم في الحاسبة'); return; }
    if (isNaN(s.sell.value)) { toast('اكتب سعر البيع الأول'); $('sell').focus(); return; }
    $('price').value = fmt(s.sell.value);
    setFieldError('price', '');
    showTab('tabInv');
    toast('تم نقل السعر للفاتورة');
  });

  /* ---------------- QR ---------------- */

  function qrReady() {
    if (!window.qrcode) return false;
    if (qrcode.stringToBytesFuncs && qrcode.stringToBytesFuncs['UTF-8']) {
      qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
    }
    return true;
  }

  // بيجرب مستويات تصحيح مختلفة ويرجع أول QR ينفع
  function makeQR(text) {
    var levels = ['M', 'L'];
    var lastErr = null;
    for (var i = 0; i < levels.length; i++) {
      try {
        var qr = qrcode(0, levels[i]);
        qr.addData(text);
        qr.make();
        return qr;
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('qr failed');
  }

  function qrCanvas(qr) {
    var count = qr.getModuleCount();
    var margin = 4;
    var px = Math.max(3, Math.floor(176 / (count + margin * 2)));
    var size = (count + margin * 2) * px;
    var c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#171614';
    for (var r = 0; r < count; r++) {
      for (var col = 0; col < count; col++) {
        if (qr.isDark(r, col)) ctx.fillRect((col + margin) * px, (r + margin) * px, px, px);
      }
    }
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', 'كود الفاتورة');
    return c;
  }

  /* ---------------- الفاتورة ---------------- */

  var AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
                   'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  function todayArabic() {
    var d = new Date();
    return d.getDate() + ' ' + AR_MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  function storeGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function storeSet(key, val) {
    try { localStorage.setItem(key, String(val)); return true; } catch (e) { return false; }
  }

  var sessionNo = 0;   // احتياطي لو المتصفح مانع التخزين

  function lastNumber() {
    var n = parseInt(storeGet(STORE_NO) || '0', 10);
    if (isNaN(n) || n < 0) n = 0;
    return Math.max(n, sessionNo);
  }

  function nextNumber() {
    var n = lastNumber() + 1;
    sessionNo = n;
    storeSet(STORE_NO, n);
    return pad(n);
  }

  var current = null;      // الفاتورة المعروضة
  var currentKey = '';     // بصمة بياناتها

  function pad(n) { return String(n).padStart(3, '0'); }

  function collect() {
    var price = readNum('price');
    var warranty = readNum('warranty');
    var deviceEl = $('device');
    var device = deviceEl.value.trim();
    var alertEl = $('invAlert');

    alertEl.classList.remove('show', 'bad');
    alertEl.textContent = '';

    if (!device) {
      setFieldError('device', 'اكتب نوع الجهاز');
      alertEl.innerHTML = '<span class="tag">ناقص:</span> اكتب نوع الجهاز الأول.';
      alertEl.classList.add('show', 'bad');
      deviceEl.focus();
      return null;
    }
    setFieldError('device', '');

    if (price.bad || isNaN(price.value) || price.value <= 0) {
      setFieldError('price', price.bad ? 'الرقم مش مفهوم' : 'اكتب سعر الصيانة');
      alertEl.innerHTML = '<span class="tag">ناقص:</span> اكتب سعر الصيانة بالأرقام.';
      alertEl.classList.add('show', 'bad');
      $('price').focus();
      return null;
    }

    if (warranty.bad) {
      alertEl.innerHTML = '<span class="tag">راجع:</span> مدة الضمان لازم تكون عدد أيام.';
      alertEl.classList.add('show', 'bad');
      $('warranty').focus();
      return null;
    }

    var d = {
      name: $('cName').value.trim() || 'عميل نقدي',
      phone: $('cPhone').value.trim(),
      device: device,
      fault: $('fault').value.trim(),
      price: price.value,
      warranty: isNaN(warranty.value) ? 0 : Math.round(warranty.value)
    };
    d.key = [d.name, d.phone, d.device, d.fault, d.price, d.warranty].join('\u0001');
    return d;
  }

  function qrTexts(d) {
    var head = 'فاتورة صيانة ' + d.no + ' - ' + d.date;
    var who = d.name + (d.phone ? ' / ' + d.phone : '');
    var money1 = fmt(d.price) + ' ج.م' + (d.warranty > 0 ? ' / ضمان ' + d.warranty + ' يوم' : '');

    var full = [head, who, d.device, d.fault, money1].filter(Boolean).join('\n');
    var short = [head, who, d.device, money1].join('\n');
    var minimal = 'فاتورة ' + d.no + ' - ' + fmt(d.price) + ' ج.م';
    return [full, short, minimal];
  }

  function renderQr(d) {
    var box = $('qrBox');
    box.innerHTML = '';
    var texts = qrTexts(d);

    for (var i = 0; i < texts.length; i++) {
      try {
        box.appendChild(qrCanvas(makeQR(texts[i])));
        return true;
      } catch (e) { /* جرّب النص الأقصر */ }
    }

    var p = document.createElement('p');
    p.className = 'qr-fail';
    p.textContent = 'الكود مش قادر يستوعب النص كله. قصّر وصف العطل وجرّب تاني.';
    box.appendChild(p);
    return false;
  }

  function renderReceipt(d) {
    $('rNo').textContent = d.no;
    $('rDate').textContent = d.date;
    $('rName').textContent = d.name;
    $('rPhone').textContent = d.phone || '—';
    $('rDevice').textContent = d.device;
    $('rFault').textContent = d.fault || '—';
    $('rWarranty').textContent = d.warranty > 0 ? d.warranty + ' يوم' : 'بدون ضمان';
    $('rPrice').textContent = money(d.price);
    renderQr(d);
    $('receiptWrap').classList.add('show');
  }

  /* ---------------- تسجيل الفاتورة في المنصة ---------------- */

  function isoToday() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  // الصف اللي بيتحفظ في مجموعة الفواتير — نفس شكل فواتير المنصة
  function invoiceRow(d) {
    var itemName = d.device + (d.fault ? ' — ' + d.fault : '');
    return {
      number: d.no,
      date: isoToday(),
      client: d.name,
      customer: d.name,
      phone: d.phone,
      device: d.device,
      fault: d.fault,
      warranty: d.warranty,
      item: itemName,
      qty: 1,
      price: Number(d.price) || 0,
      total: Number(d.price) || 0,
      paid: true,
      source: 'أداة المحل',
      rows: [{ name: itemName, qty: 1, price: Number(d.price) || 0 }]
    };
  }

  var savedNos = {};   // أرقام اتسجلت في الجلسة دي

  function invoiceExists(no) {
    if (savedNos[no]) return true;
    try {
      if (!window.CoreData || !CoreData.invoices) return false;
      return CoreData.invoices().some(function (x) { return String(x.number || '') === String(no); });
    } catch (e) { return false; }
  }

  // ملاحظة صغيرة تحت الفاتورة: اتحفظت فين، أو ليه لأ
  function saveNote(msg, ok) {
    var box = $('invSaved');
    if (!box) {
      box = document.createElement('p');
      box.id = 'invSaved';
      box.setAttribute('role', 'status');
      box.setAttribute('aria-live', 'polite');
      box.className = 'no-print';
      box.style.cssText = 'max-width:720px;margin:10px auto 0;padding:10px 12px;border-radius:12px;font-weight:800;font-size:14px;line-height:1.7';
      var wrap = $('receiptWrap');
      if (wrap && wrap.parentElement) wrap.parentElement.insertBefore(box, wrap.nextSibling);
    }
    box.style.background = ok ? '#E8F5E9' : '#FDECEA';
    box.style.color = ok ? '#1B5E20' : '#B3261E';
    box.style.border = '1px solid ' + (ok ? '#A5D6A7' : '#F5C2C0');
    box.textContent = msg;
  }

  /* الحفظ بخطوتين: على الجهاز أول (سريع)، وبعدها على فواتير المنصة.
     مبنقولش «اتحفظت في المنصة» غير لما السيرفر يرد بنجاح — لأن الحفظ
     المحلي بينجح حتى لو السيرفر رافض أو الحصة خالصة. */
  function saveInvoice(d) {
    if (!window.CoreData || typeof CoreData.addInvoice !== 'function') {
      saveNote('الفاتورة متطبعش في المنصة: ملف البيانات مش متحمّل. اعمل تحديث للصفحة وجرّب تاني.', false);
      return null;
    }
    if (invoiceExists(d.no)) {
      saveNote('الفاتورة رقم ' + d.no + ' متسجلة في فواتير المنصة قبل كده — مش هتتكرر.', true);
      return null;
    }
    var row;
    try {
      row = CoreData.addInvoice(invoiceRow(d));
    } catch (e) {
      saveNote('مش قادر أحفظ الفاتورة على الجهاز: ' + ((e && e.message) || 'خطأ في التخزين') + '.', false);
      return null;
    }
    savedNos[d.no] = true;
    var head = 'رقم ' + row.number + ' · ' + money(row.total) + ' — ';
    var api = window.YC && window.YC.data;
    if (!api || typeof api.push !== 'function') {
      saveNote(head + 'اتحفظت على الجهاز بس، ومزامنة المنصة مش متحمّلة على الصفحة دي.', false);
      return row;
    }
    saveNote(head + 'بتتحفظ في فواتير المنصة…', true);
    api.push('invoices.v1', CoreData.invoices()).then(function (res) {
      if (res && res.ok) {
        saveNote(head + 'اتحفظت في فواتير المنصة.', true);
        return;
      }
      var st = (typeof api.status === 'function') ? api.status() : null;
      if (st && st.needsLogin) {
        saveNote(head + 'الفاتورة محفوظة على الجهاز، بس مش داخلة فواتير المنصة — محتاج تسجّل دخول (الزرار في الشريط الأحمر فوق).', false);
        return;
      }
      saveNote(head + 'الفاتورة محفوظة على الجهاز، ومش وصلت فواتير المنصة: ' + ((res && res.error) || 'السيرفر ما ردّش') + '. مش هتضيع — بترفع لوحدها أول ما الاتصال يرجع.', false);
    }).catch(function (e) {
      saveNote(head + 'الفاتورة محفوظة على الجهاز، ومش وصلت فواتير المنصة: ' + ((e && e.message) || 'خطأ في الشبكة') + '.', false);
    });
    return row;
  }

  $('invForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var d = collect();
    if (!d) return;

    // نفس البيانات = نفس الفاتورة، من غير ما نزوّد الرقم
    if (current && currentKey === d.key) {
      d.no = current.no;
      d.date = current.date;
    } else {
      d.no = nextNumber();
      d.date = todayArabic();
    }

    current = d;
    currentKey = d.key;
    renderReceipt(d);

    /* الفاتورة كاملة بتتحفظ في مجموعة الفواتير (نفس مصدر اللوحة)
       — قبل كده كان بيتحفظ رقم الفاتورة بس في العدّاد. */
    saveInvoice(d);

    $('invAlert').classList.remove('show', 'bad');
    $('invAlert').textContent = '';
    $('receiptWrap').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('receiptTitle').focus({ preventScroll: true });
    toast('الفاتورة جاهزة - رقم ' + d.no);
  });

  ['cName', 'cPhone', 'device', 'price', 'warranty'].forEach(function (id) {
    $(id).addEventListener('input', function () {
      if (id === 'device' || id === 'price' || id === 'warranty') setFieldError(id, '');
    });
  });

  $('printBtn').addEventListener('click', function () {
    if (!current) { toast('اعمل الفاتورة الأول'); return; }
    window.print();
  });

  /* ---------------- حفظ كصورة ---------------- */

  var FONT = '"Segoe UI",Tahoma,"Noto Kufi Arabic","Cairo",sans-serif';
  var INK = '#171614', INK2 = '#5C5A54', LINE = '#EBE4D2', YELLOW = '#FFC400', YELLOW_SOFT = '#FFF6D6';

  function font(size, weight) { return (weight || 600) + ' ' + size + 'px ' + FONT; }

  function wrapLines(ctx, text, maxW) {
    var words = String(text).split(/\s+/).filter(Boolean);
    var lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxW && line) {
        lines.push(line);
        line = words[i];
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  }

  function roundRect(ctx, x, y, w, h, r, fill) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function buildReceiptCanvas(d) {
    var W = 760, PAD = 40;
    var measure = document.createElement('canvas').getContext('2d');

    var rows = [
      ['العميل', d.name],
      ['التليفون', d.phone || '—'],
      ['الجهاز', d.device],
      ['العطل', d.fault || '—'],
      ['الضمان', d.warranty > 0 ? d.warranty + ' يوم' : 'بدون ضمان']
    ];

    var rowData = rows.map(function (r) {
      measure.font = font(15, 700);
      var labelW = measure.measureText(r[0]).width + 28;
      measure.font = font(16, 600);
      var lines = wrapLines(measure, r[1], W - PAD * 2 - labelW);
      return { label: r[0], lines: lines, labelW: labelW, h: lines.length * 26 + 20 };
    });

    var QR_SIZE = 196;
    var rowsH = rowData.reduce(function (a, r) { return a + r.h; }, 0);
    var H = PAD + 118 + rowsH + 90 + QR_SIZE + 40 + 70 + PAD;

    var DPR = Math.min(2, window.devicePixelRatio || 2);
    var canvas = document.createElement('canvas');
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    var ctx = canvas.getContext('2d');
    ctx.scale(DPR, DPR);
    ctx.textBaseline = 'alphabetic';

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = YELLOW;
    ctx.fillRect(0, 0, W, 10);

    var y = PAD + 6;
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.font = font(14, 800);
    ctx.fillStyle = INK2;
    ctx.fillText('أداة المحل', W - PAD, y + 12);
    ctx.font = font(28, 800);
    ctx.fillStyle = INK;
    ctx.fillText('فاتورة صيانة', W - PAD, y + 48);
    ctx.font = font(13.5, 600);
    ctx.fillStyle = INK2;
    ctx.fillText('رقم الفاتورة: ' + d.no + '   ·   ' + d.date, W - PAD, y + 76);

    y += 100;
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(PAD, y);
    ctx.lineTo(W - PAD, y);
    ctx.stroke();
    y += 14;

    rowData.forEach(function (r) {
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.font = font(15, 700);
      ctx.fillStyle = INK2;
      ctx.fillText(r.label, W - PAD, y + 20);

      ctx.font = font(16, 600);
      ctx.fillStyle = INK;
      var x = W - PAD - r.labelW;
      r.lines.forEach(function (ln, i) { ctx.fillText(ln, x, y + 20 + i * 26); });

      y += r.h;
      ctx.strokeStyle = '#F3EEDF';
      ctx.beginPath();
      ctx.moveTo(PAD, y - 8);
      ctx.lineTo(W - PAD, y - 8);
      ctx.stroke();
    });

    y += 10;
    var boxH = 66;
    roundRect(ctx, PAD, y, W - PAD * 2, boxH, 14, YELLOW_SOFT);
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.font = font(17, 800);
    ctx.fillStyle = INK;
    ctx.fillText('الإجمالي', W - PAD - 18, y + 42);
    ctx.textAlign = 'left';
    ctx.font = font(28, 800);
    ctx.fillStyle = INK;
    ctx.fillText(fmt(d.price) + ' ج.م', PAD + 18, y + 44);
    y += boxH + 26;

    var qr = null;
    var texts = qrTexts(d);
    for (var i = 0; i < texts.length && !qr; i++) {
      try { qr = makeQR(texts[i]); } catch (e) { qr = null; }
    }
    if (qr) {
      var count = qr.getModuleCount();
      var cell = QR_SIZE / (count + 4);
      var qx = (W - QR_SIZE) / 2, qy = y;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(qx, qy, QR_SIZE, QR_SIZE);
      ctx.fillStyle = INK;
      for (var r2 = 0; r2 < count; r2++) {
        for (var c = 0; c < count; c++) {
          if (qr.isDark(r2, c)) {
            ctx.fillRect(qx + (c + 2) * cell, qy + (r2 + 2) * cell, Math.ceil(cell), Math.ceil(cell));
          }
        }
      }
      y += QR_SIZE + 22;
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.font = font(12.5, 600);
      ctx.fillStyle = INK2;
      ctx.fillText('امسح الكود لبيانات الفاتورة', W / 2, y);
      y += 24;
    }

    ctx.strokeStyle = LINE;
    ctx.beginPath();
    ctx.moveTo(PAD, y);
    ctx.lineTo(W - PAD, y);
    ctx.stroke();
    y += 24;
    ctx.font = font(12.5, 600);
    ctx.fillStyle = '#8A877E';
    ctx.fillText('شكراً لتعاملكم معنا · الضمان لا يغطي الكسر أو دخول المياه', W / 2, y);

    return canvas;
  }

  $('saveImg').addEventListener('click', function () {
    if (!current) { toast('اعمل الفاتورة الأول'); return; }

    var canvas, blobName = 'فاتورة-' + current.no + '.png';
    try {
      canvas = buildReceiptCanvas(current);
    } catch (e) {
      toast('مش قدرنا نجهّز الصورة، جرّب الطباعة');
      return;
    }

    function download(url, revoke) {
      var a = document.createElement('a');
      a.href = url;
      a.download = blobName;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        if (a.parentNode) a.parentNode.removeChild(a);
        if (revoke) URL.revokeObjectURL(url);
      }, 1500);
      toast('تم حفظ الصورة: ' + blobName);
    }

    if (canvas.toBlob) {
      canvas.toBlob(function (blob) {
        if (!blob) { toast('مش قدرنا نجهّز الصورة، جرّب الطباعة'); return; }
        download(URL.createObjectURL(blob), true);
      }, 'image/png');
    } else {
      try { download(canvas.toDataURL('image/png'), false); }
      catch (e) { toast('مش قدرنا نجهّز الصورة، جرّب الطباعة'); }
    }
  });

  /* ---------------- العمل بدون إنترنت ---------------- */

  var swOK = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && swOK) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }

  /* ---------------- واجهة للاختبار ---------------- */

  window.ShopTool = {
    parseNum: parseNum,
    fmt: fmt,
    makeQR: makeQR,
    buildReceiptCanvas: buildReceiptCanvas,
    invoiceRow: invoiceRow,
    saveInvoice: saveInvoice,
    get current() { return current; }
  };

  qrReady();
  recalc();
})();
