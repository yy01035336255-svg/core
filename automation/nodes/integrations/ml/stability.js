/* الأتمتة — Stability AI: توليد صور
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.stability.ai/v2beta/stable-image/generate/';

function stHint(status, body) {
 var msg = (body && (body.message || body.errors && body.errors.join(', '))) || '';
 if (status === 401 || status === 403) return 'مفتاح Stability غلط أو مش معاه صلاحية — راجع المفتاح في إعدادات المنصة.';
 if (status === 402) return 'رصيد Stability خلص — اشحن الحساب.';
 if (status === 400 && /content|policy|filter/i.test(msg)) return 'الوصف اترفض بسبب سياسة المحتوى — غيّر كلمات الوصف.';
 if (status === 429) return 'تجاوزت حد الطلبات — استنى شوية.';
 return msg ? ('Stability: ' + String(msg).slice(0, 240)) : null;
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
 id: 'stability',
 group: 'ذكاء اصطناعي',
 name: 'Stability — توليد صور',
 icon: '🖼️',
 color: '#8b5cf6',
 description: 'يولّد صورة من وصف نصي بموديلات Stability ويرجّعها base64.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'الصورة' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'stabilityKey' },
 { key: 'engine', label: 'الموديل', type: 'select', required: true, default: 'core',
 options: [
 { value: 'core', label: 'Stable Image Core (سريع)' },
 { value: 'ultra', label: 'Stable Image Ultra (أعلى جودة)' },
 { value: 'sd3', label: 'Stable Diffusion 3' }
 ] },
 { key: 'prompt', label: 'وصف الصورة', type: 'code', required: true, default: '{{input}}' },
 { key: 'negative', label: 'مش عايز إيه', type: 'text', required: false, default: '', help: 'حاجات ما تظهرش في الصورة.' },
 { key: 'aspectRatio', label: 'نسبة الأبعاد', type: 'select', required: false, default: '1:1',
 options: [
 { value: '1:1', label: 'مربع 1:1' },
 { value: '16:9', label: 'عريض 16:9' },
 { value: '9:16', label: 'طولي 9:16' },
 { value: '3:2', label: '3:2' },
 { value: '2:3', label: '2:3' }
 ] },
 { key: 'format', label: 'صيغة الصورة', type: 'select', required: false, default: 'png',
 options: [{ value: 'png', label: 'PNG' }, { value: 'jpeg', label: 'JPEG' }, { value: 'webp', label: 'WebP' }] },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 120000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Stability';
 return String(p.engine || 'core') + ' · ' + (p.aspectRatio || '1:1');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'stabilityKey';
 var key = secrets[keyName] || '';
 if (!key) return fail('مفتاح Stability مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var prompt = template(p.prompt, scope);
 if (!String(prompt || '').trim()) return fail('وصف الصورة فاضي — اكتب وصف واضح');

 var doFetch = (ctx && typeof ctx.http === 'function') ? ctx.http : (typeof fetch === 'function' ? fetch : null);
 if (!doFetch) return fail('طلب الشبكة غير متاح في بيئة التشغيل');
 if (typeof FormData !== 'function' || typeof Blob !== 'function') return fail('رفع الملفات مش متاح في البيئة دي — شغّل العقدة عن طريق المحرك.');

 var engine = ['core', 'ultra', 'sd3'].indexOf(p.engine) >= 0 ? p.engine : 'core';
 var fmt = ['png', 'jpeg', 'webp'].indexOf(p.format) >= 0 ? p.format : 'png';
 var fd = new FormData();
 fd.append('prompt', prompt);
 if (p.negative) fd.append('negative_prompt', template(p.negative, scope));
 fd.append('aspect_ratio', p.aspectRatio || '1:1');
 fd.append('output_format', fmt);

 var timeoutMs = Number(p.timeoutMs) || 120000;
 var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
 var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs) : null;

 var res;
 try {
 res = await doFetch(API + engine, { method: 'POST', headers: { Authorization: 'Bearer ' + key, Accept: 'image/*' }, body: fd });
 } catch (e) {
 if (timer) clearTimeout(timer);
 return fail(scrub('مش قادر أوصل لـ Stability: ' + (e && e.message ? e.message : 'خطأ شبكة'), secrets));
 }

 if (!res.ok) {
 var etext = await res.text();
 if (timer) clearTimeout(timer);
 var ebody = parseJson(etext).value;
 return fail(scrub('Stability رفض الطلب: ' + (stHint(res.status, ebody) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var buf = await res.arrayBuffer();
 if (timer) clearTimeout(timer);
 var b64 = toBase64(buf);
 if (!b64) return fail('مش قادر أحوّل الصورة لـ base64 في البيئة دي — شغّل العقدة عن طريق المحرك.');
 var mime = fmt === 'jpeg' ? 'image/jpeg' : ('image/' + fmt);
 return ok({ imageBase64: b64, mimeType: mime, dataUrl: 'data:' + mime + ';base64,' + b64,
 bytes: buf.byteLength, engine: engine, aspectRatio: p.aspectRatio || '1:1', keyMasked: maskSecret(key) });
 }
};

export default node;
