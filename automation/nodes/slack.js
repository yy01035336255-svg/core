/* الأتمتة — عقدة ١١: Slack
   تبعت رسالة على قناة: عن طريق ويب هوك داخل (الأسهل)، أو توكن بوت + قناة.
   المفتاح من ctx.secrets ومش بيظهر في أي ناتج.
   مخرج: {ok, data, error} — data = {sent, channel, ts} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from './_util.js';

var node = {
  id: 'slack',
  group: 'integration',
  name: 'Slack',
  icon: '💬',
  color: '#4a154b',
  description: 'يبعت رسالة على قناة Slack.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }],
  requiresKey: true,
  fields: [
    { key: 'mode', label: 'طريقة الإرسال', type: 'select', required: true, default: 'webhook',
      options: [{ value: 'webhook', label: 'ويب هوك (أسهل)' }, { value: 'bot', label: 'توكن بوت + قناة' }] },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'slackWebhook',
      help: 'ويب هوك: slackWebhook · بوت: slackToken.' },
    { key: 'channel', label: 'القناة', type: 'text', required: false, default: '',
      placeholder: '#general', showIf: { field: 'mode', equals: 'bot' } },
    { key: 'text', label: 'نص الرسالة', type: 'code', required: true, default: '{{input}}',
      help: 'تقدر تستخدم {{input.field}}.' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
  ],

  subtitle: function (p) { return (p && p.mode === 'bot' ? 'بوت ' + (p.channel || '') : 'ويب هوك'); },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var keyName = p.keyName || (p.mode === 'bot' ? 'slackToken' : 'slackWebhook');
    var key = secrets[keyName] || secrets.slackWebhook || secrets.slackToken || '';
    if (!key) return fail('مفتاح Slack غير مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');

    var text = template(p.text, { input: ctx.input, vars: ctx.vars || {}, params: p });
    if (!String(text || '').trim()) return fail('نص الرسالة فاضي');

    var req;
    if (p.mode === 'bot') {
      if (!p.channel) return fail('حدد القناة');
      req = { url: 'https://slack.com/api/chat.postMessage', method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8', Authorization: 'Bearer ' + key },
        body: JSON.stringify({ channel: p.channel, text: text }) };
    } else {
      req = { url: key, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: text }) };
    }

    var res = await httpCall(ctx, { url: req.url, method: req.method, headers: req.headers, body: req.body, timeoutMs: p.timeoutMs });
    if (res.error) return fail(scrub(res.error, secrets));

    var body = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Slack رفض الطلب: ' + (res.text || res.status).toString().slice(0, 200), secrets));
    if (body && body.ok === false) return fail(scrub('Slack: ' + (body.error || 'خطأ غير معروف'), secrets));

    return ok({ sent: true, mode: p.mode || 'webhook', channel: (body && body.channel) || p.channel || null, ts: (body && body.ts) || null, keyMasked: maskSecret(key) });
  }
};

export default node;
