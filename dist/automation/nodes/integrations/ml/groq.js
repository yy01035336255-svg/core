/* الأتمتة — Groq: محادثة سريعة (متوافق مع OpenAI)
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.groq.com/openai/v1/chat/completions';

function gqHint(status, body) {
 var code = (body && body.error && (body.error.code || body.error.type)) || '';
 var msg = (body && body.error && body.error.message) || '';
 var map = {
 invalid_api_key: 'مفتاح Groq غلط — راجع المفتاح في إعدادات المنصة.',
 rate_limit_exceeded: 'تجاوزت حد طلبات Groq — استنى شوية.',
 model_not_found: 'اسم الموديل مش موجود عند Groq — راجع الاسم.',
 context_length_exceeded: 'النص أطول من مساحة الموديل.'
 };
 if (map[code]) return map[code];
 if (status === 401) return 'مفتاح Groq مرفوض — راجع المفتاح في إعدادات المنصة.';
 if (status === 429) return 'تجاوزت حد طلبات Groq — استنى شوية.';
 return msg ? ('Groq: ' + String(msg).slice(0, 240)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Groq من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'groq',
 group: 'ذكاء اصطناعي',
 name: 'Groq — رد سريع',
 icon: '⚡',
 color: '#f55036',
 description: 'يسأل موديلات Groq السريعة (Llama وغيرها) ويرجّع الرد كنص.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'الرد' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'groqKey',
 help: 'المفتاح بيبدأ بـ gsk_...' },
 { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'llama-3.3-70b-versatile',
 help: 'llama-3.3-70b-versatile / llama-3.1-8b-instant / mixtral-8x7b-32768' },
 { key: 'system', label: 'تعليمات النظام', type: 'code', required: false, default: 'أنت مساعد مختصر ودقيق، بترد بالعربي.' },
 { key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' },
 { key: 'temperature', label: 'درجة الإبداع', type: 'number', required: false, default: 0.7 },
 { key: 'maxTokens', label: 'أقصى طول للرد', type: 'number', required: false, default: 800 },
 { key: 'jsonMode', label: 'الرد JSON', type: 'boolean', required: false, default: false },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 45000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Groq';
 return String(p.model || 'llama-3.3-70b-versatile');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'groqKey';
 var key = secrets[keyName] || '';
 if (!key) return fail('مفتاح Groq مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var prompt = template(p.prompt, scope);
 if (!String(prompt || '').trim()) return fail('الرسالة فاضية — اكتب المطلوب أو وصّل عقدة قبلها');
 var messages = [];
 var sys = template(p.system, scope);
 if (String(sys || '').trim()) messages.push({ role: 'system', content: sys });
 messages.push({ role: 'user', content: prompt });

 var payload = { model: String(p.model || 'llama-3.3-70b-versatile').trim(), messages: messages,
 temperature: Number(p.temperature) >= 0 ? Number(p.temperature) : 0.7,
 max_tokens: Number(p.maxTokens) || 800 };
 if (p.jsonMode) payload.response_format = { type: 'json_object' };

 var res = await httpCall(ctx, { url: API, method: 'POST', timeoutMs: Number(p.timeoutMs) || 45000,
 headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('Groq رفض الطلب: ' + (gqHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var choice = (data.choices && data.choices[0]) || {};
 var text = (choice.message && choice.message.content) || '';
 var out = { text: text, model: data.model || payload.model, finishReason: choice.finish_reason || null,
 tokens: (data.usage && data.usage.total_tokens) || null, keyMasked: maskSecret(key) };
 if (p.jsonMode) {
 var parsed = parseJson(text);
 out.json = parsed.ok ? parsed.value : null;
 if (!parsed.ok) out.jsonError = 'الرد مش JSON صالح — جرّب تقلل الطلب.';
 }
 return ok(out);
 }
};

export default node;
