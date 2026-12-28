/* الأتمتة — TikTok: متابعة حالة النشر
 بتسأل TikTok عن حالة فيديو اتبعت للنشر (publish_id) — عشان تعرف نزل ولا لسه.
 التوكن من ctx.secrets (tiktokToken). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var STATUS = {
 PROCESSING_UPLOAD: 'بيترفع',
 PROCESSING_DOWNLOAD: 'بينزل من الرابط',
 SEND_TO_USER_INBOX: 'وصل صندوق المستخدم (مسودة)',
 PUBLISH_COMPLETE: 'اتنشر',
 FAILED: 'فشل'
};

var node = {
 id: 'tiktok-status',
 group: 'سوشيال ميديا',
 name: 'تيك توك — حالة النشر',
 icon: '📊',
 color: '#25f4ee',
 description: 'بيتابع حالة نشر فيديو على تيك توك ويعرف نزل ولا لأ.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'tiktokToken',
 help: 'نفس توكن تيك توك بتاع النشر (video.publish).' },
 { key: 'publishId', label: 'معرّف النشر (publish_id)', type: 'text', required: true, default: '',
 help: 'اللي رجع من عقدة تيك توك وقت النشر.' }
 ],

 subtitle: function (p) { return 'حالة → ' + (p && p.publishId ? p.publishId : 'تيك توك'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'tiktokToken';
 var token = secrets[keyName] || secrets.tiktokToken || '';
 if (!token) return fail('توكن تيك توك مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var publishId = String(template(p.publishId, { input: ctx.input, vars: ctx.vars || {}, params: p }) || '').trim();
 if (!publishId) return fail('معرّف النشر (publish_id) مطلوب');

 var res = await httpCall(ctx, {
 url: 'https://open.tiktokapis.com/v2/post/publish/status/fetch/',
 method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
 body: JSON.stringify({ publish_id: publishId }), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok || !body || (body.error && body.error.code && body.error.code !== 'ok')) {
 var msg = (body && body.error && body.error.message) || ('HTTP ' + res.status);
 var hint = res.status === 401 ? ' — التوكن غلط أو انتهى.' : (res.status === 403 ? ' — التوكن مش معاه صلاحية video.publish.' : '');
 return fail(scrub('تيك توك رفض الطلب: ' + msg + hint, secrets), { status: res.status });
 }

 var d = (body && body.data) || {};
 var st = d.status || 'UNKNOWN';
 return ok({
 publishId: publishId, status: st,
 statusArabic: STATUS[st] || st,
 done: st === 'PUBLISH_COMPLETE' || st === 'FAILED',
 postIds: d.publicaly_available_post_id || null,
 failReason: d.fail_reason || null,
 uploadedBytes: d.uploaded_bytes || null,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
