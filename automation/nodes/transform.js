/* الأتمتة — عقدة ٥: تحويل (Transform)
   اختيار حقول، دمج، إعادة تسمية، JSON ↔ نص.
   مخرج: {ok, data, error} — data = {result, mode} */
import { ok, fail, get, setPath, isObj, toText, parseJson } from './_util.js';

var node = {
  id: 'transform',
  group: 'بيانات',
  name: 'تحويل',
  icon: '🔄',
  color: '#14b8a6',
  description: 'ياخد البيانات ويحوّلها: يختار حقول، يدمج، يعيد تسمية، أو يحوّل JSON ↔ نص.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }],
  fields: [
    { key: 'mode', label: 'نوع التحويل', type: 'select', required: true, default: 'pick',
      options: [{ value: 'pick', label: 'اختيار حقول' }, { value: 'rename', label: 'إعادة تسمية' },
                { value: 'merge', label: 'دمج' }, { value: 'json2text', label: 'JSON ← نص' },
                { value: 'text2json', label: 'نص ← JSON' }] },
    { key: 'paths', label: 'الحقول', type: 'text', required: true, default: '',
      placeholder: 'id, name, data.items[0].title',
      help: 'مسارات مفصولة بفاصلة أو سطر جديد. تقدر تكتب newName=old.path لإعادة التسمية.',
      showIf: { field: 'mode', in: ['pick', 'rename'] } },
    { key: 'indent', label: 'المسافات', type: 'number', required: false, default: 2,
      showIf: { field: 'mode', equals: 'json2text' } },
    { key: 'textPath', label: 'مسار النص', type: 'text', required: false, default: '',
      placeholder: 'body', help: 'لو فاضي، بيتعامل مع المدخل نفسه كنص.',
      showIf: { field: 'mode', equals: 'text2json' } }
  ],

  subtitle: function (p) {
    var m = { pick: 'اختيار حقول', rename: 'إعادة تسمية', merge: 'دمج', json2text: 'JSON ← نص', text2json: 'نص ← JSON' };
    return m[(p && p.mode) || 'pick'] || 'تحويل';
  },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var mode = p.mode || 'pick';
    var input = ctx.input;

    if (mode === 'pick' || mode === 'rename') {
      var spec = parsePaths(p.paths);
      if (!spec.length) return fail('حدد حقل واحد على الأقل');
      var src = isObj(input) ? input : {};
      var out = {};
      spec.forEach(function (s) {
        var v = get(src, s.from);
        setPath(out, s.to, v === undefined ? null : v);
      });
      return ok({ result: out, mode: mode });
    }

    if (mode === 'merge') {
      var merged = {};
      [ctx.vars || {}, isObj(input) ? input : {}, isObj(ctx.params) ? {} : {}].forEach(function (o) {
        Object.keys(o).forEach(function (k) { merged[k] = o[k]; });
      });
      return ok({ result: merged, mode: mode });
    }

    if (mode === 'json2text') {
      var indent = Number(p.indent);
      if (isNaN(indent)) indent = 2;
      return ok({ result: JSON.stringify(input === undefined ? null : input, null, indent), mode: mode });
    }

    if (mode === 'text2json') {
      var raw = p.textPath ? get(input, p.textPath, '') : input;
      if (isObj(raw) || Array.isArray(raw)) return ok({ result: raw, mode: mode });
      var parsed = parseJson(toText(raw));
      if (!parsed.ok) return fail(parsed.error);
      return ok({ result: parsed.value, mode: mode });
    }

    return fail('نوع تحويل غير معروف: ' + mode);
  }
};

/* "id, name, newName=old.path" -> [{from,to}] */
function parsePaths(v) {
  if (Array.isArray(v)) v = v.join('\n');
  return String(v == null ? '' : v)
    .split(/[\n,]/)
    .map(function (s) { return s.trim(); })
    .filter(Boolean)
    .map(function (s) {
      var i = s.indexOf('=');
      if (i === -1) return { from: s, to: s.replace(/\[\d+\]/g, '').split('.').pop() };
      return { to: s.slice(0, i).trim(), from: s.slice(i + 1).trim() };
    })
    .filter(function (x) { return x.from && x.to; });
}

export default node;
