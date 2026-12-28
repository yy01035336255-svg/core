/* الأتمتة — تكامل Etsy (متجر / منتجات / طلبات)
 مفتاح التطبيق والتوكن من ctx.secrets وعمرهم ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://openapi.etsy.com/v3/application';

function etsyHint(status, body) {
 if (status === 401) return 'توكن Etsy غلط أو انتهى — جدّده من إعدادات اللوحة.';
 if (status === 403) return 'التوكن مش معاه الصلاحية دي (محتاج listings_r أو transactions_r).';
 if (status === 404) return 'المتجر أو المورد مش موجود — راجع معرّف المتجر (shop_id رقمي).';
 if (status === 429) return 'تجاوزت حد طلبات Etsy (١٠ في الثانية) — استنى شوية.';
 if (body && body.error) return 'Etsy: ' + body.error;
 return null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Etsy من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'etsy',
 group: 'بيانات',
 name: 'Etsy — متجر يدوي',
 icon: '🧶',
 color: '#f1641e',
 description: 'يقرأ بيانات المتجر والمنتجات والطلبات من Etsy، وينشئ منتج جديد.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'shopId', label: 'معرّف المتجر (shop_id)', type: 'text', required: true, default: '',
 placeholder: '12345678', help: 'رقم المتجر من رابط متجرك في Etsy.' },
 { key: 'appKey', label: 'اسم مفتاح التطبيق (keystring)', type: 'text', required: false, default: 'etsyApiKey' },
 { key: 'tokenKey', label: 'اسم مفتاح OAuth', type: 'text', required: false, default: 'etsyToken' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'listings',
 options: [
 { value: 'shop', label: 'بيانات المتجر' },
 { value: 'listings', label: 'المنتجات النشطة' },
 { value: 'receipts', label: 'الطلبات' },
 { value: 'listing-create', label: 'إضافة منتج' }
 ] },
 { key: 'title', label: 'اسم المنتج', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'listing-create' } },
 { key: 'description', label: 'الوصف', type: 'code', required: true, default: '', showIf: { field: 'mode', equals: 'listing-create' } },
 { key: 'price', label: 'السعر', type: 'number', required: true, default: 0, showIf: { field: 'mode', equals: 'listing-create' } },
 { key: 'quantity', label: 'الكمية', type: 'number', required: false, default: 1, showIf: { field: 'mode', equals: 'listing-create' } },
 { key: 'taxonomyId', label: 'معرّف التصنيف (taxonomy_id)', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'listing-create' },
 help: 'من taxonomy في Etsy API — مثلاً 2078 للفن.' },
 { key: 'whoMade', label: 'مين اللي عملها', type: 'select', required: true, default: 'i_did',
 options: [{ value: 'i_did', label: 'أنا' }, { value: 'someone_else', label: 'حد تاني' }, { value: 'collective', label: 'مجموعة' }],
 showIf: { field: 'mode', equals: 'listing-create' } },
 { key: 'limit', label: 'أقصى عدد نتائج', type: 'number', required: false, default: 25 },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Etsy';
 if (p.mode === 'shop') return 'المتجر ' + (p.shopId || '');
 if (p.mode === 'receipts') return 'الطلبات';
 if (p.mode === 'listing-create') return 'منتج جديد';
 return 'المنتجات';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var appKey = secrets[p.appKey || 'etsyApiKey'] || '';
 var token = secrets[p.tokenKey || 'etsyToken'] || '';
 if (!appKey || !token) {
 return fail('مفاتيح Etsy ناقصة — ضيف keystring وتوكن OAuth من إعدادات اللوحة (اسم المفتاح: ' + (p.appKey || 'etsyApiKey') + ' و ' + (p.tokenKey || 'etsyToken') + ')');
 }
 var shop = template(p.shopId, scope).trim();
 if (!shop) return fail('معرّف المتجر (shop_id) مطلوب');
 var timeoutMs = Number(p.timeoutMs) || 25000;
 var limit = Math.min(Math.max(Number(p.limit) || 25, 1), 100);
 var mode = p.mode || 'listings';
 var url = API + '/shops/' + encodeURIComponent(shop);
 var method = 'GET';
 var body;

 if (mode === 'listings') url += '/listings/active?limit=' + limit;
 else if (mode === 'receipts') url += '/receipts?limit=' + limit;
 else if (mode === 'listing-create') {
 var title = template(p.title, scope).trim();
 var desc = template(p.description, scope).trim();
 var price = Number(template(p.price, scope));
 var tax = template(p.taxonomyId, scope).trim();
 if (!title) return fail('اسم المنتج مطلوب');
 if (!desc) return fail('وصف المنتج مطلوب');
 if (!isFinite(price) || price <= 0) return fail('السعر لازم يكون أكبر من صفر');
 if (!tax) return fail('معرّف التصنيف (taxonomy_id) مطلوب');
 url += '/listings';
 method = 'POST';
 body = JSON.stringify({ quantity: Number(p.quantity) || 1, title: title, description: desc,
 price: price, who_made: p.whoMade || 'i_did', when_made: 'made_to_order',
 taxonomy_id: Number(tax) || tax, type: 'physical' });
 } else if (mode !== 'shop') return fail('عملية غير معروفة: ' + mode);

 var res = await httpCall(ctx, { url: url, method: method, timeoutMs: timeoutMs, body: body,
 headers: { 'x-api-key': appKey, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' } });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('Etsy رفض الطلب: ' + (etsyHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 if (mode === 'shop') {
 return ok({ shopId: data.shop_id || shop, name: data.shop_name || null, title: data.title || null,
 currency: data.currency_code || null, listings: data.listing_active_count != null ? data.listing_active_count : null,
 sales: data.transaction_sold_count != null ? data.transaction_sold_count : null, url: data.url || null,
 keyMasked: maskSecret(appKey) });
 }
 if (mode === 'listings' || mode === 'listing-create') {
 var list = data.results ? data.results : (data.listing_id ? [data] : []);
 return ok({ count: data.count != null ? data.count : list.length, listings: list.map(function (x) {
 var priceObj = (x.price && (x.price.amount != null ? x.price : null)) || null;
 return { id: x.listing_id, title: x.title || null, state: x.state || null,
 price: priceObj ? (Number(priceObj.amount) / (priceObj.divisor || 100)).toFixed(2) : null,
 currency: priceObj ? priceObj.currency_code : null, quantity: x.quantity != null ? x.quantity : null,
 url: x.url || null };
 }), keyMasked: maskSecret(appKey) });
 }
 var receipts = data.results || [];
 return ok({ count: data.count != null ? data.count : receipts.length, receipts: receipts.map(function (r) {
 return { id: r.receipt_id, buyer: (r.name || null), total: (r.grandtotal && r.grandtotal.amount)
 ? (Number(r.grandtotal.amount) / (r.grandtotal.divisor || 100)).toFixed(2) : null,
 currency: (r.grandtotal && r.grandtotal.currency_code) || null,
 status: r.status || null, createdAt: r.created_timestamp || null,
 items: (r.transactions || []).length };
 }), keyMasked: maskSecret(appKey) });
 }
};

export default node;
