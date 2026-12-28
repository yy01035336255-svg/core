/* الأتمتة — OpenAI: محادثة (Chat Completions)
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.openai.com/v1/chat/completions';

function oaHint(status, body) {
 var code = (body && body.error && (body.error.code || body.error.type)) || '';
 var msg = (body && body.error && body.error.message) || '';
 var map = {
 invalid_api_key: 'مفتاح OpenAI غلط — راجع المفتاح في إعدادات المنصة.',
 insufficient_quota: 'رصيد OpenAI خلص — اشحن الحساب أو استخدم مفتاح تاني.',
 rate_limit_exceeded: 'تجاوزت حد الطلبات — استنى شوية وجرّب تاني.',
 context_length_exceeded: 'النص أطول من مساحة الموديل — قصّر الرسالة أو غيّر الموديل.',
 model_not_found: 'اسم الموديل مش موجود — راجع اسم الموديل.',
 server_error: 'خطأ مؤقت عند OpenAI — جرّب تاني.'
 };
 if (map[code]) return map[code];
 if (status === 401) return 'مفتاح OpenAI مرفوض — راجع المفتاح في إعدادات المنصة.';
 if (status === 402) return 'رصيد OpenAI خلص — اشحن الحساب.';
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
 id: 'openai-chat',
 group: 'ذكاء اصطناعي',
 name: 'OpenAI — محادثة',
 icon: '🤖',
 color: '#10a37f',
 description: 'يسأل موديل OpenAI (GPT) ويرجّع الرد كنص، مع تعليمات نظام ورد JSON لو حبيت.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'الرد' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'openaiKey',
 help: 'المفتاح بيبدأ بـ sk-...' },
 { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'gpt-4o-mini',
 help: 'gpt-4o-mini / gpt-4o / gpt-4.1 ...' },
 { key: 'system', label: 'تعليمات النظام', type: 'code', required: false, default: 'أنت مساعد مختصر ودقيق، بترد بالعربي.',
 help: 'بتحدد شخصية الموديل وقواعد الرد.' },
 { key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}',
 help: 'تقدر تستخدم {{input}} أو {{input.field}}.' },
 { key: 'temperature', label: 'درجة الإبداع', type: 'number', required: false, default: 0.7, help: 'من 0 (دقيق) لـ 2 (إبداعي).' },
 { key: 'maxTokens', label: 'أقصى طول للرد', type: 'number', required: false, default: 800 },
 { key: 'jsonMode', label: 'الرد JSON', type: 'boolean', required: false, default: false,
 help: 'بيجبر الموديل يرجّع JSON صالح.' },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 60000 }
 ],

 subtitle: function (p) {
 if (!p) return 'OpenAI';
 return String(p.model || 'gpt-4o-mini');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'openaiKey';
 var key = secrets[keyName] || '';
 if (!key) return fail('مفتاح OpenAI مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var prompt = template(p.prompt, scope);
 if (!String(prompt || '').trim()) return fail('الرسالة فاضية — اكتب المطلوب أو وصّل عقدة قبلها');
 var messages = [];
 var sys = template(p.system, scope);
 if (String(sys || '').trim()) messages.push({ role: 'system', content: sys });
 messages.push({ role: 'user', content: prompt });

 var payload = { model: String(p.model || 'gpt-4o-mini').trim(), messages: messages,
 temperature: Number(p.temperature) >= 0 ? Number(p.temperature) : 0.7,
 max_tokens: Number(p.maxTokens) || 800 };
 if (p.jsonMode) payload.response_format = { type: 'json_object' };

 var res = await httpCall(ctx, { url: API, method: 'POST', timeoutMs: Number(p.timeoutMs) || 60000,
 headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('OpenAI رفض الطلب: ' + (oaHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var choice = (data.choices && data.choices[0]) || {};
 var text = (choice.message && choice.message.content) || '';
 var out = { text: text, model: data.model || payload.model, finishReason: choice.finish_reason || null,
 tokens: (data.usage && data.usage.total_tokens) || null, keyMasked: maskSecret(key) };
 if (p.jsonMode) {
 var parsed = parseJson(text);
 out.json = parsed.ok ? parsed.value : null;
 if (!parsed.ok) out.jsonError = 'الرد مش JSON صالح — جرّب تقلل الطلب أو تغيّر الموديل.';
 }
 return ok(out);
 }
};

export default node;
