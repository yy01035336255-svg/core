'use strict';
/* PeopleDesk — موظفين وحضور وإجازات ورواتب. البيانات في localStorage. */
const KEY = 'peopledesk.v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const uid = () => Math.random().toString(36).slice(2, 9);
const num = n => Number(n) || 0;
const money = n => (Math.round(num(n) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const today = () => ymd(new Date());
const thisMonth = () => today().slice(0, 7);
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const daysIn = ym => new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate();
const dstr = (ym, d) => ym + '-' + pad2(d);

let S = null, view = 'dash', attMonth = thisMonth(), payMonth = thisMonth();

function load() {
  try { const r = localStorage.getItem(KEY); if (r) { const p = JSON.parse(r); if (p && p.employees) return p; } } catch (e) {}
  return seed();
}
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

function seed() {
  const E = (name, role, dept, salary, allowance, hire) => ({ id: uid(), name, role, dept, salary, allowance, hire, active: true });
  const employees = [
    E('محمود عبد الرحمن', 'مطوّر واجهات', 'التقنية', 12000, 1000, '2025-03-01'),
    E('سارة مصطفى', 'مصممة UI/UX', 'التصميم', 10000, 800, '2025-07-15'),
    E('كريم فؤاد', 'مطوّر باك إند', 'التقنية', 14000, 1200, '2024-11-10'),
    E('نورهان علي', 'محاسبة', 'المالية', 9000, 600, '2026-01-05'),
    E('أحمد سمير', 'تسويق رقمي', 'التسويق', 8500, 500, '2026-05-20'),
    E('مي حسن', 'خدمة عملاء', 'التشغيل', 7000, 400, '2026-09-01')
  ];
  const attendance = [];
  const ym = thisMonth();
  const dim = daysIn(ym);
  const dayNow = new Date().getDate();
  const prev = (() => { const d = new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 2, 1); return d.getFullYear() + '-' + pad2(d.getMonth() + 1); })();
  [prev, ym].forEach(m => {
    const dimM = daysIn(m);
    const maxD = m === ym ? dayNow : dimM;
    employees.forEach((e, ei) => {
      for (let d = 1; d <= maxD; d++) {
        const date = dstr(m, d);
        const wd = new Date(date).getDay();
        if (wd === 5) continue; // الجمعة
        const r = (ei * 7 + d * 3) % 17;
        const status = r === 0 ? 'absent' : r === 1 || r === 2 ? 'late' : 'present';
        attendance.push({ id: uid(), empId: e.id, date, status });
      }
    });
  });
  const leaves = [
    { id: uid(), empId: employees[1].id, type: 'سنوية', from: dstr(ym, Math.max(1, dayNow - 2)), to: dstr(ym, Math.min(dim, dayNow + 1)), days: 4, status: 'approved' },
    { id: uid(), empId: employees[4].id, type: 'مرضية', from: dstr(ym, Math.max(1, dayNow - 5)), to: dstr(ym, Math.max(1, dayNow - 4)), days: 2, status: 'approved' },
    { id: uid(), empId: employees[5].id, type: 'سنوية', from: dstr(ym, Math.min(dim, dayNow + 3)), to: dstr(ym, Math.min(dim, dayNow + 6)), days: 4, status: 'pending' }
  ];
  return { employees, attendance, leaves, payrolls: [], v: 1 };
}

/* ---------- computed ---------- */
const E = id => S.employees.find(e => e.id === id) || {};
const attOf = (empId, date) => (S.attendance.find(a => a.empId === empId && a.date === date) || {}).status || '';
const dayCount = (empId, status, ym) => S.attendance.filter(a => a.empId === empId && a.status === status && a.date.slice(0, 7) === ym).length;
const activeEmps = () => S.employees.filter(e => e.active);
const dailyRate = e => num(e.salary) / 30;
function payrollRow(e, ym) {
  const absent = dayCount(e.id, 'absent', ym);
  const late = dayCount(e.id, 'late', ym);
  const leaveDays = S.leaves.filter(l => l.empId === e.id && l.status === 'approved' && l.from.slice(0, 7) === ym)
    .reduce((a, l) => a + num(l.days), 0);
  const dedAbs = Math.round(absent * dailyRate(e));
  const dedLate = Math.round(late * dailyRate(e) * 0.25);
  const base = num(e.salary), allow = num(e.allowance);
  const net = base + allow - dedAbs - dedLate;
  return { base, allow, absent, late, leaveDays, dedAbs, dedLate, net };
}
const monthPayroll = ym => activeEmps().map(e => ({ e, ...payrollRow(e, ym) }));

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
  if (view === 'dash') el.innerHTML = viewDash();
  else if (view === 'emp') el.innerHTML = viewEmp();
  else if (view === 'att') el.innerHTML = viewAtt();
  else if (view === 'leave') el.innerHTML = viewLeave();
  else el.innerHTML = viewPay();
  bind();
}

