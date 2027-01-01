'use strict';
/* StockPilot — مخازن متعددة، حركة أصناف، حد إعادة الطلب. البيانات في localStorage. */
const KEY = 'stockpilot.v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const uid = () => Math.random().toString(36).slice(2, 9);
const num = n => Number(n) || 0;
const money = n => (Math.round(num(n) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const today = () => ymd(new Date());
const dAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };

let S = null, view = 'dash', q = '';

function load() {
  try { const r = localStorage.getItem(KEY); if (r) { const p = JSON.parse(r); if (p && p.items) return p; } } catch (e) {}
  return seed();
}
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

function seed() {
  const wh = (name, loc) => ({ id: uid(), name, loc });
  const warehouses = [wh('المخزن الرئيسي', 'الجيزة — المصانع'), wh('فرع مدينة نصر', 'القاهرة'), wh('مخزن التوزيع', 'العاشر من رمضان')];
  const it = (name, sku, unit, cost, reorder, cat) => ({ id: uid(), name, sku, unit, cost, reorder, cat });
  const items = [
    it('شاحن سريع 25 واط', 'CH-25', 'قطعة', 85, 40, 'إكسسوارات'),
    it('كيبل Type-C', 'CB-C1', 'قطعة', 22, 120, 'إكسسوارات'),
    it('سماعة بلوتوث', 'BT-A2', 'قطعة', 190, 25, 'صوتيات'),
    it('باور بانك 10000', 'PB-10', 'قطعة', 260, 20, 'طاقة'),
    it('حافظة موبايل', 'CS-M1', 'قطعة', 18, 150, 'إكسسوارات'),
    it('ماوس لاسلكي', 'MS-W3', 'قطعة', 95, 30, 'كمبيوتر'),
    it('كيبورد عربي', 'KB-A1', 'قطعة', 145, 20, 'كمبيوتر'),
    it('راوتر 4G', 'RT-4G', 'قطعة', 420, 10, 'شبكات'),
    it('شاشة 24 بوصة', 'MN-24', 'قطعة', 2400, 5, 'شاشات'),
    it('كارت ميموري 64GB', 'SD-64', 'قطعة', 130, 60, 'تخزين')
  ];
  const moves = [];
  const mv = (type, itemIdx, qty, fromWh, toWh, date, ref) => moves.push({ id: uid(), type, itemId: items[itemIdx].id, qty, fromWh: fromWh || '', toWh: toWh || '', date, ref: ref || '', note: '' });
  // أرصدة افتتاحية
  items.forEach((x, i) => { mv('in', i, 60 + i * 15, '', warehouses[0].id, dAgo(45), 'رصيد افتتاحي'); });
  // تحويلات وتوزيع
  [0, 1, 2, 4, 5].forEach(i => mv('transfer', i, 25, warehouses[0].id, warehouses[1].id, dAgo(30), 'توزيع فرع'));
  [1, 4, 9].forEach(i => mv('transfer', i, 30, warehouses[0].id, warehouses[2].id, dAgo(25), 'توزيع توزيع'));
  // مبيعات/صرف
  const outs = [[0, 40], [0, 18], [1, 90], [2, 30], [3, 22], [4, 120], [5, 40], [6, 26], [7, 12], [8, 6], [9, 80], [0, 15], [2, 14]];
  outs.forEach(([i, q], k) => mv('out', i, q, warehouses[k % 3 === 0 ? 0 : (k % 3)], '', dAgo(20 - Math.floor(k / 2)), 'صرف مبيعات'));
  // توريدات جديدة
  [[0, 80], [2, 40], [3, 30], [6, 25], [8, 4]].forEach(([i, q], k) => mv('in', i, q, '', warehouses[0].id, dAgo(12 - k), 'توريد مورد'));
  [[1, 120], [4, 200]].forEach(([i, q], k) => mv('in', i, q, '', warehouses[1].id, dAgo(8 - k), 'توريد مورد'));
  [[8, 174], [3, 130]].forEach(([i, q], k) => mv('out', i, q, warehouses[0].id, '', dAgo(4 - k), 'صرف عميل كبير'));
  return { warehouses, items, moves, v: 1 };
}

/* ---------- stock math ---------- */
function bal(itemId, whId) {
  let b = 0;
  S.moves.forEach(m => {
    if (m.itemId !== itemId) return;
    const q = num(m.qty);
    if (m.type === 'in' && m.toWh === whId) b += q;
    else if (m.type === 'out' && m.fromWh === whId) b -= q;
    else if (m.type === 'transfer') { if (m.fromWh === whId) b -= q; if (m.toWh === whId) b += q; }
  });
  return b;
}
const onHand = itemId => S.warehouses.reduce((a, w) => a + bal(itemId, w.id), 0);
const valueOf = itemId => onHand(itemId) * num((S.items.find(i => i.id === itemId) || {}).cost);
const totalValue = () => S.items.reduce((a, i) => a + valueOf(i.id), 0);
const lows = () => S.items.filter(i => onHand(i.id) <= num(i.reorder));
const whValue = whId => S.items.reduce((a, i) => a + bal(i.id, whId) * num(i.cost), 0);
const whCount = whId => S.items.reduce((a, i) => a + Math.max(0, bal(i.id, whId)), 0);
const whName = id => (S.warehouses.find(w => w.id === id) || {}).name || '—';
const itemName = id => (S.items.find(i => i.id === id) || {}).name || '—';
const itemSku = id => (S.items.find(i => i.id === id) || {}).sku || '—';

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
  else if (view === 'items') el.innerHTML = viewItems();
  else if (view === 'moves') el.innerHTML = viewMoves();
  else el.innerHTML = viewWhs();
  bind();
}

