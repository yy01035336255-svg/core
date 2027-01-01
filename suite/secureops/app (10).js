'use strict';
/* SecureOps — أصول وثغرات وخطة معالجة وتقرير أمني. البيانات في localStorage. */
const KEY = 'secureops.v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const uid = () => Math.random().toString(36).slice(2, 9);
const num = n => Number(n) || 0;
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const today = () => ymd(new Date());
const dAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
const SEV = { critical: { ar: 'حرجة', w: 10 }, high: { ar: 'عالية', w: 6 }, medium: { ar: 'متوسطة', w: 3 }, low: { ar: 'منخفضة', w: 1 } };
const CRIT = { high: { ar: 'عالية', m: 1.5 }, medium: { ar: 'متوسطة', m: 1 }, low: { ar: 'منخفضة', m: 0.6 } };

let S = null, view = 'dash', fSev = 'all', fStatus = 'all', q = '';

function load() {
  try { const r = localStorage.getItem(KEY); if (r) { const p = JSON.parse(r); if (p && p.assets) return p; } } catch (e) {}
  return seed();
}
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

function seed() {
  const A = (name, type, crit, owner, ip) => ({ id: uid(), name, type, criticality: crit, owner, ip });
  const assets = [
    A('سيرفر الإنتاج', 'سيرفر', 'high', 'خالد منصور', '10.0.1.10'),
    A('قاعدة بيانات العملاء', 'قاعدة بيانات', 'high', 'خالد منصور', '10.0.1.20'),
    A('تطبيق المتجر', 'تطبيق ويب', 'high', 'منى إبراهيم', 'app.shop.local'),
    A('لابتوب المحاسبة', 'جهاز', 'medium', 'سارة مصطفى', '10.0.2.31'),
    A('حساب بريد المدير', 'حساب', 'high', 'أحمد سيد', 'admin@shop.local'),
    A('نظام النسخ الاحتياطي', 'سيرفر', 'medium', 'خالد منصور', '10.0.3.5'),
    A('راوتر الفرع', 'شبكة', 'low', 'كريم فؤاد', '192.168.10.1')
  ];
  const vulns = [];
  const V = (title, cve, sev, ai, status, found, resolved) => vulns.push({ id: uid(), title, cve, sev, assetId: assets[ai].id, status, found, resolved: resolved || '' });
  V('إصدار OpenSSL قديم يسمح بإنهاء TLS', 'CVE-2024-XXXX', 'critical', 0, 'open', dAgo(26));
  V('كلمة سر افتراضية على لوحة الإدارة', '—', 'critical', 6, 'in_progress', dAgo(19));
  V('SQL Injection في بحث المتجر', 'CVE-2025-1123', 'high', 2, 'open', dAgo(14));
  V('نسخ احتياطي غير مشفّر', '—', 'high', 5, 'open', dAgo(31));
  V('مصادقة ثنائية غير مفعّلة لبريد المدير', '—', 'high', 4, 'in_progress', dAgo(9));
  V('ثغرة XSS مخزّنة في تعليقات المنتجات', 'CVE-2025-2291', 'medium', 2, 'open', dAgo(7));
  V('ويندوز بدون آخر تحديثات أمنية', '—', 'medium', 3, 'open', dAgo(22));
  V('صلاحيات مفتوحة على قاعدة البيانات (0.0.0.0)', '—', 'high', 1, 'open', dAgo(4));
  V('برنامج قديم بدون دعم على اللابتوب', '—', 'low', 3, 'resolved', dAgo(40), dAgo(12));
  V('شهادة SSL منتهية على نظام النسخ', '—', 'low', 5, 'resolved', dAgo(35), dAgo(20));
  const tasks = [];
  const T = (vi, owner, due, status) => tasks.push({ id: uid(), vulnId: vulns[vi].id, owner, due, status });
  T(0, 'خالد منصور', dAgo(-2), 'open');      // overdue
  T(1, 'كريم فؤاد', dAgo(-6), 'open');       // overdue
  T(2, 'منى إبراهيم', dAgo(6), 'open');
  T(3, 'خالد منصور', dAgo(-1), 'open');      // overdue
  T(4, 'أحمد سيد', dAgo(4), 'open');
  T(7, 'خالد منصور', dAgo(10), 'open');
  T(5, 'منى إبراهيم', dAgo(14), 'open');
  T(6, 'سارة مصطفى', dAgo(9), 'open');
  T(8, 'سارة مصطفى', dAgo(12), 'done');
  T(9, 'خالد منصور', dAgo(20), 'done');
  return { assets, vulns, tasks, v: 1 };
}

