/* الأتمتة — X (تويتر): تغريدة بصورة أو فيديو
 بيرفع الوسيط الأول (media upload) وبعدها ينشر التغريدة بيه.
 التوكن من ctx.secrets (xToken). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function xError(res, body, secrets) {
 var d = (body && (body.detail || body.title || (body.errors && body.errors[0] && body.errors[0].message)))
 || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (res.status === 401) hint = ' — توكن X غلط أو انتهى.';
 else if (res.status === 403) hint = ' — التوكن مش معاه صلاحية tweet.write أو الحساب مقفول.';
 else if (res.status === 429) hint = ' — تجاوزت حد X، استنى ربع ساعة.';
 else if (res.status === 400) hint = ' — راجع نص التغريدة أو الوسيط.';
 return fail(scrub('X رفض الطلب: ' + d + hint, secrets), { status: res.status });
}

function stripDataUri(v) {
 var s = String(v || '').trim();
 var i = s.indexOf('base64,');
 if (i !== -1) return s.slice(i + 7);
 return s;
}

var node = {
 id: 'x-media',
 group: 'سوشيال ميديا',
 name: 'X — صورة/فيديو',
 icon: '🖼️',
 color: 'var(--ink, #1c1c1c)',
 description: 'ينشر تغريدة على X مع صورة أو فيديو (الوسيط بـ base64).',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'xToken',
 help: 'OAuth 2.0 user context بصلاحية tweet.write و media.write.' },
 { key: 'text', label: 'نص التغريدة', type: 'code', required: true, default: '{{input}}', help: 'الحد ٢٨٠ حرف.' },
 { key: 'mediaBase64', label: 'الوسيط (base64)', type: 'code', required: true, default: '',
 help: 'الصورة أو الفيديو بصيغة base64 أو data:image/png;base64,... — تقدر تجيبه من عقدة HTTP.' },
 { key: 'mediaType', label: 'نوع الوسيط', type: 'select', required: true, default: 'image',
 options: [
 { value: 'image', label: 'صورة (JPG/PNG)' },
 { value: 'video', label: 'فيديو (MP4)' },
 { value: 'gif', label: 'جيف' }
 ] },
 { key: 'altText', label: 'وصف بديل للصورة', type: 'text', required: false, default: '',
 help: 'مهم لذوي الاحتياجات الخاصة.' },
 { key: 'replyTo', label: 'رد على تغريدة (id)', type: 'text', required: false, default: '' }
 ],

 subtitle: function (p) { return 'تغريدة + ' + (p && p.mediaType ? p.mediaType : 'وسيط'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'xToken';
 var token = secrets[keyName] || secrets.xToken || '';
 if (!token) return fail('توكن X مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var text = String(template(p.text, scope) || '');
 if (!text.trim()) return fail('نص التغريدة فاضي');
 if (text.length > 280) return fail('التغريدة أطول من ٢٨٠ حرف (' + text.length + ')');
 var media = stripDataUri(template(p.mediaBase64 || '', scope));
 if (!media) return fail('الوسيط مطلوب — حط الصورة أو الفيديو بـ base64');

 var cat = p.mediaType === 'video' ? 'tweet_video' : (p.mediaType === 'gif' ? 'tweet_gif' : 'tweet_image');
 var up = await httpCall(ctx, {
 url: 'https://api.x.com/2/media/upload', method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
 body: JSON.stringify({ media: media, media_category: cat }), timeoutMs: 60000
 });
 if (up.error) return fail(scrub(up.error, secrets));
 var ub = parseJson(up.text).value;
 if (!up.ok || (ub && ub.errors)) return xError(up, ub, secrets);
 var mediaId = (ub && ub.data && (ub.data.id || ub.data.media_id_string)) || (ub && (ub.media_id_string || ub.id)) || null;
 if (!mediaId) return fail('X مرجّعش معرّف الوسيط — جرّب تاني');

 var payload = { text: text, media: { media_ids: [String(mediaId)] } };
 if (p.replyTo) payload.reply = { in_reply_to_tweet_id: String(p.replyTo) };

 var res = await httpCall(ctx, {
 url: 'https://api.x.com/2/tweets', method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
 body: JSON.stringify(payload), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok || (body && body.errors)) return xError(res, body, secrets);

 var id = (body && body.data && body.data.id) || null;
 return ok({
 posted: true, tweetId: id, mediaId: String(mediaId), altText: p.altText || null,
 url: id ? 'https://x.com/i/status/' + id : null,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
