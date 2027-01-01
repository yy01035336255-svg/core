'use strict';
/* DocuVault — مستندات وعقود بتنبيهات انتهاء. البيانات في localStorage. */
const KEY = 'docuvault.v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const uid = () => Math.random().toString(36).slice(2, 9);
const num = n => Number(n) || 0;
const money = n => (Math.round(num(n) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const today = () => ymd(new Date());
const shift = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const days = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

let S = null, view = 'dash', q = '', fType = 'all', fTag = '', sort = 'expiry';

function load() {
  try { const r = localStorage.getItem(KEY); if (r) { const p = JSON.parse(r); if (p && p.docs) return p; } } catch (e) {}
  return seed();
}
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

function seed() {
  const D = (title, type, party, value, start, expiry, tags, notes) => ({ id: uid(), title, type, party, value, start, expiry, tags, notes: notes || '' });
  return {
    docs: [
      D('عقد إيجار المقر الرئيسي', 'عقد', 'شركة النيل للعقارات', 180000, shift(-300), shift(18), ['عقاري', 'إيجار'], 'إيجار سنوي — التجديد قبل 30 يوم.'),
      D('بوليصة تأمين طبي للموظفين', 'تأمين', 'مصر للتأمين', 96000, shift(-340), shift(5), ['تأمين', 'موظفين'], ''),
      D('ترخيص السجل التجاري', 'ترخيص', 'وزارة التموين', 0, shift(-700), shift(41), ['حكومي'], 'لازم تجديد قبل انتهاء المهلة.'),
      D('عقد صيانة سيرفرات', 'عقد', 'تك سيرف', 54000, shift(-200), shift(-6), ['صيانة', 'IT'], 'منتهي — محتاج تجديد فوري.'),
      D('شهادة SSL للنطاق الرئيسي', 'شهادة', 'Let\'s Encrypt', 0, shift(-85), shift(3), ['IT', 'أمن'], ''),
      D('عقد توريد منتجات — مورد A', 'عقد', 'مؤسسة الشرق', 240000, shift(-120), shift(72), ['توريد'], ''),
      D('رخصة البرمجيات (10 مستخدمين)', 'ترخيص', 'Software Co', 36000, shift(-260), shift(105), ['IT'], ''),
      D('عقد عمل — مدير المبيعات', 'عقد', 'أحمد سيد', 0, shift(-400), shift(330), ['موظفين'], ''),
      D('فاتورة إيجار المخزن', 'فاتورة', 'مخازن الدلتا', 72000, shift(-20), shift(10), ['عقاري', 'مالية'], ''),
      D('تأمين المعدات', 'تأمين', 'شركة الدلتا للتأمين', 42000, shift(-330), shift(35), ['تأمين'], '')
    ], v: 1
  };
}

/* ---------- computed ---------- */
const dleft = d => days(today(), d.expiry);
const expired = () => S.docs.filter(d => dleft(d) < 0);
const inDays = n => S.docs.filter(d => { const x = dleft(d); return x >= 0 && x <= n; });
const near30 = () => inDays(30);
const activeValue = () => S.docs.filter(d => dleft(d) >= 0 && d.value > 0).reduce((a, d) => a + num(d.value), 0);
const allTags = () => { const m = {}; S.docs.forEach(d => (d.tags || []).forEach(t => m[t] = (m[t] || 0) + 1)); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
const statusOf = d => { const x = dleft(d); return x < 0 ? { cls: 'bad', txt: 'منتهي', x } : x <= 7 ? { cls: 'bad', txt: 'ينتهي قريبًا', x } : x <= 30 ? { cls: 'warn', txt: 'قبل الانتهاء', x } : { cls: 'ok', txt: 'ساري', x }; };
const iconOf = t => t === 'عقد' ? '' : t === 'تأمين' ? '' : t === 'ترخيص' ? 'القائمة' : t === 'شهادة' ? '' : t === 'فاتورة' ? '' : '';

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
  $('#app').innerHTML = view === 'dash' ? viewDash() : view === 'docs' ? viewDocs() : view === 'expiring' ? viewExpiring() : viewTags();
  bind();
}

function docRow(d) {
  const st = statusOf(d);
  return `<div class="doc">
    <div style="flex:1;min-width:150px">
      <div class="ttl">${d.title}</div>
      <div class="mt">${d.type} · ${d.party || '—'}${d.value ? ' · ' + money(d.value) + ' ج.م' : ''}</div>
      <div class="mt">${(d.tags || []).map(t => `<span class="tag">${t}</span>`).join('')}</div>
    </div>
    <div class="end">
      <div style="font-size:12px;color:var(--mut)">ينتهي ${d.expiry}</div>
      <div style="margin-top:5px"><span class="pill ${st.cls}">${st.x < 0 ? 'منتهي من ' + Math.abs(st.x) + ' يوم' : 'باقي ' + st.x + ' يوم'}</span></div>
      <div style="margin-top:7px"><button class="btn sm" data-edit="${d.id}">تعديل</button> <button class="btn sm danger" data-del="${d.id}">حذف</button></div>
    </div></div>`;
}

function viewDash() {
  const months = [];
  for (let k = 0; k < 6; k++) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + k); months.push(d.getFullYear() + '-' + pad2(d.getMonth() + 1)); }
  const per = months.map(m => S.docs.filter(d => d.expiry.slice(0, 7) === m).length);
  const mx = Math.max(1, ...per);
  const soon = [...S.docs].filter(d => dleft(d) <= 30).sort((a, b) => a.expiry.localeCompare(b.expiry)).slice(0, 5);
  return `<h1>الخزانة</h1><p class="sub">${S.docs.length} مستند · ${allTags().length} تصنيف · ${expired().length} منتهي</p>
  <div class="kpis">
    <div class="kpi ${expired().length ? 'bad' : 'ok'}"><div class="lab">منتهية</div><div class="val">${expired().length}</div><div class="s2">محتاجة تجديد</div></div>
    <div class="kpi ${near30().length ? 'warn' : 'ok'}"><div class="lab">تنتهي خلال 30 يوم</div><div class="val">${near30().length}</div><div class="s2">${inDays(7).length} منها خلال أسبوع</div></div>
    <div class="kpi"><div class="lab">قيمة العقود السارية</div><div class="val">${money(activeValue())}</div><div class="s2">ج.م</div></div>
    <div class="kpi ok"><div class="lab">مستندات سارية</div><div class="val">${S.docs.filter(d => dleft(d) >= 0).length}</div><div class="s2">من ${S.docs.length}</div></div>
  </div>
  <div class="panel"><div class="rowbar"><b>انتهاءات الست شهور الجاية</b></div>
    <div class="bars">${months.map((m, i) => `<div class="bcol" title="${per[i]}"><div class="bar" style="height:${Math.round(per[i] / mx * 100)}%"></div><div class="blab">${MONTHS[+m.slice(5, 7) - 1]}</div></div>`).join('')}</div>
  </div>
  <div class="panel"><div class="rowbar"><b>أقرب حاجات بتنتهي</b><div class="sp"></div><button class="btn sm" id="csvSoon">CSV</button></div>
    ${soon.length ? `<div class="docs" style="margin-top:4px">${soon.map(docRow).join('')}</div>` : '<div class="empty">مفيش حاجة قربت تنتهي</div>'}
  </div>`;
}

