/* الأتمتة — Voiceflow (محادثة)
   يبعت رسالة لمشروع Voiceflow ويرجّع الرد. مفتاح: voiceflowKey.
   مخرج: {ok, data, error} — data = {traces} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'voiceflow', group: 'أتمتة', name: 'Voiceflow', icon: '🗣️', color: '#3D3DFF',
  description: 'يبعت رسالة لمشروع Voiceflow ويرجّع الرد.', inputs: 1,
  outputs: [{ id: 'main', label: 'الرد' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'voiceflowKey' },
    { key: 'userID', label: 'معرّف المستخدم', type: 'text', required: true, default: 'automation' },
    { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' },
    { key: 'versionId', label: 'معرّف الإصدار', type: 'text', required: false, default: 'production' }
  ],
  subtitle: function () { return 'Voiceflow'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'voiceflowKey'] || secrets.voiceflowKey || '';
    if (!key) return fail('مفتاح Voiceflow غير مضبوط — ضيفه من إعدادات المنصة (voiceflowKey)');
    var userID = template(p.userID || 'automation', { params: p });
    var body = { action: { type: 'text', payload: template(p.text, { input: ctx.input, vars: ctx.vars || {}, params: p }) } };
    var url = 'https://general-runtime.voiceflow.com/state/user/' + encodeURIComponent(userID) + '/interact?versionID=' + encodeURIComponent(p.versionId || 'production');
    var res = await httpCall(ctx, { url: url, method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: key },
      body: JSON.stringify(body), timeoutMs: 30000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Voiceflow رفض الطلب: HTTP ' + res.status, secrets));
    return ok({ traces: out, keyMasked: maskSecret(key) });
  }
};
export default node;
