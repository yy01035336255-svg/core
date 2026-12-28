/* الأتمتة — Cloudflare Worker (نداء)
   بينادي Cloudflare Worker (رابطك أنت، مش عندنا). مفتاح اختياري في هيدر.
   مخرج: {ok, data, error} — data = {status, body} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'cfworker', group: 'أتمتة', name: 'Cloudflare Worker', icon: '🟠', color: '#F38020',
  description: 'بينادي Cloudflare Worker على رابطك أنت.', inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }], requiresKey: false,
  fields: [
    { key: 'url', label: 'رابط الـ Worker', type: 'text', required: true, default: '', placeholder: 'https://my-worker.example.workers.dev' },
    { key: 'keyName', label: 'اسم المفتاح (اختياري)', type: 'text', required: false, default: 'workerToken' },
    { key: 'headerName', label: 'اسم الهيدر', type: 'text', required: false, default: 'Authorization' },
    { key: 'payload', label: 'البيانات (JSON)', type: 'code', required: false, default: '{{input}}' }
  ],
  subtitle: function (p) { return String((p && p.url) || '').replace(/^https?:\/\//, '').slice(0, 30) || 'Worker'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    if (!p.url) return fail('رابط الـ Worker مطلوب');
    var raw = template(p.payload, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var headers = { 'Content-Type': 'application/json' };
    var key = secrets[p.keyName || 'workerToken'] || '';
    if (key) headers[p.headerName || 'Authorization'] = key;
    var res = await httpCall(ctx, { url: p.url, method: 'POST', headers: headers, body: raw || '{}', timeoutMs: 30000 });
    if (res.error) return fail(scrub(res.error, secrets));
    if (!res.ok) return fail(scrub('Worker رجّع خطأ: HTTP ' + res.status, secrets));
    return ok({ status: res.status, body: parseJson(res.text).value, keyMasked: key ? maskSecret(key) : null });
  }
};
export default node;
