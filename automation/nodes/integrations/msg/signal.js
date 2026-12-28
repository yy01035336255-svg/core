/* الأتمتة — Signal (عن طريق signal-cli REST API)
 بيبعت رسالة Signal من رقم متسجّل على سيرفر signal-cli-rest-api بتاعك.
 محتاج عنوان السيرفر + رقم المرسل في ctx.secrets (signalNumber).
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var node = {
 id: 'signal',
 group: 'تواصل',
 name: 'سيجنال (Signal)',
 icon: '🔒',
 color: '#3a76f0',
 description: 'يبعت رسالة Signal من رقم متسجّل — عن طريق سيرفر signal-cli-rest-api بتاعك.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'baseUrl', label: 'عنوان سيرفر signal-cli', type: 'text', required: true, default: '',
 placeholder: 'http://localhost:8080', help: 'السيرفر اللي مشغّل signal-cli-rest-api.' },
 { key: 'numberKey', label: 'اسم مفتاح الرقم', type: 'text', required: false, default: 'signalNumber' },
 { key: 'recipients', label: 'المستلمون', type: 'text', required: true, default: '',
 placeholder: '+201012345678', help: 'رقم أو أكتر بفاصلة، بكود الدولة و +.' },
 { key: 'message', label: 'نص الرسالة', type: 'code', required: true, default: '{{input}}' },
 { key: 'attachment', label: 'مرفق (base64)', type: 'code', required: false, default: '',
 help: 'اختياري — صورة أو ملف بصيغة data:image/png;base64,... أو base64 خام.' }
 ],

 subtitle: function (p) { return 'Signal → ' + (p && p.recipients ? p.recipients : ''); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var base = String(p.baseUrl || secrets.signalBaseUrl || '').replace(/\/+$/, '');
 if (!/^https?:\/\//i.test(base)) return fail('عنوان سيرفر signal-cli مطلوب — مثال: http://localhost:8080');
 var sender = secrets[p.numberKey || 'signalNumber'] || secrets.signalNumber || '';
 if (!sender) return fail('رقم المرسل بتاع Signal مش مضبوط — ضيفه من إعدادات اللوحة (signalNumber)');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var message = String(template(p.message, scope) || '');
 if (!message.trim()) return fail('نص الرسالة فاضي');
 var recipients = String(template(p.recipients, scope) || '').split(',')
 .map(function (s) { return s.trim(); }).filter(Boolean);
 if (!recipients.length) return fail('المستلمون مطلوبين (رقم أو أكتر بفاصلة)');

 var payload = { message: message, number: sender, recipients: recipients };
 var att = String(p.attachment || '').trim();
 if (att) payload.base64_attachments = [att.indexOf('base64,') !== -1 ? att.split('base64,')[1] : att];

 var res = await httpCall(ctx, {
 url: base + '/v2/send', method: 'POST', headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify(payload), timeoutMs: 45000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('سيرفر Signal رفض الطلب: ' + ((body && (body.error || body.message)) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 return ok({
 sent: true, recipients: recipients.length,
 timestamp: (body && body.timestamp) || null,
 keyMasked: maskSecret(sender)
 });
 }
};

export default node;
