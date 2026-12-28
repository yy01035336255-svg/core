/* الأتمتة — Mastodon
 بينشر بوست على سيرفر Mastodon بتاعك. التوكن من ctx.secrets (mastodonToken).
 المفتاح عمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var node = {
 id: 'mastodon',
 group: 'سوشيال ميديا',
 name: 'ماستودون (Mastodon)',
 icon: '🐘',
 color: '#6364ff',
 description: 'ينشر بوست على Mastodon — عام أو خاص أو غير مدرج.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'baseUrl', label: 'عنوان السيرفر', type: 'text', required: true, default: '',
 placeholder: 'https://mastodon.social', help: 'سيرفر Mastodon اللي حسابك عليه.' },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'mastodonToken',
 help: 'Access token بصلاحية write:statuses.' },
 { key: 'text', label: 'نص البوست', type: 'code', required: true, default: '{{input}}', help: 'الحد ٥٠٠ حرف على أغلب السيرفرات.' },
 { key: 'visibility', label: 'مين يشوفه', type: 'select', required: true, default: 'public',
 options: [
 { value: 'public', label: 'عام' },
 { value: 'unlisted', label: 'غير مدرج' },
 { value: 'private', label: 'للمتابعين بس' },
 { value: 'direct', label: 'رسالة خاصة' }
 ] },
 { key: 'spoiler', label: 'تحذير المحتوى', type: 'text', required: false, default: '' },
 { key: 'replyTo', label: 'رد على بوست (id)', type: 'text', required: false, default: '' }
 ],

 subtitle: function (p) { return 'بوست → ' + (p && p.baseUrl ? p.baseUrl.replace(/^https?:\/\//, '') : 'Mastodon'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'mastodonToken';
 var token = secrets[keyName] || secrets.mastodonToken || '';
 if (!token) return fail('توكن Mastodon مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var base = String(p.baseUrl || secrets.mastodonBaseUrl || '').replace(/\/+$/, '');
 if (!/^https?:\/\//i.test(base)) return fail('عنوان سيرفر Mastodon مطلوب — مثال: https://mastodon.social');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var text = String(template(p.text, scope) || '');
 if (!text.trim()) return fail('نص البوست فاضي');
 if (text.length > 5000) return fail('البوست أطول من ٥٠٠٠ حرف');

 var payload = { status: text, visibility: p.visibility || 'public' };
 if (p.spoiler) payload.spoiler_text = String(p.spoiler);
 if (p.replyTo) payload.in_reply_to_id = String(p.replyTo);

 var res = await httpCall(ctx, {
 url: base + '/api/v1/statuses', method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
 body: JSON.stringify(payload), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok) {
 var msg = (body && (body.error || body.error_description)) || ('HTTP ' + res.status);
 var hint = res.status === 401 ? ' — التوكن غلط أو انتهى.' : (res.status === 422 ? ' — النص فاضي أو أطول من المسموح.' : '');
 return fail(scrub('Mastodon رفض البوست: ' + msg + hint, secrets), { status: res.status });
 }

 return ok({
 posted: true, statusId: (body && body.id) || null,
 url: (body && body.url) || null,
 visibility: (body && body.visibility) || p.visibility || 'public',
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
