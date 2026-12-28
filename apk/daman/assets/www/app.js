/* ضمان — جواز الجهاز
   Offline device-warranty passport: the record lives inside the QR itself. */
(function () {
  'use strict';

  var DB_KEY = 'daman.v1';
  var DEV_LABEL = { phone: 'موبايل', laptop: 'لابتوب', screen: 'شاشة', other: 'جهاز' };
  var SVG = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
  var DEV_ICON = {
    phone: '<svg ' + SVG + '><rect x="6.5" y="2.5" width="11" height="19" rx="2.6"/><path d="M10.6 18.4h2.8"/></svg>',
    laptop: '<svg ' + SVG + '><rect x="4" y="4.8" width="16" height="10.6" rx="1.6"/><path d="M2.4 18.6h19.2"/></svg>',
    screen: '<svg ' + SVG + '><rect x="2.6" y="4" width="18.8" height="12.4" rx="1.8"/><path d="M9 20.4h6M12 16.4v4"/></svg>',
    other: '<svg ' + SVG + '><path d="M3 7.6 12 3l9 4.6v8.8L12 21l-9-4.6z"/><path d="M3 7.6 12 12.2l9-4.6M12 12.2V21"/></svg>'
  };

  /* ---------------- storage ---------------- */
  var db = loadDB();
  function loadDB() {
    try {
      var raw = localStorage.getItem(DB_KEY);
      if (raw) {
        var d = JSON.parse(raw);
        if (d && d.shop && Array.isArray(d.items)) return d;
      }
    } catch (e) {}
    return { shop: { name: '', phone: '', pin: '', months: 6 }, items: [] };
  }
  var SAVE_FAIL = 'مش قادر أحفظ على الجهاز — التخزين مليان. خد نسخة احتياطية قبل ما تقفل.';
  function saveDB() {
    try { localStorage.setItem(DB_KEY, JSON.stringify(db)); return true; }
    catch (e) { return false; }
  }

  /* ---------------- dates ---------------- */
  function todayISO() { return isoOf(new Date()); }
  function isoOf(d) {
    var m = ('0' + (d.getMonth() + 1)).slice(-2), day = ('0' + d.getDate()).slice(-2);
    return d.getFullYear() + '-' + m + '-' + day;
  }
  function addMonths(iso, n) {
    var d = new Date(iso + 'T00:00:00');
    var day = d.getDate();
    d.setMonth(d.getMonth() + Number(n));
    if (d.getDate() < day) d.setDate(0);
    return isoOf(d);
  }
  function daysLeft(endISO) {
    var end = new Date(endISO + 'T23:59:59');
    return Math.ceil((end - new Date()) / 86400000);
  }
  function prettyShort(iso) {
    var d = new Date(iso + 'T00:00:00');
    var m = ('0' + (d.getMonth() + 1)).slice(-2), day = ('0' + d.getDate()).slice(-2);
    return day + '/' + m + '/' + d.getFullYear();
  }
  function pretty(iso) {
    var d = new Date(iso + 'T00:00:00');
    try { return d.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' }); }
    catch (e) { return iso; }
  }
  function endOf(it) { return it.end || addMonths(it.start, it.months); }
  function statusOf(it) {
    var d = daysLeft(endOf(it));
    if (d < 0) return 'expired';
    if (d <= 7) return 'soon';
    return 'active';
  }
  function statusBadge(it) {
    var s = statusOf(it);
    if (s === 'expired') return '<span class="badge expired">منتهي</span>';
    if (s === 'soon') return '<span class="badge soon">باقي ' + daysLeft(endOf(it)) + ' يوم</span>';
    return '<span class="badge">نشط</span>';
  }

  /* ---------------- codes & payload ---------------- */
  var ALPHA = 'ACDEFGHJKLMNPQRTUVWXY2345679';
  /* كود الضمان لازم مايتوقعش: بنستخدم crypto لو موجود، وMath.random كاحتياطي بس */
  function randInt(max) {
    try {
      if (window.crypto && window.crypto.getRandomValues) {
        var a = new Uint32Array(1);
        window.crypto.getRandomValues(a);
        return a[0] % max;
      }
    } catch (e) {}
    return Math.floor(Math.random() * max);
  }
  function rnd(n) {
    var s = '';
    for (var i = 0; i < n; i++) s += ALPHA.charAt(randInt(ALPHA.length));
    return s;
  }
  function newCode() {
    var c;
    do { c = rnd(4) + '-' + rnd(3); } while (db.items.some(function (i) { return i.code === c; }));
    return c;
  }
  function hashWith(pin, o) {
    return sha256((pin || '') + '|' + o.code + '|' + o.start + '|' + o.months + '|' + o.dev).slice(0, 16);
  }
  function hashFor(o) { return hashWith(db.shop.pin || '', o); }
  /* التحقق بيقبل الرقم السري الحالي وأي رقم سري قديم اتسجّل،
     عشان صاحب المحل لو غيّر الرقم السري الضمانات القديمة تفضل تتوثّق. */
  function hashMatches(it, h) {
    var pins = [db.shop.pin || ''].concat(db.shop.pins || []);
    for (var i = 0; i < pins.length; i++) if (hashWith(pins[i], it) === h) return true;
    return false;
  }
  function buildPayload(it) {
    return ['DMAN1', it.code, it.start.replace(/-/g, ''), it.months, it.dev,
      (db.shop.phone || '').replace(/\D/g, ''), (it.hash || hashFor(it))].join('|');
  }
  function parsePayload(txt) {
    if (!txt) return null;
    var p = String(txt).trim().split('|');
    if (p.length < 7 || p[0] !== 'DMAN1') return null;
    var s = p[2];
    if (!/^\d{8}$/.test(s)) return null;
    return {
      code: p[1], start: s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8),
      months: Number(p[3]), dev: p[4], shopPhone: p[5], hash: p[6], raw: txt
    };
  }

  /* ---------------- QR ---------------- */
  function drawQR(canvas, text, cssSize) {
    var qr = qrcode(0, 'M');
    qr.addData(text, 'Byte');
    qr.make();
    var n = qr.getModuleCount();
    var dpr = 2;
    var px = Math.round(cssSize * dpr);
    var margin = Math.round(px * 0.055);
    var cell = Math.floor((px - margin * 2) / n);
    var full = cell * n + margin * 2;
    canvas.width = full; canvas.height = full;
    canvas.style.width = (full / dpr) + 'px';
    canvas.style.height = (full / dpr) + 'px';
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, full, full);
    ctx.fillStyle = '#0B1220';
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (qr.isDark(r, c)) ctx.fillRect(margin + c * cell, margin + r * cell, cell, cell);
      }
    }
  }

  /* ---------------- ui helpers ---------------- */
  var $ = function (id) { return document.getElementById(id); };
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 2400);
  }
  function show(view) {
    var views = document.querySelectorAll('.view');
    for (var i = 0; i < views.length; i++) views[i].classList.toggle('active', views[i].id === 'view-' + view);
    var tabs = document.querySelectorAll('.tab');
    for (var j = 0; j < tabs.length; j++) tabs[j].classList.toggle('active', tabs[j].getAttribute('data-goto') === view);
    window.scrollTo(0, 0);
    if (view === 'home') renderHome();
    if (view === 'list') renderList();
    if (view === 'settings') fillSettings();
  }

  /* ---------------- render: home ---------------- */
  function renderHome() {
    var name = (db.shop.name || '').trim();
    $('shopNameTop').textContent = name || 'ضمان';
    $('heroShop').textContent = name || 'محل الصيانة';
    $('setupBanner').classList.toggle('hidden', !!name);
    var a = 0, s = 0, e = 0;
    db.items.forEach(function (it) {
      var st = statusOf(it);
      if (st === 'expired') e++;
      else { a++; if (st === 'soon') s++; }
    });
    $('statActive').textContent = a;
    $('statSoon').textContent = s;
    $('statDone').textContent = e;

    var sorted = db.items.slice().sort(function (x, y) { return x.start < y.start ? 1 : -1; });
    $('homeList').innerHTML = sorted.length
      ? sorted.slice(0, 4).map(itemRow).join('')
      : '<div class="empty">لسه مفيش ضمانات. اضغط «ضمان جديد» وابدأ.</div>';
  }

  function itemRow(it) {
    return '<div class="item" data-id="' + it.id + '">' +
      '<div class="item-ic">' + (DEV_ICON[it.dev] || DEV_ICON.other) + '</div>' +
      '<div class="item-main">' +
      '<div class="item-title">' + esc((it.brand + ' ' + it.model).trim()) + '</div>' +
      '<div class="item-sub">' + esc(it.customer || 'بدون اسم') + ' · ' + esc(it.code) + '</div>' +
      '</div><div class="item-end">' + statusBadge(it) +
      '<span class="item-date">لحد ' + prettyShort(endOf(it)) + '</span></div></div>';
  }

  /* ---------------- render: list ---------------- */
  var filter = 'all', searchTerm = '';
  function renderList() {
    var q = searchTerm.trim().toLowerCase();
    var items = db.items.filter(function (it) {
      var st = statusOf(it);
      if (filter === 'active' && st === 'expired') return false;
      if (filter === 'soon' && st !== 'soon') return false;
      if (filter === 'expired' && st !== 'expired') return false;
      if (!q) return true;
      var hay = (it.customer + ' ' + it.phone + ' ' + it.code + ' ' + it.brand + ' ' + it.model + ' ' + it.repair).toLowerCase();
      return hay.indexOf(q) !== -1;
    }).sort(function (x, y) { return endOf(x) < endOf(y) ? -1 : 1; });

    $('listCount').textContent = items.length + ' ضمان';
    $('fullList').innerHTML = items.length ? items.map(itemRow).join('')
      : '<div class="empty">مفيش نتايج مطابقة.</div>';
  }

  /* ---------------- create ---------------- */
  var formDev = 'phone', formMonths = 6;
  function createItem() {
    var brand = $('fBrand').value.trim(), model = $('fModel').value.trim();
    var customer = $('fCustomer').value.trim(), phone = $('fPhone').value.trim();
    var repair = $('fRepair').value.trim(), price = $('fPrice').value.trim();
    if (!brand && !model) { toast('اكتب الماركة أو الموديل'); $('fBrand').focus(); return; }
    if (!customer) { toast('اكتب اسم العميل'); $('fCustomer').focus(); return; }

    var it = {
      id: 'i' + Date.now().toString(36) + rnd(2),
      code: newCode(), dev: formDev, brand: brand, model: model,
      customer: customer, phone: phone, repair: repair, price: price,
      months: Number(formMonths), start: todayISO(), end: addMonths(todayISO(), formMonths),
      createdAt: new Date().toISOString()
    };
    it.hash = hashFor(it);
    db.items.push(it);
    saveDB();

    ['fBrand', 'fModel', 'fCustomer', 'fPhone', 'fRepair', 'fPrice'].forEach(function (k) { $(k).value = ''; });
    renderHome();
    openDetail(it.id, true);
  }

  /* ---------------- detail sheet ---------------- */
  function openDetail(id) {
    var it = db.items.filter(function (x) { return x.id === id; })[0];
    if (!it) return;
    var d = daysLeft(endOf(it));
    var st = statusOf(it);
    var html =
      '<div class="passport">' +
        '<div class="pp-head"><div class="pp-title">جواز الجهاز · ' + esc(db.shop.name || 'محل الصيانة') + '</div>' +
        '<div class="pp-code">' + esc(it.code) + '</div></div>' +
        '<div class="qr-box"><canvas id="qrCanvas"></canvas></div>' +
        '<div class="pp-rows">' +
          row('الجهاز', esc((it.brand + ' ' + it.model).trim()) || DEV_LABEL[it.dev]) +
          row('العميل', esc(it.customer) + (it.phone ? ' · ' + esc(it.phone) : '')) +
          (it.repair ? row('الإصلاح', esc(it.repair)) : '') +
          row('مدة الضمان', it.months + ' شهر') +
          row('من', pretty(it.start)) +
          row('لحد', pretty(endOf(it))) +
        '</div>' +
        '<div class="verify' + (st === 'expired' ? ' warn' : '') + '">' +
          (st === 'expired' ? 'الضمان انتهى' : 'الضمان ساري · باقي ' + d + ' يوم') +
        '</div>' +
      '</div>' +
      '<div class="pp-actions">' +
        '<button class="btn primary" id="btnShare">مشاركة الضمان</button>' +
        '<button class="btn share" id="btnWhats">واتساب للعميل</button>' +
        (it.phone ? '<button class="btn share" id="btnCall">اتصال بالعميل</button>' : '<button class="btn ghost" id="btnCopy">نسخ الكود</button>') +
        '<button class="btn danger" id="btnDelete">حذف</button>' +
      '</div>';

    $('sheetBody').innerHTML = html;
    $('sheetWrap').classList.remove('hidden');
    drawQR($('qrCanvas'), buildPayload(it), 210);

    $('btnShare').onclick = function () { sharePassport(it); };
    $('btnWhats').onclick = function () { whatsapp(it); };
    if ($('btnCall')) $('btnCall').onclick = function () { openLink('tel:' + it.phone.replace(/\s/g, '')); };
    if ($('btnCopy')) $('btnCopy').onclick = function () { copy(it.code); toast('تم نسخ الكود'); };
    $('btnDelete').onclick = function () {
      if (!confirm('تحذف ضمان ' + it.code + ' نهائيًا؟')) return;
      db.items = db.items.filter(function (x) { return x.id !== it.id; });
      var okDel = saveDB(); closeSheet(); renderHome(); renderList(); toast(okDel ? 'تم الحذف' : SAVE_FAIL);
    };
  }
  function row(k, v) { return '<div class="pp-row"><span class="k">' + k + '</span><span class="v">' + v + '</span></div>'; }
  function closeSheet() { $('sheetWrap').classList.add('hidden'); }

  /* ---------------- share ---------------- */
  function passportText(it) {
    return 'جواز ضمان — ' + (db.shop.name || 'محل الصيانة') + '\n' +
      'كود: ' + it.code + '\n' +
      'الجهاز: ' + (it.brand + ' ' + it.model).trim() + '\n' +
      (it.repair ? 'الإصلاح: ' + it.repair + '\n' : '') +
      'الضمان: ' + it.months + ' شهر\n' +
      'من ' + pretty(it.start) + ' لحد ' + pretty(endOf(it)) + '\n' +
      'للتحقق: افتح تطبيق «ضمان» وامسح الكود';
  }
  function sharePassport(it) {
    var txt = passportText(it);
    if (window.AndroidBridge && window.AndroidBridge.shareText) { window.AndroidBridge.shareText(txt); return; }
    if (navigator.share) { navigator.share({ text: txt }).catch(function () {}); return; }
    copy(txt); toast('تم نسخ نص الضمان');
  }
  function whatsapp(it) {
    var num = (it.phone || '').replace(/\D/g, '');
    if (num.indexOf('0') === 0) num = '20' + num.slice(1);
    openLink('https://wa.me/' + num + '?text=' + encodeURIComponent(passportText(it)));
  }
  function openLink(url) {
    if (window.AndroidBridge && window.AndroidBridge.openUrl) { window.AndroidBridge.openUrl(url); return; }
    window.location.href = url;
  }
  function copy(t) {
    if (window.AndroidBridge && window.AndroidBridge.copyText) {
      try { window.AndroidBridge.copyText(t); return; } catch (e) {}
    }
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t).catch(function () {}); return; }
    var ta = document.createElement('textarea');
    ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }

  /* ---------------- scan ---------------- */
  function openScan() { $('scanResult').innerHTML = ''; $('manualCode').value = ''; $('scanWrap').classList.remove('hidden'); }
  function closeScan() { $('scanWrap').classList.add('hidden'); }

  function decodeFile(file) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      var max = 1280;
      var w = img.naturalWidth, h = img.naturalHeight;
      var k = Math.min(1, max / Math.max(w, h));
      w = Math.round(w * k); h = Math.round(h * k);
      var cv = $('scanCanvas');
      cv.width = w; cv.height = h;
      var ctx = cv.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      var data = ctx.getImageData(0, 0, w, h);
      var res = null;
      try { res = jsQR(data.data, w, h, { inversionAttempts: 'attemptBoth' }); } catch (e) {}
      URL.revokeObjectURL(url);
      if (res && res.data) handleScanned(res.data);
      else $('scanResult').innerHTML = '<div class="verify bad">مقدرتش أقرا كود واضح في الصورة. جرّب تصوّر أقرب للكود، أو دخّل الكود يدوي.</div>';
    };
    img.onerror = function () { toast('مش قادر أفتح الصورة'); };
    img.src = url;
  }

  function lev(a, b) {
    var m = a.length, n = b.length, prev = [], cur = [], i, k;
    for (k = 0; k <= n; k++) prev[k] = k;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (k = 1; k <= n; k++) {
        cur[k] = Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
      }
      prev = cur.slice();
    }
    return prev[n];
  }

  function handleScanned(raw) {
    var p = parsePayload(raw);
    if (!p) { $('scanResult').innerHTML = '<div class="verify bad">الكود ده مش كود ضمان من التطبيق.</div>'; return; }
    var it = db.items.filter(function (x) { return x.code === p.code; })[0];
    var level = 'warn', msg = '', detail = p;
    if (!it) {
      var near = null;
      db.items.forEach(function (x) { if (!near && lev(x.code, p.code) <= 1) near = x; });
      if (near) {
        level = 'bad';
        msg = 'الكود متعدّل! قريب من كود موجود في الدفتر بس مش مطابق له.';
        detail = near;
      } else {
        msg = 'الكود مش موجود في دفتر المحل ده — البيانات المعروضة من الكود نفسه.';
      }
    } else if (!hashMatches(it, p.hash) || it.start !== p.start || Number(it.months) !== p.months) {
      level = 'bad';
      msg = 'الكود متعدّل! البيانات مش مطابقة للضمان اللي صدر من المحل.';
      detail = it;
    } else {
      level = 'ok';
      msg = 'موثّق — الكود صادر من المحل ومطابق للدفتر.';
      detail = it;
    }
    var end = addMonths(p.start, p.months);
    var left = daysLeft(end);
    $('scanResult').innerHTML =
      '<div class="verify ' + (level === 'ok' ? '' : level) + '">' + msg + '</div>' +
      '<div class="passport" style="margin-top:12px">' +
        '<div class="pp-head"><div class="pp-title">بيانات الكود</div><div class="pp-code">' + esc(p.code) + '</div></div>' +
        '<div class="pp-rows">' +
          ((detail.brand || detail.model) ? row('الجهاز', esc(((detail.brand || '') + ' ' + (detail.model || '')).trim())) : '') +
          (detail.customer ? row('العميل', esc(detail.customer)) : '') +
          row('مدة الضمان', p.months + ' شهر') +
          row('من', pretty(p.start)) +
          row('لحد', pretty(end)) +
          row('الحالة', left < 0 ? 'منتهي' : 'ساري · باقي ' + left + ' يوم') +
        '</div>' +
      '</div>';
  }

  /* ---------------- settings ---------------- */
  function fillSettings() {
    $('sName').value = db.shop.name || '';
    $('sPhone').value = db.shop.phone || '';
    $('sPin').value = db.shop.pin || '';
    $('sMonths').value = db.shop.months || 6;
  }
  function saveShop() {
    db.shop.name = $('sName').value.trim();
    db.shop.phone = $('sPhone').value.trim();
    var newPin = $('sPin').value.trim();
    if (db.shop.pin && newPin && newPin !== db.shop.pin) {
      db.shop.pins = (db.shop.pins || []).concat([db.shop.pin]).slice(-5);
    }
    db.shop.pin = newPin;
    db.shop.months = Number($('sMonths').value) || 6;
    var okSet = saveDB(); renderHome(); toast(okSet ? 'تم الحفظ' : SAVE_FAIL);
  }
  function exportData() {
    copy(JSON.stringify(db));
    $('backupHint').textContent = 'تم نسخ نسخة احتياطية (' + db.items.length + ' ضمان). الصقها في ملاحظة أو ابعتها لنفسك.';
    toast('تم نسخ البيانات');
  }
  function importData() {
    var txt = prompt('الصق نسخة البيانات هنا:');
    if (!txt) return;
    try {
      var d = JSON.parse(txt);
      if (!d || !d.shop || !Array.isArray(d.items)) throw 0;
      db = d; var okRes = saveDB(); renderHome(); renderList(); fillSettings();
      toast(okRes ? ('تم استرجاع ' + d.items.length + ' ضمان') : SAVE_FAIL);
    } catch (e) { toast('البيانات مش صحيحة'); }
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }


  /* ---------------- diagnostics ---------------- */
  function renderDiag() {
    var box = $('diagBox');
    var info = { android: '', sdk: '', model: '', abi: '', webview: '' };
    try {
      if (window.AndroidBridge && window.AndroidBridge.getDeviceInfo) {
        info = JSON.parse(window.AndroidBridge.getDeviceInfo());
      }
    } catch (e) {}
    if (!info.android) {
      info.android = 'متصفح (مش أندرويد)';
      info.model = navigator.userAgent.slice(0, 48);
      info.webview = '—';
    }
    var storeOk = false;
    try {
      localStorage.setItem('daman.diag', '1');
      storeOk = localStorage.getItem('daman.diag') === '1';
      localStorage.removeItem('daman.diag');
    } catch (e) { storeOk = false; }
    var qrOk = false;
    try { var q = qrcode(0, 'M'); q.addData('x', 'Byte'); q.make(); qrOk = q.getModuleCount() > 10; } catch (e) {}
    var scanOk = typeof jsQR === 'function';
    var rows = [
      ['أندرويد', info.android + (info.sdk ? ' (API ' + info.sdk + ')' : '')],
      ['الجهاز', info.model || '—'],
      ['المعمارية', info.abi || '—'],
      ['نسخة WebView', info.webview || '—'],
      ['التخزين', storeOk ? 'شغال' : 'مقفول', storeOk],
      ['توليد الكود (QR)', qrOk ? 'شغال' : 'مش شغال', qrOk],
      ['قراءة الكود', scanOk ? 'شغال' : 'مش شغال', scanOk],
      ['عدد الضمانات', String(db.items.length)],
      ['الشاشة', window.innerWidth + ' × ' + window.innerHeight]
    ];
    box.innerHTML = rows.map(function (r) {
      var cls = (r[2] === true) ? ' d-ok' : (r[2] === false ? ' d-bad' : '');
      return '<div class="d-row"><span class="d-k">' + r[0] + '</span><span class="d-v' + cls + '">' + esc(r[1]) + '</span></div>';
    }).join('');
    box.classList.remove('hidden');
  }

  /* ---------------- wiring ---------------- */
  document.addEventListener('click', function (e) {
    var g = e.target.closest('[data-goto]');
    if (g) { show(g.getAttribute('data-goto')); return; }
    var it = e.target.closest('.item[data-id]');
    if (it) { openDetail(it.getAttribute('data-id')); return; }
    if (e.target.id === 'sheetWrap') closeSheet();
    if (e.target.id === 'scanWrap') closeScan();
  });

  document.addEventListener('DOMContentLoaded', function () {
    $('btnScanTop').onclick = openScan;
    $('btnScanHome').onclick = openScan;
    $('btnCloseScan').onclick = closeScan;
    $('btnPickPhoto').onclick = function () { $('fileInput').click(); };
    $('fileInput').onchange = function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) decodeFile(f);
      e.target.value = '';
    };
    $('btnManual').onclick = function () {
      var v = $('manualCode').value.trim().toUpperCase();
      if (!v) return;
      var it = db.items.filter(function (x) { return x.code.toUpperCase() === v; })[0];
      if (it) handleScanned(buildPayload(it));
      else $('scanResult').innerHTML = '<div class="verify bad">مفيش ضمان بالكود ده في دفتر المحل.</div>';
    };
    $('btnCreate').onclick = createItem;
    $('btnSaveShop').onclick = saveShop;
    $('btnExport').onclick = exportData;
    $('btnImport').onclick = importData;
    $('btnDiag').onclick = renderDiag;

    $('deviceChips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-dev]'); if (!b) return;
      formDev = b.getAttribute('data-dev');
      Array.prototype.forEach.call(this.children, function (c) { c.classList.toggle('active', c === b); });
    });
    $('monthsChips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-months]'); if (!b) return;
      formMonths = Number(b.getAttribute('data-months'));
      Array.prototype.forEach.call(this.children, function (c) { c.classList.toggle('active', c === b); });
    });
    $('filterChips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-filter]'); if (!b) return;
      filter = b.getAttribute('data-filter');
      Array.prototype.forEach.call(this.children, function (c) { c.classList.toggle('active', c === b); });
      renderList();
    });
    $('searchInput').addEventListener('input', function () { searchTerm = this.value; renderList(); });

    show('home');
  });

  /* زر الرجوع في أندرويد: يقفل الشيت المفتوح الأول */
  window.__damanBack = function () {
    if (!$('scanWrap').classList.contains('hidden')) { closeScan(); return 1; }
    if (!$('sheetWrap').classList.contains('hidden')) { closeSheet(); return 1; }
    var active = document.querySelector('.view.active');
    if (active && active.id !== 'view-home') { show('home'); return 1; }
    return 0;
  };

  /* test hooks (used by the automated UI check) */
  window.__daman = {
    db: function () { return db; },
    seed: function (data) { db = data; saveDB(); renderHome(); renderList(); fillSettings(); },
    payload: function (it) { return buildPayload(it); },
    scan: function (raw) { handleScanned(raw); },
    show: show,
    openDetail: openDetail,
    diag: renderDiag
  };
})();
