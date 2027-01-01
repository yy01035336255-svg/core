'use strict';
/* BuildFlow — إدارة مشاريع المقاولات والتشطيبات. يعمل في المتصفح، البيانات في localStorage. */
const KEY = 'buildflow.v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const uid = () => Math.random().toString(36).slice(2, 9);
const num = n => Number(n) || 0;
const money = n => (Math.round(num(n) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const today = () => ymd(new Date());

let S = null;
let tab = 'stages';

function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) { const p = JSON.parse(raw); if (p && p.projects) return p; } } catch (e) {}
  return seed();
}
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

function seed() {
  const mk = (name, client, budget, start, end, status) => ({
    id: uid(), name, client, budget, start, end, status,
    stages: [], expenses: [], materials: [], labor: [], claims: []
  });
  const d = (m, day) => ymd(new Date(2026, m, day));
  const p1 = mk('فيلا التجمع — تشطيب كامل', 'م. هشام عبد الله', 850000, d(7, 1), d(11, 30), 'run');
  p1.stages = [
    { id: uid(), name: 'أعمال كهرباء', planCost: 120000, pct: 100 },
    { id: uid(), name: 'أعمال سباكة', planCost: 90000, pct: 80 },
    { id: uid(), name: 'محارة ودهانات', planCost: 210000, pct: 45 },
    { id: uid(), name: 'أرضيات ورخام', planCost: 180000, pct: 20 },
    { id: uid(), name: 'نجارة وأبواب', planCost: 150000, pct: 0 }
  ];
  p1.materials = [
    { id: uid(), date: d(7, 12), name: 'كابل كهرباء 4مم', qty: 400, unit: 'متر', unitCost: 42, stageId: p1.stages[0].id },
    { id: uid(), date: d(8, 3), name: 'مواسير PVC', qty: 120, unit: 'قطعة', unitCost: 85, stageId: p1.stages[1].id },
    { id: uid(), date: d(9, 9), name: 'أسمنت', qty: 200, unit: 'شيكارة', unitCost: 105, stageId: p1.stages[2].id },
    { id: uid(), date: d(10, 15), name: 'سيراميك أرضيات', qty: 320, unit: 'متر', unitCost: 190, stageId: p1.stages[3].id }
  ];
  p1.labor = [
    { id: uid(), date: d(8, 5), worker: 'ورشة الكهرباء — أسطى محمود', days: 26, rate: 850, stageId: p1.stages[0].id },
    { id: uid(), date: d(9, 20), worker: 'ورشة السباكة', days: 18, rate: 800, stageId: p1.stages[1].id },
    { id: uid(), date: d(10, 28), worker: 'نجار مسلح + محارة', days: 22, rate: 700, stageId: p1.stages[2].id }
  ];
  p1.expenses = [
    { id: uid(), date: d(8, 1), desc: 'نقل ومشالين', amount: 4500, stageId: '' },
    { id: uid(), date: d(9, 15), desc: 'إشراف هندسي', amount: 12000, stageId: '' },
    { id: uid(), date: d(11, 2), desc: 'معدات تأجير سقالة', amount: 3800, stageId: '' }
  ];
  p1.claims = [
    { id: uid(), date: d(8, 1), amount: 200000, note: 'دفعة أولى' },
    { id: uid(), date: d(10, 1), amount: 250000, note: 'مستخلص أول' }
  ];

  const p2 = mk('محل تجاري — مول أكتوبر', 'شركة رواق للتجارة', 320000, d(9, 10), d(12, 20), 'late');
  p2.stages = [
    { id: uid(), name: 'تكسير وتجهيز', planCost: 45000, pct: 100 },
    { id: uid(), name: 'أرضيات وإضاءة', planCost: 130000, pct: 90 },
    { id: uid(), name: 'واجهة وديكور', planCost: 145000, pct: 35 }
  ];
  p2.materials = [
    { id: uid(), date: d(9, 18), name: 'أرضية إيبوكسي', qty: 90, unit: 'متر', unitCost: 320, stageId: p2.stages[1].id },
    { id: uid(), date: d(11, 4), name: 'إضاءة LED', qty: 60, unit: 'قطعة', unitCost: 145, stageId: p2.stages[1].id },
    { id: uid(), date: d(11, 25), name: 'ألواح MDF للواجهة', qty: 40, unit: 'لوح', unitCost: 410, stageId: p2.stages[2].id }
  ];
  p2.labor = [
    { id: uid(), date: d(9, 30), worker: 'ورشة ديكور', days: 30, rate: 750, stageId: p2.stages[1].id }
  ];
  p2.expenses = [{ id: uid(), date: d(10, 5), desc: 'تصاريح وإدارة موقع', amount: 9000, stageId: '' }];
  p2.claims = [{ id: uid(), date: d(10, 10), amount: 150000, note: 'دفعة تعاقد' }];

  const p3 = mk('شقة سكنية — حدائق أكتوبر', 'أ. سارة فؤاد', 240000, d(6, 1), d(9, 15), 'done');
  p3.stages = [
    { id: uid(), name: 'كهرباء', planCost: 40000, pct: 100 },
    { id: uid(), name: 'سباكة', planCost: 30000, pct: 100 },
    { id: uid(), name: 'تشطيبات نهائية', planCost: 170000, pct: 100 }
  ];
  p3.materials = [{ id: uid(), date: d(7, 10), name: 'مستلزمات تشطيب متنوعة', qty: 1, unit: 'دفعة', unitCost: 62000, stageId: p3.stages[2].id }];
  p3.labor = [{ id: uid(), date: d(8, 1), worker: 'فريق متكامل', days: 45, rate: 600, stageId: p3.stages[2].id }];
  p3.expenses = [{ id: uid(), date: d(8, 20), desc: 'دهانات إضافية', amount: 6500, stageId: p3.stages[2].id }];
  p3.claims = [{ id: uid(), date: d(7, 1), amount: 120000, note: 'دفعة أولى' }, { id: uid(), date: d(9, 10), amount: 120000, note: 'الدفعة الأخيرة' }];

  const p4 = mk('كمبوند النخيل — 3 فيلات', 'مجموعة النخيل العقارية', 2100000, d(11, 1), '2027-08-01', 'run');
  p4.stages = [
    { id: uid(), name: 'هياكل خرسانية', planCost: 900000, pct: 60 },
    { id: uid(), name: 'محارة وبلوك', planCost: 500000, pct: 20 },
    { id: uid(), name: 'تشطيبات', planCost: 700000, pct: 0 }
  ];
  p4.materials = [{ id: uid(), date: d(11, 20), name: 'حديد تسليح', qty: 55, unit: 'طن', unitCost: 21000, stageId: p4.stages[0].id }];
  p4.labor = [{ id: uid(), date: d(11, 28), worker: 'مقاول باطن — هيكل', days: 60, rate: 1200, stageId: p4.stages[0].id }];
  p4.claims = [{ id: uid(), date: d(11, 25), amount: 600000, note: 'دفعة توقيع' }];

  return { projects: [p4, p1, p2, p3], v: 1 };
}

