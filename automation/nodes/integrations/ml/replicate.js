/* الأتمتة — Replicate: تشغيل موديلات جاهزة
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.replicate.com/v1/';

function rpHint(status, body) {
 var msg = (body && (body.detail || body.title)) || '';
 if (status === 401) return 'توكن Replicate غلط أو انتهى — راجع المفتاح في إعدادات المنصة.';
 if (status === 402) return 'رصيد Replicate خلص — اشحن الحساب.';
 if (status === 404) return 'الموديل أو النسخة مش موجودة — راجع اسم الموديل أو الـ version.';
 if (status === 422) return 'Replicate رفض المدخلات: ' + String(msg).slice(0, 200);
 if (status === 429) return 'تجاوزت حد الطلبات — استنى شوية.';
 return msg ? ('Replicate: ' + String(msg).slice(0, 240)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Replicate من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'replicate',
 group: 'ذكاء اصطناعي',
 name: 'Replicate — تشغيل موديل',
 icon: '🧪',
 color: 'var(--ink, #1c1c1c)',
 description: 'يشغّل أي موديل على Replicate (صور، صوت، فيديو) ويرجّع الناتج بعد ما يخلص.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'الناتج' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'replicateToken',
 help: 'المفتاح بيبدأ بـ r8_...' },
 { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'black-forest-labs/flux-schnell',
 help: 'owner/model — مثال: black-forest-labs/flux-schnell' },
 { key: 'version', label: 'النسخة (اختياري)', type: 'text', required: false, default: '',
 help: 'لو الموديل قديم ومحتاج version hash، حطه هنا.' },
 { key: 'input', label: 'المدخلات', type: 'code', required: true, default: '{"prompt":"{{input}}"}',
 help: 'JSON — مفاتيح كل موديل مختلفة، راجع صفحة الموديل.' },
 { key: 'maxWaitMs', label: 'أقصى وقت انتظار (مللي ثانية)', type: 'number', required: false, default: 120000 },
 { key: 'timeoutMs', label: 'مهلة كل طلب (مللي ثانية)', type: 'number', required: false, default: 30000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Replicate';
 return String(p.model || '').split('/').pop() || 'موديل';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'replicateToken';
 var key = secrets[keyName] || '';
 if (!key) return fail('توكن Replicate مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var model = String(p.model || '').trim();
 if (model.indexOf('/') < 0) return fail('اسم الموديل لازم يكون بالشكل owner/model');
 var inputRaw = template(p.input, scope);
 var parsed = parseJson(String(inputRaw || '{}'));
 if (!parsed.ok) return fail('المدخلات لازم تكون JSON صالح: ' + parsed.error);
 var inputs = parsed.value || {};

 var headers = { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Prefer: 'wait' };
 var url, body;
 var version = String(p.version || '').trim();
 if (version) {
 url = API + 'predictions';
 body = JSON.stringify({ version: version, input: inputs });
 } else {
 url = API + 'models/' + model + '/predictions';
 body = JSON.stringify({ input: inputs });
 }

 var res = await httpCall(ctx, { url: url, method: 'POST', headers: headers, body: body, timeoutMs: Number(p.timeoutMs) || 30000 });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('Replicate رفض الطلب: ' + (rpHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var maxWait = Number(p.maxWaitMs) || 120000;
 var started = Date.now();
 var pred = data;
 while (pred && (pred.status === 'starting' || pred.status === 'processing') && (Date.now() - started) < maxWait) {
 await new Promise(function (r) { setTimeout(r, 2000); });
 var poll = await httpCall(ctx, { url: API + 'predictions/' + pred.id, method: 'GET',
 headers: { Authorization: 'Bearer ' + key }, timeoutMs: Number(p.timeoutMs) || 30000 });
 if (poll.error) return fail(netError(poll.error, secrets));
 var pd = parseJson(poll.text).value;
 if (!poll.ok) return fail(scrub('Replicate رفض الطلب: ' + (rpHint(poll.status, pd) || ('HTTP ' + poll.status)), secrets));
 pred = pd;
 }

 if (!pred) return fail('Replicate رجّع رد فاضي');
 if (pred.status === 'failed' || pred.status === 'canceled') {
 return fail(scrub('Replicate فشل التشغيل: ' + (pred.error || pred.status), secrets), { id: pred.id, status: pred.status });
 }
 if (pred.status === 'starting' || pred.status === 'processing') {
 return ok({ id: pred.id, status: pred.status, pending: true, output: null,
 message: 'الموديل لسه شغال — تقدر تتابع بالـ id بعدين.', keyMasked: maskSecret(key) });
 }
 var output = pred.output;
 var urls = Array.isArray(output) ? output : (typeof output === 'string' ? [output] : []);
 return ok({ id: pred.id, status: pred.status, output: output, urls: urls,
 seconds: pred.metrics && pred.metrics.predict_time != null ? pred.metrics.predict_time : null,
 model: model, keyMasked: maskSecret(key) });
 }
};

export default node;
