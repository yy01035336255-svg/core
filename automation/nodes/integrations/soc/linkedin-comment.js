/* الأتمتة — LinkedIn: تعليق
 بيعلّق على بوست لينكدإن (شخصي أو صفحة).
 التوكن من ctx.secrets (linkedinToken). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var VERSION = '202411';

function liError(res, body, secrets) {
 var msg = (body && (body.message || (body.error && body.error.message))) || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (res.status === 401) hint = ' — التوكن انتهى، جدّده.';
 else if (res.status === 403) hint = ' — التوكن مش معاه صلاحية w_member_social.';
 else if (res.status === 422 || res.status === 400) hint = ' — راجع معرّف البوست وصيغة الـ actor.';
 else if (res.status === 429) hint = ' — تجاوزت حد لينكدإن، استنى شوية.';
 return fail(scrub('لينكدإن رفض التعليق: ' + msg + hint, secrets), { status: res.status });
}

var node = {
 id: 'linkedin-comment',
 group: 'سوشيال ميديا',
 name: 'لينكدإن — تعليق',
 icon: '🗨️',
 color: '#0a66c2',
 description: 'بيعلّق على بوست لينكدإن باسم شخص أو صفحة.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'linkedinToken' },
 { key: 'postUrn', label: 'معرّف البوست (URN)', type: 'text', required: true, default: '',
 placeholder: 'urn:li:share:7123456789012345678', help: 'الـ URN الكامل للبوست.' },
 { key: 'actorType', label: 'التعليق باسم', type: 'select', required: true, default: 'person',
 options: [{ value: 'person', label: 'شخص' }, { value: 'organization', label: 'صفحة' }] },
 { key: 'actorId', label: 'المعرّف', type: 'text', required: true, default: '',
 help: 'معرّف الشخص أو الصفحة (الأرقام بس).' },
 { key: 'text', label: 'نص التعليق', type: 'code', required: true, default: '{{input}}' }
 ],

 subtitle: function (p) { return 'تعليق → ' + (p && p.postUrn ? p.postUrn.slice(0, 24) : 'لينكدإن'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'linkedinToken';
 var token = secrets[keyName] || secrets.linkedinToken || '';
 if (!token) return fail('توكن لينكدإن مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 if (!p.postUrn) return fail('معرّف البوست (URN) مطلوب');
 if (!p.actorId) return fail('معرّف الشخص أو الصفحة مطلوب');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var text = String(template(p.text, scope) || '');
 if (!text.trim()) return fail('نص التعليق فاضي');
 if (text.length > 1250) return fail('تعليق لينكدإن أطول من ١٢٥٠ حرف');

 var actor = (p.actorType === 'organization' ? 'urn:li:organization:' : 'urn:li:person:') + String(p.actorId).replace(/\D/g, '');
 var urn = String(p.postUrn).trim();
 var payload = { actor: actor, object: urn, message: { text: text } };

 var res = await httpCall(ctx, {
 url: 'https://api.linkedin.com/v2/socialActions/' + encodeURIComponent(urn) + '/comments',
 method: 'POST',
 headers: {
 'Content-Type': 'application/json',
 Authorization: 'Bearer ' + token,
 'X-Restli-Protocol-Version': '2.0.0',
 'LinkedIn-Version': VERSION
 },
 body: JSON.stringify(payload), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok) return liError(res, body, secrets);

 var headerId = '';
 try { headerId = (res.headers && typeof res.headers.get === 'function' && res.headers.get('x-restli-id')) || ''; } catch (e) {}
 return ok({
 commented: true, commentId: (body && body.id) || headerId || null,
 postUrn: urn, actor: actor,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