/* ---------- computations ---------- */
const P = id => S.projects.find(p => p.id === id);
const matCost = m => num(m.qty) * num(m.unitCost);
const labCost = l => num(l.days) * num(l.rate);
const spent = p => p.expenses.reduce((a, e) => a + num(e.amount), 0)
  + p.materials.reduce((a, m) => a + matCost(m), 0)
  + p.labor.reduce((a, l) => a + labCost(l), 0);
const progress = p => {
  const tot = p.stages.reduce((a, s) => a + num(s.planCost), 0);
  if (!tot) return 0;
  return Math.round(p.stages.reduce((a, s) => a + num(s.planCost) * num(s.pct) / 100, 0) / tot * 100);
};
const collected = p => p.claims.reduce((a, c) => a + num(c.amount), 0);
const stageName = (p, id) => (p.stages.find(s => s.id === id) || {}).name || 'عام';
const statusTag = s => s === 'run' ? '<span class="tag run">جاري</span>' : s === 'late' ? '<span class="tag late">متأخر</span>' : '<span class="tag done">مُسلَّم</span>';

function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(t._h); t._h = setTimeout(() => t.hidden = true, 2200); }
function download(name, text, type) {
  const b = new Blob(['\ufeff' + text], { type: (type || 'text/plain') + ';charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1200);
}
function csv(rows) { return rows.map(r => r.map(c => { const v = c == null ? '' : String(c); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',')).join('\n'); }

function openModal(title, html, onSubmit) {
  $('#modalTitle').textContent = title;
  const f = $('#modalForm'); f.innerHTML = html;
  $('#modal').hidden = false;
  f.onsubmit = e => { e.preventDefault(); const d = Object.fromEntries(new FormData(f).entries()); if (onSubmit(d, f) !== false) $('#modal').hidden = true; };
  const first = f.querySelector('input,select'); if (first) setTimeout(() => first.focus(), 40);
}
const closeModal = () => { $('#modal').hidden = true; };

/* ---------- routing ---------- */
function route() {
  const h = location.hash.replace(/^#\/?/, '');
  if (h.startsWith('p/')) renderProject(h.slice(2));
  else renderList();
}
window.addEventListener('hashchange', () => { tab = 'stages'; route(); });

/* ---------- list view ---------- */
function renderList() {
  const ps = S.projects;
  const totalBudget = ps.reduce((a, p) => a + num(p.budget), 0);
  const totalSpent = ps.reduce((a, p) => a + spent(p), 0);
  const totalCollected = ps.reduce((a, p) => a + collected(p), 0);
  const over = ps.filter(p => spent(p) > num(p.budget));
  $('#app').innerHTML = `
  <h1>لوحة المشاريع</h1>
  <p class="sub">${ps.length} مشاريع · التكاليف بتتحسب من الخامات والعمالة والمصروفات المسجلة</p>
  <div class="grid kpis">
    <div class="kpi"><div class="lab">إجمالي التعاقدات</div><div class="val">${money(totalBudget)}</div><div class="sub2">ج.م</div></div>
    <div class="kpi"><div class="lab">إجمالي التكلفة الفعلية</div><div class="val">${money(totalSpent)}</div><div class="sub2">${totalBudget ? Math.round(totalSpent / totalBudget * 100) : 0}% من التعاقدات</div></div>
    <div class="kpi ${totalCollected < totalSpent ? 'bad' : 'ok'}"><div class="lab">المحصّل من العملاء</div><div class="val">${money(totalCollected)}</div><div class="sub2">${totalCollected < totalSpent ? 'أقل من التكلفة' : 'يغطي التكلفة'}</div></div>
    <div class="kpi ${over.length ? 'bad' : 'ok'}"><div class="lab">مشاريع فوق الميزانية</div><div class="val">${over.length}</div><div class="sub2">${over.length ? over.map(p => p.name).join(' · ') : 'كل المشاريع داخل الميزانية'}</div></div>
  </div>

  <div class="rowbar" style="margin-top:20px">
    <h1 style="font-size:17px;margin:0">المشاريع</h1>
    <div class="sp"></div>
    <button class="btn sm" id="csvAll">تصدير كل التكاليف CSV</button>
  </div>
  <div class="grid projects">
    ${ps.map(p => {
      const sp = spent(p), pr = progress(p), over2 = sp > num(p.budget);
      return `<div class="pcard" data-open="${p.id}">
        <h3>${p.name}</h3>
        <div class="cl">${p.client} · ${p.start} – ${p.end} ${statusTag(p.status)}</div>
        <div class="prog"><i style="width:${pr}%"></i></div>
        <div class="pline"><span>الإنجاز ${pr}%</span><span>${money(sp)} / ${money(p.budget)} ج.م</span></div>
        <div class="pline" style="margin-top:6px">
          <span>${p.stages.length} مراحل</span>
          <span style="color:${over2 ? 'var(--bad)' : 'var(--ok)'}">${over2 ? 'تجاوز الميزانية' : 'داخل الميزانية'}</span>
        </div>
      </div>`;
    }).join('')}
  </div>`;
  $('#csvAll').onclick = () => {
    const rows = [['المشروع', 'العميل', 'الميزانية', 'التكلفة الفعلية', 'الإنجاز %', 'المحصّل']];
    ps.forEach(p => rows.push([p.name, p.client, p.budget, spent(p), progress(p), collected(p)]));
    download('projects.csv', csv(rows), 'text/csv');
  };
  $$('.pcard').forEach(c => c.onclick = () => { location.hash = '#/p/' + c.dataset.open; });
}

/* ---------- project view ---------- */
function renderProject(id) {
  const p = P(id);
  if (!p) { location.hash = '#/'; return; }
  const sp = spent(p), pr = progress(p), col = collected(p);
  const tabs = [['stages', 'المراحل'], ['materials', 'الخامات'], ['labor', 'العمالة'], ['expenses', 'المصروفات'], ['claims', 'المستخلصات'], ['report', 'تقرير المشروع']];
  $('#app').innerHTML = `
  <button class="back" id="back">– كل المشاريع</button>
  <h1>${p.name} ${statusTag(p.status)}</h1>
  <p class="sub">${p.client} · من ${p.start} إلى ${p.end}</p>
  <div class="grid kpis">
    <div class="kpi"><div class="lab">قيمة التعاقد</div><div class="val">${money(p.budget)}</div><div class="sub2">ج.م</div></div>
    <div class="kpi ${sp > num(p.budget) ? 'bad' : ''}"><div class="lab">التكلفة الفعلية</div><div class="val">${money(sp)}</div><div class="sub2">${p.budget ? Math.round(sp / num(p.budget) * 100) : 0}% من التعاقد</div></div>
    <div class="kpi"><div class="lab">المتبقي في الميزانية</div><div class="val" style="color:${num(p.budget) - sp < 0 ? 'var(--bad)' : 'var(--ok)'}">${money(num(p.budget) - sp)}</div><div class="sub2">ج.م</div></div>
    <div class="kpi"><div class="lab">نسبة الإنجاز</div><div class="val">${pr}%</div><div class="sub2">محسوبة بأوزان المراحل</div></div>
    <div class="kpi"><div class="lab">محصّل من العميل</div><div class="val">${money(col)}</div><div class="sub2">${p.claims.length} مستخلص</div></div>
  </div>

  <div class="tabs">${tabs.map(([k, n]) => `<button class="tab ${tab === k ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('')}</div>
  <div id="panel"></div>`;
  $('#back').onclick = () => location.hash = '#/';
  $$('.tab').forEach(b => b.onclick = () => { tab = b.dataset.tab; renderProject(id); });
  const el = $('#panel');
  if (tab === 'stages') el.innerHTML = tabStages(p);
  else if (tab === 'materials') el.innerHTML = tabMaterials(p);
  else if (tab === 'labor') el.innerHTML = tabLabor(p);
  else if (tab === 'expenses') el.innerHTML = tabExpenses(p);
  else if (tab === 'claims') el.innerHTML = tabClaims(p);
  else el.innerHTML = tabReport(p);
  bindProject(p);
}

function tabStages(p) {
  const tot = p.stages.reduce((a, s) => a + num(s.planCost), 0);
  const sp = spent(p);
  return `<div class="panel">
    <div class="rowbar"><b>المراحل والتقدم</b><div class="sp"></div>
      <button class="btn sm" data-add="stage">+ مرحلة</button></div>
    <table><thead><tr><th>المرحلة</th><th>الميزانية</th><th>التكلفة الفعلية</th><th>الإنجاز</th><th>تحديث</th><th></th></tr></thead>
      <tbody>${p.stages.length ? p.stages.map(s => {
        const sc = p.materials.filter(m => m.stageId === s.id).reduce((a, m) => a + matCost(m), 0)
          + p.labor.filter(l => l.stageId === s.id).reduce((a, l) => a + labCost(l), 0)
          + p.expenses.filter(e => e.stageId === s.id).reduce((a, e) => a + num(e.amount), 0);
        return `<tr>
          <td>${s.name}</td><td>${money(s.planCost)}</td>
          <td style="color:${sc > num(s.planCost) ? 'var(--bad)' : 'inherit'}">${money(sc)}</td>
          <td style="min-width:110px"><div class="prog" style="margin:0"><i style="width:${num(s.pct)}%"></i></div><span style="font-size:11px;color:var(--mut)">${s.pct}%</span></td>
          <td><input type="range" min="0" max="100" step="5" value="${num(s.pct)}" data-pct="${s.id}" style="width:110px"></td>
          <td><button class="btn sm danger" data-del="stage" data-id="${s.id}">حذف</button></td>
        </tr>`;
      }).join('') : '<tr><td colspan="6" class="empty">لا توجد مراحل — أضف مرحلة</td></tr>'}</tbody></table>
    <div class="rowbar" style="margin-top:14px"><span class="tag">إجمالي ميزانية المراحل ${money(tot)} ج.م</span><span class="tag">التكلفة الفعلية ${money(sp)} ج.م</span></div>
  </div>`;
}

function tabMaterials(p) {
  const t = p.materials.reduce((a, m) => a + matCost(m), 0);
  return `<div class="panel">
    <div class="rowbar"><b>الخامات المستخدمة</b><div class="sp"></div><span class="tag">${money(t)} ج.م</span><button class="btn sm" data-add="material">+ خامة</button></div>
    <table><thead><tr><th>التاريخ</th><th>الخامة</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th><th>المرحلة</th><th></th></tr></thead>
    <tbody>${p.materials.length ? [...p.materials].sort((a, b) => b.date.localeCompare(a.date)).map(m => `<tr>
      <td>${m.date}</td><td>${m.name}</td><td>${m.qty} ${m.unit}</td><td>${money(m.unitCost)}</td><td>${money(matCost(m))}</td><td>${stageName(p, m.stageId)}</td>
      <td><button class="btn sm danger" data-del="material" data-id="${m.id}">حذف</button></td></tr>`).join('') : '<tr><td colspan="7" class="empty">لا توجد خامات مسجلة</td></tr>'}</tbody></table>
  </div>`;
}

function tabLabor(p) {
  const t = p.labor.reduce((a, l) => a + labCost(l), 0);
  return `<div class="panel">
    <div class="rowbar"><b>العمالة والورش</b><div class="sp"></div><span class="tag">${money(t)} ج.م</span><button class="btn sm" data-add="labor">+ عمالة</button></div>
    <table><thead><tr><th>التاريخ</th><th>الورشة / العامل</th><th>أيام</th><th>يومية</th><th>الإجمالي</th><th>المرحلة</th><th></th></tr></thead>
    <tbody>${p.labor.length ? [...p.labor].sort((a, b) => b.date.localeCompare(a.date)).map(l => `<tr>
      <td>${l.date}</td><td>${l.worker}</td><td>${l.days}</td><td>${money(l.rate)}</td><td>${money(labCost(l))}</td><td>${stageName(p, l.stageId)}</td>
      <td><button class="btn sm danger" data-del="labor" data-id="${l.id}">حذف</button></td></tr>`).join('') : '<tr><td colspan="7" class="empty">لا توجد عمالة مسجلة</td></tr>'}</tbody></table>
  </div>`;
}

function tabExpenses(p) {
  const t = p.expenses.reduce((a, e) => a + num(e.amount), 0);
  return `<div class="panel">
    <div class="rowbar"><b>مصروفات عامة على المشروع</b><div class="sp"></div><span class="tag">${money(t)} ج.م</span><button class="btn sm" data-add="expense">+ مصروف</button></div>
    <table><thead><tr><th>التاريخ</th><th>البيان</th><th>المبلغ</th><th>المرحلة</th><th></th></tr></thead>
    <tbody>${p.expenses.length ? [...p.expenses].sort((a, b) => b.date.localeCompare(a.date)).map(e => `<tr>
      <td>${e.date}</td><td>${e.desc}</td><td>${money(e.amount)}</td><td>${stageName(p, e.stageId)}</td>
      <td><button class="btn sm danger" data-del="expense" data-id="${e.id}">حذف</button></td></tr>`).join('') : '<tr><td colspan="5" class="empty">لا توجد مصروفات</td></tr>'}</tbody></table>
  </div>`;
}

function tabClaims(p) {
  const t = collected(p);
  return `<div class="panel">
    <div class="rowbar"><b>المستخلصات والدفعات المحصلة</b><div class="sp"></div><span class="tag">${money(t)} ج.م من ${money(p.budget)}</span><button class="btn sm" data-add="claim">+ مستخلص</button></div>
    <div class="prog" style="height:12px"><i style="width:${num(p.budget) ? Math.min(100, Math.round(t / num(p.budget) * 100)) : 0}%"></i></div>
    <table><thead><tr><th>التاريخ</th><th>البيان</th><th>المبلغ</th><th></th></tr></thead>
    <tbody>${p.claims.length ? [...p.claims].sort((a, b) => b.date.localeCompare(a.date)).map(c => `<tr>
      <td>${c.date}</td><td>${c.note || '—'}</td><td>${money(c.amount)}</td>
      <td><button class="btn sm danger" data-del="claim" data-id="${c.id}">حذف</button></td></tr>`).join('') : '<tr><td colspan="4" class="empty">لا توجد مستخلصات</td></tr>'}</tbody></table>
  </div>`;
}

function tabReport(p) {
  const sp = spent(p);
  const mat = p.materials.reduce((a, m) => a + matCost(m), 0);
  const lab = p.labor.reduce((a, l) => a + labCost(l), 0);
  const exp = p.expenses.reduce((a, e) => a + num(e.amount), 0);
  const col = collected(p);
  const margin = num(p.budget) - sp;
  const pctOfBudget = num(p.budget) ? Math.round(sp / num(p.budget) * 100) : 0;
  return `<div class="panel">
    <div class="rowbar"><b>تقرير المشروع</b><div class="sp"></div><button class="btn sm" data-add="csv">تصدير CSV</button></div>
    <table><tbody>
      <tr><td>قيمة التعاقد</td><td style="text-align:left">${money(p.budget)}</td></tr>
      <tr><td>الخامات</td><td style="text-align:left">${money(mat)}</td></tr>
      <tr><td>العمالة</td><td style="text-align:left">${money(lab)}</td></tr>
      <tr><td>مصروفات أخرى</td><td style="text-align:left">${money(exp)}</td></tr>
      <tr><td><b>إجمالي التكلفة</b></td><td style="text-align:left"><b>${money(sp)}</b> (${pctOfBudget}%)</td></tr>
      <tr><td><b>هامش متوقع</b></td><td style="text-align:left"><b style="color:${margin < 0 ? 'var(--bad)' : 'var(--ok)'}">${money(margin)}</b></td></tr>
      <tr><td>المحصّل من العميل</td><td style="text-align:left">${money(col)}</td></tr>
      <tr><td>المتبقي على العميل</td><td style="text-align:left">${money(num(p.budget) - col)}</td></tr>
    </tbody></table>
    <div class="rowbar" style="margin-top:16px"><b>التكلفة حسب المرحلة</b></div>
    ${p.stages.map(s => {
      const sc = p.materials.filter(m => m.stageId === s.id).reduce((a, m) => a + matCost(m), 0)
        + p.labor.filter(l => l.stageId === s.id).reduce((a, l) => a + labCost(l), 0)
        + p.expenses.filter(e => e.stageId === s.id).reduce((a, e) => a + num(e.amount), 0);
      const w = num(s.planCost) ? Math.min(100, Math.round(sc / num(s.planCost) * 100)) : 0;
      return `<div class="hbar"><span>${s.name}</span>
        <span class="track"><i style="width:${w}%"></i><b style="right:${Math.min(100, num(s.planCost) && sp ? Math.round(num(s.planCost) / Math.max(sp, num(s.planCost)) * 100) : 0)}%"></b></span>
        <span class="num">${money(sc)} / ${money(s.planCost)}</span></div>`;
    }).join('')}
  </div>`;
}

/* ---------- forms ---------- */
function stageOptions(p) {
  return `<option value="">عام (بدون مرحلة)</option>` + p.stages.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
}

function bindProject(p) {
  $$('[data-add]').forEach(b => b.onclick = () => {
    const kind = b.dataset.add;
    if (kind === 'stage') openModal('مرحلة جديدة', `
      <div class="field"><label>اسم المرحلة</label><input name="name" required></div>
      <div class="f2"><div class="field"><label>ميزانية المرحلة</label><input type="number" step="100" name="planCost" required></div>
      <div class="field"><label>نسبة الإنجاز الحالية %</label><input type="number" min="0" max="100" name="pct" value="0"></div></div>
      <div class="formfoot"><button class="btn primary" type="submit">حفظ</button></div>`,
      d => { p.stages.push({ id: uid(), name: d.name, planCost: num(d.planCost), pct: num(d.pct) }); save(); renderProject(p.id); toast('تمت إضافة المرحلة'); });
    if (kind === 'material') openModal('خامة جديدة', `
      <div class="field"><label>الخامة</label><input name="name" required></div>
      <div class="f3"><div class="field"><label>الكمية</label><input type="number" step="0.01" name="qty" required></div>
      <div class="field"><label>الوحدة</label><input name="unit" value="قطعة"></div>
      <div class="field"><label>سعر الوحدة</label><input type="number" step="0.01" name="unitCost" required></div></div>
      <div class="f2"><div class="field"><label>التاريخ</label><input type="date" name="date" value="${today()}" required></div>
      <div class="field"><label>المرحلة</label><select name="stageId">${stageOptions(p)}</select></div></div>
      <div class="formfoot"><button class="btn primary" type="submit">حفظ</button></div>`,
      d => { p.materials.push({ id: uid(), date: d.date, name: d.name, qty: num(d.qty), unit: d.unit || 'قطعة', unitCost: num(d.unitCost), stageId: d.stageId }); save(); renderProject(p.id); toast('تم تسجيل الخامة'); });
    if (kind === 'labor') openModal('عمالة جديدة', `
      <div class="field"><label>الورشة / العامل</label><input name="worker" required></div>
      <div class="f3"><div class="field"><label>عدد الأيام</label><input type="number" step="0.5" name="days" required></div>
      <div class="field"><label>اليومية</label><input type="number" step="1" name="rate" required></div>
      <div class="field"><label>التاريخ</label><input type="date" name="date" value="${today()}" required></div></div>
      <div class="field"><label>المرحلة</label><select name="stageId">${stageOptions(p)}</select></div>
      <div class="formfoot"><button class="btn primary" type="submit">حفظ</button></div>`,
      d => { p.labor.push({ id: uid(), date: d.date, worker: d.worker, days: num(d.days), rate: num(d.rate), stageId: d.stageId }); save(); renderProject(p.id); toast('تم تسجيل العمالة'); });
    if (kind === 'expense') openModal('مصروف جديد', `
      <div class="field"><label>البيان</label><input name="desc" required></div>
      <div class="f2"><div class="field"><label>المبلغ</label><input type="number" step="0.01" name="amount" required></div>
      <div class="field"><label>التاريخ</label><input type="date" name="date" value="${today()}" required></div></div>
      <div class="field"><label>المرحلة</label><select name="stageId">${stageOptions(p)}</select></div>
      <div class="formfoot"><button class="btn primary" type="submit">حفظ</button></div>`,
      d => { p.expenses.push({ id: uid(), date: d.date, desc: d.desc, amount: num(d.amount), stageId: d.stageId }); save(); renderProject(p.id); toast('تم تسجيل المصروف'); });
    if (kind === 'claim') openModal('مستخلص جديد', `
      <div class="f2"><div class="field"><label>المبلغ</label><input type="number" step="0.01" name="amount" required></div>
      <div class="field"><label>التاريخ</label><input type="date" name="date" value="${today()}" required></div></div>
      <div class="field"><label>البيان</label><input name="note" placeholder="دفعة أولى / مستخلص أول"></div>
      <div class="formfoot"><button class="btn primary" type="submit">حفظ</button></div>`,
      d => { p.claims.push({ id: uid(), date: d.date, amount: num(d.amount), note: d.note || '' }); save(); renderProject(p.id); toast('تم تسجيل المستخلص'); });
    if (kind === 'csv') {
      const rows = [['النوع', 'التاريخ', 'البيان', 'الكمية/الأيام', 'السعر', 'الإجمالي', 'المرحلة']];
      p.materials.forEach(m => rows.push(['خامة', m.date, m.name, m.qty + ' ' + m.unit, m.unitCost, matCost(m), stageName(p, m.stageId)]));
      p.labor.forEach(l => rows.push(['عمالة', l.date, l.worker, l.days, l.rate, labCost(l), stageName(p, l.stageId)]));
      p.expenses.forEach(e => rows.push(['مصروف', e.date, e.desc, '', '', e.amount, stageName(p, e.stageId)]));
      download('project-' + p.id + '.csv', csv(rows), 'text/csv');
    }
  });

  $$('[data-del]').forEach(b => b.onclick = () => {
    const kind = b.dataset.del, id = b.dataset.id;
    const map = { stage: 'stages', material: 'materials', labor: 'labor', expense: 'expenses', claim: 'claims' };
    if (!confirm('حذف العنصر؟')) return;
    p[map[kind]] = p[map[kind]].filter(x => x.id !== id);
    save(); renderProject(p.id); toast('تم الحذف');
  });

  $$('[data-pct]').forEach(r => {
    r.oninput = () => { const s = p.stages.find(x => x.id === r.dataset.pct); if (s) s.pct = num(r.value); };
    r.onchange = () => { save(); renderProject(p.id); };
  });
}

function newProjectForm() {
  openModal('مشروع جديد', `
    <div class="field"><label>اسم المشروع</label><input name="name" required></div>
    <div class="field"><label>العميل</label><input name="client" required></div>
    <div class="f3"><div class="field"><label>قيمة التعاقد</label><input type="number" step="100" name="budget" required></div>
    <div class="field"><label>تاريخ البداية</label><input type="date" name="start" value="${today()}" required></div>
    <div class="field"><label>تاريخ التسليم</label><input type="date" name="end" required></div></div>
    <div class="field"><label>الحالة</label><select name="status"><option value="run">جاري</option><option value="late">متأخر</option><option value="done">مُسلَّم</option></select></div>
    <div class="formfoot"><button class="btn primary" type="submit">إنشاء المشروع</button></div>`,
    d => {
      const p = { id: uid(), name: d.name, client: d.client, budget: num(d.budget), start: d.start, end: d.end, status: d.status, stages: [], expenses: [], materials: [], labor: [], claims: [] };
      S.projects.unshift(p); save(); location.hash = '#/p/' + p.id; toast('تم إنشاء المشروع');
    });
}

/* ---------- global events ---------- */
$('#modalClose').onclick = closeModal;
$('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
$('#btnNewProject').onclick = newProjectForm;
$('#btnBackup').onclick = () => download('buildflow-backup-' + today() + '.json', JSON.stringify(S, null, 2), 'application/json');
$('#btnRestore').onclick = () => $('#fileRestore').click();
$('#fileRestore').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { try { const d = JSON.parse(r.result); if (!d.projects) throw 0; S = d; save(); route(); toast('تمت الاستعادة'); } catch (err) { toast('ملف غير صالح'); } };
  r.readAsText(f); e.target.value = '';
};
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

S = load(); save();
if (!location.hash) location.hash = '#/';
route();
