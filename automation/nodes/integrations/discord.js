/* الأتمتة — تكامل Discord (رسالة عبر ويب هوك)
 الويب هوك بيتحفظ في ctx.secrets (افتراضيًا discordWebhook) وعمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
 id: 'discord',
 group: 'تواصل',
 name: 'ديسكورد (ويب هوك)',
 icon: '🎮',
 color: '#5865f2',
 description: 'يبعت رسالة على قناة ديسكورد عبر ويب هوك.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'discordWebhook',
 help: 'رابط الويب هوك بيتحفظ كمفتاح في إعدادات اللوحة.' },
 { key: 'content', label: 'نص الرسالة', type: 'code', required: true, default: '{{input}}',
 help: 'تقدر تستخدم {{input.field}}.' },
 { key: 'username', label: 'اسم العرض', type: 'text', required: false, default: '',
 help: 'اختياري — اسم يظهر بدل اسم الويب هوك.' },
 { key: 'threadId', label: 'معرّف الـ thread', type: 'text', required: false, default: '',
 help: 'اختياري — لو عايز يرد جوه thread.' },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
 ],

 subtitle: function (p) { return (p && p.threadId ? 'رسالة في thread' : 'رسالة على ديسكورد'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'discordWebhook';
 var hook = secrets[keyName] || secrets.discordWebhook || '';
 if (!hook) return fail('ويب هوك ديسكورد مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');

 var url = String(hook).trim();
 if (!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//i.test(url)) {
 return fail('رابط الويب هوك مش شكله صح — انسخه من Discord: Server Settings → Integrations → Webhooks.');
 }

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var content = template(p.content, scope);
 if (!String(content || '').trim()) return fail('نص الرسالة فاضي');
 if (String(content).length > 2000) return fail('رسالة ديسكورد حدها 2000 حرف — قصّرها');

 var qs = ['wait=true'];
 var threadId = template(p.threadId || '', scope).trim();
 if (threadId) qs.push('thread_id=' + encodeURIComponent(threadId));
 var payload = { content: content, allowed_mentions: { parse: [] } };
 var username = template(p.username || '', scope).trim();
 if (username) payload.username = username;

 var res = await httpCall(ctx, { url: url + (url.indexOf('?') === -1 ? '?' : '&') + qs.join('&'),
 method: 'POST', headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify(payload), timeoutMs: Number(p.timeoutMs) || 20000 });
 if (res.error) return fail(scrub(res.error, secrets));

 var body = parseJson(res.text).value;
 if (!res.ok) {
 var msg = (body && (body.message || body.error)) || String(res.text || '').slice(0, 200) || ('HTTP ' + res.status);
 if (res.status === 404) msg = 'الويب هوك مش موجود — ممكن اتمسح من السيرفر';
 if (res.status === 401 || res.status === 403) msg = 'الويب هوك مش صالح أو اتلغى';
 return fail(scrub('ديسكورد رفض الطلب: ' + msg, secrets), { status: res.status });
 }

 return ok({ sent: true, messageId: (body && body.id) || null,
 channelId: (body && body.channel_id) || null,
 threadId: threadId || null, keyMasked: maskSecret(url) });
 }
};

export default node;
