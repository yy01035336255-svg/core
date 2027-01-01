'use strict';
/* PropertyFlow — عقارات ووحدات وعقود وتحصيل إيجارات وصيانة. البيانات في localStorage. */
const KEY = 'propertyflow.v1';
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
const mLabel = ym => MONTHS[+ym.slice(5, 7) - 1] + ' ' + ym.slice(2, 4);
function addMonth(ym, k) { const y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + k; const d = new Date(y, m, 1); return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }

let S = null, view = 'dash';

function load() {
  try { const r = localStorage.getItem(KEY); if (r) { const p = JSON.parse(r); if (p && p.units) return p; } } catch (e) {}
  return seed();
}
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

function seed() {
  const properties = [
    { id: uid(), name: 'عمارة النيل', address: 'شارع الهرم — الجيزة', city: 'الجيزة' },
    { id: uid(), name: 'برج المروة', address: 'مدينة نصر — الحي العاشر', city: 'القاهرة' }
  ];
  const U = (pi, no, type, area, rent) => ({ id: uid(), propId: properties[pi].id, no, type, area, rent });
  const units = [U(0, '1', 'شقة', 120, 6500), U(0, '2', 'شقة', 110, 6000), U(0, '3', 'شقة', 95, 5200), U(0, '4', 'شقة', 95, 5200),
    U(1, 'A1', 'شقة', 150, 9000), U(1, 'A2', 'شقة', 140, 8500), U(1, 'B1', 'محل', 40, 12000), U(1, 'B2', 'مكتب', 70, 9500)];
  const T = (name, phone, ui, start, months, rent) => ({ id: uid(), name, phone, unitId: units[ui].id, start, end: addMonth(start, months) + '-01', rent, deposit: rent, active: true });
  const tenants = [
    T('أحمد سيد', '01001234567', 0, '2026-07-01', 12, 6500),
    T('منى إبراهيم', '01112223344', 1, '2026-09-01', 12, 6000),
    T('شركة سما للاستشارات', '0225551122', 6, '2026-06-01', 24, 12000),
    T('م. كريم فؤاد', '01098765432', 4, '2026-10-01', 12, 9000),
    T('نهى سمير', '01555667788', 7, '2026-11-01', 12, 9500)
  ];
  const payments = [];
  const pay = (ui, month, amount) => payments.push({ id: uid(), unitId: units[ui].id, month, amount, date: month + '-05' });
  // أحمد: دفع يوليو حتى نوفمبر، ديسمبر متأخر
  ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].forEach(m => pay(0, m, 6500));
  // منى: دفعت سبتمبر وأكتوبر، نوفمبر وديسمبر متأخر
  ['2026-09', '2026-10'].forEach(m => pay(1, m, 6000));
  // سما: دفعت من يونيو حتى نوفمبر
  ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].forEach(m => pay(6, m, 12000));
  // كريم: أكتوبر ونوفمبر
  ['2026-10', '2026-11'].forEach(m => pay(4, m, 9000));
  // نهى: نوفمبر
  ['2026-11'].forEach(m => pay(7, m, 9500));
  const tickets = [
    { id: uid(), unitId: units[1].id, title: 'تسريب مياه في الحمام', priority: 'high', status: 'open', cost: 0, date: '2027-01-01' },
    { id: uid(), unitId: units[6].id, title: 'صيانة تكييف المحل', priority: 'med', status: 'open', cost: 0, date: '2026-12-28' },
    { id: uid(), unitId: units[0].id, title: 'تغيير مفتاح الباب', priority: 'low', status: 'done', cost: 250, date: '2026-12-20' },
    { id: uid(), unitId: units[4].id, title: 'إصلاح سخان', priority: 'high', status: 'done', cost: 850, date: '2026-12-11' }
  ];
  return { properties, units, tenants, payments, tickets, v: 1 };
}

