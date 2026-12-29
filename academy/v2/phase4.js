const FT = ['الكل', 'الدورات', 'الدروس', 'الفيديوهات', 'الكتب وPDF', 'الأكواد والمشاريع', 'الأقسام', 'الأدوات'];
let V = { q: '', type: 'الكل', order: 'new' };
const secName = id => C.sections.find(s => s.id === id)?.title || '';
function favItem(k) {
  const [t, id] = k.split('/'); let x, type, sec, group;
  if (t === 'course') { x = C.courses.find(c => c.id === id); type = 'دورة'; group = FT[1]; sec = x?.section; }
  if (t === 'lesson') { const c = C.courses.find(c => lessons(c).some(l => l.id === id)); x = c && lessons(c).find(l => l.id === id); type = 'درس'; group = FT[2]; sec = c?.section; }
  if (t === 'item') { x = C.library.find(c => c.id === id && c.published !== false); type = x?.type; group = { 'فيديوهات': FT[3], 'كتب': FT[4], PDF: FT[4], 'أكواد ومشاريع': FT[5] }[type]; sec = x?.section; }
  if (t === 'project') { x = C.projects.find(p => p.id === id); type = 'مشروع'; group = FT[5]; sec = x?.section; }
  if (t === 'section') { x = C.sections.find(s => s.id === id); type = 'قسم'; group = FT[6]; sec = id; }
  if (k === 'tool/playground') { x = { title: 'مجرب الأكواد', desc: 'HTML / CSS / JS' }; type = 'أداة'; group = FT[7]; }
  return x && { k, x, type, group, sec, at: S.favAt?.[k] || '', href: t === 'tool' ? 'tools' : t + '/' + encodeURIComponent(id) };
}
const all = () => S.fav.map(favItem).filter(Boolean);
function favList() {
  if (!all().length) return `<div class="card empty">${ROBOT}<h2>لم تضف أي شيء إلى مفضلتك بعد</h2><p class="muted">ابدأ باستكشاف الأكاديمية واحفظ المحتوى الذي تريد الرجوع إليه لاحقاً.</p><a class="btn gold" style="display:block" href="#sections">استكشف الأكاديمية</a></div>`;
  return all().filter(i => (V.type === 'الكل' || i.group === V.type) && i.x.title.toLowerCase().includes(V.q.trim().toLowerCase()))
    .sort((a, b) => V.order === 'new' ? b.at.localeCompare(a.at) : a.at.localeCompare(b.at))
    .map(i => `<article class="card favc"><h2>${'★'} ${esc(i.x.title)}</h2><p>${esc(i.x.desc)}</p><small class="muted">${esc([i.type, secName(i.sec)].filter(Boolean).join(' | '))}</small><a class="btn gold" style="display:block;text-align:center" href="#${i.href}">فتح</a><button class="btn" data-act="fav" data-id="${esc(i.k)}">إزالة من المفضلة</button></article>`).join('') || empty('لا توجد عناصر مطابقة');
}
PAGES.favorites = ['المفضلة', () => `<p style="text-align:center">★ كل ما تفضله في مكان واحد</p><input type="search" id="fq" placeholder="ابحث في المفضلة" value="${esc(V.q)}"><div class="chips">${FT.map(t => `<button data-act="fchip" data-id="${t}" aria-pressed="${V.type === t}">${t}</button>`).join('')}</div><select id="forder" aria-label="الترتيب"><option value="new">الأحدث إضافة</option><option value="old" ${V.order === 'old' ? 'selected' : ''}>الأقدم إضافة</option></select><div id="flist">${favList()}</div>`];
ACT.fchip = el => { V.type = el.dataset.id; render(); };
ACT.fav = el => run(async () => {
  const k = el.dataset.id, old = [...S.fav], add = !old.includes(k);
  S.fav = add ? [...old, k] : old.filter(x => x !== k);
  S.favAt = { ...S.favAt, [k]: add ? new Date().toISOString() : undefined };
  try { await API.saveState(S); } catch (e) { S.fav = old; if (e.status === 401) throw e; throw new Error('تعذر الحفظ، تحقق من الاتصال وحاول مرة أخرى'); }
  if (location.hash === '#favorites') render(); else el.outerHTML = favBtn(k);
  toast(add ? 'أضيف إلى المفضلة' : 'أزيل من المفضلة');
});
document.addEventListener('input', e => { if (e.target.id === 'fq') { V.q = e.target.value; $('#flist').innerHTML = favList(); } });
document.addEventListener('change', e => { if (e.target.id === 'forder') { V.order = e.target.value; $('#flist').innerHTML = favList(); } });
const wrap = (key, fn) => { const base = PAGES[key][1]; PAGES[key][1] = id => fn(base(id), id); };
const overall = () => { const l = C.courses.flatMap(lessons); return l.length ? Math.round(l.filter(x => S.done[x.id]).length / l.length * 100) : 0; };
wrap('project', (h, id) => C.projects.some(p => p.id === id) ? h + favBtn('project/' + id) : h);
wrap('tools', h => h + favBtn('tool/playground'));
wrap('account', h => h.replace('</section>', '</section>' + link('achievements', 'تقدمي الدراسي', overall() + '% من الدروس المتاحة')));
wrap('', h => h.replace('شاهد تقدمك', 'تقدمك ' + overall() + '%'));
// رابط لوحة التحكم: للمسؤول فقط (محلياً: على جهاز التطوير فقط)
const isAdmin = () => API.local ? ['localhost', '127.0.0.1'].includes(location.hostname) : user?.role === 'admin';
wrap('settings', h => isAdmin() ? h + '<a class="btn gold" style="display:block;text-align:center" href="admin.html">لوحة التحكم</a>' : h);
load();
