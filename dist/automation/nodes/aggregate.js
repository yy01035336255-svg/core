/* الأتمتة — Aggregate (تجميع)
   يجمع قائمة في رقم أو قائمة مختصرة، ويقدر يجمّع بمفتاح.
   مخرج: {ok, data, error} — data = {result, count, groups} */
import { ok, fail, get, isObj } from './_util.js';

var node = {
  id: 'aggregate',
  group: 'بيانات',
  name: 'تجميع (Aggregate)',
  icon: '📈',
  color: '#b45309',
  description: 'يجمع قائمة: مجموع، متوسط، أكبر، أصغر، عدد، أو يجمعها في قائمة واحدة.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }],
  fields: [
    { key: 'path', label: 'مسار القائمة', type: 'text', required: false, default: '', placeholder: 'input.items' },
    { key: 'operation', label: 'العملية', type: 'select', required: true, default: 'sum',
      options: [{ value: 'sum', label: 'مجموع' }, { value: 'avg', label: 'متوسط' }, { value: 'min', label: 'أصغر' },
                { value: 'max', label: 'أكبر' }, { value: 'count', label: 'عدد' },
                { value: 'collect', label: 'جمع قيم الحقل في قائمة' }, { value: 'join', label: 'لصق القيم كنص' }] },
    { key: 'field', label: 'الحقل', type: 'text', required: false, default: 'value' },
    { key: 'groupBy', label: 'تجميع حسب', type: 'text', required: false, default: '', placeholder: 'status' },
    { key: 'separator', label: 'الفاصل', type: 'text', required: false, default: ', ',
      showIf: { field: 'operation', equals: 'join' } }
  ],

  subtitle: function (p) {
    var m = { sum: 'مجموع', avg: 'متوسط', min: 'أصغر', max: 'أكبر', count: 'عدد', collect: 'تجميع قيم', join: 'لصق' };
    return (m[(p && p.operation) || 'sum'] || '') + ((p && p.field) ? ' · ' + p.field : '');
  },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var list = p.path ? get({ input: ctx.input, vars: ctx.vars || {} }, p.path, undefined) : ctx.input;
    if (!Array.isArray(list)) return fail('محتاج قائمة عشان يجمّعها');
    var op = p.operation || 'sum';

    if (p.groupBy) {
      var groups = {};
      list.forEach(function (row) {
        var g = String(get(row, p.groupBy, ''));
        (groups[g] = groups[g] || []).push(row);
      });
      var out = Object.keys(groups).map(function (g) {
        return { key: g, count: groups[g].length, result: reduce(groups[g], op, p.field, p.separator) };
      });
      return ok({ result: out, count: list.length, groups: out.length });
    }

    return ok({ result: reduce(list, op, p.field, p.separator), count: list.length });
  }
};

function reduce(rows, op, field, sep) {
  if (op === 'count') return rows.length;
  var vals = rows.map(function (r) { return field ? get(r, field, null) : r; });
  if (op === 'collect') return vals;
  if (op === 'join') return vals.map(function (v) { return v == null ? '' : String(v); }).join(sep == null ? ', ' : sep);
  var nums = vals.map(Number).filter(function (n) { return !isNaN(n); });
  if (!nums.length) return 0;
  if (op === 'sum') return nums.reduce(function (a, b) { return a + b; }, 0);
  if (op === 'avg') return nums.reduce(function (a, b) { return a + b; }, 0) / nums.length;
  if (op === 'min') return Math.min.apply(null, nums);
  if (op === 'max') return Math.max.apply(null, nums);
  return 0;
}

export default node;
