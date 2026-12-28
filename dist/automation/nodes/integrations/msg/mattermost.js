/* الأتمتة — Mattermost
 بيبعت رسالة على قناة في Mattermost: ويب هوك جاهز أو REST بتوكن بوت.
 المفاتيح من ctx.secrets (mattermostWebhook أو mattermostToken).
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var node = {
 id: 'mattermost',
 group: 'تواصل',
 name: 'ماترموست (Mattermost)',
 icon: '🧩',
 color: '#1e325c',
 description: 'يبعت رسالة على قناة Mattermost — ويب هوك أو بوت.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'طريقة الإرسال', type: 'select', required: true, default: 'webhook',
 options: [
 { value: 'webhook', label: 'ويب هوك جاهز' },
 { value: 'bot', label: 'بوت بتوكن' }
 ] },
 { key: 'webhookKey', label: 'اسم مفتاح الويب هوك', type: 'text', required: false, default: 'mattermostWebhook',
 showIf: { field: 'mode', equals: 'webhook' }, help: 'الرابط الكامل للويب هوك.' },
 { key: 'baseUrl', label: 'عنوان السيرفر', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'bot' }, placeholder: 'https://chat.example.com' },
 { key: 'channelId', label: 'معرّف القناة', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'bot' }, help: 'معرّف القناة مش اسمها.' },
 { key: 'channel', label: 'القناة (للويب هوك)', type: 'text', required: false, default: '', placeholder: 'town-square' },
 { key: 'text', label: 'نص الرسالة', type: 'code', required: true, default: '{{input}}' },
 { key: 'username', label: 'اسم العرض', type: 'text', required: false, default: '' }
 ],

 subtitle: function (p) { return (p && p.mode === 'bot' ? 'بوت' : 'ويب هوك') + ' → Mattermost'; },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var text = String(template(p.text, scope) || '');
 if (!text.trim()) return fail('نص الرسالة فاضي');

 var url, headers = { 'Content-Type': 'application/json' }, payload, secretUsed = '';
 if (p.mode === 'bot') {
 var base = String(p.baseUrl || '').replace(/\/+$/, '');
 if (!/^https?:\/\//i.test(base)) return fail('عنوان السيرفر مطلوب ولازم يبدأ بـ http(s)');
 var token = secrets.mattermostToken || '';
 if (!token) return fail('توكن Mattermost مش مضبوط — ضيفه من إعدادات المنصة (mattermostToken)');
 if (!p.channelId) return fail('معرّف القناة مطلوب');
 secretUsed = token;
 url = base + '/api/v4/posts';
 headers.Authorization = 'Bearer ' + token;
 payload = { channel_id: String(p.channelId), message: text };
 } else {
 var hook = secrets[p.webhookKey || 'mattermostWebhook'] || secrets.mattermostWebhook || '';
 if (!hook) return fail('رابط ويب هوك Mattermost مش مضبوط — ضيفه من إعدادات المنصة');
 secretUsed = hook;
 url = hook;
 payload = { text: text };
 if (p.channel) payload.channel = String(p.channel);
 if (p.username) payload.username = String(p.username);
 }

 var res = await httpCall(ctx, { url: url, method: 'POST', headers: headers, body: JSON.stringify(payload), timeoutMs: 30000 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('Mattermost رفض الطلب: ' + ((body && (body.message || body.detailed_error)) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 return ok({
 sent: true, mode: p.mode || 'webhook',
 postId: (body && body.id) || null,
 channel: p.channel || p.channelId || null,
 keyMasked: secretUsed ? maskSecret(secretUsed) : null
 });
 }
};

export default node;
