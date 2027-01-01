'use strict';
/* ClientSphere — عملاء ومشاريع وفواتير ومستحقات. يعمل في المتصفح، البيانات في localStorage. */
const KEY = 'clientsphere.v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const uid = () => Math.random().toString(36).slice(2, 9);
const num = n => Number(n) || 0;
const money = n => (Math.round(num(n) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const today = () => ymd(new Date());
const monthOf = s => (s || '').slice(0, 7);
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const dayDiff = (a, b) => Math.round((new Date(a) - new Date(b)) / 86400000);

let S = null, sel = null, tab = 'overview', q = '';

function load() {
  try { const r = localStorage.getItem(KEY); if (r) { const p = JSON.parse(r); if (p && p.clients) return p; } } catch (e) {}
  return seed();
}
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

function seed() {
  const c = (name, company, phone, email, tag, rate) => ({ id: uid(), name, company, phone, email, tag, rate, note: '' });
  const clients = [
    c('م. هشام عبد الله', 'مقاولات هشام', '01001234567', 'hisham@example.com', 'عقارات', 350),
    c('شركة رواق للتجارة', 'رواق', '01112223344', 'billing@rawaq.example', 'تجارة', 420),
    c('نهى سمير', 'استوديو نهى', '01098765432', 'noha@studio.example', 'تصميم', 300),
    c('أكاديمية نور', 'Noor Academy', '01555667788', 'admin@noor.example', 'تعليم', 380)
  ];
  const P = (ci, name, status, budget, start, end) => ({ id: uid(), clientId: clients[ci].id, name, status, budget, start, end });
  const projects = [
    P(0, 'موقع الشركة + لوحة إدارة', 'run', 18000, '2026-11-05', '2027-01-20'),
    P(0, 'تطبيق حصر الخامات', 'done', 26000, '2026-09-01', '2026-11-10'),
    P(1, 'متجر إلكتروني كامل', 'run', 42000, '2026-12-01', '2027-02-28'),
    P(2, 'هوية بصرية + سوشيال', 'run', 12500, '2026-12-10', '2027-01-15'),
    P(3, 'نظام تسجيل الطلاب', 'run', 30000, '2026-12-20', '2027-03-01')
  ];
  const inv = (ci, n, issue, due, items, status, paidOn) => ({ id: uid(), clientId: clients[ci].id, number: n, issue, due, items, status, paidOn: paidOn || '' });
  const invoices = [
    inv(0, 'INV-001', '2026-11-06', '2026-11-20', [{ desc: 'دفعة أولى — موقع الشركة', qty: 1, rate: 9000 }], 'paid', '2026-11-18'),
    inv(0, 'INV-002', '2026-12-10', '2026-12-25', [{ desc: 'مرحلة تانية — موقع الشركة', qty: 1, rate: 6000 }], 'sent'),
    inv(1, 'INV-003', '2026-12-05', '2026-12-20', [{ desc: 'تصميم متجر — دفعة أولى', qty: 1, rate: 15000 }], 'sent'),
    inv(1, 'INV-004', '2026-12-28', '2027-01-12', [{ desc: 'ساعات تطوير إضافية', qty: 12, rate: 420 }], 'draft'),
    inv(2, 'INV-005', '2026-12-15', '2026-12-30', [{ desc: 'هوية بصرية', qty: 1, rate: 8000 }, { desc: 'تصاميم سوشيال', qty: 6, rate: 400 }], 'over'),
    inv(3, 'INV-006', '2026-12-22', '2027-01-05', [{ desc: 'تحليل متطلبات نظام الطلاب', qty: 1, rate: 7000 }], 'paid', '2026-12-30')
  ];
  return { clients, projects, invoices, seq: 7, v: 1 };
}

/* ---------- computed ---------- */
const C = id => S.clients.find(c => c.id === id);
const invTotal = i => i.items.reduce((a, it) => a + num(it.qty) * num(it.rate), 0);
const isPaid = i => i.status === 'paid';
const isOver = i => !isPaid(i) && i.due < today();
const clientDue = cid => S.invoices.filter(i => i.clientId === cid && !isPaid(i)).reduce((a, i) => a + invTotal(i), 0);
const clientPaid = cid => S.invoices.filter(i => i.clientId === cid && isPaid(i)).reduce((a, i) => a + invTotal(i), 0);
const allDue = () => S.invoices.filter(i => !isPaid(i)).reduce((a, i) => a + invTotal(i), 0);
const allOver = () => S.invoices.filter(isOver).reduce((a, i) => a + invTotal(i), 0);
const monthPaid = () => S.invoices.filter(i => isPaid(i) && monthOf(i.paidOn) === monthOf(today())).reduce((a, i) => a + invTotal(i), 0);
const stPill = i => isPaid(i) ? '<span class="pill paid">مدفوعة</span>' : isOver(i) ? '<span class="pill over">متأخرة</span>' : i.status === 'sent' ? '<span class="pill sent">مُرسلة</span>' : '<span class="pill">مسودة</span>';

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

/* ---------- render ---------- */
function render() {
  const list = S.clients.filter(c => !q || (c.name + c.company + (c.phone || '')).includes(q));
  if (!sel || !C(sel)) sel = (list[0] || S.clients[0] || {}).id || null;
  const cur = C(sel);
  $('#app').innerHTML = `
  <div class="kpis">
    <div class="kpi ${allOver() ? 'bad' : 'ok'}"><div class="lab">مستحقات متأخرة</div><div class="val">${money(allOver())}</div><div class="s2">ج.م · ${S.invoices.filter(isOver).length} فاتورة</div></div>
    <div class="kpi"><div class="lab">إجمالي المستحق (كل العملاء)</div><div class="val">${money(allDue())}</div><div class="s2">ج.م غير محصّلة</div></div>
    <div class="kpi ok"><div class="lab">محصّل هذا الشهر</div><div class="val">${money(monthPaid())}</div><div class="s2">${MONTHS[new Date().getMonth()]} ${new Date().getFullYear()}</div></div>
    <div class="kpi"><div class="lab">عملاء + مشاريع نشطة</div><div class="val">${S.clients.length} / ${S.projects.filter(p => p.status === 'run').length}</div><div class="s2">عميل / مشروع جاري</div></div>
  </div>
  <div class="split">
    <div class="list">
      <div class="head"><input id="q" type="search" placeholder="بحث باسم العميل" value="${q}"><button class="btn sm" id="csvAll">CSV</button></div>
      <div class="clients">${list.length ? list.map(c => {
        const due = clientDue(c.id);
        return `<div class="citem ${c.id === sel ? 'on' : ''}" data-c="${c.id}">
          <span class="av">${(c.name || '?').trim().charAt(0)}</span>
          <div><div class="nm">${c.name}</div><div class="co">${c.company || '—'}</div></div>
          <div class="due ${due ? '' : 'zero'}">${due ? money(due) : 'لا مستحقات'}</div>
        </div>`;
      }).join('') : '<div class="empty">لا يوجد عملاء</div>'}</div>
    </div>
    <div class="detail">${cur ? detail(cur) : '<div class="empty">أضف عميلًا للبدء</div>'}</div>
  </div>`;
  bind();
}

function detail(c) {
  const invs = S.invoices.filter(i => i.clientId === c.id).sort((a, b) => b.issue.localeCompare(a.issue));
  const prs = S.projects.filter(p => p.clientId === c.id);
  const tabs = [['overview', 'نظرة عامة'], ['invoices', 'الفواتير'], ['projects', 'المشاريع']];
  return `
  <div class="dhead">
    <span class="av" style="width:44px;height:44px;flex:0 0 44px;font-size:18px">${(c.name || '?').charAt(0)}</span>
    <div><h2>${c.name}</h2>
      <div class="meta">${c.company || '—'} · ${c.phone || '—'} · ${c.email || '—'} ${c.tag ? '· ' + c.tag : ''}${c.rate ? ' · ساعة: ' + money(c.rate) + ' ج.م' : ''}</div></div>
    <div class="sp"></div>
    <div style="text-align:left">
      <div style="font-size:11.5px;color:var(--mut)">مستحق على العميل</div>
      <div style="font-size:20px;font-weight:800;color:${clientDue(c.id) ? 'var(--bad)' : 'var(--ok)'}">${money(clientDue(c.id))}</div>
    </div>
  </div>
  <div class="tabs">${tabs.map(([k, n]) => `<button class="tab ${tab === k ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('')}</div>
  <div id="panel">${tab === 'overview' ? overview(c, invs, prs) : tab === 'invoices' ? invoiceTab(c, invs) : projectTab(c, prs)}</div>`;
}

function overview(c, invs, prs) {
  const paid = clientPaid(c.id), due = clientDue(c.id);
  const total = paid + due;
  const pct = total ? Math.round(paid / total * 100) : 0;
  return `
  <div class="rowbar"><b>الملخص المالي</b><div class="sp"></div><span class="pill">${invs.length} فاتورة</span><span class="pill">${prs.length} مشروع</span></div>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin:8px 0 14px">
    <div class="kpi" style="border-top-color:var(--tan)"><div class="lab">إجمالي التعامل</div><div class="val">${money(total)}</div></div>
    <div class="kpi ok"><div class="lab">محصّل</div><div class="val">${money(paid)}</div></div>
    <div class="kpi ${due ? 'bad' : ''}"><div class="lab">متبقي</div><div class="val">${money(due)}</div></div>
  </div>
  <div style="height:10px;background:#f0f0f0;border-radius:99px;overflow:hidden;margin-bottom:16px"><i style="display:block;height:100%;width:${pct}%;background:#111827"></i></div>
  <table><thead><tr><th>آخر الفواتير</th><th>الاستحقاق</th><th>المبلغ</th><th>الحالة</th></tr></thead>
  <tbody>${invs.slice(0, 4).length ? invs.slice(0, 4).map(i => `<tr><td>${i.number}</td><td>${i.due}</td><td>${money(invTotal(i))}</td><td>${stPill(i)}</td></tr>`).join('') : '<tr><td colspan="4" class="empty">لا فواتير</td></tr>'}</tbody></table>`;
}

function invoiceTab(c, invs) {
  return `<div class="rowbar"><b>فواتير ${c.name}</b><div class="sp"></div>
    <button class="btn sm" data-add="invoice">+ فاتورة</button></div>
  <table><thead><tr><th>الرقم</th><th>الإصدار</th><th>الاستحقاق</th><th>المبلغ</th><th>الحالة</th><th></th></tr></thead>
  <tbody>${invs.length ? invs.map(i => `<tr>
    <td>${i.number}</td><td>${i.issue}</td>
    <td>${i.due}${!isPaid(i) && i.due < today() ? ` <span class="pill over">+${dayDiff(today(), i.due)} يوم</span>` : ''}</td>
    <td>${money(invTotal(i))}</td><td>${stPill(i)}</td>
    <td style="white-space:nowrap">
      ${isPaid(i) ? '' : `<button class="btn sm" data-pay="${i.id}">تحصيل</button>`}
      <button class="btn sm danger" data-del="invoice" data-id="${i.id}">حذف</button>
    </td></tr>`).join('') : '<tr><td colspan="6" class="empty">لا توجد فواتير لهذا العميل</td></tr>'}</tbody></table>`;
}

function projectTab(c, prs) {
  const st = p => p.status === 'run' ? '<span class="pill sent">جاري</span>' : p.status === 'done' ? '<span class="pill paid">مُسلَّم</span>' : '<span class="pill">متوقف</span>';
  return `<div class="rowbar"><b>مشاريع ${c.name}</b><div class="sp"></div>
    <button class="btn sm" data-add="project">+ مشروع</button></div>
  <table><thead><tr><th>المشروع</th><th>الميزانية</th><th>من</th><th>إلى</th><th>الحالة</th><th></th></tr></thead>
  <tbody>${prs.length ? prs.map(p => `<tr><td>${p.name}</td><td>${money(p.budget)}</td><td>${p.start}</td><td>${p.end}</td><td>${st(p)}</td>
    <td><button class="btn sm danger" data-del="project" data-id="${p.id}">حذف</button></td></tr>`).join('') : '<tr><td colspan="6" class="empty">لا توجد مشاريع</td></tr>'}</tbody></table>`;
}

/* ---------- events ---------- */
function bind() {
  $$('[data-c]').forEach(el => el.onclick = () => { sel = el.dataset.c; tab = 'overview'; render(); });
  const qi = $('#q');
  if (qi) qi.oninput = e => { q = e.target.value.trim(); const pos = e.target.selectionStart; render(); const n = $('#q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } };
  const csvAll = $('#csvAll');
  if (csvAll) csvAll.onclick = () => {
    const rows = [['الفاتورة', 'العميل', 'الإصدار', 'الاستحقاق', 'المبلغ', 'الحالة', 'تاريخ التحصيل']];
    S.invoices.forEach(i => rows.push([i.number, (C(i.clientId) || {}).name || '', i.issue, i.due, invTotal(i), isPaid(i) ? 'مدفوعة' : isOver(i) ? 'متأخرة' : i.status, i.paidOn]));
    download('invoices.csv', csv(rows), 'text/csv');
  };
  $$('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
  $$('[data-add]').forEach(b => b.onclick = () => {
    const c = C(sel);
    if (b.dataset.add === 'invoice') newInvoice(c);
    if (b.dataset.add === 'project') newProject(c);
  });
  $$('[data-pay]').forEach(b => b.onclick = () => {
    const i = S.invoices.find(x => x.id === b.dataset.pay);
    if (!i) return;
    i.status = 'paid'; i.paidOn = today(); save(); render(); toast('تم تسجيل التحصيل');
  });
  $$('[data-del]').forEach(b => b.onclick = () => {
    if (!confirm('تأكيد الحذف؟')) return;
    const kind = b.dataset.del, id = b.dataset.id;
    if (kind === 'invoice') S.invoices = S.invoices.filter(x => x.id !== id);
    if (kind === 'project') S.projects = S.projects.filter(x => x.id !== id);
    save(); render(); toast('تم الحذف');
  });
}

function newInvoice(c) {
  const rowHTML = () => `<div class="irow"><input name="desc" placeholder="البيان"><input type="number" name="qty" value="1" step="0.5"><input type="number" name="rate" placeholder="السعر"><button type="button" class="btn sm" data-rm>×</button></div>`;
  openModal('فاتورة جديدة — ' + c.name, `
    <div class="f3">
      <div class="field"><label>رقم الفاتورة</label><input name="number" value="INV-${String(S.seq).padStart(3, '0')}" required></div>
      <div class="field"><label>تاريخ الإصدار</label><input type="date" name="issue" value="${today()}" required></div>
      <div class="field"><label>تاريخ الاستحقاق</label><input type="date" name="due" value="${today()}" required></div>
    </div>
    <div class="field"><label>البنود</label><div class="items" id="items">${rowHTML()}</div>
      <button type="button" class="btn sm" id="addRow" style="align-self:flex-start">+ بند</button></div>
    <div class="tot"><span>الإجمالي</span><span id="totVal">0</span></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ الفاتورة</button></div>`,
    (d, f) => {
      const items = [];
      $$('#items .irow', f).forEach(r => {
        const desc = r.querySelector('[name=desc]').value.trim();
        const qty = num(r.querySelector('[name=qty]').value);
        const rate = num(r.querySelector('[name=rate]').value);
        if (desc) items.push({ desc, qty, rate });
      });
      if (!items.length) { toast('أضف بندًا واحدًا'); return false; }
      S.invoices.push({ id: uid(), clientId: c.id, number: d.number, issue: d.issue, due: d.due, items, status: 'draft', paidOn: '' });
      S.seq = Math.max(S.seq + 1, 1); save(); tab = 'invoices'; render(); toast('تم إنشاء الفاتورة');
    });
  const recalc = () => {
    let t = 0;
    $$('#items .irow', $('#modalForm')).forEach(r => { t += num(r.querySelector('[name=qty]').value) * num(r.querySelector('[name=rate]').value); });
    $('#totVal').textContent = money(t) + ' ج.م';
  };
  $('#addRow').onclick = () => { $('#items').insertAdjacentHTML('beforeend', rowHTML()); recalc(); };
  $('#items').addEventListener('click', e => { if (e.target.dataset.rm !== undefined) { if ($('#items').children.length > 1) { e.target.closest('.irow').remove(); recalc(); } } });
  $('#items').addEventListener('input', recalc);
  recalc();
}

function newProject(c) {
  openModal('مشروع جديد — ' + c.name, `
    <div class="field"><label>اسم المشروع</label><input name="name" required></div>
    <div class="f3"><div class="field"><label>الميزانية</label><input type="number" name="budget" required></div>
    <div class="field"><label>من</label><input type="date" name="start" value="${today()}" required></div>
    <div class="field"><label>إلى</label><input type="date" name="end" required></div></div>
    <div class="field"><label>الحالة</label><select name="status"><option value="run">جاري</option><option value="done">مُسلَّم</option><option value="hold">متوقف</option></select></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ</button></div>`,
    d => {
      S.projects.push({ id: uid(), clientId: c.id, name: d.name, budget: num(d.budget), start: d.start, end: d.end, status: d.status });
      save(); tab = 'projects'; render(); toast('تمت إضافة المشروع');
    });
}

function newClientForm() {
  openModal('عميل جديد', `
    <div class="f2"><div class="field"><label>الاسم</label><input name="name" required></div>
    <div class="field"><label>الشركة</label><input name="company"></div></div>
    <div class="f2"><div class="field"><label>التليفون</label><input name="phone"></div>
    <div class="field"><label>الإيميل</label><input name="email" type="email"></div></div>
    <div class="f2"><div class="field"><label>التصنيف</label><input name="tag" placeholder="تصميم، برمجة، تجارة..."></div>
    <div class="field"><label>سعر الساعة</label><input type="number" name="rate"></div></div>
    <div class="formfoot"><button class="btn dark" type="submit">إضافة</button></div>`,
    d => {
      const c = { id: uid(), name: d.name, company: d.company || '', phone: d.phone || '', email: d.email || '', tag: d.tag || '', rate: num(d.rate), note: '' };
      S.clients.push(c); sel = c.id; tab = 'overview'; save(); render(); toast('تمت إضافة العميل');
    });
}

$('#modalClose').onclick = closeModal;
$('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
$('#btnNewClient').onclick = newClientForm;
$('#btnBackup').onclick = () => download('clientsphere-backup-' + today() + '.json', JSON.stringify(S, null, 2), 'application/json');
$('#btnRestore').onclick = () => $('#fileRestore').click();
$('#fileRestore').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { try { const d = JSON.parse(r.result); if (!d.clients) throw 0; S = d; sel = null; save(); render(); toast('تمت الاستعادة'); } catch (err) { toast('ملف غير صالح'); } };
  r.readAsText(f); e.target.value = '';
};
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

S = load(); save(); render();
