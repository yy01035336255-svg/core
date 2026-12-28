/* الأتمتة — تليجرام: رسالة بأزرار (Inline Keyboard)
 بيبعت رسالة ومعاها أزرار روابط أو أزرار كول باك. التوكن من ctx.secrets (telegramToken).
 المفتاح في رابط الطلب وبيتمسح من أي خطأ قبل ما يظهر. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function tgError(desc) {
 var d = String(desc || '');
 var map = {
 'Unauthorized': 'التوكن غلط أو اتبطّل — راجع مفتاح تليجرام في إعدادات المنصة.',
 'chat not found': 'الشات مش موجود — راجع chatId (للقناة: @اسم_القناة بعد ما تضيف البوت فيها).',
 'bot was blocked by the user': 'المستخدم عامل بلوك للبوت.',
 'Forbidden: bot is not a member of the channel chat': 'البوت مش عضو في القناة — ضيفه أدمن فيها.',
 'Bad Request: message text is empty': 'نص الرسالة فاضي.',
 'Bad Request: BUTTON_URL_INVALID': 'في زر رابط مش صالح — لازم يبدأ بـ https://',
 'Bad Request: button text is empty': 'في زر من غير عنوان.'
 };
 if (map[d]) return map[d];
 if (/too many requests/i.test(d)) return 'تجاوزت حد تليجرام — استنى شوية وجرّب تاني.';
 return 'تليجرام رفض الطلب: ' + d;
}

function rowsFrom(v) {
 if (Array.isArray(v)) return v.filter(function (r) { return r && (r.key || r.label) && (r.value || r.url); })
 .map(function (r) { return { text: String(r.key || r.label), value: String(r.value || r.url) }; });
 if (typeof v === 'string' && v.trim()) {
 return v.split('\n').map(function (line) {
 var i = line.indexOf('=');
 if (i < 0) return null;
 return { text: line.slice(0, i).trim(), value: line.slice(i + 1).trim() };
 }).filter(Boolean);
 }
 return [];
}

var node = {
 id: 'telegram-buttons',
 group: 'تواصل',
 name: 'تليجرام — أزرار',
 icon: '🔘',
 color: '#2aabee',
 description: 'يبعت رسالة على تليجرام ومعاها أزرار روابط أو أزرار كول باك.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'telegramToken',
 help: 'توكن البوت من BotFather.' },
 { key: 'chatId', label: 'الشات', type: 'text', required: true, default: '', placeholder: '@my_channel أو 123456789' },
 { key: 'text', label: 'نص الرسالة', type: 'code', required: true, default: '{{input}}', help: 'تقدر تستخدم {{input.field}}.' },
 { key: 'buttons', label: 'الأزرار', type: 'keyvalue', required: true, default: '',
 help: 'كل سطر: العنوان=الرابط. لو القيمة مش رابط بتتبعت كـ callback_data.' },
 { key: 'perRow', label: 'عدد الأزرار في الصف', type: 'number', required: false, default: 2 },
 { key: 'parseMode', label: 'تنسيق النص', type: 'select', required: false, default: '',
 options: [{ value: '', label: 'نص عادي' }, { value: 'HTML', label: 'HTML' }, { value: 'Markdown', label: 'Markdown' }] },
 { key: 'silent', label: 'بدون صوت', type: 'boolean', required: false, default: false }
 ],

 subtitle: function (p) { return 'أزرار → ' + (p && p.chatId ? p.chatId : 'تليجرام'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'telegramToken';
 var token = secrets[keyName] || secrets.telegramToken || '';
 if (!token) return fail('توكن تليجرام مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var chatId = String(template(p.chatId, scope) || '').trim();
 if (!chatId) return fail('الشات (chatId) مطلوب');
 var text = template(p.text, scope);
 if (!String(text || '').trim()) return fail('نص الرسالة فاضي');
 if (String(text).length > 4096) return fail('الرسالة أطول من ٤٠٩٦ حرف — قصّرها أو قسّمها');

 var items = rowsFrom(p.buttons);
 if (!items.length) return fail('الأزرار فاضية — اكتب كل زر في سطر بالشكل: العنوان=الرابط');
 var perRow = Math.max(1, Math.min(8, Number(p.perRow) || 2));
 var keyboard = [];
 for (var i = 0; i < items.length; i += perRow) {
 keyboard.push(items.slice(i, i + perRow).map(function (b) {
 if (/^https?:\/\//i.test(b.value)) return { text: b.text, url: b.value };
 if (/^tg:\/\//i.test(b.value)) return { text: b.text, url: b.value };
 return { text: b.text, callback_data: b.value.slice(0, 64) };
 }));
 }

 var payload = {
 chat_id: chatId,
 text: text,
 disable_notification: !!p.silent,
 reply_markup: { inline_keyboard: keyboard }
 };
 if (p.parseMode) payload.parse_mode = p.parseMode;

 var res = await httpCall(ctx, {
 url: 'https://api.telegram.org/bot' + token + '/sendMessage',
 method: 'POST', headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify(payload), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok || !body || body.ok === false) {
 return fail(scrub(tgError((body && body.description) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }
 var r = (body && body.result) || {};
 return ok({
 sent: true, chatId: (r.chat && r.chat.id) || chatId,
 messageId: r.message_id || null, buttons: items.length, rows: keyboard.length,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
