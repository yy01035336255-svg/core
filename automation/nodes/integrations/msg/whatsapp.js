/* الأتمتة — تكامل WhatsApp Business Cloud API (نص / وسائط)
 بيبعت رسالة على رقم واتساب من حساب Business. التوكن ومعرّف الرقم من ctx.secrets
 (whatsappToken / whatsappPhoneId). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var V = 'v21.0';

function waError(body, res, secrets) {
 var e = (body && body.error) || {};
 var msg = e.message || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var code = e.code;
 var sub = e.error_data && e.error_data.details ? String(e.error_data.details) : '';
 var hint = '';
 if (code === 190) hint = ' — التوكن انتهى أو اتلغى، اعمل توكن جديد من Meta.';
 else if (code === 100) hint = ' — راجع معرّف الرقم والحقول، في حقل غلط.';
 else if (code === 131026) hint = ' — الرقم مش على واتساب أو مش متاح.';
 else if (code === 131047) hint = ' — عدّت ٢٤ ساعة من آخر رسالة للعميل، لازم تبعت قالب (استخدم عقدة «واتساب — قالب»).';
 else if (code === 131030) hint = ' — الرقم مش مضاف في قائمة الأرقام المسموحة (وضع التجربة).';
 else if (code === 132000) hint = ' — عدد متغيرات القالب مش مطابق.';
 else if (code === 132001) hint = ' — القالب مش موجود بالاسم واللغة دي.';
 else if (code === 131056 || code === 130429) hint = ' — تجاوزت حد الإرسال، استنى شوية.';
 if (sub && hint) hint += ' (' + sub + ')';
 return fail(scrub('واتساب رفض الطلب: ' + msg + hint, secrets), { status: res.status, code: code || null });
}

var node = {
 id: 'whatsapp',
 group: 'تواصل',
 name: 'واتساب — رسالة',
 icon: '💬',
 color: '#25d366',
 description: 'يبعت رسالة نص أو صورة أو ملف على واتساب من WhatsApp Business Cloud API.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'نوع الرسالة', type: 'select', required: true, default: 'text',
 options: [
 { value: 'text', label: 'نص' },
 { value: 'image', label: 'صورة' },
 { value: 'document', label: 'ملف' },
 { value: 'video', label: 'فيديو' },
 { value: 'audio', label: 'صوت' }
 ] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'whatsappToken',
 help: 'توكن WhatsApp Cloud API (System user token أو توكن مؤقت).' },
 { key: 'phoneId', label: 'معرّف رقم الإرسال', type: 'text', required: true, default: '',
 placeholder: '123456789012345', help: 'Phone number ID من إعدادات WhatsApp في Meta — مش رقم التليفون نفسه.' },
 { key: 'to', label: 'رقم المستلم', type: 'text', required: true, default: '',
 placeholder: '201012345678', help: 'بكود الدولة وبدون + أو مسافات.' },
 { key: 'text', label: 'نص الرسالة', type: 'code', required: true, default: '{{input}}',
 showIf: { field: 'mode', equals: 'text' }, help: 'تقدر تستخدم {{input.field}}.' },
 { key: 'previewUrl', label: 'معاينة الروابط', type: 'boolean', required: false, default: true,
 showIf: { field: 'mode', equals: 'text' } },
 { key: 'mediaUrl', label: 'رابط الوسيط', type: 'text', required: true, default: '',
 placeholder: 'https://example.com/file.jpg',
 showIf: { field: 'mode', in: ['image', 'document', 'video', 'audio'] },
 help: 'رابط مباشر قابل للتحميل (https).' },
 { key: 'caption', label: 'تعليق على الوسيط', type: 'code', required: false, default: '',
 showIf: { field: 'mode', in: ['image', 'document', 'video'] }, help: 'الحد ١٠٢٤ حرف.' },
 { key: 'fileName', label: 'اسم الملف', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'document' }, help: 'اسم يظهر للمستلم، مثال: فاتورة.pdf' }
 ],

 subtitle: function (p) {
 if (!p) return 'واتساب';
 var t = { text: 'نص', image: 'صورة', document: 'ملف', video: 'فيديو', audio: 'صوت' };
 return (t[p.mode] || 'رسالة') + ' → ' + (p.to || '');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'whatsappToken';
 var token = secrets[keyName] || secrets.whatsappToken || '';
 if (!token) return fail('توكن واتساب مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var phoneId = String(template(p.phoneId, { input: ctx.input, vars: ctx.vars || {}, params: p }) || '').trim()
 || String(secrets.whatsappPhoneId || '').trim();
 if (!phoneId) return fail('معرّف رقم الإرسال (Phone number ID) مطلوب — تلاقيه في إعدادات WhatsApp في Meta');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var to = String(template(p.to, scope) || '').replace(/[^\d]/g, '');
 if (!to) return fail('رقم المستلم مطلوب (بكود الدولة وبدون + أو مسافات)');

 var mode = p.mode || 'text';
 var payload = { messaging_product: 'whatsapp', recipient_type: 'individual', to: to };

 if (mode === 'text') {
 var text = template(p.text, scope);
 if (!String(text || '').trim()) return fail('نص الرسالة فاضي');
 if (String(text).length > 4096) return fail('الرسالة أطول من ٤٠٩٦ حرف — قصّرها أو قسّمها');
 payload.type = 'text';
 payload.text = { body: text, preview_url: p.previewUrl !== false };
 } else {
 var mediaUrl = String(template(p.mediaUrl, scope) || '').trim();
 if (!/^https?:\/\//i.test(mediaUrl)) return fail('رابط الوسيط مطلوب ولازم يبدأ بـ http(s)');
 payload.type = mode;
 payload[mode] = { link: mediaUrl };
 if (mode !== 'audio') {
 var cap = template(p.caption || '', scope);
 if (String(cap || '').trim()) payload[mode].caption = cap;
 }
 if (mode === 'document' && p.fileName) payload[mode].filename = String(p.fileName);
 }

 var res = await httpCall(ctx, {
 url: 'https://graph.facebook.com/' + V + '/' + encodeURIComponent(phoneId) + '/messages',
 method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
 body: JSON.stringify(payload),
 timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));

 var body = parseJson(res.text).value;
 if (!res.ok || !body || body.error) return waError(body, res, secrets);

 var m = (body.messages && body.messages[0]) || {};
 return ok({
 sent: true, mode: mode, to: to,
 messageId: m.id || null,
 waId: (body.contacts && body.contacts[0] && body.contacts[0].wa_id) || null,
 phoneId: phoneId,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
