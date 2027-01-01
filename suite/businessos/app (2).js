'use strict';
/* BusinessOS — نظام تشغيل الأعمال. يعمل بالكامل في المتصفح، البيانات في localStorage. */

const KEY = 'businessos.v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const uid = () => Math.random().toString(36).slice(2, 9);
const money = n => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const num = n => Number(n) || 0;
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const today = () => ymd(new Date());
const monthOf = d => (d || '').slice(0, 7);
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

let S = null;
let view = 'dash';
let search = '';

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && p.products) return p;
    }
  } catch (e) { /* بيانات تالفة: نبدأ من جديد */ }
  return seed();
}
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

function seed() {
  const P = (name, sku, cost, price, qty, reorder) => ({ id: uid(), name, sku, unit: 'قطعة', cost, price, qty, reorder });
  const products = [
    P('شاحن سريع 25 واط', 'CH-25', 85, 150, 34, 10),
    P('كيبل Type-C متر', 'CB-C1', 22, 45, 120, 30),
    P('سماعة بلوتوث', 'BT-A2', 190, 340, 12, 8),
    P('باور بانك 10000', 'PB-10', 260, 430, 6, 8),
    P('حافظة موبايل', 'CS-M1', 18, 40, 210, 40),
    P('ماوس لاسلكي', 'MS-W3', 95, 175, 21, 10),
    P('كيبورد عربي', 'KB-A1', 145, 260, 9, 6),
    P('راوتر واي فاي', 'RT-4G', 420, 690, 3, 5)
  ];
  const id = n => products[n].id;
  const customers = [
    { id: uid(), name: 'مؤسسة النور للتجارة', phone: '01001234567' },
    { id: uid(), name: 'مكتب الأمل', phone: '01112223344' },
    { id: uid(), name: 'أحمد سيد', phone: '01098765432' },
    { id: uid(), name: 'شركة رِواق', phone: '01555667788' }
  ];
  const suppliers = [
    { id: uid(), name: 'الموزع الرئيسي - القاهرة', phone: '0225551122' },
    { id: uid(), name: 'مستورد الإكسسوارات', phone: '0225553344' }
  ];
  const now = new Date();
  const sales = [];
  const expCats = ['إيجار', 'كهرباء ومياه', 'رواتب', 'مواصلات', 'أخرى'];
  const expenses = [];
  for (let back = 5; back >= 0; back--) {
    const base = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const ym = ymd(base).slice(0, 7);
    const maxDay = back === 0 ? now.getDate() : 28;
    const perMonth = 4 + Math.floor(Math.random() * 3);
    for (let i = 0; i < perMonth; i++) {
      const day = pad2(Math.min(1 + Math.floor(Math.random() * 26), maxDay));
      const items = [];
      const nItems = 1 + Math.floor(Math.random() * 3);
      for (let j = 0; j < nItems; j++) {
        const p = products[Math.floor(Math.random() * products.length)];
        if (items.some(x => x.productId === p.id)) continue;
        const qty = 1 + Math.floor(Math.random() * 4);
        items.push({ productId: p.id, qty, price: p.price, cost: p.cost });
      }
      if (!items.length) continue;
      const total = items.reduce((a, b) => a + b.qty * b.price, 0);
      sales.push({
        id: uid(), date: ym + '-' + day,
        customerId: Math.random() < 0.75 ? customers[Math.floor(Math.random() * customers.length)].id : '',
        items, total
      });
    }
    expenses.push({ id: uid(), date: ym + '-05', category: 'إيجار', amount: 3500, note: 'إيجار المحل' });
    expenses.push({ id: uid(), date: ym + '-12', category: 'كهرباء ومياه', amount: 380 + Math.floor(Math.random() * 220), note: '' });
    if (back < 3) expenses.push({ id: uid(), date: ym + '-20', category: 'مواصلات', amount: 250, note: 'توصيل طلبات' });
  }
  const purchases = [{
    id: uid(), date: ymd(new Date(now.getFullYear(), now.getMonth(), Math.min(3, now.getDate()))),
    supplierId: suppliers[0].id,
    items: [{ productId: id(0), qty: 20, cost: 85 }, { productId: id(1), qty: 60, cost: 22 }],
    total: 20 * 85 + 60 * 22
  }];
  return { products, customers, suppliers, sales, purchases, expenses, expCats, v: 1 };
}

