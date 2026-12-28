/* الأتمتة — تكامل Stripe (عميل / بحث عن عملاء / فاتورة / دفعة / اشتراك / استرجاع)
 المفتاح السري من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.stripe.com/v1/';

/* تحويل كائن متداخل لصيغة Stripe: a[b][0][c]=v */
function flatten(obj, prefix, out) {
 out = out || {};
 Object.keys(obj || {}).forEach(function (k) {
 var v = obj[k];
 if (v === undefined || v === null || v === '') return;
 var name = prefix ? prefix + '[' + k + ']' : k;
 if (v && typeof v === 'object' && !Array.isArray(v)) { flatten(v, name, out); return; }
 out[name] = String(v);
 });
 return out;
}

function toMinor(v, minor) {
 var n = Number(v);
 if (!isFinite(n) || n <= 0) return null;
 return Math.round(minor ? n : n * 100);
}

function stripeHint(status, body) {
 var e = (body && body.error) || {};
 var code = e.code || e.decline_code || '';
 var map = {
 card_declined: 'الكارت اترفض — المستخدم لازم يجرب كارت تاني.',
 expired_card: 'الكارت منتهي الصلاحية.',
 incorrect_cvc: 'كود الأمان (CVC) غلط.',
 insufficient_funds: 'الرصيد مش كافي على الكارت.',
 processing_error: 'خطأ مؤقت عند Stripe — جرّب تاني بعد شوية.',
 resource_missing: 'المعرّف اللي بعته مش موجود عند Stripe — راجع customerId أو priceId.',
 parameter_missing: 'فيه حقل مطلوب ناقص — راجع بيانات العقدة.',
 parameter_invalid_empty: 'فيه حقل مطلوب فاضي.',
 amount_too_small: 'المبلغ أصغر من الحد الأدنى لـ Stripe.',
 api_key_expired: 'المفتاح انتهى — اعمل مفتاح جديد من لوحة Stripe.',
 rate_limit: 'طلبات كتير على Stripe — استنى شوية.'
 };
 if (map[code]) return map[code];
 if (status === 401) return 'مفتاح Stripe غلط أو انتهى — راجع المفتاح في إعدادات المنصة.';
 if (status === 403) return 'المفتاح مش معاه صلاحية على العملية دي — راجع صلاحيات المفتاح.';
 if (status === 429) return 'تجاوزت حد طلبات Stripe — جرّب بعد شوية.';
 return e.message ? ('Stripe: ' + e.message) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Stripe من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'stripe',
 group: 'بيانات',
 name: 'Stripe — مدفوعات',
 icon: '💳',
 color: '#635bff',
 description: 'ينشئ عميل، يدوّر عن عملاء، يعمل فاتورة، دفعة، اشتراك، أو استرجاع على Stripe.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'customer',
 options: [
 { value: 'customer', label: 'إنشاء عميل' },
 { value: 'customer-list', label: 'بحث عن عملاء' },
 { value: 'invoice', label: 'إنشاء فاتورة' },
 { value: 'payment', label: 'دفعة (Payment Intent)' },
 { value: 'subscription', label: 'اشتراك' },
 { value: 'refund', label: 'استرجاع' }
 ] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'stripeKey',
 help: 'المفتاح السري sk_live_ أو sk_test_ — بيتحفظ في إعدادات المنصة.' },
 { key: 'email', label: 'بريد العميل', type: 'text', required: false, default: '',
 placeholder: 'customer@mail.com', showIf: { field: 'mode', in: ['customer', 'customer-list'] } },
 { key: 'name', label: 'اسم العميل', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'customer' } },
 { key: 'customerId', label: 'معرّف العميل', type: 'text', required: true, default: '',
 placeholder: 'cus_...', showIf: { field: 'mode', in: ['invoice', 'payment', 'subscription'] } },
 { key: 'amount', label: 'المبلغ', type: 'number', required: true, default: 0,
 showIf: { field: 'mode', in: ['payment', 'refund'] },
 help: 'بالعملة كاملة (١٠٠ = ١٠٠ جنيه/دولار).' },
 { key: 'minorUnits', label: 'المبلغ بأصغر وحدة (سنت/قرش)', type: 'boolean', required: false, default: false,
 showIf: { field: 'mode', in: ['payment', 'refund'] } },
 { key: 'currency', label: 'العملة', type: 'text', required: true, default: 'usd',
 showIf: { field: 'mode', in: ['payment', 'refund'] }, help: 'كود من ٣ حروف: usd / eur / egp.' },
 { key: 'priceId', label: 'معرّف السعر (Price)', type: 'text', required: true, default: '',
 placeholder: 'price_...', showIf: { field: 'mode', equals: 'subscription' } },
 { key: 'paymentIntentId', label: 'معرّف الدفعة', type: 'text', required: true, default: '',
 placeholder: 'pi_...', showIf: { field: 'mode', equals: 'refund' } },
 { key: 'description', label: 'الوصف', type: 'text', required: false, default: '',
 help: 'بيظهر في لوحة Stripe وفي الفاتورة.' },
 { key: 'limit', label: 'أقصى عدد نتائج', type: 'number', required: false, default: 10,
 showIf: { field: 'mode', equals: 'customer-list' } },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Stripe';
 if (p.mode === 'customer') return 'عميل جديد';
 if (p.mode === 'customer-list') return 'بحث عن عملاء';
 if (p.mode === 'invoice') return 'فاتورة';
 if (p.mode === 'subscription') return 'اشتراك';
 if (p.mode === 'refund') return 'استرجاع';
 return 'دفعة ' + String(p.currency || 'usd').toUpperCase();
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'stripeKey';
 var key = secrets[keyName] || '';
 if (!key) return fail('مفتاح Stripe مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var mode = p.mode || 'customer';
 var method = 'POST';
 var path = 'customers';
 var form = {};
 var query = {};
 var timeoutMs = Number(p.timeoutMs) || 25000;

 if (mode === 'customer') {
 var email = template(p.email, scope).trim();
 if (!email) return fail('بريد العميل مطلوب لإنشاء عميل Stripe');
 form = { email: email, name: template(p.name, scope).trim(), description: template(p.description, scope).trim() };
 } else if (mode === 'customer-list') {
 method = 'GET';
 query = { limit: String(Number(p.limit) || 10) };
 var q = template(p.email, scope).trim();
 if (q) query.email = q;
 } else if (mode === 'invoice') {
 path = 'invoices';
 var cust = template(p.customerId, scope).trim();
 if (!cust) return fail('معرّف العميل مطلوب لعمل فاتورة');
 form = { customer: cust, auto_advance: 'true', collection_method: 'send_invoice', days_until_due: '7',
 description: template(p.description, scope).trim() };
 } else if (mode === 'payment') {
 path = 'payment_intents';
 var amt = toMinor(template(p.amount, scope), !!p.minorUnits);
 if (!amt) return fail('المبلغ لازم يكون رقم أكبر من صفر');
 var cur = (template(p.currency, scope).trim() || 'usd').toLowerCase();
 if (cur.length !== 3) return fail('كود العملة لازم ٣ حروف (مثال: usd)');
 form = { amount: String(amt), currency: cur, customer: template(p.customerId, scope).trim(),
 description: template(p.description, scope).trim(),
 automatic_payment_methods: { enabled: 'true' } };
 } else if (mode === 'subscription') {
 path = 'subscriptions';
 var price = template(p.priceId, scope).trim();
 if (!price) return fail('معرّف السعر (priceId) مطلوب للاشتراك');
 form = { customer: template(p.customerId, scope).trim(), items: { 0: { price: price } } };
 } else if (mode === 'refund') {
 path = 'refunds';
 var pi = template(p.paymentIntentId, scope).trim();
 if (!pi) return fail('معرّف الدفعة (payment_intent) مطلوب للاسترجاع');
 form = { payment_intent: pi };
 var ramt = toMinor(template(p.amount, scope), !!p.minorUnits);
 if (ramt) form.amount = String(ramt);
 } else {
 return fail('عملية غير معروفة: ' + mode);
 }

 var url = API + path;
 if (method === 'GET') {
 var qs = new URLSearchParams(query).toString();
 if (qs) url += '?' + qs;
 }
 var body = method === 'GET' ? undefined : new URLSearchParams(flatten(form)).toString();

 var res = await httpCall(ctx, { url: url, method: method, timeoutMs: timeoutMs,
 headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/x-www-form-urlencoded' }, body: body });
 if (res.error) return fail(netError(res.error, secrets));

 var parsed = parseJson(res.text);
 var data = parsed.value;
 if (!res.ok) {
 var hint = stripeHint(res.status, data);
 var msg = (data && data.error && data.error.message) || ('HTTP ' + res.status);
 return fail(scrub('Stripe رفض الطلب: ' + msg + (hint ? ' — ' + hint : ''), secrets), { status: res.status });
 }
 if (data && data.error) return fail(scrub(stripeHint(res.status, data) || ('Stripe: ' + data.error.message), secrets));

 if (mode === 'customer') {
 return ok({ id: data.id, email: data.email || null, name: data.name || null,
 created: data.created || null, livemode: !!data.livemode, keyMasked: maskSecret(key) });
 }
 if (mode === 'customer-list') {
 var list = (data && data.data) || [];
 return ok({ count: list.length, hasMore: !!(data && data.has_more),
 customers: list.map(function (c) { return { id: c.id, email: c.email || null, name: c.name || null, created: c.created || null }; }),
 keyMasked: maskSecret(key) });
 }
 if (mode === 'invoice') {
 var fin = await httpCall(ctx, { url: API + 'invoices/' + data.id + '/finalize', method: 'POST', timeoutMs: timeoutMs,
 headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/x-www-form-urlencoded' }, body: '' });
 var fbody = parseJson(fin.text).value;
 if (fin.ok && fbody && fbody.id) data = fbody;
 return ok({ id: data.id, status: data.status || null, amountDue: data.amount_due != null ? data.amount_due : null,
 currency: data.currency || null, hostedInvoiceUrl: data.hosted_invoice_url || null,
 invoicePdf: data.invoice_pdf || null, customer: data.customer || null, keyMasked: maskSecret(key) });
 }
 if (mode === 'payment') {
 return ok({ id: data.id, status: data.status || null, amount: data.amount || null,
 currency: data.currency || null, clientSecret: data.client_secret || null,
 customer: data.customer || null, keyMasked: maskSecret(key) });
 }
 if (mode === 'subscription') {
 return ok({ id: data.id, status: data.status || null, customer: data.customer || null,
 currentPeriodEnd: data.current_period_end || null, cancelAtPeriodEnd: !!data.cancel_at_period_end,
 keyMasked: maskSecret(key) });
 }
 return ok({ id: data.id, status: data.status || null, amount: data.amount || null,
 currency: data.currency || null, paymentIntent: data.payment_intent || null, keyMasked: maskSecret(key) });
 }
};

export default node;
