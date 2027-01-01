/* الأتمتة — تكامل BigCommerce: منتجات / طلبات / عملاء
 التوكن من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function bcHint(status, body) {
 var title = (body && (body.title || body.message)) || '';
 if (status === 401) return 'توكن BigCommerce غلط أو انتهى — اعمل واحد جديد من Store > API accounts.';
 if (status === 403) return 'التوكن مش معاه الصلاحية دي (محتاج read/write للمنتجات والطلبات).';
 if (status === 404) return 'المتجر أو المورد مش موجود — راجع Store Hash.';
 if (status === 422) return 'BigCommerce رفض البيانات: ' + String(title).slice(0, 200);
 if (status === 429) return 'تجاوزت حد طلبات BigCommerce — استنى شوية.';
 return title ? ('BigCommerce: ' + String(title).slice(0, 200)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ BigCommerce من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'bigcommerce',
 group: 'بيانات',
 name: 'BigCommerce — متجر',
 icon: '🏬',
 color: 'var(--ink, #1c1c1c)',
 description: 'يقرأ ويضيف منتجات، ويقرأ الطلبات والعملاء من متجر BigCommerce.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'storeHash', label: 'معرّف المتجر (Store Hash)', type: 'text', required: true, default: '',
 placeholder: 'abc123xyz', help: 'من رابط لوحة المتجر أو API account.' },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'bigcommerceToken' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'products',
 options: [
 { value: 'products', label: 'قراءة المنتجات' },
 { value: 'product-create', label: 'إضافة منتج' },
 { value: 'orders', label: 'قراءة الطلبات' },
 { value: 'customers', label: 'قراءة العملاء' }
 ] },
 { key: 'name', label: 'اسم المنتج', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'product-create' } },
 { key: 'price', label: 'السعر', type: 'number', required: true, default: 0, showIf: { field: 'mode', equals: 'product-create' } },
 { key: 'productType', label: 'نوع المنتج', type: 'text', required: false, default: 'physical', showIf: { field: 'mode', equals: 'product-create' } },
 { key: 'description', label: 'الوصف', type: 'code', required: false, default: '', showIf: { field: 'mode', equals: 'product-create' } },
 { key: 'limit', label: 'أقصى عدد نتائج', type: 'number', required: false, default: 20 },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'BigCommerce';
 if (p.mode === 'product-create') return 'منتج جديد';
 if (p.mode === 'orders') return 'الطلبات';
 if (p.mode === 'customers') return 'العملاء';
 return 'المنتجات';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'bigcommerceToken';
 var token = secrets[keyName] || '';
 if (!token) return fail('توكن BigCommerce مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var hash = template(p.storeHash, scope).trim();
 if (!/^[a-z0-9]+$/i.test(hash)) return fail('Store Hash غلط — اكتبه زي ما هو في لوحة BigCommerce');

 var mode = p.mode || 'products';
 var limit = Math.min(Math.max(Number(p.limit) || 20, 1), 250);
 var base = 'https://api.bigcommerce.com/stores/' + hash;
 var url = base, method = 'GET', body;
 if (mode === 'products') url += '/v3/catalog/products?limit=' + limit;
 else if (mode === 'product-create') {
 var name = template(p.name, scope).trim();
 var price = Number(template(p.price, scope));
 if (!name) return fail('اسم المنتج مطلوب');
 if (!isFinite(price) || price <= 0) return fail('السعر لازم يكون أكبر من صفر');
 url += '/v3/catalog/products';
 method = 'POST';
 body = JSON.stringify({ name: name, price: price, type: template(p.productType, scope).trim() || 'physical',
 description: template(p.description, scope) });
 } else if (mode === 'orders') url += '/v2/orders?limit=' + limit;
 else if (mode === 'customers') url += '/v3/customers?limit=' + limit;
 else return fail('عملية غير معروفة: ' + mode);

 var res = await httpCall(ctx, { url: url, method: method, timeoutMs: Number(p.timeoutMs) || 25000, body: body,
 headers: { 'X-Auth-Token': token, Accept: 'application/json', 'Content-Type': 'application/json' } });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('BigCommerce رفض الطلب: ' + (bcHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var rows = (data && data.data) || [];
 if (mode === 'products' || mode === 'product-create') {
 return ok({ count: rows.length, products: rows.map(function (x) {
 return { id: x.id, name: x.name, price: x.price != null ? x.price : null, sku: x.sku || null,
 inventory: x.inventory_level != null ? x.inventory_level : null, status: x.is_visible ? 'visible' : 'hidden' };
 }), keyMasked: maskSecret(token) });
 }
 if (mode === 'orders') {
 return ok({ count: rows.length, orders: rows.map(function (o) {
 return { id: o.id, status: o.status || null, total: o.total_inc_tax != null ? o.total_inc_tax : null,
 currency: o.currency_code || null, customer: o.customer_id || null,
 createdAt: o.date_created || null, items: o.items_total != null ? o.items_total : null };
 }), keyMasked: maskSecret(token) });
 }
 return ok({ count: rows.length, customers: rows.map(function (c) {
 return { id: c.id, email: c.email || null,
 name: [c.first_name, c.last_name].filter(Boolean).join(' ') || null,
 orders: c.orders_count != null ? c.orders_count : null };
 }), keyMasked: maskSecret(token) });
 }
};

export default node;
