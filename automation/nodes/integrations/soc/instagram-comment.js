/* الأتمتة — Instagram: تعليق
 بيعلّق على منشور إنستجرام أو يرد على تعليق.
 التوكن من ctx.secrets (instagramToken أو facebookToken). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var V = 'v21.0';

function igError(res, body, secrets) {
 var e = (body && body.error) || {};
 var msg = e.message || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (e.code === 190) hint = ' — التوكن انتهى، جدّده.';
 else if (e.code === 100) hint = ' — معرّف المنشور أو التعليق غلط.';
 else if (e.code === 4 || e.code === 17) hint = ' — تجاوزت حد التعليقات، استنى شوية.';
 else if (e.code === 10) hint = ' — التوكن مش معاه صلاحية instagram_manage_comments.';
 return fail(scrub('إنستجرام رفض التعليق: ' + msg + hint, secrets), { status: res.status, code: e.code || null });
}

var node = {
 id: 'instagram-comment',
 group: 'سوشيال ميديا',
 name: 'إنستجرام — تعليق',
 icon: '💬',
 color: '#833ab4',
 description: 'بيعلّق على منشور إنستجرام أو يرد على تعليق.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'instagramToken' },
 { key: 'objectId', label: 'معرّف المنشور أو التعليق', type: 'text', required: true, default: '',
 help: 'معرّف المنشور للتعليق، أو معرّف التعليق للرد.' },
 { key: 'message', label: 'نص التعليق', type: 'code', required: true, default: '{{input}}' }
 ],

 subtitle: function (p) { return 'تعليق → ' + (p && p.objectId ? p.objectId : ''); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'instagramToken';
 var token = secrets[keyName] || secrets.instagramToken || secrets.facebookToken || '';
 if (!token) return fail('توكن إنستجرام مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 if (!p.objectId) return fail('معرّف المنشور أو التعليق مطلوب');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var message = String(template(p.message, scope) || '');
 if (!message.trim()) return fail('نص التعليق فاضي');
 if (message.length > 2200) return fail('التعليق أطول من ٢٢٠٠ حرف');

 var res = await httpCall(ctx, {
 url: 'https://graph.facebook.com/' + V + '/' + encodeURIComponent(String(p.objectId)) + '/comments',
 method: 'POST',
 headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Bearer ' + token },
 body: 'message=' + encodeURIComponent(message), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok || (body && body.error)) return igError(res, body, secrets);

 return ok({
 commented: true, commentId: (body && body.id) || null,
 objectId: String(p.objectId), keyMasked: maskSecret(token)
 });
 }
};

export default node;
