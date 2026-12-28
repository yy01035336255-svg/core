/* الأتمتة — Copy.ai (Workflow API)
   POST https://api.copy.ai/workflow/run — هيدر x-api-key */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'copyai', group: 'ذكاء اصطناعي', name: 'Copy.ai — وركفلو كتابة', icon: '◆', color: '#0ea5e9',
  description: 'بيشغّل وركفلو كتابة في Copy.ai ويرجّع الناتج.',
  inputs: 1, outputs: [{ id: 'main', label: 'الناتج' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'copyaiKey' },
    { key: 'workflowId', label: 'Workflow ID', type: 'text', required: true, default: '' },
    { key: 'input', label: 'المدخل', type: 'code', required: true, default: '{{input.text}}' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 60000 }
  ],
  subtitle: function () { return 'Copy.ai'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'copyaiKey');
    if (!key) return fail('مفتاح Copy.ai غير مضبوط — ضيفه من إعدادات المنصة (copyaiKey)');
    if (!p.workflowId) return fail('Workflow ID مطلوب');
    var res = await call(ctx, {
      url: 'https://api.copy.ai/workflow/run', method: 'POST',
      headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ workflowId: String(p.workflowId), startVariables: { input: tpl(ctx, p.input) } }),
      timeoutMs: Number(p.timeoutMs) || 60000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Copy.ai', res));
    return ok({ runId: (res.json && res.json.id) || null, output: (res.json && (res.json.output || res.json.data)) || null });
  }
};
