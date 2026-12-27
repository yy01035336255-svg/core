/* الأتمتة — تكامل Telegram (رسالة / ملف)
 بيستخدم Bot API بتوكن من ctx.secrets (افتراضيًا telegramToken). التوكن في رابط الطلب
 وبيمسح من أي خطأ قبل ما يظهر. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

function tgError(desc) {
 var d = String(desc || '');
 var map = {
 'Unauthorized': 'التوكن غلط أو اتبطّل — راجع مفتاح تليجرام في إعدادات اللوحة.',
 'chat not found': 'الشات مش موجود — راجع chatId (للقناة: @اسم_القناة بعد ما تضيف البوت فيها).',
 'bot was blocked by the user': 'المستخدم عامل بلوك للبوت.',
 'Forbidden: bot is not a member of the channel chat': 'البوت مش عضو في القناة — ضيفه أدمن فيها.',
 'Forbidden: bot was kicked from the group chat': 'البوت اتشال من الجروب.',
 'Bad Request: message text is empty': 'نص الرسالة فاضي.',
 'Bad Request: chat_id is empty': 'chatId مطلوب.',
 'Bad Request: wrong file identifier/HTTP URL specified': 'رابط الملف مش مقبول — لازم رابط مباشر للتحميل.',
 'Request Entity Too Large': 'الملف أكبر من حد تليجرام (50 ميجا للبوت).'
 };
 if (map[d]) return map[d];
 if (/too many requests/i.test(d)) return 'تجاوزت حد تليجرام — استنى شوية وجرّب تاني.';
 return 'تليجرام رفض الطلب: ' + d;
}

var node = {
 id: 'telegram',
 group: 'تواصل',
 name: 'تليجرام',
 icon: '✈️',
 color: '#229ed9',
 description: 'يبعت رسالة أو ملف على تليجرام من بوت.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'message',
 options: [{ value: 'message', label: 'إرسال رسالة' }, { value: 'file', label: 'إرسال ملف' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'telegramToken',
 help: 'توكن البوت من BotFather.' },
 { key: 'chatId', label: 'الشات', type: 'text', required: true, default: '',
 placeholder: '@my_channel أو 123456789', help: 'الرقم أو @اسم القناة.' },
 { key: 'text', label: 'نص الرسالة', type: 'code', required: true, default: '{{input}}',
 showIf: { field: 'mode', equals: 'message' }, help: 'تقدر تستخدم {{input.field}}.' },
 { key: 'fileUrl', label: 'رابط الملف', type: 'text', required: true, default: '',
 placeholder: 'https://example.com/file.pdf', showIf: { field: 'mode', equals: 'file' },
 help: 'رابط مباشر — تليجرام بيحمّل الملف بنفسه.' },
 { key: 'asPhoto', label: 'يبعته كصورة', type: 'boolean', required: false, default: false,
 showIf: { field: 'mode', equals: 'file' }, help: 'لو مقفول بيتبعت كملف مستند.' },
 { key: 'caption', label: 'تعليق على الملف', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'file' } },
 { key: 'parseMode', label: 'تنسيق النص', type: 'select', required: false, default: '',
 options: [{ value: '', label: 'نص عادي' }, { value: 'HTML', label: 'HTML' }, { value: 'Markdown', label: 'Markdown' }],
 showIf: { field: 'mode', equals: 'message' } },
 { key: 'silent', label: 'بدون صوت', type: 'boolean', required: false, default: false }
 ],

 subtitle: function (p) {
 if (!p) return 'تليجرام';
 return (p.mode === 'file' ? 'ملف → ' : 'رسالة → ') + (p.chatId || '');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'telegramToken';
 var token = secrets[keyName] || secrets.telegramToken || '';
 if (!token) return fail('توكن تليجرام مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var chatId = template(p.chatId, scope).trim();
 if (!chatId) return fail('الشات (chatId) مطلوب');

 var mode = p.mode || 'message';
 var method, payload;
 if (mode === 'file') {
 var fileUrl = template(p.fileUrl, scope).trim();
 if (!fileUrl || !/^https?:\/\//i.test(fileUrl)) return fail('رابط الملف مطلوب ولازم يبدأ بـ http');
 method = p.asPhoto ? 'sendPhoto' : 'sendDocument';
 payload = { chat_id: chatId, caption: template(p.caption || '', scope), disable_notification: !!p.silent };
 payload[p.asPhoto ? 'photo' : 'document'] = fileUrl;
 } else {
 var text = template(p.text, scope);
 if (!String(text || '').trim()) return fail('نص الرسالة فاضي');
 if (String(text).length > 4096) return fail('الرسالة أطول من 4096 حرف — قصّرها أو قسّمها');
 method = 'sendMessage';
 payload = { chat_id: chatId, text: text, disable_notification: !!p.silent };
 if (p.parseMode) payload.parse_mode = p.parseMode;
 }

 var res = await httpCall(ctx, { url: 'https://api.telegram.org/bot' + token + '/' + method,
 method: 'POST', headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify(payload), timeoutMs: 30000 });
 if (res.error) return fail(scrub(res.error, secrets));

 var body = parseJson(res.text).value;
 if (!res.ok || !body || body.ok === false) {
 var desc = (body && body.description) || ('HTTP ' + res.status);
 return fail(scrub(tgError(desc), secrets), { status: res.status });
 }
 var r = body.result || {};
 return ok({ mode: mode, sent: true, messageId: r.message_id || null,
 chatId: (r.chat && r.chat.id) || chatId, date: r.date || null,
 fileName: (r.document && r.document.file_name) || null, keyMasked: maskSecret(token) });
 }
};

export default node;
