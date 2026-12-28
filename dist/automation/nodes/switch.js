/* الأتمتة — Switch (تفرّع متعدد)
   بيوجّه المسار لأول فرع يتحقق، وإلا للفرع الافتراضي.
   مخرج: {ok, data, error} — data = {branch: '0'|'1'|... | 'fallback', matched} */
import { ok, fail, get, compare } from './_util.js';

var node = {
  id: 'switch',
  group: 'تحكم في المسار',
  name: 'تفرّع (Switch)',
  icon: '🔱',
  color: '#db2777',
  description: 'يوجّه المسار لفرع من كذا فرع حسب الشرط اللي يتحقق.',
  inputs: 1,
  outputs: [{ id: '0', label: 'فرع ١' }, { id: '1', label: 'فرع ٢' }, { id: 'fallback', label: 'غير كده' }],
  fields: [
    { key: 'mode', label: 'طريقة الاختيار', type: 'select', required: true, default: 'rules',
      options: [{ value: 'rules', label: 'قواعد' }, { value: 'value', label: 'قيمة مطابقة' }] },
    { key: 'rules', label: 'القواعد', type: 'conditionlist', required: true,
      default: [{ left: 'input.type', op: 'eq', right: 'a' }],
      showIf: { field: 'mode', equals: 'rules' } },
    { key: 'valuePath', label: 'مسار القيمة', type: 'text', required: false, default: 'input.type',
      showIf: { field: 'mode', equals: 'value' } },
    { key: 'values', label: 'القيم بالترتيب', type: 'text', required: false, default: 'a, b, c',
      help: 'القيمة الأولى تروح فرع ١، التانية فرع ٢، وهكذا.',
      showIf: { field: 'mode', equals: 'value' } }
  ],

  subtitle: function (p) { return (p && p.mode === 'value' ? 'قيمة' : 'قواعد'); },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };

    if (p.mode === 'value') {
      var v = get(scope, p.valuePath || 'input', undefined);
      var list = String(p.values || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      var idx = list.findIndex(function (x) { return String(x) === String(v); });
      var branch = idx === -1 ? 'fallback' : String(idx);
      return ok({ branch: branch, value: v, index: idx });
    }

    var rules = Array.isArray(p.rules) ? p.rules : [];
    if (!rules.length) return fail('حدد قاعدة واحدة على الأقل');
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i] || {};
      var left = resolve(r.left, scope);
      if (compare(left, r.op || 'eq', r.right)) {
        return ok({ branch: String(i), matched: i, value: left });
      }
    }
    return ok({ branch: 'fallback', matched: -1 });
  }
};

function resolve(left, scope) {
  var s = String(left == null ? '' : left).trim();
  var m = /^\{\{\s*([^}]+?)\s*\}\}$/.exec(s);
  if (m) return get(scope, m[1]);
  var v = get(scope, s, undefined);
  return v === undefined ? s : v;
}

export default node;
