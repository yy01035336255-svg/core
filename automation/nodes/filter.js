/* الأتمتة — Filter (فلترة)
   يمرّر العناصر اللي تحقق الشرط بس.
   مخرج: {ok, data, error} — data = {items, count, dropped, single} */
import { ok, fail, get, compare } from './_util.js';

var node = {
  id: 'filter',
  group: 'بيانات',
  name: 'فلترة (Filter)',
  icon: '🧲',
  color: '#0d9488',
  description: 'يمرّر العناصر اللي تحقق شرط، ويشيل الباقي.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'اللي عدّى' }, { id: 'empty', label: 'مفيش نتائج' }],
  fields: [
    { key: 'path', label: 'مسار القائمة', type: 'text', required: false, default: '',
      placeholder: 'input.items', help: 'لو فاضي، بيفلتر المدخل نفسه (عنصر واحد).' },
    { key: 'combinator', label: 'طريقة الجمع', type: 'select', required: true, default: 'and',
      options: [{ value: 'and', label: 'كل الشروط' }, { value: 'or', label: 'أي شرط' }] },
    { key: 'conditions', label: 'الشروط', type: 'conditionlist', required: true,
      default: [{ left: 'item.status', op: 'eq', right: 'active' }],
      help: 'جوه كل عنصر استخدم item.field.' }
  ],

  subtitle: function (p) { return ((p && p.conditions) || []).length + ' شرط'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var conds = Array.isArray(p.conditions) ? p.conditions : [];
    if (!conds.length) return fail('حدد شرط واحد على الأقل');
    var list = p.path ? get({ input: ctx.input, vars: ctx.vars || {} }, p.path, undefined) : ctx.input;
    var single = false;
    if (!Array.isArray(list)) { list = [list]; single = true; }

    var kept = [];
    var dropped = 0;
    list.forEach(function (item) {
      var scope = { input: ctx.input, item: item, vars: ctx.vars || {}, params: p };
      var pass = conds.map(function (c) {
        return compare(resolve(c.left, scope), c.op || 'eq', c.right);
      });
      var okRow = p.combinator === 'or' ? pass.some(Boolean) : pass.every(Boolean);
      if (okRow) kept.push(item); else dropped++;
    });

    return ok({ items: kept, count: kept.length, dropped: dropped, single: single, branch: kept.length ? 'main' : 'empty' });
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
