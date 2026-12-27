/* الأتمتة — تكامل LinkedIn (بوست على بروفايل أو صفحة)
 محتاج توكن LinkedIn من ctx.secrets (افتراضيًا linkedinToken).
 المفتاح عمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

function liError(res, body, secrets) {
 var msg = (body && (body.message || (body.error_description))) || String(res.text || '').slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (res.status === 401) hint = ' — التوكن غلط أو انتهى، جدّده.';
 else if (res.status === 403) hint = ' — التوكن ناقصه صلاحية w_member_social (أو w_organization_social للصفحات).';
 else if (res.status === 422) hint = ' — راجع معرّف المؤلف ونوع البوست.';
 return fail(scrub('لينكدإن رفض الطلب: ' + msg + hint, secrets), { status: res.status });
}

var node = {
 id: 'linkedin',
 group: 'سوشيال ميديا',
 name: 'لينكدإن',
 icon: '💼',
 color: '#0a66c2',
 description: 'ينشر بوست على بروفايل لينكدإن أو صفحة شركة.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'linkedinToken' },
 { key: 'authorType', label: 'ينشر باسم', type: 'select', required: true, default: 'person',
 options: [{ value: 'person', label: 'بروفايل شخصي' }, { value: 'organization', label: 'صفحة شركة' }] },
 { key: 'authorId', label: 'المعرّف', type: 'text', required: true, default: '',
 help: 'معرّف الشخص أو الصفحة (أرقام أو الحرف اللي بعد urn:li:person:).' },
 { key: 'text', label: 'نص البوست', type: 'code', required: true, default: '{{input}}',
 help: 'الحد 3000 حرف.' },
 { key: 'link', label: 'رابط مرفق', type: 'text', required: false, default: '',
 help: 'اختياري — بيظهر ككارت رابط.' },
 { key: 'visibility', label: 'مين يشوفه', type: 'select', required: false, default: 'PUBLIC',
 options: [{ value: 'PUBLIC', label: 'الكل' }, { value: 'CONNECTIONS', label: 'العلاقات فقط' }] }
 ],

 subtitle: function (p) {
 if (!p) return 'بوست لينكدإن';
 return (p.authorType === 'organization' ? 'صفحة ' : 'بروفايل ') + (p.authorId || '');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'linkedinToken';
 var token = secrets[keyName] || secrets.linkedinToken || '';
 if (!token) return fail('توكن لينكدإن مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var authorId = template(p.authorId, scope).trim().replace(/^urn:li:(person|organization):/, '');
 if (!authorId) return fail('معرّف المؤلف مطلوب');
 var text = template(p.text, scope);
 if (!String(text || '').trim()) return fail('نص البوست فاضي');
 if (String(text).length > 3000) return fail('البوست أطول من 3000 حرف — قصّره');

 var link = template(p.link || '', scope).trim();
 var share = {
 shareCommentary: { text: text },
 shareMediaCategory: link ? 'ARTICLE' : 'NONE'
 };
 if (link) share.media = [{ status: 'READY', originalUrl: link }];

 var payload = {
 author: 'urn:li:' + (p.authorType === 'organization' ? 'organization' : 'person') + ':' + authorId,
 lifecycleState: 'PUBLISHED',
 specificContent: { 'com.linkedin.ugc.ShareContent': share },
 visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': p.visibility || 'PUBLIC' }
 };

 var res = await httpCall(ctx, { url: 'https://api.linkedin.com/v2/ugcPosts', method: 'POST',
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json',
 'X-Restli-Protocol-Version': '2.0.0' },
 body: JSON.stringify(payload), timeoutMs: 30000 });
 if (res.error) {
 var err = scrub(res.error, secrets);
 if (/failed to fetch|networkerror|load failed/i.test(err)) {
 err = 'لينكدإن مش بتسمح بالاتصال من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return fail(err);
 }
 var body = parseJson(res.text).value;
 if (!res.ok) return liError(res, body, secrets);

 var id = (body && body.id) || null;
 if (!id && res.headers && typeof res.headers.get === 'function') id = res.headers.get('x-restli-id');
 return ok({ posted: true, id: id, author: payload.author,
 url: id ? 'https://www.linkedin.com/feed/update/' + id : null, keyMasked: maskSecret(token) });
 }
};

export default node;