function viewDash() {
  const ym = thisMonth();
  const presentToday = activeEmps().filter(e => attOf(e.id, today()) === 'present' || attOf(e.id, today()) === 'late').length;
  const pending = S.leaves.filter(l => l.status === 'pending');
  const totalPay = monthPayroll(ym).reduce((a, r) => a + r.net, 0);
  const absToday = activeEmps().filter(e => attOf(e.id, today()) === 'absent').length;
  return `
  <h1>لوحة الفريق</h1>
  <p class="sub">${activeEmps().length} موظف نشط · ${S.attendance.length} سجل حضور · ${MONTHS[new Date().getMonth()]} ${new Date().getFullYear()}</p>
  <div class="kpis">
    <div class="kpi"><div class="lab">الموظفون النشطون</div><div class="val">${activeEmps().length}</div><div class="s2">${[...new Set(activeEmps().map(e => e.dept))].length} أقسام</div></div>
    <div class="kpi ok"><div class="lab">حضور النهاردة</div><div class="val">${presentToday}</div><div class="s2">${absToday} غياب</div></div>
    <div class="kpi ${pending.length ? 'warn' : 'ok'}"><div class="lab">إجازات قيد الموافقة</div><div class="val">${pending.length}</div><div class="s2">${pending.length ? 'محتاجة قرار' : 'مفيش طلبات معلقة'}</div></div>
    <div class="kpi"><div class="lab">صافي رواتب الشهر</div><div class="val">${money(totalPay)}</div><div class="s2">بعد الغياب والتأخير</div></div>
  </div>

  <div class="panel">
    <div class="rowbar"><b>ملخص الأقسام</b></div>
    <table><thead><tr><th>القسم</th><th>عدد الموظفين</th><th>إجمالي الرواتب الأساسية</th><th>صافي الشهر</th></tr></thead>
    <tbody>${(() => {
      const depts = {};
      monthPayroll(ym).forEach(r => {
        const d = r.e.dept || 'عام';
        depts[d] = depts[d] || { n: 0, base: 0, net: 0 };
        depts[d].n++; depts[d].base += num(r.e.salary); depts[d].net += r.net;
      });
      return Object.entries(depts).map(([d, v]) => `<tr><td>${d}</td><td>${v.n}</td><td>${money(v.base)}</td><td>${money(v.net)}</td></tr>`).join('');
    })()}</tbody></table>
  </div>

  <div class="panel">
    <div class="rowbar"><b>طلبات إجازة معلقة</b><div class="sp"></div><span class="pill">${pending.length}</span></div>
    <table><thead><tr><th>الموظف</th><th>النوع</th><th>من</th><th>إلى</th><th>الأيام</th><th></th></tr></thead>
    <tbody>${pending.length ? pending.map(l => `<tr><td>${E(l.empId).name || '—'}</td><td>${l.type}</td><td>${l.from}</td><td>${l.to}</td><td>${l.days}</td>
      <td><button class="btn sm" data-approve="${l.id}">موافقة</button></td></tr>`).join('') : '<tr><td colspan="6" class="empty">مفيش طلبات معلقة</td></tr>'}</tbody></table>
  </div>`;
}

