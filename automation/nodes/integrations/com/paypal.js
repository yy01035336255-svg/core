/* الأتمتة — تكامل PayPal (إنشاء طلب / تحصيل / حالة طلب / استرجاع)
 المفتاحان (Client ID + Secret) من ctx.secrets وعمرهم ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var LIVE = 'https://api-m.paypal.com';
var SANDBOX = 'https://api-m.sandbox.paypal.com';

function b64(s) {
 try { if (typeof btoa === 'function') return btoa(s); } catch (e) { /* ignore */ }
 try { return btoa(unescape(encodeURIComponent(s))); } catch (e2) { return ''; }
}

function paypalHint(status, body) {
 var name = (body && (body.name || (body.details && body.details[0] && body.details[0].issue))) || '';
 var map = {
 INVALID_CLIENT: 'Client ID أو السر غلط — راجع مفاتيح PayPal في إعدادات اللوحة.',
 invalid_client: 'Client ID أو السر غلط — راجع مفاتيح PayPal في إعدادات اللوحة.',
 INSTRUMENT_DECLINED: 'وسيلة الدفع اترفضت عند PayPal.',
 PAYER_ACTION_REQUIRED: 'العميل لازم يكمّل الدفع من صفحة PayPal.',
 ORDER_NOT_APPROVED: 'الطلب لسه ما اتوافقش عليه — العميل لازم يوافق الأول.',
 UNPROCESSABLE_ENTITY: 'البيانات ناقصة أو غير صحيحة — راجع الحقول.',
 RESOURCE_NOT_FOUND: 'الطلب أو الدفعة مش موجودة — راجع المعرّف.',
 PERMISSION_DENIED: 'صلاحيات التطبيق مش كافية للعملية دي.'
 };
 if (map[name]) return map[name];
 if (status === 401) return 'مفاتيح PayPal مرفوضة — راجعها في إعدادات اللوحة.';
 if (status === 403) return 'التطبيق مش معاه صلاحية على العملية دي.';
 if (status === 429) return 'طلبات كتير على PayPal — جرّب بعد شوية.';
 return (body && body.message) ? ('PayPal: ' + body.message) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ PayPal من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

async function getToken(ctx, base, id, secret, timeoutMs) {
 var res = await httpCall(ctx, { url: base + '/v1/oauth2/token', method: 'POST', timeoutMs: timeoutMs,
 headers: { Authorization: 'Basic ' + b64(id + ':' + secret), 'Content-Type': 'application/x-www-form-urlencoded' },
 body: 'grant_type=client_credentials' });
 if (res.error) return { error: netError(res.error, { paypalSecret: secret }) };
 var body = parseJson(res.text).value;
 if (!res.ok || !body || !body.access_token) {
 return { error: scrub('PayPal رفض تسجيل الدخول: ' + ((body && (paypalHint(res.status, body) || body.error_description)) || ('HTTP ' + res.status)), { paypalSecret: secret }) };
 }
 return { token: body.access_token };
}

var node = {
 id: 'paypal',
 group: 'بيانات',
 name: 'PayPal — مدفوعات',
 icon: '🅿️',
 color: '#003087',
 description: 'ينشئ طلب PayPal، يحصّل، يجيب حالة طلب، أو يعمل استرجاع.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'order',
 options: [
 { value: 'order', label: 'إنشاء طلب' },
 { value: 'capture', label: 'تحصيل طلب' },
 { value: 'get', label: 'حالة طلب' },
 { value: 'refund', label: 'استرجاع' },
 { value: 'test', label: 'اختبار المفاتيح' }
 ] },
 { key: 'sandbox', label: 'بيئة تجريبية (Sandbox)', type: 'boolean', required: false, default: false },
 { key: 'clientKey', label: 'اسم مفتاح Client ID', type: 'text', required: false, default: 'paypalClientId' },
 { key: 'secretKey', label: 'اسم مفتاح السر', type: 'text', required: false, default: 'paypalSecret' },
 { key: 'currency', label: 'العملة', type: 'text', required: true, default: 'USD',
 showIf: { field: 'mode', equals: 'order' }, help: 'كود ISO من ٣ حروف.' },
 { key: 'amount', label: 'المبلغ', type: 'number', required: true, default: 0,
 showIf: { field: 'mode', equals: 'order' }, help: 'مثال: 25.50' },
 { key: 'description', label: 'الوصف', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'order' } },
 { key: 'orderId', label: 'معرّف الطلب', type: 'text', required: true, default: '',
 placeholder: '5O190127TN364715T', showIf: { field: 'mode', in: ['capture', 'get'] } },
 { key: 'captureId', label: 'معرّف التحصيل', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'refund' }, help: 'capture id اللي رجع من عملية التحصيل.' },
 { key: 'refundAmount', label: 'مبلغ الاسترجاع (اختياري)', type: 'number', required: false, default: 0,
 showIf: { field: 'mode', equals: 'refund' }, help: 'سيبه صفر لاسترجاع كامل.' },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'PayPal';
 if (p.mode === 'order') return 'طلب ' + Number(p.amount || 0) + ' ' + String(p.currency || 'USD');
 if (p.mode === 'capture') return 'تحصيل طلب';
 if (p.mode === 'refund') return 'استرجاع';
 if (p.mode === 'test') return 'اختبار المفاتيح';
 return 'حالة طلب';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var idKey = p.clientKey || 'paypalClientId';
 var secKey = p.secretKey || 'paypalSecret';
 var clientId = secrets[idKey] || '';
 var secret = secrets[secKey] || '';
 if (!clientId || !secret) {
 return fail('مفاتيح PayPal ناقصة — ضيف Client ID والسر من إعدادات اللوحة (اسم المفتاح: ' + idKey + ' و ' + secKey + ')');
 }
 var timeoutMs = Number(p.timeoutMs) || 25000;
 var base = p.sandbox ? SANDBOX : LIVE;
 var mode = p.mode || 'order';

 var tok = await getToken(ctx, base, clientId, secret, timeoutMs);
 if (tok.error) return fail(tok.error);
 var token = tok.token;
 var headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };

 if (mode === 'test') {
 return ok({ connected: true, environment: p.sandbox ? 'sandbox' : 'live', clientMasked: maskSecret(clientId) });
 }

 var url, method = 'GET', body;
 if (mode === 'order') {
 var amount = Number(template(p.amount, scope));
 if (!isFinite(amount) || amount <= 0) return fail('المبلغ لازم يكون رقم أكبر من صفر');
 var cur = (template(p.currency, scope).trim() || 'USD').toUpperCase();
 if (cur.length !== 3) return fail('كود العملة لازم ٣ حروف (مثال: USD)');
 url = base + '/v2/checkout/orders';
 method = 'POST';
 body = JSON.stringify({ intent: 'CAPTURE', purchase_units: [{
 amount: { currency_code: cur, value: amount.toFixed(2) },
 description: template(p.description, scope).trim() || undefined
 }] });
 } else if (mode === 'capture') {
 var oid = template(p.orderId, scope).trim();
 if (!oid) return fail('معرّف الطلب مطلوب للتحصيل');
 url = base + '/v2/checkout/orders/' + encodeURIComponent(oid) + '/capture';
 method = 'POST';
 body = '{}';
 } else if (mode === 'get') {
 var gid = template(p.orderId, scope).trim();
 if (!gid) return fail('معرّف الطلب مطلوب');
 url = base + '/v2/checkout/orders/' + encodeURIComponent(gid);
 } else if (mode === 'refund') {
 var cid = template(p.captureId, scope).trim();
 if (!cid) return fail('معرّف التحصيل (capture id) مطلوب للاسترجاع');
 url = base + '/v2/payments/captures/' + encodeURIComponent(cid) + '/refund';
 method = 'POST';
 var ramt = Number(template(p.refundAmount, scope));
 body = (isFinite(ramt) && ramt > 0)
 ? JSON.stringify({ amount: { value: ramt.toFixed(2), currency_code: (template(p.currency, scope).trim() || 'USD').toUpperCase() } })
 : '{}';
 } else {
 return fail('عملية غير معروفة: ' + mode);
 }

 var res = await httpCall(ctx, { url: url, method: method, headers: headers, body: body, timeoutMs: timeoutMs });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 var hint = paypalHint(res.status, data);
 return fail(scrub('PayPal رفض الطلب: ' + (hint || (data && data.message) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var links = (data && data.links) || [];
 var approve = null;
 links.forEach(function (l) { if (l && (l.rel === 'approve' || l.rel === 'payer-action')) approve = l.href; });
 return ok({
 id: data.id || null, status: data.status || null, approveUrl: approve,
 amount: (data.purchase_units && data.purchase_units[0] && data.purchase_units[0].amount) || null,
 payer: (data.payer && (data.payer.email_address || data.payer.payer_id)) || null,
 mode: mode, environment: p.sandbox ? 'sandbox' : 'live', clientMasked: maskSecret(clientId)
 });
 }
};

export default node;
