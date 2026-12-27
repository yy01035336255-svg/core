/* الأتمتة — عقدة ٨: تكرار (Loop)
   بتلف على مصفوفة وبتنفّذ الفرع لكل عنصر (أو دفعات).
   المحرك بيقرأ data.items ويشغّل الفرع لكل عنصر، وبيستخدم data.index.
   مخرج: {ok, data, error} — data = {items, count, batchSize, maxIterations} */
import { ok, fail, get } from './_util.js';

var node = {
  id: 'loop',
  group: 'تحكم في المسار',
  name: 'تكرار',
  icon: '🔁',
  color: '#6366f1',
  description: 'يلف على قائمة ويشغّل الفرع لكل عنصر، أو على دفعات.',
  inputs: 1,
  outputs: [{ id: 'each', label: 'لكل عنصر' }, { id: 'done', label: 'بعد الخلاص' }],
  fields: [
    { key: 'path', label: 'مسار القائمة', type: 'text', required: true, default: 'input.items',
      placeholder: 'input.items', help: 'لو فاضي بياخد المدخل نفسه لو مصفوفة.' },
    { key: 'mode', label: 'طريقة اللف', type: 'select', required: true, default: 'each',
      options: [{ value: 'each', label: 'عنصر عنصر' }, { value: 'batch', label: 'دفعات' }] },
    { key: 'batchSize', label: 'حجم الدفعة', type: 'number', required: false, default: 10,
      showIf: { field: 'mode', equals: 'batch' } },
    { key: 'maxIterations', label: 'أقصى عدد لفات', type: 'number', required: false, default: 100,
      help: 'حماية من اللف اللانهائي.' }
  ],

  subtitle: function (p) {
    if (!p) return 'تكرار';
    return (p.mode === 'batch' ? 'دفعات ' + (p.batchSize || 10) : 'عنصر عنصر') + ' · ' + (p.path || 'input.items');
  },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var list = p.path ? get(scope, p.path, undefined) : ctx.input;
    if (typeof list === 'string') {
      try { list = JSON.parse(list); } catch (e) { list = list.split('\n'); }
    }
    if (!Array.isArray(list)) return fail('المسار "' + (p.path || 'input') + '" مش فيه قائمة');

    var max = Number(p.maxIterations) || 100;
    var items = list.slice(0, max);
    var batchSize = Math.max(1, Number(p.batchSize) || 10);
    var batches = [];
    if (p.mode === 'batch') {
      for (var i = 0; i < items.length; i += batchSize) batches.push(items.slice(i, i + batchSize));
    }

    return ok({
      items: items,
      count: items.length,
      truncated: list.length > items.length,
      mode: p.mode || 'each',
      batchSize: batchSize,
      batches: p.mode === 'batch' ? batches : undefined,
      branch: 'each'
    });
  }
};

export default node;
