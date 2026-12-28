/* الأتمتة — OpenAI: تحويل نص لمتجه (Embeddings)
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.openai.com/v1/embeddings';

function oaHint(status, body) {
 var code = (body && body.error && (body.error.code || body.error.type)) || '';
 var msg = (body && body.error && body.error.message) || '';
 var map = {
 invalid_api_key: 'مفتاح OpenAI غلط — راجع المفتاح في إعدادات المنصة.',
 insufficient_quota: 'رصيد OpenAI خلص — اشحن الحساب.',
 rate_limit_exceeded: 'تجاوزت حد الطلبات — استنى شوية.',
 context_length_exceeded: 'النص أطول من مساحة الموديل — قصّره.'
 };
 if (map[code]) return map[code];
 if (status === 401) return 'مفتاح OpenAI مرفوض — راجع المفتاح في إعدادات المنصة.';
 if (status === 429) return 'تجاوزت حد الطلبات أو الرصيد — استنى شوية.';
 return msg ? ('OpenAI: ' + String(msg).slice(0, 240)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ OpenAI من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'openai-embed',
 group: 'ذكاء اصطناعي',
 name: 'OpenAI — متجهات (Embeddings)',
 icon: '🧭',
 color: '#10a37f',
 description: 'يحوّل نص أو قائمة نصوص لمتجهات رقمية للبحث الدلالي وقواعد المتجهات.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'متجه' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'openaiKey' },
 { key: 'model', label: 'الموديل', type: 'select', required: true, default: 'text-embedding-3-small',
 options: [
 { value: 'text-embedding-3-small', label: '3-small (أرخص وأسرع)' },
 { value: 'text-embedding-3-large', label: '3-large (أدق)' }
 ] },
 { key: 'input', label: 'النص', type: 'code', required: true, default: '{{input}}',
 help: 'نص واحد، أو مصفوفة JSON من نصوص.' },
 { key: 'dimensions', label: 'أبعاد المتجه', type: 'number', required: false, default: 0,
 help: 'صفر = الأبعاد الافتراضية للموديل.' },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 60000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Embeddings';
 return String(p.model || 'text-embedding-3-small').replace('text-embedding-', '');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'openaiKey';
 var key = secrets[keyName] || '';
 if (!key) return fail('مفتاح OpenAI مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var raw = template(p.input, scope);
 var parsed = parseJson(String(raw || ''));
 var input = (parsed.ok && Array.isArray(parsed.value)) ? parsed.value : raw;
 if (!input || (typeof input === 'string' && !input.trim())) return fail('النص فاضي — اكتب النص أو وصّل عقدة قبلها');

 var payload = { model: p.model || 'text-embedding-3-small', input: input };
 if (Number(p.dimensions) > 0) payload.dimensions = Number(p.dimensions);

 var res = await httpCall(ctx, { url: API, method: 'POST', timeoutMs: Number(p.timeoutMs) || 60000,
 headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('OpenAI رفض الطلب: ' + (oaHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var items = (data.data || []).map(function (x) { return x.embedding || []; });
 var first = items[0] || [];
 return ok({ count: items.length, dimensions: first.length, vector: first, vectors: items.length > 1 ? items : undefined,
 model: data.model || payload.model, tokens: (data.usage && data.usage.total_tokens) || null, keyMasked: maskSecret(key) });
 }
};

export default node;
