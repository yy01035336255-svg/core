const $ = s => document.querySelector(s), view = $('#view'), dlg = $('#dlg');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const svg = (p, c = '') => `<svg class="${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const I = {
  user: '<circle cx="12" cy="7" r="4"/><path d="M4 21c0-10 16-10 16 0z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  bell: '<path d="M6 17V10a6 6 0 0 1 12 0v7l2 1H4zM10 21h4"/>',
  bot: '<rect x="4" y="8" width="16" height="12" rx="4"/><path d="M12 8V4M9 13v1m6-1v1"/>',
  help: '<path d="M4 15v-3a8 8 0 0 1 16 0v3M4 13h3v6H4zM17 13h3v6h-3zM18 19c0 2-3 2-6 2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  out: '<path d="M13 4H5v16h8M10 12h11m-4-4 4 4-4 4"/>', chev: '<path d="m15 5-7 7 7 7"/>', back: '<path d="m9 5 7 7-7 7"/>',
  crown: '<path d="m3 7 5 4 4-7 4 7 5-4-2 12H5z"/>', home: '<path d="m3 11 9-8 9 8v10H3z"/>',
  grid: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>', star: '<path d="m12 3 3 6 6 1-4.500 4.500 1 6.500-5.500-3-5.500 3 1-6.500L3 10l6-1z"/>'
};
const LOGO = `<svg class="logo" viewBox="0 0 64 64" aria-label="شعار الأكاديمية"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#4f46e5"/><stop offset="1" stop-color="#14b8a6"/></linearGradient></defs><rect x="6" y="14" width="52" height="46" rx="15" fill="url(#lg)"/><path d="M32 2 60 13 32 24 4 13z" fill="#0f1535"/><path d="M54 16v12" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round"/><path d="m22 32-8 8 8 8m20-16 8 8-8 8m-7-19-6 22" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
Object.assign(I, {
  play: '<rect x="3" y="4" width="18" height="16" rx="4"/><path d="m10 9 5 3-5 3z"/>', trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 4 2 5 4 5m9-5h3c0 4-2 5-4 5m-4 3v4m-4 2h8"/>',
  books: '<path d="M4 4h4v16H4zM10 4h4v16h-4zM16 5l3.5-1 3 15-3.500 1z"/>', code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-14-2 16"/>',
  basics: '<path d="M9 18h6m-5 3h4M12 3a6 6 0 0 0-3 11v1h6v-1a6 6 0 0 0-3-11z"/>', python: '<path d="M9 11V5q0-2 3-2t3 2v5q0 2-3 2t-3 2v5q0 2 3 2t3-2v-4M9 8H5q-2 0-2 4t2 4h4m6-8h4q2 0 2 4t-2 4h-4"/>',
  web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18"/>', mobile: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4"/>',
  ai: '<rect x="6" y="6" width="12" height="12" rx="3"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4M10 14l2-5 2 5"/>', db: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
  se: '<path d="M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4"/>', desktop: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 21h8m-4-5v5"/>',
  security: '<path d="M12 3 4 6v6c0 5 4 8 8 9 4-1 8-4 8-9V6zM9 12l2 2 4-4"/>', projects: '<path d="M14 4q5-2 6-1 1 1-1 6l-6 7-5-5zM8 11l-4 1 3-5h4m2 9-1 4 5-3v-4M5 16l-2 5 5-2"/>'
});
let user, notes = [], busy = false, pending = '';
const pic = u => u ? `<img src="${esc(u)}" alt="الصورة الشخصية">` : svg(I.user).replace('<svg', '<svg style="width:70%;height:70%;margin-top:14%;color:#0b1b4a"');
const toast = (m, bad) => { const t = $('#toast'); t.textContent = m; t.className = 'on' + (bad ? ' bad' : ''); clearTimeout(t.h); t.h = setTimeout(() => t.className = '', 2800); };
async function run(fn, ok) {
  if (busy) return; busy = true; const bs = [...document.querySelectorAll('button')]; bs.forEach(b => b.disabled = true);
  try { await fn(); if (ok) toast(ok); return true; }
  catch (e) { if (e.status === 401) { user = null; dlg.close(); render(); toast('انتهت الجلسة، سجل الدخول من جديد', 1); } else toast(e.message || 'حدث خطأ، حاول مرة أخرى', 1); }
  finally { busy = false; bs.forEach(b => b.disabled = false); }
}
const row = (act, icon, label, extra = '') => `<button class="row ${extra}" data-act="${act}">${svg(I[icon])}<span>${label}</span>${svg(I.chev, 'chev')}</button>`;
const card = (t, body) => `<section class="card"><h2>${t}</h2>${body}</section>`;
const empty = t => `<div class="card empty">${t}</div>`;
const info = (k, v) => v ? `<div class="info"><b>${k}</b><span>${esc(v)}</span></div>` : '';
const level = () => user.level ? esc(user.level) : 'لم يحدد المستوى بعد';
const ROLE_TXT = { student: 'طالب في الأكاديمية', teacher: 'مدرس في الأكاديمية', owner: 'صاحب المنصة' };
const roleTxt = () => ROLE_TXT[user && user.role] || ROLE_TXT.student;
const nameForm = () => `<form class="card" data-form="name"><label for="n">الاسم</label><input id="n" name="v" maxlength="40" value="${esc(user.name)}"><button class="btn gold">حفظ الاسم</button></form>`;
const sw = (k, t) => `<label class="sw">${t}<input type="checkbox" data-pref="${k}" ${user.prefs?.[k] === false ? '' : 'checked'}></label>`;
const TYPES = { lesson: 'دروس جديدة', quiz: 'اختبارات', homework: 'واجبات', update: 'تحديثات الأكاديمية' };
const shown = () => notes.filter(n => user.prefs?.[n.type] !== false);
const PAGES = {
  account: ['حسابي', () => `<section class="card profile"><button class="av" data-act="photo" aria-label="تغيير الصورة">${pic(user.avatar)}</button><div>${svg(I.crown)} <b>${esc(user.name)}</b><p>${roleTxt()}</p><span class="badge">★ ${level()}</span></div></section>
    ${row('profile', 'user', 'ملفي الشخصي')}${row('settings', 'gear', 'إعدادات الحساب')}${row('notifications', 'bell', 'إشعاراتي' + (shown().some(n => !n.read) ? ` <span class="badge">${shown().filter(n => !n.read).length}</span>` : ''))}${row('assistant', 'bot', 'مساعد الأكاديمية')}${row('help', 'help', 'المساعدة والدعم')}${row('about', 'info', 'عن الأكاديمية')}${row('logout', 'out', 'تسجيل الخروج / تغيير الحساب', 'out')}
    <div class="banner"><svg viewBox="0 0 80 80" aria-hidden="true"><rect x="12" y="62" width="56" height="10" rx="3" fill="#2dd4bf"/><rect x="18" y="52" width="46" height="10" rx="3" fill="#818cf8"/><path d="M26 10h28v14a14 14 0 0 1-28 0zM36 36h8v10h8v6H28v-6h8z" fill="#fbbf24"/><path d="M26 15H16c0 12 7 14 12 14m26-14h10c0 12-7 14-12 14" fill="none" stroke="#fbbf24" stroke-width="4"/><path d="m40 15 3 6 6 1-4 4 1 6-6-3-6 3 1-6-4-4 6-1z" fill="#fff"/></svg><p>معاً نحو<br>مستقبل أفضل</p></div>`],
  profile: ['ملفي الشخصي', () => `<div class="card" style="text-align:center"><button class="av" data-act="photo" aria-label="تغيير الصورة">${pic(user.avatar)}</button>${info('الاسم', user.name)}${info('اسم المستخدم', user.username)}${info('البريد', user.email)}${info('المستوى', user.level || 'لم يحدد بعد')}${info('تاريخ الانضمام', user.joinedAt)}<p class="muted">المستوى تحدده إدارة الأكاديمية فقط.</p></div>${nameForm()}`],
  settings: ['إعدادات الحساب', () => nameForm() + `<button class="btn gold" data-act="photo">تغيير الصورة الشخصية</button><br><br>` +
    card('كلمة المرور', API.changePassword ? `<form data-form="pass"><input type="password" name="old" placeholder="الحالية" autocomplete="current-password" required><input type="password" name="new" placeholder="الجديدة (8 أحرف على الأقل)" autocomplete="new-password" minlength="8" required><button class="btn gold">تغيير كلمة المرور</button></form>` : '<p class="muted">غير متاحة حتى ربط نظام الحسابات.</p>') +
    card('تفضيلات الإشعارات', Object.entries(TYPES).map(([k, t]) => sw(k, t)).join('')) + card('اللغة', '<p>العربية</p>') +
    card('الخصوصية', `<p class="muted">${API.local ? 'بياناتك محفوظة على هذا الجهاز فقط.' : 'يمكنك تعديل اسمك وصورتك وتفضيلاتك فقط.'}</p>`)],
  notifications: ['إشعاراتي', () => shown().length ? `<button class="btn gold" data-act="readall">قراءة الكل</button><br><br>` + shown().map(n => `<article class="card" style="${n.read ? 'opacity:.65' : ''}"><small class="muted">${esc(TYPES[n.type] || 'إشعار')}</small><h2>${esc(n.title)}</h2><p>${esc(n.body)}</p>${n.read || !API.markRead ? '' : `<button class="btn" data-act="read" data-id="${esc(n.id)}">تحديد كمقروء</button>`}${API.deleteNotification ? `<button class="btn" data-act="del" data-id="${esc(n.id)}">حذف</button>` : ''}</article>`).join('') : empty('لا توجد إشعارات حالياً')],
  assistant: ['مساعد الأكاديمية', () => card('مساعدك في البرمجة', '<p>شرح الدروس والأكواد والأخطاء، والإجابة عن أسئلتك، وترشيح الدورة المناسبة.</p>' + (API.links.assistant ? `<a class="btn gold" style="display:block;text-align:center" href="${esc(API.links.assistant)}">ابدأ المحادثة</a>` : '<p class="muted">المساعد غير مربوط بعد.</p>'))],
  help: ['المساعدة والدعم', () => [['كيف أغير صورتي؟', 'اضغط على الصورة، اختر ملفاً، ثم احفظ.'], ['كيف يتغير مستواي؟', 'تحدثه إدارة الأكاديمية ويظهر في حسابك تلقائياً.'], ['كيف أستخدم الأكاديمية؟', 'تنقل بين الرئيسية والأقسام من الشريط السفلي، وافتح الدرس الذي تريده.']].map(([q, a]) => `<details class="card"><summary><b>${q}</b></summary><p>${a}</p></details>`).join('') +
    card('الإبلاغ عن مشكلة / التواصل مع الدعم', API.sendReport ? `<form data-form="report"><textarea name="v" rows="4" maxlength="1000" placeholder="اشرح المشكلة" required></textarea><button class="btn gold">إرسال</button></form>` : '<p class="muted">الدعم غير مربوط بعد.</p>') + (API.getTickets ? row('tickets', 'help', 'متابعة طلباتي') + '<div id="tickets"></div>' : '')],
  about: ['عن الأكاديمية', () => card('نبذة', '<p>أكاديمية البرمجة منصة عربية لتعلم البرمجة: تعلم، طبق، احترف.</p>') + card('أهدافنا', '<p>تبسيط البرمجة، وربط كل درس بالتطبيق، وقياس تقدم الطالب.</p>') + card('رسالتنا', '<p>تعليم برمجي واضح يصل لكل طالب عربي.</p>') + card('التواصل', `<p>${esc(API.contact || 'لم تضف بيانات التواصل الرسمية بعد.')}</p>`) + '<p class="muted">الإصدار 1.0.0</p>']
};
function render() {
  const [key, arg] = location.hash.slice(1).split('/'), [title, html] = PAGES[key] || PAGES[''];
  $('#top').innerHTML = user && !key ? homeTop() : user ? `<button class="round" data-act="${key ? 'back' : 'settings'}" aria-label="${key ? 'رجوع' : 'الإعدادات'}">${svg(I[key ? 'back' : 'gear'])}</button><h1>${title}</h1>${LOGO}` : '';
  view.innerHTML = user || window.PUBLIC?.includes(key) ? html(arg && decodeURIComponent(arg)) : window.authView ? authView() : `<div class="card empty">${LOGO}<h2>تم تسجيل الخروج</h2><button class="btn gold" data-act="login">تسجيل الدخول</button></div>`;
  navBar(key); $('#nav').hidden = !user;
}
async function load() {
  view.innerHTML = '<div class="card empty">جار التحميل…</div>';
  try { user = await API.getUser(); if (user) await loadData(); notes = user && API.getNotifications ? await API.getNotifications() : []; render(); }
  catch (e) { if (e.status === 401) { user = null; render(); } else view.innerHTML = `<div class="card empty">تعذر تحميل الحساب<button class="btn gold" data-act="retry">إعادة المحاولة</button></div>`; }
}
const modal = h => { dlg.innerHTML = h; if (!dlg.open) dlg.showModal(); };
const ACT = {
  back: () => history.length > 1 ? history.back() : location.hash = '', retry: load,
  photo: () => modal(`<h2>الصورة الشخصية</h2><div class="av">${pic(user.avatar)}</div><button class="btn gold" data-act="pick">اختيار من الجهاز</button><button class="btn" data-act="close">إلغاء</button>`),
  pick: () => $('#file').click(), close: () => { pending = ''; dlg.close(); },
  savephoto: () => run(async () => { await API.updateProfile({ avatar: pending }); user = await API.getUser(); dlg.close(); render(); }, 'تم حفظ الصورة'),
  logout: () => modal('<h2>تسجيل الخروج؟</h2><p>ستخرج من حسابك الحالي. بياناتك وتقدمك لن تحذف.</p><button class="btn red" data-act="doout">تأكيد الخروج</button><button class="btn" data-act="close">إلغاء</button>'),
  doout: () => run(async () => { await API.logout(); dlg.close(); user = null; history.replaceState(null, '', '#account'); render(); }),
  login: () => API.links.login ? location.assign(API.links.login) : run(async () => { await API.login(); await load(); }),
  unlinked: () => toast('هذا القسم يربط من ملفات المشروع'),
  readall: () => run(async () => { if (!API.markRead) return; await API.markRead('all'); notes.forEach(n => n.read = true); render(); }),
  read: el => run(async () => { await API.markRead(el.dataset.id); notes.find(n => n.id == el.dataset.id).read = true; render(); }),
  del: el => run(async () => { await API.deleteNotification(el.dataset.id); notes = notes.filter(n => n.id != el.dataset.id); render(); }, 'تم الحذف'),
  tickets: () => run(async () => { const t = await API.getTickets(); $('#tickets').innerHTML = t.length ? t.map(x => card(esc(x.title), esc(x.status))).join('') : empty('لا توجد طلبات'); })
};
document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (!el) return; const a = el.dataset.act; if (el.tagName === 'A') e.preventDefault(); ACT[a] ? ACT[a](el) : location.hash = a; });
document.addEventListener('change', e => { const k = e.target.dataset.pref; if (k) { const on = e.target.checked; run(async () => { const prefs = { ...user.prefs, [k]: on }; await API.updateProfile({ prefs }); user.prefs = prefs; }, 'تم الحفظ').then(ok => ok || render()); } });
document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, d = Object.fromEntries(new FormData(f)), t = f.dataset.form;
  if (t === 'name') { const name = d.v.trim().replace(/\s+/g, ' '); if (!/^[\p{L}\p{M}\p{N} _.\-]{3,40}$/u.test(name)) return toast('الاسم من 3 إلى 40 حرفاً بدون رموز خاصة', 1); run(async () => { await API.updateProfile({ name }); user = await API.getUser(); render(); }, 'تم حفظ الاسم'); }
  if (t === 'pass') run(async () => { await API.changePassword(d.old, d.new); f.reset(); }, 'تم تغيير كلمة المرور');
  if (t === 'report') run(async () => { await API.sendReport(d.v.trim()); f.reset(); }, 'تم إرسال البلاغ');
});
$('#file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (!/^image\/(png|jpeg|webp)$/.test(f.type) || f.size > 5e6) return toast('اختر صورة PNG أو JPG أو WEBP أقل من 5 ميجا', 1);
  try {
    const img = await createImageBitmap(f), s = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = 400;
    c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 400, 400); pending = c.toDataURL('image/jpeg', .85);
    modal(`<h2>معاينة الصورة</h2><div class="av">${pic(pending)}</div><button class="btn gold" data-act="savephoto">حفظ</button><button class="btn" data-act="close">إلغاء</button>`);
  } catch { toast('ملف الصورة تالف أو غير مدعوم', 1); }
});
let page = location.hash, saved = {};
addEventListener('hashchange', () => { track($('video'), true); saved[page] = F; page = location.hash; F = saved[page] || { q: '', cat: 'الكل', type: 'الكل', sort: 'new' }; dlg.close(); render(); scrollTo(0, 0); });
addEventListener('focus', async () => { if (!user || busy || dlg.open) return; try { const u = await API.getUser(); if (u?.level !== user.level) { user = u; render(); } } catch {} }); // تحديث المستوى من الإدارة

