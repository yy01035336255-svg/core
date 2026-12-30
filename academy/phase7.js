// 3) تشغيل Python
let worker, timer;
const pyStop = () => { worker?.terminate(); worker = null; clearTimeout(timer); };
wrap('tools', h => card('تشغيل Python', '<textarea id="pycode" dir="ltr" rows="7">for i in range(3):\n    print("مرحباً", i)</textarea><button class="btn gold" data-act="runpy">تشغيل Python</button><pre id="pyout" dir="ltr" aria-live="polite"></pre><p class="muted">أول تشغيل يحتاج إنترنت وقد يستغرق ثواني. input() غير مدعومة.</p>') + h);
ACT.runpy = () => {
  const out = $('#pyout'), end = t => { clearTimeout(timer); out.textContent = t; };
  out.textContent = 'جار التشغيل…'; clearTimeout(timer);
  const fail = () => { pyStop(); end('تعذر تحميل Python، تحقق من الاتصال'); };
  if (!worker) { worker = new Worker('py-worker.js'); worker.onerror = fail; }
  timer = setTimeout(fail, 60000);
  worker.onmessage = e => { if (e.data.started) { clearTimeout(timer); timer = setTimeout(() => { pyStop(); end('أوقف التنفيذ: تجاوز 10 ثوان'); }, 10000); } else end(e.data.out); };
  worker.postMessage($('#pycode').value);
};
// 4) النقاط والشارات وأيام المذاكرة
const day = d => new Date(d).toLocaleDateString('en-CA');
function game() {
  const done = Object.values(S.done), passed = Object.values(S.quiz).filter(r => r.passed).length, days = new Set(done.map(day));
  const d = new Date(); if (!days.has(day(d))) d.setDate(d.getDate() - 1);
  let streak = 0; while (days.has(day(d))) { streak++; d.setDate(d.getDate() - 1); }
  return { points: done.length * 10 + passed * 20, streak, badges: [['أول درس', done.length >= 1], ['10 دروس', done.length >= 10], ['أول دورة', C.courses.some(complete)], ['أول اختبار', passed >= 1], ['3 أيام متتالية', streak >= 3]] };
}
wrap('achievements', h => { const g = game(); return card('نقاطي', info('النقاط', String(g.points)) + info('أيام متتالية', String(g.streak))) + card('الشارات', `<div class="badges">${g.badges.map(([t, on]) => `<span class="${on ? 'badge' : 'locked'}">${on ? '★' : '🔒'} ${t}</span>`).join('')}</div>`) + h + link('notes', 'ملاحظاتي'); });
wrap('', h => { const g = game(); return `<a class="card streak" href="#achievements"><b>🔥 ${g.streak} يوم متتال</b><b>★ ${g.points} نقطة</b></a>` + h; });
// 5) ملاحظات الدروس
wrap('lesson', (h, id) => C.courses.flatMap(lessons).some(l => l.id === id) ? h + `<form class="card" data-note="${esc(id)}"><label for="note">ملاحظاتي على الدرس</label><textarea id="note" name="v" rows="4" maxlength="2000">${esc(S.notes?.[id])}</textarea><button class="btn gold">حفظ الملاحظة</button></form>` : h);
PAGES.notes = ['ملاحظاتي', () => Object.entries(S.notes || {}).map(([id, t]) => { const l = C.courses.flatMap(lessons).find(l => l.id === id); return l ? link('lesson/' + encodeURIComponent(id), l.title, t.slice(0, 80)) : ''; }).join('') || empty('لا توجد ملاحظات بعد')];
// 6) الخصوصية والشروط (مسودة تحتاج مراجعة قانونية)
window.PUBLIC = ['privacy', 'terms'];
const legal = parts => '<p class="muted">مسودة تحتاج مراجعة قانونية قبل النشر.</p>' + parts.map(([t, b]) => card(t, `<p>${b}</p>`)).join('') + '<a class="btn" style="display:block;text-align:center" href="#">رجوع</a>';
PAGES.privacy = ['سياسة الخصوصية', () => legal([['البيانات التي نحفظها', 'الاسم والبريد والصورة، وتقدمك التعليمي ومفضلتك وملاحظاتك ونتائجك.'], ['لماذا', 'لتشغيل حسابك ومتابعة تعلمك وإصدار شهاداتك.'], ['مكان الحفظ', API.local ? 'في هذه النسخة تحفظ البيانات على جهازك فقط.' : 'على خوادم الأكاديمية.'], ['خدمات خارجية', 'الخطوط وتشغيل Python تحمل من مزودين خارجيين، والروابط الخارجية لها سياساتها.'], ['حقوقك', 'يمكنك طلب تصحيح بياناتك أو حذفها بالتواصل مع إدارة الأكاديمية.']])];
PAGES.terms = ['شروط الاستخدام', () => legal([['استخدام الأكاديمية', 'المحتوى للتعلم الشخصي، ويمنع إعادة بيعه أو نشره دون إذن.'], ['حسابك', 'أنت مسؤول عن سرية بيانات دخولك.'], ['السلوك', 'يمنع استخدام ما تتعلمه للإضرار بالغير أو اختراق أنظمة دون إذن.'], ['الشهادات', 'تثبت إتمام محتوى الأكاديمية ولا تعد مؤهلاً رسمياً.'], ['التعديلات', 'قد تحدث هذه الشروط، ويعلن عن التغييرات المهمة.']])];
wrap('account', h => h.replace('<div class="banner">', m => row('privacy', 'info', 'سياسة الخصوصية') + row('terms', 'info', 'شروط الاستخدام') + m));
// 1) شاشات الدخول
let mode = 'login';
const field = (n, t, type, extra = '') => `<label for="a-${n}">${t}</label><input id="a-${n}" name="${n}" type="${type}" required ${extra}>`;
window.authView = () => {
  const ready = mode === 'login' ? API.login && !API.local : mode === 'register' ? API.register : API.forgot;
  const title = { login: 'تسجيل الدخول', register: 'إنشاء حساب', forgot: 'نسيت كلمة المرور' }[mode];
  return `<div style="text-align:center">${LOGO}<h1>أكاديمية البرمجة</h1></div><form class="card" data-auth="${mode}"><h2>${title}</h2>${mode === 'register' ? field('name', 'الاسم', 'text', 'minlength="3" maxlength="40"') : ''}${field('email', 'البريد الإلكتروني', 'email', 'autocomplete="email"')}${mode !== 'forgot' ? field('password', 'كلمة المرور', 'password', `minlength="8" autocomplete="${mode === 'login' ? 'current' : 'new'}-password"`) : ''}${mode === 'register' ? field('confirm', 'تأكيد كلمة المرور', 'password') + '<label class="sw">أوافق على الشروط والخصوصية<input type="checkbox" required></label>' : ''}<button class="btn gold" ${ready ? '' : 'disabled'}>${mode === 'forgot' ? 'إرسال رابط الاستعادة' : title}</button>${ready ? '' : '<p class="muted">محتاج ربط من السيرفر</p>'}</form>${[['login', 'لدي حساب'], ['register', 'إنشاء حساب جديد'], ['forgot', 'نسيت كلمة المرور؟']].filter(([m]) => m !== mode).map(([m, t]) => `<button class="btn" data-act="auth" data-id="${m}">${t}</button>`).join('')}${API.local ? '<button class="btn" data-act="login">المتابعة على هذا الجهاز</button>' : ''}<p style="text-align:center"><a href="#privacy">الخصوصية</a> · <a href="#terms">الشروط</a></p>`;
};
ACT.auth = el => { mode = el.dataset.id; render(); };
document.addEventListener('submit', e => {
  const f = e.target, note = f.dataset.note, auth = f.dataset.auth; if (!note && !auth) return; e.preventDefault();
  const d = Object.fromEntries(new FormData(f));
  if (note) return run(async () => { const notes = { ...S.notes }; if (d.v.trim()) notes[note] = d.v.trim(); else delete notes[note]; await API.saveState({ ...S, notes }); S.notes = notes; }, 'تم حفظ الملاحظة');
  if (auth === 'register' && d.password !== d.confirm) return toast('كلمتا المرور غير متطابقتين', 1);
  run(async () => {
    if (auth === 'forgot') { await API.forgot(d.email); return toast('إذا كان البريد مسجلاً ستصلك رسالة'); }
    if (auth === 'register') await API.register(d.name, d.email, d.password); else await API.login(d.email, d.password);
    mode = 'login'; location.hash = ''; await load();
  });
});
load();
