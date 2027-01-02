/* ============================================================
   شاشات الأدوار — المدرس والصاحب
   ------------------------------------------------------------
   الدور جاي من السيرفر (user.role) ومصدره قاعدة البيانات، والواجهة
   بتخفي/تظهر الأزرار بس. أي نداء بيتنفّذ على الـWorker، وهو اللي بيرفض
   (403) أي فعل مش من دور صاحبه — حتى لو حد فتح الأزرار من الـconsole.
   ============================================================ */
const ROLE_AR = { student: 'طالب', teacher: 'مدرس', owner: 'صاحب المنصة' };
const RANKS = { student: 1, teacher: 2, owner: 3 };
const myRank = () => RANKS[(user && user.role) || 'student'] || 1;
const canTeach = () => myRank() >= 2;
const canOwn = () => myRank() >= 3;
const fmtDay = s => { if (!s) return '—'; const d = new Date(s); return isNaN(d) ? '—' : d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }); };
const num = v => (v === null || v === undefined ? '—' : Number(v).toLocaleString('en-US'));
const statCard = (t, v, sub) => `<div class="card" style="text-align:center"><small class="muted">${t}</small><h2 style="margin:6px 0">${esc(num(v))}</h2>${sub ? `<small class="muted">${esc(sub)}</small>` : ''}</div>`;

/* ---------- صف الطالب ---------- */
function studentCard(s) {
  const done = s.stats && s.stats.lessonsDone ? s.stats.lessonsDone + ' درس' : 'لسه مبدأش';
  return `<article class="card"><b>${esc(s.name || s.email || 'طالب')}</b><p class="muted">${esc(s.email || '')} · ${esc(ROLE_AR[s.role] || 'طالب')} · انضم ${fmtDay(s.createdAt)}</p>${info('التقدم', done)}${info('آخر نشاط', fmtDay(s.lastSeenAt))}${s.teacherName ? info('المدرس', s.teacherName) : ''}<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="treset" data-id="${esc(s.uid)}">تصفير تقدمه</button>${canOwn() ? `<button class="btn" data-act="tpromote" data-id="${esc(s.uid)}">خلّيه مدرس</button>` : ''}</div></article>`;
}

/* ---------- المدرس ---------- */
PAGES.teacher = ['المدرس', () => `<section class="card"><h2>شاشة المدرس</h2><p class="muted">تنشر دروس، وتشوف طلابك، وتنشر لهم إشعارات، وتصفّر تقدم أي طالب عندك.</p><button class="btn gold" data-act="lnew">نشر درس جديد</button><button class="btn" data-act="tnew">نشر إشعار لطلابي</button></section><h2>دروسي المنشورة</h2><div id="llist" class="muted">جار التحميل…</div><h2>طلابي</h2><div id="tlist" class="muted">جار التحميل…</div>`];

ACT.tnew = () => modal(`<form data-form="announce"><h2>إشعار لطلابي</h2><label for="at">العنوان</label><input id="at" name="title" maxlength="120" required><label for="ab">النص</label><textarea id="ab" name="body" rows="4" maxlength="1000"></textarea><button class="btn gold">نشر</button><button class="btn" type="button" data-act="close">إلغاء</button></form>`);

async function loadStudents() {
  const box = document.getElementById('tlist');
  if (!box) return;
  try {
    const d = await API.students();
    const list = (d && d.students) || [];
    box.className = '';
    box.innerHTML = list.length ? list.map(studentCard).join('') : empty('مفيش طلاب منضمين لكودك لسه.');
  } catch (e) { box.textContent = e.message || 'تعذر تحميل الطلاب'; }
}

/* ---------- الصاحب ---------- */
PAGES.owner = ['الصاحب', () => `<section class="card"><h2>شاشة الصاحب</h2><p class="muted">كل الأرقام، وكل المستخدمين، والأدوار. الصلاحية الحقيقية هنا على السيرفر.</p></section><div id="ostats" class="grid"></div><h2>المستخدمون</h2><div id="ousers" class="muted">جار التحميل…</div>`];

async function loadStats() {
  const box = document.getElementById('ostats');
  if (!box) return;
  try {
    const s = await API.stats();
    const u = s.users || {};
    box.innerHTML = statCard('المستخدمون', u.total) + statCard('الطلاب', u.students) + statCard('المدرسون', u.teachers) + statCard('دروس مكتملة', s.lessonsDone) + statCard('شهادات', s.certs) + `<div class="card" style="text-align:center"><small class="muted">آخر نشاط</small><h2 style="margin:6px 0">${esc(s.lastActivity ? fmtDay(s.lastActivity) : '—')}</h2></div>`;
  } catch (e) { box.innerHTML = `<div class="card muted">${esc(e.message || 'تعذر تحميل الأرقام')}</div>`; }
}