/* ---------- computed ---------- */
const asset = id => S.assets.find(a => a.id === id) || { name: 'أصل محذوف', criticality: 'medium' };
const vuln = id => S.vulns.find(v => v.id === id) || { title: 'ثغرة محذوفة', sev: 'low' };
const openV = () => S.vulns.filter(v => v.status !== 'resolved');
const score = a => {
  const raw = openV().filter(v => v.assetId === a.id).reduce((s, v) => s + SEV[v.sev].w, 0) * CRIT[a.criticality].m;
  return Math.min(100, Math.round(raw));
};
const scoreColor = s => s >= 60 ? 'var(--crit)' : s >= 30 ? 'var(--high)' : s > 0 ? 'var(--med)' : 'var(--low)';
const overdue = () => S.tasks.filter(t => t.status !== 'done' && t.due < today());
const mttr = () => {
  const r = S.vulns.filter(v => v.status === 'resolved' && v.resolved);
  return r.length ? Math.round(r.reduce((s, v) => s + daysBetween(v.found, v.resolved), 0) / r.length) : 0;
};
const sevCount = s => openV().filter(v => v.sev === s).length;
const taskOf = vid => S.tasks.find(t => t.vulnId === vid && t.status !== 'done');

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
  el.innerHTML = view === 'dash' ? viewDash() : view === 'vulns' ? viewVulns() : view === 'assets' ? viewAssets() : view === 'tasks' ? viewTasks() : viewReport();
  bind();
}

function viewDash() {
  const open = openV();
  const sevs = ['critical', 'high', 'medium', 'low'];
  const maxSev = Math.max(1, ...sevs.map(s => sevCount(s)));
  const colOf = { critical: 'var(--crit)', high: 'var(--high)', medium: 'var(--accent)', low: 'var(--low)' };
  const topAssets = [...S.assets].map(a => ({ a, s: score(a) })).sort((x, y) => y.s - x.s).slice(0, 4);
  const od = overdue();
  return `
  <h1>الوضع الأمني</h1>
  <p class="sub">${S.assets.length} أصل · ${S.vulns.length} ثغرة مسجّلة · ${open.length} مفتوحة</p>
  <div class="kpis">
    <div class="kpi crit"><div class="lab">ثغرات حرجة مفتوحة</div><div class="val">${sevCount('critical')}</div><div class="s2">لازم معالجة فورية</div></div>
    <div class="kpi high"><div class="lab">ثغرات عالية مفتوحة</div><div class="val">${sevCount('high')}</div><div class="s2">خلال أسبوع</div></div>
    <div class="kpi med"><div class="lab">إجمالي المفتوح</div><div class="val">${open.length}</div><div class="s2">من ${S.vulns.length}</div></div>
    <div class="kpi ${od.length ? 'crit' : 'ok'}"><div class="lab">مهام معالجة متأخرة</div><div class="val">${od.length}</div><div class="s2">${od.length ? 'تجاوزت الموعد' : 'كله في الموعد'}</div></div>
    <div class="kpi ok"><div class="lab">متوسط زمن المعالجة</div><div class="val">${mttr()}</div><div class="s2">يوم للثغرة المحلولة</div></div>
  </div>

  <div class="grid2">
    <div class="panel">
      <div class="rowbar"><b>الثغرات المفتوحة حسب الخطورة</b></div>
      <div class="bars">${sevs.map(s => `<div class="brow"><span>${SEV[s].ar}</span><div class="btrack"><div class="bfill" style="width:${Math.round(sevCount(s) / maxSev * 100)}%;background:${colOf[s]}"></div></div><b>${sevCount(s)}</b></div>`).join('')}</div>
    </div>
    <div class="panel">
      <div class="rowbar"><b>أعلى الأصول خطورة</b></div>
      <div style="display:flex;flex-direction:column;gap:9px">
        ${topAssets.map(x => `<div class="asset"><div class="score" style="color:${scoreColor(x.s)};border-color:${scoreColor(x.s)}33;background:${scoreColor(x.s)}14">${x.s}</div>
          <div><div class="nm">${x.a.name}</div><div class="mt">${x.a.type} · ${openV().filter(v => v.assetId === x.a.id).length} ثغرة مفتوحة · ${CRIT[x.a.criticality].ar} الأهمية</div></div></div>`).join('')}
      </div>
    </div>
  </div>

  <div class="panel">
    <div class="rowbar"><b>مهام معالجة متأخرة</b><div class="sp"></div><button class="btn sm" id="csvLate">CSV</button></div>
    <table><thead><tr><th>الثغرة</th><th>المسؤول</th><th>الموعد</th><th>تأخير</th><th></th></tr></thead>
    <tbody>${od.length ? od.map(t => `<tr><td>${vuln(t.vulnId).title}</td><td>${t.owner}</td><td>${t.due}</td>
      <td><span class="pill late">${daysBetween(t.due, today())} يوم</span></td>
      <td><button class="btn sm" data-donet="${t.id}">تم</button></td></tr>`).join('') : '<tr><td colspan="5" class="empty">مفيش تأخير</td></tr>'}</tbody></table>
  </div>`;
}