/* ---------- computed ---------- */
const U = id => S.units.find(u => u.id === id);
const unitLabel = id => { const u = U(id); if (!u) return '—'; const p = S.properties.find(x => x.id === u.propId) || {}; return (p.name || '') + ' — ' + u.no; };
const activeTenant = unitId => S.tenants.find(t => t.unitId === unitId && t.active);
const isOccupied = unitId => !!activeTenant(unitId);
const occupancy = () => S.units.length ? Math.round(S.units.filter(u => isOccupied(u.id)).length / S.units.length * 100) : 0;
const expectedRent = () => S.units.filter(u => isOccupied(u.id)).reduce((a, u) => a + num(u.rent), 0);
const collected = ym => S.payments.filter(p => p.month === ym).reduce((a, p) => a + num(p.amount), 0);
function dueMonths(t) {
  const out = [];
  let m = t.start.slice(0, 7);
  const cur = thisMonth();
  let guard = 0;
  while (m <= cur && guard++ < 60) {
    const paid = S.payments.filter(p => p.unitId === t.unitId && p.month === m).reduce((a, p) => a + num(p.amount), 0);
    if (paid < num(t.rent)) out.push(m);
    m = addMonth(m, 1);
  }
  return out;
}
const arrears = t => dueMonths(t).length * num(t.rent);
const totalArrears = () => S.tenants.filter(t => t.active).reduce((a, t) => a + arrears(t), 0);
const openTickets = () => S.tickets.filter(t => t.status === 'open');
const maintCost = () => S.tickets.reduce((a, t) => a + num(t.cost), 0);
const propUnits = pid => S.units.filter(u => u.propId === pid);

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
  else if (view === 'units') el.innerHTML = viewUnits();
  else if (view === 'tenants') el.innerHTML = viewTenants();
  else if (view === 'collect') el.innerHTML = viewCollect();
  else el.innerHTML = viewMaint();
  bind();
}

function viewDash() {
  const cur = thisMonth();
  const overdue = S.tenants.filter(t => t.active && dueMonths(t).length);
  return `
  <h1>لوحة العقارات</h1>
  <p class="sub">${S.properties.length} عقار · ${S.units.length} وحدة · ${S.tenants.filter(t => t.active).length} عقد نشط</p>
  <div class="kpis">
    <div class="kpi"><div class="lab">نسبة الإشغال</div><div class="val">${occupancy()}%</div><div class="s2">${S.units.filter(u => isOccupied(u.id)).length} من ${S.units.length} وحدة</div></div>
    <div class="kpi"><div class="lab">إيجار شهري متوقع</div><div class="val">${money(expectedRent())}</div><div class="s2">ج.م من الوحدات المشغولة</div></div>
    <div class="kpi ok"><div class="lab">محصّل ${mLabel(cur)}</div><div class="val">${money(collected(cur))}</div><div class="s2">ج.م هذا الشهر</div></div>
    <div class="kpi ${totalArrears() ? 'bad' : 'ok'}"><div class="lab">متأخرات</div><div class="val">${money(totalArrears())}</div><div class="s2">${overdue.length} مستأجر متأخر</div></div>
    <div class="kpi ${openTickets().length ? 'warn' : 'ok'}"><div class="lab">بلاغات صيانة مفتوحة</div><div class="val">${openTickets().length}</div><div class="s2">تكلفة الصيانة المسجلة ${money(maintCost())}</div></div>
  </div>

  <div class="panel">
    <div class="rowbar"><b>العقارات والوحدات</b><div class="sp"></div><button class="btn sm" id="csvUnits">تصدير الوحدات CSV</button></div>
    <div class="props">
      ${S.properties.map(p => {
        const us = propUnits(p.id), occ = us.filter(u => isOccupied(u.id)).length;
        return `<div class="prop">
          <h3>${p.name}</h3><div class="ad">${p.address}</div>
          <div class="prog"><i style="width:${us.length ? Math.round(occ / us.length * 100) : 0}%"></i></div>
          <div style="font-size:12px;color:var(--mut)">${occ}/${us.length} مشغولة · ${money(us.reduce((a, u) => a + (isOccupied(u.id) ? num(u.rent) : 0), 0))} ج.م شهريًا</div>
          <div class="units">${us.map(u => `<span class="uchip ${isOccupied(u.id) ? 'occ' : 'vac'}" title="${u.type} · ${u.area}م² · ${money(u.rent)} ج.م">${u.no}</span>`).join('')}</div>
        </div>`;
      }).join('')}
    </div>
  </div>

  <div class="panel">
    <div class="rowbar"><b>متأخرات الإيجار</b><div class="sp"></div><span class="pill">${overdue.length}</span></div>
    <table><thead><tr><th>المستأجر</th><th>الوحدة</th><th>الإيجار</th><th>شهور متأخرة</th><th>المبلغ</th><th></th></tr></thead>
    <tbody>${overdue.length ? overdue.map(t => {
      const ms = dueMonths(t);
      return `<tr><td>${t.name}</td><td>${unitLabel(t.unitId)}</td><td>${money(t.rent)}</td>
        <td>${ms.map(m => `<span class="mchip due">${mLabel(m)}</span>`).join(' ')}</td>
        <td><b style="color:var(--bad)">${money(arrears(t))}</b></td>
        <td><button class="btn sm" data-pay="${t.id}">تحصيل شهر</button></td></tr>`;
    }).join('') : '<tr><td colspan="6" class="empty">مفيش متأخرات — كل الإيجارات محصّلة</td></tr>'}</tbody></table>
  </div>`;
}