function userRow(u) {
  const role = ROLE_AR[u.role] || 'طالب';
  const opts = [['student', 'طالب'], ['teacher', 'مدرس']].map(([v, t]) => `<option value="${v}" ${u.role === v ? 'selected' : ''}>${t}</option>`).join('');
  const control = u.role === 'owner' ? `<span class="muted">صاحب المنصة</span>` : `<select data-uid="${esc(u.uid)}" aria-label="دور ${esc(u.name || u.email)}">${opts}</select>`;
  return `<article class="card"><b>${esc(u.name || u.email || '')}</b><p class="muted">${esc(u.email || '')} · ${esc(role)} · انضم ${fmtDay(u.createdAt)}</p>${info('التقدم', u.stats && u.stats.lessonsDone ? u.stats.lessonsDone + ' درس' : '—')}${info('الكود', u.code || '')}<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${control}<button class="btn" data-act="oassign" data-id="${esc(u.uid)}">ربطه بمدرس</button></div></article>`;
}

async function loadUsers() {
  const box = document.getElementById('ousers');
  if (!box) return;
  try {
    const d = await API.users({ size: 100 });
    const list = (d && d.users) || [];
    box.className = '';
    box.innerHTML = list.length ? list.map(userRow).join('') : empty('مفيش مستخدمين لسه.');
    window.__users = list;
  } catch (e) { box.textContent = e.message || 'تعذر تحميل المستخدمين'; }
}

/* ---------- دروس المدرسين ---------- */
function lessonCard(l, canDelete) {
  return `<article class="card"><b>${esc(l.title)}</b><p class="muted">${esc(l.track || 'عام')} · ${esc(l.byName || 'مدرس')} · ${fmtDay(l.at)}</p>${l.body ? `<p>${esc(l.body)}</p>` : ''}${l.code ? `<pre dir="ltr">${esc(l.code)}</pre>` : ''}${canDelete ? `<button class="btn" data-act="ldel" data-id="${esc(l.id)}">مسح الدرس</button>` : ''}</article>`;
}

async function loadLessons(boxId) {
  const box = document.getElementById(boxId || 'llist');
  if (!box) return;
  try {
    const d = await API.lessons();
    const list = (d && d.lessons) || [];
    box.className = '';
    box.innerHTML = list.length ? list.map(l => lessonCard(l, canOwn())).join('') : empty('مفيش دروس منشورة لسه.');
  } catch (e) { box.textContent = e.message || 'تعذر تحميل الدروس'; }
}

ACT.lnew = () => modal(`<form data-form="lesson"><h2>نشر درس</h2><label for="lt">عنوان الدرس</label><input id="lt" name="title" maxlength="120" required minlength="4"><label for="lk">المسار</label><select id="lk" name="track"><option value="js">أساسيات البرمجة</option><option value="web">تطوير الويب</option><option value="py">بايثون</option><option value="db">قواعد البيانات</option><option value="ai">الذكاء الاصطناعي</option><option value="sec">الأمن</option><option value="">عام</option></select><label for="lb">الشرح</label><textarea id="lb" name="body" rows="5" maxlength="8000"></textarea><label for="lc">كود (اختياري)</label><textarea id="lc" name="code" rows="4" maxlength="4000" dir="ltr"></textarea><button class="btn gold">نشر</button><button class="btn" type="button" data-act="close">إلغاء</button></form>`);
ACT.ldel = el => modal(`<h2>مسح الدرس؟</h2><p>هيتشال من شاشة الطلاب نهائيًا.</p><button class="btn red" data-act="ldeldo" data-id="${esc(el.dataset.id)}">تأكيد المسح</button><button class="btn" data-act="close">إلغاء</button>`);
ACT.ldeldo = el => run(async () => { await API.deleteLesson(el.dataset.id); dlg.close(); loadLessons(); }, 'اتمسح الدرس');

/* ---------- الإجراءات ---------- */
ACT.treset = el => modal(`<h2>تصفير تقدم الطالب؟</h2><p>التقدم هيتشال من السيرفر، والحساب هيفضل موجود.</p><button class="btn red" data-act="tresetdo" data-id="${esc(el.dataset.id)}">تأكيد</button><button class="btn" data-act="close">إلغاء</button>`);
ACT.tresetdo = el => run(async () => { await API.resetProgress(el.dataset.id); dlg.close(); loadStudents(); }, 'تم تصفير التقدم');
ACT.tpromote = el => run(async () => { await API.setRole(el.dataset.id, 'teacher'); loadStudents(); }, 'بقى مدرس');

