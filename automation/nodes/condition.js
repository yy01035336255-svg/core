/* الأتمتة — عقدة ٣: شرط (If)
   مقارنات (= ≠ > < ≥ ≤ يحتوي فاضي ...) وفرعين: صح / خطأ.
   مخرج: {ok, data, error} — data = {result, branch: 'true'|'false', rows} */
import { ok, fail, get, compare, OPERATORS, toText } from './_util.js';

var node = {
  id: 'condition',
  group: 'تحكم في المسار',
  name: 'شرط (If)',
  icon: '🔀',
  color: '#8b5cf6',
  description: 'يقارن قيم ويقسّم المسار لفرعين: صح أو خطأ.',
  inputs: 1,
  outputs: [
    { id: 'true', label: 'صح', color: '#22c55e' },
    { id: 'false', label: 'خطأ', color: '#ef4444' }
  ],
  fields: [
    { key: 'combinator', label: 'طريقة الجمع', type: 'select', required: true, default: 'and',
      options: [{ value: 'and', label: 'كل الشروط (و)' }, { value: 'or', label: 'أي شرط (أو)' }] },
    { key: 'conditions', label: 'الشروط', type: 'conditionlist', required: true,
      default: [{ left: 'input.value', op: 'eq', right: '' }],
      help: 'يسار: مسار زي input.status أو {{input.total}} — يمين: القيمة اللي تقارن بيها.' },
    { key: 'invert', label: 'اعكس النتيجة', type: 'boolean', required: false, default: false }
  ],

  operators: OPERATORS,

  subtitle: function (p) {
    var rows = (p && p.conditions) || [];
    if (!rows.length) return 'بدون شروط';
    var first = rows[0];
    var txt = String(first.left || '') + ' ' + opLabel(first.op) + ' ' + toText(first.right);
    return rows.length > 1 ? txt + ' (+' + (rows.length - 1) + ')' : txt;
  },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var rows = Array.isArray(p.conditions) ? p.conditions : [];
    if (!rows.length) return fail('مفيش شروط محددة');
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var results = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i] || {};
      var left = resolveLeft(r.left, scope);
      var right = r.right;
      var pass = compare(left, r.op || 'eq', right);
      results.push({ left: r.left, op: r.op || 'eq', right: right, value: left, pass: pass });
    }
    var result = p.combinator === 'or'
      ? results.some(function (x) { return x.pass; })
      : results.every(function (x) { return x.pass; });
    if (p.invert === true) result = !result;
    return ok({ result: result, branch: result ? 'true' : 'false', rows: results });
  }
};

/* لو اليسار جاي بصيغة {{...}} نفكّه كامل، وإلا نعتبره مسار في input */
function resolveLeft(left, scope) {
  var s = String(left == null ? '' : left).trim();
  var m = /^\{\{\s*([^}]+?)\s*\}\}$/.exec(s);
  if (m) return get(scope, m[1]);
  if (!s) return undefined;
  var v = get(scope, s, undefined);
  if (v !== undefined) return v;
  if (s.indexOf('input.') === 0) return get(scope.input, s.slice(6), undefined);
  if (s.indexOf('vars.') === 0) return get(scope.vars, s.slice(5), undefined);
  return s;
}

function opLabel(op) {
  var hit = OPERATORS.filter(function (o) { return o.value === op; })[0];
  return hit ? hit.label : '=';
}

export default node;