function viewUnits() {
  return `<div class="rowbar"><h1 style="margin:0">الوحدات</h1><div class="sp"></div>
    <button class="btn sm" id="csvUnits2">CSV</button><button class="btn dark" id="btnNewUnit">+ وحدة</button></div>
  <div class="panel" style="margin-top:0">
    <table><thead><tr><th>العقار</th><th>الوحدة</th><th>النوع</th><th>المساحة</th><th>الإيجار</th><th>الحالة</th><th>المستأجر</th><th></th></tr></thead>
    <tbody>${S.units.map(u => {
      const t = activeTenant(u.id);
      return `<tr><td>${(S.properties.find(p => p.id === u.propId) || {}).name || '—'}</td><td>${u.no}</td><td>${u.type}</td>
      <td>${u.area} م²</td><td>${money(u.rent)}</td>
      <td><span class="pill ${t ? 'ok' : 'low'}">${t ? 'مشغولة' : 'فاضية'}</span></td>
      <td>${t ? t.name : '—'}</td>
      <td style="white-space:nowrap">${t ? '' : `<button class="btn sm" data-newlease="${u.id}">تأجير</button>`}
      <button class="btn sm danger" data-delunit="${u.id}">حذف</button></td></tr>`;
    }).join('')}</tbody></table>
  </div>`;
}

function viewTenants() {
  return `<div class="rowbar"><h1 style="margin:0">العقود والمستأجرون</h1><div class="sp"></div>
    <button class="btn sm" id="csvTenants">CSV</button><button class="btn dark" id="btnNewTenant">+ عقد جديد</button></div>
  <div class="panel" style="margin-top:0">
    <table><thead><tr><th>المستأجر</th><th>التليفون</th><th>الوحدة</th><th>من</th><th>إلى</th><th>الإيجار</th><th>التأمين</th><th>الحالة</th><th></th></tr></thead>
    <tbody>${S.tenants.map(t => `<tr>
      <td>${t.name}</td><td>${t.phone || '—'}</td><td>${unitLabel(t.unitId)}</td><td>${t.start}</td><td>${t.end}</td>
      <td>${money(t.rent)}</td><td>${money(t.deposit)}</td>
      <td><span class="pill ${t.active ? 'ok' : ''}">${t.active ? 'نشط' : 'منتهي'}</span></td>
      <td style="white-space:nowrap">
        <button class="btn sm" data-toggle="${t.id}">${t.active ? 'إنهاء' : 'تنشيط'}</button>
        <button class="btn sm danger" data-deltenant="${t.id}">حذف</button></td></tr>`).join('')}</tbody></table>
  </div>`;
}

