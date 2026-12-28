/* الأتمتة — تليجرام: وسائط (صورة / فيديو / صوت / ملف / ستيكر / جيف)
 بيبعت الوسيط من رابط مباشر — تليجرام بيحمّله بنفسه. التوكن من ctx.secrets (telegramToken).
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var METHODS = {
 photo: { method: 'sendPhoto', field: 'photo' },
 video: { method: 'sendVideo', field: 'video' },
 audio: { method: 'sendAudio', field: 'audio' },
 voice: { method: 'sendVoice', field: 'voice' },
 animation: { method: 'sendAnimation', field: 'animation' },
 document: { method: 'sendDocument', field: 'document' },
 sticker: { method: 'sendSticker', field: 'sticker' }
};

function tgError(desc) {
 var d = String(desc || '');
 var map = {
 'Unauthorized': 'التوكن غلط أو اتبطّل — راجع مفتاح تليجرام في إعدادات اللوحة.',
 'chat not found': 'الشات مش موجود — راجع chatId.',
 'bot was blocked by the user': 'المستخدم عامل بلوك للبوت.',
 'Bad Request: wrong file identifier/HTTP URL specified': 'رابط الملف مش مقبول — لازم رابط مباشر للتحميل.',
 'Bad Request: failed to get HTTP URL content': 'تليجرام مقدرش يحمّل الرابط — تأكد إنه مباشر ومش محتاج تسجيل دخول.',
 'Bad Request: WEBPAGE_CURL_FAILED': 'تليجرام مقدرش يوصل للرابط — جرّب رابط تاني.',
 'Request Entity Too Large': 'الملف أكبر من حد تليجرام (٥٠ ميجا للبوت).',
 'Bad Request: PHOTO_INVALID_DIMENSIONS': 'أبعاد الصورة غير مقبولة — استخدم صورة عادية.'
 };
 if (map[d]) return map[d];
 if (/too many requests/i.test(d)) return 'تجاوزت حد تليجرام — استنى شوية وجرّب تاني.';
 return 'تليجرام رفض الوسيط: ' + d;
}

var node = {
 id: 'telegram-media',
 group: 'تواصل',
 name: 'تليجرام — وسائط',
 icon: '🖼️',
 color: '#1c93e3',
 description: 'يبعت صورة أو فيديو أو صوت أو ملف على تليجرام من رابط مباشر.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'telegramToken' },
 { key: 'chatId', label: 'الشات', type: 'text', required: true, default: '', placeholder: '@my_channel أو 123456789' },
 { key: 'mediaType', label: 'نوع الوسيط', type: 'select', required: true, default: 'photo',
 options: [
 { value: 'photo', label: 'صورة' },
 { value: 'video', label: 'فيديو' },
 { value: 'audio', label: 'ملف صوتي (MP3)' },
 { value: 'voice', label: 'رسالة صوتية' },
 { value: 'animation', label: 'جيف (GIF/MP4)' },
 { value: 'document', label: 'ملف' },
 { value: 'sticker', label: 'ستيكر' }
 ] },
 { key: 'fileUrl', label: 'رابط الوسيط', type: 'text', required: true, default: '',
 placeholder: 'https://example.com/photo.jpg', help: 'رابط مباشر — تليجرام بيحمّله بنفسه.' },
 { key: 'caption', label: 'تعليق', type: 'code', required: false, default: '',
 showIf: { field: 'mediaType', in: ['photo', 'video', 'audio', 'document', 'animation'] },
 help: 'الحد ١٠٢٤ حرف.' },
 { key: 'parseMode', label: 'تنسيق التعليق', type: 'select', required: false, default: '',
 options: [{ value: '', label: 'نص عادي' }, { value: 'HTML', label: 'HTML' }, { value: 'Markdown', label: 'Markdown' }],
 showIf: { field: 'mediaType', in: ['photo', 'video', 'audio', 'document', 'animation'] } },
 { key: 'silent', label: 'بدون صوت', type: 'boolean', required: false, default: false }
 ],

 subtitle: function (p) { return (p && p.mediaType ? p.mediaType : 'وسيط') + ' → ' + (p && p.chatId ? p.chatId : 'تليجرام'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'telegramToken';
 var token = secrets[keyName] || secrets.telegramToken || '';
 if (!token) return fail('توكن تليجرام مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var chatId = String(template(p.chatId, scope) || '').trim();
 if (!chatId) return fail('الشات (chatId) مطلوب');
 var fileUrl = String(template(p.fileUrl, scope) || '').trim();
 if (!/^https?:\/\//i.test(fileUrl)) return fail('رابط الوسيط مطلوب ولازم يبدأ بـ http(s)');

 var spec = METHODS[p.mediaType] || METHODS.photo;
 var payload = { chat_id: chatId, disable_notification: !!p.silent };
 payload[spec.field] = fileUrl;
 var caption = template(p.caption || '', scope);
 if (String(caption || '').trim() && p.mediaType !== 'sticker' && p.mediaType !== 'voice') {
 payload.caption = caption;
 if (p.parseMode) payload.parse_mode = p.parseMode;
 }

 var res = await httpCall(ctx, {
 url: 'https://api.telegram.org/bot' + token + '/' + spec.method,
 method: 'POST', headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify(payload), timeoutMs: 45000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok || !body || body.ok === false) {
 return fail(scrub(tgError((body && body.description) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }
 var r = (body && body.result) || {};
 var fileId = null;
 ['photo', 'video', 'audio', 'voice', 'animation', 'document', 'sticker'].forEach(function (k) {
 if (!fileId && r[k]) {
 if (Array.isArray(r[k])) fileId = r[k].length ? r[k][r[k].length - 1].file_id : null;
 else fileId = r[k].file_id || null;
 }
 });
 return ok({
 sent: true, mediaType: p.mediaType || 'photo', chatId: (r.chat && r.chat.id) || chatId,
 messageId: r.message_id || null, fileId: fileId, fileUrl: fileUrl,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
