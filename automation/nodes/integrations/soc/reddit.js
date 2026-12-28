/* الأتمتة — Reddit: بوست أو تعليق
 بينشر بوست (نص أو رابط) في صبريديت، أو يعلّق على بوست.
 التوكن من ctx.secrets (redditToken) — OAuth bearer بصلاحية submit.
 المفتاح عمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function rdError(res, body, secrets) {
 var errors = body && body.json && body.json.errors;
 var first = errors && errors[0];
 var msg = (first && (first[1] || first[0])) || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (res.status === 401) hint = ' — التوكن انتهى، جدّده.';
 else if (res.status === 403) hint = ' — الحساب مش مسموح ينشر في الصبريديت ده.';
 else if (res.status === 429) hint = ' — تجاوزت حد Reddit، استنى شوية.';
 else if (/SUBREDDIT_NOTALLOWED/i.test(String(msg))) hint = ' — مش مسموح تنشر في الصبريديت ده.';
 else if (/RATELIMIT/i.test(String(msg))) hint = ' — لازم تستنى بين البوستات.';
 return fail(scrub('Reddit رفض الطلب: ' + msg + hint, secrets), { status: res.status });
}

var node = {
 id: 'reddit',
 group: 'سوشيال ميديا',
 name: 'ريديت (Reddit)',
 icon: '👽',
 color: '#ff4500',
 description: 'بينشر بوست نص أو رابط في صبريديت، أو يعلّق على بوست.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'redditToken',
 help: 'OAuth access token بصلاحية submit و identity.' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'post',
 options: [
 { value: 'post', label: 'بوست جديد' },
 { value: 'comment', label: 'تعليق' }
 ] },
 { key: 'subreddit', label: 'الصبريديت', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'post' }, placeholder: 'technology', help: 'من غير r/.' },
 { key: 'title', label: 'العنوان', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'post' } },
 { key: 'kind', label: 'نوع البوست', type: 'select', required: true, default: 'self',
 showIf: { field: 'mode', equals: 'post' },
 options: [{ value: 'self', label: 'نص' }, { value: 'link', label: 'رابط' }] },
 { key: 'text', label: 'النص', type: 'code', required: false, default: '{{input}}',
 showIf: { field: 'mode', equals: 'post' }, help: 'لو النوع نص.' },
 { key: 'url', label: 'الرابط', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'post' }, help: 'لو النوع رابط.' },
 { key: 'thingId', label: 'معرّف البوست (thing_id)', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'comment' }, placeholder: 't3_abc123' },
 { key: 'comment', label: 'نص التعليق', type: 'code', required: false, default: '{{input}}',
 showIf: { field: 'mode', equals: 'comment' } }
 ],

 subtitle: function (p) { return (p && p.mode === 'comment' ? 'تعليق' : 'بوست') + ' → r/' + (p && p.subreddit ? p.subreddit : ''); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'redditToken';
 var token = secrets[keyName] || secrets.redditToken || '';
 if (!token) return fail('توكن Reddit مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var form = new URLSearchParams();
 form.set('api_type', 'json');
 var url;

 if (p.mode === 'comment') {
 if (!p.thingId) return fail('معرّف البوست (thing_id) مطلوب');
 var cText = String(template(p.comment || p.text || '', scope) || '');
 if (!cText.trim()) return fail('نص التعليق فاضي');
 form.set('thing_id', String(p.thingId));
 form.set('text', cText);
 url = 'https://oauth.reddit.com/api/comment';
 } else {
 if (!p.subreddit) return fail('الصبريديت مطلوب');
 if (!p.title) return fail('العنوان مطلوب');
 form.set('sr', String(p.subreddit).replace(/^r\//, ''));
 form.set('title', String(template(p.title, scope)));
 form.set('kind', p.kind === 'link' ? 'link' : 'self');
 if (p.kind === 'link') {
 var link = String(template(p.url || '', scope) || '').trim();
 if (!/^https?:\/\//i.test(link)) return fail('رابط البوست مطلوب ولازم يبدأ بـ http(s)');
 form.set('url', link);
 } else {
 form.set('text', String(template(p.text || '', scope) || ''));
 }
 url = 'https://oauth.reddit.com/api/submit';
 }

 var res = await httpCall(ctx, {
 url: url, method: 'POST',
 headers: {
 'Content-Type': 'application/x-www-form-urlencoded',
 Authorization: 'Bearer ' + token,
 'User-Agent': 'youssef-automation/1.0'
 },
 body: form.toString(), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 var errors = body && body.json && body.json.errors;
 if (!res.ok || (errors && errors.length)) return rdError(res, body, secrets);

 var d = (body && body.json && body.json.data) || {};
 return ok({
 posted: true, mode: p.mode || 'post',
 id: d.id || null, name: d.name || null,
 url: d.url || null,
 subreddit: d.subreddit || (p.subreddit ? 'r/' + String(p.subreddit).replace(/^r\//, '') : null),
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