function viewEmp() {
  return `<div class="rowbar"><h1 style="margin:0">الموظفون</h1><div class="sp"></div>
    <button class="btn sm" id="csvEmp">CSV</button><button class="btn dark" id="btnNewEmp2">+ موظف</button></div>
  <div class="panel" style="margin-top:0">
    <table><thead><tr><th>الموظف</th><th>الوظيفة</th><th>القسم</th><th>الراتب</th><th>البدلات</th><th>تاريخ التعيين</th><th>الحالة</th><th></th></tr></thead>
    <tbody>${S.employees.map(e => `<tr>
      <td><span class="av">${(e.name || '?').charAt(0)}</span> ${e.name}</td><td>${e.role}</td><td>${e.dept}</td>
      <td>${money(e.salary)}</td><td>${money(e.allowance)}</td><td>${e.hire}</td>
      <td><span class="pill ${e.active ? 'ok' : ''}">${e.active ? 'نشط' : 'منتهي'}</span></td>
      <td style="white-space:nowrap"><button class="btn sm" data-toggle-emp="${e.id}">${e.active ? 'إنهاء' : 'تنشيط'}</button>
      <button class="btn sm danger" data-delemp="${e.id}">حذف</button></td></tr>`).join('')}</tbody></table>
  </div>`;
}

function viewAtt() {
  const dim = daysIn(attMonth);
  const days = Array.from({ length: dim }, (_, i) => i + 1);
  return `<div class="rowbar"><h1 style="margin:0">الحضور</h1>
    <input type="month" id="attMonth" value="${attMonth}">
    <div class="sp"></div><button class="btn sm" id="csvAtt">CSV</button>
    <button class="btn sm" id="markAll">تسجيل حضور الكل النهاردة</button></div>
  <p class="sub">${S.attendance.some(a => a.date.slice(0, 7) === attMonth) ? "" : "مفيش سجلات حضور في الشهر ده — اختار شهر تاني من فوق. "}اضغط على الخلية لتغيير الحالة: حضور – تأخير – غياب – إجازة – فاضي. الجمعة بتتسجل إجازة أسبوعية.</p>
  <div class="panel gridwrap" style="margin-top:0">
    <table class="attgrid">
      <thead><tr><th style="text-align:right">الموظف</th>${days.map(d => `<th>${d}</th>`).join('')}<th>حضور</th><th>غياب</th></tr></thead>
      <tbody>${activeEmps().map(e => {
        const p = dayCount(e.id, 'present', attMonth), a = dayCount(e.id, 'absent', attMonth);
        return `<tr><td style="white-space:nowrap;font-size:12.5px;padding-left:8px">${e.name}</td>
        ${days.map(d => {
          const st = attOf(e.id, dstr(attMonth, d));
          const cls = st === 'present' ? 'p' : st === 'absent' ? 'a' : st === 'late' ? 'l' : st === 'leave' ? 'v' : '';
          const lab = st === 'present' ? 'ح' : st === 'absent' ? 'غ' : st === 'late' ? 'ت' : st === 'leave' ? 'إ' : '·';
          return `<td><div class="cell ${cls}" data-att="${e.id}|${dstr(attMonth, d)}">${lab}</div></td>`;
        }).join('')}
        <td style="text-align:center;color:var(--ok)">${p}</td><td style="text-align:center;color:var(--bad)">${a}</td></tr>`;
      }).join('')}</tbody></table>
  </div>`;
}

function viewLeave() {
  const st = l => l.status === 'approved' ? '<span class="pill ok">موافق عليها</span>' : l.status === 'pending' ? '<span class="pill low">قيد الموافقة</span>' : '<span class="pill out">مرفوضة</span>';
  return `<div class="rowbar"><h1 style="margin:0">الإجازات</h1><div class="sp"></div>
    <button class="btn sm" id="csvLeave">CSV</button><button class="btn dark" id="btnNewLeave">+ طلب إجازة</button></div>
  <div class="panel" style="margin-top:0">
    <table><thead><tr><th>الموظف</th><th>النوع</th><th>من</th><th>إلى</th><th>الأيام</th><th>الحالة</th><th></th></tr></thead>
    <tbody>${S.leaves.length ? [...S.leaves].sort((a, b) => b.from.localeCompare(a.from)).map(l => `<tr>
      <td>${E(l.empId).name || '—'}</td><td>${l.type}</td><td>${l.from}</td><td>${l.to}</td><td>${l.days}</td><td>${st(l)}</td>
      <td style="white-space:nowrap">${l.status === 'pending' ? `<button class="btn sm" data-approve="${l.id}">موافقة</button>` : ''}
      <button class="btn sm danger" data-delleave="${l.id}">حذف</button></td></tr>`).join('') : '<tr><td colspan="7" class="empty">لا توجد إجازات</td></tr>'}</tbody></table>
  </div>`;
}

