/* الأتمتة — تكامل البريد (إرسال رسالة)
 بيشتغل مع Resend أو Brevo أو Mailgun — المفتاح من ctx.secrets (افتراضيًا emailKey)
 وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

function splitAddress(s) {
 var str = String(s == null ? '' : s).trim();
 var m = str.match(/^(.*?)<([^>]+)>$/);
 if (m) return { name: m[1].trim().replace(/^"|"$/g, ''), email: m[2].trim() };
 return { name: '', email: str };
}

function listAddresses(s) {
 return String(s == null ? '' : s).split(/[,;]/).map(function (x) { return x.trim(); })
 .filter(function (x) { return x !== ''; }).map(splitAddress);
}

function emailError(res, body, secrets, provider) {
 var msg = (body && (body.message || (body.error && (body.error.message || body.error)))) || String(res.text || '').slice(0, 200) || ('HTTP ' + res.status);
 if (typeof msg === 'object') { try { msg = JSON.stringify(msg); } catch (e) { msg = 'خطأ'; } }
 if (res.status === 401 || res.status === 403) msg = 'المفتاح غلط أو مش معاه صلاحية إرسال';
 else if (res.status === 422 || res.status === 400) msg = msg + ' — راجع عنوان المرسل والمستلمين (ممكن الدومين مش متحقق)';
 else if (res.status === 429) msg = 'تجاوزت حد الإرسال — استنى شوية';
 return fail(scrub(provider + ' رفض الإرسال: ' + msg, secrets), { status: res.status });
}

function formEncode(obj) {
 return Object.keys(obj).filter(function (k) { return obj[k] != null && obj[k] !== ''; })
 .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(obj[k]); }).join('&');
}

var node = {
 id: 'email',
 group: 'تواصل',
 name: 'بريد إلكتروني',
 icon: '📧',
 color: '#6366f1',
 description: 'يبعت رسالة بريد من خدمة إرسال (Brevo / Resend / Mailgun).',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'provider', label: 'خدمة الإرسال', type: 'select', required: true, default: 'brevo',
 options: [{ value: 'brevo', label: 'Brevo' }, { value: 'resend', label: 'Resend' }, { value: 'mailgun', label: 'Mailgun' }],
 help: 'Brevo وMailgun بيشتغلوا من المتصفح مباشرة. Resend محتاج بروكسي المحرك.' },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'emailKey',
 help: 'مفتاح الخدمة اللي اخترتها — بيتحفظ في إعدادات اللوحة.' },
 { key: 'from', label: 'المرسل', type: 'text', required: true, default: '',
 placeholder: 'مستر يوسف <me@mydomain.com>', help: 'لازم يكون من دومين متحقق عند الخدمة.' },
 { key: 'to', label: 'المستلمون', type: 'text', required: true, default: '',
 placeholder: 'a@example.com, b@example.com' },
 { key: 'cc', label: 'نسخة (CC)', type: 'text', required: false, default: '' },
 { key: 'bcc', label: 'نسخة مخفية (BCC)', type: 'text', required: false, default: '' },
 { key: 'replyTo', label: 'الرد يروح لـ', type: 'text', required: false, default: '' },
 { key: 'subject', label: 'الموضوع', type: 'text', required: true, default: '' },
 { key: 'body', label: 'النص', type: 'code', required: true, default: '{{input}}' },
 { key: 'format', label: 'صيغة النص', type: 'select', required: false, default: 'text',
 options: [{ value: 'text', label: 'نص عادي' }, { value: 'html', label: 'HTML' }] },
 { key: 'mailgunDomain', label: 'دومين Mailgun', type: 'text', required: true, default: '',
 placeholder: 'mg.mydomain.com', showIf: { field: 'provider', equals: 'mailgun' } }
 ],

 subtitle: function (p) {
 if (!p) return 'بريد';
 return (p.provider || 'resend') + ' → ' + String(p.to || '').slice(0, 30);
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'emailKey';
 var token = secrets[keyName] || secrets.emailKey || '';
 if (!token) return fail('مفتاح البريد مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var provider = p.provider || 'resend';
 var from = template(p.from, scope).trim();
 var to = listAddresses(template(p.to, scope));
 var cc = listAddresses(template(p.cc || '', scope));
 var bcc = listAddresses(template(p.bcc || '', scope));
 var subject = template(p.subject, scope);
 var text = template(p.body, scope);
 var isHtml = p.format === 'html';
 var replyTo = template(p.replyTo || '', scope).trim();

 if (!from || from.indexOf('@') === -1) return fail('عنوان المرسل مطلوب');
 if (!to.length) return fail('المستلم مطلوب');
 if (!subject) return fail('الموضوع مطلوب');
 if (!String(text || '').trim()) return fail('نص الرسالة فاضي');

 var url, method = 'POST', headers = {}, body;

 if (provider === 'resend') {
 var sender = splitAddress(from);
 url = 'https://api.resend.com/emails';
 headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
 body = JSON.stringify({
 from: sender.name ? sender.name + ' <' + sender.email + '>' : sender.email,
 to: to.map(function (a) { return a.email; }),
 cc: cc.length ? cc.map(function (a) { return a.email; }) : undefined,
 bcc: bcc.length ? bcc.map(function (a) { return a.email; }) : undefined,
 reply_to: replyTo || undefined,
 subject: subject,
 text: isHtml ? undefined : text,
 html: isHtml ? text : undefined
 });
 } else if (provider === 'brevo') {
 var s2 = splitAddress(from);
 url = 'https://api.brevo.com/v3/smtp/email';
 headers = { 'api-key': token, 'Content-Type': 'application/json', Accept: 'application/json' };
 body = JSON.stringify({
 sender: { email: s2.email, name: s2.name || undefined },
 to: to.map(function (a) { return { email: a.email, name: a.name || undefined }; }),
 cc: cc.length ? cc.map(function (a) { return { email: a.email }; }) : undefined,
 bcc: bcc.length ? bcc.map(function (a) { return { email: a.email }; }) : undefined,
 replyTo: replyTo ? { email: splitAddress(replyTo).email } : undefined,
 subject: subject,
 textContent: isHtml ? undefined : text,
 htmlContent: isHtml ? text : undefined
 });
 } else if (provider === 'mailgun') {
 var domain = template(p.mailgunDomain || '', scope).trim();
 if (!domain) return fail('دومين Mailgun مطلوب');
 url = 'https://api.mailgun.net/v3/' + encodeURIComponent(domain) + '/messages';
 var basic = 'api:' + token;
 headers = { Authorization: 'Basic ' + (typeof btoa === 'function' ? btoa(basic) : Buffer.from(basic, 'utf8').toString('base64')),
 'Content-Type': 'application/x-www-form-urlencoded' };
 body = formEncode({
 from: from,
 to: to.map(function (a) { return a.name ? a.name + ' <' + a.email + '>' : a.email; }).join(', '),
 cc: cc.length ? cc.map(function (a) { return a.email; }).join(', ') : '',
 bcc: bcc.length ? bcc.map(function (a) { return a.email; }).join(', ') : '',
 'h:Reply-To': replyTo,
 subject: subject,
 text: isHtml ? '' : text,
 html: isHtml ? text : ''
 });
 } else {
 return fail('خدمة إرسال غير معروفة: ' + provider);
 }

 var res = await httpCall(ctx, { url: url, method: method, headers: headers, body: body, timeoutMs: 30000 });
 if (res.error) {
 var err = scrub(res.error, secrets);
 if (/failed to fetch|networkerror|load failed/i.test(err)) {
 err = 'مش قادر أوصل لخدمة البريد من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return fail(err);
 }
 var out = parseJson(res.text).value;
 if (!res.ok) return emailError(res, out, secrets, provider === 'resend' ? 'Resend' : (provider === 'brevo' ? 'Brevo' : 'Mailgun'));

 return ok({ sent: true, provider: provider, id: (out && (out.id || out.messageId)) || null,
 to: to.map(function (a) { return a.email; }), subject: subject, keyMasked: maskSecret(token) });
 }
};

export default node;