ACT.oassign = el => {
  const teachers = (window.__users || []).filter(u => u.role === 'teacher');
  if (!teachers.length) return toast('مفيش مدرس لسه — رقّي حد الأول', 1);
  modal(`<h2>ربط الطالب بمدرس</h2>${teachers.map(t => `<button class="btn" data-act="oassigndo" data-id="${esc(el.dataset.id)}" data-teacher="${esc(t.uid)}">${esc(t.name || t.email)}</button>`).join('')}<button class="btn" data-act="close">إلغاء</button>`);
};
ACT.oassigndo = el => run(async () => { await API.assign(el.dataset.id, el.dataset.teacher); dlg.close(); loadUsers(); }, 'تم الربط');

document.addEventListener('change', e => {
  const uid = e.target.dataset && e.target.dataset.uid;
  if (!uid) return;
  const role = e.target.value;
  run(async () => { await API.setRole(uid, role); loadUsers(); }, 'تم تغيير الدور');
});

document.addEventListener('submit', e => {
  const t = e.target.dataset.form;
  if (t === 'boot') {
    e.preventDefault();
    const code = (new FormData(e.target).get('code') || '').toString().trim();
    return run(async () => { await API.bootstrapOwner(code); await load(); }, 'بقيت صاحب المنصة');
  }
  if (t === 'lesson') {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    return run(async () => {
      await API.saveLesson({ title: d.title, track: d.track, body: d.body, code: d.code });
      dlg.close();
      loadLessons();
    }, 'اتنشر الدرس');
  }
  if (t !== 'announce') return;
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target));
  run(async () => {
    await API.notifications({ create: { title: d.title, body: d.body || '', scope: 'students' } });
    dlg.close();
  }, 'تم النشر لطلابك');
});

/* ---------- الترقية الأولى (مرة واحدة في عمر المشروع) ---------- */
async function paintBootstrap() {
  try {
    if (!user || user.role === 'owner') return;
    const st = await API.bootstrapStatus();
    if (!st || !st.eligible) return;
    if (document.getElementById('bootbox')) return;
    const host = document.querySelector('#view .card');
    if (!host) return;
    const box = document.createElement('section');
    box.className = 'card';
    box.id = 'bootbox';
    box.innerHTML = '<h2>تفعيل حساب الصاحب</h2>' +
      '<p class="muted">الأكاديمية لسه ملهاش صاحب. الحساب ده يقدر يبقى صاحب المنصة مرة واحدة بس، وبعد كده الطريق بيتقفل نهائيًا.</p>' +
      (st.codeRequired
        ? '<form data-form="boot"><label for="bootc">كود الترقية</label><input id="bootc" name="code" autocomplete="off" required><button class="btn gold">خلّي حسابي صاحب المنصة</button></form>'
        : '<button class="btn gold" id="bootbtn">خلّي حسابي صاحب المنصة</button>');
    host.parentElement.insertBefore(box, host.nextSibling);
    const btn = document.getElementById('bootbtn');
    if (btn) btn.addEventListener('click', () => run(async () => { await API.bootstrapOwner(''); await load(); }, 'بقيت صاحب المنصة'));
  } catch (e) {}
}

PAGES.slessons = ['دروس المدرسين', () => `<div id="lslist" class="muted">جار التحميل…</div>`];
PAGES.slesson = ['درس', id => `<div id="lsone" class="muted">جار التحميل…</div>`];

async function loadOneLesson(id) {
  const box = document.getElementById('lsone');
  if (!box) return;
  try {
    const d = await API.lessons();
    const l = ((d && d.lessons) || []).find(x => x.id === id);
    box.className = '';
    box.innerHTML = l ? lessonCard(l, canOwn()) : empty('الدرس مش موجود');
  } catch (e) { box.textContent = e.message || 'تعذر تحميل الدرس'; }
}

/* ---------- ربط الشاشات بالحساب ---------- */
wrap('account', h => {
  let extra = row('slessons', 'books', 'دروس المدرسين');
  if (canTeach()) extra += row('teacher', 'grid', 'شاشة المدرس');
  if (canOwn()) extra += row('owner', 'stats', 'شاشة الصاحب');
  return extra ? h.replace('<div class="banner">', () => extra + '<div class="banner">') : h;
});

function boot() {
  const h = String(location.hash || '').replace('#', '').split('/')[0];
  if (!user) return;
  if (h === 'teacher') { loadStudents(); loadLessons(); }
  if (h === 'slessons') loadLessons('lslist');
  if (h === 'slesson') loadOneLesson(String(location.hash || '').split('/')[1] || '');
  if (h === 'owner') { loadStats(); loadUsers(); }
  if (!h) paintBootstrap();
}

const __render = render;
render = function () { __render.apply(null, arguments); setTimeout(boot, 0); };
addEventListener('hashchange', () => setTimeout(boot, 30));
setTimeout(boot, 1200);
