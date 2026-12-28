/* الأتمتة — Facebook: تعليق
 بيعلّق على بوست أو يرد على تعليق على فيسبوك.
 التوكن من ctx.secrets (facebookToken). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var V = 'v21.0';

function fbError(res, body, secrets) {
 var e = (body && body.error) || {};
 var msg = e.message || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (e.code === 190) hint = ' — التوكن انتهى، اعمل توكن جديد.';
 else if (e.code === 200 || e.code === 10) hint = ' — التوكن مش معاه صلاحية pages_manage_engagement.';
 else if (e.code === 100) hint = ' — معرّف البوست أو التعليق غلط.';
 else if (e.code === 368) hint = ' — الحساب محدود مؤقتًا من فيسبوك.';
 return fail(scrub('فيسبوك رفض التعليق: ' + msg + hint, secrets), { status: res.status, code: e.code || null });
}

var node = {
 id: 'facebook-comment',
 group: 'سوشيال ميديا',
 name: 'فيسبوك — تعليق',
 icon: '💭',
 color: '#0a66c2',
 description: 'بيعلّق على بوست أو يرد على تعليق على فيسبوك.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'facebookToken' },
 { key: 'objectId', label: 'معرّف البوست أو التعليق', type: 'text', required: true, default: '',
 placeholder: '1234567890_9876543210', help: 'معرّف البوست للتعليق، أو معرّف التعليق للرد.' },
 { key: 'message', label: 'نص التعليق', type: 'code', required: true, default: '{{input}}' },
 { key: 'attachmentUrl', label: 'رابط صورة مع التعليق', type: 'text', required: false, default: '' }
 ],

 subtitle: function (p) { return 'تعليق → ' + (p && p.objectId ? p.objectId : ''); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'facebookToken';
 var token = secrets[keyName] || secrets.facebookToken || '';
 if (!token) return fail('توكن فيسبوك مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 if (!p.objectId) return fail('معرّف البوست أو التعليق مطلوب');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var message = String(template(p.message, scope) || '');
 if (!message.trim()) return fail('نص التعليق فاضي');

 var form = new URLSearchParams();
 form.set('message', message);
 if (p.attachmentUrl) form.set('attachment_url', String(template(p.attachmentUrl, scope)));

 var res = await httpCall(ctx, {
 url: 'https://graph.facebook.com/' + V + '/' + encodeURIComponent(String(p.objectId)) + '/comments',
 method: 'POST',
 headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Bearer ' + token },
 body: form.toString(), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok || (body && body.error)) return fbError(res, body, secrets);

 return ok({
 commented: true, commentId: (body && body.id) || null,
 objectId: String(p.objectId),
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
