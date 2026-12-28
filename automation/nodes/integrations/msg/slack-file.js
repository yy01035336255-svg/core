/* الأتمتة — Slack: رفع ملف على قناة
 بيرفع ملف نصي (أو نص طويل كملف) على قناة Slack بالطريقة الرسمية الجديدة:
 files.getUploadURLExternal ثم رفع المحتوى ثم files.completeUploadExternal.
 التوكن من ctx.secrets (slackToken — xoxb-). مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function slError(body, res, secrets) {
 var err = (body && (typeof body.error === 'string' ? body.error : (body.error && body.error.message))) || ('HTTP ' + res.status);
 err = scrub(err, secrets);
 var map = {
 'not_authed': 'التوكن مش موجود أو غلط.',
 'invalid_auth': 'التوكن غلط — اعمل توكن بوت جديد.',
 'account_inactive': 'الحساب موقوف.',
 'missing_scope': 'التوكن مش معاه صلاحية files:write — ضيفها في إعدادات تطبيق Slack.',
 'channel_not_found': 'القناة مش موجودة أو البوت مش عضو فيها.',
 'not_in_channel': 'البوت مش عضو في القناة — ضيفه الأول.',
 'file_upload_failed': 'رفع الملف فشل — جرّب تاني.'
 };
 var hint = map[err] ? ' — ' + map[err] : '';
 return fail(scrub('Slack رفض الطلب: ' + err + hint, secrets), { status: res.status, slackError: err });
}

async function slackApi(ctx, token, method, payload, secrets) {
 var res = await httpCall(ctx, {
 url: 'https://slack.com/api/' + method,
 method: 'POST',
 headers: { 'Content-Type': 'application/json; charset=utf-8', Authorization: 'Bearer ' + token },
 body: JSON.stringify(payload || {}), timeoutMs: 30000
 });
 if (res.error) return { error: scrub(res.error, secrets) };
 var body = parseJson(res.text).value;
 if (!res.ok || !body || body.ok === false) return { fail: slError(body, res, secrets) };
 return { body: body };
}

var node = {
 id: 'slack-file',
 group: 'تواصل',
 name: 'Slack — ملف',
 icon: '📎',
 color: '#611f69',
 description: 'بيرفع ملف نصي أو نص طويل كملف على قناة Slack مع تعليق.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'slackToken',
 help: 'توكن بوت Slack يبدأ بـ xoxb- ومعه صلاحية files:write.' },
 { key: 'channel', label: 'القناة', type: 'text', required: true, default: '', placeholder: 'C0123456789 أو #general' },
 { key: 'fileName', label: 'اسم الملف', type: 'text', required: true, default: 'report.txt',
 help: 'لازم يكون معاه امتداد.' },
 { key: 'content', label: 'محتوى الملف', type: 'code', required: true, default: '{{input}}',
 help: 'النص اللي هيتحفظ في الملف — تقدر تستخدم {{input.field}}.' },
 { key: 'comment', label: 'تعليق مع الملف', type: 'code', required: false, default: '' },
 { key: 'title', label: 'عنوان الملف', type: 'text', required: false, default: '' }
 ],

 subtitle: function (p) { return (p && p.fileName ? p.fileName : 'ملف') + ' → ' + (p && p.channel ? p.channel : 'Slack'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'slackToken';
 var token = secrets[keyName] || secrets.slackToken || '';
 if (!token) return fail('توكن Slack مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 if (!p.channel) return fail('القناة مطلوبة');
 var fileName = String(p.fileName || 'file.txt').trim();
 if (!fileName) return fail('اسم الملف مطلوب');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var content = String(template(p.content, scope) || '');
 if (!content.trim()) return fail('محتوى الملف فاضي');
 var bytes = new TextEncoder().encode(content);

 var step1 = await slackApi(ctx, token, 'files.getUploadURLExternal', { filename: fileName, length: bytes.length }, secrets);
 if (step1.error) return fail(step1.error);
 if (step1.fail) return step1.fail;
 var uploadUrl = step1.body.upload_url;
 var fileId = step1.body.file_id;
 if (!uploadUrl || !fileId) return fail('Slack مرجّعش رابط رفع — جرّب تاني');

 var up = await httpCall(ctx, {
 url: uploadUrl, method: 'POST',
 headers: { 'Content-Type': 'text/plain; charset=utf-8' },
 body: content, timeoutMs: 45000
 });
 if (up.error) return fail(scrub(up.error, secrets));
 if (!up.ok) return fail('رفع الملف على Slack فشل (HTTP ' + up.status + ')');

 var complete = await slackApi(ctx, token, 'files.completeUploadExternal', {
 files: [{ id: fileId, title: String(p.title || fileName) }],
 channel_id: String(p.channel),
 initial_comment: String(template(p.comment || '', scope) || '')
 }, secrets);
 if (complete.error) return fail(complete.error);
 if (complete.fail) return complete.fail;

 var f = (complete.body.files && complete.body.files[0]) || {};
 return ok({
 uploaded: true, fileName: fileName, bytes: bytes.length,
 channel: p.channel, fileId: f.id || fileId,
 permalink: f.permalink || null,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
