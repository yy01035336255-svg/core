/* الأتمتة — تكامل فوري (Fawry) مصر: إنشاء عملية دفع + استعلام حالة
 التوقيع SHA-256 بيتحسب داخل العقدة من مفتاح الأمان، والمفتاح عمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var PROD = 'https://www.atfawry.com';
var TEST = 'https://atfawry.fawrystaging.com';

async function sha256Hex(text) {
 var c = (typeof crypto !== 'undefined' && crypto && crypto.subtle) ? crypto : null;
 if (!c) return { error: 'التشفير مش متاح في البيئة دي — شغّل العقدة عن طريق المحرك.' };
 try {
 var bytes = new TextEncoder().encode(String(text));
 var buf = await c.subtle.digest('SHA-256', bytes);
 var arr = new Uint8Array(buf);
 var hex = '';
 for (var i = 0; i < arr.length; i++) hex += ('0' + arr[i].toString(16)).slice(-2);
 return { hex: hex };
 } catch (e) {
 return { error: 'مش قادر أحسب التوقيع: ' + (e && e.message ? e.message : 'خطأ') };
 }
}

function fawryHint(status, body) {
 var code = (body && (body.statusCode || body.code)) || '';
 var map = {
 '200': 'العملية نجحت.',
 '400': 'البيانات ناقصة أو التوقيع غلط — راجع merchantCode ومفتاح الأمان.',
 '401': 'مفتاح الأمان غلط — راجع إعدادات فوري.',
 '404': 'العملية مش موجودة — راجع رقم المرجع.',
 '500': 'خطأ عند فوري — جرّب بعد شوية.'
 };
 if (map[String(code)]) return map[String(code)];
 if (status === 401) return 'مفتاح الأمان غلط — راجع إعدادات فوري في اللوحة.';
 if (status === 404) return 'العملية مش موجودة — راجع رقم المرجع (merchantRefNum).';
 if (status === 429) return 'طلبات كتير على فوري — استنى شوية.';
 return (body && (body.statusDescription || body.message)) ? ('فوري: ' + (body.statusDescription || body.message)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لفوري من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'fawry',
 group: 'بيانات',
 name: 'فوري — دفع مصري',
 icon: '🏧',
 color: '#f9a11b',
 description: 'ينشئ عملية دفع فوري (كاش/كارت) ويستعلم عن حالتها برقم المرجع.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'charge',
 options: [
 { value: 'charge', label: 'إنشاء عملية دفع' },
 { value: 'status', label: 'استعلام حالة' }
 ] },
 { key: 'sandbox', label: 'بيئة تجريبية (Staging)', type: 'boolean', required: false, default: true },
 { key: 'merchantKey', label: 'اسم مفتاح رقم التاجر', type: 'text', required: false, default: 'fawryMerchantCode' },
 { key: 'securityKey', label: 'اسم مفتاح الأمان', type: 'text', required: false, default: 'fawrySecurityKey' },
 { key: 'merchantRefNum', label: 'رقم المرجع', type: 'text', required: true, default: '',
 help: 'رقم فريد لكل عملية — ممكن تستخدم {{input.orderId}} أو أي قيمة من العقدة اللي قبلها.' },
 { key: 'customerName', label: 'اسم العميل', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'charge' } },
 { key: 'customerMobile', label: 'موبايل العميل', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'charge' } },
 { key: 'customerEmail', label: 'بريد العميل', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'charge' } },
 { key: 'amount', label: 'المبلغ (بالجنيه)', type: 'number', required: true, default: 0, showIf: { field: 'mode', equals: 'charge' } },
 { key: 'description', label: 'وصف العملية', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'charge' } },
 { key: 'itemId', label: 'معرّف الصنف', type: 'text', required: false, default: 'item-1', showIf: { field: 'mode', equals: 'charge' } },
 { key: 'paymentExpiry', label: 'صلاحية الدفع (ساعات)', type: 'number', required: false, default: 48, showIf: { field: 'mode', equals: 'charge' } },
 { key: 'signatureOrder', label: 'ترتيب حقول التوقيع', type: 'text', required: false, default: 'merchantCode,merchantRefNum,customerMobile,customerEmail,amount,currencyCode',
 help: 'الحقول اللي تتلزق ورا بعض قبل مفتاح الأمان لحساب SHA-256 — راجع توثيق فوري لو عندك ترتيب مختلف.' },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'فوري';
 if (p.mode === 'status') return 'حالة ' + (p.merchantRefNum || '');
 return 'دفع ' + Number(p.amount || 0) + ' جنيه';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var mKey = p.merchantKey || 'fawryMerchantCode';
 var sKey = p.securityKey || 'fawrySecurityKey';
 var merchant = secrets[mKey] || '';
 var security = secrets[sKey] || '';
 if (!merchant || !security) {
 return fail('مفاتيح فوري ناقصة — ضيف رقم التاجر ومفتاح الأمان من إعدادات اللوحة (اسم المفتاح: ' + mKey + ' و ' + sKey + ')');
 }
 var timeoutMs = Number(p.timeoutMs) || 25000;
 var base = p.sandbox ? TEST : PROD;
 var ref = template(p.merchantRefNum, scope).trim();
 if (!ref) return fail('رقم المرجع (merchantRefNum) مطلوب');
 var mode = p.mode || 'charge';

 if (mode === 'status') {
 var stSig = await sha256Hex(merchant + ref + security);
 if (stSig.error) return fail(stSig.error);
 var sres = await httpCall(ctx, { url: base + '/ECommerceWeb/Fawry/payments/status/v2?merchantCode=' + encodeURIComponent(merchant)
 + '&merchantRefNum=' + encodeURIComponent(ref) + '&signature=' + stSig.hex, method: 'GET', timeoutMs: timeoutMs,
 headers: { Accept: 'application/json' } });
 if (sres.error) return fail(netError(sres.error, secrets));
 var sbody = parseJson(sres.text).value;
 if (!sres.ok) return fail(scrub('فوري رفض الطلب: ' + (fawryHint(sres.status, sbody) || ('HTTP ' + sres.status)), secrets), { status: sres.status });
 return ok({ merchantRefNum: ref, status: sbody.paymentStatus || sbody.orderStatus || null,
 amount: sbody.paymentAmount != null ? sbody.paymentAmount : null,
 fawryRefNumber: sbody.fawryRefNumber || null, paymentMethod: sbody.paymentMethod || null,
 merchantMasked: maskSecret(merchant) });
 }

 var amount = Number(template(p.amount, scope));
 if (!isFinite(amount) || amount <= 0) return fail('المبلغ لازم يكون رقم أكبر من صفر');
 var cur = 'EGP';
 var mobile = template(p.customerMobile, scope).trim();
 var email = template(p.customerEmail, scope).trim() || 'customer@example.com';
 var name = template(p.customerName, scope).trim();
 if (!name) return fail('اسم العميل مطلوب');
 if (!mobile) return fail('موبايل العميل مطلوب');

 var values = { merchantCode: merchant, merchantRefNum: ref, customerMobile: mobile,
 customerEmail: email, amount: amount.toFixed(2), currencyCode: cur };
 var order = String(p.signatureOrder || 'merchantCode,merchantRefNum,customerMobile,customerEmail,amount,currencyCode')
 .split(',').map(function (s) { return s.trim(); }).filter(Boolean);
 var raw = '';
 order.forEach(function (k) { raw += (values[k] != null ? values[k] : ''); });
 var sig = await sha256Hex(raw + security);
 if (sig.error) return fail(sig.error);

 var payload = {
 merchantCode: merchant, merchantRefNum: ref, customerName: name, customerMobile: mobile,
 customerEmail: email, amount: amount, currencyCode: cur,
 chargeItems: [{ itemId: template(p.itemId, scope).trim() || 'item-1',
 description: template(p.description, scope).trim() || 'Payment',
 price: amount, quantity: 1 }],
 paymentExpiry: Date.now() + (Number(p.paymentExpiry) || 48) * 3600 * 1000,
 signature: sig.hex
 };

 var res = await httpCall(ctx, { url: base + '/ECommerceWeb/Fawry/payments/charge', method: 'POST', timeoutMs: timeoutMs,
 headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(payload) });
 if (res.error) return fail(netError(res.error, secrets));
 var body = parseJson(res.text).value;
 var code = body && (body.statusCode != null ? body.statusCode : body.code);
 if (!res.ok || (code != null && String(code) !== '200')) {
 return fail(scrub('فوري رفض العملية: ' + (fawryHint(res.status, body) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }
 return ok({ merchantRefNum: ref, fawryRefNumber: (body && body.referenceNumber) || null,
 paymentUrl: (body && body.nextAction && body.nextAction.redirectUrl) || null,
 status: (body && body.statusDescription) || null, amount: amount, currency: cur,
 environment: p.sandbox ? 'staging' : 'live', merchantMasked: maskSecret(merchant) });
 }
};

export default node;
