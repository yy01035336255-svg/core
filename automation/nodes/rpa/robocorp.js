/* الأتمتة — Robocorp Control Room
   يبدأ تشغيل عملية (process run) أو يسرد الورش. مفتاح: robocorpKey (بيرفكس RC-WSKEY).
   API: https://cloud.robocorp.com/api/v1/ — Authorization: RC-WSKEY <key>
   مخرج: {ok, data, error} — data = {status, data} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'robocorp', group: 'أتمتة', name: 'Robocorp', icon: '🦾', color: '#EE4B2B',
  description: 'يبدأ تشغيل عملية Robocorp Control Room أو يسرد الورش.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'robocorpKey' },
    { key: 'operation', label: 'العملية', type: 'select', required: true, default: 'start_run',
      options: [{ value: 'start_run', label: 'بدء تشغيل' }, { value: 'workspaces', label: 'سرد الورش' }] },
    { key: 'workspaceId', label: 'معرّف الورشة', type: 'text', required: false, default: '' },
    { key: 'processId', label: 'معرّف العملية', type: 'text', required: false, default: '' },
    { key: 'workerId', label: 'معرّف العامل (اختياري)', type: 'text', required: false, default: '' }
  ],
  subtitle: function (p) { return (p && p.operation === 'workspaces') ? 'الورش' : ((p && p.processId) ? 'عملية ' + p.processId : 'Robocorp'); },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'robocorpKey'] || secrets.robocorpKey || '';
    if (!key) return fail('مفتاح Robocorp غير مضبوط — ضيفه من إعدادات المنصة (robocorpKey)');
    var base = 'https://cloud.robocorp.com/api/v1/';
    var headers = { 'Content-Type': 'application/json', Authorization: 'RC-WSKEY ' + key };
    var req;
    if ((p.operation || 'start_run') === 'workspaces') {
      req = { url: base + 'workspaces', method: 'GET', headers: headers, timeoutMs: 25000 };
    } else {
      if (!p.workspaceId || !p.processId) return fail('معرّف الورشة ومعرّف العملية مطلوبين');
      var body = { process_id: template(p.processId, { params: p }) };
      if (p.workerId) body.worker_id = template(p.workerId, { params: p });
      req = { url: base + 'workspaces/' + encodeURIComponent(template(p.workspaceId, { params: p })) +
        '/processes/' + encodeURIComponent(template(p.processId, { params: p })) + '/runs',
        method: 'POST', headers: headers, body: JSON.stringify(body), timeoutMs: 30000 };
    }
    var res = await httpCall(ctx, req);
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Robocorp رفض الطلب: ' + ((out && (out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ status: res.status, data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
