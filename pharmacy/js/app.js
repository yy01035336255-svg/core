/* app.js — هيكل الموقع والتنقل + شاشات الأصناف والمخزون والموردين.
   بينادي على PH.store للبيانات، وعلى PH.sales وPH.reports للشاشتين بتاعتهم.
   لا يعرّف منطق بيع أو تقارير، إلا بديل مؤقت لو ملف صاحبه لسه مش موجود. */
(function (global) {
  'use strict';
  var PH = global.PH = global.PH || {};
  var VERSION = '2.0';

  /* ---------- أدوات الواجهة ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function money(v) { return num(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function dateFmt(iso) {
    if (!iso) return '—';
    var d = new Date(String(iso).length <= 10 ? iso + 'T00:00:00' : iso);
    if (isNaN(d)) return '—';
    return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
  }
  function icon(n) { return '<svg><use href="#i-' + n + '"/></svg>'; }
  function toast(msg, kind) {
    var box = document.getElementById('toasts');
    var el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.innerHTML = icon(kind === 'err' ? 'alert' : 'check') + '<span>' + esc(msg) + '</span>';
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, 3600);
  }
  function modal(html, wide) {
    var wrap = document.getElementById('modalWrap');
    var m = document.getElementById('modal');
    m.className = 'modal' + (wide ? ' wide' : '');
    m.innerHTML = html;
    wrap.hidden = false;
    m.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', closeModal); });
    var f = m.querySelector('input,select,textarea');
    if (f) setTimeout(function () { f.focus(); }, 40);
    return m;
  }
  function closeModal() {
    document.getElementById('modalWrap').hidden = true;
    document.getElementById('modal').innerHTML = '';
  }
  /* دايلوج تأكيد جوه الشاشة — مش confirm() بتاع المتصفح.
     confirm() بيتقفل لوحده في الأتوميشن وبيتقفل بصندوق المتصفح على الموبايل. */
  function askConfirm(message, okLabel) {
    return new Promise(function (resolve) {
      var wrap = document.createElement('div');
      wrap.id = 'ph-confirm-modal';
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      wrap.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px';
      wrap.innerHTML = '<div style="background:#fff;color:var(--ink, #1c1c1c);border-radius:16px;max-width:380px;width:100%;padding:18px;box-shadow:0 18px 50px rgba(0,0,0,.25);font-family:inherit">' +
        '<h3 style="margin:0 0 8px;font-size:1rem">تأكيد</h3>' +
        '<p style="margin:0 0 14px;font-size:.86rem;line-height:1.7;color:var(--ink, #1c1c1c)"></p>' +
        '<div style="display:flex;gap:8px"><button type="button" data-yes style="background:#111;color:#fff;border:0;border-radius:10px;padding:9px 16px;font:inherit;font-weight:800;cursor:pointer"></button>' +
        '<button type="button" data-no style="background:#fff;color:var(--ink, #1c1c1c);border:1px solid #d8dcd9;border-radius:10px;padding:9px 16px;font:inherit;font-weight:700;cursor:pointer">إلغاء</button></div></div>';
      wrap.querySelector('p').textContent = message;
      var yes = wrap.querySelector('[data-yes]');
      yes.textContent = okLabel || 'تأكيد';
      function done(v) {
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
        resolve(v);
      }
      yes.addEventListener('click', function () { done(true); });
      wrap.querySelector('[data-no]').addEventListener('click', function () { done(false); });
      wrap.addEventListener('click', function (e) { if (e.target === wrap) done(false); });
      document.addEventListener('keydown', function esc(ev) {
        if (ev.key === 'Escape') { document.removeEventListener('keydown', esc); done(false); }
      });
      document.body.appendChild(wrap);
      try { yes.focus(); } catch (err) {}
    });
  }

  function emptyRow(cols, text) {
    return '<tr><td colspan="' + cols + '"><div class="empty">' + esc(text || 'لا توجد بيانات') + '</div></td></tr>';
  }
  PH.ui = { esc: esc, num: num, money: money, date: dateFmt, icon: icon, toast: toast, modal: modal, closeModal: closeModal, emptyRow: emptyRow };
  PH.version = VERSION;

  /* ---------- بديل مؤقت للبيانات (يُلغى تلقائيًا لو store.js موجود) ---------- */
  var KEY = 'pharmacy.v2';
  function fallbackStore() {
    var state = read();
    function read() {
      try { return JSON.parse(localStorage.getItem(KEY) || 'null') || { items: [], suppliers: [], sales: [] }; }
      catch (e) { return { items: [], suppliers: [], sales: [] }; }
    }
    function write() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('تعذر الحفظ المحلي', 'err'); } }
    function id(p) { return p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
    var listeners = [];
    function fire() { listeners.forEach(function (cb) { try { cb(state.items); } catch (e) {} }); }
    return {
      __fallback: true,
      init: function () { return state; },
      listItems: function () { return state.items.slice(); },
      saveItem: function (it) {
        var copy = Object.assign({}, it);
        if (copy.id) {
          var i = state.items.findIndex(function (x) { return x.id === copy.id; });
          if (i > -1) state.items[i] = Object.assign(state.items[i], copy);
          else state.items.push(copy);
        } else { copy.id = id('it'); state.items.push(copy); }
        write(); fire(); return copy;
      },
      deleteItem: function (itemId) {
        state.items = state.items.filter(function (x) { return x.id !== itemId; });
        write(); fire();
      },
      adjustStock: function (itemId, delta) {
        var it = state.items.find(function (x) { return x.id === itemId; });
        if (!it) return null;
        it.qty = Math.round((num(it.qty) + num(delta)) * 100) / 100;
        write(); fire(); return it;
      },
      listSuppliers: function () { return state.suppliers.slice(); },
      saveSupplier: function (s) {
        var copy = Object.assign({}, s);
        if (copy.id) {
          var i = state.suppliers.findIndex(function (x) { return x.id === copy.id; });
          if (i > -1) state.suppliers[i] = Object.assign(state.suppliers[i], copy); else state.suppliers.push(copy);
        } else { copy.id = id('sup'); state.suppliers.push(copy); }
        write(); return copy;
      },
      deleteSupplier: function (sid) {
        state.suppliers = state.suppliers.filter(function (x) { return x.id !== sid; });
        write();
      },
      addSale: function (sale) {
        var s = Object.assign({}, sale, { id: sale.id || id('sale'), at: sale.at || new Date().toISOString() });
        (s.lines || []).forEach(function (l) {
          var it = state.items.find(function (x) { return x.id === l.itemId; });
          if (it) it.qty = Math.round((num(it.qty) - num(l.qty)) * 100) / 100;
        });
        state.sales.push(s);
        write(); fire(); return s;
      },
      listSales: function (fromISO, toISO) {
        return state.sales.filter(function (s) {
          var d = String(s.at || '').slice(0, 10);
          return (!fromISO || d >= fromISO) && (!toISO || d <= toISO);
        }).sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
      },
      onItems: function (cb) { listeners.push(cb); return function () { listeners = listeners.filter(function (x) { return x !== cb; }); }; }
    };
  }
  if (!PH.store) PH.store = fallbackStore();

  function call(fn) {
    var args = Array.prototype.slice.call(arguments, 1);
    try { return Promise.resolve(fn.apply(PH.store, args)); }
    catch (e) { return Promise.reject(e); }
  }
  function storeFn(name) {
    if (typeof PH.store[name] !== 'function') return function () { return Promise.resolve([]); };
    return PH.store[name];
  }

  /* ---------- ذاكرة عرض ---------- */
  var cache = { items: [], suppliers: [] };
  function loadAll() {
    return Promise.all([
      call(storeFn('listItems')),
      call(storeFn('listSuppliers')),
      call(storeFn('listSales'), '', '')
    ]).then(function (r) {
      cache.items = r[0] || [];
      cache.suppliers = r[1] || [];
      cache.salesCount = (r[2] || []).length;
      return cache;
    });
  }
  function supplierName(sid) {
    var s = cache.suppliers.find(function (x) { return x.id === sid; });
    return s ? s.name : '—';
  }
  function daysUntil(d) {
    if (!d) return null;
    var t = new Date(String(d) + 'T00:00:00');
    if (isNaN(t)) return null;
    var now = new Date(); now.setHours(0, 0, 0, 0);
    return Math.round((t - now) / 86400000);
  }

  /* ---------- شاشة الأصناف ---------- */
  var itemsFilter = { q: '' };

  function expiryCell(it) {
    var d = daysUntil(it.expiry);
    if (d === null) return '<span class="pill muted">—</span>';
    if (d < 0) return '<span class="pill danger">منتهي</span>';
    if (d <= 30) return '<span class="pill danger">' + d + ' يوم</span>';
    if (d <= 90) return '<span class="pill warn">' + d + ' يوم</span>';
    return '<span class="pill ok">' + dateFmt(it.expiry) + '</span>';
  }
  function qtyCell(it) {
    var low = num(it.minQty) > 0 && num(it.qty) <= num(it.minQty);
    return '<span class="pill ' + (num(it.qty) <= 0 ? 'danger' : low ? 'warn' : 'ok') + '">' + num(it.qty) + '</span>';
  }
  function filteredItems() {
    var q = itemsFilter.q.trim().toLowerCase();
    if (!q) return cache.items;
    return cache.items.filter(function (i) {
      return String(i.name || '').toLowerCase().indexOf(q) > -1 || String(i.barcode || '').indexOf(q) > -1;
    });
  }
  function itemsTable() {
    var list = filteredItems();
    if (!list.length) {
      return '<div class="table-wrap"><table><tbody>' + emptyRow(8, itemsFilter.q ? 'لا يوجد صنف مطابق' : 'لا توجد أصناف بعد — اضغط «إضافة صنف»') + '</tbody></table></div>';
    }
    return '<div class="table-wrap"><table><thead><tr><th>الصنف</th><th>الباركود</th><th>سعر الشراء</th><th>سعر البيع</th><th>الكمية</th><th>الحد الأدنى</th><th>الانتهاء</th><th>المورد</th><th></th></tr></thead><tbody>' +
      list.map(function (it) {
        return '<tr data-id="' + esc(it.id) + '">' +
          '<td><strong>' + esc(it.name) + '</strong>' + (it.unit ? '<div style="font-size:.75rem;color:var(--muted, #5a5850)">' + esc(it.unit) + '</div>' : '') + '</td>' +
          '<td class="mono">' + (it.barcode ? esc(it.barcode) : '—') + '</td>' +
          '<td class="num">' + money(it.buyPrice) + '</td>' +
          '<td class="num"><strong>' + money(it.sellPrice) + '</strong></td>' +
          '<td>' + qtyCell(it) + '</td>' +
          '<td class="num">' + num(it.minQty) + '</td>' +
          '<td>' + expiryCell(it) + '</td>' +
          '<td>' + esc(supplierName(it.supplierId)) + '</td>' +
          '<td><div class="row-actions">' +
          '<button data-edit title="تعديل">' + icon('pencil') + '</button>' +
          '<button data-del title="حذف">' + icon('trash') + '</button>' +
          '</div></td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function itemForm(it) {
    it = it || {};
    var supOpts = cache.suppliers.map(function (s) {
      return '<option value="' + esc(s.id) + '"' + (it.supplierId === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>';
    }).join('');
    return '<div class="modal-head"><h2>' + (it.id ? 'تعديل صنف' : 'إضافة صنف') + '</h2>' +
      '<button class="icon-btn" data-close aria-label="إغلاق">' + icon('close') + '</button></div>' +
      '<form id="itemForm">' +
      '<div class="field"><label>اسم الصنف *</label><input name="name" required value="' + esc(it.name || '') + '"></div>' +
      '<div class="form-row">' +
      '<div class="field"><label>الباركود</label><input name="barcode" value="' + esc(it.barcode || '') + '"></div>' +
      '<div class="field"><label>الوحدة</label><input name="unit" value="' + esc(it.unit || 'علبة') + '"></div></div>' +
      '<div class="form-row">' +
      '<div class="field"><label>سعر الشراء</label><input name="buyPrice" type="number" step="0.01" min="0" value="' + (it.buyPrice != null ? it.buyPrice : '') + '"></div>' +
      '<div class="field"><label>سعر البيع *</label><input name="sellPrice" type="number" step="0.01" min="0" required value="' + (it.sellPrice != null ? it.sellPrice : '') + '"></div></div>' +
      '<div class="form-row">' +
      '<div class="field"><label>الكمية</label><input name="qty" type="number" step="1" min="0" value="' + (it.qty != null ? it.qty : 0) + '"></div>' +
      '<div class="field"><label>الحد الأدنى</label><input name="minQty" type="number" step="1" min="0" value="' + (it.minQty != null ? it.minQty : 5) + '"></div></div>' +
      '<div class="form-row">' +
      '<div class="field"><label>تاريخ الانتهاء</label><input name="expiry" type="date" value="' + esc(it.expiry || '') + '"></div>' +
      '<div class="field"><label>المورد</label><select name="supplierId"><option value="">— بدون —</option>' + supOpts + '</select></div></div>' +
      '<div class="modal-foot"><button class="btn primary" type="submit">' + icon('check') + 'حفظ</button>' +
      '<button class="btn" type="button" data-close>إلغاء</button></div></form>';
  }

  function openItemForm(it) {
    var m = modal(itemForm(it));
    m.querySelector('#itemForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target;
      var data = {
        id: it && it.id ? it.id : '',
        name: f.elements.name.value.trim(),
        barcode: f.elements.barcode.value.trim(),
        unit: f.elements.unit.value.trim() || 'علبة',
        buyPrice: num(f.elements.buyPrice.value),
        sellPrice: num(f.elements.sellPrice.value),
        qty: num(f.elements.qty.value),
        minQty: num(f.elements.minQty.value),
        expiry: f.elements.expiry.value || '',
        supplierId: f.elements.supplierId.value || ''
      };
      if (!data.name) { toast('اسم الصنف مطلوب', 'err'); return; }
      call(storeFn('saveItem'), data).then(function () {
        closeModal();
        toast(it && it.id ? 'تم تعديل الصنف' : 'تمت إضافة الصنف');
        render();
      }).catch(function (err) { toast('تعذر الحفظ: ' + (err && err.message || err), 'err'); });
    });
  }

  function renderItems(view) {
    view.innerHTML =
      '<div class="page-head"><div class="grow"><h1>الأصناف</h1>' +
      '<p>عدد الأصناف: ' + cache.items.length + ' — باركود، سعر شراء وبيع، كمية، حد أدنى، تاريخ انتهاء، مورد.</p></div>' +
      '<div class="head-actions"><button class="btn primary" id="addItem">' + icon('plus') + 'إضافة صنف</button></div></div>' +
      '<div class="toolbar"><div class="search">' + icon('search') +
      '<input id="q" placeholder="ابحث بالاسم أو الباركود" value="' + esc(itemsFilter.q) + '"></div></div>' +
      '<div id="itemsTable">' + itemsTable() + '</div>';

    view.querySelector('#addItem').addEventListener('click', function () { openItemForm(null); });
    var q = view.querySelector('#q');
    q.addEventListener('input', function () {
      itemsFilter.q = q.value;
      view.querySelector('#itemsTable').innerHTML = itemsTable();
      bindItems(view);
    });
    bindItems(view);
  }

  function bindItems(view) {
    view.querySelectorAll('#itemsTable tbody tr[data-id]').forEach(function (tr) {
      var id = tr.getAttribute('data-id');
      var it = cache.items.find(function (x) { return x.id === id; });
      if (!it) return;
      var e = tr.querySelector('[data-edit]');
      var d = tr.querySelector('[data-del]');
      if (e) e.addEventListener('click', function () { openItemForm(it); });
      if (d) d.addEventListener('click', async function () {
        if (!(await askConfirm('حذف «' + it.name + '» من قائمة الأصناف؟', 'احذف'))) return;
        call(storeFn('deleteItem'), it.id).then(function () { toast('تم حذف الصنف'); render(); });
      });
    });
  }

  /* ---------- شاشة المخزون ---------- */
  function renderInventory(view) {
    var low = [], near = [], expired = [];
    cache.items.forEach(function (it) {
      if (num(it.minQty) > 0 && num(it.qty) <= num(it.minQty)) low.push(it);
      var d = daysUntil(it.expiry);
      if (d !== null) { if (d < 0) expired.push(it); else if (d <= 90) near.push(it); }
    });
    var value = cache.items.reduce(function (s, i) { return s + num(i.qty) * num(i.buyPrice); }, 0);
    var units = cache.items.reduce(function (s, i) { return s + num(i.qty); }, 0);

    function rows(list, kind) {
      if (!list.length) return emptyRow(4, 'لا شيء هنا الآن');
      return list.map(function (it) {
        var d = daysUntil(it.expiry);
        var state = kind === 'low'
          ? '<span class="pill warn">' + num(it.qty) + ' / الحد ' + num(it.minQty) + '</span>'
          : '<span class="pill ' + (d < 0 ? 'danger' : 'warn') + '">' + (d < 0 ? 'منتهي' : d + ' يوم') + '</span>';
        return '<tr><td><strong>' + esc(it.name) + '</strong></td><td class="mono">' + (it.barcode ? esc(it.barcode) : '—') + '</td>' +
          '<td>' + state + '</td><td class="num">' + money(it.buyPrice) + '</td></tr>';
      }).join('');
    }

    view.innerHTML =
      '<div class="page-head"><div class="grow"><h1>المخزون</h1><p>تنبيهات النقص وتواريخ الانتهاء وقيمة المخزون.</p></div></div>' +
      '<div class="grid k4" style="margin-bottom:16px">' +
      '<div class="card kpi"><div class="label">' + icon('box') + 'قيمة المخزون</div><div class="value">' + money(value) + '</div><div class="sub">' + cache.items.length + ' صنف</div></div>' +
      '<div class="card kpi"><div class="label">' + icon('layers') + 'إجمالي الوحدات</div><div class="value">' + units + '</div></div>' +
      '<div class="card kpi warn"><div class="label">' + icon('alert') + 'تحت الحد الأدنى</div><div class="value">' + low.length + '</div></div>' +
      '<div class="card kpi alert"><div class="label">' + icon('alert') + 'قرب الانتهاء / منتهي</div><div class="value">' + (near.length + expired.length) + '</div></div>' +
      '</div>' +
      '<div class="sub-tabs"><button class="active" data-tab="low">تحت الحد (' + low.length + ')</button>' +
      '<button data-tab="near">قرب الانتهاء (' + near.length + ')</button>' +
      '<button data-tab="exp">منتهي (' + expired.length + ')</button></div>' +
      '<div class="table-wrap"><table><thead><tr><th>الصنف</th><th>الباركود</th><th>الحالة</th><th>سعر الشراء</th></tr></thead>' +
      '<tbody id="invBody">' + rows(low, 'low') + '</tbody></table></div>';

    view.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        view.querySelectorAll('[data-tab]').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        var k = b.getAttribute('data-tab');
        var list = k === 'low' ? low : k === 'near' ? near : expired;
        view.querySelector('#invBody').innerHTML = rows(list, k === 'low' ? 'low' : 'exp');
      });
    });
  }

  /* ---------- شاشة الموردين ---------- */
  function supplierForm(s) {
    s = s || {};
    return '<div class="modal-head"><h2>' + (s.id ? 'تعديل مورد' : 'إضافة مورد') + '</h2>' +
      '<button class="icon-btn" data-close aria-label="إغلاق">' + icon('close') + '</button></div>' +
      '<form id="supForm">' +
      '<div class="field"><label>اسم المورد *</label><input name="name" required value="' + esc(s.name || '') + '"></div>' +
      '<div class="form-row"><div class="field"><label>الهاتف</label><input name="phone" value="' + esc(s.phone || '') + '"></div>' +
      '<div class="field"><label>العنوان</label><input name="address" value="' + esc(s.address || '') + '"></div></div>' +
      '<div class="modal-foot"><button class="btn primary" type="submit">' + icon('check') + 'حفظ</button>' +
      '<button class="btn" type="button" data-close>إلغاء</button></div></form>';
  }

  function openSupplierForm(s) {
    var m = modal(supplierForm(s));
    m.querySelector('#supForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target;
      var data = {
        id: s && s.id ? s.id : '',
        name: f.elements.name.value.trim(),
        phone: f.elements.phone.value.trim(),
        address: f.elements.address.value.trim()
      };
      if (!data.name) { toast('اسم المورد مطلوب', 'err'); return; }
      call(storeFn('saveSupplier'), data).then(function () { closeModal(); toast('تم حفظ المورد'); render(); });
    });
  }

  function renderSuppliers(view) {
    var rows = cache.suppliers.length ? cache.suppliers.map(function (s) {
      var count = cache.items.filter(function (i) { return i.supplierId === s.id; }).length;
      return '<tr data-id="' + esc(s.id) + '"><td><strong>' + esc(s.name) + '</strong></td>' +
        '<td class="mono">' + (s.phone ? esc(s.phone) : '—') + '</td><td>' + (s.address ? esc(s.address) : '—') + '</td>' +
        '<td class="num">' + count + '</td>' +
        '<td><div class="row-actions"><button data-edit title="تعديل">' + icon('pencil') + '</button>' +
        '<button data-del title="حذف">' + icon('trash') + '</button></div></td></tr>';
    }).join('') : emptyRow(5, 'لا يوجد موردون بعد');

    view.innerHTML =
      '<div class="page-head"><div class="grow"><h1>الموردين</h1><p>بيانات الموردين وعدد الأصناف المرتبطة بكل مورد.</p></div>' +
      '<div class="head-actions"><button class="btn primary" id="addSup">' + icon('plus') + 'إضافة مورد</button></div></div>' +
      '<div class="table-wrap"><table><thead><tr><th>المورد</th><th>الهاتف</th><th>العنوان</th><th>عدد الأصناف</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';

    view.querySelector('#addSup').addEventListener('click', function () { openSupplierForm(null); });
    view.querySelectorAll('tbody tr[data-id]').forEach(function (tr) {
      var s = cache.suppliers.find(function (x) { return x.id === tr.getAttribute('data-id'); });
      if (!s) return;
      tr.querySelector('[data-edit]').addEventListener('click', function () { openSupplierForm(s); });
      tr.querySelector('[data-del]').addEventListener('click', async function () {
        if (!(await askConfirm('حذف المورد «' + s.name + '»؟', 'احذف'))) return;
        call(storeFn('deleteSupplier'), s.id).then(function () { toast('تم حذف المورد'); render(); });
      });
    });
  }

  /* ---------- مهلة: مفيش شاشة تحميل أبدية ---------- */
  var LOAD_TIMEOUT = 12000;
  function withTimeout(promise, ms, label) {
    return Promise.race([promise, new Promise(function (_, reject) {
      setTimeout(function () { reject(new Error(label || 'السيرفر ما ردّش في الوقت')); }, ms || LOAD_TIMEOUT);
    })]);
  }

  /* ---------- التوجيه ---------- */
  var ROUTES = ['items', 'pos', 'inventory', 'suppliers', 'reports'];
  function route() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    return ROUTES.indexOf(h) > -1 ? h : 'items';
  }

  function render() {
    var r = route();
    var view = document.getElementById('view');
    document.querySelectorAll('.sidebar a').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('data-nav') === r);
    });
    document.getElementById('sidebar').classList.remove('open');
    view.innerHTML = '<div class="loading">جارٍ التحميل...</div>';

    withTimeout(loadAll(), LOAD_TIMEOUT, 'تحميل بيانات الصيدلية').then(function () {
      refreshBadge();
      if (r === 'items') renderItems(view);
      else if (r === 'inventory') renderInventory(view);
      else if (r === 'suppliers') renderSuppliers(view);
      else if (r === 'pos') {
        if (PH.sales && typeof PH.sales.render === 'function') PH.sales.render(view);
        else { view.innerHTML = '<div class="page-head"><div class="grow"><h1>الكاشير</h1></div></div><div class="note warn">شاشة الكاشير (js/sales.js) لم تُسلَّم بعد — تُعرض هنا فور وصول الملف.</div>'; }
      } else if (r === 'reports') {
        if (PH.reports && typeof PH.reports.render === 'function') PH.reports.render(view);
        else { view.innerHTML = '<div class="page-head"><div class="grow"><h1>التقارير</h1></div></div><div class="note warn">شاشة التقارير (js/reports.js) لم تُسلَّم بعد — تُعرض هنا فور وصول الملف.</div>'; }
      }
    }).catch(function (err) {
      var cached = (cache.items && cache.items.length)
        ? '<p class="note">عندك ' + cache.items.length + ' صنف من آخر مرة — بس السيرفر ما ردّش دلوقتي.</p>'
        : '<p class="note">مفيش نسخة محلية محفوظة لسه.</p>';
      view.innerHTML = '<div class="note danger">تعذر تحميل البيانات: ' + esc(err && err.message || err) + '</div>' +
        cached + '<div class="row-actions"><button class="btn primary" type="button" id="retry-load">جرّب تاني</button></div>';
      var again = document.getElementById('retry-load');
      if (again) again.addEventListener('click', render);
    });
  }

  function refreshBadge() {
    var count = cache.items.filter(function (i) {
      var low = num(i.minQty) > 0 && num(i.qty) <= num(i.minQty);
      var d = daysUntil(i.expiry);
      return low || (d !== null && d <= 90);
    }).length;
    var b = document.getElementById('navAlerts');
    if (!b) return;
    b.hidden = count === 0;
    b.textContent = count;
    var sub = document.getElementById('brandSub');
    if (sub) sub.textContent = 'الأصناف: ' + cache.items.length + ' · الفواتير: ' + (cache.salesCount || '—');
  }

  function clock() {
    var el = document.getElementById('clock');
    if (!el) return;
    var d = new Date();
    el.textContent = d.toLocaleDateString('ar-EG', { weekday: 'long', day: '2-digit', month: '2-digit' }) +
      ' — ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function boot() {
    document.getElementById('menuBtn').addEventListener('click', function () {
      document.getElementById('sidebar').classList.toggle('open');
    });
    document.getElementById('reloadBtn').addEventListener('click', function () {
      call(storeFn('init')).then(function () { render(); toast('تم تحديث البيانات'); });
    });
    document.getElementById('modalWrap').addEventListener('click', function (e) {
      if (e.target.id === 'modalWrap') closeModal();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });
    window.addEventListener('hashchange', render);
    clock(); setInterval(clock, 30000);
    withTimeout(call(storeFn('init')), LOAD_TIMEOUT, 'تشغيل قاعدة الصيدلية').then(function () {
      if (typeof PH.store.onItems === 'function') {
        try { PH.store.onItems(function () { loadAll().then(refreshBadge); }); } catch (e) {}
      }
      render();
    }).catch(function () { render(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
