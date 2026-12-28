/* الأتمتة — تكامل Slack (رسالة / إنشاء قناة / رد على thread)
 ويب هوك (الأسهل) أو توكن بوت. المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var API = 'https://slack.com/api/';

function slackError(code, secrets) {
 var map = {
 invalid_auth: 'التوكن غلط أو انتهى — راجع مفتاح Slack في إعدادات المنصة.',
 not_authed: 'مفيش توكن — ضيف مفتاح Slack من إعدادات المنصة.',
 account_inactive: 'حساب البوت موقوف.',
 token_revoked: 'التوكن اتلغى — اعمل واحد جديد.',
 missing_scope: 'التوكن ناقصه صلاحية — محتاج chat:write (و channels:manage لإنشاء قناة).',
 not_in_channel: 'البوت مش عضو في القناة — ضيفه الأول أو استخدم ويب هوك.',
 channel_not_found: 'القناة مش موجودة — راجع اسم القناة.',
 is_archived: 'القناة مقفولة (archived).',
 name_taken: 'في قناة بنفس الاسم بالفعل.',
 invalid_name_specials: 'اسم القناة فيه حروف مش مسموحة.',
 invalid_name_required: 'اسم القناة مطلوب.',
 restricted_action: 'صلاحيات الـ workspace بتمنع العملية دي.'
 };
 return map[code] || ('Slack: ' + code);
}

function cleanChannelName(name) {
 return String(name || '').trim().replace(/^#/, '').toLowerCase()
 .replace(/[^a-z0-9\-_]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
}

var node = {
 id: 'slack-bot',
 group: 'تواصل',
 name: 'Slack — رسالة وقناة',
 icon: '💬',
 color: '#4a154b',
 description: 'يبعت رسالة على Slack، ينشئ قناة، أو يرد داخل thread.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'send',
 options: [
 { value: 'send', label: 'إرسال رسالة' },
 { value: 'channel', label: 'إنشاء قناة' },
 { value: 'reply', label: 'رد على thread' }
 ] },
 { key: 'transport', label: 'طريقة الإرسال', type: 'select', required: true, default: 'webhook',
 options: [{ value: 'webhook', label: 'ويب هوك (أسهل)' }, { value: 'bot', label: 'توكن بوت + قناة' }],
 showIf: { field: 'mode', equals: 'send' } },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: '',
 help: 'ويب هوك: slackWebhook · بوت: slackToken. سيبها فاضية للافتراضي.' },
 { key: 'channel', label: 'القناة', type: 'text', required: true, default: '',
 placeholder: '#general', showIf: { field: 'mode', in: ['reply', 'channel'] },
 help: 'في إنشاء قناة: الاسم من غير #.' },
 { key: 'channelBot', label: 'القناة', type: 'text', required: true, default: '',
 placeholder: '#general', showIf: { field: 'mode', equals: 'send' }, help: 'مطلوبة لو الطريقة توكن بوت.' },
 { key: 'text', label: 'نص الرسالة', type: 'code', required: true, default: '{{input}}',
 showIf: { field: 'mode', in: ['send', 'reply'] }, help: 'تقدر تستخدم {{input.field}}.' },
 { key: 'threadTs', label: 'معرّف الـ thread (ts)', type: 'text', required: true, default: '',
 placeholder: '1712345678.123456', showIf: { field: 'mode', equals: 'reply' },
 help: 'الـ ts بتاع الرسالة الأصلية.' },
 { key: 'isPrivate', label: 'قناة خاصة', type: 'boolean', required: false, default: false,
 showIf: { field: 'mode', equals: 'channel' } },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Slack';
 if (p.mode === 'channel') return 'قناة ' + cleanChannelName(p.channel || '');
 if (p.mode === 'reply') return 'رد في ' + (p.channel || '');
 return (p.transport === 'bot' ? 'بوت ' + (p.channelBot || '') : 'ويب هوك');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var mode = p.mode || 'send';
 var timeoutMs = Number(p.timeoutMs) || 20000;

 if (mode === 'send' && (p.transport || 'webhook') === 'webhook') {
 var hook = secrets[p.keyName || 'slackWebhook'] || secrets.slackWebhook || '';
 if (!hook) return fail('ويب هوك Slack مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + (p.keyName || 'slackWebhook') + ')');
 var wtext = template(p.text, scope);
 if (!String(wtext || '').trim()) return fail('نص الرسالة فاضي');
 var wres = await httpCall(ctx, { url: hook, method: 'POST',
 headers: { 'Content-Type': 'application/json; charset=utf-8' },
 body: JSON.stringify({ text: wtext }), timeoutMs: timeoutMs });
 if (wres.error) return fail(scrub(wres.error, secrets));
 if (!wres.ok) return fail(scrub('Slack رفض الطلب: ' + String(wres.text || wres.status).slice(0, 200), secrets), { status: wres.status });
 return ok({ mode: 'send', transport: 'webhook', sent: true, channel: null, ts: null, keyMasked: maskSecret(hook) });
 }

 var keyName = p.keyName || 'slackToken';
 var token = secrets[keyName] || secrets.slackToken || '';
 if (!token) return fail('توكن بوت Slack مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var headers = { 'Content-Type': 'application/json; charset=utf-8', Authorization: 'Bearer ' + token };
 var url, payload, label;

 if (mode === 'channel') {
 var name = cleanChannelName(template(p.channel, scope));
 if (!name) return fail('اسم القناة مطلوب (حروف إنجليزي أو أرقام وشرطات)');
 url = API + 'conversations.create';
 payload = { name: name, is_private: !!p.isPrivate };
 label = 'إنشاء القناة';
 } else if (mode === 'reply') {
 var rchannel = template(p.channel, scope).trim();
 var rtext = template(p.text, scope);
 var rts = template(p.threadTs, scope).trim();
 if (!rchannel) return fail('القناة مطلوبة');
 if (!rts) return fail('معرّف الـ thread مطلوب');
 if (!String(rtext || '').trim()) return fail('نص الرسالة فاضي');
 url = API + 'chat.postMessage';
 payload = { channel: rchannel, text: rtext, thread_ts: rts };
 label = 'الرد';
 } else {
 var bchannel = template(p.channelBot, scope).trim();
 var btext = template(p.text, scope);
 if (!bchannel) return fail('القناة مطلوبة مع توكن البوت');
 if (!String(btext || '').trim()) return fail('نص الرسالة فاضي');
 url = API + 'chat.postMessage';
 payload = { channel: bchannel, text: btext };
 label = 'الإرسال';
 }

 var res = await httpCall(ctx, { url: url, method: 'POST', headers: headers, body: JSON.stringify(payload), timeoutMs: timeoutMs });
 if (res.error) {
 var msg = scrub(res.error, secrets);
 if (/failed to fetch|networkerror|load failed/i.test(msg)) {
 msg = 'مش قادر أوصل لـ Slack من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return fail(msg);
 }
 var body = parseJson(res.text).value;
 if (!res.ok) return fail(scrub('Slack رفض الطلب: HTTP ' + res.status, secrets), { status: res.status });
 if (!body || body.ok === false) return fail(slackError((body && body.error) || 'unknown_error', secrets));

 if (mode === 'channel') {
 var ch = body.channel || {};
 return ok({ mode: 'channel', created: true, channelId: ch.id || null, name: ch.name || payload.name, private: !!ch.is_private });
 }
 return ok({ mode: mode, sent: true, channel: (body.channel || payload.channel) || null,
 ts: body.ts || null, threadTs: payload.thread_ts || null, keyMasked: maskSecret(token) });
 }
};

export default node;
