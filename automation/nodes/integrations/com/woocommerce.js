/* الأتمتة — تكامل WooCommerce (منتج / طلب / عميل)
 المفتاح والسر من ctx.secrets وعمرهم ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function b64(s) {
 try { if (typeof btoa === 'function') return btoa(s); } catch (e) { /* ignore */ }
 try { return btoa(unescape(encodeURIComponent(s))); } catch (e2) { return ''; }
}

function siteBase(site) {
 var s = String(site || '').trim().replace(/\/+$/, '');
 if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
 if (!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(s)) return null;
 return s;
}

function wooHint(status, body) {
 var code = body && body.code;
 var map = {
 woocommerce_rest_cannot_view: 'المفتاح مش معاه صلاحية القراءة — راجع صلاحيات مفتاح WooCommerce.',
 woocommerce_rest_cannot_create: 'المفتاح مش معاه صلاحية الإنشاء (read/write).',
 woocommerce_rest_product_invalid_id: 'معرّف المنتج مش موجود.',
 woocommerce_rest_authentication_error: 'المفتاح أو السر غلط — راجعهم في إعدادات المنصة.',
 rest_no_route: 'المسار مش موجود — تأكد إن WooCommerce مفعّل والرابط صح.'
 };
 if (code && map[code]) return map[code];
 if (status === 401) return 'مفتاح WooCommerce أو السر غلط — راجعهم في إعدادات المنصة.';
 if (status === 403) return 'المفتاح مش معاه صلاحية على العملية دي.';
 if (status === 404) return 'المسار مش موجود — راجع رابط الموقع وإن WooCommerce شغال.';
 if (status === 429) return 'طلبات كتير على المتجر — استنى شوية.';
 return (body && body.message) ? ('WooCommerce: ' + body.message) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل للمتجر من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'woocommerce',
 group: 'بيانات',
 name: 'WooCommerce — متجر',
 icon: '🧺',
 color: '#7f54b3',
 description: 'يقرأ ويضيف منتجات وطلبات وعملاء على متجر WooCommerce (ووردبريس).',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'site', label: 'رابط المتجر', type: 'text', required: true, default: '',
 placeholder: 'https://mystore.com' },
 { key: 'keyName', label: 'اسم مفتاح Consumer Key', type: 'text', required: false, default: 'wooKey' },
 { key: 'secretName', label: 'اسم مفتاح Consumer Secret', type: 'text', required: false, default: 'wooSecret' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'product-list',
 options: [
 { value: 'product-list', label: 'قراءة المنتجات' },
 { value: 'product-create', label: 'إضافة منتج' },
 { value: 'order-list', label: 'قراءة الطلبات' },
 { value: 'order-get', label: 'طلب واحد' },
 { value: 'customer-list', label: 'قراءة العملاء' },
 { value: 'customer-create', label: 'إضافة عميل' }
 ] },
 { key: 'title', label: 'اسم المنتج', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'product-create' } },
 { key: 'price', label: 'السعر', type: 'text', required: true, default: '0', showIf: { field: 'mode', equals: 'product-create' } },
 { key: 'description', label: 'الوصف', type: 'code', required: false, default: '', showIf: { field: 'mode', equals: 'product-create' } },
 { key: 'email', label: 'بريد العميل', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'customer-create' } },
 { key: 'firstName', label: 'الاسم الأول', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'customer-create' } },
 { key: 'lastName', label: 'اسم العائلة', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'customer-create' } },
 { key: 'orderId', label: 'معرّف الطلب', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'order-get' } },
 { key: 'status', label: 'حالة الطلبات', type: 'text', required: false, default: 'any',
 showIf: { field: 'mode', equals: 'order-list' }, help: 'any / processing / completed / pending' },
 { key: 'limit', label: 'أقصى عدد نتائج', type: 'number', required: false, default: 20 },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'WooCommerce';
 if (p.mode === 'product-create') return 'منتج جديد';
 if (p.mode === 'order-list') return 'الطلبات';
 if (p.mode === 'customer-create') return 'عميل جديد';
 return String(p.mode || '').replace(/-/g, ' ');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'wooKey';
 var secretName = p.secretName || 'wooSecret';
 var ck = secrets[keyName] || '';
 var cs = secrets[secretName] || '';
 if (!ck || !cs) return fail('مفاتيح WooCommerce ناقصة — ضيف Consumer Key و Secret من إعدادات المنصة (اسم المفتاح: ' + keyName + ' و ' + secretName + ')');
 var base = siteBase(p.site);
 if (!base) return fail('رابط المتجر غلط — اكتبه بالشكل https://mystore.com');

 var mode = p.mode || 'product-list';
 var limit = Math.min(Math.max(Number(p.limit) || 20, 1), 100);
 var url = base + '/wp-json/wc/v3/';
 var method = 'GET';
 var body;

 if (mode === 'product-list') url += 'products?per_page=' + limit;
 else if (mode === 'product-create') {
 var title = template(p.title, scope).trim();
 if (!title) return fail('اسم المنتج مطلوب');
 url += 'products';
 method = 'POST';
 body = JSON.stringify({ name: title, regular_price: template(p.price, scope).trim() || '0',
 description: template(p.description, scope), type: 'simple' });
 } else if (mode === 'order-list') {
 url += 'orders?per_page=' + limit + '&status=' + encodeURIComponent(p.status || 'any');
 } else if (mode === 'order-get') {
 var oid = template(p.orderId, scope).trim();
 if (!oid) return fail('معرّف الطلب مطلوب');
 url += 'orders/' + encodeURIComponent(oid);
 } else if (mode === 'customer-list') {
 url += 'customers?per_page=' + limit;
 } else if (mode === 'customer-create') {
 var email = template(p.email, scope).trim();
 if (!email) return fail('بريد العميل مطلوب');
 url += 'customers';
 method = 'POST';
 body = JSON.stringify({ email: email, first_name: template(p.firstName, scope).trim(),
 last_name: template(p.lastName, scope).trim() });
 } else return fail('عملية غير معروفة: ' + mode);

 var res = await httpCall(ctx, { url: url, method: method, timeoutMs: Number(p.timeoutMs) || 25000,
 headers: { Authorization: 'Basic ' + b64(ck + ':' + cs), 'Content-Type': 'application/json', Accept: 'application/json' }, body: body });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('WooCommerce رفض الطلب: ' + (wooHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 if (mode === 'product-list' || mode === 'product-create') {
 var products = Array.isArray(data) ? data : [data];
 return ok({ count: products.length, products: products.map(function (x) {
 return { id: x.id, name: x.name, price: x.price || null, status: x.status || null,
 stock: x.stock_status || null, permalink: x.permalink || null };
 }), keyMasked: maskSecret(ck) });
 }
 if (mode === 'order-list' || mode === 'order-get') {
 var orders = Array.isArray(data) ? data : [data];
 return ok({ count: orders.length, orders: orders.map(function (o) {
 return { id: o.id, number: o.number || null, status: o.status || null, total: o.total || null,
 currency: o.currency || null, email: (o.billing && o.billing.email) || null,
 items: (o.line_items || []).length, createdAt: o.date_created || null };
 }), keyMasked: maskSecret(ck) });
 }
 var customers = Array.isArray(data) ? data : [data];
 return ok({ count: customers.length, customers: customers.map(function (c) {
 return { id: c.id, email: c.email || null,
 name: [c.first_name, c.last_name].filter(Boolean).join(' ') || null,
 orders: c.orders_count != null ? c.orders_count : null };
 }), keyMasked: maskSecret(ck) });
 }
};

export default node;