function viewPay() {
  const rows = monthPayroll(payMonth);
  const total = rows.reduce((a, r) => a + r.net, 0);
  return `<div class="rowbar"><h1 style="margin:0">الرواتب</h1>
    <input type="month" id="payMonth" value="${payMonth}">
    <div class="sp"></div><button class="btn sm" id="csvPay">CSV</button></div>
  <p class="sub">الراتب بيتحسب من الحضور الفعلي: غياب = خصم يوم كامل، تأخير = خصم ربع يوم.</p>
  <div class="panel" style="margin-top:0">
    <table><thead><tr><th>الموظف</th><th>الأساسي</th><th>البدلات</th><th>غياب</th><th>تأخير</th><th>خصم الغياب</th><th>خصم التأخير</th><th>الصافي</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td>${r.e.name}</td><td>${money(r.base)}</td><td>${money(r.allow)}</td>
      <td>${r.absent} يوم</td><td>${r.late} مرة</td>
      <td style="color:var(--bad)">${money(r.dedAbs)}</td><td style="color:var(--bad)">${money(r.dedLate)}</td>
      <td><b>${money(r.net)}</b></td></tr>`).join('')}
      <tr><td><b>الإجمالي</b></td><td colspan="6"></td><td><b>${money(total)}</b></td></tr></tbody></table>
  </div>`;
}

/* ---------- actions ---------- */
function bind() {
  const g = id => $('#' + id);
  const am = g('attMonth'); if (am) am.onchange = e => { attMonth = e.target.value; render(); };
  const pm = g('payMonth'); if (pm) pm.onchange = e => { payMonth = e.target.value; render(); };
  if (g('btnNewEmp2')) g('btnNewEmp2').onclick = empForm;
  if (g('btnNewLeave')) g('btnNewLeave').onclick = leaveForm;
  if (g('markAll')) g('markAll').onclick = () => {
    const d = today();
    activeEmps().forEach(e => {
      const ex = S.attendance.find(a => a.empId === e.id && a.date === d);
      if (ex) ex.status = 'present'; else S.attendance.push({ id: uid(), empId: e.id, date: d, status: 'present' });
    });
    save(); render(); toast('تم تسجيل حضور كل الفريق النهاردة');
  };
  if (g('csvEmp')) g('csvEmp').onclick = () => {
    const rows = [['الموظف', 'الوظيفة', 'القسم', 'الراتب', 'البدلات', 'التعيين', 'نشط']];
    S.employees.forEach(e => rows.push([e.name, e.role, e.dept, e.salary, e.allowance, e.hire, e.active ? 'نعم' : 'لا']));
    download('employees.csv', csv(rows), 'text/csv');
  };
  if (g('csvAtt')) g('csvAtt').onclick = () => {
    const rows = [['الموظف', 'التاريخ', 'الحالة']];
    S.attendance.filter(a => a.date.slice(0, 7) === attMonth).forEach(a => rows.push([E(a.empId).name, a.date, a.status]));
    download('attendance-' + attMonth + '.csv', csv(rows), 'text/csv');
  };
  if (g('csvLeave')) g('csvLeave').onclick = () => {
    const rows = [['الموظف', 'النوع', 'من', 'إلى', 'الأيام', 'الحالة']];
    S.leaves.forEach(l => rows.push([E(l.empId).name, l.type, l.from, l.to, l.days, l.status]));
    download('leaves.csv', csv(rows), 'text/csv');
  };
  if (g('csvPay')) g('csvPay').onclick = () => {
    const rows = [['الموظف', 'الأساسي', 'البدلات', 'غياب', 'تأخير', 'خصم الغياب', 'خصم التأخير', 'الصافي']];
    monthPayroll(payMonth).forEach(r => rows.push([r.e.name, r.base, r.allow, r.absent, r.late, r.dedAbs, r.dedLate, r.net]));
    download('payroll-' + payMonth + '.csv', csv(rows), 'text/csv');
  };
  $$('[data-att]').forEach(c => c.onclick = () => {
    const [empId, date] = c.dataset.att.split('|');
    const order = ['', 'present', 'late', 'absent', 'leave'];
    const cur = attOf(empId, date);
    const next = order[(order.indexOf(cur) + 1) % order.length];
    const ex = S.attendance.find(a => a.empId === empId && a.date === date);
    if (!next) { S.attendance = S.attendance.filter(a => !(a.empId === empId && a.date === date)); }
    else if (ex) ex.status = next;
    else S.attendance.push({ id: uid(), empId, date, status: next });
    save(); render();
  });
  $$('[data-approve]').forEach(b => b.onclick = () => {
    const l = S.leaves.find(x => x.id === b.dataset.approve);
    l.status = 'approved'; save(); render(); toast('تمت الموافقة على الإجازة');
  });
  $$('[data-delleave]').forEach(b => b.onclick = () => { S.leaves = S.leaves.filter(x => x.id !== b.dataset.delleave); save(); render(); toast('تم الحذف'); });
  $$('[data-delemp]').forEach(b => b.onclick = () => {
    if (!confirm('حذف الموظف وكل سجلاته؟')) return;
    const id = b.dataset.delemp;
    S.employees = S.employees.filter(e => e.id !== id);
    S.attendance = S.attendance.filter(a => a.empId !== id);
    S.leaves = S.leaves.filter(l => l.empId !== id);
    save(); render(); toast('تم حذف الموظف');
  });
  $$('[data-toggle-emp]').forEach(b => b.onclick = () => {
    const e = S.employees.find(x => x.id === b.dataset.toggleEmp);
    e.active = !e.active; save(); render(); toast(e.active ? 'تم تنشيط الموظف' : 'تم إنهاء الخدمة');
  });
}

function empForm() {
  openModal('موظف جديد', `
    <div class="field"><label>الاسم</label><input name="name" required></div>
    <div class="f2"><div class="field"><label>الوظيفة</label><input name="role" required></div>
    <div class="field"><label>القسم</label><input name="dept"></div></div>
    <div class="f3"><div class="field"><label>الراتب الأساسي</label><input type="number" name="salary" required></div>
    <div class="field"><label>البدلات</label><input type="number" name="allowance" value="0"></div>
    <div class="field"><label>تاريخ التعيين</label><input type="date" name="hire" value="${today()}" required></div></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ</button></div>`,
    d => { S.employees.push({ id: uid(), name: d.name, role: d.role, dept: d.dept || '', salary: num(d.salary), allowance: num(d.allowance), hire: d.hire, active: true }); save(); render(); toast('تمت إضافة الموظف'); });
}

function leaveForm() {
  openModal('طلب إجازة', `
    <div class="field"><label>الموظف</label><select name="empId">${activeEmps().map(e => `<option value="${e.id}">${e.name}</option>`).join('')}</select></div>
    <div class="field"><label>النوع</label><select name="type"><option>سنوية</option><option>مرضية</option><option>بدون راتب</option></select></div>
    <div class="f3"><div class="field"><label>من</label><input type="date" name="from" value="${today()}" required></div>
    <div class="field"><label>إلى</label><input type="date" name="to" value="${today()}" required></div>
    <div class="field"><label>الأيام</label><input type="number" name="days" value="1" min="1" required></div></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ الطلب</button></div>`,
    d => { S.leaves.push({ id: uid(), empId: d.empId, type: d.type, from: d.from, to: d.to, days: num(d.days), status: 'pending' }); save(); render(); toast('تم تسجيل الطلب'); });
}

$$('.tab').forEach(t => t.onclick = () => { view = t.dataset.v; render(); });
$('#btnNewEmp').onclick = empForm;
$('#modalClose').onclick = closeModal;
$('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
$('#btnBackup').onclick = () => download('peopledesk-backup-' + today() + '.json', JSON.stringify(S, null, 2), 'application/json');
$('#btnRestore').onclick = () => $('#fileRestore').click();
$('#fileRestore').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { try { const d = JSON.parse(r.result); if (!d.employees) throw 0; S = d; save(); render(); toast('تمت الاستعادة'); } catch (err) { toast('ملف غير صالح'); } };
  r.readAsText(f); e.target.value = '';
};
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

S = load(); save();
(function pickMonth() {
  const cur = thisMonth();
  if (!S.attendance.some(a => a.date.slice(0, 7) === cur)) {
    const d = new Date(+cur.slice(0, 4), +cur.slice(5, 7) - 2, 1);
    const pm = d.getFullYear() + '-' + pad2(d.getMonth() + 1);
    if (S.attendance.some(a => a.date.slice(0, 7) === pm)) { attMonth = pm; payMonth = pm; }
  }
})();
render();
