/* الأتمتة — Set (تعيين حقول)
   بيعدّل/يضيف حقول على البيانات، ويقدر يشيل الباقي.
   مخرج: {ok, data, error} — data = الناتج الجديد */
import { ok, fail, setPath, get, isObj, template } from './_util.js';

var node = {
  id: 'set',
  group: 'بيانات',
  name: 'تعيين حقول (Set)',
  icon: '🎯',
  color: '#64748b',
  description: 'يضيف أو يعدّل حقول في البيانات قبل ما تكمّل المسار.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }],
  fields: [
    { key: 'values', label: 'الحقول', type: 'keyvalue', required: true, default: [{ key: 'name', value: '{{input.name}}' }],
      help: 'اسم الحقل = القيمة. القيمة تقدر تستخدم {{input.x}} أو {{vars.step}}. اسم فيه نقطة يعمل حقل متداخل.' },
    { key: 'includeInput', label: 'احتفظ بباقي الحقول', type: 'boolean', required: false, default: true },
    { key: 'keepAsArray', label: 'لفّ الناتج في قائمة', type: 'boolean', required: false, default: false }
  ],

  subtitle: function (p) { return ((p && p.values) || []).length + ' حقل'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var base = p.includeInput === false ? {} : (isObj(ctx.input) ? JSON.parse(JSON.stringify(ctx.input)) : { value: ctx.input });
    var pairs = toPairs(p.values);
    if (!pairs.length) return fail('حدد حقل واحد على الأقل');

    pairs.forEach(function (kv) {
      var v = String(kv[1] == null ? '' : kv[1]);
      var m = /^\{\{\s*([^}]+?)\s*\}\}$/.exec(v.trim());
      var val = m ? get(scope, m[1], null) : template(v, scope);
      if (m && val === undefined) val = null;
      setPath(base, kv[0], val);
    });

    return ok(p.keepAsArray ? [base] : base);
  }
};

function toPairs(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v.map(function (r) { return [String(r.key || r.name || '').trim(), r.value]; }).filter(function (kv) { return kv[0]; });
  if (isObj(v)) return Object.keys(v).map(function (k) { return [k, v[k]]; });
  return String(v).split('\n').map(function (line) {
    var i = line.indexOf('=');
    return i === -1 ? ['', ''] : [line.slice(0, i).trim(), line.slice(i + 1).trim()];
  }).filter(function (kv) { return kv[0]; });
}

export default node;
