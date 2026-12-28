/* الأتمتة — X (تويتر): سلسلة (Thread)
 بينشر سلسلة تغريدات ورا بعض مربوطة كردود. افصل بين الأجزاء بسطر فيه ---
 التوكن من ctx.secrets (xToken). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function xError(res, body, secrets) {
 var d = (body && (body.detail || body.title || (body.errors && body.errors[0] && body.errors[0].message)))
 || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (res.status === 401) hint = ' — توكن X غلط أو انتهى.';
 else if (res.status === 403) hint = ' — التوكن مش معاه صلاحية tweet.write.';
 else if (res.status === 429) hint = ' — تجاوزت حد X، استنى ربع ساعة.';
 return fail(scrub('X رفض السلسلة: ' + d + hint, secrets), { status: res.status });
}

function parts(v) {
 var s = String(v || '');
 if (/-{3,}/.test(s)) return s.split(/\n?-{3,}\n?/).map(function (x) { return x.trim(); }).filter(Boolean);
 return s.split(/\n\s*\n/).map(function (x) { return x.trim(); }).filter(Boolean);
}

var node = {
 id: 'x-thread',
 group: 'سوشيال ميديا',
 name: 'X — سلسلة',
 icon: '🧵',
 color: '#15202b',
 description: 'ينشر سلسلة تغريدات على X — كل جزء مربوطة بالتالي كرد.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'xToken' },
 { key: 'text', label: 'نص السلسلة', type: 'code', required: true, default: '{{input}}',
 help: 'افصل بين التغريدات بسطر فيه --- أو بسطرين فاضيين. كل جزء ٢٨٠ حرف بحد أقصى.' },
 { key: 'replyTo', label: 'رد على تغريدة (id)', type: 'text', required: false, default: '',
 help: 'لو عايز السلسلة تبدأ كرد على تغريدة موجودة.' }
 ],

 subtitle: function (p) { return 'سلسلة → X'; },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'xToken';
 var token = secrets[keyName] || secrets.xToken || '';
 if (!token) return fail('توكن X مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var list = parts(template(p.text, scope));
 if (!list.length) return fail('نص السلسلة فاضي');
 if (list.length > 25) return fail('٢٥ تغريدة كتير في سلسلة واحدة — قسّمها');
 for (var i = 0; i < list.length; i++) {
 if (list[i].length > 280) return fail('التغريدة رقم ' + (i + 1) + ' أطول من ٢٨٠ حرف (' + list[i].length + ')');
 }

 var ids = [];
 var replyTo = p.replyTo ? String(p.replyTo) : null;
 for (var k = 0; k < list.length; k++) {
 var payload = { text: list[k] };
 if (replyTo) payload.reply = { in_reply_to_tweet_id: replyTo };
 var res = await httpCall(ctx, {
 url: 'https://api.x.com/2/tweets', method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
 body: JSON.stringify(payload), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets), { postedIds: ids, stoppedAt: k + 1 });
 var body = parseJson(res.text).value;
 if (!res.ok || (body && body.errors)) {
 var r = xError(res, body, secrets);
 return fail(r.error, { postedIds: ids, stoppedAt: k + 1 });
 }
 var id = (body && body.data && body.data.id) || null;
 if (!id) return fail('X مرجّعش معرّف التغريدة رقم ' + (k + 1), { postedIds: ids, stoppedAt: k + 1 });
 ids.push(id);
 replyTo = id;
 }

 return ok({
 posted: true, count: ids.length, tweetIds: ids,
 firstId: ids[0], lastId: ids[ids.length - 1],
 url: ids.length ? 'https://x.com/i/status/' + ids[0] : null,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
