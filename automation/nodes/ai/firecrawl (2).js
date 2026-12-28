/* الأتمتة — Firecrawl
   POST 'https://api.firecrawl.dev/v1/scrape' — مفتاح: firecrawlKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'firecrawl', group: 'ذكاء اصطناعي', name: 'Firecrawl', icon: '🔥', color: '#F97316',
  description: 'يزحف صفحة ويحوّلها لماركداون نظيف.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'firecrawlKey' },
    { key: 'url', label: 'الرابط', type: 'text', required: true, default: '' },
    { key: 'formats', label: 'الصيغة', type: 'select', required: false, default: 'markdown', options: [{ value: 'markdown', label: 'ماركداون' }, { value: 'html', label: 'HTML' }] }
  ],
  subtitle: function (p) { return 'Firecrawl'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'firecrawlKey'] || secrets.firecrawlKey || '';
    if (!key) return fail('مفتاح Firecrawl غير مضبوط — ضيفه من إعدادات المنصة (firecrawlKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { url: t(p.url), formats: [p.formats || 'markdown'] };
    var res = await httpCall(ctx, { url: 'https://api.firecrawl.dev/v1/scrape', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Firecrawl رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out && out.data ? out.data : out, keyMasked: maskSecret(key) });
  }
};
export default node;