function viewDash() {
  const low = lows();
  const lastMoves = [...S.moves].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
  const byCat = {};
  S.items.forEach(i => { byCat[i.cat] = (byCat[i.cat] || 0) + valueOf(i.id); });
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const maxC = Math.max(1, ...cats.map(c => c[1]));
  return `
  <h1>لوحة المخزون</h1>
  <p class="sub">${S.items.length} صنف · ${S.warehouses.length} مخازن · ${S.moves.length} حركة مسجلة</p>
  <div class="kpis">
    <div class="kpi"><div class="lab">قيمة المخزون</div><div class="val">${money(totalValue())}</div><div class="s2">ج.م بسعر التكلفة</div></div>
    <div class="kpi ${low.length ? 'warn' : 'ok'}"><div class="lab">أصناف تحت حد الطلب</div><div class="val">${low.length}</div><div class="s2">${low.length ? 'محتاجة توريد' : 'كل الأصناف فوق الحد'}</div></div>
    <div class="kpi ${low.filter(i => onHand(i.id) <= 0).length ? 'bad' : 'ok'}"><div class="lab">أصناف نفدت</div><div class="val">${low.filter(i => onHand(i.id) <= 0).length}</div><div class="s2">رصيد صفر</div></div>
    <div class="kpi"><div class="lab">حركات آخر 7 أيام</div><div class="val">${S.moves.filter(m => m.date >= dAgo(7)).length}</div><div class="s2">وارد + صادر + تحويل</div></div>
  </div>

  <div class="panel">
    <div class="rowbar"><b>قيمة المخزون حسب التصنيف</b><div class="sp"></div><button class="btn sm" id="csvVal">تصدير التقييم CSV</button></div>
    <div class="bars">${cats.map(([c, v]) => `<div class="bcol" title="${c}: ${money(v)}"><div class="bar" style="height:${Math.round(v / maxC * 100)}%"></div><div class="blab">${c}</div></div>`).join('')}</div>
  </div>

  <div class="panel">
    <div class="rowbar"><b>تنبيهات إعادة الطلب</b><div class="sp"></div><span class="pill">${low.length} صنف</span></div>
    <table><thead><tr><th>الصنف</th><th>الكود</th><th>المتاح</th><th>حد الطلب</th><th>المطلوب شراؤه</th><th>قيمة الشراء التقديرية</th></tr></thead>
    <tbody>${low.length ? low.map(i => {
      const need = Math.max(0, num(i.reorder) * 2 - onHand(i.id));
      return `<tr><td>${i.name}</td><td style="color:var(--mut)">${i.sku}</td>
        <td><span class="pill ${onHand(i.id) <= 0 ? 'out' : 'low'}">${onHand(i.id)}</span></td><td>${i.reorder}</td>
        <td>${need}</td><td>${money(need * num(i.cost))}</td></tr>`;
    }).join('') : '<tr><td colspan="6" class="empty">كل الأصناف فوق حد الطلب</td></tr>'}</tbody></table>
  </div>

  <div class="panel">
    <div class="rowbar"><b>آخر الحركات</b></div>
    <table><thead><tr><th>التاريخ</th><th>النوع</th><th>الصنف</th><th>الكمية</th><th>من</th><th>إلى</th><th>المرجع</th></tr></thead>
    <tbody>${lastMoves.map(m => `<tr><td>${m.date}</td><td>${movePill(m)}</td><td>${itemName(m.itemId)}</td><td>${m.qty}</td>
      <td>${m.fromWh ? whName(m.fromWh) : '—'}</td><td>${m.toWh ? whName(m.toWh) : '—'}</td><td style="color:var(--mut)">${m.ref || '—'}</td></tr>`).join('')}</tbody></table>
  </div>`;
}

