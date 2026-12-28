/* الأتمتة — تكامل سلة (Salla): منتجات / طلبات / عملاء
 التوكن من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.salla.dev/admin/v2';

function sallaHint(status, body) {
 var msg = (body && (body.message || body.error_description || (body.error && body.error.message))) || '';
 if (status === 401) return 'توكن سلة غلط أو انتهى — جدّده من لوحة سلة (إعدادات المتجر > التطبيقات).';
 if (status === 403) return 'التوكن مش معاه الصلاحية دي — راجع صلاحيات التطبيق في سلة.';
 if (status === 404) return 'المورد مش موجود — راجع معرّف الطلب أو المنتج.';
 if (status === 422) return 'سلة رفضت البيانات: ' + String(msg || '').slice(0, 200);
 if (status === 429) return 'تجاوزت حد طلبات سلة — استنى شوية.';
 return msg ? ('سلة: ' + String(msg).slice(0, 200)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لسلة من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'salla',
 group: 'بيانات',
 name: 'سلة — متجر سعودي',
 icon: '🛒',
 color: '#004956',
 description: 'يقرأ المنتجات والطلبات والعملاء من متجر سلة، ويضيف منتج جديد.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'sallaToken',
 help: 'Access token من تطبيق سلة (OAuth).' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'products',
 options: [
 { value: 'products', label: 'قراءة المنتجات' },
 { value: 'product-create', label: 'إضافة منتج' },
 { value: 'orders', label: 'قراءة الطلبات' },
 { value: 'order-get', label: 'طلب واحد' },
 { value: 'customers', label: 'قراءة العملاء' }
 ] },
 { key: 'name', label: 'اسم المنتج', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'product-create' } },
 { key: 'price', label: 'السعر', type: 'number', required: true, default: 0, showIf: { field: 'mode', equals: 'product-create' } },
 { key: 'description', label: 'الوصف', type: 'code', required: false, default: '', showIf: { field: 'mode', equals: 'product-create' } },
 { key: 'quantity', label: 'الكمية', type: 'number', required: false, default: 1, showIf: { field: 'mode', equals: 'product-create' } },
 { key: 'orderId', label: 'معرّف الطلب', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'order-get' } },
 { key: 'limit', label: 'أقصى عدد نتائج', type: 'number', required: false, default: 20 },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'سلة';
 if (p.mode === 'product-create') return 'منتج جديد';
 if (p.mode === 'orders') return 'الطلبات';
 if (p.mode === 'order-get') return 'طلب ' + (p.orderId || '');
 if (p.mode === 'customers') return 'العملاء';
 return 'المنتجات';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'sallaToken';
 var token = secrets[keyName] || '';
 if (!token) return fail('توكن سلة مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var mode = p.mode || 'products';
 var limit = Math.min(Math.max(Number(p.limit) || 20, 1), 60);
 var url = API, method = 'GET', body;
 if (mode === 'products') url += '/products?per_page=' + limit;
 else if (mode === 'product-create') {
 var name = template(p.name, scope).trim();
 var price = Number(template(p.price, scope));
 if (!name) return fail('اسم المنتج مطلوب');
 if (!isFinite(price) || price <= 0) return fail('السعر لازم يكون أكبر من صفر');
 url += '/products';
 method = 'POST';
 body = JSON.stringify({ name: name, price: price, description: template(p.description, scope),
 quantity: Number(p.quantity) || 1, status: 'sale' });
 } else if (mode === 'orders') url += '/orders?per_page=' + limit;
 else if (mode === 'order-get') {
 var oid = template(p.orderId, scope).trim();
 if (!oid) return fail('معرّف الطلب مطلوب');
 url += '/orders/' + encodeURIComponent(oid);
 } else if (mode === 'customers') url += '/customers?per_page=' + limit;
 else return fail('عملية غير معروفة: ' + mode);

 var res = await httpCall(ctx, { url: url, method: method, timeoutMs: Number(p.timeoutMs) || 25000, body: body,
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' } });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('سلة رفضت الطلب: ' + (sallaHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var rows = (data && data.data) || [];
 if (mode === 'order-get' && data && data.data && !Array.isArray(data.data)) rows = [data.data];
 if (mode === 'products' || mode === 'product-create') {
 return ok({ count: rows.length, products: rows.map(function (x) {
 return { id: x.id, name: x.name || null, price: (x.price && (x.price.amount != null ? x.price.amount : x.price)) || null,
 status: x.status || null, quantity: x.quantity != null ? x.quantity : null, url: x.urls && x.urls.customer || null };
 }), keyMasked: maskSecret(token) });
 }
 if (mode === 'orders' || mode === 'order-get') {
 return ok({ count: rows.length, orders: rows.map(function (o) {
 return { id: o.id, reference: o.reference_id || null, status: (o.status && o.status.name) || o.status || null,
 total: (o.amounts && o.amounts.total && o.amounts.total.amount) || null,
 currency: (o.amounts && o.amounts.total && o.amounts.total.currency) || null,
 customer: (o.customer && o.customer.full_name) || null, createdAt: o.created_at || null,
 items: (o.items || []).length };
 }), keyMasked: maskSecret(token) });
 }
 return ok({ count: rows.length, customers: rows.map(function (c) {
 return { id: c.id, name: c.full_name || [c.first_name, c.last_name].filter(Boolean).join(' ') || null,
 email: c.email || null, mobile: c.mobile || null, orders: c.orders_count != null ? c.orders_count : null };
 }), keyMasked: maskSecret(token) });
 }
};

export default node;
