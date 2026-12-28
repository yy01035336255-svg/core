/* الأتمتة — Instagram: ستوري
 بينشر ستوري (صورة أو فيديو) على حساب إنستجرام للأعمال — خطوتين: حاوية ثم نشر.
 التوكن من ctx.secrets (instagramToken أو facebookToken). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var V = 'v21.0';

function igError(res, body, secrets, stage) {
 var e = (body && body.error) || {};
 var msg = e.message || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (e.code === 190) hint = ' — التوكن انتهى، جدّده.';
 else if (e.code === 4 || e.code === 17 || e.code === 32) hint = ' — تجاوزت حد النشر، جرّب بعد شوية.';
 else if (e.code === 9007) hint = ' — الحساب لازم Business أو Creator ومربوط بصفحة.';
 else if (/media/i.test(msg) && stage === 'publish') hint = ' — الحاوية لسه بتتجهز، جرّب تاني بعد شوية.';
 return fail(scrub('إنستجرام رفض الستوري: ' + msg + hint, secrets), { status: res.status, code: e.code || null, stage: stage });
}

function sleep(ctx, ms) {
 if (ctx && typeof ctx.sleep === 'function') return ctx.sleep(ms);
 return new Promise(function (r) { setTimeout(r, ms); });
}

var node = {
 id: 'instagram-story',
 group: 'سوشيال ميديا',
 name: 'إنستجرام — ستوري',
 icon: '⭕',
 color: '#e1306c',
 description: 'ينشر ستوري صورة أو فيديو على إنستجرام للأعمال.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'instagramToken',
 help: 'لو مفيش، بيستخدم facebookToken.' },
 { key: 'igUserId', label: 'معرّف حساب إنستجرام', type: 'text', required: true, default: '' },
 { key: 'mode', label: 'نوع الستوري', type: 'select', required: true, default: 'image',
 options: [{ value: 'image', label: 'صورة' }, { value: 'video', label: 'فيديو' }] },
 { key: 'imageUrl', label: 'رابط الصورة', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'image' }, help: 'JPG مباشر.' },
 { key: 'videoUrl', label: 'رابط الفيديو', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'video' }, help: 'MP4 مباشر.' },
 { key: 'waitSeconds', label: 'أقصى انتظار للمعالجة (ثانية)', type: 'number', required: false, default: 60 }
 ],

 subtitle: function (p) { return (p && p.mode === 'video' ? 'ستوري فيديو' : 'ستوري صورة') + ' → ' + (p && p.igUserId ? p.igUserId : ''); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'instagramToken';
 var token = secrets[keyName] || secrets.instagramToken || secrets.facebookToken || '';
 if (!token) return fail('توكن إنستجرام مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 if (!p.igUserId) return fail('معرّف حساب إنستجرام مطلوب');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var base = 'https://graph.facebook.com/' + V + '/' + encodeURIComponent(String(p.igUserId));
 var form = new URLSearchParams();
 form.set('media_type', 'STORIES');
 if (p.mode === 'video') {
 var videoUrl = String(template(p.videoUrl, scope) || '').trim();
 if (!/^https?:\/\//i.test(videoUrl)) return fail('رابط الفيديو مطلوب ولازم يبدأ بـ http(s)');
 form.set('video_url', videoUrl);
 } else {
 var imageUrl = String(template(p.imageUrl, scope) || '').trim();
 if (!/^https?:\/\//i.test(imageUrl)) return fail('رابط الصورة مطلوب ولازم يبدأ بـ http(s)');
 form.set('image_url', imageUrl);
 }

 var c = await httpCall(ctx, {
 url: base + '/media', method: 'POST',
 headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Bearer ' + token },
 body: form.toString(), timeoutMs: 45000
 });
 if (c.error) return fail(scrub(c.error, secrets));
 var cb = parseJson(c.text).value;
 if (!c.ok || (cb && cb.error) || !cb || !cb.id) return igError(c, cb, secrets, 'container');
 var creationId = cb.id;

 var maxWait = Math.max(0, Math.min(300, Number(p.waitSeconds) || 60));
 var waited = 0;
 while (waited < maxWait) {
 await sleep(ctx, 5000);
 waited += 5;
 var st = await httpCall(ctx, {
 url: 'https://graph.facebook.com/' + V + '/' + encodeURIComponent(creationId) + '?fields=status_code',
 method: 'GET', headers: { Authorization: 'Bearer ' + token }, timeoutMs: 20000
 });
 var sb = parseJson(st.text).value;
 var status = sb && sb.status_code;
 if (status === 'FINISHED' || status === 'PUBLISHED') break;
 if (status === 'ERROR') return fail('إنستجرام مقدرش يعالج الوسيط — راجع الرابط والصيغة.', { creationId: creationId });
 }

 var pub = await httpCall(ctx, {
 url: base + '/media_publish', method: 'POST',
 headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Bearer ' + token },
 body: 'creation_id=' + encodeURIComponent(creationId), timeoutMs: 45000
 });
 if (pub.error) return fail(scrub(pub.error, secrets));
 var pb = parseJson(pub.text).value;
 if (!pub.ok || (pb && pb.error) || !pb || !pb.id) return igError(pub, pb, secrets, 'publish');

 return ok({
 published: true, mediaId: pb.id, kind: 'story', mode: p.mode || 'image',
 igUserId: String(p.igUserId), waitedSeconds: waited,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
