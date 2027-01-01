/* الأتمتة — ElevenLabs: تحويل نص لصوت
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.elevenlabs.io/v1/';

function elHint(status, body) {
 var msg = (body && (body.detail && (body.detail.message || body.detail)) || body.message) || '';
 if (typeof msg === 'object') { try { msg = msg.message || JSON.stringify(msg); } catch (e) { msg = ''; } }
 if (status === 401) return 'مفتاح ElevenLabs غلط أو انتهى — راجع المفتاح في إعدادات المنصة.';
 if (status === 402) return 'رصيد ElevenLabs خلص — اشحن الحساب.';
 if (status === 404) return 'الصوت (voice_id) مش موجود — راجع قائمة الأصوات.';
 if (status === 422) return 'ElevenLabs رفض النص: ' + String(msg).slice(0, 200);
 if (status === 429) return 'تجاوزت حد الطلبات — استنى شوية.';
 return msg ? ('ElevenLabs: ' + String(msg).slice(0, 240)) : null;
}

function toBase64(buf) {
 var bytes = new Uint8Array(buf);
 var binary = '';
 var chunk = 0x8000;
 for (var i = 0; i < bytes.length; i += chunk) {
 binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
 }
 try { if (typeof btoa === 'function') return btoa(binary); } catch (e) { /* ignore */ }
 return '';
}

var node = {
 id: 'elevenlabs',
 group: 'ذكاء اصطناعي',
 name: 'ElevenLabs — تحويل نص لصوت',
 icon: '🔊',
 color: 'var(--ink, #1c1c1c)',
 description: 'يحوّل نص لصوت طبيعي بصوت من ElevenLabs ويرجّع الصوت base64، أو يعرض الأصوات المتاحة.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'الصوت' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'elevenKey' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'speak',
 options: [{ value: 'speak', label: 'تحويل نص لصوت' }, { value: 'voices', label: 'قراءة الأصوات' }] },
 { key: 'voiceId', label: 'معرّف الصوت', type: 'text', required: true, default: '21m00Tcm4TlvDq8ikWAM',
 showIf: { field: 'mode', equals: 'speak' }, help: 'افتراضي: Rachel. تقدر تجيب غيره من «قراءة الأصوات».' },
 { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}', showIf: { field: 'mode', equals: 'speak' } },
 { key: 'model', label: 'الموديل', type: 'text', required: false, default: 'eleven_multilingual_v2',
 showIf: { field: 'mode', equals: 'speak' }, help: 'eleven_multilingual_v2 بيدعم العربي.' },
 { key: 'stability', label: 'الثبات', type: 'number', required: false, default: 0.5, showIf: { field: 'mode', equals: 'speak' } },
 { key: 'similarity', label: 'التشابه بالصوت', type: 'number', required: false, default: 0.75, showIf: { field: 'mode', equals: 'speak' } },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 90000 }
 ],

 subtitle: function (p) {
 if (!p) return 'ElevenLabs';
 if (p.mode === 'voices') return 'الأصوات';
 return 'صوت ' + String(p.voiceId || '').slice(0, 8);
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'elevenKey';
 var key = secrets[keyName] || '';
 if (!key) return fail('مفتاح ElevenLabs مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var doFetch = (ctx && typeof ctx.http === 'function') ? ctx.http : (typeof fetch === 'function' ? fetch : null);
 if (!doFetch) return fail('طلب الشبكة غير متاح في بيئة التشغيل');

 var mode = p.mode || 'speak';
 var timeoutMs = Number(p.timeoutMs) || 90000;
 var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
 var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs) : null;

 if (mode === 'voices') {
 var vres;
 try {
 vres = await doFetch(API + 'voices', { method: 'GET', headers: { 'xi-api-key': key } });
 } catch (e) {
 if (timer) clearTimeout(timer);
 return fail(scrub('مش قادر أوصل لـ ElevenLabs: ' + (e && e.message ? e.message : 'خطأ شبكة'), secrets));
 }
 var vtext = await vres.text();
 if (timer) clearTimeout(timer);
 var vbody = parseJson(vtext).value;
 if (!vres.ok) return fail(scrub('ElevenLabs رفض الطلب: ' + (elHint(vres.status, vbody) || ('HTTP ' + vres.status)), secrets), { status: vres.status });
 var voices = (vbody && vbody.voices) || [];
 return ok({ count: voices.length, voices: voices.map(function (v) {
 return { id: v.voice_id, name: v.name || null, category: v.category || null, labels: v.labels || null };
 }), keyMasked: maskSecret(key) });
 }

 var text = template(p.text, scope);
 if (!String(text || '').trim()) return fail('النص فاضي — اكتب اللي عايز تسمعه');
 var voice = template(p.voiceId, scope).trim() || '21m00Tcm4TlvDq8ikWAM';

 var res;
 try {
 res = await doFetch(API + 'text-to-speech/' + encodeURIComponent(voice), {
 method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
 body: JSON.stringify({ text: text, model_id: p.model || 'eleven_multilingual_v2',
 voice_settings: { stability: Number(p.stability) || 0.5, similarity_boost: Number(p.similarity) || 0.75 } })
 });
 } catch (e) {
 if (timer) clearTimeout(timer);
 return fail(scrub('مش قادر أوصل لـ ElevenLabs: ' + (e && e.message ? e.message : 'خطأ شبكة'), secrets));
 }

 if (!res.ok) {
 var etext = await res.text();
 if (timer) clearTimeout(timer);
 var ebody = parseJson(etext).value;
 return fail(scrub('ElevenLabs رفض الطلب: ' + (elHint(res.status, ebody) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var buf = await res.arrayBuffer();
 if (timer) clearTimeout(timer);
 var b64 = toBase64(buf);
 if (!b64) return fail('مش قادر أحوّل الصوت لـ base64 في البيئة دي — شغّل العقدة عن طريق المحرك.');
 return ok({ audioBase64: b64, mimeType: 'audio/mpeg', bytes: buf.byteLength,
 dataUrl: 'data:audio/mpeg;base64,' + b64, voiceId: voice, model: p.model || 'eleven_multilingual_v2',
 keyMasked: maskSecret(key) });
 }
};

export default node;
