/* الأتمتة — تكامل Facebook Page (نشر بوست)
 Graph API + توكن الصفحة من ctx.secrets (افتراضيًا facebookToken).
 المفتاح عمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var V = 'v21.0';

function fbError(res, body, secrets) {
 var e = (body && body.error) || {};
 var msg = e.message || String(res.text || '').slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (e.code === 190) hint = ' — التوكن انتهى أو اتلغى، اعمل توكن صفحة جديد.';
 else if (e.code === 200 || e.code === 10) hint = ' — التوكن مش معاه صلاحية pages_manage_posts على الصفحة دي.';
 else if (e.code === 100) hint = ' — راجع معرّف الصفحة والحقول.';
 else if (res.status === 401) hint = ' — التوكن غلط أو انتهى.';
 return fail(scrub('فيسبوك رفض الطلب: ' + msg + hint, secrets), { status: res.status, code: e.code || null });
}

var node = {
 id: 'facebook',
 group: 'سوشيال ميديا',
 name: 'فيسبوك — صفحة',
 icon: '📘',
 color: '#1877f2',
 description: 'ينشر بوست على صفحة فيسبوك: نص، رابط، أو صورة.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'نوع البوست', type: 'select', required: true, default: 'text',
 options: [
 { value: 'text', label: 'نص' },
 { value: 'link', label: 'نص + رابط' },
 { value: 'image', label: 'صورة + نص' }
 ] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'facebookToken',
 help: 'توكن الصفحة (Page access token) مش توكن المستخدم.' },
 { key: 'pageId', label: 'معرّف الصفحة', type: 'text', required: true, default: '',
 placeholder: '1234567890', help: 'من إعدادات الصفحة → About، أو من Graph API Explorer.' },
 { key: 'message', label: 'نص البوست', type: 'code', required: true, default: '{{input}}',
 help: 'تقدر تستخدم {{input.field}}.' },
 { key: 'link', label: 'الرابط', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'link' } },
 { key: 'imageUrl', label: 'رابط الصورة', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'image' }, help: 'رابط مباشر لصورة على الإنترنت.' },
 { key: 'asDraft', label: 'حفظ كمسودة', type: 'boolean', required: false, default: false,
 help: 'لو مقفول بينشر فورًا.' }
 ],

 subtitle: function (p) {
 if (!p) return 'بوست فيسبوك';
 var t = { text: 'نص', link: 'رابط', image: 'صورة' };
 return (t[p.mode] || 'بوست') + ' → صفحة ' + (p.pageId || '');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'facebookToken';
 var token = secrets[keyName] || secrets.facebookToken || '';
 if (!token) return fail('توكن فيسبوك مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 if (!p.pageId) return fail('معرّف الصفحة مطلوب');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var pageId = String(p.pageId).trim();
 var message = template(p.message, scope);
 if (!String(message || '').trim()) return fail('نص البوست فاضي');

 var url, form = { access_token: token, message: message };
 if (p.mode === 'image') {
 var imageUrl = template(p.imageUrl, scope).trim();
 if (!imageUrl) return fail('رابط الصورة مطلوب');
 url = 'https://graph.facebook.com/' + V + '/' + encodeURIComponent(pageId) + '/photos';
 delete form.message;
 form.url = imageUrl;
 form.caption = message;
 if (p.asDraft) form.published = 'false';
 } else {
 url = 'https://graph.facebook.com/' + V + '/' + encodeURIComponent(pageId) + '/feed';
 var link = template(p.link || '', scope).trim();
 if (p.mode === 'link') {
 if (!link) return fail('الرابط مطلوب');
 form.link = link;
 }
 if (p.asDraft) form.published = 'false';
 }

 var res = await httpCall(ctx, { url: url, method: 'POST',
 headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
 body: Object.keys(form).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(form[k]); }).join('&'),
 timeoutMs: 30000 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok || (body && body.error)) return fbError(res, body, secrets);

 var id = (body && body.id) || null;
 var postId = (body && body.post_id) || id;
 return ok({ published: !p.asDraft, mode: p.mode || 'text', id: id,
 postId: postId, pageId: pageId,
 url: postId ? 'https://www.facebook.com/' + postId : null, keyMasked: maskSecret(token) });
 }
};

export default node;
