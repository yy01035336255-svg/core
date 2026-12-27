/* الأتمتة — Error Trigger (مشغّل الأخطاء)
   مسار بيشتغل لما أي مسار تاني يفشل، وبياخد تفاصيل الخطأ.
   مخرج: {ok, data, error} — data = {failedNode, message, input, at} */
import { ok } from './_util.js';

var node = {
  id: 'error-trigger',
  group: 'basic',
  name: 'مشغّل الأخطاء',
  icon: '🚨',
  color: '#dc2626',
  description: 'يشتغل تلقائيًا لما مسار تاني يفشل، عشان تبعت تنبيه أو تصلّح.',
  inputs: 0,
  outputs: [{ id: 'main', label: 'خطأ' }],
  fields: [
    { key: 'workflowId', label: 'مسار معيّن (اختياري)', type: 'text', required: false, default: '',
      help: 'لو فاضي، بيشتغل على أي مسار.' }
  ],

  subtitle: function (p) { return (p && p.workflowId) ? 'مسار: ' + p.workflowId : 'أي مسار'; },

  async execute(ctx) {
    var err = (ctx && ctx.error) || {};
    return ok({
      failedNode: err.nodeId || null,
      nodeName: err.nodeName || null,
      message: err.message || 'خطأ غير معروف',
      workflowId: err.workflowId || null,
      at: new Date().toISOString(),
      input: ctx.input == null ? null : ctx.input
    });
  }
};

export default node;
