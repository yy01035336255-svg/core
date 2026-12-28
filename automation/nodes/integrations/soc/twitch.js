/* الأتمتة — Twitch: رسالة في الشات أو حالة البث
 بيبعت رسالة في شات قناة Twitch، أو يجيب حالة البث الحالية.
 التوكن من ctx.secrets (twitchClientId / twitchToken). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.twitch.tv/helix';

function twError(res, body, secrets) {
 var msg = (body && (body.message || (body.error && body.error.message))) || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (res.status === 401) hint = ' — التوكن انتهى، جدّده.';
 else if (res.status === 403) hint = ' — التوكن مش معاه صلاحية user:write:chat أو user:read:chat.';
 else if (res.status === 400) hint = ' — راجع معرّفات البث والمرسل.';
 else if (res.status === 429) hint = ' — تجاوزت حد Twitch، استنى شوية.';
 return fail(scrub('Twitch رفض الطلب: ' + msg + hint, secrets), { status: res.status });
}

var node = {
 id: 'twitch',
 group: 'سوشيال ميديا',
 name: 'تويتش (Twitch)',
 icon: '🟣',
 color: '#9146ff',
 description: 'يبعت رسالة في شات قناة Twitch، أو يجيب حالة البث الحالية.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'clientIdKey', label: 'اسم مفتاح Client ID', type: 'text', required: false, default: 'twitchClientId' },
 { key: 'tokenKey', label: 'اسم مفتاح التوكن', type: 'text', required: false, default: 'twitchToken',
 help: 'User access token (مش app token) — عشان الشات.' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'chat',
 options: [
 { value: 'chat', label: 'رسالة في الشات' },
 { value: 'status', label: 'حالة البث' }
 ] },
 { key: 'broadcasterId', label: 'معرّف صاحب القناة', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'chat' } },
 { key: 'senderId', label: 'معرّف المرسل', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'chat' }, help: 'معرّف الحساب اللي هيبعت (حسابك).' },
 { key: 'message', label: 'الرسالة', type: 'code', required: true, default: '{{input}}',
 showIf: { field: 'mode', equals: 'chat' }, help: 'الحد ٥٠٠ حرف.' },
 { key: 'login', label: 'اسم القناة (login)', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'status' } }
 ],

 subtitle: function (p) { return (p && p.mode === 'status' ? 'حالة بث' : 'شات') + ' → Twitch'; },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var clientId = secrets[p.clientIdKey || 'twitchClientId'] || secrets.twitchClientId || '';
 var token = secrets[p.tokenKey || 'twitchToken'] || secrets.twitchToken || '';
 if (!clientId) return fail('Client ID بتاع Twitch مش مضبوط — ضيفه من إعدادات اللوحة (twitchClientId)');
 if (!token) return fail('توكن Twitch مش مضبوط — ضيفه من إعدادات اللوحة (twitchToken)');

 var headers = { Authorization: 'Bearer ' + token, 'Client-Id': clientId, 'Content-Type': 'application/json' };
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };

 if (p.mode === 'status') {
 if (!p.login) return fail('اسم القناة (login) مطلوب');
 var st = await httpCall(ctx, {
 url: API + '/streams?user_login=' + encodeURIComponent(String(p.login)),
 method: 'GET', headers: headers, timeoutMs: 30000
 });
 if (st.error) return fail(scrub(st.error, secrets));
 var sb = parseJson(st.text).value;
 if (!st.ok) return twError(st, sb, secrets);
 var stream = (sb && sb.data && sb.data[0]) || null;
 return ok({
 live: !!stream, login: String(p.login),
 title: stream ? stream.title : null,
 game: stream ? stream.game_name : null,
 viewers: stream ? stream.viewer_count : 0,
 startedAt: stream ? stream.started_at : null,
 url: 'https://twitch.tv/' + String(p.login),
 keyMasked: maskSecret(token)
 });
 }

 if (!p.broadcasterId) return fail('معرّف صاحب القناة مطلوب');
 if (!p.senderId) return fail('معرّف المرسل مطلوب');
 var message = String(template(p.message, scope) || '');
 if (!message.trim()) return fail('الرسالة فاضية');
 if (message.length > 500) return fail('رسالة الشات أطول من ٥٠٠ حرف');

 var res = await httpCall(ctx, {
 url: API + '/chat/messages', method: 'POST', headers: headers,
 body: JSON.stringify({
 broadcaster_id: String(p.broadcasterId),
 sender_id: String(p.senderId),
 message: message
 }), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok) return twError(res, body, secrets);
 var d = (body && body.data && body.data[0]) || {};
 if (d.is_sent === false) {
 return fail(scrub('Twitch رفض الرسالة: ' + ((d.drop_reason && (d.drop_reason.message || d.drop_reason.code)) || 'مش عارف السبب'), secrets), { data: d });
 }

 return ok({
 sent: true, messageId: d.message_id || null,
 broadcasterId: String(p.broadcasterId),
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
