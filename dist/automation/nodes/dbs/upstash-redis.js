/* الأتمتة — Upstash Redis
   POST t(p.url).replace(/\/$/, '')
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'upstash-redis', group: 'قواعد بيانات', name: 'Upstash Redis', icon: '▥', color: '#4B5563',
  description: 'ينفّذ أمر Redis عبر REST في Upstash.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'upstashRedisKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.upstash.io' }",
    "{ key: 'command', label: 'الأمر (JSON)', type: 'code', required: true, default: '[\"PING\"]' }"
  ],
  subtitle: function (p) { return 'Upstash Redis'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'upstashRedisKey'] || secrets.upstashRedisKey || '';
    if (!key) return fail('مفتاح Upstash Redis غير مضبوط — ضيفه من إعدادات المنصة (upstashRedisKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var cmd; try { cmd = JSON.parse(t(p.command || '[\"PING\"]')); } catch (e) { return fail('الأمر مش JSON صالح'); }
    var body = cmd;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, ''), method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Upstash Redis رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { result: (out && out.result) !== undefined ? out.result : out }, keyMasked: maskSecret(key) });
  }
};
export default node;