function movePill(m) {
  if (m.type === 'in') return '<span class="pill in">وارد</span>';
  if (m.type === 'out') return '<span class="pill out">صادر</span>';
  return '<span class="pill tr">تحويل</span>';
}

function viewItems() {
  const rows = S.items.filter(i => !q || (i.name + i.sku + i.cat).toLowerCase().includes(q.toLowerCase()));
  return `
  <div class="rowbar">
    <input type="search" id="q" placeholder="بحث بالاسم أو كود الباركود" value="${q}" style="min-width:240px">
    <button class="btn dark" id="btnNewItem">+ صنف جديد</button>
    <div class="sp"></div><button class="btn sm" id="csvItems">تصدير الأصناف CSV</button>
  </div>
  <div class="panel" style="margin-top:0">
    <table><thead><tr><th>الصنف</th><th>الكود</th><th>التصنيف</th><th>التكلفة</th>${S.warehouses.map(w => `<th>${w.name}</th>`).join('')}<th>الإجمالي</th><th>الحالة</th><th></th></tr></thead>
    <tbody>${rows.length ? rows.map(i => {
      const oh = onHand(i.id);
      const st = oh <= 0 ? 'out' : oh <= num(i.reorder) ? 'low' : 'ok';
      const lbl = st === 'out' ? 'نفد' : st === 'low' ? 'منخفض' : 'متاح';
      return `<tr><td>${i.name}</td><td style="color:var(--mut)">${i.sku}</td><td>${i.cat || '—'}</td><td>${money(i.cost)}</td>
        ${S.warehouses.map(w => `<td>${bal(i.id, w.id)}</td>`).join('')}
        <td><b>${oh}</b></td><td><span class="pill ${st}">${lbl}</span></td>
        <td style="white-space:nowrap"><button class="btn sm" data-move="${i.id}">حركة</button>
        <button class="btn sm danger" data-delitem="${i.id}">حذف</button></td></tr>`;
    }).join('') : '<tr><td colspan="99" class="empty">لا توجد أصناف</td></tr>'}</tbody></table>
  </div>`;
}

function viewMoves() {
  const rows = [...S.moves].sort((a, b) => b.date.localeCompare(a.date))
    .filter(m => !q || (itemName(m.itemId) + itemSku(m.itemId) + (m.ref || '')).toLowerCase().includes(q.toLowerCase()));
  return `
  <div class="rowbar">
    <input type="search" id="q" placeholder="بحث بالصنف أو المرجع" value="${q}" style="min-width:240px">
    <button class="btn dark" id="btnMove2">+ حركة مخزون</button>
    <div class="sp"></div><button class="btn sm" id="csvMoves">تصدير الحركات CSV</button>
  </div>
  <div class="panel" style="margin-top:0">
    <table><thead><tr><th>التاريخ</th><th>النوع</th><th>الصنف</th><th>الكمية</th><th>من مخزن</th><th>إلى مخزن</th><th>المرجع</th><th></th></tr></thead>
    <tbody>${rows.length ? rows.slice(0, 200).map(m => `<tr>
      <td>${m.date}</td><td>${movePill(m)}</td><td>${itemName(m.itemId)}</td><td>${m.qty}</td>
      <td>${m.fromWh ? whName(m.fromWh) : '—'}</td><td>${m.toWh ? whName(m.toWh) : '—'}</td><td style="color:var(--mut)">${m.ref || '—'}</td>
      <td><button class="btn sm danger" data-delmove="${m.id}">حذف</button></td></tr>`).join('') : '<tr><td colspan="8" class="empty">لا توجد حركات</td></tr>'}</tbody></table>
    <div class="rowbar" style="margin-top:10px"><span class="pill">${rows.length} حركة</span></div>
  </div>`;
}