function viewCollect() {
  const months = [];
  for (let k = 5; k >= 0; k--) months.push(addMonth(thisMonth(), -k));
  const rows = S.units.filter(u => isOccupied(u.id));
  return `<div class="rowbar"><h1 style="margin:0">التحصيل الشهري</h1><div class="sp"></div>
    <button class="btn sm" id="csvPay">CSV</button></div>
  <p class="sub">كل وحدة مشغولة — الشهور الستة الأخيرة. اضغط على الشهر لتسجيل التحصيل.</p>
  <div class="panel" style="margin-top:0">
    <table><thead><tr><th>الوحدة</th><th>المستأجر</th><th>الإيجار</th>${months.map(m => `<th>${mLabel(m)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(u => {
      const t = activeTenant(u.id);
      return `<tr><td>${unitLabel(u.id)}</td><td>${t.name}</td><td>${money(u.rent)}</td>
      ${months.map(m => {
        const paid = S.payments.filter(p => p.unitId === u.id && p.month === m).reduce((a, p) => a + num(p.amount), 0);
        const before = m < t.start.slice(0, 7);
        if (before) return '<td style="color:var(--mut)">—</td>';
        const ok = paid >= num(u.rent);
        return `<td><button class="mchip ${ok ? 'paid' : 'due'}" data-paycell="${u.id}|${m}" style="border-width:1px;cursor:pointer">${ok ? 'مدفوع' : 'تحصيل'}</button></td>`;
      }).join('')}</tr>`;
    }).join('')}</tbody></table>
  </div>`;
}

function viewMaint() {
  const pr = p => p === 'high' ? '<span class="pill out">عالية</span>' : p === 'med' ? '<span class="pill low">متوسطة</span>' : '<span class="pill">منخفضة</span>';
  return `<div class="rowbar"><h1 style="margin:0">الصيانة</h1><div class="sp"></div>
    <button class="btn sm" id="csvMaint">CSV</button><button class="btn dark" id="btnNewTicket">+ بلاغ صيانة</button></div>
  <div class="panel" style="margin-top:0">
    <table><thead><tr><th>التاريخ</th><th>الوحدة</th><th>البلاغ</th><th>الأولوية</th><th>الحالة</th><th>التكلفة</th><th></th></tr></thead>
    <tbody>${S.tickets.length ? [...S.tickets].sort((a, b) => b.date.localeCompare(a.date)).map(t => `<tr>
      <td>${t.date}</td><td>${unitLabel(t.unitId)}</td><td>${t.title}</td><td>${pr(t.priority)}</td>
      <td><span class="pill ${t.status === 'done' ? 'ok' : 'low'}">${t.status === 'done' ? 'تم' : 'مفتوح'}</span></td>
      <td>${money(t.cost)}</td>
      <td style="white-space:nowrap">${t.status === 'open' ? `<button class="btn sm" data-done="${t.id}">إتمام</button>` : ''}
      <button class="btn sm danger" data-delticket="${t.id}">حذف</button></td></tr>`).join('') : '<tr><td colspan="7" class="empty">لا توجد بلاغات</td></tr>'}</tbody></table>
  </div>`;
}

/* ---------- actions ---------- */
function bind() {
  const g = id => $('#' + id);
  if (g('csvUnits')) g('csvUnits').onclick = csvUnits;
  if (g('csvUnits2')) g('csvUnits2').onclick = csvUnits;
  if (g('csvTenants')) g('csvTenants').onclick = () => {
    const rows = [['المستأجر', 'التليفون', 'الوحدة', 'من', 'إلى', 'الإيجار', 'التأمين', 'نشط']];
    S.tenants.forEach(t => rows.push([t.name, t.phone, unitLabel(t.unitId), t.start, t.end, t.rent, t.deposit, t.active ? 'نعم' : 'لا']));
    download('tenants.csv', csv(rows), 'text/csv');
  };
  if (g('csvPay')) g('csvPay').onclick = () => {
    const rows = [['الوحدة', 'المستأجر', 'الشهر', 'المبلغ', 'التاريخ']];
    S.payments.forEach(p => rows.push([unitLabel(p.unitId), (activeTenant(p.unitId) || {}).name || '', p.month, p.amount, p.date]));
    download('payments.csv', csv(rows), 'text/csv');
  };
  if (g('csvMaint')) g('csvMaint').onclick = () => {
    const rows = [['التاريخ', 'الوحدة', 'البلاغ', 'الأولوية', 'الحالة', 'التكلفة']];
    S.tickets.forEach(t => rows.push([t.date, unitLabel(t.unitId), t.title, t.priority, t.status, t.cost]));
    download('maintenance.csv', csv(rows), 'text/csv');
  };
  if (g('btnNewUnit')) g('btnNewUnit').onclick = unitForm;
  if (g('btnNewTenant')) g('btnNewTenant').onclick = () => tenantForm();
  if (g('btnNewTicket')) g('btnNewTicket').onclick = ticketForm;

  $$('[data-pay]').forEach(b => b.onclick = () => {
    const t = S.tenants.find(x => x.id === b.dataset.pay);
    const ms = dueMonths(t);
    if (!ms.length) return;
    S.payments.push({ id: uid(), unitId: t.unitId, month: ms[0], amount: num(t.rent), date: today() });
    save(); render(); toast('تم تحصيل إيجار ' + mLabel(ms[0]));
  });
  $$('[data-paycell]').forEach(b => b.onclick = () => {
    const [unitId, month] = b.dataset.paycell.split('|');
    const u = U(unitId);
    const paid = S.payments.filter(p => p.unitId === unitId && p.month === month).reduce((a, p) => a + num(p.amount), 0);
    if (paid >= num(u.rent)) {
      S.payments = S.payments.filter(p => !(p.unitId === unitId && p.month === month));
      save(); render(); toast('تم إلغاء تحصيل ' + mLabel(month)); return;
    }
    S.payments.push({ id: uid(), unitId, month, amount: num(u.rent), date: today() });
    save(); render(); toast('تم تحصيل ' + mLabel(month));
  });
  $$('[data-newlease]').forEach(b => b.onclick = () => tenantForm(b.dataset.newlease));
  $$('[data-toggle]').forEach(b => b.onclick = () => {
    const t = S.tenants.find(x => x.id === b.dataset.toggle);
    t.active = !t.active; save(); render(); toast(t.active ? 'تم تنشيط العقد' : 'تم إنهاء العقد');
  });
  $$('[data-delunit]').forEach(b => b.onclick = () => {
    if (!confirm('حذف الوحدة؟')) return;
    S.units = S.units.filter(u => u.id !== b.dataset.delunit);
    S.tenants = S.tenants.filter(t => t.unitId !== b.dataset.delunit);
    save(); render(); toast('تم حذف الوحدة');
  });
  $$('[data-deltenant]').forEach(b => b.onclick = () => {
    if (!confirm('حذف العقد؟')) return;
    S.tenants = S.tenants.filter(t => t.id !== b.dataset.deltenant);
    save(); render(); toast('تم حذف العقد');
  });
  $$('[data-done]').forEach(b => b.onclick = () => {
    const t = S.tickets.find(x => x.id === b.dataset.done);
    const c = prompt('تكلفة الإصلاح (ج.م)؟', '0');
    if (c === null) return;
    t.status = 'done'; t.cost = num(c); save(); render(); toast('تم إتمام البلاغ');
  });
  $$('[data-delticket]').forEach(b => b.onclick = () => {
    S.tickets = S.tickets.filter(t => t.id !== b.dataset.delticket); save(); render(); toast('تم الحذف');
  });
}

function csvUnits() {
  const rows = [['العقار', 'الوحدة', 'النوع', 'المساحة', 'الإيجار', 'الحالة', 'المستأجر']];
  S.units.forEach(u => { const t = activeTenant(u.id); rows.push([(S.properties.find(p => p.id === u.propId) || {}).name, u.no, u.type, u.area, u.rent, t ? 'مشغولة' : 'فاضية', t ? t.name : '']); });
  download('units.csv', csv(rows), 'text/csv');
}

function unitForm() {
  openModal('وحدة جديدة', `
    <div class="field"><label>العقار</label><select name="propId">${S.properties.map(p => `<option value="${p.id}">${p.name}</option>`).join('')}</select></div>
    <div class="f3"><div class="field"><label>رقم الوحدة</label><input name="no" required></div>
    <div class="field"><label>النوع</label><select name="type"><option>شقة</option><option>محل</option><option>مكتب</option><option>مخزن</option></select></div>
    <div class="field"><label>المساحة م²</label><input type="number" name="area" required></div></div>
    <div class="field"><label>الإيجار الشهري</label><input type="number" name="rent" required></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ</button></div>`,
    d => { S.units.push({ id: uid(), propId: d.propId, no: d.no, type: d.type, area: num(d.area), rent: num(d.rent) }); save(); render(); toast('تمت إضافة الوحدة'); });
}

function tenantForm(unitId) {
  openModal('عقد إيجار جديد', `
    <div class="f2"><div class="field"><label>اسم المستأجر</label><input name="name" required></div>
    <div class="field"><label>التليفون</label><input name="phone"></div></div>
    <div class="field"><label>الوحدة</label><select name="unitId" required>${S.units.map(u => `<option value="${u.id}" ${u.id === unitId ? 'selected' : ''}>${unitLabel(u.id)} — ${money(u.rent)} ج.م</option>`).join('')}</select></div>
    <div class="f3"><div class="field"><label>من</label><input type="date" name="start" value="${today()}" required></div>
    <div class="field"><label>إلى</label><input type="date" name="end" required></div>
    <div class="field"><label>الإيجار</label><input type="number" name="rent" required></div></div>
    <div class="field"><label>التأمين</label><input type="number" name="deposit"></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ العقد</button></div>`,
    d => {
      S.tenants.forEach(t => { if (t.unitId === d.unitId) t.active = false; });
      S.tenants.push({ id: uid(), name: d.name, phone: d.phone || '', unitId: d.unitId, start: d.start, end: d.end, rent: num(d.rent), deposit: num(d.deposit), active: true });
      save(); render(); toast('تم إنشاء العقد');
    });
}

function ticketForm() {
  openModal('بلاغ صيانة', `
    <div class="field"><label>الوحدة</label><select name="unitId">${S.units.map(u => `<option value="${u.id}">${unitLabel(u.id)}</option>`).join('')}</select></div>
    <div class="field"><label>وصف البلاغ</label><input name="title" required></div>
    <div class="f2"><div class="field"><label>الأولوية</label><select name="priority"><option value="high">عالية</option><option value="med">متوسطة</option><option value="low">منخفضة</option></select></div>
    <div class="field"><label>التاريخ</label><input type="date" name="date" value="${today()}" required></div></div>
    <div class="formfoot"><button class="btn dark" type="submit">حفظ البلاغ</button></div>`,
    d => { S.tickets.push({ id: uid(), unitId: d.unitId, title: d.title, priority: d.priority, status: 'open', cost: 0, date: d.date }); save(); render(); toast('تم تسجيل البلاغ'); });
}

$$('.tab').forEach(t => t.onclick = () => { view = t.dataset.v; render(); });
$('#modalClose').onclick = closeModal;
$('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
$('#btnBackup').onclick = () => download('propertyflow-backup-' + today() + '.json', JSON.stringify(S, null, 2), 'application/json');
$('#btnRestore').onclick = () => $('#fileRestore').click();
$('#fileRestore').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { try { const d = JSON.parse(r.result); if (!d.units) throw 0; S = d; save(); render(); toast('تمت الاستعادة'); } catch (err) { toast('ملف غير صالح'); } };
  r.readAsText(f); e.target.value = '';
};
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

S = load(); save(); render();
