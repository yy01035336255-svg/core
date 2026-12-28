/* الأتمتة — Twilio SMS
 بيبعت رسالة SMS عن طريق Twilio REST API. محتاج Account SID + Auth Token
 من ctx.secrets (twilioSid / twilioToken). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function toBase64(s) {
 try {
 if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(s)));
 } catch (e) {}
 try { if (typeof Buffer !== 'undefined') return Buffer.from(s, 'utf8').toString('base64'); } catch (e) {}
 return '';
}

function twError(body, res, secrets) {
 var msg = (body && (body.message || (body.error && body.error.message))) || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var code = body && body.code;
 var hint = '';
 if (res.status === 401) hint = ' — الـ SID أو التوكن غلط.';
 else if (code === 21211) hint = ' — رقم المستلم غلط، لازم يبدأ بـ + وكود الدولة.';
 else if (code === 21608) hint = ' — الحساب تجريبي: الرقم لازم يكون متحقق منه في Twilio.';
 else if (code === 21606 || code === 21659) hint = ' — رقم المرسل مش مفعّل في الحساب.';
 else if (code === 21610) hint = ' — المستخدم عمل إلغاء اشتراك (STOP) للرقم ده.';
 else if (code === 20429) hint = ' — تجاوزت حد الإرسال، استنى شوية.';
 return fail(scrub('Twilio رفض الطلب: ' + msg + hint, secrets), { status: res.status, code: code || null });
}

var node = {
 id: 'twilio-sms',
 group: 'تواصل',
 name: 'رسالة SMS (Twilio)',
 icon: '📱',
 color: '#f22f46',
 description: 'يبعت رسالة SMS عن طريق Twilio — مناسبة للتأكيدات والتنبيهات.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'sidKey', label: 'اسم مفتاح Account SID', type: 'text', required: false, default: 'twilioSid' },
 { key: 'tokenKey', label: 'اسم مفتاح Auth Token', type: 'text', required: false, default: 'twilioToken' },
 { key: 'from', label: 'رقم المرسل', type: 'text', required: true, default: '', placeholder: '+15551234567',
 help: 'رقم Twilio بتاعك، أو معرّف خدمة المراسلة (MG...).' },
 { key: 'to', label: 'رقم المستلم', type: 'text', required: true, default: '', placeholder: '+201012345678',
 help: 'بكود الدولة وبـ +.' },
 { key: 'body', label: 'نص الرسالة', type: 'code', required: true, default: '{{input}}',
 help: 'الحد ١٦٠٠ حرف (بيتقسم لرسائل أكتر).' },
 { key: 'mediaUrl', label: 'رابط صورة (MMS)', type: 'text', required: false, default: '',
 help: 'اختياري — لصورة مع الرسالة.' }
 ],

 subtitle: function (p) { return 'SMS → ' + (p && p.to ? p.to : ''); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var sid = secrets[p.sidKey || 'twilioSid'] || secrets.twilioSid || '';
 var token = secrets[p.tokenKey || 'twilioToken'] || secrets.twilioToken || '';
 if (!sid) return fail('Account SID بتاع Twilio مش مضبوط — ضيفه من إعدادات اللوحة');
 if (!token) return fail('Auth Token بتاع Twilio مش مضبوط — ضيفه من إعدادات اللوحة');
 var from = String(p.from || secrets.twilioFrom || '').trim();
 if (!from) return fail('رقم المرسل مطلوب (رقم Twilio بتاعك)');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var to = String(template(p.to, scope) || '').trim();
 if (!to) return fail('رقم المستلم مطلوب');
 var body = String(template(p.body, scope) || '');
 if (!body.trim()) return fail('نص الرسالة فاضي');
 if (body.length > 1600) return fail('رسالة SMS أطول من ١٦٠٠ حرف — قصّرها');

 var form = new URLSearchParams();
 form.set('To', to);
 form.set('From', from);
 form.set('Body', body);
 if (p.mediaUrl) form.set('MediaUrl', String(template(p.mediaUrl, scope)));

 var auth = toBase64(sid + ':' + token);
 if (!auth) return fail('مقدرتش أجهّز بيانات الدخول — جرّب تاني');

 var res = await httpCall(ctx, {
 url: 'https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(sid) + '/Messages.json',
 method: 'POST',
 headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/x-www-form-urlencoded' },
 body: form.toString(), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var b = parseJson(res.text).value;
 if (!res.ok || !b || b.status === 'failed') return twError(b, res, secrets);

 return ok({
 sent: true, to: b.to || to, from: b.from || from,
 sid: b.sid || null, status: b.status || null,
 segments: b.num_segments ? Number(b.num_segments) : null,
 price: b.price || null, keyMasked: maskSecret(token)
 });
 }
};

export default node;
