/* الأتمتة — Azure Functions (نداء)
   بينادي Azure Function بـ function key في الرابط.
   مخرج: {ok, data, error} — data = {status, body} */
import { ok, fail, template, httpCall, parseJson, scrub } from '../_util.js';

var node = {
  id: 'azurefn', group: 'أتمتة', name: 'Azure Functions', icon: '🔷', color: '#0078D4',
  description: 'بينادي Azure Function عبر HTTP trigger.', inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }], requiresKey: false,
  fields: [
    { key: 'url', label: 'رابط الدالة', type: 'text', required: true, default: '', placeholder: 'https://APP.azurewebsites.net/api/NAME' },
    { key: 'keyName', label: 'اسم مفتاح الدالة في الإعدادات', type: 'text', required: false, default: 'azureFnKey',
      help: 'اختياري — لو محتاجه، هيتضاف كـ ?code=.' },
    { key: 'payload', label: 'البيانات (JSON)', type: 'code', required: false, default: '{{input}}' }
  ],
  subtitle: function (p) { return String((p && p.url) || '').split('/').filter(Boolean).pop() || 'Azure Function'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    if (!p.url) return fail('رابط الدالة مطلوب');
    var url = p.url;
    var key = secrets[p.keyName || 'azureFnKey'] || '';
    if (key) url += (url.indexOf('?') === -1 ? '?' : '&') + 'code=' + encodeURIComponent(key);
    var raw = template(p.payload, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var res = await httpCall(ctx, { url: url, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw || '{}', timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    if (!res.ok) return fail(scrub('Azure Function رجّعت خطأ: HTTP ' + res.status, secrets));
    return ok({ status: res.status, body: parseJson(res.text).value });
  }
};
export default node;
