/* الأتمتة — PlayHT
   POST 'https://api.play.ht/api/v2/tts/stream' — مفتاح: playhtKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'playht', group: 'ذكاء اصطناعي', name: 'PlayHT', icon: '🔊', color: '#111827',
  description: 'يحوّل نص لصوت عبر PlayHT.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'playhtKey' }",
    "{ key: 'userIdName', label: 'اسم مفتاح المستخدم', type: 'text', required: false, default: 'playhtUserId' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'voice', label: 'الصوت', type: 'text', required: false, default: 'ar-SA-HamedNeural' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'playhtKey'] || secrets.playhtKey || '';
    if (!key) return fail('مفتاح PlayHT غير مضبوط — ضيفه من إعدادات المنصة (playhtKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var uid = secrets[p.userIdName || 'playhtUserId'] || '';
    if (!uid) return fail('معرّف مستخدم PlayHT غير مضبوط (playhtUserId)');
    var body = { text: t(p.text || '{{input}}'), voice: t(p.voice || 'ar-SA-HamedNeural'), output_format: 'mp3', speed: 1 };
    var res = await httpCall(ctx, { url: 'https://api.play.ht/api/v2/tts/stream', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, 'X-USER-ID': uid }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('PlayHT رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { status: res.status, text: String(res.text || '').slice(0, 200) }, keyMasked: maskSecret(key) });
  }
};
export default node;
