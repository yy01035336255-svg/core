/* الأتمتة — Anthropic: محادثة (Claude)
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.anthropic.com/v1/messages';

function anHint(status, body) {
 var type = (body && body.error && body.error.type) || '';
 var msg = (body && body.error && body.error.message) || '';
 var map = {
 authentication_error: 'مفتاح Anthropic غلط — راجع المفتاح في إعدادات اللوحة.',
 permission_error: 'المفتاح مش معاه صلاحية على الموديل ده.',
 rate_limit_error: 'تجاوزت حد الطلبات — استنى شوية.',
 overloaded_error: 'سيرفرات Anthropic مضغوطة — جرّب تاني بعد شوية.',
 invalid_request_error: 'الطلب غير صحيح — راجع الموديل وعدد التوكنز.',
 not_found_error: 'الموديل مش موجود — راجع اسم الموديل.'
 };
 if (map[type]) return map[type];
 if (status === 401) return 'مفتاح Anthropic مرفوض — راجع المفتاح في إعدادات اللوحة.';
 if (status === 429) return 'تجاوزت حد الطلبات — استنى شوية.';
 if (status === 529) return 'سيرفرات Anthropic مضغوطة — جرّب تاني بعد شوية.';
 return msg ? ('Anthropic: ' + String(msg).slice(0, 240)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Anthropic من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'anthropic',
 group: 'ذكاء اصطناعي',
 name: 'Anthropic — محادثة Claude',
 icon: '🧠',
 color: '#d97757',
 description: 'يسأل موديل Claude ويرجّع الرد كنص مع تعليمات نظام.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'الرد' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'anthropicKey',
 help: 'المفتاح بيبدأ بـ sk-ant-...' },
 { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'claude-sonnet-4-5',
 help: 'claude-sonnet-4-5 / claude-opus-4-1 / claude-haiku-4-5' },
 { key: 'system', label: 'تعليمات النظام', type: 'code', required: false, default: 'أنت مساعد مختصر ودقيق، بترد بالعربي.' },
 { key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' },
 { key: 'maxTokens', label: 'أقصى طول للرد', type: 'number', required: true, default: 1024 },
 { key: 'temperature', label: 'درجة الإبداع', type: 'number', required: false, default: 0.7 },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 60000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Claude';
 return String(p.model || 'claude-sonnet-4-5');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'anthropicKey';
 var key = secrets[keyName] || '';
 if (!key) return fail('مفتاح Anthropic مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');

 var prompt = template(p.prompt, scope);
 if (!String(prompt || '').trim()) return fail('الرسالة فاضية — اكتب المطلوب أو وصّل عقدة قبلها');
 var payload = { model: String(p.model || 'claude-sonnet-4-5').trim(),
 max_tokens: Number(p.maxTokens) || 1024,
 temperature: Number(p.temperature) >= 0 ? Number(p.temperature) : 0.7,
 messages: [{ role: 'user', content: prompt }] };
 var sys = template(p.system, scope);
 if (String(sys || '').trim()) payload.system = sys;

 var res = await httpCall(ctx, { url: API, method: 'POST', timeoutMs: Number(p.timeoutMs) || 60000,
 headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
 body: JSON.stringify(payload) });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('Anthropic رفض الطلب: ' + (anHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var text = '';
 (data.content || []).forEach(function (c) { if (c && c.type === 'text') text += c.text || ''; });
 return ok({ text: text, model: data.model || payload.model, stopReason: data.stop_reason || null,
 tokensIn: (data.usage && data.usage.input_tokens) || null,
 tokensOut: (data.usage && data.usage.output_tokens) || null, keyMasked: maskSecret(key) });
 }
};

export default node;
