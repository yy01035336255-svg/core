/* الأتمتة — تكامل زد (Zid): منتجات / طلبات / عملاء
 التوكن من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.zid.sa/v1';

function zidHint(status, body) {
 var msg = (body && (body.message || body.error || body.detail)) || '';
 if (typeof msg === 'object') { try { msg = msg.message || JSON.stringify(msg); } catch (e) { msg = ''; } }
 if (status === 401) return 'توكن زد غلط أو انتهى — جدّده من لوحة شركاء زد.';
 if (status === 403) return 'التوكن مش معاه الصلاحية دي — راجع صلاحيات التطبيق في زد.';
 if (status === 404) return 'المورد مش موجود — راجع المعرّف.';
 if (status === 422) return 'زد رفض البيانات: ' + String(msg || '').slice(0, 200);
 if (status === 429) return 'تجاوزت حد طلبات زد — استنى شوية.';
 return msg ? ('زد: ' + String(msg).slice(0, 200)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لزد من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'zid',
 group: 'بيانات',
 name: 'زد — متجر سعودي',
 icon: '🏪',
 color: '#2f6bff',
 description: 'يقرأ المنتجات والطلبات والعملاء من متجر زد، ويضيف منتج جديد.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'zidToken',
 help: 'Authorization token من تطبيق زد (شركاء زد).' },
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
 { key: 'pageSize', label: 'عدد النتائج في الصفحة', type: 'number', required: false, default: 20 },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'زد';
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
 var keyName = p.keyName || 'zidToken';
 var token = secrets[keyName] || '';
 if (!token) return fail('توكن زد مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');

 var mode = p.mode || 'products';
 var size = Math.min(Math.max(Number(p.pageSize) || 20, 1), 50);
 var url = API, method = 'GET', body;
 if (mode === 'products') url += '/products/?page_size=' + size;
 else if (mode === 'product-create') {
 var name = template(p.name, scope).trim();
 var price = Number(template(p.price, scope));
 if (!name) return fail('اسم المنتج مطلوب');
 if (!isFinite(price) || price <= 0) return fail('السعر لازم يكون أكبر من صفر');
 url += '/products/';
 method = 'POST';
 body = JSON.stringify({ name: name, price: price, description: template(p.description, scope),
 quantity: Number(p.quantity) || 1 });
 } else if (mode === 'orders') url += '/orders/?page_size=' + size;
 else if (mode === 'order-get') {
 var oid = template(p.orderId, scope).trim();
 if (!oid) return fail('معرّف الطلب مطلوب');
 url += '/orders/' + encodeURIComponent(oid) + '/';
 } else if (mode === 'customers') url += '/customers/?page_size=' + size;
 else return fail('عملية غير معروفة: ' + mode);

 var res = await httpCall(ctx, { url: url, method: method, timeoutMs: Number(p.timeoutMs) || 25000, body: body,
 headers: { Authorization: 'Bearer ' + token, 'X-Manager-Token': token, Role: 'Manager',
 'Accept-Language': 'ar', 'Content-Type': 'application/json', Accept: 'application/json' } });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('زد رفض الطلب: ' + (zidHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var rows = (data && (data.results || data.data)) || [];
 if (mode === 'order-get' && data && data.data && !Array.isArray(data.data)) rows = [data.data];
 if (mode === 'products' || mode === 'product-create') {
 return ok({ count: rows.length, products: rows.map(function (x) {
 return { id: x.id, name: x.name || null, price: x.price != null ? x.price : null, quantity: x.quantity != null ? x.quantity : null,
 status: x.status || null, url: x.url || null };
 }), keyMasked: maskSecret(token) });
 }
 if (mode === 'orders' || mode === 'order-get') {
 return ok({ count: rows.length, orders: rows.map(function (o) {
 return { id: o.id, code: o.code || o.reference_id || null, status: o.status || null,
 total: o.total != null ? o.total : (o.order_total || null), currency: o.currency || null,
 customer: (o.customer && (o.customer.name || o.customer.mobile)) || null, createdAt: o.created_at || null };
 }), keyMasked: maskSecret(token) });
 }
 return ok({ count: rows.length, customers: rows.map(function (c) {
 return { id: c.id, name: c.name || [c.first_name, c.last_name].filter(Boolean).join(' ') || null,
 mobile: c.mobile || null, email: c.email || null, orders: c.orders_count != null ? c.orders_count : null };
 }), keyMasked: maskSecret(token) });
 }
};

export default node;
