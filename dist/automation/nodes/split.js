/* الأتمتة — عقدة ١٠: تقسيم (Split)
   تقسيم نص لأسطر/فواصل، أو تقسيم قائمة لدُفعات، أو تفكيك JSON.
   مخرج: {ok, data, error} — data = {items, count} (المحرك يلف عليها) */
import { ok, fail, get, toText, parseJson } from './_util.js';

var node = {
  id: 'split',
  group: 'بيانات',
  name: 'تقسيم',
  icon: '✂️',
  color: '#f472b6',
  description: 'يقسّم نص أو قائمة لأجزاء صغيرة عشان تتلف عليها عقدة تكرار.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'أجزاء' }],
  fields: [
    { key: 'mode', label: 'نوع التقسيم', type: 'select', required: true, default: 'text',
      options: [{ value: 'text', label: 'نص لفاصل' }, { value: 'lines', label: 'أسطر' },
                { value: 'chunks', label: 'دُفعات من قائمة' }, { value: 'json', label: 'نص JSON' }] },
    { key: 'path', label: 'مسار النص/القائمة', type: 'text', required: false, default: '',
      placeholder: 'body', help: 'لو فاضي، العقدة تاخد المدخل نفسه.' },
    { key: 'delimiter', label: 'الفاصل', type: 'text', required: false, default: ',',
      showIf: { field: 'mode', equals: 'text' } },
    { key: 'chunkSize', label: 'حجم الدفعة', type: 'number', required: false, default: 10,
      showIf: { field: 'mode', equals: 'chunks' } },
    { key: 'trim', label: 'يشيل المسافات الزيادة', type: 'boolean', required: false, default: true }
  ],

  subtitle: function (p) {
    var m = { text: 'نص', lines: 'أسطر', chunks: 'دفعات', json: 'JSON' };
    return 'تقسيم ' + (m[(p && p.mode) || 'text'] || '');
  },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var raw = p.path ? get({ input: ctx.input, vars: ctx.vars || {} }, p.path, undefined) : ctx.input;
    var mode = p.mode || 'text';
    var items = [];

    if (mode === 'lines') {
      items = toText(raw).split(/\r?\n/);
    } else if (mode === 'text') {
      var d = p.delimiter == null || p.delimiter === '' ? ',' : p.delimiter;
      items = toText(raw).split(d);
    } else if (mode === 'json') {
      if (Array.isArray(raw)) items = raw;
      else {
        var parsed = parseJson(toText(raw));
        if (!parsed.ok) return fail('النص مش JSON صالح');
        items = Array.isArray(parsed.value) ? parsed.value : [parsed.value];
      }
    } else if (mode === 'chunks') {
      if (!Array.isArray(raw)) return fail('التقسيم لدُفعات محتاج قائمة');
      var size = Math.max(1, Number(p.chunkSize) || 10);
      for (var i = 0; i < raw.length; i += size) items.push(raw.slice(i, i + size));
    } else {
      return fail('نوع تقسيم غير معروف: ' + mode);
    }

    if (p.trim !== false && mode !== 'chunks' && mode !== 'json') {
      items = items.map(function (s) { return String(s).trim(); }).filter(function (s) { return s !== ''; });
    }
    return ok({ items: items, count: items.length, mode: mode });
  }
};

export default node;
