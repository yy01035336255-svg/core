/* الأتمتة — LINE Messaging API
 بيبعت رسالة نص أو صورة على LINE (بشكل push أو رد على رسالة).
 التوكن من ctx.secrets (lineToken — Channel access token). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function lnError(body, res, secrets) {
 var msg = (body && (body.message || (body.details && body.details[0] && body.details[0].message))) || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (res.status === 401) hint = ' — توكن LINE غلط أو اتبطّل.';
 else if (res.status === 403) hint = ' — التوكن مش معاه صلاحية الإرسال للهدف ده.';
 else if (res.status === 400) hint = ' — راجع معرّف المستخدم (userId) أو إن الرد في وقته.';
 else if (res.status === 429) hint = ' — تجاوزت حد LINE، استنى شوية.';
 return fail(scrub('LINE رفض الطلب: ' + msg + hint, secrets), { status: res.status });
}

var node = {
 id: 'line',
 group: 'تواصل',
 name: 'لاين (LINE)',
 icon: '💚',
 color: '#06c755',
 description: 'يبعت رسالة نص أو صورة على LINE — لمستخدم أو جروب.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'lineToken',
 help: 'Channel access token من LINE Developers.' },
 { key: 'mode', label: 'طريقة الإرسال', type: 'select', required: true, default: 'push',
 options: [
 { value: 'push', label: 'إرسال مباشر (push)' },
 { value: 'reply', label: 'رد على رسالة (reply)' }
 ] },
 { key: 'to', label: 'معرّف المستلم (userId / groupId)', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'push' }, help: 'U... للمستخدم أو C... للجروب.' },
 { key: 'replyToken', label: 'توكن الرد', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'reply' }, help: 'من الويب هوك — صلاحيته دقايق قليلة.' },
 { key: 'msgType', label: 'نوع الرسالة', type: 'select', required: true, default: 'text',
 options: [{ value: 'text', label: 'نص' }, { value: 'image', label: 'صورة' }] },
 { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}',
 showIf: { field: 'msgType', equals: 'text' }, help: 'الحد ٥٠٠٠ حرف.' },
 { key: 'imageUrl', label: 'رابط الصورة', type: 'text', required: true, default: '',
 showIf: { field: 'msgType', equals: 'image' }, help: 'HTTPS — JPEG أو PNG، بحد أقصى ١٠ ميجا.' },
 { key: 'previewUrl', label: 'رابط صورة مصغّرة', type: 'text', required: false, default: '',
 showIf: { field: 'msgType', equals: 'image' } }
 ],

 subtitle: function (p) { return 'LINE → ' + (p && p.to ? p.to : (p && p.mode === 'reply' ? 'رد' : '')); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'lineToken';
 var token = secrets[keyName] || secrets.lineToken || '';
 if (!token) return fail('توكن LINE مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var message;
 if (p.msgType === 'image') {
 var imageUrl = String(template(p.imageUrl, scope) || '').trim();
 if (!/^https:\/\//i.test(imageUrl)) return fail('رابط الصورة مطلوب ولازم يبدأ بـ https');
 message = { type: 'image', originalContentUrl: imageUrl,
 previewImageUrl: String(template(p.previewUrl || imageUrl, scope) || imageUrl) };
 } else {
 var text = String(template(p.text, scope) || '');
 if (!text.trim()) return fail('النص فاضي');
 if (text.length > 5000) return fail('رسالة LINE أطول من ٥٠٠٠ حرف');
 message = { type: 'text', text: text };
 }

 var payload, url;
 if (p.mode === 'reply') {
 if (!p.replyToken) return fail('توكن الرد مطلوب في وضع الرد');
 url = 'https://api.line.me/v2/bot/message/reply';
 payload = { replyToken: String(p.replyToken), messages: [message] };
 } else {
 if (!p.to) return fail('معرّف المستلم مطلوب');
 url = 'https://api.line.me/v2/bot/message/push';
 payload = { to: String(p.to), messages: [message] };
 }

 var res = await httpCall(ctx, {
 url: url, method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
 body: JSON.stringify(payload), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok || (body && body.message)) return lnError(body, res, secrets);

 return ok({
 sent: true, mode: p.mode || 'push', msgType: p.msgType || 'text',
 to: p.mode === 'reply' ? null : String(p.to || ''),
 requestId: null,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
