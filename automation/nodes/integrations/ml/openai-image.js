/* الأتمتة — OpenAI: توليد صور
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.openai.com/v1/images/generations';

function oaHint(status, body) {
 var code = (body && body.error && (body.error.code || body.error.type)) || '';
 var msg = (body && body.error && body.error.message) || '';
 var map = {
 invalid_api_key: 'مفتاح OpenAI غلط — راجع المفتاح في إعدادات اللوحة.',
 insufficient_quota: 'رصيد OpenAI خلص — اشحن الحساب.',
 rate_limit_exceeded: 'تجاوزت حد الطلبات — استنى شوية.',
 billing_hard_limit_reached: 'وصلت لحد الفاتورة في حساب OpenAI.',
 content_policy_violation: 'الوصف اترفض بسبب سياسة المحتوى — غيّر كلمات الوصف.'
 };
 if (map[code]) return map[code];
 if (status === 401) return 'مفتاح OpenAI مرفوض — راجع المفتاح في إعدادات اللوحة.';
 if (status === 400 && /safety|policy/i.test(msg)) return 'الوصف اترفض بسبب سياسة المحتوى — غيّر كلمات الوصف.';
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
 id: 'openai-image',
 group: 'ذكاء اصطناعي',
 name: 'OpenAI — توليد صورة',
 icon: '🎨',
 color: '#10a37f',
 description: 'يولّد صورة من وصف نصي بموديلات OpenAI ويرجّع رابط أو base64.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'الصورة' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'openaiKey' },
 { key: 'model', label: 'الموديل', type: 'select', required: true, default: 'gpt-image-1',
 options: [
 { value: 'gpt-image-1', label: 'gpt-image-1 (الأحدث)' },
 { value: 'dall-e-3', label: 'DALL·E 3' }
 ] },
 { key: 'prompt', label: 'وصف الصورة', type: 'code', required: true, default: '{{input}}',
 help: 'اكتب تفاصيل الشكل والأسلوب والإضاءة.' },
 { key: 'size', label: 'المقاس', type: 'select', required: true, default: '1024x1024',
 options: [
 { value: '1024x1024', label: 'مربع 1024×1024' },
 { value: '1024x1536', label: 'طولي 1024×1536' },
 { value: '1536x1024', label: 'عريض 1536×1024' },
 { value: '1792x1024', label: 'عريض 1792×1024 (DALL·E 3)' },
 { value: '1024x1792', label: 'طولي 1024×1792 (DALL·E 3)' }
 ] },
 { key: 'quality', label: 'الجودة', type: 'select', required: false, default: 'auto',
 options: [{ value: 'auto', label: 'تلقائي' }, { value: 'high', label: 'عالية' }, { value: 'medium', label: 'متوسطة' }, { value: 'low', label: 'منخفضة' }] },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 120000 }
 ],

 subtitle: function (p) {
 if (!p) return 'توليد صورة';
 return String(p.model || 'gpt-image-1') + ' · ' + (p.size || '1024x1024');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'openaiKey';
 var key = secrets[keyName] || '';
 if (!key) return fail('مفتاح OpenAI مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');

 var prompt = template(p.prompt, scope);
 if (!String(prompt || '').trim()) return fail('وصف الصورة فاضي — اكتب وصف واضح');
 var model = p.model || 'gpt-image-1';
 var payload = { model: model, prompt: prompt, size: p.size || '1024x1024', n: 1 };
 if (model === 'gpt-image-1') payload.quality = p.quality || 'auto';
 else payload.quality = (p.quality === 'high' ? 'hd' : 'standard');

 var res = await httpCall(ctx, { url: API, method: 'POST', timeoutMs: Number(p.timeoutMs) || 120000,
 headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('OpenAI رفض الطلب: ' + (oaHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var item = (data.data && data.data[0]) || {};
 var b64 = item.b64_json || null;
 return ok({ model: model, size: payload.size, url: item.url || null,
 imageBase64: b64, dataUrl: b64 ? ('data:image/png;base64,' + b64) : null,
 revisedPrompt: item.revised_prompt || null, keyMasked: maskSecret(key) });
 }
};

export default node;
