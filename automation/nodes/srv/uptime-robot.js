/* الأتمتة — UptimeRobot
   POST 'https://api.uptimerobot.com/v2/getMonitors'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'uptime-robot', group: 'سيرفرات', name: 'UptimeRobot', icon: '◆', color: '#0891B2',
  description: 'يسرد المراقبات في UptimeRobot.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'uptimeRobotKey' }"
  ],
  subtitle: function (p) { return 'UptimeRobot'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'uptimeRobotKey'] || secrets.uptimeRobotKey || '';
    if (!key) return fail('مفتاح UptimeRobot غير مضبوط — ضيفه من إعدادات المنصة (uptimeRobotKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { api_key: key, format: 'json' };
    var res = await httpCall(ctx, { url: 'https://api.uptimerobot.com/v2/getMonitors', method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('UptimeRobot رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { monitors: (out && out.monitors) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
