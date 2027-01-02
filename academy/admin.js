const $ = s => document.querySelector(s), main = $('#main'), dlg = $('#dlg');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const KEY = 'academy_admin_draft', NEED = '<p class="need">محتاج ربط من السيرفر</p>';
let D, base, ok = false, filter = { q: '', p: '' };
const msg = t => { $('#msg').textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => $('#msg').textContent = '', 3500); };
async function allowed() {
  /* دور الأكاديمية في قاعدة البيانات: owner هو الصاحب (وadmin دور المنصة القديم) */
  if (!API.local) { const r = (await API.getUser())?.role; return r === 'owner' || r === 'admin'; }
  return ['localhost', '127.0.0.1'].includes(location.hostname);
}
const TYPES = ['فيديوهات', 'كتب', 'PDF', 'أكواد ومشاريع', 'مصادر خارجية', 'أدلة وشروحات'], LV = ['مبتدئ', 'متوسط', 'متقدم', 'مبتدئ - متقدم'];
const lines = v => (v || []).join('\n'), split = v => v.split('\n').map(x => x.trim()).filter(Boolean);
// [المفتاح، الاسم، النوع: text | area | list | قائمة خيارات | اسم مجموعة مرتبطة]
const COL = {
  sections: ['الأقسام', [['title', 'الاسم'], ['desc', 'الوصف', 'area'], ['icon', 'الأيقونة'], ['image', 'رابط الصورة'], ['level', 'المستوى', LV]]],
  paths: ['المسارات', [['title', 'اسم المسار'], ['section', 'القسم', 'sections'], ['topics', 'الموضوعات (سطر لكل موضوع)', 'list']]],
  courses: ['الدورات', [['title', 'الاسم'], ['desc', 'الوصف', 'area'], ['section', 'القسم', 'sections'], ['level', 'المستوى', LV], ['category', 'التصنيف'], ['trainer', 'المدرب'], ['image', 'رابط الصورة'], ['goals', 'الأهداف', 'list'], ['skills', 'المهارات', 'list'], ['requires', 'المتطلبات', 'list']]],
  lessons: ['الدروس', [['title', 'الاسم'], ['course', 'الدورة', 'courses'], ['unit', 'الوحدة'], ['desc', 'الوصف', 'area'], ['body', 'شرح الدرس المكتوب', 'area'], ['code', 'مثال الكود', 'area'], ['video', 'رابط الفيديو الداخلي'], ['url', 'رابط المنصة الخارجية'], ['embed', 'رابط التضمين'], ['platform', 'اسم المصدر'], ['thumb', 'الصورة المصغرة'], ['duration', 'المدة']]],
  library: ['المكتبة', [['title', 'العنوان'], ['type', 'النوع', TYPES], ['category', 'التصنيف'], ['section', 'القسم', 'sections'], ['desc', 'الوصف', 'area'], ['url', 'الرابط'], ['body', 'الشرح المكتوب', 'area'], ['code', 'الكود', 'area'], ['image', 'رابط الصورة']]],
  quizzes: ['الاختبارات', [['title', 'الاسم'], ['course', 'الدورة', 'courses'], ['points', 'درجة كل سؤال'], ['practice', 'تدريب ذاتي (الإجابات تنشر)', ['نعم', 'لا']], ['qa', 'الأسئلة: السؤال | خيار | *الخيار الصحيح', 'list']]],
  banners: ['البانرات', [['title', 'العنوان'], ['text', 'الوصف', 'area'], ['image', 'رابط الصورة']]],
  projects: ['المشاريع', [['title', 'الاسم'], ['desc', 'الوصف', 'area'], ['section', 'القسم', 'sections'], ['level', 'المستوى', LV], ['skills', 'المهارات', 'list'], ['requires', 'المتطلبات', 'list'], ['steps', 'خطوات التنفيذ', 'list'], ['result', 'النتيجة المطلوبة', 'area']]]
};
const IC = { sections: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', paths: 'M6 3v12a4 4 0 0 0 4 4h8m-3-3 3 3-3 3M6 8h8', courses: 'M3 5h7l2 2 2-2h7v14h-7l-2 2-2-2H3zM12 7v14', lessons: 'M4 5h16v14H4zM10 9l5 3-5 3z', library: 'M5 4v16M9 4v16M13 5l6 14', quizzes: 'M5 3h14v18H5zM9 12l2 2 4-4', banners: 'M3 6h18v12H3zM6 15l4-4 3 3 2-2 3 3', projects: 'M3 7h7l2-2h9v14H3z', texts: 'M4 6h16M4 12h16M4 18h10', users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-9 14-9 14 0M16 4a4 4 0 0 1 0 7m2 3q4 2 4 7', notify: 'M6 17V10a6 6 0 0 1 12 0v7zM10 21h4', tools: 'M8 6l-6 6 6 6M16 6l6 6-6 6', roles: 'M12 3l8 3v6q-1 7-8 9-7-2-8-9V6z', stats: 'M4 21V11M10 21V4M16 21v-7M2 21h20', check: 'M20 6 9 17l-5-5', publish: 'M12 16V4m-5 5 5-5 5 5M4 20h16' };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function toDraft(c) { // تسطيح content.json للتحرير مع الحفاظ على كل الحقول
  const d = {}; for (const k in COL) d[k] = []; const pub = x => ({ ...x, id: x.id || uid(), published: x.published !== false });
  for (const { groups, hidden, ...s } of c.sections || []) { d.sections.push({ ...pub(s), published: !hidden }); (groups || []).forEach(g => d.paths.push(pub({ ...g, section: s.id }))); }
  for (const { units, ...x } of c.courses || []) { d.courses.push(pub(x)); (units || []).forEach(u => u.lessons.forEach(l => d.lessons.push(pub({ ...l, course: x.id, unit: u.title })))); }
  for (const k of ['library', 'banners', 'projects']) d[k] = (c[k] || []).map(pub);
  d.quizzes = (c.quizzes || []).map(q => pub({ ...q, qa: q.qa || (q.questions || []).map((x, i) => [x.q, ...x.options.map((o, j) => q.answers?.[i] === j ? '*' + o : o)].join(' | ')) }));
  return d;
}
function toContent(d) { // نسخة النشر: بدون المسودات وبدون الإجابات الصحيحة
  const on = k => d[k].filter(x => x.published).map(({ published, ...x }) => x);
  const c = { ...base, certificate: d.cert || base.certificate || { style: 'classic' } }; delete c.draft;
  c.sections = on('sections').map((s, i) => ({ ...s, order: i + 1, groups: on('paths').filter(p => p.section === s.id).map(p => ({ title: p.title, topics: p.topics || [] })) }));
  c.courses = on('courses').map((x, i) => {
    const units = []; on('lessons').filter(l => l.course === x.id).forEach(({ course, unit, ...l }) => { const t = unit || 'الدروس'; let u = units.find(u => u.title === t); if (!u) units.push(u = { title: t, lessons: [] }); u.lessons.push(l); });
    return { ...x, order: i + 1, units };
  });
  c.library = on('library'); c.banners = on('banners'); c.projects = on('projects');
  c.quizzes = on('quizzes').filter(q => c.courses.some(x => x.id === q.course)).map(({ qa, ...q }) => ({ ...q, questions: (qa || []).map(r => { const [t, ...o] = r.split('|').map(v => v.trim()); return { q: t, options: o.map(v => v.replace(/^\*/, '')) }; }), answers: q.practice === 'نعم' || q.practice === true ? (qa || []).map(r => r.split('|').slice(1).findIndex(v => v.trim().startsWith('*'))) : undefined }));
  return c;
}
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch { msg('تعذر حفظ المسودة على الجهاز'); } };
async function change(fn, note = 'حفظ في المسودة') { if (!await allowed()) return msg('غير مصرح'); fn(); store(); render(); msg(note); }
function download(name, text, type = 'application/json') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href)); }
const badUrl = u => u && !/^(https?:\/\/[^\s]+\.[^\s]+|(?![a-z]+:|\/\/)[^\s]+)$/i.test(u);
function invalid(k, x) {
  if (!x.title?.trim()) return 'الاسم مطلوب';
  for (const f of ['url', 'video', 'embed', 'image', 'thumb']) if (badUrl(x[f])) return 'رابط غير صالح: ' + f;
  if (k === 'lessons' && x.published && !(x.video || x.url || x.embed || x.body)) return 'لا يمكن نشر درس بلا مصدر';
  if (['lessons', 'quizzes'].includes(k) && !x.course) return 'اختر الدورة';
  if (k === 'paths' && !x.section) return 'اختر القسم';
  if (k === 'quizzes' && x.published && !(x.qa?.length && x.qa.every(r => { const p = r.split('|').map(v => v.trim()); return p.length >= 3 && p.filter(v => v.startsWith('*')).length === 1; }))) return 'كل سؤال يحتاج خيارين على الأقل وإجابة صحيحة واحدة بعلامة *';
}
const used = (k, id) => ({ sections: ['paths', 'courses', 'library', 'projects'], courses: ['lessons', 'quizzes'] }[k] || []).filter(c => D[c].some(x => x[k === 'sections' ? 'section' : 'course'] === id)).map(c => COL[c][0]);
function edit(k, id) {
  const x = D[k].find(x => x.id === id) || { published: false };
  dlg.innerHTML = `<form data-k="${k}" data-id="${esc(id || '')}"><h1>${id ? 'تعديل' : 'إضافة'}</h1>${COL[k][1].map(([f, t, y]) => {
    const v = x[f] ?? ''; let input = `<input name="${f}" value="${esc(v)}">`;
    if (y === 'area' || y === 'list') input = `<textarea name="${f}" rows="3">${esc(y === 'list' ? lines(x[f]) : v)}</textarea>`;
    else if (y) { const o = Array.isArray(y) ? y.map(a => [a, a]) : D[y].map(a => [a.id, a.title]); input = `<select name="${f}"><option value="">—</option>${o.map(([a, b]) => `<option value="${esc(a)}" ${a === v ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`; }
    return `<label>${t}${input}</label>`;
  }).join('')}<label>الحالة<select name="published"><option value="">مسودة</option><option value="1" ${x.published ? 'selected' : ''}>منشور</option></select></label><label>رفع ملف<input type="file" disabled></label>${NEED}<p class="danger" id="err"></p><button class="pri">حفظ</button> <button type="button" data-a="close">إلغاء</button></form>`;
  dlg.showModal();
}
const rows = k => D[k].filter(x => (x.title || '').toLowerCase().includes(filter.q.toLowerCase()) && (!filter.p || [x.section, x.course, x.type, x.category].includes(filter.p)));
const list = k => rows(k).map(x => `<div class="item" draggable="true" data-id="${esc(x.id)}"><b>${esc(x.title)}</b><span class="${x.published ? 'on' : 'off'}">${x.published ? 'منشور' : 'مسودة'}</span>${[['up', '▲'], ['down', '▼'], ['edit', 'تعديل'], ['copy', 'تكرار'], ['toggle', x.published ? 'إخفاء' : 'نشر'], ['del', 'حذف']].map(([a, t]) => `<button data-a="${a}" class="${a === 'del' ? 'danger' : ''}">${t}</button>`).join('')}</div>`).join('') || '<div class="box">لا توجد عناصر</div>';
function collection(k) {
  const f = COL[k][1], parent = f.find(x => x[0] === 'course') ? D.courses.map(c => [c.id, c.title]) : k === 'library' ? [...TYPES, ...new Set(D.library.map(x => x.category).filter(Boolean))].map(t => [t, t]) : f.find(x => x[0] === 'section') ? D.sections.map(s => [s.id, s.title]) : null;
  return `<div class="bar"><button class="pri" data-a="add">إضافة</button><input id="q" type="search" placeholder="بحث" value="${esc(filter.q)}">${parent ? `<select id="p"><option value="">الكل</option>${parent.map(([v, t]) => `<option value="${esc(v)}" ${filter.p === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : ''}</div><div id="list">${list(k)}</div>`;
}
const published = k => D[k].filter(x => x.published);
const stats = () => [['إجمالي الطلاب'], ['إجمالي المدرسين'], ['متوسط إتمام الدورات'], ['الأقسام المنشورة', published('sections').length], ['الدورات المنشورة', published('courses').length], ['الدروس المنشورة', published('lessons').length], ['عناصر المكتبة المنشورة', published('library').length], ['الدروس المكتملة'], ['آخر نشاط للمستخدمين'], ['استخدام المكتبة']];
async function check() {
  const out = [], add = (type, at, sev, desc, fix) => out.push({ type, at, sev, desc, fix });
  for (const k in COL) { const seen = new Set();
    for (const x of D[k]) { const at = COL[k][0] + ': ' + (x.title || x.id);
      try {
        const e = invalid(k, x); if (e) add('بيانات', at, x.published ? 'عالية' : 'متوسطة', e, 'عدّل العنصر');
        const t = (x.title || '').trim() + (x.section || x.course || ''); if (seen.has(t)) add('تكرار', at, 'متوسطة', 'اسم مكرر', 'غيّر الاسم أو احذف النسخة'); seen.add(t);
        for (const [f, , y] of COL[k][1]) if (COL[y] && x[f] && !D[y].some(p => p.id === x[f])) add('رابط داخلي', at, 'عالية', 'مرتبط بعنصر محذوف', 'اختر ' + COL[y][0]);
        if (x.published && k === 'courses' && !published('lessons').some(l => l.course === x.id)) add('محتوى ناقص', at, 'عالية', 'دورة منشورة بلا دروس', 'أضف درساً منشوراً');
        if (x.published && k === 'sections' && !published('courses').some(c => c.section === x.id)) add('قسم فارغ', at, 'منخفضة', 'لا توجد دورات', 'أضف دورة');
        if (k === 'courses' && !x.section) add('غير مرتبط', at, 'متوسطة', 'دورة بلا قسم', 'اختر القسم');
        if (k === 'library' && !((x.url || x.body) && x.type && x.desc)) add('مكتبة', at, 'متوسطة', 'الرابط أو النوع أو الوصف ناقص', 'أكمل البيانات');
        for (const f of ['image', 'thumb', 'video', 'url']) if (x[f] && !badUrl(x[f]) && !/^https?:/i.test(x[f]) && !(await fetch(x[f], { method: 'HEAD' })).ok) add('ملف مفقود', at, 'عالية', x[f], 'ضع الملف أو صحح المسار');
      } catch (e) { add('خطأ فحص', at, 'متوسطة', e.message, 'راجع العنصر'); }
    } }
  $('#result').innerHTML = out.length ? out.map(i => `<div class="box"><b>${i.type} | ${i.sev}</b><p>${esc(i.at)}</p><p>${esc(i.desc)}</p><p class="on">${esc(i.fix)}</p></div>`).join('') : '<div class="box">لا توجد مشكلات</div>';
}
let ui, uiDraft;
const leaves = (o, path = []) => Object.entries(o).flatMap(([k, v]) => v && typeof v === 'object' ? leaves(v, [...path, k]) : typeof v === 'string' ? [[[...path, k], v]] : []);
const disabled = items => `<div class="bar">${items.map(t => `<button disabled>${t}</button>`).join('')}</div>${NEED}`;
const PAGES = {
  ...Object.fromEntries(Object.entries(COL).map(([k, [t]]) => [k, [t, () => collection(k)]])),
  texts: ['نصوص الموقع', () => `<div class="box"><p>ملف ui.json غير موجود في المشروع الحالي، وصفحات الطالب لا تقرأ منه. استورد ملفك لتعديله.</p><label>استيراد ui.json<input type="file" id="ui" accept=".json"></label></div>${uiDraft ? `<div class="bar"><input id="uq" type="search" placeholder="بحث عن نص"><button class="pri" data-a="uipub">مراجعة ونشر</button><button data-a="uidrop">إلغاء التعديلات</button></div>${leaves(uiDraft).map(([p, v]) => `<label class="ut">${esc(p.join(' › '))}<textarea data-path="${esc(JSON.stringify(p))}">${esc(v)}</textarea></label>`).join('')}` : ''}`],
  users: ['المستخدمون', () => `<div class="bar"><input disabled placeholder="بحث عن مستخدم"><select disabled><option>طالب / مدرس</option></select><select disabled><option>الحالة</option></select></div><div class="scroll"><table><tr>${['الاسم', 'البريد', 'النوع', 'المستوى', 'الحالة', 'التسجيل', 'آخر نشاط'].map(t => `<th>${t}</th>`).join('')}</tr><tr><td colspan="7">لا تتوفر بيانات</td></tr></table></div>${disabled(['خلّيه مدرس', 'عيّن مدرس', 'صفّر تقدّمه', 'احذفه', 'تعديل المستوى'])}`],
  notify: ['الإشعارات', () => disabled(['إنشاء إشعار', 'تحديد المستهدفين', 'نشر'])],
  tools: ['الأدوات والمساعد', () => `<div class="box">مجرب الأكواد: <span class="on">يعمل</span></div><div class="box">المساعد الذكي: <span class="off">غير مربوط</span></div>${disabled(['إعدادات المساعد'])}`],
  roles: ['الصلاحيات والسجل', () => `<div class="box">اللوحة للمسؤول فقط. المدرس والطالب لا يدخلانها.</div>${disabled(['إدارة الأدوار', 'سجل العمليات'])}`],
  stats: ['الإحصائيات', () => { const max = Math.max(1, ...stats().map(s => s[1] || 0)); return `<div class="bar"><button class="pri" data-a="csv">تصدير CSV</button></div><div class="cards">${stats().map(([t, v]) => `<div class="box">${t}: <b>${v ?? 'لا تتوفر بيانات'}</b>${v ? `<div class="meter" style="width:${v / max * 100}%"></div>` : ''}</div>`).join('')}</div>`; }],
  check: ['فحص ما قبل النشر', () => '<div class="bar"><button class="pri" data-a="check">تشغيل الفحص</button></div><div id="result"></div>'],
  publish: ['النشر والنسخ', () => `<div class="box"><p>حمّل content.json وضعه مكان الملف الحالي على الاستضافة. المسودات والإجابات الصحيحة لا تدخل فيه.</p><div class="bar"><button class="pri" data-a="publish">مراجعة ونشر</button><button data-a="backup">نسخة احتياطية كاملة</button><button class="danger" data-a="drop">إلغاء المسودة</button></div><label>استعادة نسخة احتياطية<input type="file" id="restore" accept=".json"></label></div>`]
};
const key = () => PAGES[location.hash.slice(1)] ? location.hash.slice(1) : 'sections';
function render() {
  if (!ok || !D) return; const k = key();
  $('#side').innerHTML = Object.entries(PAGES).filter(([p]) => p !== 'user').map(([p, [t]]) => `<a href="#${p}" ${p === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24"><path d="${IC[p] || 'M5 5h14v14H5z'}"/></svg>${t}</a>`).join('');
  main.innerHTML = `<h1>${PAGES[k][0]}</h1>${PAGES[k][1]()}`;
}
const confirmBox = (text, a) => { dlg.innerHTML = `<h1>تأكيد</h1><p>${text}</p><div class="bar"><button class="pri" data-a="${a}">تأكيد</button><button data-a="close">إلغاء</button></div>`; if (!dlg.open) dlg.showModal(); };
function move(k, id, to) { const a = D[k], i = a.findIndex(x => x.id === id); if (i < 0 || to < 0 || to >= a.length) return; change(() => a.splice(to, 0, ...a.splice(i, 1)), 'تم الترتيب'); }
let target;
document.addEventListener('click', async e => {
  if (e.target.id === 'burger') return document.body.classList.toggle('open');
  if (e.target.closest('nav a')) document.body.classList.remove('open');
  const a = e.target.dataset.a; if (!a || !ok) return;
  const k = key(), id = e.target.closest('.item')?.dataset.id, i = D[k]?.findIndex(x => x.id === id);
  const near = step => { const r = rows(k), n = r[r.findIndex(x => x.id === id) + step]; if (n) move(k, id, D[k].indexOf(n)); };
  if (a === 'close') dlg.close();
  if (a === 'add') edit(k);
  if (a === 'edit') edit(k, id);
  if (a === 'up') near(-1); if (a === 'down') near(1);
  if (a === 'copy') change(() => D[k].splice(i + 1, 0, { ...structuredClone(D[k][i]), id: uid(), title: D[k][i].title + ' (نسخة)', published: false }));
  if (a === 'toggle') { const x = { ...D[k][i], published: !D[k][i].published }, er = x.published && invalid(k, x); er ? msg(er) : change(() => D[k][i] = x); }
  if (a === 'del') { const u = used(k, id); if (u.length) return msg('لا يمكن الحذف، مرتبط بـ: ' + u.join('، ')); target = [k, id]; confirmBox('حذف «' + esc(D[k][i].title) + '»؟', 'dodel'); }
  if (a === 'dodel') { dlg.close(); change(() => D[target[0]] = D[target[0]].filter(x => x.id !== target[1]), 'تم الحذف'); }
  if (a === 'publish') { const now = toContent(D); confirmBox(['sections', 'courses', 'library', 'quizzes', 'banners', 'projects'].map(c => `${COL[c][0]}: ${(base[c] || []).length} ← ${now[c].length}`).join('<br>') + `<br>الدروس المنشورة: ${published('lessons').length}`, 'dopub'); }
  if (a === 'dopub' && await allowed()) { dlg.close(); download('content.json', JSON.stringify(toContent(D), null, 1)); }
  if (a === 'backup') download('content-backup.json', JSON.stringify({ draft: D }, null, 1));
  if (a === 'drop') confirmBox('ستفقد كل التعديلات غير المنشورة', 'dodrop');
  if (a === 'dodrop') { dlg.close(); change(() => D = { ...toDraft(base), cert: base.certificate || { style: 'classic' } }, 'ألغيت المسودة'); }
  if (a === 'csv') download('stats.csv', '\ufeffالمؤشر,القيمة\n' + stats().map(([t, v]) => `${t},${v ?? 'لا تتوفر بيانات'}`).join('\n'), 'text/csv');
  if (a === 'check') check();
  if (a === 'uipub') confirmBox('عدد النصوص المعدلة: ' + leaves(uiDraft).filter(([, v], n) => v !== leaves(ui)[n][1]).length, 'douipub');
  if (a === 'douipub') { dlg.close(); download('ui.json', JSON.stringify(uiDraft, null, 2)); }
  if (a === 'uidrop') { uiDraft = structuredClone(ui); localStorage.removeItem('academy_ui_draft'); render(); }
});
document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, k = f.dataset.k, v = Object.fromEntries(new FormData(f)); if (!k) return;
  const old = D[k].find(x => x.id === f.dataset.id), x = { ...old, id: old?.id || uid() };
  for (const [n, , y] of COL[k][1]) x[n] = y === 'list' ? split(v[n]) : v[n].trim();
  x.published = !!v.published; const er = invalid(k, x); if (er) return $('#err').textContent = er;
  dlg.close(); change(() => old ? D[k][D[k].indexOf(old)] = x : D[k].push(x));
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { filter.q = t.value; $('#list').innerHTML = list(key()); }
  if (t.id === 'uq') document.querySelectorAll('.ut').forEach(l => l.hidden = !(l.textContent + l.querySelector('textarea').value).includes(t.value));
  if (t.dataset.path) { const p = JSON.parse(t.dataset.path); p.slice(0, -1).reduce((o, k) => o[k], uiDraft)[p.at(-1)] = t.value; localStorage.setItem('academy_ui_draft', JSON.stringify({ ui, uiDraft })); }
});
document.addEventListener('change', async e => {
  const t = e.target; if (t.id === 'p') { filter.p = t.value; $('#list').innerHTML = list(key()); }
  if (!['ui', 'restore'].includes(t.id) || !t.files[0]) return;
  let j; try { j = JSON.parse(await t.files[0].text()); if (!j || typeof j !== 'object') throw 0; } catch { return msg('ملف JSON غير صالح'); }
  if (t.id === 'ui') { ui = j; uiDraft = structuredClone(j); render(); }
  else if (j.draft && Object.keys(COL).every(k => Array.isArray(j.draft[k]))) change(() => D = j.draft, 'تمت الاستعادة'); else msg('ليست نسخة احتياطية صالحة');
});
let drag;
document.addEventListener('dragstart', e => drag = e.target.dataset?.id);
document.addEventListener('dragover', e => e.target.closest('.item') && e.preventDefault());
document.addEventListener('drop', e => { const t = e.target.closest('.item'); if (t && drag) { e.preventDefault(); move(key(), drag, D[key()].findIndex(x => x.id === t.dataset.id)); } });
addEventListener('hashchange', () => { filter = { q: '', p: '' }; render(); });
(async () => {
  try {
    ok = await allowed(); if (!ok) return main.innerHTML = '<div class="box">غير مصرح لك بدخول لوحة التحكم.</div>';
    base = await (await fetch('content.json', { cache: 'no-store' })).json();
    let saved; try { saved = JSON.parse(localStorage.getItem(KEY)); const u = JSON.parse(localStorage.getItem('academy_ui_draft')); if (u) ({ ui, uiDraft } = u); } catch {}
    D = saved || toDraft(base); D.cert ||= base.certificate || { style: 'classic' }; $('#who').textContent = API.local ? 'مسؤول محلي' : 'مسؤول'; render();
  } catch { main.innerHTML = '<div class="box">تعذر تحميل المحتوى. أعد تحميل الصفحة.</div>'; }
})();
