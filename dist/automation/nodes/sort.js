/* الأتمتة — Sort (ترتيب)
   يرتّب قائمة حسب حقل، تصاعدي/تنازلي، أرقام أو نص.
   مخرج: {ok, data, error} — data = {items, count} */
import { ok, fail, get, toText } from './_util.js';

var node = {
  id: 'sort',
  group: 'بيانات',
  name: 'ترتيب (Sort)',
  icon: '↕️',
  color: '#7c3aed',
  description: 'يرتّب قائمة حسب حقل معيّن.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'مرتّب' }],
  fields: [
    { key: 'path', label: 'مسار القائمة', type: 'text', required: false, default: '', placeholder: 'input.items' },
    { key: 'field', label: 'الحقل', type: 'text', required: true, default: 'name', help: 'حقل جوه كل عنصر، ويقدر يكون متداخل a.b' },
    { key: 'order', label: 'الاتجاه', type: 'select', required: true, default: 'asc',
      options: [{ value: 'asc', label: 'تصاعدي' }, { value: 'desc', label: 'تنازلي' }] },
    { key: 'type', label: 'نوع القيمة', type: 'select', required: false, default: 'auto',
      options: [{ value: 'auto', label: 'تلقائي' }, { value: 'number', label: 'رقم' }, { value: 'text', label: 'نص' }] }
  ],

  subtitle: function (p) { return (p && p.field ? p.field : '') + ' ' + ((p && p.order) === 'desc' ? '↓' : '↑'); },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var list = p.path ? get({ input: ctx.input, vars: ctx.vars || {} }, p.path, undefined) : ctx.input;
    if (!Array.isArray(list)) return fail('محتاج قائمة عشان يرتّبها');
    if (!p.field) return fail('حدد الحقل');

    var type = p.type || 'auto';
    var rows = list.slice();
    rows.sort(function (a, b) {
      var va = get(a, p.field, null), vb = get(b, p.field, null);
      var cmp;
      var numeric = type === 'number' || (type === 'auto' && !isNaN(Number(va)) && !isNaN(Number(vb)) && va !== '' && vb !== '');
      if (numeric) cmp = Number(va) - Number(vb);
      else cmp = toText(va).localeCompare(toText(vb), 'ar');
      return p.order === 'desc' ? -cmp : cmp;
    });
    return ok({ items: rows, count: rows.length });
  }
};

export default node;
