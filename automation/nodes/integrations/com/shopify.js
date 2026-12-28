/* الأتمتة — تكامل Shopify Admin (منتج / طلب / عميل)
 توكن الأدمن من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function shopHost(shop) {
 var s = String(shop || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
 s = s.replace(/\.myshopify\.com$/, '');
 if (!/^[a-z0-9][a-z0-9-]*$/.test(s)) return null;
 return s + '.myshopify.com';
}

function shopifyHint(status, body) {
 var msg = (body && (body.errors || body.error)) || '';
 if (typeof msg === 'object') {
 try { msg = Array.isArray(msg) ? msg.join('; ') : (msg.message || JSON.stringify(msg)); } catch (e) { msg = ''; }
 }
 if (status === 401) return 'توكن Shopify غلط أو انتهى — راجع المفتاح في إعدادات المنصة.';
 if (status === 403) return 'التوكن مش معاه الصلاحية دي (محتاج read_products / write_orders...).';
 if (status === 404) return 'المتجر أو المورد مش موجود — راجع اسم المتجر.';
 if (status === 422) return 'Shopify رفض البيانات: ' + String(msg || '').slice(0, 200);
 if (status === 429) return 'تجاوزت حد طلبات Shopify — استنى شوية.';
 return msg ? ('Shopify: ' + String(msg).slice(0, 200)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Shopify من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'shopify',
 group: 'بيانات',
 name: 'Shopify — متجر',
 icon: '🛍️',
 color: '#95bf47',
 description: 'ينشئ منتج أو عميل، ويقرأ المنتجات والطلبات والعملاء من متجر Shopify.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'shop', label: 'اسم المتجر', type: 'text', required: true, default: '',
 placeholder: 'my-store', help: 'الجزء اللي قبل .myshopify.com' },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'shopifyToken',
 help: 'توكن تطبيق خاص (shpat_...) بصلاحيات المنتجات والطلبات.' },
 { key: 'apiVersion', label: 'إصدار الـ API', type: 'text', required: false, default: '2025-01' },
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
 { key: 'price', label: 'السعر', type: 'text', required: true, default: '0.00', showIf: { field: 'mode', equals: 'product-create' } },
 { key: 'productType', label: 'نوع المنتج', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'product-create' } },
 { key: 'bodyHtml', label: 'وصف المنتج (HTML)', type: 'code', required: false, default: '', showIf: { field: 'mode', equals: 'product-create' } },
 { key: 'email', label: 'بريد العميل', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'customer-create' } },
 { key: 'firstName', label: 'الاسم الأول', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'customer-create' } },
 { key: 'lastName', label: 'اسم العائلة', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'customer-create' } },
 { key: 'orderId', label: 'معرّف الطلب', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'order-get' } },
 { key: 'status', label: 'حالة الطلبات', type: 'select', required: false, default: 'any',
 options: [{ value: 'any', label: 'الكل' }, { value: 'open', label: 'مفتوحة' }, { value: 'closed', label: 'مقفولة' }, { value: 'cancelled', label: 'ملغية' }],
 showIf: { field: 'mode', equals: 'order-list' } },
 { key: 'limit', label: 'أقصى عدد نتائج', type: 'number', required: false, default: 20 },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Shopify';
 if (p.mode === 'product-create') return 'منتج جديد';
 if (p.mode === 'order-list') return 'الطلبات';
 if (p.mode === 'customer-create') return 'عميل جديد';
 if (p.mode === 'order-get') return 'طلب #' + (p.orderId || '');
 return String(p.mode || '').replace(/-/g, ' ');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'shopifyToken';
 var token = secrets[keyName] || '';
 if (!token) return fail('توكن Shopify مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var host = shopHost(p.shop);
 if (!host) return fail('اسم المتجر غلط — اكتب الجزء اللي قبل .myshopify.com (حروف إنجليزي وأرقام وشرطات)');

 var version = String(p.apiVersion || '2025-01').trim();
 var base = 'https://' + host + '/admin/api/' + version + '/';
 var mode = p.mode || 'product-list';
 var limit = Math.min(Math.max(Number(p.limit) || 20, 1), 250);
 var method = 'GET', url = base, body;

 if (mode === 'product-list') {
 url = base + 'products.json?limit=' + limit;
 } else if (mode === 'product-create') {
 var title = template(p.title, scope).trim();
 if (!title) return fail('اسم المنتج مطلوب');
 var price = template(p.price, scope).trim() || '0.00';
 url = base + 'products.json';
 method = 'POST';
 body = JSON.stringify({ product: { title: title, body_html: template(p.bodyHtml, scope),
 vendor: '', product_type: template(p.productType, scope).trim(),
 variants: [{ price: price }] } });
 } else if (mode === 'order-list') {
 url = base + 'orders.json?limit=' + limit + '&status=' + encodeURIComponent(p.status || 'any');
 } else if (mode === 'order-get') {
 var oid = template(p.orderId, scope).trim();
 if (!oid) return fail('معرّف الطلب مطلوب');
 url = base + 'orders/' + encodeURIComponent(oid) + '.json';
 } else if (mode === 'customer-list') {
 url = base + 'customers.json?limit=' + limit;
 } else if (mode === 'customer-create') {
 var email = template(p.email, scope).trim();
 if (!email) return fail('بريد العميل مطلوب');
 url = base + 'customers.json';
 method = 'POST';
 body = JSON.stringify({ customer: { email: email, first_name: template(p.firstName, scope).trim(),
 last_name: template(p.lastName, scope).trim() } });
 } else {
 return fail('عملية غير معروفة: ' + mode);
 }

 var res = await httpCall(ctx, { url: url, method: method, timeoutMs: Number(p.timeoutMs) || 25000,
 headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json', Accept: 'application/json' }, body: body });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('Shopify رفض الطلب: ' + (shopifyHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 if (mode === 'product-list' || mode === 'product-create') {
 var products = data.product ? [data.product] : (data.products || []);
 return ok({ count: products.length, products: products.map(function (x) {
 var v = (x.variants && x.variants[0]) || {};
 return { id: x.id, title: x.title, status: x.status || null, price: v.price || null, inventory: v.inventory_quantity != null ? v.inventory_quantity : null, handle: x.handle || null };
 }), keyMasked: maskSecret(token) });
 }
 if (mode === 'order-list' || mode === 'order-get') {
 var orders = data.order ? [data.order] : (data.orders || []);
 return ok({ count: orders.length, orders: orders.map(function (o) {
 return { id: o.id, number: o.order_number || o.name || null, total: o.total_price || null,
 currency: o.currency || null, financial: o.financial_status || null, fulfillment: o.fulfillment_status || null,
 email: o.email || null, createdAt: o.created_at || null, lineItems: (o.line_items || []).length };
 }), keyMasked: maskSecret(token) });
 }
 var customers = data.customer ? [data.customer] : (data.customers || []);
 return ok({ count: customers.length, customers: customers.map(function (c) {
 return { id: c.id, email: c.email || null, name: [c.first_name, c.last_name].filter(Boolean).join(' ') || null,
 orders: c.orders_count != null ? c.orders_count : null, spent: c.total_spent || null };
 }), keyMasked: maskSecret(token) });
 }
};

export default node;
