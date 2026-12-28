/* الأتمتة — WeChat (Official Account)
 بياخد access_token من AppID + AppSecret وبيبعت رسالة نص (خدمة عملاء) أو قالب.
 المفاتيح من ctx.secrets (wechatAppId / wechatSecret). عمرها ما تظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var ERRS = {
 40001: 'AppSecret غلط — راجع بيانات التطبيق في WeChat.',
 40013: 'AppID غلط.',
 40003: 'OpenID المستلم غلط.',
 43004: 'المستخدم مش متابع الحساب (مطلوب للرسائل النصية).',
 45015: 'عدّت ٤٨ ساعة من آخر تفاعل للمستخدم — لازم قالب.',
 45047: 'تجاوزت حد الرسائل للعميل الواحد.',
 48001: 'الحساب مش معاه صلاحية إرسال الرسائل دي (نوع الحساب).'
};

var node = {
 id: 'wechat',
 group: 'تواصل',
 name: 'ويتشات (WeChat)',
 icon: '🟢',
 color: '#07c160',
 description: 'يبعت رسالة على WeChat Official Account — نص أو قالب (Template Message).',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'appIdKey', label: 'اسم مفتاح AppID', type: 'text', required: false, default: 'wechatAppId' },
 { key: 'secretKey', label: 'اسم مفتاح AppSecret', type: 'text', required: false, default: 'wechatSecret' },
 { key: 'mode', label: 'نوع الرسالة', type: 'select', required: true, default: 'text',
 options: [
 { value: 'text', label: 'نص (خدمة عملاء)' },
 { value: 'template', label: 'قالب (Template)' }
 ] },
 { key: 'openId', label: 'OpenID المستلم', type: 'text', required: true, default: '' },
 { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}',
 showIf: { field: 'mode', equals: 'text' }, help: 'الحد ٢٠٤٨ حرف.' },
 { key: 'templateId', label: 'معرّف القالب', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'template' } },
 { key: 'templateData', label: 'بيانات القالب', type: 'code', required: true, default: '{"first":{"value":"مرحبا"},"keyword1":{"value":"طلبك"},"remark":{"value":"شكرًا"}}',
 showIf: { field: 'mode', equals: 'template' }, help: 'JSON: كل مفتاح فيه value.' },
 { key: 'url', label: 'رابط عند الضغط', type: 'text', required: false, default: '' }
 ],

 subtitle: function (p) { return (p && p.mode === 'template' ? 'قالب' : 'نص') + ' → ' + (p && p.openId ? p.openId : 'WeChat'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var appId = secrets[p.appIdKey || 'wechatAppId'] || secrets.wechatAppId || '';
 var secret = secrets[p.secretKey || 'wechatSecret'] || secrets.wechatSecret || '';
 if (!appId) return fail('AppID بتاع WeChat مش مضبوط — ضيفه من إعدادات المنصة');
 if (!secret) return fail('AppSecret بتاع WeChat مش مضبوط — ضيفه من إعدادات المنصة');
 if (!p.openId) return fail('OpenID المستلم مطلوب');

 var tokenRes = await httpCall(ctx, {
 url: 'https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=' + encodeURIComponent(appId) + '&secret=' + encodeURIComponent(secret),
 method: 'GET', timeoutMs: 20000
 });
 if (tokenRes.error) return fail(scrub(tokenRes.error, secrets));
 var tb = parseJson(tokenRes.text).value;
 if (!tb || !tb.access_token) {
 var code = tb && tb.errcode;
 return fail(scrub('WeChat رفض بيانات التطبيق: ' + ((code && ERRS[code]) || (tb && tb.errmsg) || ('HTTP ' + tokenRes.status)), secrets), { errcode: code || null });
 }
 var accessToken = tb.access_token;

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var url, payload;
 if (p.mode === 'template') {
 var data = parseJson(String(template(p.templateData || '{}', scope) || '{}'));
 if (!data.ok) return fail('بيانات القالب مش JSON صالح');
 url = 'https://api.weixin.qq.com/cgi-bin/message/template/send?access_token=' + encodeURIComponent(accessToken);
 payload = { touser: String(p.openId), template_id: String(p.templateId), data: data.value };
 if (p.url) payload.url = String(p.url);
 } else {
 var text = String(template(p.text, scope) || '');
 if (!text.trim()) return fail('النص فاضي');
 if (text.length > 2048) return fail('رسالة WeChat أطول من ٢٠٤٨ حرف');
 url = 'https://api.weixin.qq.com/cgi-bin/message/custom/send?access_token=' + encodeURIComponent(accessToken);
 payload = { touser: String(p.openId), msgtype: 'text', text: { content: text } };
 }

 var res = await httpCall(ctx, {
 url: url, method: 'POST', headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify(payload), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var b = parseJson(res.text).value;
 if (!res.ok || !b || (b.errcode && b.errcode !== 0)) {
 var c = b && b.errcode;
 return fail(scrub('WeChat رفض الرسالة: ' + ((c && ERRS[c]) || (b && b.errmsg) || ('HTTP ' + res.status)), secrets), { errcode: c || null });
 }

 return ok({
 sent: true, mode: p.mode || 'text', openId: String(p.openId),
 msgId: (b && b.msgid) || null,
 keyMasked: maskSecret(secret)
 });
 }
};

export default node;
