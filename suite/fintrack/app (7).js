'use strict';
/* FinTrack Pro — فواتير ومستحقات وتدفقات نقدية وتوقع. البيانات في localStorage. */
const KEY = 'fintrack.v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const uid = () => Math.random().toString(36).slice(2, 9);
const num = n => Number(n) || 0;
const money = n => (Math.round(num(n) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const today = () => ymd(new Date());
const dPlus = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const dMinus = n => dPlus(-n);
const thisMonth = () => today().slice(0, 7);
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

let S = null, view = 'dash';

function load() {
  try { const r = localStorage.getItem(KEY); if (r) { const p = JSON.parse(r); if (p && p.invoices) return p; } } catch (e) {}
  return seed();
}
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

function seed() {
  const accounts = [
    { id: uid(), name: 'الخزنة النقدية', type: 'نقدية', opening: 15000 },
    { id: uid(), name: 'حساب البنك — جاري', type: 'بنك', opening: 85000 },
    { id: uid(), name: 'محفظة إلكترونية', type: 'محفظة', opening: 6000 }
  ];
  const INV = (no, party, type, issue, due, amount, status, paidOn) => ({ id: uid(), no, party, type, issue, due, amount, status, paidOn: paidOn || '' });
  const invoices = [
    INV('INV-101', 'شركة رواق للتجارة', 'in', dMinus(45), dMinus(15), 42000, 'open'),
    INV('INV-102', 'أكاديمية نور', 'in', dMinus(30), dPlus(3), 18500, 'open'),
    INV('INV-103', 'م. هشام عبد الله', 'in', dMinus(60), dMinus(30), 26000, 'open'),
    INV('INV-104', 'استوديو نهى', 'in', dMinus(20), dPlus(10), 9500, 'open'),
    INV('INV-105', 'عميل نقدي', 'in', dMinus(70), dMinus(70), 12000, 'paid', dMinus(68)),
    INV('INV-106', 'مكتب الأمل', 'in', dMinus(10), dPlus(20), 31000, 'open'),
    INV('BILL-21', 'مورد الإكسسوارات', 'out', dMinus(25), dPlus(5), 14800, 'open'),
    INV('BILL-22', 'إيجار المكتب', 'out', dMinus(35), dMinus(5), 9000, 'open'),
    INV('BILL-23', 'Cloud & أدوات', 'out', dMinus(15), dPlus(15), 3200, 'open'),
    INV('BILL-24', 'رواتب الفريق', 'out', dMinus(30), dMinus(2), 38000, 'paid', dMinus(2)),
    INV('BILL-25', 'تسويق مدفوع', 'out', dMinus(5), dPlus(25), 6500, 'open')
  ];
  const tx = [
    { id: uid(), date: dMinus(68), accountId: accounts[1].id, desc: 'تحصيل INV-105', amount: 12000, dir: 'in', ref: 'INV-105' },
    { id: uid(), date: dMinus(30), accountId: accounts[1].id, desc: 'دفعة مقدمة — مشروع رواق', amount: 20000, dir: 'in', ref: 'INV-101' },
    { id: uid(), date: dMinus(28), accountId: accounts[0].id, desc: 'مصروفات مكتب', amount: 2400, dir: 'out', ref: '' },
    { id: uid(), date: dMinus(20), accountId: accounts[1].id, desc: 'تحصيل أكاديمية نور', amount: 10000, dir: 'in', ref: 'INV-102' },
    { id: uid(), date: dMinus(14), accountId: accounts[1].id, desc: 'سداد مورد الإكسسوارات', amount: 8000, dir: 'out', ref: 'BILL-21' },
    { id: uid(), date: dMinus(10), accountId: accounts[2].id, desc: 'تحصيل استوديو نهى', amount: 4500, dir: 'in', ref: 'INV-104' },
    { id: uid(), date: dMinus(6), accountId: accounts[1].id, desc: 'اشتراك أدوات', amount: 1600, dir: 'out', ref: 'BILL-23' },
    { id: uid(), date: dMinus(3), accountId: accounts[1].id, desc: 'تحصيل جزئي — مكتب الأمل', amount: 12000, dir: 'in', ref: 'INV-106' }
  ];
  return { accounts, invoices, tx, v: 1 };
}

/* ---------- computed ---------- */
const accBal = a => num(a.opening) + S.tx.filter(t => t.accountId === a.id && t.dir === 'in').reduce((x, t) => x + num(t.amount), 0)
  - S.tx.filter(t => t.accountId === a.id && t.dir === 'out').reduce((x, t) => x + num(t.amount), 0);
const cashTotal = () => S.accounts.reduce((a, x) => a + accBal(x), 0);
const openIn = () => S.invoices.filter(i => i.type === 'in' && i.status !== 'paid');
const openOut = () => S.invoices.filter(i => i.type === 'out' && i.status !== 'paid');
const ar = () => openIn().reduce((a, i) => a + num(i.amount), 0);
const ap = () => openOut().reduce((a, i) => a + num(i.amount), 0);
const overdue = () => S.invoices.filter(i => i.status !== 'paid' && i.due < today());
const overdueAmt = () => overdue().reduce((a, i) => a + num(i.amount), 0);
const daysLate = i => Math.max(0, Math.round((new Date(today()) - new Date(i.due)) / 86400000));
function aging() {
  const b = { a: 0, b: 0, c: 0, d: 0 };
  openIn().forEach(i => {
    const d = Math.round((new Date(today()) - new Date(i.due)) / 86400000);
    if (d <= 0) return;
    if (d <= 30) b.a += num(i.amount); else if (d <= 60) b.b += num(i.amount); else if (d <= 90) b.c += num(i.amount); else b.d += num(i.amount);
  });
  return b;
}
function forecastWeeks(n) {
  const out = [];
  for (let w = 0; w < n; w++) {
    const start = dPlus(w * 7), end = dPlus(w * 7 + 6);
    const fin = openIn().filter(i => i.due >= start && i.due <= end).reduce((a, i) => a + num(i.amount), 0);
    const fout = openOut().filter(i => i.due >= start && i.due <= end).reduce((a, i) => a + num(i.amount), 0);
    out.push({ start, end, fin, fout });
  }
  return out;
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
  else if (view === 'invoices') el.innerHTML = viewInvoices();
  else if (view === 'ledger') el.innerHTML = viewLedger();
  else el.innerHTML = viewForecast();
  bind();
}

function viewDash() {
  const ag = aging();
  const monthNet = S.tx.filter(t => t.date.slice(0, 7) === thisMonth()).reduce((a, t) => a + (t.dir === 'in' ? num(t.amount) : -num(t.amount)), 0);
  return `
  <h1>لوحة النقدية</h1>
  <p class="sub">${S.accounts.length} حسابات · ${S.invoices.length} فاتورة · ${S.tx.length} حركة</p>
  <div class="kpis">
    <div class="kpi"><div class="lab">الرصيد النقدي الحالي</div><div class="val">${money(cashTotal())}</div><div class="s2">ج.م في كل الحسابات</div></div>
    <div class="kpi"><div class="lab">مستحق لك (AR)</div><div class="val">${money(ar())}</div><div class="s2">${openIn().length} فاتورة مفتوحة</div></div>
    <div class="kpi ${overdueAmt() ? 'bad' : 'ok'}"><div class="lab">متأخر على العملاء</div><div class="val">${money(overdueAmt())}</div><div class="s2">${overdue().length} فاتورة متأخرة</div></div>
    <div class="kpi warn"><div class="lab">مستحق عليك (AP)</div><div class="val">${money(ap())}</div><div class="s2">${openOut().length} فاتورة مفتوحة</div></div>
    <div class="kpi ${monthNet >= 0 ? 'ok' : 'bad'}"><div class="lab">صافي حركة الشهر</div><div class="val">${money(monthNet)}</div><div class="s2">داخل − خارج</div></div>
  </div>

  <div class="panel">
    <div class="rowbar"><b>أرصدة الحسابات</b><div class="sp"></div><button class="btn sm" id="btnNewTx">+ حركة نقدية</button></div>
    <div class="accts">${S.accounts.map(a => `<div class="acc"><div class="nm">${a.name} · ${a.type}</div><div class="bal">${money(accBal(a))}</div>
      <div style="font-size:11.5px;color:var(--mut);margin-top:4px">رصيد افتتاحي ${money(a.opening)}</div></div>`).join('')}</div>
  </div>

  <div class="panel">
    <div class="rowbar"><b>أعمار المستحقات على العملاء</b><div class="sp"></div><span class="pill">إجمالي ${money(ar())}</span></div>
    <table><thead><tr><th>غير مستحق بعد</th><th>1–30 يوم</th><th>31–60 يوم</th><th>61–90 يوم</th><th>أكثر من 90</th></tr></thead>
    <tbody><tr><td>${money(openIn().filter(i => i.due >= today()).reduce((a, i) => a + num(i.amount), 0))}</td>
      <td>${money(ag.a)}</td><td>${money(ag.b)}</td><td>${money(ag.c)}</td><td style="color:var(--bad)">${money(ag.d)}</td></tr></tbody></table>
  </div>

  <div class="panel">
    <div class="rowbar"><b>أقرب استحقاقات</b></div>
    <table><thead><tr><th>الفاتورة</th><th>الطرف</th><th>النوع</th><th>الاستحقاق</th><th>المبلغ</th><th></th></tr></thead>
    <tbody>${[...openIn(), ...openOut()].sort((a, b) => a.due.localeCompare(b.due)).slice(0, 6).map(i => `<tr>
      <td>${i.no}</td><td>${i.party}</td><td>${i.type === 'in' ? '<span class="pill ok">لنا</span>' : '<span class="pill out">علينا</span>'}</td>
      <td>${i.due}${i.due < today() ? ` <span class="pill out">متأخر ${daysLate(i)} يوم</span>` : ''}</td>
      <td>${money(i.amount)}</td>
      <td><button class="btn sm" data-paid="${i.id}">تسوية</button></td></tr>`).join('') || '<tr><td colspan="6" class="empty">لا فواتير مفتوحة</td></tr>'}</tbody></table>
  </div>`;
}

function viewInvoices() {
  const rows = [...S.invoices].sort((a, b) => b.issue.localeCompare(a.issue));
  return `<div class="rowbar"><h1 style="margin:0">الفواتير والمستحقات</h1><div class="sp"></div>
    <button class="btn sm" id="csvInv">CSV</button><button class="btn dark" id="btnNewInv2">+ فاتورة</button></div>
  <div class="panel" style="margin-top:0">
    <table><thead><tr><th>الرقم</th><th>الطرف</th><th>النوع</th><th>الإصدار</th><th>الاستحقاق</th><th>المبلغ</th><th>الحالة</th><th></th></tr></thead>
    <tbody>${rows.map(i => `<tr>
      <td>${i.no}</td><td>${i.party}</td><td>${i.type === 'in' ? 'فاتورة بيع' : 'فاتورة شراء'}</td>
      <td>${i.issue}</td><td>${i.due}${i.status !== 'paid' && i.due < today() ? ` <span class="pill out">${daysLate(i)} يوم</span>` : ''}</td>
      <td>${money(i.amount)}</td>
      <td>${i.status === 'paid' ? '<span class="pill ok">مسددة</span>' : i.due < today() ? '<span class="pill out">متأخرة</span>' : '<span class="pill low">مفتوحة</span>'}</td>
      <td style="white-space:nowrap">${i.status !== 'paid' ? `<button class="btn sm" data-paid="${i.id}">تسوية</button>` : ''}
      <button class="btn sm danger" data-delinv="${i.id}">حذف</button></td></tr>`).join('')}</tbody></table>
  </div>`;
}

function viewLedger() {
  const rows = [...S.tx].sort((a, b) => b.date.localeCompare(a.date));
  const accName = id => (S.accounts.find(a => a.id === id) || {}).name || '—';
  return `<div class="rowbar"><h1 style="margin:0">الحركات النقدية</h1><div class="sp"></div>
    <button class="btn sm" id="csvTx">CSV</button><button class="btn dark" id="btnNewTx2">+ حركة</button></div>
  <div class="panel" style="margin-top:0">
    <table><thead><tr><th>التاريخ</th><th>الحساب</th><th>البيان</th><th>داخل</th><th>خارج</th><th>المرجع</th><th></th></tr></thead>
    <tbody>${rows.map(t => `<tr><td>${t.date}</td><td>${accName(t.accountId)}</td><td>${t.desc}</td>
      <td style="color:var(--ok)">${t.dir === 'in' ? money(t.amount) : ''}</td>
      <td style="color:var(--bad)">${t.dir === 'out' ? money(t.amount) : ''}</td>
      <td style="color:var(--mut)">${t.ref || '—'}</td>
      <td><button class="btn sm danger" data-deltx="${t.id}">حذف</button></td></tr>`).join('') || '<tr><td colspan="7" class="empty">لا توجد حركات</td></tr>'}</tbody></table>
  </div>`;
}

function viewForecast() {
  const wk = forecastWeeks(8);
  let run = cashTotal();
  const pts = [{ label: 'الآن', val: run }];
  wk.forEach((w, k) => { run += w.fin - w.fout; pts.push({ label: 'أسبوع ' + (k + 1), val: run }); });
  const max = Math.max(...pts.map(p => p.val), 1), min = Math.min(...pts.map(p => p.val), 0);
  const W = 900, H = 190, PAD = 26;
  const x = k => PAD + k * (W - PAD * 2) / (pts.length - 1);
  const y = v => H - PAD - (v - min) / (max - min || 1) * (H - PAD * 2);
  const line = pts.map((p, k) => (k ? 'L' : 'M') + x(k).toFixed(1) + ' ' + y(p.val).toFixed(1)).join(' ');
  const area = line + ` L${x(pts.length - 1).toFixed(1)} ${H - PAD} L${x(0).toFixed(1)} ${H - PAD} Z`;
  return `<h1>توقع التدفق النقدي</h1>
  <p class="sub">محسوب من الاستحقاقات المفتوحة — 8 أسابيع قدام. الرصيد الحالي ${money(cashTotal())} ج.م.</p>
  <div class="panel" style="margin-top:0">
    <svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <path d="${area}" fill="#1e3a8a33" stroke="none"></path>
      <path d="${line}" fill="none" stroke="#111827" stroke-width="2.5"></path>
      ${pts.map((p, k) => `<circle cx="${x(k).toFixed(1)}" cy="${y(p.val).toFixed(1)}" r="3.5" fill="#111827"></circle>`).join('')}
    </svg>
    <div class="legend">${pts.map(p => `<span>${p.label}: <b>${money(p.val)}</b></span>`).join('')}</div>
  </div>
  <div class="panel">
    <div class="rowbar"><b>تفصيل الأسابيع</b></div>
    <table><thead><tr><th>الأسبوع</th><th>من</th><th>إلى</th><th>متوقع داخل</th><th>متوقع خارج</th><th>الصافي</th><th>الرصيد المتوقع</th></tr></thead>
    <tbody>${(() => { let b = cashTotal(); return wk.map((w, k) => { b += w.fin - w.fout; return `<tr><td>${k + 1}</td><td>${w.start}</td><td>${w.end}</td>
      <td style="color:var(--ok)">${money(w.fin)}</td><td style="color:var(--bad)">${money(w.fout)}</td>
      <td>${money(w.fin - w.fout)}</td><td><b>${money(b)}</b></td></tr>`; }).join(''); })()}</tbody></table>
  </div>`;
}

/* ---------- actions ---------- */
function bind() {
  const g = id => $('#' + id);
  if (g('btnNewTx')) g('btnNewTx').onclick = txForm;
  if (g('btnNewTx2')) g('btnNewTx2').onclick = txForm;
  if (g('btnNewInv2')) g('btnNewInv2').onclick = invForm;
  if (g('csvInv')) g('csvInv').onclick = () => {
    const rows = [['الرقم', 'الطرف', 'النوع', 'الإصدار', 'الاستحقاق', 'المبلغ', 'الحالة']];
    S.invoices.forEach(i => rows.push([i.no, i.party, i.type, i.issue, i.due, i.amount, i.status]));
    download('invoices.csv', csv(rows), 'text/csv');
  };
  if (g('csvTx')) g('csvTx').onclick = () => {
    const rows = [['التاريخ', 'الحساب', 'البيان', 'داخل', 'خارج', 'المرجع']];
    S.tx.forEach(t => rows.push([t.date, (S.accounts.find(a => a.id === t.accountId) || {}).name, t.desc, t.dir === 'in' ? t.amount : '', t.dir === 'out' ? t.amount : '', t.ref]));
    download('cashbook.csv', csv(rows), 'text/csv');
  };
  $$('[data-paid]').forEach(b => b.onclick = () => {
    const i = S.invoices.find(x => x.id === b.dataset.paid);
    if (!i) return;
    i.status = 'paid'; i.paidOn = today();
    S.tx.push({ id: uid(), date: today(), accountId: S.accounts[1].id, desc: (i.type === 'in' ? 'تحصيل ' : 'سداد ') + i.no + ' — ' + i.party, amount: num(i.amount), dir: i.type === 'in' ? 'in' : 'out', ref: i.no });
    save(); render(); toast('تمت التسوية وتسجيل الحركة في البنك');
  });
  $$('[data-delinv]').forEach(b => b.onclick = () => { if (!confirm('حذف الفاتورة؟')) return; S.invoices = S.invoices.filter(x => x.id !== b.dataset.delinv); save(); render(); toast('تم الحذف'); });
  $$('[data-deltx]').forEach(b => b.onclick = () => { if (!confirm('حذف الحركة؟')) return; S.tx = S.tx.filter(x => x.id !== b.dataset.deltx); save(); render(); toast('تم الحذف'); });
}

function invForm() {
  openModal('فاتورة جديدة', `
    <div class="f2"><div class="field"><label>رقم الفاتورة</label><input name="no" value="INV-${100 + S.invoices.length + 1}" required></div>
    <div class="field"><label>النوع</label><select name="type"><option value="in">فاتورة بيع (لنا)</option><option value="out">فاتورة شراء (علينا)</option></select></div></div>
    <div class="field"><label>الطرف</label><input name="party" required></div>
    <div class="f3"><div class="field"><label>الإصدار</label><input type="date" name="issue" value="${today()}" required></div>
    <div class="field"><label>الاستحقاق</label><input type="date" name="due" value="${dPlus(30)}" required></div>
    <div class="field"><label>المبلغ</label><input type="number" step="0.01" name="amount" required></div></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ الفاتورة</button></div>`,
    d => { S.invoices.push({ id: uid(), no: d.no, party: d.party, type: d.type, issue: d.issue, due: d.due, amount: num(d.amount), status: 'open', paidOn: '' }); save(); render(); toast('تم إنشاء الفاتورة'); });
}

function txForm() {
  openModal('حركة نقدية', `
    <div class="f3"><div class="field"><label>التاريخ</label><input type="date" name="date" value="${today()}" required></div>
    <div class="field"><label>الحساب</label><select name="accountId">${S.accounts.map(a => `<option value="${a.id}">${a.name}</option>`).join('')}</select></div>
    <div class="field"><label>الاتجاه</label><select name="dir"><option value="in">داخل</option><option value="out">خارج</option></select></div></div>
    <div class="f2"><div class="field"><label>المبلغ</label><input type="number" step="0.01" name="amount" required></div>
    <div class="field"><label>المرجع</label><input name="ref"></div></div>
    <div class="field"><label>البيان</label><input name="desc" required></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ الحركة</button></div>`,
    d => { S.tx.push({ id: uid(), date: d.date, accountId: d.accountId, desc: d.desc, amount: num(d.amount), dir: d.dir, ref: d.ref || '' }); save(); render(); toast('تم تسجيل الحركة'); });
}

$$('.tab').forEach(t => t.onclick = () => { view = t.dataset.v; render(); });
$('#btnNewInv').onclick = invForm;
$('#modalClose').onclick = closeModal;
$('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
$('#btnBackup').onclick = () => download('fintrack-backup-' + today() + '.json', JSON.stringify(S, null, 2), 'application/json');
$('#btnRestore').onclick = () => $('#fileRestore').click();
$('#fileRestore').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { try { const d = JSON.parse(r.result); if (!d.invoices) throw 0; S = d; save(); render(); toast('تمت الاستعادة'); } catch (err) { toast('ملف غير صالح'); } };
  r.readAsText(f); e.target.value = '';
};
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

S = load(); save(); render();
