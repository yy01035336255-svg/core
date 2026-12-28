/* الأتمتة — Rundeck (مهمة)
   يشغّل مهمة Rundeck. مفتاح: rundeckToken + رابط السيرفر.
   مخرج: {ok, data, error} — data = {executionId} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'rundeck', group: 'أتمتة', name: 'Rundeck', icon: '🛠️', color: '#F73B3B',
  description: 'يشغّل مهمة (job) على Rundeck.', inputs: 1,
  outputs: [{ id: 'main', label: 'التشغيل' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'rundeckToken' },
    { key: 'server', label: 'رابط السيرفر', type: 'text', required: true, default: '', placeholder: 'https://rundeck.example.com' },
    { key: 'project', label: 'المشروع', type: 'text', required: true, default: '' },
    { key: 'jobId', label: 'معرّف المهمة', type: 'text', required: true, default: '' },
    { key: 'options', label: 'الخيارات (JSON)', type: 'code', required: false, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.jobId) ? p.jobId : 'Rundeck'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'rundeckToken'] || secrets.rundeckToken || '';
    if (!token) return fail('توكن Rundeck غير مضبوط — ضيفه من إعدادات المنصة (rundeckToken)');
    if (!p.server || !p.project || !p.jobId) return fail('السيرفر والمشروع ومعرّف المهمة مطلوبين');
    var base = String(p.server).replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
    var raw = template(p.options, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var opts = {};
    try { opts = JSON.parse(raw || '{}'); } catch (e) { opts = {}; }
    var body = JSON.stringify({ argString: Object.keys(opts).map(function (k) { return '-' + k + ' ' + JSON.stringify(opts[k]); }).join(' ') });
    var url = base + '/api/14/job/' + encodeURIComponent(p.jobId) + '/run?autostart=true';
    var res = await httpCall(ctx, { url: url, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Rundeck-Auth-Token': token, Accept: 'application/json' },
      body: body, timeoutMs: 30000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Rundeck رفض التشغيل: ' + (((out && (out.message || out.error)) || ('HTTP ' + res.status))), secrets));
    return ok({ executionId: (out && out.id) || null, status: (out && out.status) || null, keyMasked: maskSecret(token) });
  }
};
export default node;
