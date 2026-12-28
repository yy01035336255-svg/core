/* الأتمتة — تكامل Gumroad (منتجات / مبيعات / تحقق من ترخيص)
 توكن Gumroad من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.gumroad.com/v2/';

function gumHint(status, body) {
 if (status === 401) return 'توكن Gumroad غلط أو انتهى — اعمل واحد جديد من Gumroad Settings > Advanced.';
 if (status === 404) return 'المنتج أو المسار مش موجود — راجع معرّف المنتج.';
 if (status === 429) return 'طلبات كتير على Gumroad — استنى شوية.';
 if (body && body.message) return 'Gumroad: ' + body.message;
 return null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Gumroad من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'gumroad',
 group: 'بيانات',
 name: 'Gumroad — بيع رقمي',
 icon: '🎁',
 color: '#ff90e8',
 description: 'يقرأ المنتجات والمبيعات، ويتحقق من ترخيص منتج على Gumroad.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'gumroadToken',
 help: 'Access token من إعدادات Gumroad.' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'products',
 options: [
 { value: 'products', label: 'قراءة المنتجات' },
 { value: 'product-get', label: 'منتج واحد' },
 { value: 'sales', label: 'قراءة المبيعات' },
 { value: 'license', label: 'التحقق من ترخيص' }
 ] },
 { key: 'productId', label: 'معرّف المنتج', type: 'text', required: false, default: '',
 showIf: { field: 'mode', in: ['product-get', 'sales', 'license'] } },
 { key: 'licenseKey', label: 'مفتاح الترخيص', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'license' } },
 { key: 'incrementUses', label: 'زوّد عدّاد الاستخدام', type: 'boolean', required: false, default: false,
 showIf: { field: 'mode', equals: 'license' } },
 { key: 'email', label: 'بريد المشتري', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'sales' } },
 { key: 'after', label: 'من تاريخ (YYYY-MM-DD)', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'sales' } },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Gumroad';
 if (p.mode === 'sales') return 'المبيعات';
 if (p.mode === 'license') return 'تحقق ترخيص';
 if (p.mode === 'product-get') return 'منتج';
 return 'المنتجات';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'gumroadToken';
 var token = secrets[keyName] || '';
 if (!token) return fail('توكن Gumroad مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var mode = p.mode || 'products';
 var url = API;
 var method = 'GET';
 var body;

 if (mode === 'products') url += 'products';
 else if (mode === 'product-get') {
 var pid = template(p.productId, scope).trim();
 if (!pid) return fail('معرّف المنتج مطلوب');
 url += 'products/' + encodeURIComponent(pid);
 } else if (mode === 'sales') {
 url += 'sales';
 var q = [];
 var pid2 = template(p.productId, scope).trim();
 var email = template(p.email, scope).trim();
 var after = template(p.after, scope).trim();
 if (pid2) q.push('product_id=' + encodeURIComponent(pid2));
 if (email) q.push('email=' + encodeURIComponent(email));
 if (after) q.push('after=' + encodeURIComponent(after));
 if (q.length) url += '?' + q.join('&');
 } else if (mode === 'license') {
 var pid3 = template(p.productId, scope).trim();
 var lic = template(p.licenseKey, scope).trim();
 if (!pid3) return fail('معرّف المنتج مطلوب للتحقق من الترخيص');
 if (!lic) return fail('مفتاح الترخيص مطلوب');
 url += 'licenses/verify';
 method = 'POST';
 body = JSON.stringify({ product_id: pid3, license_key: lic,
 increment_uses_count: p.incrementUses ? 'true' : 'false' });
 } else return fail('عملية غير معروفة: ' + mode);

 var res = await httpCall(ctx, { url: url, method: method, timeoutMs: Number(p.timeoutMs) || 25000,
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' }, body: body });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok || (data && data.success === false)) {
 return fail(scrub('Gumroad رفض الطلب: ' + (gumHint(res.status, data) || (data && data.message) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 if (mode === 'products') {
 var list = (data && data.products) || [];
 return ok({ count: list.length, products: list.map(function (x) {
 return { id: x.id, name: x.name, price: x.price != null ? x.price : null, currency: x.currency || null,
 published: !!x.published, salesCount: x.sales_count != null ? x.sales_count : null, shortUrl: x.short_url || null };
 }), keyMasked: maskSecret(token) });
 }
 if (mode === 'product-get') {
 var pr = data.product || data;
 return ok({ id: pr.id, name: pr.name, price: pr.price != null ? pr.price : null, currency: pr.currency || null,
 description: pr.description || null, published: !!pr.published, shortUrl: pr.short_url || null, keyMasked: maskSecret(token) });
 }
 if (mode === 'sales') {
 var sales = (data && data.sales) || [];
 return ok({ count: sales.length, sales: sales.map(function (s) {
 return { id: s.id, email: s.email || null, productName: s.product_name || null,
 price: s.price != null ? s.price : null, currency: s.currency || null,
 refunded: !!s.refunded, createdAt: s.created_at || null };
 }), keyMasked: maskSecret(token) });
 }
 var purchase = (data && data.purchase) || {};
 return ok({ valid: true, licenseKey: (data && data.license_key && data.license_key.key) || template(p.licenseKey, scope),
 productId: purchase.product_id || null, email: purchase.email || null,
 refunded: !!purchase.refunded, chargebacked: !!purchase.chargebacked, keyMasked: maskSecret(token) });
 }
};

export default node;
