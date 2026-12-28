/* الأتمتة — Bluesky (AT Protocol)
 بينشر بوست على Bluesky بحساب وكلمة سر تطبيق (App password).
 المفاتيح من ctx.secrets (blueskyHandle / blueskyPassword). عمرها ما تظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var PDS = 'https://bsky.social';

var node = {
 id: 'bluesky',
 group: 'سوشيال ميديا',
 name: 'بلوسكاي (Bluesky)',
 icon: '🦋',
 color: '#0085ff',
 description: 'ينشر بوست نصي على Bluesky (بحساب وكلمة سر تطبيق).',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'handleKey', label: 'اسم مفتاح الحساب', type: 'text', required: false, default: 'blueskyHandle',
 help: 'مثال: youssef.bsky.social' },
 { key: 'passKey', label: 'اسم مفتاح كلمة سر التطبيق', type: 'text', required: false, default: 'blueskyPassword',
 help: 'App password من إعدادات Bluesky (مش كلمة سر الحساب).' },
 { key: 'text', label: 'نص البوست', type: 'code', required: true, default: '{{input}}', help: 'الحد ٣٠٠ حرف.' },
 { key: 'lang', label: 'اللغة', type: 'text', required: false, default: 'ar' },
 { key: 'replyTo', label: 'رد على بوست (uri)', type: 'text', required: false, default: '',
 help: 'at://... للبوست الأصلي، مع cid بتاعه في الحقل اللي بعده.' },
 { key: 'replyCid', label: 'cid البوست الأصلي', type: 'text', required: false, default: '' }
 ],

 subtitle: function (p) { return 'بوست → Bluesky'; },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var handle = secrets[p.handleKey || 'blueskyHandle'] || secrets.blueskyHandle || '';
 var password = secrets[p.passKey || 'blueskyPassword'] || secrets.blueskyPassword || '';
 if (!handle) return fail('حساب Bluesky مش مضبوط — ضيفه من إعدادات اللوحة (blueskyHandle)');
 if (!password) return fail('كلمة سر تطبيق Bluesky مش مضبوطة — ضيفها من إعدادات اللوحة (blueskyPassword)');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var text = String(template(p.text, scope) || '');
 if (!text.trim()) return fail('نص البوست فاضي');
 if (text.length > 300) return fail('بوست Bluesky أطول من ٣٠٠ حرف (' + text.length + ')');

 var ses = await httpCall(ctx, {
 url: PDS + '/xrpc/com.atproto.server.createSession', method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ identifier: handle, password: password }), timeoutMs: 30000
 });
 if (ses.error) return fail(scrub(ses.error, secrets));
 var sb = parseJson(ses.text).value;
 if (!ses.ok || !sb || !sb.accessJwt) {
 var m = (sb && (sb.message || sb.error)) || ('HTTP ' + ses.status);
 var hint = ses.status === 401 ? ' — الحساب أو كلمة سر التطبيق غلط.' : '';
 return fail(scrub('Bluesky رفض تسجيل الدخول: ' + m + hint, secrets), { status: ses.status });
 }

 var record = { text: text, createdAt: new Date().toISOString() };
 if (p.lang) record.langs = [String(p.lang)];
 if (p.replyTo && p.replyCid) {
 record.reply = { root: { uri: String(p.replyTo), cid: String(p.replyCid) },
 parent: { uri: String(p.replyTo), cid: String(p.replyCid) } };
 }

 var rec = await httpCall(ctx, {
 url: PDS + '/xrpc/com.atproto.repo.createRecord', method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sb.accessJwt },
 body: JSON.stringify({ repo: sb.did, collection: 'app.bsky.feed.post', record: record }), timeoutMs: 30000
 });
 if (rec.error) return fail(scrub(rec.error, secrets));
 var rb = parseJson(rec.text).value;
 if (!rec.ok || !rb || !rb.uri) {
 var m2 = (rb && (rb.message || rb.error)) || ('HTTP ' + rec.status);
 return fail(scrub('Bluesky رفض النشر: ' + m2, secrets), { status: rec.status });
 }

 var rkey = String(rb.uri).split('/').pop();
 return ok({
 posted: true, uri: rb.uri, cid: rb.cid || null,
 handle: sb.handle || handle,
 url: 'https://bsky.app/profile/' + (sb.handle || handle) + '/post/' + rkey,
 keyMasked: maskSecret(password)
 });
 }
};

export default node;