function viewVulns() {
  const rows = S.vulns.filter(v => (fSev === 'all' || v.sev === fSev) && (fStatus === 'all' || v.status === fStatus) && (!q || (v.title + v.cve).toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => SEV[b.sev].w - SEV[a.sev].w);
  return `<div class="rowbar">
    <input type="search" id="q" placeholder="بحث بالعنوان أو CVE" value="${q}">
    <select id="fSev"><option value="all">كل الخطورة</option>${Object.keys(SEV).map(s => `<option value="${s}" ${fSev === s ? 'selected' : ''}>${SEV[s].ar}</option>`).join('')}</select>
    <select id="fStatus"><option value="all">كل الحالات</option><option value="open" ${fStatus === 'open' ? 'selected' : ''}>مفتوحة</option><option value="in_progress" ${fStatus === 'in_progress' ? 'selected' : ''}>تحت المعالجة</option><option value="resolved" ${fStatus === 'resolved' ? 'selected' : ''}>محلولة</option></select>
    <button class="btn dark" id="btnNewVuln2">+ ثغرة</button>
    <div class="sp"></div><button class="btn sm" id="csvVulns">CSV</button></div>
  <div class="panel" style="margin-top:0">
    <table><thead><tr><th>الثغرة</th><th>CVE</th><th>الخطورة</th><th>الأصل</th><th>اكتُشفت</th><th>الحالة</th><th></th></tr></thead>
    <tbody>${rows.length ? rows.map(v => `<tr>
      <td>${v.title}</td><td style="font-family:monospace;font-size:12px">${v.cve || '—'}</td>
      <td><span class="sev ${v.sev}">${SEV[v.sev].ar}</span></td><td>${asset(v.assetId).name}</td><td>${v.found}</td>
      <td>${v.status === 'resolved' ? '<span class="pill ok">محلولة</span>' : v.status === 'in_progress' ? '<span class="pill wip">تحت المعالجة</span>' : '<span class="pill">مفتوحة</span>'}</td>
      <td style="white-space:nowrap">${v.status !== 'resolved' ? `<button class="btn sm" data-resolve="${v.id}">إغلاق</button>` : ''}<button class="btn sm" data-task="${v.id}">مهمة</button></td></tr>`).join('') : '<tr><td colspan="7" class="empty">لا نتائج</td></tr>'}</tbody></table>
  </div>`;
}

function viewAssets() {
  return `<div class="rowbar"><b style="font-size:16px">الأصول (${S.assets.length})</b><button class="btn dark" id="btnNewAsset">+ أصل</button><div class="sp"></div><button class="btn sm" id="csvAssets">CSV</button></div>
  <div class="cards" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px">
    ${S.assets.map(a => { const s = score(a), n = openV().filter(v => v.assetId === a.id).length; return `
      <div class="pcard" style="background:var(--card);border:1px solid var(--line);border-top:3px solid var(--accent);border-radius:15px;padding:13px">
        <div style="display:flex;gap:10px;align-items:center">
          <div class="score" style="color:${scoreColor(s)};border-color:${scoreColor(s)}33;background:${scoreColor(s)}14">${s}</div>
          <div style="flex:1"><div style="font-weight:700">${a.name}</div><div class="mt" style="font-size:11.5px;color:var(--mut)">${a.type} · ${a.ip}</div></div>
        </div>
        <div class="mt" style="font-size:11.5px;color:var(--mut);margin-top:8px">المسؤول: ${a.owner} · الأهمية: ${CRIT[a.criticality].ar}</div>
        <div style="margin-top:6px"><span class="pill ${n ? 'wip' : 'ok'}">${n} ثغرة مفتوحة</span></div>
        <div style="margin-top:9px"><button class="btn sm" data-edita="${a.id}">تعديل</button></div>
      </div>`; }).join('')}
  </div>`;
}

function viewTasks() {
  const rows = [...S.tasks].sort((a, b) => a.due.localeCompare(b.due));
  return `<h1>خطة المعالجة</h1><p class="sub">كل ثغرة ليها مهمة بمسؤول وموعد. المتأخر بالأحمر.</p>
  <div class="rowbar"><div class="sp"></div><button class="btn sm" id="csvTasks">CSV</button></div>
  <div class="panel" style="margin-top:0">
    <table><thead><tr><th>الثغرة</th><th>الخطورة</th><th>المسؤول</th><th>الموعد</th><th>الحالة</th><th></th></tr></thead>
    <tbody>${rows.map(t => { const late = t.status !== 'done' && t.due < today(); return `<tr>
      <td>${vuln(t.vulnId).title}</td><td><span class="sev ${vuln(t.vulnId).sev}">${SEV[vuln(t.vulnId).sev].ar}</span></td>
      <td>${t.owner}</td><td>${t.due}</td>
      <td>${t.status === 'done' ? '<span class="pill ok">خلصت</span>' : late ? `<span class="pill late">متأخر ${daysBetween(t.due, today())} يوم</span>` : '<span class="pill">مفتوحة</span>'}</td>
      <td>${t.status !== 'done' ? `<button class="btn sm" data-donet="${t.id}">تم</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="6" class="empty">لا مهام</td></tr>'}</tbody></table>
  </div>`;
}

function viewReport() {
  const open = openV();
  const bySev = s => open.filter(v => v.sev === s);
  const top = [...S.assets].map(a => ({ a, s: score(a) })).sort((x, y) => y.s - x.s).filter(x => x.s > 0).slice(0, 3);
  return `<div class="rowbar"><b style="font-size:16px">التقرير الأمني</b><div class="sp"></div>
    <button class="btn sm" id="copyRep">نسخ النص</button><button class="btn sm" id="csvRep">تنزيل</button></div>
  <div class="rep" id="repBox">
    <h2>تقرير الوضع الأمني — ${today()}</h2>
    <div class="meta">${S.assets.length} أصل تحت المراقبة · ${S.vulns.length} ثغرة مسجّلة</div>
    <h3>الملخص التنفيذي</h3>
    <ul>
      <li>${open.length} ثغرة مفتوحة، منها <b>${bySev('critical').length}</b> حرجة و<b>${bySev('high').length}</b> عالية.</li>
      <li>${overdue().length} مهمة معالجة متأخرة عن موعدها.</li>
      <li>متوسط زمن معالجة الثغرة ${mttr()} يوم.</li>
    </ul>
    <h3>أعلى المخاطر</h3>
    <ul>${top.map(x => `<li>${x.a.name} (${x.a.type}) — درجة خطورة ${x.s}: ${open.filter(v => v.assetId === x.a.id).map(v => v.title).join('؛ ')}</li>`).join('') || '<li>لا مخاطر مفتوحة</li>'}</ul>
    <h3>الثغرات الحرجة</h3>
    <ul>${bySev('critical').concat(bySev('high')).map(v => `<li>[${SEV[v.sev].ar}] ${v.title} — ${asset(v.assetId).name}${taskOf(v.id) ? ' — المسؤول: ' + taskOf(v.id).owner + ' حتى ' + taskOf(v.id).due : ''}</li>`).join('') || '<li>لا يوجد</li>'}</ul>
    <h3>التوصيات</h3>
    <ul>
      <li>إغلاق الثغرات الحرجة أولًا: ${bySev('critical').map(v => asset(v.assetId).name).join(' · ') || '—'}.</li>
      <li>تفعيل المصادقة الثنائية على كل حسابات الإدارة.</li>
      <li>جدولة تحديثات أمنية شهرية للأجهزة والسيرفرات.</li>
    </ul>
  </div>`;
}

/* ---------- actions ---------- */
function bind() {
  const qi = $('#q');
  if (qi) qi.oninput = e => { q = e.target.value; const pos = e.target.selectionStart; render(); const n = $('#q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } };
  const g = id => $('#' + id);
  if (g('fSev')) g('fSev').onchange = e => { fSev = e.target.value; render(); };
  if (g('fStatus')) g('fStatus').onchange = e => { fStatus = e.target.value; render(); };
  if (g('btnNewVuln2')) g('btnNewVuln2').onclick = vulnForm;
  if (g('btnNewAsset')) g('btnNewAsset').onclick = () => assetForm(null);
  $$('[data-resolve]').forEach(b => b.onclick = () => {
    const v = S.vulns.find(x => x.id === b.dataset.resolve);
    v.status = 'resolved'; v.resolved = today();
    S.tasks.filter(t => t.vulnId === v.id).forEach(t => t.status = 'done');
    save(); render(); toast('تم إغلاق الثغرة وإقفال مهامها');
  });
  $$('[data-task]').forEach(b => b.onclick = () => taskForm(b.dataset.task));
  $$('[data-donet]').forEach(b => b.onclick = () => { const t = S.tasks.find(x => x.id === b.dataset.donet); t.status = 'done'; save(); render(); toast('تم'); });
  $$('[data-edita]').forEach(b => b.onclick = () => assetForm(S.assets.find(a => a.id === b.dataset.edita)));
  if (g('csvLate')) g('csvLate').onclick = () => { const rows = [['الثغرة', 'المسؤول', 'الموعد', 'تأخير أيام']]; overdue().forEach(t => rows.push([vuln(t.vulnId).title, t.owner, t.due, daysBetween(t.due, today())])); download('overdue.csv', csv(rows), 'text/csv'); };
  if (g('csvVulns')) g('csvVulns').onclick = () => { const rows = [['الثغرة', 'CVE', 'الخطورة', 'الأصل', 'اكتُشفت', 'الحالة']]; S.vulns.forEach(v => rows.push([v.title, v.cve, SEV[v.sev].ar, asset(v.assetId).name, v.found, v.status])); download('vulnerabilities.csv', csv(rows), 'text/csv'); };
  if (g('csvAssets')) g('csvAssets').onclick = () => { const rows = [['الأصل', 'النوع', 'الأهمية', 'المسؤول', 'IP', 'درجة الخطورة']]; S.assets.forEach(a => rows.push([a.name, a.type, CRIT[a.criticality].ar, a.owner, a.ip, score(a)])); download('assets.csv', csv(rows), 'text/csv'); };
  if (g('csvTasks')) g('csvTasks').onclick = () => { const rows = [['الثغرة', 'المسؤول', 'الموعد', 'الحالة']]; S.tasks.forEach(t => rows.push([vuln(t.vulnId).title, t.owner, t.due, t.status])); download('remediation.csv', csv(rows), 'text/csv'); };
  if (g('copyRep')) g('copyRep').onclick = () => { const txt = $('#repBox').innerText; (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast('اتنسخ')).catch(() => toast('النسخ مش متاح')); };
  if (g('csvRep')) g('csvRep').onclick = () => download('security-report-' + today() + '.txt', $('#repBox').innerText, 'text/plain');
}

function vulnForm() {
  openModal('ثغرة جديدة', `
    <div class="field"><label>عنوان الثغرة</label><input name="title" required></div>
    <div class="f2"><div class="field"><label>CVE (اختياري)</label><input name="cve"></div>
    <div class="field"><label>الخطورة</label><select name="sev">${Object.keys(SEV).map(s => `<option value="${s}">${SEV[s].ar}</option>`).join('')}</select></div></div>
    <div class="f2"><div class="field"><label>الأصل</label><select name="assetId">${S.assets.map(a => `<option value="${a.id}">${a.name}</option>`).join('')}</select></div>
    <div class="field"><label>تاريخ الاكتشاف</label><input type="date" name="found" value="${today()}"></div></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ الثغرة</button></div>`,
    d => { S.vulns.push({ id: uid(), title: d.title, cve: d.cve || '—', sev: d.sev, assetId: d.assetId, status: 'open', found: d.found, resolved: '' }); save(); render(); toast('تم تسجيل الثغرة'); });
}

function assetForm(a) {
  openModal(a ? 'تعديل أصل' : 'أصل جديد', `
    <div class="field"><label>اسم الأصل</label><input name="name" value="${a ? a.name : ''}" required></div>
    <div class="f2"><div class="field"><label>النوع</label><input name="type" value="${a ? a.type : 'سيرفر'}"></div>
    <div class="field"><label>الأهمية</label><select name="criticality">${Object.keys(CRIT).map(c => `<option value="${c}" ${a && a.criticality === c ? 'selected' : ''}>${CRIT[c].ar}</option>`).join('')}</select></div></div>
    <div class="f2"><div class="field"><label>المسؤول</label><input name="owner" value="${a ? a.owner : ''}"></div>
    <div class="field"><label>IP / الرابط</label><input name="ip" value="${a ? a.ip : ''}"></div></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ</button></div>`,
    d => { if (a) Object.assign(a, { name: d.name, type: d.type, criticality: d.criticality, owner: d.owner, ip: d.ip }); else S.assets.push({ id: uid(), name: d.name, type: d.type, criticality: d.criticality, owner: d.owner, ip: d.ip }); save(); render(); toast('تم الحفظ'); });
}

function taskForm(vid) {
  const v = vuln(vid);
  openModal('مهمة معالجة', `
    <div class="field"><label>الثغرة</label><input value="${v.title}" disabled></div>
    <div class="f2"><div class="field"><label>المسؤول</label><input name="owner" value="${asset(v.assetId).owner || ''}" required></div>
    <div class="field"><label>الموعد النهائي</label><input type="date" name="due" value="${today()}" required></div></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ المهمة</button></div>`,
    d => {
      const ex = S.tasks.find(t => t.vulnId === vid && t.status !== 'done');
      if (ex) Object.assign(ex, { owner: d.owner, due: d.due });
      else S.tasks.push({ id: uid(), vulnId: vid, owner: d.owner, due: d.due, status: 'open' });
      const vv = S.vulns.find(x => x.id === vid); if (vv.status === 'open') vv.status = 'in_progress';
      save(); render(); toast('تم حفظ المهمة');
    });
}

$$('.tab').forEach(t => t.onclick = () => { view = t.dataset.v; q = ''; render(); });
$('#btnNewVuln').onclick = vulnForm;
$('#modalClose').onclick = closeModal;
$('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
$('#btnBackup').onclick = () => download('secureops-backup-' + today() + '.json', JSON.stringify(S, null, 2), 'application/json');
$('#btnRestore').onclick = () => $('#fileRestore').click();
$('#fileRestore').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { try { const d = JSON.parse(r.result); if (!d.assets) throw 0; S = d; save(); render(); toast('تمت الاستعادة'); } catch (err) { toast('ملف غير صالح'); } };
  r.readAsText(f); e.target.value = '';
};
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

S = load(); save(); render();
