/* الأتمتة — WhatsApp Business Cloud API (رسالة قالب)
 القوالب هي الطريقة الوحيدة للرد على عميل بعد ٢٤ ساعة من آخر رسالة.
 التوكن من ctx.secrets (whatsappToken). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var V = 'v21.0';

function splitList(v) {
 if (v == null || v === '') return [];
 if (Array.isArray(v)) return v.map(function (x) { return String(x); });
 return String(v).split('|').map(function (s) { return s.trim(); }).filter(function (s) { return s !== ''; });
}

function waError(body, res, secrets) {
 var e = (body && body.error) || {};
 var msg = e.message || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var code = e.code;
 var hint = '';
 if (code === 190) hint = ' — التوكن انتهى، اعمل توكن جديد.';
 else if (code === 132001) hint = ' — القالب مش موجود بالاسم واللغة دي — راجع اسم القالب في WhatsApp Manager.';
 else if (code === 132000) hint = ' — عدد المتغيرات مش مطابق لعدد {{1}} {{2}} في القالب.';
 else if (code === 132005) hint = ' — نص متغير أطول من المسموح في القالب.';
 else if (code === 131047) hint = ' — القالب ده محتاج موافقة أو مش مفعّل.';
 else if (code === 131030) hint = ' — الرقم مش في قائمة الأرقام المسموحة (وضع التجربة).';
 return fail(scrub('واتساب رفض القالب: ' + msg + hint, secrets), { status: res.status, code: code || null });
}

var node = {
 id: 'whatsapp-template',
 group: 'تواصل',
 name: 'واتساب — قالب',
 icon: '📨',
 color: '#128c7e',
 description: 'يبعت رسالة قالب معتمدة (Template) على واتساب — بتشتغل حتى بعد ٢٤ ساعة من آخر رسالة.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'whatsappToken' },
 { key: 'phoneId', label: 'معرّف رقم الإرسال', type: 'text', required: true, default: '',
 placeholder: '123456789012345', help: 'Phone number ID من إعدادات WhatsApp في Meta.' },
 { key: 'to', label: 'رقم المستلم', type: 'text', required: true, default: '', placeholder: '201012345678' },
 { key: 'templateName', label: 'اسم القالب', type: 'text', required: true, default: '',
 placeholder: 'hello_world', help: 'الاسم بالحروف اللاتينية زي ما هو في WhatsApp Manager.' },
 { key: 'language', label: 'لغة القالب', type: 'text', required: true, default: 'ar',
 help: 'كود اللغة: ar أو en_US أو غيرها.' },
 { key: 'bodyParams', label: 'متغيرات النص (بالترتيب)', type: 'text', required: false, default: '',
 placeholder: 'أحمد|1234', help: 'افصل بينهم بـ | — كل واحد يروح لـ {{1}} {{2}} بالترتيب.' },
 { key: 'headerParams', label: 'متغيرات العنوان', type: 'text', required: false, default: '',
 help: 'لو القالب فيه عنوان بمتغير. افصل بـ |.' },
 { key: 'buttonUrlParam', label: 'متغير زر الرابط', type: 'text', required: false, default: '',
 help: 'لو القالب فيه زر رابط بمتغير ديناميكي.' }
 ],

 subtitle: function (p) { return 'قالب ' + (p && p.templateName ? p.templateName : '') + ' → ' + (p && p.to ? p.to : ''); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'whatsappToken';
 var token = secrets[keyName] || secrets.whatsappToken || '';
 if (!token) return fail('توكن واتساب مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var phoneId = String(p.phoneId || secrets.whatsappPhoneId || '').trim();
 if (!phoneId) return fail('معرّف رقم الإرسال (Phone number ID) مطلوب');
 var to = String(template(p.to, { input: ctx.input, vars: ctx.vars || {}, params: p }) || '').replace(/[^\d]/g, '');
 if (!to) return fail('رقم المستلم مطلوب (بكود الدولة وبدون +)');
 var name = String(p.templateName || '').trim();
 if (!name) return fail('اسم القالب مطلوب');

 var components = [];
 var bodyParams = splitList(p.bodyParams);
 if (bodyParams.length) {
 components.push({ type: 'body', parameters: bodyParams.map(function (v) { return { type: 'text', text: v }; }) });
 }
 var headerParams = splitList(p.headerParams);
 if (headerParams.length) {
 components.push({ type: 'header', parameters: headerParams.map(function (v) { return { type: 'text', text: v }; }) });
 }
 if (String(p.buttonUrlParam || '').trim()) {
 components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: String(p.buttonUrlParam).trim() }] });
 }

 var payload = {
 messaging_product: 'whatsapp',
 recipient_type: 'individual',
 to: to,
 type: 'template',
 template: {
 name: name,
 language: { code: String(p.language || 'ar').trim() },
 components: components
 }
 };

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
 sent: true, template: name, language: payload.template.language.code,
 to: to, params: bodyParams.length, messageId: m.id || null,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