function viewDocs() {
  let rows = S.docs.filter(d => (fType === 'all' || d.type === fType) && (!fTag || (d.tags || []).includes(fTag)) &&
    (!q || (d.title + d.party + (d.tags || []).join(' ') + d.notes).toLowerCase().includes(q.toLowerCase())));
  rows = [...rows].sort((a, b) => sort === 'expiry' ? a.expiry.localeCompare(b.expiry) : b.value - a.value);
  const types = ['all', 'عقد', 'تأمين', 'ترخيص', 'شهادة', 'فاتورة'];
  return `<div class="search"><input type="search" id="q" placeholder="ابحث في العناوين والأطراف والتصنيفات والملاحظات…" value="${q}"></div>
  <div class="rowbar">
    <select id="fType">${types.map(t => `<option value="${t}" ${fType === t ? 'selected' : ''}>${t === 'all' ? 'كل الأنواع' : t}</option>`).join('')}</select>
    <select id="sort"><option value="expiry" ${sort === 'expiry' ? 'selected' : ''}>الأقرب انتهاءً</option><option value="value" ${sort === 'value' ? 'selected' : ''}>الأعلى قيمة</option></select>
    ${fTag ? `<button class="btn sm" id="clearTag">إزالة تصنيف: ${fTag}</button>` : ''}
    <div class="sp"></div><span style="font-size:12.5px;color:var(--mut)">${rows.length} نتيجة</span>
    <button class="btn sm" id="csvDocs">CSV</button></div>
  <div class="docs">${rows.length ? rows.map(docRow).join('') : '<div class="empty">لا نتائج — جرّب كلمة تانية</div>'}</div>`;
}

function viewExpiring() {
  const groups = [
    { t: 'منتهية بالفعل', rows: S.docs.filter(d => dleft(d) < 0).sort((a, b) => a.expiry.localeCompare(b.expiry)) },
    { t: 'خلال 7 أيام', rows: S.docs.filter(d => { const x = dleft(d); return x >= 0 && x <= 7; }) },
    { t: 'خلال 30 يوم', rows: S.docs.filter(d => { const x = dleft(d); return x > 7 && x <= 30; }) },
    { t: 'خلال 90 يوم', rows: S.docs.filter(d => { const x = dleft(d); return x > 30 && x <= 90; }) }
  ];
  return `<h1>التنبيهات</h1><p class="sub">كل حاجة محتاجة تجديد، مرتبة بالمهلة.</p>
  ${groups.map(g => `<div class="panel"><div class="rowbar"><b>${g.t}</b><span class="pill ${g.rows.length ? (g.t === 'منتهية بالفعل' ? 'bad' : 'warn') : 'ok'}">${g.rows.length}</span></div>
    ${g.rows.length ? `<div class="docs" style="margin-top:4px">${g.rows.map(docRow).join('')}</div>` : '<div class="empty">مفيش</div>'}</div>`).join('')}`;
}

