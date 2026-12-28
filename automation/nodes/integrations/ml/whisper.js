/* الأتمتة — Whisper (OpenAI): تفريغ صوت لنص
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.openai.com/v1/audio/transcriptions';

function whHint(status, body) {
 var code = (body && body.error && (body.error.code || body.error.type)) || '';
 var msg = (body && body.error && body.error.message) || '';
 var map = {
 invalid_api_key: 'مفتاح OpenAI غلط — راجع المفتاح في إعدادات اللوحة.',
 insufficient_quota: 'رصيد OpenAI خلص — اشحن الحساب.',
 rate_limit_exceeded: 'تجاوزت حد الطلبات — استنى شوية.'
 };
 if (map[code]) return map[code];
 if (status === 400 && /format|file/i.test(msg)) return 'ملف الصوت غير مدعوم أو كبير — استخدم mp3/m4a/wav أقل من ٢٥ ميجا.';
 if (status === 401) return 'مفتاح OpenAI مرفوض — راجع المفتاح في إعدادات اللوحة.';
 if (status === 429) return 'تجاوزت حد الطلبات — استنى شوية.';
 return msg ? ('Whisper: ' + String(msg).slice(0, 240)) : null;
}

var node = {
 id: 'whisper',
 group: 'ذكاء اصطناعي',
 name: 'Whisper — تفريغ صوت',
 icon: '🎧',
 color: '#10a37f',
 description: 'ينزّل ملف صوت من رابط ويفرّغه لنص بـ Whisper، مع إمكانية الترجمة للإنجليزي.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'النص' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'openaiKey' },
 { key: 'audioUrl', label: 'رابط ملف الصوت', type: 'text', required: true, default: '',
 placeholder: 'https://example.com/voice.mp3', help: 'لازم يكون رابط مباشر للملف (mp3 / m4a / wav / ogg).' },
 { key: 'model', label: 'الموديل', type: 'select', required: true, default: 'whisper-1',
 options: [{ value: 'whisper-1', label: 'whisper-1' }, { value: 'gpt-4o-transcribe', label: 'gpt-4o-transcribe (أدق)' }] },
 { key: 'language', label: 'اللغة', type: 'text', required: false, default: 'ar',
 help: 'كود اللغة (ar / en) — سيبه فاضي للكشف التلقائي.' },
 { key: 'translate', label: 'ترجمة للإنجليزي', type: 'boolean', required: false, default: false },
 { key: 'prompt', label: 'كلمات مساعدة (اختياري)', type: 'text', required: false, default: '',
 help: 'أسماء أو مصطلحات بتتكرر عشان يتعرف عليها أحسن.' },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 120000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Whisper';
 return p.translate ? 'تفريغ + ترجمة' : 'تفريغ ' + (p.language || 'تلقائي');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'openaiKey';
 var key = secrets[keyName] || '';
 if (!key) return fail('مفتاح OpenAI مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');

 var url = template(p.audioUrl, scope).trim();
 if (!/^https?:\/\//i.test(url)) return fail('رابط الصوت غلط — لازم يبدأ بـ https://');

 var doFetch = (ctx && typeof ctx.http === 'function') ? ctx.http : (typeof fetch === 'function' ? fetch : null);
 if (!doFetch) return fail('طلب الشبكة غير متاح في بيئة التشغيل');
 if (typeof FormData !== 'function' || typeof Blob !== 'function') return fail('رفع الملفات مش متاح في البيئة دي — شغّل العقدة عن طريق المحرك.');

 var timeoutMs = Number(p.timeoutMs) || 120000;
 var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
 var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs) : null;

 var audioRes;
 try {
 audioRes = await doFetch(url, { method: 'GET', signal: ctrl ? ctrl.signal : undefined });
 } catch (e) {
 if (timer) clearTimeout(timer);
 return fail('مش قادر أنزّل ملف الصوت: ' + (e && e.message ? e.message : 'خطأ شبكة'));
 }
 if (!audioRes.ok) {
 if (timer) clearTimeout(timer);
 return fail('رابط الصوت رجّع HTTP ' + audioRes.status + ' — تأكد إن الرابط مباشر ومتاح');
 }
 var buf = await audioRes.arrayBuffer();
 if (!buf || buf.byteLength === 0) {
 if (timer) clearTimeout(timer);
 return fail('ملف الصوت فاضي');
 }
 if (buf.byteLength > 25 * 1024 * 1024) {
 if (timer) clearTimeout(timer);
 return fail('ملف الصوت أكبر من ٢٥ ميجا — Whisper بيرفض الأحجام دي، قسّمه الأول');
 }

 var type = audioRes.headers && typeof audioRes.headers.get === 'function' ? (audioRes.headers.get('content-type') || 'audio/mpeg') : 'audio/mpeg';
 var ext = /wav/.test(type) ? 'wav' : (/ogg/.test(type) ? 'ogg' : (/mp4|m4a/.test(type) ? 'm4a' : 'mp3'));
 var fd = new FormData();
 fd.append('file', new Blob([buf], { type: type }), 'audio.' + ext);
 fd.append('model', p.model || 'whisper-1');
 if (p.language) fd.append('language', String(p.language).trim());
 if (p.prompt) fd.append('prompt', template(p.prompt, scope));
 if (p.translate) fd.append('response_format', 'json');

 var endpoint = p.translate ? 'https://api.openai.com/v1/audio/translations' : API;
 var res;
 try {
 res = await doFetch(endpoint, { method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: fd });
 } catch (e) {
 if (timer) clearTimeout(timer);
 return fail(scrub('مش قادر أوصل لـ Whisper: ' + (e && e.message ? e.message : 'خطأ شبكة'), secrets));
 }
 var text = await res.text();
 if (timer) clearTimeout(timer);
 var body = parseJson(text).value;
 if (!res.ok) {
 return fail(scrub('Whisper رفض الطلب: ' + (whHint(res.status, body) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var out = (body && body.text) || (typeof body === 'string' ? body : '');
 return ok({ text: out, model: p.model || 'whisper-1', language: (body && body.language) || p.language || null,
 translated: !!p.translate, audioBytes: buf.byteLength, keyMasked: maskSecret(key) });
 }
};

export default node;
