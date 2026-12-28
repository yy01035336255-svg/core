/* الأتمتة — ديسكورد: رسالة ببوت (Bot API)
 بيبعت رسالة أو كارت Embed في قناة عن طريق توكن بوت. التوكن من ctx.secrets (discordBotToken).
 المفتاح عمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://discord.com/api/v10';

function dcError(body, res, secrets) {
 var msg = (body && (body.message || (body.error && body.error.message))) || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var code = body && body.code;
 var hint = '';
 if (res.status === 401) hint = ' — توكن البوت غلط أو اتبطّل.';
 else if (res.status === 403) hint = ' — البوت مش عنده صلاحية إرسال في القناة دي.';
 else if (res.status === 404) hint = ' — القناة مش موجودة أو البوت مش عضو في السيرفر.';
 else if (code === 50035) hint = ' — الرسالة أطول من ٢٠٠٠ حرف أو الـ embed غلط.';
 else if (res.status === 429) hint = ' — تجاوزت حد ديسكورد، استنى شوية.';
 return fail(scrub('ديسكورد رفض الطلب: ' + msg + hint, secrets), { status: res.status, code: code || null });
}

var node = {
 id: 'discord-bot',
 group: 'تواصل',
 name: 'ديسكورد — بوت',
 icon: '🎮',
 color: '#5865f2',
 description: 'يبعت رسالة أو كارت Embed في قناة ديسكورد عن طريق بوت.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'discordBotToken',
 help: 'توكن البوت من Discord Developer Portal.' },
 { key: 'channelId', label: 'معرّف القناة', type: 'text', required: true, default: '',
 help: 'من رابط القناة: آخر رقم بعد /channels/السيرفر/.' },
 { key: 'mode', label: 'الشكل', type: 'select', required: true, default: 'text',
 options: [
 { value: 'text', label: 'نص' },
 { value: 'embed', label: 'كارت Embed' }
 ] },
 { key: 'content', label: 'نص الرسالة', type: 'code', required: false, default: '{{input}}',
 showIf: { field: 'mode', equals: 'text' } },
 { key: 'embedTitle', label: 'عنوان الكارت', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'embed' } },
 { key: 'embedBody', label: 'نص الكارت', type: 'code', required: true, default: '{{input}}',
 showIf: { field: 'mode', equals: 'embed' } },
 { key: 'embedUrl', label: 'رابط الكارت', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'embed' } },
 { key: 'embedColor', label: 'لون الكارت', type: 'text', required: false, default: '#5865f2',
 showIf: { field: 'mode', equals: 'embed' }, help: 'كود لون زي #5865f2.' },
 { key: 'replyTo', label: 'رد على رسالة (id)', type: 'text', required: false, default: '' }
 ],

 subtitle: function (p) { return 'بوت → قناة ' + (p && p.channelId ? p.channelId : ''); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'discordBotToken';
 var token = secrets[keyName] || secrets.discordBotToken || '';
 if (!token) return fail('توكن بوت ديسكورد مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var channelId = String(p.channelId || '').trim();
 if (!channelId) return fail('معرّف القناة مطلوب');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var payload = {};
 if (p.mode === 'embed') {
 var color = String(p.embedColor || '#5865f2').replace('#', '');
 var dec = parseInt(color, 16);
 payload.embeds = [{
 title: String(template(p.embedTitle, scope) || '').slice(0, 256),
 description: String(template(p.embedBody, scope) || '').slice(0, 4000),
 color: isNaN(dec) ? 5793266 : dec
 }];
 if (p.embedUrl) payload.embeds[0].url = String(template(p.embedUrl, scope));
 var top = template(p.content || '', scope);
 if (String(top || '').trim()) payload.content = String(top).slice(0, 2000);
 } else {
 var content = template(p.content, scope);
 if (!String(content || '').trim()) return fail('نص الرسالة فاضي');
 if (String(content).length > 2000) return fail('رسالة ديسكورد أطول من ٢٠٠٠ حرف — قصّرها');
 payload.content = content;
 }
 if (p.replyTo) payload.message_reference = { message_id: String(p.replyTo) };

 var res = await httpCall(ctx, {
 url: API + '/channels/' + encodeURIComponent(channelId) + '/messages',
 method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: 'Bot ' + token },
 body: JSON.stringify(payload), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok || !body || (body.message && /Unauthorized/i.test(String(body.message)))) return dcError(body, res, secrets);

 return ok({
 sent: true, mode: p.mode || 'text', channelId: channelId,
 messageId: (body && body.id) || null,
 jumpUrl: body && body.id
 ? 'https://discord.com/channels/' + (body.guild_id || '@me') + '/' + (body.channel_id || channelId) + '/' + body.id
 : null,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
