/* الأتمتة — Vertex AI (Gemini على Google Cloud)
   POST https://{loc}-aiplatform.googleapis.com/v1/projects/{p}/locations/{loc}/publishers/google/models/{m}:generateContent */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'vertex', group: 'ذكاء اصطناعي', name: 'Vertex AI — Gemini', icon: '◆', color: '#4285f4',
  description: 'بيسأل Gemini على Vertex AI بتوكن وصول من Google Cloud.',
  inputs: 1, outputs: [{ id: 'main', label: 'الرد' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'gcpToken' },
    { key: 'project', label: 'Project ID', type: 'text', required: true, default: '' },
    { key: 'location', label: 'المنطقة', type: 'text', required: true, default: 'us-central1' },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'gemini-2.0-flash' },
    { key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 45000 }
  ],
  subtitle: function (p) { return p && p.model ? 'Vertex · ' + p.model : 'Vertex AI'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'gcpToken');
    if (!token) return fail('توكن Google Cloud غير مضبوط — ضيفه من إعدادات المنصة (gcpToken)');
    var project = tpl(ctx, p.project);
    var loc = tpl(ctx, p.location) || 'us-central1';
    if (!project) return fail('Project ID مطلوب');
    var model = tpl(ctx, p.model) || 'gemini-2.0-flash';
    var url = 'https://' + loc + '-aiplatform.googleapis.com/v1/projects/' + encodeURIComponent(project)
      + '/locations/' + encodeURIComponent(loc) + '/publishers/google/models/' + encodeURIComponent(model) + ':generateContent';
    var res = await call(ctx, {
      url: url, method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: tpl(ctx, p.prompt) }] }] }),
      timeoutMs: Number(p.timeoutMs) || 45000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Vertex AI', res));
    var cand = (res.json && res.json.candidates && res.json.candidates[0]) || {};
    var parts = (cand.content && cand.content.parts) || [];
    return ok({ text: parts.map(function (x) { return x.text; }).join(''), finishReason: cand.finishReason || null });
  }
};
