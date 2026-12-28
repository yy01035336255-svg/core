/* الأتمتة — عقدة ٩: دمج (Merge)
   بتاخد أكتر من مصدر وتطلّع واحد: لصق قوائم، دمج كائنات، أو دمج صفوف على مفتاح.
   مخرج: {ok, data, error} — data = {result, count} */
import { ok, fail, get, isObj } from './_util.js';

var node = {
  id: 'merge',
  group: 'بيانات',
  name: 'دمج',
  icon: '➕',
  color: '#10b981',
  description: 'يدمج قوائم أو كائنات من أكتر من عقدة في ناتج واحد.',
  inputs: 2,
  outputs: [{ id: 'main', label: 'الناتج' }],
  fields: [
    { key: 'mode', label: 'طريقة الدمج', type: 'select', required: true, default: 'append',
      options: [{ value: 'append', label: 'لصق قوائم' }, { value: 'objects', label: 'دمج كائنات' },
                { value: 'byKey', label: 'دمج صفوف على مفتاح' }, { value: 'deep', label: 'دمج عميق' }] },
    { key: 'sources', label: 'المصادر', type: 'text', required: true, default: 'input.a, input.b',
      placeholder: 'input.a, vars.step1.items', help: 'مسارات مفصولة بفاصلة، بالترتيب.' },
    { key: 'key', label: 'المفتاح', type: 'text', required: true, default: 'id',
      showIf: { field: 'mode', equals: 'byKey' } },
    { key: 'prefer', label: 'عند التعارض', type: 'select', required: false, default: 'last',
      options: [{ value: 'last', label: 'القيمة الأحدث' }, { value: 'first', label: 'القيمة الأولى' }],
      showIf: { field: 'mode', equals: 'byKey' } }
  ],

  subtitle: function (p) {
    var m = { append: 'لصق قوائم', objects: 'دمج كائنات', byKey: 'دمج على مفتاح', deep: 'دمج عميق' };
    return m[(p && p.mode) || 'append'] || 'دمج';
  },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var paths = String(p.sources || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    if (paths.length < 2) return fail('محتاج مصدرين على الأقل');
    var values = paths.map(function (path) { return get(scope, path, undefined); });
    var mode = p.mode || 'append';

    if (mode === 'append') {
      var out = [];
      values.forEach(function (v) {
        if (Array.isArray(v)) out = out.concat(v);
        else if (v !== undefined && v !== null) out.push(v);
      });
      return ok({ result: out, count: out.length, mode: mode });
    }

    if (mode === 'objects') {
      var obj = {};
      values.forEach(function (v) { if (isObj(v)) Object.keys(v).forEach(function (k) { obj[k] = v[k]; }); });
      return ok({ result: obj, count: Object.keys(obj).length, mode: mode });
    }

    if (mode === 'deep') {
      var deep = {};
      values.forEach(function (v) { if (isObj(v)) deepMerge(deep, v); });
      return ok({ result: deep, count: Object.keys(deep).length, mode: mode });
    }

    if (mode === 'byKey') {
      var key = p.key || 'id';
      var map = new Map();
      values.forEach(function (v) {
        (Array.isArray(v) ? v : [v]).forEach(function (row) {
          if (!isObj(row)) return;
          var k = row[key];
          if (k === undefined || k === null) return;
          var kk = String(k);
          if (!map.has(kk)) map.set(kk, row);
          else if ((p.prefer || 'last') === 'last') map.set(kk, Object.assign({}, map.get(kk), row));
        });
      });
      var rows = Array.from(map.values());
      return ok({ result: rows, count: rows.length, mode: mode });
    }

    return fail('طريقة دمج غير معروفة: ' + mode);
  }
};

function deepMerge(target, src) {
  Object.keys(src).forEach(function (k) {
    var v = src[k];
    if (isObj(v) && isObj(target[k])) deepMerge(target[k], v);
    else target[k] = v;
  });
  return target;
}

export default node;
