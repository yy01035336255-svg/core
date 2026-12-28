/* الأتمتة — Vimeo: رفع فيديو / تعليق / تعديل بيانات
 بيرفع فيديو من رابط مباشر (pull upload)، أو يعلّق، أو يعدّل بيانات فيديو.
 التوكن من ctx.secrets (vimeoToken). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.vimeo.com';

function vmError(res, body, secrets) {
 var msg = (body && (body.message || body.error || (body.developer_message))) || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (res.status === 401) hint = ' — التوكن غلط أو انتهى.';
 else if (res.status === 403) hint = ' — التوكن مش معاه صلاحية upload أو edit.';
 else if (res.status === 404) hint = ' — الفيديو مش موجود.';
 else if (res.status === 429) hint = ' — تجاوزت حد Vimeo، استنى شوية.';
 return fail(scrub('Vimeo رفض الطلب: ' + msg + hint, secrets), { status: res.status });
}

var node = {
 id: 'vimeo',
 group: 'سوشيال ميديا',
 name: 'فيميو (Vimeo)',
 icon: '🎥',
 color: '#1ab7ea',
 description: 'بيرفع فيديو على Vimeo من رابط، أو يعلّق، أو يعدّل بيانات فيديو.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'vimeoToken',
 help: 'Access token بصلاحية upload و edit.' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'upload',
 options: [
 { value: 'upload', label: 'رفع فيديو من رابط' },
 { value: 'comment', label: 'تعليق على فيديو' },
 { value: 'update', label: 'تعديل بيانات فيديو' }
 ] },
 { key: 'videoUrl', label: 'رابط الفيديو', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'upload' }, help: 'رابط مباشر — Vimeo بينزّله بنفسه.' },
 { key: 'name', label: 'اسم الفيديو', type: 'text', required: false, default: '',
 showIf: { field: 'mode', in: ['upload', 'update'] } },
 { key: 'description', label: 'الوصف', type: 'code', required: false, default: '',
 showIf: { field: 'mode', in: ['upload', 'update'] } },
 { key: 'privacy', label: 'الخصوصية', type: 'select', required: false, default: 'unlisted',
 showIf: { field: 'mode', equals: 'upload' },
 options: [
 { value: 'anybody', label: 'الكل يشوفه' },
 { value: 'unlisted', label: 'غير مدرج (بالرابط)' },
 { value: 'disable', label: 'مقفول' }
 ] },
 { key: 'videoId', label: 'معرّف الفيديو', type: 'text', required: true, default: '',
 showIf: { field: 'mode', in: ['comment', 'update'] }, help: 'الأرقام اللي في آخر رابط الفيديو.' },
 { key: 'comment', label: 'نص التعليق', type: 'code', required: false, default: '{{input}}',
 showIf: { field: 'mode', equals: 'comment' } }
 ],

 subtitle: function (p) {
 var t = { upload: 'رفع', comment: 'تعليق', update: 'تعديل' };
 return (t[p && p.mode] || 'رفع') + ' → Vimeo';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'vimeoToken';
 var token = secrets[keyName] || secrets.vimeoToken || '';
 if (!token) return fail('توكن Vimeo مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var headers = {
 'Content-Type': 'application/json',
 Authorization: 'Bearer ' + token,
 Accept: 'application/vnd.vimeo.*+json;version=3.4'
 };

 if (p.mode === 'comment') {
 if (!p.videoId) return fail('معرّف الفيديو مطلوب');
 var text = String(template(p.comment || '', scope) || '');
 if (!text.trim()) return fail('نص التعليق فاضي');
 var cr = await httpCall(ctx, {
 url: API + '/videos/' + encodeURIComponent(String(p.videoId)) + '/comments',
 method: 'POST', headers: headers, body: JSON.stringify({ text: text }), timeoutMs: 30000
 });
 if (cr.error) return fail(scrub(cr.error, secrets));
 var cb = parseJson(cr.text).value;
 if (!cr.ok) return vmError(cr, cb, secrets);
 return ok({
 commented: true, commentId: (cb && cb.uri ? String(cb.uri).split('/').pop() : null),
 videoId: String(p.videoId), text: (cb && cb.text) || text,
 keyMasked: maskSecret(token)
 });
 }

 if (p.mode === 'update') {
 if (!p.videoId) return fail('معرّف الفيديو مطلوب');
 var patch = {};
 if (p.name) patch.name = String(template(p.name, scope));
 if (p.description) patch.description = String(template(p.description, scope));
 if (!Object.keys(patch).length) return fail('اكتب اسم أو وصف جديد على الأقل');
 var ur = await httpCall(ctx, {
 url: API + '/videos/' + encodeURIComponent(String(p.videoId)),
 method: 'PATCH', headers: headers, body: JSON.stringify(patch), timeoutMs: 30000
 });
 if (ur.error) return fail(scrub(ur.error, secrets));
 var ub = parseJson(ur.text).value;
 if (!ur.ok) return vmError(ur, ub, secrets);
 return ok({
 updated: true, videoId: String(p.videoId),
 name: (ub && ub.name) || patch.name || null,
 link: (ub && ub.link) || null,
 keyMasked: maskSecret(token)
 });
 }

 var videoUrl = String(template(p.videoUrl, scope) || '').trim();
 if (!/^https?:\/\//i.test(videoUrl)) return fail('رابط الفيديو مطلوب ولازم يبدأ بـ http(s)');
 var payload = { upload: { approach: 'pull', link: videoUrl } };
 if (p.name) payload.name = String(template(p.name, scope));
 if (p.description) payload.description = String(template(p.description, scope));
 payload.privacy = { view: p.privacy || 'unlisted' };

 var res = await httpCall(ctx, {
 url: API + '/me/videos', method: 'POST', headers: headers,
 body: JSON.stringify(payload), timeoutMs: 60000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok) return vmError(res, body, secrets);

 var vid = body && body.uri ? String(body.uri).split('/').pop() : null;
 return ok({
 uploaded: true, videoId: vid,
 link: (body && body.link) || (vid ? 'https://vimeo.com/' + vid : null),
 name: (body && body.name) || null,
 privacy: (body && body.privacy && body.privacy.view) || p.privacy || 'unlisted',
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
