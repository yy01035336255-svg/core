/* الأتمتة — Google Gemini: توليد نص
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';

function gmHint(status, body) {
 var msg = (body && body.error && body.error.message) || '';
 var st = (body && body.error && body.error.status) || '';
 if (status === 400 && /API key/i.test(msg)) return 'مفتاح Gemini غلط أو ناقص — راجع المفتاح في إعدادات المنصة.';
 if (status === 403) return 'المفتاح مش معاه صلاحية على الموديل ده، أو الـ API مش مفعّل في المشروع.';
 if (status === 404) return 'اسم الموديل مش موجود — راجع اسم الموديل.';
 if (status === 429) return 'تجاوزت حد الطلبات (الحصة المجانية) — استنى شوية.';
 if (st === 'RESOURCE_EXHAUSTED') return 'الحصة خلصت — استنى أو فعّل خطة مدفوعة.';
 return msg ? ('Gemini: ' + String(msg).slice(0, 240)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Gemini من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'gemini',
 group: 'ذكاء اصطناعي',
 name: 'Gemini — جوجل',
 icon: '✨',
 color: '#4285f4',
 description: 'يسأل موديل Gemini ويرجّع الرد كنص، مع تعليمات نظام ورد JSON اختياري.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'الرد' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'geminiKey',
 help: 'من Google AI Studio.' },
 { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'gemini-2.0-flash',
 help: 'gemini-2.0-flash / gemini-2.5-pro / gemini-1.5-flash' },
 { key: 'system', label: 'تعليمات النظام', type: 'code', required: false, default: 'أنت مساعد مختصر ودقيق، بترد بالعربي.' },
 { key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' },
 { key: 'temperature', label: 'درجة الإبداع', type: 'number', required: false, default: 0.7 },
 { key: 'maxTokens', label: 'أقصى طول للرد', type: 'number', required: false, default: 800 },
 { key: 'jsonMode', label: 'الرد JSON', type: 'boolean', required: false, default: false },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 60000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Gemini';
 return String(p.model || 'gemini-2.0-flash');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'geminiKey';
 var key = secrets[keyName] || '';
 if (!key) return fail('مفتاح Gemini مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var prompt = template(p.prompt, scope);
 if (!String(prompt || '').trim()) return fail('الرسالة فاضية — اكتب المطلوب أو وصّل عقدة قبلها');
 var model = String(p.model || 'gemini-2.0-flash').trim().replace(/^models\//, '');
 var payload = { contents: [{ role: 'user', parts: [{ text: prompt }] }],
 generationConfig: { temperature: Number(p.temperature) >= 0 ? Number(p.temperature) : 0.7,
 maxOutputTokens: Number(p.maxTokens) || 800 } };
 var sys = template(p.system, scope);
 if (String(sys || '').trim()) payload.systemInstruction = { parts: [{ text: sys }] };
 if (p.jsonMode) payload.generationConfig.responseMimeType = 'application/json';

 var url = BASE + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(key);
 var res = await httpCall(ctx, { url: url, method: 'POST', timeoutMs: Number(p.timeoutMs) || 60000,
 headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('Gemini رفض الطلب: ' + (gmHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var cand = (data.candidates && data.candidates[0]) || {};
 var parts = (cand.content && cand.content.parts) || [];
 var text = '';
 parts.forEach(function (x) { if (x && x.text) text += x.text; });
 var out = { text: text, model: data.modelVersion || model, finishReason: cand.finishReason || null,
 tokens: (data.usageMetadata && data.usageMetadata.totalTokenCount) || null, keyMasked: maskSecret(key) };
 if (p.jsonMode) {
 var parsed = parseJson(text);
 out.json = parsed.ok ? parsed.value : null;
 if (!parsed.ok) out.jsonError = 'الرد مش JSON صالح — جرّب تقلل الطلب.';
 }
 return ok(out);
 }
};

export default node;
