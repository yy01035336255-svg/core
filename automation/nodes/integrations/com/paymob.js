/* الأتمتة — تكامل Paymob (مصر): توكن، إنشاء طلب، مفتاح دفع، رابط iframe، حالة عملية
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://accept.paymob.com/api/';

function paymobHint(status, body) {
 var msg = (body && (body.message || body.detail || body.error)) || '';
 if (typeof msg === 'object') { try { msg = JSON.stringify(msg); } catch (e) { msg = ''; } }
 if (status === 401) return 'مفتاح Paymob غلط أو انتهى — راجع الـ API key في لوحة Paymob.';
 if (status === 404) return 'العملية مش موجودة — راجع المعرّف.';
 if (status === 422 || status === 400) return 'Paymob رفض البيانات: ' + String(msg || '').slice(0, 200);
 if (status === 429) return 'طلبات كتير على Paymob — استنى شوية.';
 return msg ? ('Paymob: ' + String(msg).slice(0, 200)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Paymob من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

async function authToken(ctx, apiKey, timeoutMs) {
 var res = await httpCall(ctx, { url: API + 'auth/tokens', method: 'POST', timeoutMs: timeoutMs,
 headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ api_key: apiKey }) });
 if (res.error) return { error: netError(res.error, { paymobKey: apiKey }) };
 var body = parseJson(res.text).value;
 if (!res.ok || !body || !body.token) {
 return { error: scrub('Paymob رفض المفتاح: ' + ((body && (paymobHint(res.status, body) || body.message)) || ('HTTP ' + res.status)), { paymobKey: apiKey }) };
 }
 return { token: body.token };
}

var node = {
 id: 'paymob',
 group: 'بيانات',
 name: 'Paymob — دفع مصري',
 icon: '🇪🇬',
 color: '#00c2a8',
 description: 'يعمل توكن، ينشئ طلب ومفتاح دفع، ويطلع رابط صفحة الدفع من Paymob.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم مفتاح API في الإعدادات', type: 'text', required: false, default: 'paymobKey',
 help: 'API Key من Paymob Dashboard > Settings > Account Info.' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'checkout',
 options: [
 { value: 'test', label: 'اختبار المفتاح' },
 { value: 'checkout', label: 'إنشاء طلب + رابط دفع' },
 { value: 'order', label: 'طلب فقط' },
 { value: 'transaction', label: 'حالة عملية' }
 ] },
 { key: 'amount', label: 'المبلغ (بالجنيه)', type: 'number', required: true, default: 0,
 showIf: { field: 'mode', in: ['checkout', 'order'] }, help: '١٠٠ = ١٠٠ جنيه.' },
 { key: 'currency', label: 'العملة', type: 'text', required: false, default: 'EGP',
 showIf: { field: 'mode', in: ['checkout', 'order'] } },
 { key: 'integrationId', label: 'معرّف التكامل (Integration ID)', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'checkout' }, help: 'من Paymob > Developers > Payment Integrations.' },
 { key: 'iframeId', label: 'معرّف الـ iframe', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'checkout' }, help: 'لو موجود بيطلع رابط صفحة دفع جاهز.' },
 { key: 'firstName', label: 'اسم العميل', type: 'text', required: false, default: 'Customer' },
 { key: 'lastName', label: 'اسم العائلة', type: 'text', required: false, default: 'Client' },
 { key: 'email', label: 'بريد العميل', type: 'text', required: false, default: 'customer@example.com' },
 { key: 'phone', label: 'تليفون العميل', type: 'text', required: false, default: '+201000000000' },
 { key: 'transactionId', label: 'معرّف العملية', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'transaction' } },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Paymob';
 if (p.mode === 'checkout') return 'دفع ' + Number(p.amount || 0) + ' ' + (p.currency || 'EGP');
 if (p.mode === 'order') return 'طلب جديد';
 if (p.mode === 'transaction') return 'حالة عملية';
 return 'اختبار المفتاح';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'paymobKey';
 var apiKey = secrets[keyName] || '';
 if (!apiKey) return fail('مفتاح Paymob مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var timeoutMs = Number(p.timeoutMs) || 25000;
 var mode = p.mode || 'checkout';

 var auth = await authToken(ctx, apiKey, timeoutMs);
 if (auth.error) return fail(auth.error);
 if (mode === 'test') return ok({ connected: true, keyMasked: maskSecret(apiKey) });

 if (mode === 'transaction') {
 var tid = template(p.transactionId, scope).trim();
 if (!tid) return fail('معرّف العملية مطلوب');
 var tr = await httpCall(ctx, { url: API + 'acceptance/transactions/' + encodeURIComponent(tid), method: 'GET',
 headers: { Authorization: 'Bearer ' + auth.token }, timeoutMs: timeoutMs });
 if (tr.error) return fail(netError(tr.error, secrets));
 var tdata = parseJson(tr.text).value;
 if (!tr.ok) return fail(scrub('Paymob رفض الطلب: ' + (paymobHint(tr.status, tdata) || ('HTTP ' + tr.status)), secrets), { status: tr.status });
 return ok({ id: tdata.id || tid, success: !!tdata.success, pending: !!tdata.pending,
 amountCents: tdata.amount_cents != null ? tdata.amount_cents : null, currency: tdata.currency || null,
 orderId: (tdata.order && tdata.order.id) || null, sourceType: tdata.source_data && tdata.source_data.type || null,
 keyMasked: maskSecret(apiKey) });
 }

 var cents = Math.round(Number(template(p.amount, scope)) * 100);
 if (!isFinite(cents) || cents <= 0) return fail('المبلغ لازم يكون رقم أكبر من صفر');
 var currency = (template(p.currency, scope).trim() || 'EGP').toUpperCase();

 var ord = await httpCall(ctx, { url: API + 'ecommerce/orders', method: 'POST', timeoutMs: timeoutMs,
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ auth_token: auth.token, delivery_needed: false, amount_cents: cents,
 currency: currency, items: [] }) });
 if (ord.error) return fail(netError(ord.error, secrets));
 var orderBody = parseJson(ord.text).value;
 if (!ord.ok || !orderBody || !orderBody.id) {
 return fail(scrub('Paymob رفض إنشاء الطلب: ' + (paymobHint(ord.status, orderBody) || ('HTTP ' + ord.status)), secrets), { status: ord.status });
 }
 if (mode === 'order') {
 return ok({ orderId: orderBody.id, amountCents: cents, currency: currency, keyMasked: maskSecret(apiKey) });
 }

 var integ = template(p.integrationId, scope).trim();
 if (!integ) return fail('معرّف التكامل (Integration ID) مطلوب لعمل مفتاح دفع');
 var keyRes = await httpCall(ctx, { url: API + 'acceptance/payment_keys', method: 'POST', timeoutMs: timeoutMs,
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ auth_token: auth.token, amount_cents: cents, expiration: 3600,
 order_id: orderBody.id, currency: currency, integration_id: Number(integ) || integ,
 billing_data: { first_name: template(p.firstName, scope).trim() || 'Customer',
 last_name: template(p.lastName, scope).trim() || 'Client',
 email: template(p.email, scope).trim() || 'customer@example.com',
 phone_number: template(p.phone, scope).trim() || '+201000000000',
 country: 'EG', city: 'NA', street: 'NA', building: 'NA', floor: 'NA', apartment: 'NA', state: 'NA' } }) });
 if (keyRes.error) return fail(netError(keyRes.error, secrets));
 var keyBody = parseJson(keyRes.text).value;
 if (!keyRes.ok || !keyBody || !keyBody.token) {
 return fail(scrub('Paymob رفض إنشاء مفتاح الدفع: ' + (paymobHint(keyRes.status, keyBody) || ('HTTP ' + keyRes.status)), secrets), { status: keyRes.status });
 }

 var iframe = template(p.iframeId, scope).trim();
 var payUrl = iframe ? (API + 'acceptance/iframes/' + encodeURIComponent(iframe) + '?payment_token=' + encodeURIComponent(keyBody.token)) : null;
 return ok({ orderId: orderBody.id, paymentToken: keyBody.token, paymentUrl: payUrl,
 amountCents: cents, currency: currency, integrationId: integ, keyMasked: maskSecret(apiKey) });
 }
};

export default node;
