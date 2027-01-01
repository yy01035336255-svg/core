'use strict';
/* CommercePilot — منتجات وطلبات وربحية. البيانات في localStorage. */
const KEY = 'commercepilot.v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const uid = () => Math.random().toString(36).slice(2, 9);
const num = n => Number(n) || 0;
const money = n => (Math.round(num(n) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const today = () => ymd(new Date());
const dAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

let S = null, view = 'dash', q = '';

function load() {
  try { const r = localStorage.getItem(KEY); if (r) { const p = JSON.parse(r); if (p && p.products) return p; } } catch (e) {}
  return seed();
}
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

function seed() {
  const P = (name, sku, price, cost, stock, cat) => ({ id: uid(), name, sku, price, cost, stock, cat });
  const products = [
    P('تيشيرت قطن أوفرسايز', 'TS-01', 450, 210, 42, 'ملابس'),
    P('هودي شتوي', 'HD-02', 780, 390, 18, 'ملابس'),
    P('كاب شمس', 'CP-03', 220, 85, 60, 'إكسسوار'),
    P('شنطة لابتوب', 'BG-04', 950, 520, 12, 'شنط'),
    P('حزام جلد', 'BL-05', 380, 160, 4, 'إكسسوار'),
    P('جورب قطن (3 أزواج)', 'SK-06', 180, 70, 90, 'ملابس')
  ];
  const orders = [];
  const O = (no, days, customer, items, status, ship) => orders.push({
    id: uid(), no, date: dAgo(days), customer, status, shipCost: ship,
    items: items.map(([pi, qty]) => ({ productId: products[pi].id, qty, price: products[pi].price, cost: products[pi].cost }))
  });
  O('ORD-1001', 34, 'أحمد سيد', [[0, 2], [2, 1]], 'delivered', 60);
  O('ORD-1002', 30, 'منى إبراهيم', [[1, 1]], 'delivered', 60);
  O('ORD-1003', 27, 'كريم فؤاد', [[3, 1], [4, 1]], 'delivered', 75);
  O('ORD-1004', 24, 'نهى سمير', [[0, 1], [5, 2]], 'returned', 60);
  O('ORD-1005', 20, 'شركة سما', [[1, 2], [0, 1]], 'delivered', 90);
  O('ORD-1006', 16, 'سارة مصطفى', [[2, 3]], 'delivered', 55);
  O('ORD-1007', 12, 'محمود عبد الرحمن', [[3, 1]], 'shipped', 75);
  O('ORD-1008', 9, 'أحمد سيد', [[5, 3], [2, 1]], 'delivered', 55);
  O('ORD-1009', 6, 'مي حسن', [[1, 1], [3, 1]], 'shipped', 90);
  O('ORD-1010', 3, 'كريم فؤاد', [[0, 2]], 'new', 60);
  O('ORD-1011', 1, 'نهى سمير', [[4, 2], [2, 1]], 'new', 60);
  return { products, orders, v: 1 };
}

/* ---------- computed ---------- */
const prod = id => S.products.find(p => p.id === id) || { name: 'منتج محذوف', cost: 0, price: 0 };
const oRev = o => o.items.reduce((a, it) => a + num(it.qty) * num(it.price), 0);
const oCost = o => o.items.reduce((a, it) => a + num(it.qty) * num(it.cost), 0) + num(o.shipCost);
const oProfit = o => oRev(o) - oCost(o);
const valid = o => o.status !== 'returned';
const revenue = () => S.orders.filter(valid).reduce((a, o) => a + oRev(o), 0);
const profit = () => S.orders.filter(valid).reduce((a, o) => a + oProfit(o), 0);
const returned = () => S.orders.filter(o => o.status === 'returned');
const aov = () => { const v = S.orders.filter(valid); return v.length ? revenue() / v.length : 0; };
const lowStock = () => S.products.filter(p => num(p.stock) <= 5);
const stPill = s => s === 'delivered' ? '<span class="pill ok">تم التسليم</span>' : s === 'shipped' ? '<span class="pill low">تم الشحن</span>' : s === 'returned' ? '<span class="pill out">مرتجع</span>' : '<span class="pill">جديد</span>';
function perProduct() {
  const m = {};
  S.orders.filter(valid).forEach(o => o.items.forEach(it => {
    const p = prod(it.productId);
    m[p.id] = m[p.id] || { name: p.name, qty: 0, rev: 0, cost: 0 };
    m[p.id].qty += num(it.qty);
    m[p.id].rev += num(it.qty) * num(it.price);
    m[p.id].cost += num(it.qty) * num(it.cost);
  }));
  return Object.values(m).map(x => ({ ...x, profit: x.rev - x.cost, margin: x.rev ? Math.round((x.rev - x.cost) / x.rev * 100) : 0 })).sort((a, b) => b.profit - a.profit);
}

function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(t._h); t._h = setTimeout(() => t.hidden = true, 2200); }
function download(name, text, type) {
  const b = new Blob(['\ufeff' + text], { type: (type || 'text/plain') + ';charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1200);
}
function csv(rows) { return rows.map(r => r.map(c => { const v = c == null ? '' : String(c); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',')).join('\n'); }
function openModal(title, html, onSubmit) {
  $('#modalTitle').textContent = title;
  const f = $('#modalForm'); f.innerHTML = html; $('#modal').hidden = false;
  f.onsubmit = e => { e.preventDefault(); const d = Object.fromEntries(new FormData(f).entries()); if (onSubmit(d, f) !== false) $('#modal').hidden = true; };
  const first = f.querySelector('input,select'); if (first) setTimeout(() => first.focus(), 40);
}
const closeModal = () => { $('#modal').hidden = true; };

/* ---------- views ---------- */
function render() {
  $$('.tab').forEach(t => t.classList.toggle('on', t.dataset.v === view));
  const el = $('#app');
  if (view === 'dash') el.innerHTML = viewDash();
  else if (view === 'orders') el.innerHTML = viewOrders();
  else if (view === 'products') el.innerHTML = viewProducts();
  else el.innerHTML = viewProfit();
  bind();
}

function viewDash() {
  const months = [];
  for (let k = 3; k >= 0; k--) { const d = new Date(); d.setMonth(d.getMonth() - k, 1); months.push(d.getFullYear() + '-' + pad2(d.getMonth() + 1)); }
  const byMonth = months.map(m => S.orders.filter(o => valid(o) && o.date.slice(0, 7) === m).reduce((a, o) => a + oRev(o), 0));
  const maxM = Math.max(1, ...byMonth);
  const top = perProduct().slice(0, 4);
  return `
  <h1>لوحة المتجر</h1>
  <p class="sub">${S.orders.length} طلب · ${S.products.length} منتج · ${returned().length} مرتجع</p>
  <div class="kpis">
    <div class="kpi"><div class="lab">إيراد (بدون مرتجعات)</div><div class="val">${money(revenue())}</div><div class="s2">ج.م</div></div>
    <div class="kpi ok"><div class="lab">ربح بعد التكلفة والشحن</div><div class="val">${money(profit())}</div><div class="s2">هامش ${revenue() ? Math.round(profit() / revenue() * 100) : 0}%</div></div>
    <div class="kpi"><div class="lab">متوسط قيمة الطلب</div><div class="val">${money(aov())}</div><div class="s2">ج.م لكل طلب</div></div>
    <div class="kpi ${returned().length ? 'warn' : 'ok'}"><div class="lab">نسبة المرتجعات</div><div class="val">${S.orders.length ? Math.round(returned().length / S.orders.length * 100) : 0}%</div><div class="s2">${returned().length} من ${S.orders.length}</div></div>
    <div class="kpi ${lowStock().length ? 'bad' : 'ok'}"><div class="lab">منتجات قرب النفاد</div><div class="val">${lowStock().length}</div><div class="s2">${lowStock().length ? lowStock().map(p => p.name).join(' · ') : 'المخزون كويس'}</div></div>
  </div>

  <div class="panel">
    <div class="rowbar"><b>الإيراد آخر 4 شهور</b></div>
    <div class="bars">${months.map((m, i) => `<div class="bcol" title="${money(byMonth[i])}"><div class="bar" style="height:${Math.round(byMonth[i] / maxM * 100)}%"></div><div class="blab">${MONTHS[+m.slice(5, 7) - 1]}</div></div>`).join('')}</div>
  </div>

  <div class="panel">
    <div class="rowbar"><b>أعلى المنتجات ربحًا</b><div class="sp"></div><button class="btn sm" id="csvProfit">CSV</button></div>
    <table><thead><tr><th>المنتج</th><th>الكمية المبيعة</th><th>الإيراد</th><th>الربح</th><th>الهامش</th></tr></thead>
    <tbody>${top.map(p => `<tr><td>${p.name}</td><td>${p.qty}</td><td>${money(p.rev)}</td><td style="color:var(--ok)">${money(p.profit)}</td><td>${p.margin}%</td></tr>`).join('')}</tbody></table>
  </div>`;
}

function viewOrders() {
  const rows = [...S.orders].sort((a, b) => b.date.localeCompare(a.date)).filter(o => !q || (o.customer + o.no).includes(q));
  return `<div class="rowbar">
    <input type="search" id="q" placeholder="بحث بالعميل أو رقم الطلب" value="${q}">
    <button class="btn dark" id="btnNewOrder2">+ طلب جديد</button>
    <div class="sp"></div><button class="btn sm" id="csvOrders">CSV</button></div>
  <div class="panel" style="margin-top:0">
    <table><thead><tr><th>الطلب</th><th>التاريخ</th><th>العميل</th><th>الأصناف</th><th>الإيراد</th><th>الشحن</th><th>الربح</th><th>الحالة</th><th></th></tr></thead>
    <tbody>${rows.length ? rows.map(o => `<tr>
      <td>${o.no}</td><td>${o.date}</td><td>${o.customer}</td><td>${o.items.length}</td>
      <td>${money(oRev(o))}</td><td>${money(o.shipCost)}</td>
      <td style="color:${oProfit(o) >= 0 ? 'var(--ok)' : 'var(--bad)'}">${money(oProfit(o))}</td>
      <td>${stPill(o.status)}</td>
      <td style="white-space:nowrap"><select data-status="${o.id}" style="font:inherit;padding:4px;border-radius:7px;border:1px solid var(--line);background:#ffffff">
        ${['new', 'shipped', 'delivered', 'returned'].map(s => `<option value="${s}" ${o.status === s ? 'selected' : ''}>${s === 'new' ? 'جديد' : s === 'shipped' ? 'مشحون' : s === 'delivered' ? 'مُسلَّم' : 'مرتجع'}</option>`).join('')}
      </select></td></tr>`).join('') : '<tr><td colspan="9" class="empty">لا توجد طلبات</td></tr>'}</tbody></table>
  </div>`;
}

function viewProducts() {
  const rows = S.products.filter(p => !q || (p.name + p.sku + p.cat).includes(q));
  return `<div class="rowbar">
    <input type="search" id="q" placeholder="بحث بالمنتج أو الكود" value="${q}">
    <button class="btn dark" id="btnNewProduct">+ منتج</button>
    <div class="sp"></div><button class="btn sm" id="csvProducts">CSV</button></div>
  <div class="cards">${rows.map(p => `
    <div class="pcard">
      <h3>${p.name}</h3><div class="sku">${p.sku} · ${p.cat || '—'}</div>
      <div class="price">${money(p.price)} <span style="font-size:12px;color:var(--mut)">ج.م</span></div>
      <div class="meta">التكلفة ${money(p.cost)} · الربح للوحدة ${money(num(p.price) - num(p.cost))}</div>
      <div class="meta">المخزون: <span class="pill ${num(p.stock) <= 0 ? 'out' : num(p.stock) <= 5 ? 'low' : 'ok'}">${p.stock}</span></div>
      <div style="margin-top:9px"><button class="btn sm" data-editp="${p.id}">تعديل</button>
      <button class="btn sm danger" data-delp="${p.id}">حذف</button></div>
    </div>`).join('') || '<div class="empty">لا توجد منتجات</div>'}</div>`;
}

function viewProfit() {
  const rows = perProduct();
  const totRev = rows.reduce((a, r) => a + r.rev, 0), totCost = rows.reduce((a, r) => a + r.cost, 0);
  return `<h1>الربحية</h1><p class="sub">الإيراد والتكلفة لكل منتج من الطلبات الفعلية (بدون المرتجعات).</p>
  <div class="kpis">
    <div class="kpi"><div class="lab">إجمالي الإيراد</div><div class="val">${money(totRev)}</div></div>
    <div class="kpi warn"><div class="lab">تكلفة البضاعة</div><div class="val">${money(totCost)}</div></div>
    <div class="kpi ok"><div class="lab">إجمالي الربح</div><div class="val">${money(totRev - totCost)}</div><div class="s2">هامش ${totRev ? Math.round((totRev - totCost) / totRev * 100) : 0}%</div></div>
  </div>
  <div class="panel">
    <div class="rowbar"><b>تفصيل المنتجات</b><div class="sp"></div><button class="btn sm" id="csvProfit2">CSV</button></div>
    <table><thead><tr><th>المنتج</th><th>الكمية</th><th>الإيراد</th><th>التكلفة</th><th>الربح</th><th>الهامش</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td>${r.name}</td><td>${r.qty}</td><td>${money(r.rev)}</td><td>${money(r.cost)}</td>
      <td style="color:${r.profit >= 0 ? 'var(--ok)' : 'var(--bad)'}"><b>${money(r.profit)}</b></td><td>${r.margin}%</td></tr>`).join('') || '<tr><td colspan="6" class="empty">لا توجد بيانات</td></tr>'}</tbody></table>
  </div>`;
}

/* ---------- actions ---------- */
function bind() {
  const qi = $('#q');
  if (qi) qi.oninput = e => { q = e.target.value.trim(); const pos = e.target.selectionStart; render(); const n = $('#q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } };
  const g = id => $('#' + id);
  if (g('btnNewOrder2')) g('btnNewOrder2').onclick = orderForm;
  if (g('btnNewProduct')) g('btnNewProduct').onclick = () => productForm(null);
  if (g('csvOrders')) g('csvOrders').onclick = () => {
    const rows = [['الطلب', 'التاريخ', 'العميل', 'الإيراد', 'الشحن', 'الربح', 'الحالة']];
    S.orders.forEach(o => rows.push([o.no, o.date, o.customer, oRev(o), o.shipCost, oProfit(o), o.status]));
    download('orders.csv', csv(rows), 'text/csv');
  };
  if (g('csvProducts')) g('csvProducts').onclick = () => {
    const rows = [['المنتج', 'الكود', 'التصنيف', 'السعر', 'التكلفة', 'المخزون']];
    S.products.forEach(p => rows.push([p.name, p.sku, p.cat, p.price, p.cost, p.stock]));
    download('products.csv', csv(rows), 'text/csv');
  };
  const cp = () => { const rows = [['المنتج', 'الكمية', 'الإيراد', 'التكلفة', 'الربح', 'الهامش']]; perProduct().forEach(r => rows.push([r.name, r.qty, r.rev, r.cost, r.profit, r.margin + '%'])); download('profitability.csv', csv(rows), 'text/csv'); };
  if (g('csvProfit')) g('csvProfit').onclick = cp;
  if (g('csvProfit2')) g('csvProfit2').onclick = cp;
  $$('[data-status]').forEach(sel => sel.onchange = () => {
    const o = S.orders.find(x => x.id === sel.dataset.status);
    o.status = sel.value; save(); render(); toast('تم تحديث حالة الطلب');
  });
  $$('[data-editp]').forEach(b => b.onclick = () => productForm(S.products.find(p => p.id === b.dataset.editp)));
  $$('[data-delp]').forEach(b => b.onclick = () => { if (!confirm('حذف المنتج؟')) return; S.products = S.products.filter(p => p.id !== b.dataset.delp); save(); render(); toast('تم الحذف'); });
}

function orderForm() {
  const rowHTML = () => `<div class="irow">
    <select name="pid">${S.products.map(p => `<option value="${p.id}">${p.name} — ${money(p.price)}</option>`).join('')}</select>
    <input type="number" name="qty" value="1" min="1">
    <input type="number" name="price" placeholder="السعر">
    <button type="button" class="btn sm" data-rm>×</button></div>`;
  openModal('طلب جديد', `
    <div class="f3">
      <div class="field"><label>رقم الطلب</label><input name="no" value="ORD-${1000 + S.orders.length + 1}" required></div>
      <div class="field"><label>التاريخ</label><input type="date" name="date" value="${today()}" required></div>
      <div class="field"><label>تكلفة الشحن</label><input type="number" name="ship" value="60"></div>
    </div>
    <div class="field"><label>العميل</label><input name="customer" required></div>
    <div class="field"><label>الأصناف</label><div class="items" id="items">${rowHTML()}</div>
      <button type="button" class="btn sm" id="addRow" style="align-self:flex-start">+ سطر</button></div>
    <div class="tot"><span>إجمالي الإيراد</span><span id="totVal">0</span></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ الطلب</button></div>`,
    (d, f) => {
      const items = [];
      $$('#items .irow', f).forEach(r => {
        const pid = r.querySelector('[name=pid]').value;
        const qty = num(r.querySelector('[name=qty]').value);
        const pr = r.querySelector('[name=price]').value;
        const p = S.products.find(x => x.id === pid);
        if (!p || qty <= 0) return;
        items.push({ productId: pid, qty, price: pr === '' ? num(p.price) : num(pr), cost: num(p.cost) });
      });
      if (!items.length) { toast('أضف صنفًا'); return false; }
      S.orders.push({ id: uid(), no: d.no, date: d.date, customer: d.customer, status: 'new', shipCost: num(d.ship), items });
      items.forEach(it => { const p = S.products.find(x => x.id === it.productId); if (p) p.stock = num(p.stock) - it.qty; });
      save(); render(); toast('تم حفظ الطلب وخصم المخزون');
    });
  const recalc = () => {
    let t = 0;
    $$('#items .irow', $('#modalForm')).forEach(r => {
      const pid = r.querySelector('[name=pid]').value;
      const p = S.products.find(x => x.id === pid);
      const pr = r.querySelector('[name=price]');
      if (pr.value === '' && p) pr.value = p.price;
      t += num(r.querySelector('[name=qty]').value) * num(pr.value || (p ? p.price : 0));
    });
    $('#totVal').textContent = money(t) + ' ج.م';
  };
  $('#addRow').onclick = () => { $('#items').insertAdjacentHTML('beforeend', rowHTML()); recalc(); };
  $('#items').addEventListener('input', recalc);
  $('#items').addEventListener('click', e => { if (e.target.dataset.rm !== undefined) { const box = $('#items'); if (box.children.length > 1) { e.target.closest('.irow').remove(); recalc(); } } });
  recalc();
}

function productForm(p) {
  openModal(p ? 'تعديل منتج' : 'منتج جديد', `
    <div class="field"><label>اسم المنتج</label><input name="name" value="${p ? p.name : ''}" required></div>
    <div class="f3"><div class="field"><label>الكود</label><input name="sku" value="${p ? p.sku : ''}"></div>
    <div class="field"><label>التصنيف</label><input name="cat" value="${p ? (p.cat || '') : ''}"></div>
    <div class="field"><label>المخزون</label><input type="number" name="stock" value="${p ? p.stock : 0}"></div></div>
    <div class="f2"><div class="field"><label>سعر البيع</label><input type="number" step="0.01" name="price" value="${p ? p.price : ''}" required></div>
    <div class="field"><label>التكلفة</label><input type="number" step="0.01" name="cost" value="${p ? p.cost : ''}" required></div></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ</button></div>`,
    d => {
      if (p) Object.assign(p, { name: d.name, sku: d.sku, cat: d.cat, stock: num(d.stock), price: num(d.price), cost: num(d.cost) });
      else S.products.push({ id: uid(), name: d.name, sku: d.sku, cat: d.cat || '', stock: num(d.stock), price: num(d.price), cost: num(d.cost) });
      save(); render(); toast('تم الحفظ');
    });
}

$$('.tab').forEach(t => t.onclick = () => { view = t.dataset.v; q = ''; render(); });
$('#btnNewOrder').onclick = orderForm;
$('#modalClose').onclick = closeModal;
$('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
$('#btnBackup').onclick = () => download('commercepilot-backup-' + today() + '.json', JSON.stringify(S, null, 2), 'application/json');
$('#btnRestore').onclick = () => $('#fileRestore').click();
$('#fileRestore').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { try { const d = JSON.parse(r.result); if (!d.products) throw 0; S = d; save(); render(); toast('تمت الاستعادة'); } catch (err) { toast('ملف غير صالح'); } };
  r.readAsText(f); e.target.value = '';
};
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

S = load(); save(); render();