function viewWhs() {
  return `
  <div class="rowbar"><h1 style="margin:0">المخازن</h1><div class="sp"></div><button class="btn dark" id="btnNewWh">+ مخزن</button></div>
  <div class="whgrid">
    ${S.warehouses.map(w => `<div class="wh">
      <h3>${w.name}</h3><div class="loc">${w.loc || '—'}</div>
      <div class="big">${money(whValue(w.id))} <span style="font-size:12px;color:var(--mut)">ج.م</span></div>
      <div style="font-size:12px;color:var(--mut);margin-top:6px">${whCount(w.id)} وحدة · ${S.items.filter(i => bal(i.id, w.id) > 0).length} صنف</div>
      <div style="margin-top:10px"><button class="btn sm" data-whmove="${w.id}">حركة من/إلى</button></div>
    </div>`).join('')}
  </div>
  <div class="panel">
    <div class="rowbar"><b>توزيع الكميات بين المخازن</b></div>
    <table><thead><tr><th>الصنف</th>${S.warehouses.map(w => `<th>${w.name}</th>`).join('')}<th>الإجمالي</th></tr></thead>
    <tbody>${S.items.map(i => `<tr><td>${i.name}</td>${S.warehouses.map(w => `<td>${bal(i.id, w.id)}</td>`).join('')}<td><b>${onHand(i.id)}</b></td></tr>`).join('')}</tbody></table>
  </div>`;
}

