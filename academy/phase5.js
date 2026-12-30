let GQ = '';
function globalResults() {
  const q = GQ.trim().toLowerCase(); if (!q) return '';
  const hit = x => [x.title, x.desc, x.category, x.type, x.lang, ...(x.keywords || []), ...(x.skills || []), ...(x.groups || []).flatMap(g => [g.title, ...g.topics])].join(' ').toLowerCase().includes(q);
  return [['section', C.sections, 'قسم'], ['course', C.courses, 'دورة'], ['lesson', C.courses.flatMap(lessons), 'درس'], ['item', C.library.filter(x => x.published !== false), 'مكتبة'], ['project', C.projects, 'مشروع'], ['quiz', C.quizzes, 'اختبار']]
    .flatMap(([r, a, t]) => a.filter(hit).map(x => link(r + '/' + encodeURIComponent(x.id), x.title, t))).join('') || empty('لا توجد نتائج');
}
wrap('', h => `<input type="search" id="gq" placeholder="ابحث في الأكاديمية كلها" aria-label="بحث شامل" value="${esc(GQ)}"><div id="gres">${globalResults()}</div>` + h);
document.addEventListener('input', e => { if (e.target.id === 'gq') { GQ = e.target.value; $('#gres').innerHTML = globalResults(); } });
const done = () => C.courses.filter(complete);
wrap('achievements', h => h + card('شهاداتي', done().map(c => link('cert/' + encodeURIComponent(c.id), c.title, 'عرض وتنزيل الشهادة')).join('') || '<p class="muted">أكمل دورة لتحصل على شهادتها.</p>'));
wrap('course', (h, id) => done().some(c => c.id === id) ? `<a class="btn gold" style="display:block;text-align:center" href="#cert/${encodeURIComponent(id)}">شهادتي</a>` + h : h);
PAGES.cert = ['الشهادة', id => {
  const c = done().find(c => c.id === id); if (!c) return empty('الشهادة تظهر بعد إكمال كل دروس الدورة');
  if (user.name === 'مستخدم جديد') return card('اكتب اسمك أولاً', '<a class="btn gold" style="display:block" href="#profile">تعديل الاسم</a>');
  const when = lessons(c).map(l => S.done[l.id]).sort().at(-1);
  setTimeout(() => { const cv = $('#cv'); if (cv) drawCert(cv, C.certificate, { name: user.name, course: c.title, date: new Date(when).toLocaleDateString('ar-EG') }).then(() => $('#dlc').disabled = false).catch(() => toast('تعذر تحميل قالب الشهادة', 1)); });
  return '<canvas id="cv" class="wide"></canvas><button class="btn gold" id="dlc" data-act="dlcert" disabled>تنزيل الشهادة</button>';
}];
ACT.dlcert = () => $('#cv').toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'certificate.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href)); });

