// شاشات تعتمد على السيرفر. للربط: عرّف window.AcademyBackend.admin بالدوال المذكورة في README.
const SRV = API.admin || {};
const cache = {}, ROLES = { student: 'طالب', teacher: 'مدرس', admin: 'مسؤول' };
const off = fn => SRV[fn] ? '' : 'disabled';
const need = (...f) => f.every(x => SRV[x]) ? '' : NEED;
const table = (heads, rows) => `<div class="scroll"><table><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr>${rows || `<tr><td colspan="${heads.length}">لا تتوفر بيانات</td></tr>`}</table></div>`;
function load(name, ...args) { // تحميل مرة واحدة ثم إعادة الرسم
  const k = name + args.join();
  if (!(k in cache) && SRV[name]) { cache[k] = null; SRV[name](...args).then(v => { cache[k] = v; render(); }).catch(() => msg('تعذر التحميل من السيرفر')); }
  return cache[k];
}
async function call(name, ...args) {
  if (!SRV[name]) return msg('محتاج ربط من السيرفر');
  if (!await allowed()) return msg('غير مصرح');
  try { await SRV[name](...args); Object.keys(cache).forEach(k => delete cache[k]); msg('تمت العملية'); render(); return true; }
  catch (e) { msg(e.message || 'فشلت العملية'); }
}
let U = { q: '', role: '', status: '', page: 0, sort: 'name' }, uid_ = null;
const userRows = () => {
  let a = (load('listUsers') || []).filter(u => (u.name + ' ' + (u.email || '')).toLowerCase().includes(U.q.toLowerCase()) && (!U.role || u.role === U.role) && (!U.status || u.status === U.status));
  a.sort((x, y) => String(x[U.sort] || '').localeCompare(String(y[U.sort] || ''), 'ar'));
  const pages = Math.max(1, Math.ceil(a.length / 10)); U.page = Math.min(U.page, pages - 1);
  return table(['الاسم', 'البريد', 'النوع', 'المستوى', 'الحالة', 'التسجيل', 'آخر نشاط'], a.slice(U.page * 10, U.page * 10 + 10).map(u => `<tr><td><a href="#user" data-uid="${esc(u.id)}">${esc(u.name)}</a></td>${[u.email, ROLES[u.role], u.level, u.status, u.joinedAt, u.lastSeen].map(v => `<td>${esc(v || '—')}</td>`).join('')}</tr>`).join('')) + `<div class="bar"><button data-m="prev" ${U.page ? '' : 'disabled'}>السابق</button><span>${U.page + 1} / ${pages}</span><button data-m="next" ${U.page < pages - 1 ? '' : 'disabled'}>التالي</button></div>`;
};
const opt = (k, pairs) => `<select data-u="${k}">${pairs.map(([v, t]) => `<option value="${v}" ${U[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
PAGES.users = ['المستخدمون', () => `<div class="bar"><input id="uqs" type="search" placeholder="بحث بالاسم أو البريد" value="${esc(U.q)}">${opt('role', [['', 'كل الأنواع'], ...Object.entries(ROLES)])}${opt('status', [['', 'كل الحالات'], ['نشط', 'نشط'], ['موقوف', 'موقوف']])}${opt('sort', [['name', 'ترتيب بالاسم'], ['joinedAt', 'بالتسجيل'], ['lastSeen', 'بآخر نشاط']])}<a class="btn" href="#user">معاينة صفحة التفاصيل</a></div><div id="utable">${userRows()}</div>${need('listUsers')}`];
PAGES.user = ['تفاصيل المستخدم', () => {
  const u = (uid_ && load('getUser', uid_)) || {};
  const box = (t, v) => `<div class="box">${t}<b>${esc(v ?? '—')}</b></div>`;
  const act = (fn, t, cls = '') => `<button data-m="${fn}" class="${cls}" ${SRV[fn] && u.id ? '' : 'disabled'}>${t}</button>`;
  return `<a href="#users">→ كل المستخدمين</a><div class="box profile"><i>${esc((u.name || '؟')[0])}</i><div><h2>${esc(u.name || 'اسم المستخدم')}</h2><p>${esc(u.email || 'البريد الإلكتروني')}</p></div></div>
  <div class="cards">${box('نوع الحساب', ROLES[u.role])}${box('المستوى', u.level)}${box('التقدم', u.progress != null ? u.progress + '%' : null)}${box('الدروس المكتملة', u.lessonsDone)}${box('آخر نشاط', u.lastSeen)}</div>
  <h2>الدورات</h2>${table(['الدورة', 'التقدم'], (u.courses || []).map(c => `<tr><td>${esc(c.title)}</td><td>${esc(c.progress)}%</td></tr>`).join(''))}
  <h2>نتائج الاختبارات</h2>${table(['الاختبار', 'الدرجة'], (u.quizzes || []).map(q => `<tr><td>${esc(q.title)}</td><td>${esc(q.score)}</td></tr>`).join(''))}
  <div class="box"><label>المستوى الجديد<input id="lvl" ${off('setLevel')}></label><label>إسناده كمدرس إلى دورة<select id="crs" ${off('assignTeacher')}>${D.courses.map(c => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join('')}</select></label></div>
  <div class="bar">${act('setLevel', 'حفظ المستوى', 'pri')}${act('setRole', 'خلّيه مدرس')}${act('assignTeacher', 'عيّن مدرس')}${act('resetProgress', 'صفّر تقدّمه', 'danger')}${act('deleteUser', 'احذفه', 'danger')}</div>${need('getUser', 'setRole', 'assignTeacher', 'setLevel', 'resetProgress', 'deleteUser')}`;
}];
PAGES.notify = ['الإشعارات', () => `<form class="box" data-f="sendNotification"><label>العنوان<input name="title" required maxlength="80"></label><label>النص<textarea name="body" required rows="3"></textarea></label><label>النوع<select name="type"><option value="lesson">دروس</option><option value="quiz">اختبارات</option><option value="homework">واجبات</option><option value="update">تحديثات</option></select></label><label>المستهدفون<select name="target"><option value="all">الجميع</option><option value="student">الطلاب</option><option value="teacher">المدرسون</option></select></label><br><button class="pri" ${off('sendNotification')}>نشر الإشعار</button>${need('sendNotification')}</form><h2>المرسلة</h2>${table(['العنوان', 'المستهدف', 'التاريخ', 'الحالة'], (load('listNotifications') || []).map(n => `<tr><td>${esc(n.title)}</td><td>${esc(n.target)}</td><td>${esc(n.date)}</td><td>${esc(n.status)}</td></tr>`).join(''))}${need('listNotifications')}`];
PAGES.roles = ['الصلاحيات والسجل', () => `<h2>الأدوار</h2>${table(['الصلاحية', 'مسؤول', 'مدرس', 'طالب'], [['تصفح المحتوى', 1, 1, 1], ['إدارة دوراته', 1, 1, 0], ['إدارة كل المحتوى', 1, 0, 0], ['إدارة المستخدمين', 1, 0, 0], ['لوحة التحكم', 1, 0, 0]].map(([t, ...v]) => `<tr><td>${t}</td>${v.map(x => `<td>${x ? '✓' : '—'}</td>`).join('')}</tr>`).join(''))}<p class="need">السيرفر هو الذي يفرض هذه الصلاحيات.</p><h2>سجل العمليات</h2>${table(['المنفذ', 'العملية', 'العنصر', 'التاريخ', 'النتيجة'], (load('listLog') || []).map(l => `<tr>${[l.by, l.action, l.target, l.date, l.result].map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join(''))}${need('listLog')}`];
PAGES.tools = ['الأدوات والمساعد', () => `<div class="cards"><div class="box">مجرب الأكواد<b class="on">يعمل</b></div><div class="box">المساعد الذكي<b class="off">${API.links.assistant ? 'مربوط' : 'غير مربوط'}</b></div></div><br><form class="box" data-f="saveAssistant"><label>رابط المساعد<input name="url" type="url" required></label><br><button class="pri" ${off('saveAssistant')}>حفظ</button>${need('saveAssistant')}<p class="need">مفاتيح API تحفظ على السيرفر فقط.</p></form>`];
const basePublish = PAGES.publish[1];
PAGES.publish[1] = () => basePublish() + `<div class="box"><button class="pri" data-m="saveContent" ${off('saveContent')}>حفظ ونشر على السيرفر</button>${need('saveContent')}</div>`;
if (SRV.uploadFile) { // تفعيل رفع الملفات داخل نافذة التعديل
  const baseEdit = edit;
  edit = (k, id) => { baseEdit(k, id); const i = dlg.querySelector('input[type=file]'); i.disabled = false; i.id = 'upload'; i.parentElement.nextElementSibling.outerHTML = '<p class="need">بعد الرفع يوضع الرابط في أول خانة رابط فارغة.</p>'; };
}
const CONFIRM = { setRole: 'تحويله إلى مدرس؟', resetProgress: 'تصفير تقدم الطالب؟ لن يحذف حسابه.', deleteUser: 'حذف المستخدم نهائياً؟', saveContent: 'نشر المسودة للطلاب؟' };
function run(fn) {
  const args = { setRole: [uid_, 'teacher'], resetProgress: [uid_], deleteUser: [uid_], setLevel: [uid_, $('#lvl')?.value.trim()], assignTeacher: [uid_, $('#crs')?.value], saveContent: [toContent(D), D] }[fn];
  return call(fn, ...args);
}
let waiting;
document.addEventListener('click', e => {
  const a = e.target.closest('[data-uid]'); if (a) uid_ = a.dataset.uid;
  if (e.target.closest('a[href="#user"]') && !a) uid_ = null;
  const m = e.target.dataset.m; if (!m) return;
  if (m === 'prev' || m === 'next') { U.page += m === 'next' ? 1 : -1; $('#utable').innerHTML = userRows(); }
  else if (m === 'yes') { dlg.close(); run(waiting); }
  else if (CONFIRM[m]) { waiting = m; dlg.innerHTML = `<h1>تأكيد</h1><p>${CONFIRM[m]}</p><div class="bar"><button class="pri" data-m="yes">تأكيد</button><button data-a="close">إلغاء</button></div>`; dlg.showModal(); }
  else run(m);
});
document.addEventListener('input', e => { if (e.target.id === 'uqs') { U.q = e.target.value; U.page = 0; $('#utable').innerHTML = userRows(); } });
document.addEventListener('change', async e => {
  const k = e.target.dataset.u; if (k) { U[k] = e.target.value; U.page = 0; $('#utable').innerHTML = userRows(); }
  if (e.target.id !== 'upload' || !e.target.files[0]) return;
  const f = e.target.files[0]; if (f.size > 20e6 || !/^(image\/(png|jpeg|webp)|application\/pdf)$/.test(f.type)) return msg('صور أو PDF أقل من 20 ميجا فقط');
  if (!await allowed()) return msg('غير مصرح');
  try { const link = await SRV.uploadFile(f), box = [...dlg.querySelectorAll('[name=image],[name=thumb],[name=url]')].find(i => !i.value); if (box) box.value = link; msg('تم الرفع'); } catch { msg('فشل الرفع'); }
});
document.addEventListener('submit', e => { const fn = e.target.dataset.f; if (!fn) return; e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)); call(fn, fn === 'saveAssistant' ? v.url : v); }, true);
render();
const certPreview = () => drawCert($('#cv'), D.cert, { name: 'اسم الطالب', course: 'اسم الدورة', date: 'تاريخ الإتمام' }).catch(() => msg('تعذر رسم القالب'));
PAGES.cert = ['الشهادة', () => { setTimeout(certPreview); const c = D.cert;
  return `<div class="box"><label>التصميم الجاهز<select data-c="style">${Object.entries(CERT.styles).map(([k, v]) => `<option value="${k}" ${c.style === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></label>
  <label>أو ارفع صورة شهادتك (طولية 1240×1754 بكسل، PNG أو JPG)<input type="file" id="certfile" accept="image/png,image/jpeg"></label>
  ${[['nameY', 'مكان الاسم', 48], ['courseY', 'مكان اسم الدورة', 63], ['dateY', 'مكان التاريخ', 91]].map(([k, t, v]) => `<label>${t}<input type="range" min="5" max="97" data-c="${k}" value="${c[k] ?? v}"></label>`).join('')}
  <label>لون الكتابة على صورتك<input type="color" data-c="color" value="${esc(c.color || '#111a3a')}"></label>${c.image ? '<button class="danger" id="certdel">إزالة صورتي</button>' : ''}<p class="need">بعد التعديل انشر من «النشر والنسخ».</p></div><canvas id="cv" style="width:100%;max-width:420px;border:1px solid var(--line)"></canvas>`; }];
document.addEventListener('change', async e => {
  const k = e.target.dataset.c; if (k && await allowed()) { D.cert[k] = k.endsWith('Y') ? +e.target.value : e.target.value; store(); certPreview(); }
  if (e.target.id !== 'certfile' || !e.target.files[0] || !await allowed()) return;
  try {
    const f = e.target.files[0], img = await createImageBitmap(f);
    if (!/^image\/(png|jpeg)$/.test(f.type) || img.width < 800 || Math.abs(img.height / img.width - CERT.h / CERT.w) > .03) return msg('المقاس المطلوب طولي 1240×1754');
    const cv = document.createElement('canvas'); cv.width = CERT.w; cv.height = CERT.h; cv.getContext('2d').drawImage(img, 0, 0, CERT.w, CERT.h);
    change(() => D.cert = { ...D.cert, image: cv.toDataURL('image/jpeg', .85) }, 'تم رفع صورة الشهادة');
  } catch { msg('ملف الصورة غير صالح'); }
});
document.addEventListener('click', e => { if (e.target.id === 'certdel') change(() => delete D.cert.image, 'أزيلت الصورة'); });
if (D) render();
