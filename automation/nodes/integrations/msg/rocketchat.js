/* الأتمتة — Rocket.Chat
 بيبعت رسالة على قناة في Rocket.Chat: يا إما ويب هوك جاهز، يا إما REST بتوكن.
 المفاتيح من ctx.secrets (rocketchatWebhook أو rocketchatToken + rocketchatUserId).
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var node = {
 id: 'rocketchat',
 group: 'تواصل',
 name: 'روكيت شات (Rocket.Chat)',
 icon: '🚀',
 color: '#f5455c',
 description: 'يبعت رسالة على قناة Rocket.Chat — ويب هوك أو REST.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'طريقة الإرسال', type: 'select', required: true, default: 'webhook',
 options: [
 { value: 'webhook', label: 'ويب هوك جاهز' },
 { value: 'rest', label: 'REST بتوكن' }
 ] },
 { key: 'webhookKey', label: 'اسم مفتاح الويب هوك', type: 'text', required: false, default: 'rocketchatWebhook',
 showIf: { field: 'mode', equals: 'webhook' }, help: 'الرابط الكامل للويب هوك.' },
 { key: 'baseUrl', label: 'عنوان السيرفر', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'rest' }, placeholder: 'https://chat.example.com',
 help: 'من غير / في الآخر.' },
 { key: 'channel', label: 'القناة', type: 'text', required: false, default: '', placeholder: '#general' },
 { key: 'text', label: 'نص الرسالة', type: 'code', required: true, default: '{{input}}' },
 { key: 'username', label: 'اسم العرض', type: 'text', required: false, default: '' }
 ],

 subtitle: function (p) { return (p && p.mode === 'rest' ? 'REST' : 'ويب هوك') + ' → ' + (p && p.channel ? p.channel : 'Rocket.Chat'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var text = String(template(p.text, scope) || '');
 if (!text.trim()) return fail('نص الرسالة فاضي');

 var url, headers = { 'Content-Type': 'application/json' }, payload, secretUsed = '';
 if (p.mode === 'rest') {
 var base = String(p.baseUrl || '').replace(/\/+$/, '');
 if (!/^https?:\/\//i.test(base)) return fail('عنوان السيرفر مطلوب ولازم يبدأ بـ http(s)');
 var token = secrets.rocketchatToken || '';
 var userId = secrets.rocketchatUserId || '';
 if (!token) return fail('توكن Rocket.Chat مش مضبوط — ضيفه من إعدادات اللوحة (rocketchatToken)');
 if (!userId) return fail('معرّف المستخدم بتاع Rocket.Chat مش مضبوط — ضيفه من إعدادات اللوحة (rocketchatUserId)');
 secretUsed = token;
 url = base + '/api/v1/chat.postMessage';
 headers['X-Auth-Token'] = token;
 headers['X-User-Id'] = userId;
 payload = { text: text };
 if (p.channel) payload.channel = String(p.channel);
 if (p.username) payload.alias = String(p.username);
 } else {
 var hook = secrets[p.webhookKey || 'rocketchatWebhook'] || secrets.rocketchatWebhook || '';
 if (!hook) return fail('رابط ويب هوك Rocket.Chat مش مضبوط — ضيفه من إعدادات اللوحة');
 secretUsed = hook;
 url = hook;
 payload = { text: text };
 if (p.channel) payload.channel = String(p.channel);
 if (p.username) payload.username = String(p.username);
 }

 var res = await httpCall(ctx, { url: url, method: 'POST', headers: headers, body: JSON.stringify(payload), timeoutMs: 30000 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 var okFlag = res.ok && (!body || body.success !== false);
 if (!okFlag) {
 return fail(scrub('Rocket.Chat رفض الطلب: ' + ((body && (body.error || body.message)) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 return ok({
 sent: true, mode: p.mode || 'webhook', channel: p.channel || null,
 messageId: (body && body.message && body.message._id) || null,
 keyMasked: secretUsed ? maskSecret(secretUsed) : null
 });
 }
};

export default node;
