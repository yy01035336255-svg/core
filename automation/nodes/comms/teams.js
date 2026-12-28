/* الأتمتة — Microsoft Teams (رسالة)
   يبعت رسالة على قناة Teams: ويب هوك داخل (الأسهل) أو Microsoft Graph بتوكن.
   مخرج: {ok, data, error} — data = {sent, mode, id} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'teams',
  group: 'تواصل',
  name: 'Microsoft Teams',
  icon: '🟦',
  color: '#6264A7',
  description: 'يبعت رسالة على قناة Teams (ويب هوك أو Graph).',
  inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }],
  requiresKey: true,
  fields: [
    { key: 'mode', label: 'طريقة الإرسال', type: 'select', required: true, default: 'webhook',
      options: [{ value: 'webhook', label: 'ويب هوك (أسهل)' }, { value: 'graph', label: 'Graph + قناة' }] },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'teamsWebhook',
      help: 'ويب هوك: teamsWebhook · Graph: msToken.' },
    { key: 'teamId', label: 'معرّف الفريق', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'graph' } },
    { key: 'channelId', label: 'معرّف القناة', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'graph' } },
    { key: 'text', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.mode === 'graph') ? 'Graph' : 'ويب هوك'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var keyName = p.keyName || (p.mode === 'graph' ? 'msToken' : 'teamsWebhook');
    var key = secrets[keyName] || secrets.teamsWebhook || secrets.msToken || '';
    if (!key) return fail('مفتاح Teams غير مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
    var text = template(p.text, { input: ctx.input, vars: ctx.vars || {}, params: p });
    if (!String(text || '').trim()) return fail('الرسالة فاضية');

    var req;
    if (p.mode === 'graph') {
      if (!p.teamId || !p.channelId) return fail('معرّف الفريق والقناة مطلوبين');
      req = { url: 'https://graph.microsoft.com/v1.0/teams/' + encodeURIComponent(p.teamId) + '/channels/' + encodeURIComponent(p.channelId) + '/messages',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({ body: { contentType: 'text', content: String(text) } }) };
    } else {
      req = { url: key, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: String(text) }) };
    }
    var res = await httpCall(ctx, { url: req.url, method: 'POST', headers: req.headers, body: req.body, timeoutMs: 20000 });
    if (res.error) return fail(scrub(res.error, secrets));
    if (!res.ok) return fail(scrub('Teams رفض الرسالة: ' + String(res.text || res.status).slice(0, 180), secrets));
    var body = parseJson(res.text).value;
    return ok({ sent: true, mode: p.mode || 'webhook', id: (body && body.id) || null, keyMasked: maskSecret(key) });
  }
};
export default node;