/* ---------- computed ---------- */
const prod = pid => S.products.find(p => p.id === pid) || { name: 'صنف محذوف', cost: 0, price: 0 };
const custName = cid => (S.customers.find(c => c.id === cid) || {}).name || 'عميل نقدي';
const supName = sid => (S.suppliers.find(s => s.id === sid) || {}).name || '—';
const saleCost = s => s.items.reduce((a, b) => a + b.qty * (b.cost != null ? b.cost : prod(b.productId).cost), 0);

function monthStats(ym) {
  const rev = S.sales.filter(s => monthOf(s.date) === ym).reduce((a, s) => a + s.total, 0);
  const cogs = S.sales.filter(s => monthOf(s.date) === ym).reduce((a, s) => a + saleCost(s), 0);
  const exp = S.expenses.filter(e => monthOf(e.date) === ym).reduce((a, e) => a + num(e.amount), 0);
  return { rev, cogs, exp, gross: rev - cogs, net: rev - cogs - exp };
}
const invValue = () => S.products.reduce((a, p) => a + num(p.qty) * num(p.cost), 0);
const lowStock = () => S.products.filter(p => num(p.qty) <= num(p.reorder));

/* ---------- ui helpers ---------- */
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(t._h); t._h = setTimeout(() => { t.hidden = true; }, 2200);
}
function openModal(title, bodyHTML, onSubmit) {
  $('#modalTitle').textContent = title;
  const form = $('#modalForm');
  form.innerHTML = bodyHTML;
  $('#modal').hidden = false;
  form.onsubmit = e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    if (onSubmit(data, form) !== false) { $('#modal').hidden = true; }
  };
  const first = form.querySelector('input,select,textarea');
  if (first) setTimeout(() => first.focus(), 40);
}
function closeModal() { $('#modal').hidden = true; }
function opts(list, sel, valKey = 'id', labKey = 'name') {
  return list.map(x => `<option value="${x[valKey]}" ${String(x[valKey]) === String(sel) ? 'selected' : ''}>${x[labKey]}</option>`).join('');
}
function download(name, text, type = 'text/plain') {
  const b = new Blob(['\ufeff' + text], { type: type + ';charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
function csv(rows) {
  return rows.map(r => r.map(c => {
    const v = c == null ? '' : String(c);
    return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }).join(',')).join('\n');
}

/* ---------- views ---------- */
function setView(v) {
  view = v; search = '';
  $$('.nitem').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  const titles = { dash: 'لوحة التحكم', sales: 'المبيعات', purchases: 'المشتريات', products: 'المنتجات والمخزون', parties: 'العملاء والموردون', expenses: 'المصروفات', reports: 'التقارير' };
  $('#pageTitle').textContent = titles[v];
  $('#btnQuick').style.display = (v === 'sales' || v === 'dash') ? '' : 'none';
  $('#side') && $('#side').classList.remove('open');
  document.querySelector('.side').classList.remove('open');
  render();
}
function render() {
  const el = $('#view');
  if (view === 'dash') el.innerHTML = viewDash();
  else if (view === 'sales') el.innerHTML = viewSales();
  else if (view === 'purchases') el.innerHTML = viewPurchases();
  else if (view === 'products') el.innerHTML = viewProducts();
  else if (view === 'parties') el.innerHTML = viewParties();
  else if (view === 'expenses') el.innerHTML = viewExpenses();
  else if (view === 'reports') el.innerHTML = viewReports();
  window.scrollTo({ top: 0 });
}

function viewDash() {
  const ym = today().slice(0, 7);
  const m = monthStats(ym);
  const lows = lowStock();
  const recent = [...S.sales].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  return `
  <div class="grid kpis">
    <div class="card kpi"><div class="lab">إيرادات الشهر</div><div class="val">${money(m.rev)}</div><div class="sub">ج.م · ${MONTHS[+ym.slice(5, 7) - 1]}</div></div>
    <div class="card kpi bad"><div class="lab">المصروفات</div><div class="val">${money(m.exp)}</div><div class="sub">ج.م هذا الشهر</div></div>
    <div class="card kpi ${m.net >= 0 ? 'good' : 'bad'}"><div class="lab">صافي الربح</div><div class="val">${money(m.net)}</div><div class="sub">بعد التكلفة والمصروفات</div></div>
    <div class="card kpi"><div class="lab">قيمة المخزون</div><div class="val">${money(invValue())}</div><div class="sub">${S.products.length} صنف</div></div>
    <div class="card kpi ${lows.length ? 'warn' : 'good'}"><div class="lab">أصناف تحت حد الطلب</div><div class="val">${lows.length}</div><div class="sub">${lows.length ? 'تحتاج شراء' : 'المخزون سليم'}</div></div>
  </div>

  <h2 class="sec">الإيرادات مقابل المصروفات — 6 شهور</h2>
  <div class="card">
    ${chart6()}
    <div class="legend"><span><i class="dot" style="background:var(--ink)"></i>إيرادات</span><span><i class="dot" style="background:var(--tan)"></i>مصروفات</span></div>
  </div>

  <div class="row2" style="margin-top:14px">
    <div>
      <h2 class="sec">أحدث المبيعات</h2>
      <div class="card" style="padding:6px 12px">
        <table>
          <thead><tr><th>التاريخ</th><th>العميل</th><th>الأصناف</th><th>الإجمالي</th></tr></thead>
          <tbody>${recent.length ? recent.map(s => `<tr><td>${s.date}</td><td>${custName(s.customerId)}</td><td>${s.items.length}</td><td>${money(s.total)}</td></tr>`).join('') : '<tr><td colspan="4" class="empty">لا توجد مبيعات بعد</td></tr>'}</tbody>
        </table>
      </div>
    </div>
    <div>
      <h2 class="sec">نواقص المخزون</h2>
      <div class="card" style="padding:6px 12px">
        <table>
          <thead><tr><th>الصنف</th><th>المتاح</th><th>حد الطلب</th></tr></thead>
          <tbody>${lows.length ? lows.map(p => `<tr><td>${p.name}</td><td><span class="pill ${num(p.qty) === 0 ? 'out' : 'low'}">${p.qty}</span></td><td>${p.reorder}</td></tr>`).join('') : '<tr><td colspan="3" class="empty">كل الأصناف فوق حد الطلب</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  </div>`;
}

function chart6() {
  const now = new Date();
  const cols = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const ym = d.toISOString().slice(0, 7);
    cols.push({ ym, label: MONTHS[d.getMonth()], ...monthStats(ym) });
  }
  const max = Math.max(1, ...cols.map(c => Math.max(c.rev, c.exp)));
  return `<div class="bars">${cols.map(c => `
    <div class="bcol" title="${c.label}: إيرادات ${money(c.rev)} · مصروفات ${money(c.exp)}">
      <div class="bwrap">
        <div class="bar" style="height:${Math.round(c.rev / max * 100)}%"></div>
        <div class="bar exp" style="height:${Math.round(c.exp / max * 100)}%"></div>
      </div>
      <div class="blab">${c.label}</div>
    </div>`).join('')}</div>`;
}

function viewSales() {
  const rows = [...S.sales].sort((a, b) => b.date.localeCompare(a.date))
    .filter(s => !search || custName(s.customerId).includes(search) || s.date.includes(search));
  return `
  <div class="toolbar">
    <input type="search" id="q" placeholder="بحث بالعميل أو التاريخ" value="${search}">
    <button class="btn primary" data-act="newSale">+ فاتورة بيع</button>
    <div class="sp"></div>
    <button class="btn sm" data-act="csvSales">تصدير CSV</button>
  </div>
  <div class="card" style="padding:6px 12px" class="scrollx">
    <table>
      <thead><tr><th>التاريخ</th><th>العميل</th><th>عدد الأصناف</th><th>الإجمالي</th><th>الربح</th><th></th></tr></thead>
      <tbody>${rows.length ? rows.map(s => `<tr>
        <td>${s.date}</td><td>${custName(s.customerId)}</td><td>${s.items.length}</td>
        <td>${money(s.total)}</td><td style="color:var(--acc)">${money(s.total - saleCost(s))}</td>
        <td><button class="btn sm" data-act="delSale" data-id="${s.id}">حذف</button></td>
      </tr>`).join('') : '<tr><td colspan="6" class="empty">لا توجد فواتير بيع</td></tr>'}</tbody>
    </table>
  </div>`;
}

function viewPurchases() {
  const rows = [...S.purchases].sort((a, b) => b.date.localeCompare(a.date));
  return `
  <div class="toolbar">
    <button class="btn primary" data-act="newPurchase">+ فاتورة شراء</button>
    <div class="sp"></div>
    <button class="btn sm" data-act="csvPurch">تصدير CSV</button>
  </div>
  <div class="card" style="padding:6px 12px">
    <table>
      <thead><tr><th>التاريخ</th><th>المورد</th><th>الأصناف</th><th>الإجمالي</th><th></th></tr></thead>
      <tbody>${rows.length ? rows.map(p => `<tr>
        <td>${p.date}</td><td>${supName(p.supplierId)}</td><td>${p.items.length}</td><td>${money(p.total)}</td>
        <td><button class="btn sm" data-act="delPurchase" data-id="${p.id}">حذف</button></td>
      </tr>`).join('') : '<tr><td colspan="5" class="empty">لا توجد فواتير شراء</td></tr>'}</tbody>
    </table>
  </div>`;
}

function viewProducts() {
  const rows = S.products.filter(p => !search || p.name.includes(search) || (p.sku || '').toLowerCase().includes(search.toLowerCase()));
  return `
  <div class="toolbar">
    <input type="search" id="q" placeholder="بحث بالصنف أو الكود" value="${search}">
    <button class="btn primary" data-act="newProduct">+ صنف جديد</button>
    <div class="sp"></div>
    <button class="btn sm" data-act="csvProducts">تصدير CSV</button>
  </div>
  <div class="card" style="padding:6px 12px">
    <table>
      <thead><tr><th>الصنف</th><th>الكود</th><th>التكلفة</th><th>البيع</th><th>المتاح</th><th>حد الطلب</th><th></th></tr></thead>
      <tbody>${rows.length ? rows.map(p => {
        const st = num(p.qty) === 0 ? 'out' : (num(p.qty) <= num(p.reorder) ? 'low' : 'ok');
        const lbl = st === 'out' ? 'نفد' : st === 'low' ? 'منخفض' : 'متاح';
        return `<tr>
          <td>${p.name}</td><td style="color:var(--mut)">${p.sku || '—'}</td>
          <td>${money(p.cost)}</td><td>${money(p.price)}</td>
          <td><span class="pill ${st}">${p.qty}</span></td><td>${p.reorder}</td>
          <td style="white-space:nowrap">
            <button class="btn sm" data-act="editProduct" data-id="${p.id}">تعديل</button>
            <button class="btn sm danger" data-act="delProduct" data-id="${p.id}">حذف</button>
          </td></tr>`;
      }).join('') : '<tr><td colspan="7" class="empty">لا توجد أصناف</td></tr>'}</tbody>
    </table>
  </div>`;
}

function viewParties() {
  const q = search;
  const cs = S.customers.filter(c => !q || c.name.includes(q) || (c.phone || '').includes(q));
  const ss = S.suppliers.filter(s => !q || s.name.includes(q) || (s.phone || '').includes(q));
  const spend = id => S.sales.filter(s => s.customerId === id).reduce((a, s) => a + s.total, 0);
  return `
  <div class="toolbar">
    <input type="search" id="q" placeholder="بحث بالاسم أو التليفون" value="${search}">
    <button class="btn primary" data-act="newCustomer">+ عميل</button>
    <button class="btn" data-act="newSupplier">+ مورد</button>
  </div>
  <div class="row2">
    <div>
      <h2 class="sec">العملاء (${S.customers.length})</h2>
      <div class="card" style="padding:6px 12px">
        <table><thead><tr><th>الاسم</th><th>التليفون</th><th>إجمالي الشراء</th><th></th></tr></thead>
        <tbody>${cs.length ? cs.map(c => `<tr><td>${c.name}</td><td>${c.phone || '—'}</td><td>${money(spend(c.id))}</td>
          <td><button class="btn sm danger" data-act="delCustomer" data-id="${c.id}">حذف</button></td></tr>`).join('') : '<tr><td colspan="4" class="empty">لا يوجد عملاء</td></tr>'}</tbody></table>
      </div>
    </div>
    <div>
      <h2 class="sec">الموردون (${S.suppliers.length})</h2>
      <div class="card" style="padding:6px 12px">
        <table><thead><tr><th>الاسم</th><th>التليفون</th><th></th></tr></thead>
        <tbody>${ss.length ? ss.map(s => `<tr><td>${s.name}</td><td>${s.phone || '—'}</td>
          <td><button class="btn sm danger" data-act="delSupplier" data-id="${s.id}">حذف</button></td></tr>`).join('') : '<tr><td colspan="3" class="empty">لا يوجد موردون</td></tr>'}</tbody></table>
      </div>
    </div>
  </div>`;
}

function viewExpenses() {
  const rows = [...S.expenses].sort((a, b) => b.date.localeCompare(a.date)).filter(e => !search || (e.category || '').includes(search));
  const total = rows.reduce((a, e) => a + num(e.amount), 0);
  return `
  <div class="toolbar">
    <input type="search" id="q" placeholder="بحث بالبند" value="${search}">
    <button class="btn primary" data-act="newExpense">+ مصروف</button>
    <div class="sp"></div>
    <span class="pill">الإجمالي ${money(total)} ج.م</span>
    <button class="btn sm" data-act="csvExp">تصدير CSV</button>
  </div>
  <div class="card" style="padding:6px 12px">
    <table><thead><tr><th>التاريخ</th><th>البند</th><th>المبلغ</th><th>ملاحظة</th><th></th></tr></thead>
    <tbody>${rows.length ? rows.map(e => `<tr><td>${e.date}</td><td>${e.category}</td><td>${money(e.amount)}</td><td style="color:var(--mut)">${e.note || '—'}</td>
      <td><button class="btn sm danger" data-act="delExpense" data-id="${e.id}">حذف</button></td></tr>`).join('') : '<tr><td colspan="5" class="empty">لا توجد مصروفات</td></tr>'}</tbody></table>
  </div>`;
}

function viewReports() {
  const ym = today().slice(0, 7);
  const m = monthStats(ym);
  const byProduct = {};
  S.sales.forEach(s => s.items.forEach(it => {
    const p = prod(it.productId);
    byProduct[p.name] = byProduct[p.name] || { qty: 0, rev: 0 };
    byProduct[p.name].qty += it.qty;
    byProduct[p.name].rev += it.qty * it.price;
  }));
  const top = Object.entries(byProduct).sort((a, b) => b[1].rev - a[1].rev).slice(0, 6);
  const cat = {};
  S.expenses.filter(e => monthOf(e.date) === ym).forEach(e => { cat[e.category] = (cat[e.category] || 0) + num(e.amount); });
  return `
  <h2 class="sec">قائمة الأرباح والخسائر — ${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}</h2>
  <div class="card">
    <table>
      <tbody>
        <tr><td>إيرادات المبيعات</td><td style="text-align:left">${money(m.rev)}</td></tr>
        <tr><td>تكلفة البضاعة المباعة</td><td style="text-align:left">− ${money(m.cogs)}</td></tr>
        <tr><td><b>ربح إجمالي</b></td><td style="text-align:left"><b>${money(m.gross)}</b></td></tr>
        <tr><td>مصروفات تشغيل</td><td style="text-align:left">− ${money(m.exp)}</td></tr>
        <tr><td><b>صافي الربح</b></td><td style="text-align:left"><b style="color:${m.net >= 0 ? 'var(--acc)' : 'var(--danger)'}">${money(m.net)}</b></td></tr>
      </tbody>
    </table>
  </div>
  <div class="row2" style="margin-top:14px">
    <div>
      <h2 class="sec">أعلى الأصناف إيرادًا (كل الفترات)</h2>
      <div class="card" style="padding:6px 12px">
        <table><thead><tr><th>الصنف</th><th>الكمية المبيعة</th><th>الإيراد</th></tr></thead>
        <tbody>${top.length ? top.map(([n, v]) => `<tr><td>${n}</td><td>${v.qty}</td><td>${money(v.rev)}</td></tr>`).join('') : '<tr><td colspan="3" class="empty">لا توجد مبيعات</td></tr>'}</tbody></table>
      </div>
    </div>
    <div>
      <h2 class="sec">المصروفات حسب البند — هذا الشهر</h2>
      <div class="card" style="padding:6px 12px">
        <table><tbody>${Object.keys(cat).length ? Object.entries(cat).map(([k, v]) => `<tr><td>${k}</td><td style="text-align:left">${money(v)}</td></tr>`).join('') : '<tr><td class="empty">لا توجد مصروفات هذا الشهر</td></tr>'}</tbody></table>
      </div>
    </div>
  </div>`;
}

/* ---------- forms ---------- */
function saleForm() {
  const rowsHTML = () => `<div class="irow">
      <select name="pid">${opts(S.products, '', 'id', 'name')}</select>
      <input type="number" name="qty" value="1" min="1" step="1">
      <input type="number" name="price" placeholder="السعر" step="0.01">
      <button type="button" class="btn sm" data-act="rmRow">×</button>
    </div>`;
  const body = `
    <div class="f2">
      <div class="field"><label>التاريخ</label><input type="date" name="date" value="${today()}" required></div>
      <div class="field"><label>العميل</label><select name="customerId"><option value="">عميل نقدي</option>${opts(S.customers, '')}</select></div>
    </div>
    <div class="field"><label>الأصناف</label><div class="items" id="items">${rowsHTML()}</div>
      <button type="button" class="btn sm" data-act="addRow" style="align-self:flex-start">+ سطر</button></div>
    <div class="tot"><span>الإجمالي</span><span id="totVal">0</span></div>
    <div class="formfoot"><button class="btn primary" type="submit">حفظ الفاتورة</button></div>`;
  openModal('فاتورة بيع جديدة', body, (d, form) => {
    const items = [];
    $$('#items .irow', form).forEach(r => {
      const pid = r.querySelector('[name=pid]').value;
      const qty = num(r.querySelector('[name=qty]').value);
      const pr = r.querySelector('[name=price]').value;
      const p = S.products.find(x => x.id === pid);
      if (!p || qty <= 0) return;
      const price = pr === '' ? num(p.price) : num(pr);
      items.push({ productId: pid, qty, price, cost: num(p.cost) });
    });
    if (!items.length) { toast('أضف صنفًا واحدًا على الأقل'); return false; }
    const total = items.reduce((a, b) => a + b.qty * b.price, 0);
    S.sales.push({ id: uid(), date: d.date, customerId: d.customerId, items, total });
    items.forEach(it => { const p = S.products.find(x => x.id === it.productId); if (p) p.qty = num(p.qty) - it.qty; });
    save(); render(); toast('تم حفظ الفاتورة وخصم المخزون');
  });
  const recalc = () => {
    let t = 0;
    $$('#items .irow', $('#modalForm')).forEach(r => {
      const pid = r.querySelector('[name=pid]').value;
      const q = num(r.querySelector('[name=qty]').value);
      const prIn = r.querySelector('[name=price]');
      const p = S.products.find(x => x.id === pid);
      if (prIn.value === '' && p) prIn.value = p.price;
      t += q * num(prIn.value || (p ? p.price : 0));
    });
    $('#totVal').textContent = money(t) + ' ج.م';
  };
  setTimeout(recalc, 50);
}

function purchaseForm() {
  const rowsHTML = () => `<div class="irow">
      <select name="pid">${opts(S.products, '', 'id', 'name')}</select>
      <input type="number" name="qty" value="1" min="1" step="1">
      <input type="number" name="cost" placeholder="التكلفة" step="0.01">
      <button type="button" class="btn sm" data-act="rmRow">×</button>
    </div>`;
  const body = `
    <div class="f2">
      <div class="field"><label>التاريخ</label><input type="date" name="date" value="${today()}" required></div>
      <div class="field"><label>المورد</label><select name="supplierId">${opts(S.suppliers, '')}</select></div>
    </div>
    <div class="field"><label>الأصناف</label><div class="items" id="items">${rowsHTML()}</div>
      <button type="button" class="btn sm" data-act="addRow" style="align-self:flex-start">+ سطر</button></div>
    <div class="formfoot"><button class="btn primary" type="submit">حفظ الشراء</button></div>`;
  openModal('فاتورة شراء جديدة', body, (d, form) => {
    const items = [];
    $$('#items .irow', form).forEach(r => {
      const pid = r.querySelector('[name=pid]').value;
      const qty = num(r.querySelector('[name=qty]').value);
      const p = S.products.find(x => x.id === pid);
      if (!p || qty <= 0) return;
      const costIn = r.querySelector('[name=cost]').value;
      const cost = costIn === '' ? num(p.cost) : num(costIn);
      items.push({ productId: pid, qty, cost });
    });
    if (!items.length) { toast('أضف صنفًا واحدًا على الأقل'); return false; }
    const total = items.reduce((a, b) => a + b.qty * b.cost, 0);
    S.purchases.push({ id: uid(), date: d.date, supplierId: d.supplierId, items, total });
    items.forEach(it => {
      const p = S.products.find(x => x.id === it.productId);
      if (p) { p.qty = num(p.qty) + it.qty; p.cost = it.cost; }
    });
    save(); render(); toast('تم حفظ الشراء وإضافة المخزون');
  });
}

function productForm(p) {
  const body = `
    <div class="field"><label>اسم الصنف</label><input name="name" value="${p ? p.name : ''}" required></div>
    <div class="f2">
      <div class="field"><label>الكود</label><input name="sku" value="${p ? (p.sku || '') : ''}"></div>
      <div class="field"><label>الوحدة</label><input name="unit" value="${p ? p.unit : 'قطعة'}"></div>
    </div>
    <div class="f2">
      <div class="field"><label>سعر التكلفة</label><input type="number" step="0.01" name="cost" value="${p ? p.cost : ''}" required></div>
      <div class="field"><label>سعر البيع</label><input type="number" step="0.01" name="price" value="${p ? p.price : ''}" required></div>
    </div>
    <div class="f2">
      <div class="field"><label>الكمية المتاحة</label><input type="number" step="1" name="qty" value="${p ? p.qty : 0}" required></div>
      <div class="field"><label>حد إعادة الطلب</label><input type="number" step="1" name="reorder" value="${p ? p.reorder : 5}" required></div>
    </div>
    <div class="formfoot"><button class="btn primary" type="submit">حفظ</button></div>`;
  openModal(p ? 'تعديل صنف' : 'صنف جديد', body, d => {
    if (p) {
      Object.assign(p, { name: d.name, sku: d.sku, unit: d.unit, cost: num(d.cost), price: num(d.price), qty: num(d.qty), reorder: num(d.reorder) });
    } else {
      S.products.push({ id: uid(), name: d.name, sku: d.sku, unit: d.unit || 'قطعة', cost: num(d.cost), price: num(d.price), qty: num(d.qty), reorder: num(d.reorder) });
    }
    save(); render(); toast('تم الحفظ');
  });
}

function expenseForm() {
  const body = `
    <div class="f2">
      <div class="field"><label>التاريخ</label><input type="date" name="date" value="${today()}" required></div>
      <div class="field"><label>المبلغ</label><input type="number" step="0.01" name="amount" required></div>
    </div>
    <div class="field"><label>البند</label><input name="category" list="cats" required placeholder="إيجار، رواتب...">
      <datalist id="cats">${S.expCats.map(c => `<option value="${c}">`).join('')}</datalist></div>
    <div class="field"><label>ملاحظة</label><input name="note"></div>
    <div class="formfoot"><button class="btn primary" type="submit">حفظ</button></div>`;
  openModal('مصروف جديد', body, d => {
    S.expenses.push({ id: uid(), date: d.date, category: d.category, amount: num(d.amount), note: d.note || '' });
    save(); render(); toast('تم تسجيل المصروف');
  });
}

function partyForm(kind) {
  const body = `
    <div class="field"><label>الاسم</label><input name="name" required></div>
    <div class="field"><label>التليفون</label><input name="phone"></div>
    <div class="formfoot"><button class="btn primary" type="submit">حفظ</button></div>`;
  openModal(kind === 'customer' ? 'عميل جديد' : 'مورد جديد', body, d => {
    const arr = kind === 'customer' ? S.customers : S.suppliers;
    arr.push({ id: uid(), name: d.name, phone: d.phone || '' });
    save(); render(); toast('تم الحفظ');
  });
}

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const nav = e.target.closest('.nitem');
  if (nav) { setView(nav.dataset.view); return; }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act, id = b.dataset.id;
  if (act === 'newSale') saleForm();
  else if (act === 'newPurchase') purchaseForm();
  else if (act === 'newProduct') productForm(null);
  else if (act === 'editProduct') productForm(S.products.find(p => p.id === id));
  else if (act === 'delProduct') {
    if (!confirm('حذف الصنف؟ الفواتير القديمة هتفضل موجودة.')) return;
    S.products = S.products.filter(p => p.id !== id); save(); render(); toast('تم حذف الصنف');
  } else if (act === 'delSale') {
    if (!confirm('حذف الفاتورة وإرجاع الكميات للمخزون؟')) return;
    const s = S.sales.find(x => x.id === id);
    s.items.forEach(it => { const p = S.products.find(x => x.id === it.productId); if (p) p.qty = num(p.qty) + it.qty; });
    S.sales = S.sales.filter(x => x.id !== id); save(); render(); toast('تم حذف الفاتورة');
  } else if (act === 'delPurchase') {
    if (!confirm('حذف فاتورة الشراء وخصم الكميات من المخزون؟')) return;
    const p0 = S.purchases.find(x => x.id === id);
    p0.items.forEach(it => { const p = S.products.find(x => x.id === it.productId); if (p) p.qty = num(p.qty) - it.qty; });
    S.purchases = S.purchases.filter(x => x.id !== id); save(); render(); toast('تم حذف فاتورة الشراء');
  } else if (act === 'newExpense') expenseForm();
  else if (act === 'delExpense') { S.expenses = S.expenses.filter(x => x.id !== id); save(); render(); toast('تم الحذف'); }
  else if (act === 'newCustomer') partyForm('customer');
  else if (act === 'newSupplier') partyForm('supplier');
  else if (act === 'delCustomer') {
    if (!confirm('حذف العميل؟')) return;
    S.customers = S.customers.filter(c => c.id !== id); save(); render(); toast('تم الحذف');
  } else if (act === 'delSupplier') {
    if (!confirm('حذف المورد؟')) return;
    S.suppliers = S.suppliers.filter(s => s.id !== id); save(); render(); toast('تم الحذف');
  } else if (act === 'addRow') {
    const box = $('#items');
    if (box) box.insertAdjacentHTML('beforeend', box.firstElementChild.outerHTML.replace(/value="\d+"/, 'value="1"'));
  } else if (act === 'rmRow') {
    const row = b.closest('.irow'); const box = row.parentElement;
    if (box.children.length > 1) row.remove(); else toast('لازم سطر واحد على الأقل');
  } else if (act === 'csvSales') {
    const rows = [['التاريخ', 'العميل', 'الإجمالي', 'التكلفة', 'الربح']];
    S.sales.forEach(s => rows.push([s.date, custName(s.customerId), s.total, saleCost(s), s.total - saleCost(s)]));
    download('sales.csv', csv(rows), 'text/csv');
  } else if (act === 'csvProducts') {
    const rows = [['الصنف', 'الكود', 'التكلفة', 'البيع', 'المتاح', 'حد الطلب', 'قيمة المخزون']];
    S.products.forEach(p => rows.push([p.name, p.sku, p.cost, p.price, p.qty, p.reorder, num(p.qty) * num(p.cost)]));
    download('products.csv', csv(rows), 'text/csv');
  } else if (act === 'csvExp') {
    const rows = [['التاريخ', 'البند', 'المبلغ', 'ملاحظة']];
    S.expenses.forEach(x => rows.push([x.date, x.category, x.amount, x.note]));
    download('expenses.csv', csv(rows), 'text/csv');
  } else if (act === 'csvPurch') {
    const rows = [['التاريخ', 'المورد', 'الإجمالي']];
    S.purchases.forEach(p => rows.push([p.date, supName(p.supplierId), p.total]));
    download('purchases.csv', csv(rows), 'text/csv');
  }
});

