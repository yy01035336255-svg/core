/* الأتمتة — OpusClip (قص فيديو)
   POST https://api.opus.pro/api/clip-projects — Bearer */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'opusclip', group: 'ذكاء اصطناعي', name: 'OpusClip — قص فيديو', icon: '◆', color: '#111111',
  description: 'بيبعت رابط فيديو لـOpusClip ويقص منه مقاطع قصيرة.',
  inputs: 1, outputs: [{ id: 'main', label: 'المشروع' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'opusclipKey' },
    { key: 'videoUrl', label: 'رابط الفيديو', type: 'text', required: true, default: '{{input.url}}' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 60000 }
  ],
  subtitle: function () { return 'OpusClip'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'opusclipKey');
    if (!key) return fail('مفتاح OpusClip غير مضبوط — ضيفه من إعدادات المنصة (opusclipKey)');
    var url = tpl(ctx, p.videoUrl);
    if (!url) return fail('رابط الفيديو فاضي');
    var res = await call(ctx, {
      url: 'https://api.opus.pro/api/clip-projects', method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoUrl: url, curationPref: { model: 'ClipBasic' } }),
      timeoutMs: Number(p.timeoutMs) || 60000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('OpusClip', res));
    var d = (res.json && (res.json.data || res.json)) || {};
    return ok({ projectId: d.id || d.projectId || null, status: d.status || null });
  }
};
