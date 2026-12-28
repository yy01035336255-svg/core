/* الأتمتة — Viber (رسالة بوت)
 بيبعت رسالة نص أو صورة على Viber عن طريق Bot API.
 التوكن من ctx.secrets (viberToken). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var CODES = {
 1: 'الرابط المرسل غلط.',
 2: 'توكن Viber غلط أو اتبطّل.',
 3: 'بيانات الرسالة ناقصة أو غلط.',
 5: 'المستلم مش موجود.',
 6: 'خطأ داخلي في Viber — جرّب تاني.',
 12: 'المستخدم مش مشترك في البوت (لازم يفتحه ويضغط Start الأول).'
};

var node = {
 id: 'viber',
 group: 'تواصل',
 name: 'فايبر (Viber)',
 icon: '📞',
 color: '#7360f2',
 description: 'يبعت رسالة نص أو صورة على Viber من بوت رسمي.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'viberToken',
 help: 'Auth token من لوحة مطوّري Viber (bots).' },
 { key: 'receiver', label: 'معرّف المستلم', type: 'text', required: true, default: '',
 help: 'Viber user id اللي وصلك من الويب هوك (مش رقم التليفون).' },
 { key: 'mode', label: 'نوع الرسالة', type: 'select', required: true, default: 'text',
 options: [{ value: 'text', label: 'نص' }, { value: 'picture', label: 'صورة' }] },
 { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}',
 help: 'الحد ٧٠٠٠ حرف.' },
 { key: 'media', label: 'رابط الصورة', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'picture' }, help: 'JPEG مباشر، بحد أقصى ١ ميجا.' },
 { key: 'senderName', label: 'اسم المرسل', type: 'text', required: false, default: '',
 help: 'اسم يظهر فوق الرسالة.' }
 ],

 subtitle: function (p) { return 'Viber → ' + (p && p.receiver ? p.receiver : ''); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'viberToken';
 var token = secrets[keyName] || secrets.viberToken || '';
 if (!token) return fail('توكن Viber مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var receiver = String(p.receiver || '').trim();
 if (!receiver) return fail('معرّف المستلم مطلوب');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var text = String(template(p.text, scope) || '');
 if (!text.trim()) return fail('النص فاضي');
 if (text.length > 7000) return fail('رسالة Viber أطول من ٧٠٠٠ حرف');

 var payload = { receiver: receiver, min_api_version: 7, type: p.mode === 'picture' ? 'picture' : 'text', text: text };
 if (p.senderName) payload.sender = { name: String(p.senderName).slice(0, 28) };
 if (p.mode === 'picture') {
 var media = String(template(p.media, scope) || '').trim();
 if (!/^https?:\/\//i.test(media)) return fail('رابط الصورة مطلوب ولازم يبدأ بـ http(s)');
 payload.media = media;
 }

 var res = await httpCall(ctx, {
 url: 'https://chatapi.viber.com/pa/send_message',
 method: 'POST',
 headers: { 'Content-Type': 'application/json', 'X-Viber-Auth-Token': token },
 body: JSON.stringify(payload), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 var status = body && typeof body.status === 'number' ? body.status : null;
 if (!res.ok || !body || status !== 0) {
 var hint = status != null && CODES[status] ? ' — ' + CODES[status] : '';
 return fail(scrub('Viber رفض الطلب: ' + ((body && body.status_message) || ('HTTP ' + res.status)) + hint, secrets),
 { status: res.status, viberStatus: status });
 }

 return ok({
 sent: true, receiver: receiver, mode: p.mode || 'text',
 messageToken: (body && body.message_token) || null,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