document.addEventListener('input', e => {
  if (e.target.id === 'q') {
    search = e.target.value.trim();
    const pos = e.target.selectionStart;
    render();
    const q = $('#q'); if (q) { q.focus(); q.setSelectionRange(pos, pos); }
  }
  if (e.target.closest('#items')) {
    let t = 0;
    $$('#items .irow').forEach(r => {
      const pid = r.querySelector('[name=pid]').value;
      const p = S.products.find(x => x.id === pid);
      const prIn = r.querySelector('[name=price]');
      if (prIn && prIn.value === '' && p && e.target.name === 'pid') prIn.value = p.price;
      const q = num(r.querySelector('[name=qty]').value);
      t += q * num((prIn && prIn.value) || (p ? p.price : 0));
    });
    const tv = $('#totVal'); if (tv) tv.textContent = money(t) + ' ج.م';
  }
});

$('#modalClose').addEventListener('click', closeModal);
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
$('#btnQuick').addEventListener('click', () => saleForm());
$('#btnMenu').addEventListener('click', () => document.querySelector('.side').classList.toggle('open'));
$('#btnBackup').addEventListener('click', () => download('businessos-backup-' + today() + '.json', JSON.stringify(S, null, 2), 'application/json'));
$('#btnRestore').addEventListener('click', () => $('#fileRestore').click());
$('#fileRestore').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const data = JSON.parse(r.result);
      if (!data.products) throw new Error('ملف غير صالح');
      S = data; save(); render(); toast('تم استعادة النسخة الاحتياطية');
    } catch (err) { toast('الملف غير صالح'); }
  };
  r.readAsText(f);
  e.target.value = '';
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

S = load();
save();
setView('dash');
