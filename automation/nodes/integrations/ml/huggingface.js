/* الأتمتة — HuggingFace Inference: توليد نص / تصنيف
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var BASE = 'https://api-inference.huggingface.co/models/';

function hfHint(status, body) {
 var msg = (body && (body.error || body.message)) || '';
 if (typeof msg === 'object') { try { msg = msg.message || JSON.stringify(msg); } catch (e) { msg = ''; } }
 if (status === 401) return 'توكن HuggingFace غلط — راجع المفتاح في إعدادات المنصة.';
 if (status === 403) return 'الموديل محتاج موافقة أو صلاحية مش موجودة في التوكن.';
 if (status === 404) return 'الموديل مش موجود — راجع اسم الموديل على huggingface.co.';
 if (status === 503) return 'الموديل بيحمّل دلوقتي على سيرفرات HuggingFace — جرّب تاني بعد شوية.';
 if (status === 429) return 'تجاوزت حد الطلبات المجاني — استنى شوية.';
 return msg ? ('HuggingFace: ' + String(msg).slice(0, 240)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ HuggingFace من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'huggingface',
 group: 'ذكاء اصطناعي',
 name: 'HuggingFace — موديلات',
 icon: '🤗',
 color: '#111111',
 description: 'يشغّل موديل من HuggingFace Inference: توليد نص، تصنيف، أو استخراج متجهات.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'النتيجة' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'hfToken',
 help: 'توكن بيبدأ بـ hf_...' },
 { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'meta-llama/Llama-3.1-8B-Instruct',
 help: 'اسم الموديل زي ما هو على HuggingFace.' },
 { key: 'task', label: 'نوع المهمة', type: 'select', required: true, default: 'text-generation',
 options: [
 { value: 'text-generation', label: 'توليد نص' },
 { value: 'text-classification', label: 'تصنيف نص' },
 { value: 'feature-extraction', label: 'متجهات (embeddings)' },
 { value: 'summarization', label: 'تلخيص' }
 ] },
 { key: 'input', label: 'النص', type: 'code', required: true, default: '{{input}}' },
 { key: 'maxTokens', label: 'أقصى طول للرد', type: 'number', required: false, default: 300,
 showIf: { field: 'task', in: ['text-generation', 'summarization'] } },
 { key: 'temperature', label: 'درجة الإبداع', type: 'number', required: false, default: 0.7,
 showIf: { field: 'task', in: ['text-generation', 'summarization'] } },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 90000 }
 ],

 subtitle: function (p) {
 if (!p) return 'HuggingFace';
 return String(p.model || '').split('/').pop() || 'موديل';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'hfToken';
 var key = secrets[keyName] || '';
 if (!key) return fail('توكن HuggingFace مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var model = String(p.model || '').trim();
 if (!model || model.indexOf('/') < 0) return fail('اسم الموديل لازم يكون بالشكل owner/model');
 var input = template(p.input, scope);
 if (!String(input || '').trim()) return fail('النص فاضي — اكتب المطلوب أو وصّل عقدة قبلها');

 var task = p.task || 'text-generation';
 var payload = { inputs: input };
 if (task === 'text-generation' || task === 'summarization') {
 payload.parameters = { max_new_tokens: Number(p.maxTokens) || 300,
 temperature: Number(p.temperature) >= 0 ? Number(p.temperature) : 0.7, return_full_text: false };
 }
 if (task === 'feature-extraction') payload.options = { wait_for_model: true };

 var res = await httpCall(ctx, { url: BASE + model, method: 'POST', timeoutMs: Number(p.timeoutMs) || 90000,
 headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'x-wait-for-model': 'true' },
 body: JSON.stringify(payload) });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('HuggingFace رفض الطلب: ' + (hfHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 if (task === 'text-generation' || task === 'summarization') {
 var first = Array.isArray(data) ? data[0] : data;
 var text = (first && (first.generated_text != null ? first.generated_text : first.summary_text)) || '';
 return ok({ text: text, model: model, task: task, keyMasked: maskSecret(key) });
 }
 if (task === 'text-classification') {
 var list = Array.isArray(data) ? data : [data];
 return ok({ count: list.length, labels: list.map(function (x) { return { label: x.label, score: x.score }; }),
 model: model, task: task, keyMasked: maskSecret(key) });
 }
 var vec = Array.isArray(data) ? data : (data && data[0]) || [];
 if (Array.isArray(vec) && Array.isArray(vec[0])) vec = vec[0];
 return ok({ dimensions: Array.isArray(vec) ? vec.length : 0, vector: vec, model: model, task: task, keyMasked: maskSecret(key) });
 }
};

export default node;
