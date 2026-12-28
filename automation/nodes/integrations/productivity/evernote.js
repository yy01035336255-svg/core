/* الأتمتة — Evernote: ملاحظة جديدة.
 Evernote ماعندهاش API بسيط يتنادى من المتصفح (API بتاعهم OAuth 1 + Thrift)،
 فالعقدة دي بتستخدم خاصية «الإيميل إلى إيفرنوت» الرسمية: بتبعت الملاحظة على
 إيميل حسابك في إيفرنوت (Settings → Email notes) عن طريق خدمة بريد عندك.
 محتاجة emailKey + عنوان إيفرنوت. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { formBody, netError, apiError, pick } from '../_lib.js';

function splitAddr(s) {
 var m = String(s || '').match(/^(.*?)<([^>]+)>$/);
 if (m) return { name: m[1].trim(), email: m[2].trim() };
 return { name: '', email: String(s || '').trim() };
}

var node = {
 id: 'evernote',
 group: 'إنتاجية',
 name: 'Evernote',
 icon: '🐘',
 color: '#2dbe60',
 description: 'يضيف ملاحظة في Evernote عن طريق إيميل الحساب (أوضح طريقة متاحة).',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'provider', label: 'خدمة البريد', type: 'select', required: true, default: 'brevo',
 options: [{ value: 'brevo', label: 'Brevo' }, { value: 'mailgun', label: 'Mailgun' }, { value: 'resend', label: 'Resend' }] },
 { key: 'keyName', label: 'اسم مفتاح البريد', type: 'text', required: false, default: 'emailKey' },
 { key: 'from', label: 'المرسل', type: 'text', required: true, default: '', placeholder: 'me@mydomain.com' },
 { key: 'evernoteEmail', label: 'إيميل إيفرنوت', type: 'text', required: true, default: '',
 help: 'من Evernote → Settings → Email notes (شكله زي user.abc123@m.evernote.com).' },
 { key: 'title', label: 'عنوان الملاحظة', type: 'text', required: true, default: '' },
 { key: 'text', label: 'نص الملاحظة', type: 'code', required: true, default: '{{input}}' },
 { key: 'mailgunDomain', label: 'دومين Mailgun', type: 'text', required: true, default: '', showIf: { field: 'provider', equals: 'mailgun' } }
 ],

 subtitle: function (p) { return (p && p.title) ? String(p.title).slice(0, 35) : 'ملاحظة إيفرنوت'; },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'emailKey';
 var token = pick(secrets, [keyName, 'emailKey']);
 if (!token) return fail('مفتاح البريد مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var from = template(p.from, scope).trim();
 var to = template(p.evernoteEmail, scope).trim();
 var title = template(p.title, scope).trim();
 var text = template(p.text, scope);
 if (!from || from.indexOf('@') === -1) return fail('عنوان المرسل مطلوب');
 if (!to || to.indexOf('@') === -1) return fail('إيميل إيفرنوت مطلوب (من إعدادات إيفرنوت)');
 if (!title) return fail('عنوان الملاحظة مطلوب');
 if (!String(text).trim()) return fail('نص الملاحظة فاضي');

 var provider = p.provider || 'brevo';
 var url, headers = {}, body;
 if (provider === 'brevo') {
 var s = splitAddr(from);
 url = 'https://api.brevo.com/v3/smtp/email';
 headers = { 'api-key': token, 'Content-Type': 'application/json' };
 body = JSON.stringify({ sender: { email: s.email, name: s.name || undefined },
 to: [{ email: to }], subject: title, textContent: text });
 } else if (provider === 'mailgun') {
 var domain = template(p.mailgunDomain || '', scope).trim();
 if (!domain) return fail('دومين Mailgun مطلوب');
 var basic = 'api:' + token;
 url = 'https://api.mailgun.net/v3/' + encodeURIComponent(domain) + '/messages';
 headers = { Authorization: 'Basic ' + btoa(basic), 'Content-Type': 'application/x-www-form-urlencoded' };
 body = formBody({ from: from, to: to, subject: title, text: text });
 } else {
 url = 'https://api.resend.com/emails';
 headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
 body = JSON.stringify({ from: from, to: [to], subject: title, text: text });
 }

 var res = await httpCall(ctx, { url: url, method: 'POST', headers: headers, body: body, timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'خدمة البريد'));
 var out = parseJson(res.text).value;
 if (!res.ok) return apiError('خدمة البريد', res, out, secrets, { 401: 'مفتاح البريد غلط', 422: 'راجع المرسل وإيميل إيفرنوت' });
 return ok({ sent: true, to: to, title: title, provider: provider,
 note: 'الملاحظة بتظهر في إيفرنوت خلال دقيقة عادةً.', keyMasked: maskSecret(token) });
 }
};

export default node;
