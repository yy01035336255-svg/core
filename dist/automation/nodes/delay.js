/* الأتمتة — عقدة ٧: تأخير (Delay)
   توقف المسار مدة محددة، أو لحد وقت معين.
   مخرج: {ok, data, error} — data = {waitedMs, resumeAt} */
import { ok, fail } from './_util.js';

var node = {
  id: 'delay',
  group: 'تحكم في المسار',
  name: 'تأخير',
  icon: '⏳',
  color: '#eab308',
  description: 'يستنى مدة قبل ما يكمّل، أو لحد وقت محدد في اليوم.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'بعد الانتظار' }],
  fields: [
    { key: 'mode', label: 'طريقة الانتظار', type: 'select', required: true, default: 'duration',
      options: [{ value: 'duration', label: 'مدة' }, { value: 'until', label: 'لحد وقت' }] },
    { key: 'amount', label: 'المقدار', type: 'number', required: true, default: 1,
      showIf: { field: 'mode', equals: 'duration' } },
    { key: 'unit', label: 'الوحدة', type: 'select', required: true, default: 'minutes',
      options: [{ value: 'seconds', label: 'ثانية' }, { value: 'minutes', label: 'دقيقة' },
                { value: 'hours', label: 'ساعة' }, { value: 'days', label: 'يوم' }],
      showIf: { field: 'mode', equals: 'duration' } },
    { key: 'until', label: 'الوقت (HH:MM)', type: 'text', required: true, default: '09:00', placeholder: '09:00',
      showIf: { field: 'mode', equals: 'until' } },
    { key: 'maxMs', label: 'أقصى انتظار (مللي ثانية)', type: 'number', required: false, default: 300000,
      help: 'حماية: لو الحساب طلع أطول من كده، العقدة تفشل بدل ما تعلّق المسار.' }
  ],

  subtitle: function (p) {
    if (!p) return 'انتظار';
    if (p.mode === 'until') return 'لحد ' + (p.until || '09:00');
    var u = { seconds: 'ث', minutes: 'د', hours: 'س', days: 'ي' }[p.unit || 'minutes'];
    return (p.amount || 1) + ' ' + u;
  },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var waitMs = 0;
    var resumeAt;

    if (p.mode === 'until') {
      var m = /^(\d{1,2}):(\d{2})$/.exec(String(p.until || '').trim());
      if (!m) return fail('الوقت لازم يكون بصيغة HH:MM');
      var now = new Date();
      var target = new Date(now.getTime());
      target.setHours(Number(m[1]), Number(m[2]), 0, 0);
      if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1);
      waitMs = target.getTime() - now.getTime();
      resumeAt = target.toISOString();
    } else {
      var factor = { seconds: 1000, minutes: 60000, hours: 3600000, days: 86400000 }[p.unit || 'minutes'] || 60000;
      waitMs = Math.max(0, Number(p.amount || 0) * factor);
      resumeAt = new Date(Date.now() + waitMs).toISOString();
    }

    var maxMs = Number(p.maxMs);
    if (isNaN(maxMs) || maxMs <= 0) maxMs = 300000;
    if (waitMs > maxMs) return fail('الانتظار المطلوب أطول من الحد المسموح (' + Math.round(maxMs / 1000) + ' ثانية)');

    if (ctx && typeof ctx.sleep === 'function') {
      await ctx.sleep(waitMs);
    } else if (waitMs > 0) {
      await new Promise(function (r) { setTimeout(r, waitMs); });
    }
    return ok({ waitedMs: waitMs, resumeAt: resumeAt });
  }
};

export default node;
