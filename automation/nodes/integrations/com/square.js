/* الأتمتة — تكامل Square: عملاء / طلبات / مدفوعات / كتالوج
 التوكن من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://connect.squareup.com/v2';
var VERSION = '2025-01-23';

function sqHint(status, body) {
 var errs = (body && body.errors) || [];
 var code = (errs[0] && errs[0].code) || '';
 var map = {
 UNAUTHORIZED: 'توكن Square غلط أو انتهى — راجع المفتاح في إعدادات اللوحة.',
 ACCESS_TOKEN_EXPIRED: 'التوكن انتهى — جدّده من لوحة Square.',
 FORBIDDEN: 'التوكن مش معاه الصلاحية دي (محتاج CUSTOMERS_WRITE / ORDERS_WRITE).',
 NOT_FOUND: 'المورد مش موجود — راجع المعرّف.',
 BAD_REQUEST: 'بيانات ناقصة أو غير صحيحة — راجع الحقول.',
 CARD_DECLINED: 'الكارت اترفض.',
 INSUFFICIENT_FUNDS: 'الرصيد مش كافي.',
 RATE_LIMITED: 'طلبات كتير على Square — استنى شوية.'
 };
 if (map[code]) return map[code];
 if (status === 401) return 'توكن Square مرفوض — راجع المفتاح.';
 if (status === 429) return 'تجاوزت حد طلبات Square — استنى شوية.';
 if (errs[0] && errs[0].detail) return 'Square: ' + errs[0].detail;
 return null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Square من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

function idem() {
 return 'auto-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
}

var node = {
 id: 'square',
 group: 'بيانات',
 name: 'Square — مدفوعات ومتجر',
 icon: '⬜',
 color: '#006aff',
 description: 'يضيف عميل، ينشئ طلب أو دفعة، ويقرأ الكتالوج من Square.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'squareToken',
 help: 'Access token من Square Developer Dashboard.' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'customers',
 options: [
 { value: 'customers', label: 'قراءة العملاء' },
 { value: 'customer-create', label: 'إضافة عميل' },
 { value: 'orders', label: 'قراءة الطلبات' },
 { value: 'order-create', label: 'إنشاء طلب' },
 { value: 'catalog', label: 'قراءة الكتالوج' },
 { value: 'locations', label: 'قراءة الفروع' }
 ] },
 { key: 'firstName', label: 'الاسم الأول', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'customer-create' } },
 { key: 'lastName', label: 'اسم العائلة', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'customer-create' } },
 { key: 'email', label: 'البريد', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'customer-create' } },
 { key: 'phone', label: 'التليفون', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'customer-create' } },
 { key: 'locationId', label: 'معرّف الفرع', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'order-create' },
 help: 'من عملية «قراءة الفروع».' },
 { key: 'itemName', label: 'اسم الصنف', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'order-create' } },
 { key: 'amount', label: 'السعر (بالوحدة الكاملة)', type: 'number', required: true, default: 0, showIf: { field: 'mode', equals: 'order-create' } },
 { key: 'currency', label: 'العملة', type: 'text', required: false, default: 'USD', showIf: { field: 'mode', equals: 'order-create' } },
 { key: 'limit', label: 'أقصى عدد نتائج', type: 'number', required: false, default: 20 },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Square';
 if (p.mode === 'customer-create') return 'عميل جديد';
 if (p.mode === 'order-create') return 'طلب ' + Number(p.amount || 0);
 if (p.mode === 'catalog') return 'الكتالوج';
 if (p.mode === 'locations') return 'الفروع';
 return String(p.mode || '').replace(/-/g, ' ');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'squareToken';
 var token = secrets[keyName] || '';
 if (!token) return fail('توكن Square مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');

 var mode = p.mode || 'customers';
 var limit = Math.min(Math.max(Number(p.limit) || 20, 1), 100);
 var url = API, method = 'GET', body;

 if (mode === 'customers') url += '/customers?limit=' + limit;
 else if (mode === 'customer-create') {
 url += '/customers';
 method = 'POST';
 body = JSON.stringify({ given_name: template(p.firstName, scope).trim() || undefined,
 family_name: template(p.lastName, scope).trim() || undefined,
 email_address: template(p.email, scope).trim() || undefined,
 phone_number: template(p.phone, scope).trim() || undefined });
 } else if (mode === 'orders') url += '/orders?limit=' + limit + '&location_ids=' + encodeURIComponent(template(p.locationId, scope).trim());
 else if (mode === 'order-create') {
 var loc = template(p.locationId, scope).trim();
 var itemName = template(p.itemName, scope).trim();
 var amount = Number(template(p.amount, scope));
 if (!loc) return fail('معرّف الفرع (location_id) مطلوب');
 if (!itemName) return fail('اسم الصنف مطلوب');
 if (!isFinite(amount) || amount <= 0) return fail('السعر لازم يكون أكبر من صفر');
 url += '/orders';
 method = 'POST';
 body = JSON.stringify({ idempotency_key: idem(), order: { location_id: loc, line_items: [{
 name: itemName, quantity: '1',
 base_price_money: { amount: Math.round(amount * 100), currency: (template(p.currency, scope).trim() || 'USD').toUpperCase() }
 }] } });
 } else if (mode === 'catalog') url += '/catalog/list?types=ITEM';
 else if (mode === 'locations') url += '/locations';
 else return fail('عملية غير معروفة: ' + mode);

 var res = await httpCall(ctx, { url: url, method: method, timeoutMs: Number(p.timeoutMs) || 25000, body: body,
 headers: { Authorization: 'Bearer ' + token, 'Square-Version': VERSION, 'Content-Type': 'application/json', Accept: 'application/json' } });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('Square رفض الطلب: ' + (sqHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 if (mode === 'customers' || mode === 'customer-create') {
 var custs = data.customer ? [data.customer] : (data.customers || []);
 return ok({ count: custs.length, customers: custs.map(function (c) {
 return { id: c.id, name: [c.given_name, c.family_name].filter(Boolean).join(' ') || null,
 email: c.email_address || null, phone: c.phone_number || null, createdAt: c.created_at || null };
 }), keyMasked: maskSecret(token) });
 }
 if (mode === 'orders' || mode === 'order-create') {
 var orders = data.order ? [data.order] : (data.orders || []);
 return ok({ count: orders.length, orders: orders.map(function (o) {
 return { id: o.id, locationId: o.location_id || null,
 total: (o.total_money && o.total_money.amount != null) ? (o.total_money.amount / 100).toFixed(2) : null,
 currency: (o.total_money && o.total_money.currency) || null,
 state: o.state || null, createdAt: o.created_at || null, items: (o.line_items || []).length };
 }), keyMasked: maskSecret(token) });
 }
 if (mode === 'catalog') {
 var objs = (data && data.objects) || [];
 return ok({ count: objs.length, items: objs.map(function (x) {
 var d = x.item_data || {};
 return { id: x.id, name: d.name || null, updatedAt: x.updated_at || null };
 }), keyMasked: maskSecret(token) });
 }
 var locs = (data && data.locations) || [];
 return ok({ count: locs.length, locations: locs.map(function (l) {
 return { id: l.id, name: l.name || null, status: l.status || null, currency: l.currency || null,
 address: (l.address && l.address.address_line_1) || null };
 }), keyMasked: maskSecret(token) });
 }
};

export default node;
