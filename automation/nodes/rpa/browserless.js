/* الأتمتة — Browserless (متصفح)
   يشغّل سكربت Puppeteer على خدمة Browserless. مفتاح: browserlessToken.
   مخرج: {ok, data, error} — data = {result} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'browserless', group: 'أتمتة', name: 'Browserless', icon: '🧭', color: '#3B82F6',
  description: 'يشغّل سكربت Puppeteer على Browserless وياخد نتيجة.', inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'browserlessToken' },
    { key: 'endpoint', label: 'العنوان', type: 'text', required: true, default: 'https://chrome.browserless.io/content' },
    { key: 'url', label: 'الصفحة', type: 'text', required: true, default: '', placeholder: 'https://example.com' },
    { key: 'waitFor', label: 'انتظار عنصر (CSS)', type: 'text', required: false, default: '' }
  ],
  subtitle: function (p) { return (p && p.url) ? String(p.url).replace(/^https?:\/\//, '').slice(0, 28) : 'Browserless'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'browserlessToken'] || secrets.browserlessToken || '';
    if (!token) return fail('توكن Browserless غير مضبوط — ضيفه من إعدادات المنصة (browserlessToken)');
    if (!p.url) return fail('الصفحة مطلوبة');
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var body = { url: template(p.url, scope) };
    if (p.waitFor) body.waitForSelector = { selector: template(p.waitFor, scope) };
    var ep = String(p.endpoint || 'https://chrome.browserless.io/content');
    var res = await httpCall(ctx, { url: ep + (ep.indexOf('?') === -1 ? '?' : '&') + 'token=' + encodeURIComponent(token), method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
      body: JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    if (!res.ok) return fail(scrub('Browserless رفض الطلب: HTTP ' + res.status + ' ' + String(res.text || '').slice(0, 120), secrets));
    var parsed = parseJson(res.text);
    return ok({ result: parsed.ok ? parsed.value : String(res.text || '').slice(0, 20000), keyMasked: maskSecret(token) });
  }
};
export default node;
