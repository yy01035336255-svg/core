/* الأتمتة — Facebook Messenger (رسالة على ماسنجر)
 بيبعت رسالة من صفحة فيسبوك لمستخدم عن طريق Send API.
 التوكن من ctx.secrets (facebookToken أو messengerToken). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var V = 'v21.0';

function msError(body, res, secrets) {
 var e = (body && body.error) || {};
 var msg = e.message || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var code = e.code;
 var hint = '';
 if (code === 190) hint = ' — توكن الصفحة انتهى، اعمل توكن جديد.';
 else if (code === 10 || code === 200) hint = ' — التوكن مش معاه صلاحية pages_messaging.';
 else if (code === 100) hint = ' — راجع معرّف المستلم (PSID) والحقول.';
 else if (code === 2018278 || code === 613) hint = ' — عدّت ٢٤ ساعة من آخر رسالة، لازم تاج MESSAGE_TAG معتمد.';
 else if (code === 551) hint = ' — المستخدم مش متاح على ماسنجر حاليًا.';
 return fail(scrub('ماسنجر رفض الطلب: ' + msg + hint, secrets), { status: res.status, code: code || null });
}

var node = {
 id: 'messenger',
 group: 'تواصل',
 name: 'ماسنجر',
 icon: '💌',
 color: '#a334fa',
 description: 'يبعت رسالة أو صورة أو ملف على ماسنجر من صفحة فيسبوك.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'نوع الرسالة', type: 'select', required: true, default: 'text',
 options: [
 { value: 'text', label: 'نص' },
 { value: 'image', label: 'صورة' },
 { value: 'file', label: 'ملف' },
 { value: 'video', label: 'فيديو' },
 { value: 'buttons', label: 'نص + أزرار' }
 ] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'facebookToken',
 help: 'توكن الصفحة (Page access token) بصلاحية pages_messaging.' },
 { key: 'pageId', label: 'معرّف الصفحة', type: 'text', required: false, default: '',
 help: 'اختياري — لو فاضي بيستخدم /me/messages بالتوكن.' },
 { key: 'psid', label: 'معرّف المستخدم (PSID)', type: 'text', required: true, default: '',
 help: 'الـ PSID اللي وصلك من الويب هوك مش اسم المستخدم.' },
 { key: 'text', label: 'نص الرسالة', type: 'code', required: true, default: '{{input}}',
 showIf: { field: 'mode', in: ['text', 'buttons'] } },
 { key: 'mediaUrl', label: 'رابط الوسيط', type: 'text', required: true, default: '',
 showIf: { field: 'mode', in: ['image', 'file', 'video'] }, help: 'رابط مباشر — ماسنجر بيحمّله بنفسه.' },
 { key: 'buttons', label: 'الأزرار', type: 'keyvalue', required: false, default: '',
 showIf: { field: 'mode', equals: 'buttons' }, help: 'كل صف: عنوان=رابط. بحد أقصى ٣ أزرار.' },
 { key: 'tag', label: 'تاج الرسالة', type: 'select', required: false, default: '',
 options: [
 { value: '', label: 'بدون (الوضع العادي)' },
 { value: 'ACCOUNT_UPDATE', label: 'ACCOUNT_UPDATE' },
 { value: 'POST_PURCHASE_UPDATE', label: 'POST_PURCHASE_UPDATE' },
 { value: 'CONFIRMED_EVENT_UPDATE', label: 'CONFIRMED_EVENT_UPDATE' }
 ], help: 'التاج بيسمح بالإرسال خارج نافذة الـ٢٤ ساعة لو معتمد.' }
 ],

 subtitle: function (p) { return (p && p.mode ? p.mode : 'نص') + ' → ' + (p && p.psid ? p.psid : 'ماسنجر'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'facebookToken';
 var token = secrets[keyName] || secrets.facebookToken || secrets.messengerToken || '';
 if (!token) return fail('توكن ماسنجر مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var psid = String(p.psid || '').trim();
 if (!psid) return fail('معرّف المستخدم (PSID) مطلوب');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var message = {};
 var mode = p.mode || 'text';

 if (mode === 'text' || mode === 'buttons') {
 var text = template(p.text, scope);
 if (!String(text || '').trim()) return fail('نص الرسالة فاضي');
 if (String(text).length > 2000) return fail('رسالة ماسنجر أطول من ٢٠٠٠ حرف');
 if (mode === 'buttons') {
 var rows = [];
 if (Array.isArray(p.buttons)) rows = p.buttons;
 else if (typeof p.buttons === 'string' && p.buttons.trim()) {
 rows = p.buttons.split('\n').map(function (line) {
 var i = line.indexOf('=');
 if (i < 0) return null;
 return { key: line.slice(0, i).trim(), value: line.slice(i + 1).trim() };
 }).filter(Boolean);
 }
 if (!rows.length) return fail('الأزرار فاضية — اكتب كل زر في سطر بالشكل: العنوان=الرابط');
 if (rows.length > 3) return fail('ماسنجر بيسمح بـ ٣ أزرار كتير كده');
 message.attachment = {
 type: 'template',
 payload: {
 template_type: 'button',
 text: text,
 buttons: rows.map(function (r) {
 var label = String(r.key || r.label || '').slice(0, 20);
 var val = String(r.value || r.url || '').trim();
 if (/^https?:\/\//i.test(val)) return { type: 'web_url', url: val, title: label };
 return { type: 'postback', title: label, payload: val || label };
 })
 }
 };
 } else {
 message.text = text;
 }
 } else {
 var mediaUrl = String(template(p.mediaUrl, scope) || '').trim();
 if (!/^https?:\/\//i.test(mediaUrl)) return fail('رابط الوسيط مطلوب ولازم يبدأ بـ http(s)');
 var type = mode === 'image' ? 'image' : (mode === 'video' ? 'video' : 'file');
 message.attachment = { type: type, payload: { url: mediaUrl, is_reusable: true } };
 }

 var payload = { recipient: { id: psid }, messaging_type: 'RESPONSE', message: message };
 if (p.tag) payload.tag = String(p.tag);

 var url = 'https://graph.facebook.com/' + V + '/' + encodeURIComponent(String(p.pageId || 'me')) + '/messages';
 var res = await httpCall(ctx, {
 url: url, method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
 body: JSON.stringify(payload), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok || !body || body.error) return msError(body, res, secrets);

 return ok({
 sent: true, mode: mode, psid: psid,
 messageId: (body && body.message_id) || null,
 recipientId: (body && body.recipient_id) || psid,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