/* ---------- actions ---------- */
function bind() {
  const qi = $('#q');
  if (qi) qi.oninput = e => { q = e.target.value.trim(); const pos = e.target.selectionStart; render(); const n = $('#q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } };
  const bNew = $('#btnNewItem'); if (bNew) bNew.onclick = itemForm;
  const bMove2 = $('#btnMove2'); if (bMove2) bMove2.onclick = () => moveForm();
  const bNewWh = $('#btnNewWh'); if (bNewWh) bNewWh.onclick = whForm;
  const cVal = $('#csvVal'); if (cVal) cVal.onclick = () => {
    const rows = [['الصنف', 'الكود', 'المتاح', 'التكلفة', 'قيمة المخزون']];
    S.items.forEach(i => rows.push([i.name, i.sku, onHand(i.id), i.cost, valueOf(i.id)]));
    download('stock-valuation.csv', csv(rows), 'text/csv');
  };
  const cIt = $('#csvItems'); if (cIt) cIt.onclick = () => {
    const rows = [['الصنف', 'الكود', 'التصنيف', 'التكلفة', ...S.warehouses.map(w => w.name), 'الإجمالي']];
    S.items.forEach(i => rows.push([i.name, i.sku, i.cat, i.cost, ...S.warehouses.map(w => bal(i.id, w.id)), onHand(i.id)]));
    download('items.csv', csv(rows), 'text/csv');
  };
  const cMv = $('#csvMoves'); if (cMv) cMv.onclick = () => {
    const rows = [['التاريخ', 'النوع', 'الصنف', 'الكمية', 'من', 'إلى', 'المرجع']];
    S.moves.forEach(m => rows.push([m.date, m.type, itemName(m.itemId), m.qty, m.fromWh ? whName(m.fromWh) : '', m.toWh ? whName(m.toWh) : '', m.ref]));
    download('moves.csv', csv(rows), 'text/csv');
  };
  $$('[data-move]').forEach(b => b.onclick = () => moveForm(b.dataset.move));
  $$('[data-whmove]').forEach(b => b.onclick = () => moveForm('', b.dataset.whmove));
  $$('[data-delitem]').forEach(b => b.onclick = () => {
    if (!confirm('حذف الصنف وكل حركاته؟')) return;
    S.items = S.items.filter(i => i.id !== b.dataset.delitem);
    S.moves = S.moves.filter(m => m.itemId !== b.dataset.delitem);
    save(); render(); toast('تم حذف الصنف');
  });
  $$('[data-delmove]').forEach(b => b.onclick = () => {
    if (!confirm('حذف الحركة؟ الرصيد هيتعدل.')) return;
    S.moves = S.moves.filter(m => m.id !== b.dataset.delmove);
    save(); render(); toast('تم حذف الحركة');
  });
}

function moveForm(itemId, whId) {
  openModal('حركة مخزون', `
    <div class="f3">
      <div class="field"><label>نوع الحركة</label><select name="type" id="mtype">
        <option value="in">وارد (توريد)</option><option value="out">صادر (صرف/بيع)</option><option value="transfer">تحويل بين مخزنين</option></select></div>
      <div class="field"><label>التاريخ</label><input type="date" name="date" value="${today()}" required></div>
      <div class="field"><label>الكمية</label><input type="number" name="qty" min="1" required></div>
    </div>
    <div class="field"><label>الصنف</label><select name="itemId" required>${S.items.map(i => `<option value="${i.id}" ${i.id === itemId ? 'selected' : ''}>${i.name} — ${i.sku} (متاح ${onHand(i.id)})</option>`).join('')}</select></div>
    <div class="f2">
      <div class="field"><label>من مخزن</label><select name="fromWh" id="fwh"><option value="">—</option>${S.warehouses.map(w => `<option value="${w.id}" ${w.id === whId ? 'selected' : ''}>${w.name}</option>`).join('')}</select></div>
      <div class="field"><label>إلى مخزن</label><select name="toWh" id="twh"><option value="">—</option>${S.warehouses.map(w => `<option value="${w.id}">${w.name}</option>`).join('')}</select></div>
    </div>
    <div class="field"><label>المرجع / البيان</label><input name="ref" placeholder="فاتورة مورد 1234، أمر صرف..."></div>
    <div class="formfoot"><button class="btn dark" type="submit">تسجيل الحركة</button></div>`,
    d => {
      const qty = num(d.qty);
      if (qty <= 0) { toast('الكمية لازم تكون أكبر من صفر'); return false; }
      if (d.type === 'in' && !d.toWh) { toast('اختر المخزن اللي هيستلم'); return false; }
      if (d.type === 'out' && !d.fromWh) { toast('اختر المخزن اللي هيصرف'); return false; }
      if (d.type === 'transfer') {
        if (!d.fromWh || !d.toWh || d.fromWh === d.toWh) { toast('اختر مخزنين مختلفين'); return false; }
        const avail = bal(d.itemId, d.fromWh);
        if (qty > avail) { toast('الكمية أكبر من المتاح في المخزن (' + avail + ')'); return false; }
      }
      if (d.type === 'out') {
        const avail = bal(d.itemId, d.fromWh);
        if (qty > avail) { toast('الكمية أكبر من المتاح (' + avail + ')'); return false; }
      }
      S.moves.push({ id: uid(), type: d.type, itemId: d.itemId, qty, fromWh: d.fromWh || '', toWh: d.toWh || '', date: d.date, ref: d.ref || '', note: '' });
      save(); render(); toast('تم تسجيل الحركة وتحديث الأرصدة');
    });
}

function itemForm() {
  openModal('صنف جديد', `
    <div class="field"><label>اسم الصنف</label><input name="name" required></div>
    <div class="f2">
      <div class="field"><label>كود / باركود</label><input name="sku" required placeholder="مثال 6221000123456"></div>
      <div class="field"><label>الوحدة</label><input name="unit" value="قطعة"></div>
    </div>
    <div class="f3">
      <div class="field"><label>سعر التكلفة</label><input type="number" step="0.01" name="cost" required></div>
      <div class="field"><label>حد إعادة الطلب</label><input type="number" name="reorder" value="10" required></div>
      <div class="field"><label>التصنيف</label><input name="cat" placeholder="إكسسوارات..."></div>
    </div>
    <div class="field"><label>رصيد افتتاحي (اختياري)</label>
      <div class="f2"><input type="number" name="openQty" placeholder="الكمية">
      <select name="openWh"><option value="">— المخزن —</option>${S.warehouses.map(w => `<option value="${w.id}">${w.name}</option>`).join('')}</select></div></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ الصنف</button></div>`,
    d => {
      const it = { id: uid(), name: d.name, sku: d.sku, unit: d.unit || 'قطعة', cost: num(d.cost), reorder: num(d.reorder), cat: d.cat || '' };
      S.items.push(it);
      if (num(d.openQty) > 0 && d.openWh) {
        S.moves.push({ id: uid(), type: 'in', itemId: it.id, qty: num(d.openQty), fromWh: '', toWh: d.openWh, date: today(), ref: 'رصيد افتتاحي', note: '' });
      }
      save(); render(); toast('تمت إضافة الصنف');
    });
}

function whForm() {
  openModal('مخزن جديد', `
    <div class="field"><label>اسم المخزن</label><input name="name" required></div>
    <div class="field"><label>الموقع</label><input name="loc"></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ</button></div>`,
    d => { S.warehouses.push({ id: uid(), name: d.name, loc: d.loc || '' }); save(); render(); toast('تمت إضافة المخزن'); });
}

/* ---------- global ---------- */
$$('.tab').forEach(t => t.onclick = () => { view = t.dataset.v; q = ''; render(); });
$('#btnMove').onclick = () => moveForm();
$('#modalClose').onclick = closeModal;
$('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
$('#btnBackup').onclick = () => download('stockpilot-backup-' + today() + '.json', JSON.stringify(S, null, 2), 'application/json');
$('#btnRestore').onclick = () => $('#fileRestore').click();
$('#fileRestore').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { try { const d = JSON.parse(r.result); if (!d.items) throw 0; S = d; save(); render(); toast('تمت الاستعادة'); } catch (err) { toast('ملف غير صالح'); } };
  r.readAsText(f); e.target.value = '';
};
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

S = load(); save(); render();
