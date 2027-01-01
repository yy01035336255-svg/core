/* الأتمتة — تكامل X (تويتر) — تغريدة عبر API v2
 محتاج توكن user context من ctx.secrets (افتراضيًا xToken).
 المفتاح عمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

function xError(res, body, secrets) {
 var detail = (body && (body.detail || body.title)) || String(res.text || '').slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (res.status === 401) hint = ' — التوكن غلط أو انتهى.';
 else if (res.status === 403) hint = ' — التوكن مش معاه صلاحية نشر (لازم user context token بصلاحية tweet.write، مش app-only).';
 else if (res.status === 429) hint = ' — تجاوزت حد النشر، استنى شوية.';
 else if (res.status === 402) hint = ' — الحساب محتاج باقة API مدفوعة للنشر.';
 return fail(scrub('X رفض الطلب: ' + detail + hint, secrets), { status: res.status });
}

var node = {
 id: 'x-post',
 group: 'سوشيال ميديا',
 name: 'X (تويتر)',
 icon: '🐦',
 color: 'var(--ink, #1c1c1c)',
 description: 'ينشر تغريدة على X، أو رد على تغريدة.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'xToken',
 help: 'توكن OAuth 2.0 بصلاحية tweet.write (user context).' },
 { key: 'text', label: 'نص التغريدة', type: 'code', required: true, default: '{{input}}',
 help: 'الحد 280 حرف. تقدر تستخدم {{input.field}}.' },
 { key: 'replyTo', label: 'رد على تغريدة (id)', type: 'text', required: false, default: '',
 help: 'اختياري — معرّف التغريدة اللي عايز ترد عليها.' },
 { key: 'quoteUrl', label: 'اقتباس رابط', type: 'text', required: false, default: '',
 help: 'اختياري — رابط التغريدة اللي عايز تقتبسها.' }
 ],

 subtitle: function (p) { return String((p && p.text) || 'تغريدة').slice(0, 40); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'xToken';
 var token = secrets[keyName] || secrets.xToken || '';
 if (!token) return fail('توكن X مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var text = template(p.text, scope);
 if (!String(text || '').trim()) return fail('نص التغريدة فاضي');
 if (String(text).length > 280) return fail('التغريدة أطول من 280 حرف (' + String(text).length + ') — قصّرها');

 var payload = { text: text };
 var replyTo = template(p.replyTo || '', scope).trim();
 if (replyTo) payload.reply = { in_reply_to_tweet_id: replyTo };
 var quoteUrl = template(p.quoteUrl || '', scope).trim();
 if (quoteUrl) payload.quote_tweet_id = quoteUrl;

 var res = await httpCall(ctx, { url: 'https://api.x.com/2/tweets', method: 'POST',
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
 body: JSON.stringify(payload), timeoutMs: 30000 });
 if (res.error) {
 var err = scrub(res.error, secrets);
 if (/failed to fetch|networkerror|load failed/i.test(err)) {
 err = 'X مش بتسمح بالاتصال من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return fail(err);
 }
 var body = parseJson(res.text).value;
 if (!res.ok) return xError(res, body, secrets);

 var id = (body && body.data && body.data.id) || null;
 return ok({ posted: true, id: id, text: (body && body.data && body.data.text) || text,
 url: id ? 'https://x.com/i/web/status/' + id : null, keyMasked: maskSecret(token) });
 }
};

export default node;
