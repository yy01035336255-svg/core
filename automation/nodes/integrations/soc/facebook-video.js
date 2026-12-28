/* الأتمتة — Facebook Page: فيديو
 بيرفع فيديو على صفحة فيسبوك من رابط مباشر (file_url) مع وصف.
 التوكن من ctx.secrets (facebookToken). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var V = 'v21.0';

function fbError(res, body, secrets) {
 var e = (body && body.error) || {};
 var msg = e.message || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (e.code === 190) hint = ' — التوكن انتهى أو اتلغى، اعمل توكن صفحة جديد.';
 else if (e.code === 200 || e.code === 10) hint = ' — التوكن مش معاه صلاحية pages_manage_posts.';
 else if (e.code === 100) hint = ' — راجع معرّف الصفحة ورابط الفيديو.';
 else if (e.code === 6000 || e.code === 1) hint = ' — فيسبوك مقدرش يحمّل الفيديو، جرّب رابط مباشر تاني.';
 return fail(scrub('فيسبوك رفض الفيديو: ' + msg + hint, secrets), { status: res.status, code: e.code || null });
}

var node = {
 id: 'facebook-video',
 group: 'سوشيال ميديا',
 name: 'فيسبوك — فيديو',
 icon: '🎬',
 color: '#1877f2',
 description: 'ينشر فيديو على صفحة فيسبوك من رابط مباشر مع وصف.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'facebookToken',
 help: 'توكن الصفحة (Page access token).' },
 { key: 'pageId', label: 'معرّف الصفحة', type: 'text', required: true, default: '' },
 { key: 'videoUrl', label: 'رابط الفيديو', type: 'text', required: true, default: '',
 placeholder: 'https://example.com/video.mp4', help: 'MP4 مباشر — فيسبوك بيحمّله بنفسه.' },
 { key: 'title', label: 'العنوان', type: 'text', required: false, default: '' },
 { key: 'description', label: 'الوصف', type: 'code', required: false, default: '{{input}}' },
 { key: 'published', label: 'ينشر فورًا', type: 'boolean', required: false, default: true,
 help: 'لو مقفول بيتحفظ كمسودة.' }
 ],

 subtitle: function (p) { return 'فيديو → صفحة ' + (p && p.pageId ? p.pageId : ''); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'facebookToken';
 var token = secrets[keyName] || secrets.facebookToken || '';
 if (!token) return fail('توكن فيسبوك مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 if (!p.pageId) return fail('معرّف الصفحة مطلوب');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var videoUrl = String(template(p.videoUrl, scope) || '').trim();
 if (!/^https?:\/\//i.test(videoUrl)) return fail('رابط الفيديو مطلوب ولازم يبدأ بـ http(s)');

 var form = new URLSearchParams();
 form.set('file_url', videoUrl);
 if (p.title) form.set('title', String(template(p.title, scope)));
 if (p.description) form.set('description', String(template(p.description, scope)));
 form.set('published', p.published === false ? 'false' : 'true');

 var res = await httpCall(ctx, {
 url: 'https://graph-video.facebook.com/' + V + '/' + encodeURIComponent(String(p.pageId)) + '/videos',
 method: 'POST',
 headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Bearer ' + token },
 body: form.toString(), timeoutMs: 60000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok || (body && body.error)) return fbError(res, body, secrets);

 var id = (body && body.id) || null;
 return ok({
 published: p.published !== false, videoId: id,
 pageId: String(p.pageId),
 url: id ? 'https://www.facebook.com/' + id : null,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
