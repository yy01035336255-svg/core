/* الأتمتة — Threads (ميتا)
 بينشر بوست نص أو صورة أو فيديو على Threads — خطوتين: حاوية ثم نشر.
 التوكن من ctx.secrets (threadsToken). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var BASE = 'https://graph.threads.net/v1.0';

function thError(res, body, secrets, stage) {
 var e = (body && body.error) || {};
 var msg = e.message || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (e.code === 190 || res.status === 401) hint = ' — التوكن انتهى، جدّده.';
 else if (e.code === 4 || e.code === 17) hint = ' — تجاوزت حد النشر، جرّب بعد شوية.';
 else if (/media/i.test(msg) && stage === 'publish') hint = ' — الحاوية لسه بتتجهز، جرّب تاني.';
 return fail(scrub('Threads رفض الطلب: ' + msg + hint, secrets), { status: res.status, code: e.code || null, stage: stage });
}

var node = {
 id: 'threads',
 group: 'سوشيال ميديا',
 name: 'ثريدز (Threads)',
 icon: '🧶',
 color: 'var(--ink, #1c1c1c)',
 description: 'ينشر بوست على Threads — نص أو صورة أو فيديو.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'threadsToken',
 help: 'توكن Threads API بصلاحية threads_content_publish.' },
 { key: 'userId', label: 'معرّف حساب Threads', type: 'text', required: true, default: '' },
 { key: 'mode', label: 'نوع البوست', type: 'select', required: true, default: 'text',
 options: [
 { value: 'text', label: 'نص' },
 { value: 'image', label: 'صورة' },
 { value: 'video', label: 'فيديو' }
 ] },
 { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}', help: 'الحد ٥٠٠ حرف.' },
 { key: 'mediaUrl', label: 'رابط الوسيط', type: 'text', required: true, default: '',
 showIf: { field: 'mode', in: ['image', 'video'] }, help: 'رابط مباشر.' },
 { key: 'replyTo', label: 'رد على بوست (id)', type: 'text', required: false, default: '' }
 ],

 subtitle: function (p) { return (p && p.mode ? p.mode : 'نص') + ' → Threads'; },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'threadsToken';
 var token = secrets[keyName] || secrets.threadsToken || '';
 if (!token) return fail('توكن Threads مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 if (!p.userId) return fail('معرّف حساب Threads مطلوب');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var text = String(template(p.text, scope) || '');
 if (!text.trim()) return fail('النص فاضي');
 if (text.length > 500) return fail('بوست Threads أطول من ٥٠٠ حرف (' + text.length + ')');

 var form = new URLSearchParams();
 form.set('text', text);
 if (p.mode === 'image' || p.mode === 'video') {
 var mediaUrl = String(template(p.mediaUrl, scope) || '').trim();
 if (!/^https?:\/\//i.test(mediaUrl)) return fail('رابط الوسيط مطلوب ولازم يبدأ بـ http(s)');
 form.set('media_type', p.mode === 'video' ? 'VIDEO' : 'IMAGE');
 form.set(p.mode === 'video' ? 'video_url' : 'image_url', mediaUrl);
 } else {
 form.set('media_type', 'TEXT');
 }
 if (p.replyTo) form.set('reply_to_id', String(p.replyTo));

 var c = await httpCall(ctx, {
 url: BASE + '/' + encodeURIComponent(String(p.userId)) + '/threads',
 method: 'POST',
 headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Bearer ' + token },
 body: form.toString(), timeoutMs: 45000
 });
 if (c.error) return fail(scrub(c.error, secrets));
 var cb = parseJson(c.text).value;
 if (!c.ok || (cb && cb.error) || !cb || !cb.id) return thError(c, cb, secrets, 'container');

 var pub = await httpCall(ctx, {
 url: BASE + '/' + encodeURIComponent(String(p.userId)) + '/threads_publish',
 method: 'POST',
 headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Bearer ' + token },
 body: 'creation_id=' + encodeURIComponent(cb.id), timeoutMs: 45000
 });
 if (pub.error) return fail(scrub(pub.error, secrets));
 var pb = parseJson(pub.text).value;
 if (!pub.ok || (pb && pb.error) || !pb || !pb.id) return thError(pub, pb, secrets, 'publish');

 return ok({
 published: true, threadId: pb.id, mode: p.mode || 'text',
 url: pb.id ? 'https://www.threads.net/t/' + pb.id : null,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
