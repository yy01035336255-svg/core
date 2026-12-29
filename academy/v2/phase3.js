const LV = ['مبتدئ', 'متوسط', 'متقدم'];
let X = { q: '', domain: '', level: '', type: '', state: '' };
const baseLoad = loadData;
loadData = async () => { await baseLoad(); C.sections = (C.sections || []).filter(s => !s.hidden).sort((a, b) => (a.order || 0) - (b.order || 0)); C.projects = (C.projects || []).filter(p => p.published !== false); C.courses = C.courses.filter(c => c.published !== false); };
const inSec = (list, id) => list.filter(x => x.section === id);
const enc = encodeURIComponent;
function secCard(s) {
  const cs = inSec(C.courses, s.id), n = cs.flatMap(lessons).length;
  return `<a class="card sec" href="#section/${enc(s.id)}">${url(s.image) ? `<img src="${url(s.image)}" alt="" loading="lazy">` : `<i class="i-${esc(s.id)}" aria-hidden="true">${svg(I[s.id] || I.code)}</i>`}<span><h2>${esc(s.title)}</h2><p>${esc(s.desc)}</p><small class="muted">${esc(s.level)} | ${cs.length ? cs.length + ' دورة' : 'لا توجد دورات بعد'}${n ? ' | ' + n + ' درس' : ''}</small><b class="badge">استكشف القسم</b></span></a>`;
}
function results() {
  if (!Object.values(X).some(Boolean)) return C.sections.map(secCard).join('') || empty('لا توجد أقسام');
  const q = X.q.trim().toLowerCase(), has = (...t) => t.join(' ').toLowerCase().includes(q);
  const dom = id => !X.domain || X.domain === id, lvl = v => !X.level || String(v || '').includes(X.level);
  const state = c => !X.state || (X.state === 'available' ? lessons(c).length > 0 : started(c));
  let out = '';
  // مستوى القسم نطاق (مبتدئ - متقدم) فيطابق أي مستوى
  if (!X.state && (!X.type || X.type === 'section')) out += C.sections.filter(s => dom(s.id) && (!X.level || s.level.includes(X.level) || s.level === 'مبتدئ - متقدم') && has(s.title, s.desc, ...(s.groups || []).flatMap(g => [g.title, ...g.topics]))).map(secCard).join('');
  const courses = C.courses.filter(c => dom(c.section) && lvl(c.level) && state(c));
  if (!X.type || X.type === 'course') out += courses.filter(c => has(c.title, c.desc, c.category)).map(courseCard).join('');
  if (!X.type || X.type === 'lesson') out += courses.flatMap(lessons).filter(l => has(l.title, l.desc)).map(l => link('lesson/' + enc(l.id), l.title, 'درس')).join('');
  if (!X.state && (!X.type || X.type === 'project')) out += C.projects.filter(p => dom(p.section) && lvl(p.level) && has(p.title, p.desc, ...(p.skills || []))).map(p => link('project/' + enc(p.id), p.title, 'مشروع | ' + (p.level || ''))).join('');
  return out || empty('لا توجد نتائج مطابقة');
}
const sel = (k, label, opts) => `<select data-x="${k}" aria-label="${label}"><option value="">${label}</option>${opts.map(([v, t]) => `<option value="${esc(v)}" ${X[k] === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
const list = a => a?.length ? `<ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
const group = (title, html) => html ? `<h2>${title}</h2>${html}` : '';
PAGES.sections = ['الأقسام', () => `<input type="search" id="xq" placeholder="ابحث عن قسم أو دورة أو لغة" value="${esc(X.q)}"><div class="grid">${sel('domain', 'كل المجالات', C.sections.map(s => [s.id, s.title]))}${sel('level', 'كل المستويات', LV.map(v => [v, v]))}${sel('type', 'كل المحتوى', [['section', 'أقسام'], ['course', 'دورات'], ['lesson', 'دروس'], ['project', 'مشاريع']])}${sel('state', 'كل الحالات', [['available', 'دورات متاحة'], ['started', 'دورات بدأتها']])}</div><div id="xlist">${results()}</div>`];
PAGES.section = ['القسم', id => {
  const s = C.sections.find(s => s.id === id); if (!s) return empty('القسم غير موجود');
  const rank = c => { const i = LV.indexOf(c.level); return i < 0 ? 9 : i; };
  const cs = inSec(C.courses, id).sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || rank(a) - rank(b));
  const ids = cs.map(c => c.id);
  return secCard(s).replace(/^<a class="card sec" href="[^"]*"/, '<div class="card sec"').replace(/<b class="badge">.*<\/a>$/, '</span></div>') + favBtn('section/' + id) +
    group('ماذا ستتعلم؟', (s.groups || []).map((g, i) => `<details class="card" ${i ? '' : 'open'}><summary><b>${esc(g.title)}</b></summary>${list(g.topics)}</details>`).join('')) +
    group('المهارات', list(s.skills)) +
    group('الدورات بالترتيب المقترح', cs.map(courseCard).join('') || empty('لا توجد دورات منشورة في هذا القسم بعد')) +
    group('الدروس المتاحة', cs.flatMap(lessons).map(l => link('lesson/' + enc(l.id), l.title, l.duration)).join('')) +
    group('المشاريع', (id === 'projects' ? C.projects : inSec(C.projects, id)).map(p => link('project/' + enc(p.id), p.title, p.level)).join('') || empty('لا توجد مشاريع منشورة بعد')) +
    group('من المكتبة', inSec(C.library, id).filter(x => x.published !== false).map(x => link('item/' + enc(x.id), x.title, x.type)).join('')) +
    group('الاختبارات', C.quizzes.filter(q => ids.includes(q.course)).map(q => link('quiz/' + enc(q.id), q.title, 'اختبار')).join('')) +
    (s.tools ? group('الأدوات', link('tools', 'مجرب الأكواد', 'HTML / CSS / JS')) : '') + link('achievements', 'تقدمي وإنجازاتي');
}];
PAGES.project = ['المشروع', id => {
  const p = C.projects.find(p => p.id === id); if (!p) return empty('المشروع غير موجود');
  return card(esc(p.title), `<p>${esc(p.desc)}</p>${info('المستوى', p.level)}${group('المهارات المطلوبة', list(p.skills))}${group('المتطلبات', list(p.requires))}${group('خطوات التنفيذ', list(p.steps))}${group('النتيجة المطلوبة', p.result ? `<p>${esc(p.result)}</p>` : '')}${group('الملفات التعليمية', (p.files || []).filter(f => url(f.url)).map(f => `<a class="btn" style="display:block" href="${url(f.url)}" target="_blank" rel="noopener noreferrer">${esc(f.title)}</a>`).join(''))}`);
}];
document.addEventListener('input', e => { if (e.target.id === 'xq') { X.q = e.target.value; $('#xlist').innerHTML = results(); } });
document.addEventListener('change', e => { const k = e.target.dataset.x; if (k) { X[k] = e.target.value; $('#xlist').innerHTML = results(); } });

