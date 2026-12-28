/* الأتمتة — Apify (تشغيل Actor)
   يشغّل Actor على Apify ويرجّع نتيجة التشغيل. مفتاح: apifyToken.
   مخرج: {ok, data, error} — data = {runId, status, datasetId} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'apify', group: 'أتمتة', name: 'Apify (Actor)', icon: '🕷️', color: '#FF9012',
  description: 'يشغّل Actor على Apify (سكرابينج/أتمتة متصفح).', inputs: 1,
  outputs: [{ id: 'main', label: 'التشغيل' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'apifyToken' },
    { key: 'actorId', label: 'معرّف الـ Actor', type: 'text', required: true, default: '', placeholder: 'apify/web-scraper' },
    { key: 'input', label: 'مدخلات الـ Actor (JSON)', type: 'code', required: false, default: '{{input}}' },
    { key: 'wait', label: 'يستنى النتيجة', type: 'boolean', required: false, default: false }
  ],
  subtitle: function (p) { return (p && p.actorId) || 'Apify'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'apifyToken'] || secrets.apifyToken || '';
    if (!token) return fail('توكن Apify غير مضبوط — ضيفه من إعدادات المنصة (apifyToken)');
    if (!p.actorId) return fail('معرّف الـ Actor مطلوب');
    var raw = template(p.input, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var url = 'https://api.apify.com/v2/acts/' + encodeURIComponent(p.actorId).replace('%2F', '~') + '/runs?token=' + encodeURIComponent(token);
    var res = await httpCall(ctx, { url: url, method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: raw || '{}', timeoutMs: p.wait ? 120000 : 30000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Apify رفض التشغيل: ' + (((out && out.error && out.error.message) || ('HTTP ' + res.status))), secrets));
    var run = (out && out.data) || {};
    return ok({ runId: run.id || null, status: run.status || null, datasetId: run.defaultDatasetId || null, keyMasked: maskSecret(token) });
  }
};
export default node;