function viewTags() {
  const tags = allTags();
  const sel = fTag ? S.docs.filter(d => (d.tags || []).includes(fTag)) : [];
  return `<h1>التصنيفات</h1><p class="sub">${tags.length} تصنيف — اضغط على تصنيف تشوف مستنداته.</p>
  <div class="rowbar" style="margin-bottom:14px">${tags.map(([t, n]) => `<button class="btn ${fTag === t ? 'dark' : ''}" data-tag="${t}">${t} <b style="font-size:11.5px;opacity:.7">${n}</b></button>`).join('') || '<span class="empty">مفيش تصنيفات</span>'}</div>
  ${fTag ? `<div class="panel"><div class="rowbar"><b>${fTag}</b><span class="pill">${sel.length}</span></div><div class="docs" style="margin-top:4px">${sel.map(docRow).join('')}</div></div>` : ''}`;
}

/* ---------- actions ---------- */
function bind() {
  const qi = $('#q');
  if (qi) qi.oninput = e => { q = e.target.value; const pos = e.target.selectionStart; render(); const n = $('#q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } };
  const g = id => $('#' + id);
  if (g('fType')) g('fType').onchange = e => { fType = e.target.value; render(); };
  if (g('sort')) g('sort').onchange = e => { sort = e.target.value; render(); };
  if (g('clearTag')) g('clearTag').onclick = () => { fTag = ''; render(); };
  $$('[data-tag]').forEach(b => b.onclick = () => { fTag = fTag === b.dataset.tag ? '' : b.dataset.tag; view = 'tags'; render(); });
  $$('[data-edit]').forEach(b => b.onclick = () => docForm(S.docs.find(d => d.id === b.dataset.edit)));
  $$('[data-del]').forEach(b => b.onclick = () => { if (!confirm('حذف المستند؟')) return; S.docs = S.docs.filter(d => d.id !== b.dataset.del); save(); render(); toast('تم الحذف'); });
  if (g('csvDocs')) g('csvDocs').onclick = exportCsv;
  if (g('csvSoon')) g('csvSoon').onclick = exportCsv;
}
function exportCsv() {
  const rows = [['المستند', 'النوع', 'الطرف', 'القيمة', 'البداية', 'الانتهاء', 'باقي أيام', 'التصنيفات', 'ملاحظات']];
  [...S.docs].sort((a, b) => a.expiry.localeCompare(b.expiry)).forEach(d => rows.push([d.title, d.type, d.party, d.value, d.start, d.expiry, dleft(d), (d.tags || []).join(' / '), d.notes]));
  download('documents.csv', csv(rows), 'text/csv');
}

function docForm(d) {
  openModal(d ? 'تعديل مستند' : 'مستند جديد', `
    <div class="field"><label>العنوان</label><input name="title" value="${d ? d.title : ''}" required></div>
    <div class="f2"><div class="field"><label>النوع</label><select name="type">${['عقد', 'تأمين', 'ترخيص', 'شهادة', 'فاتورة', 'أخرى'].map(t => `<option ${d && d.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div class="field"><label>الطرف الآخر</label><input name="party" value="${d ? d.party : ''}"></div></div>
    <div class="f3"><div class="field"><label>القيمة (ج.م)</label><input type="number" step="0.01" name="value" value="${d ? d.value : 0}"></div>
    <div class="field"><label>تاريخ البداية</label><input type="date" name="start" value="${d ? d.start : today()}"></div>
    <div class="field"><label>تاريخ الانتهاء</label><input type="date" name="expiry" value="${d ? d.expiry : shift(365)}" required></div></div>
    <div class="field"><label>التصنيفات (افصل بفاصلة)</label><input name="tags" value="${d ? (d.tags || []).join(', ') : ''}" placeholder="عقاري, إيجار"></div>
    <div class="field"><label>ملاحظات</label><textarea name="notes" rows="3">${d ? d.notes : ''}</textarea></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ</button></div>`,
    v => {
      const tags = String(v.tags || '').split(',').map(s => s.trim()).filter(Boolean);
      const rec = { title: v.title, type: v.type, party: v.party, value: num(v.value), start: v.start, expiry: v.expiry, tags, notes: v.notes };
      if (d) Object.assign(d, rec); else S.docs.push({ id: uid(), ...rec });
      save(); render(); toast('تم الحفظ');
    });
}

$$('.tab').forEach(t => t.onclick = () => { view = t.dataset.v; q = ''; render(); });
$('#btnNew').onclick = () => docForm(null);
$('#modalClose').onclick = closeModal;
$('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
$('#btnBackup').onclick = () => download('docuvault-backup-' + today() + '.json', JSON.stringify(S, null, 2), 'application/json');
$('#btnRestore').onclick = () => $('#fileRestore').click();
$('#fileRestore').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { try { const d = JSON.parse(r.result); if (!d.docs) throw 0; S = d; save(); render(); toast('تمت الاستعادة'); } catch (err) { toast('ملف غير صالح'); } };
  r.readAsText(f); e.target.value = '';
};
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

S = load(); save(); render();
