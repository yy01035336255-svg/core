/* الأتمتة — Limit (حد أقصى)
   ياخد أول أو آخر عدد معيّن من العناصر.
   مخرج: {ok, data, error} — data = {items, count, total} */
import { ok, fail, get } from './_util.js';

var node = {
  id: 'limit',
  group: 'بيانات',
  name: 'حد أقصى (Limit)',
  icon: '🔢',
  color: '#0891b2',
  description: 'ياخد أول N عنصر أو آخر N من قائمة.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'محدود' }],
  fields: [
    { key: 'path', label: 'مسار القائمة', type: 'text', required: false, default: '', placeholder: 'input.items' },
    { key: 'max', label: 'العدد', type: 'number', required: true, default: 10 },
    { key: 'from', label: 'من', type: 'select', required: true, default: 'first',
      options: [{ value: 'first', label: 'الأول' }, { value: 'last', label: 'الآخر' }] }
  ],

  subtitle: function (p) { return (p && p.from === 'last' ? 'آخر ' : 'أول ') + ((p && p.max) || 10); },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var list = p.path ? get({ input: ctx.input, vars: ctx.vars || {} }, p.path, undefined) : ctx.input;
    if (!Array.isArray(list)) return fail('محتاج قائمة');
    var max = Math.max(0, Number(p.max) || 0);
    var items = p.from === 'last' ? list.slice(Math.max(0, list.length - max)) : list.slice(0, max);
    return ok({ items: items, count: items.length, total: list.length });
  }
};

export default node;
