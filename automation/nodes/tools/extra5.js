/* الأتمتة — الدفعة السادسة (٤٤ أداة محلية) — إكمال ٣٠٠ أداة
   ملفات ومسارات · وقت · منطق · عشوائي · ترميز · صحة · أعمال · قوايم. */
import { ok, fail, toText } from '../_util.js';

var NODES = [];
function tool(id, name, description, fields, run) {
  NODES.push({
    id: id, group: 'أدوات', name: name, icon: '', color: '#334155',
    description: description, inputs: 1, outputs: [{ id: 'main', label: 'الناتج' }],
    fields: fields || [],
    async execute(ctx) {
      try { return await run((ctx && ctx.params) || {}, ctx || {}); }
      catch (error) { return fail((error && error.message) || 'الأداة وقعت'); }
    }
  });
}
function num(v) {
  var t = String(v == null ? '' : v).replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); }).replace(/[,\u066C]/g, '').trim();
  var n = parseFloat(t);
  return isFinite(n) ? n : 0;
}
function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function money(n) {
  var v = r2(n);
  try { return v.toLocaleString('ar-EG-u-nu-latn', { maximumFractionDigits: 2 }); } catch (e) { return String(v); }
}
function csv(t) { return String(t || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean); }

/* ---------- ملفات ومسارات ---------- */

tool('fs-ext', 'امتداد الملف', 'بيطلع امتداد الملف من اسمه.',
  [{ key: 'name', label: 'اسم الملف', type: 'text', required: true, default: 'report.pdf' }],
  function (p) {
    var m = /\.([a-z0-9]+)$/i.exec(String(p.name || '').trim());
    return ok({ ext: m ? m[1].toLowerCase() : '', text: m ? m[1].toLowerCase() : 'مفيش امتداد' });
  });

tool('fs-base', 'اسم الملف بدون امتداد', 'بيشيل الامتداد من الاسم.',
  [{ key: 'name', label: 'اسم الملف', type: 'text', required: true, default: 'report.pdf' }],
  function (p) {
    var n = String(p.name || '').trim();
    var i = n.lastIndexOf('.');
    return ok({ text: i > 0 ? n.slice(0, i) : n });
  });

tool('fs-join', 'ضم مسار', 'بيضم أجزاء المسار بشرطة مائلة.',
  [{ key: 'parts', label: 'الأجزاء', type: 'code', required: true, default: 'assets\nimg\nlogo.png' }],
  function (p) {
    var out = String(p.parts || '').split(/\n/).map(function (s) { return s.trim().replace(/^\/+|\/+$/g, ''); }).filter(Boolean).join('/');
    return ok({ text: out });
  });

tool('fs-safe-name', 'اسم ملف آمن', 'بيحوّل أي اسم لاسم ملف صالح.',
  [{ key: 'name', label: 'الاسم', type: 'text', required: true, default: 'تقرير 2026/نهائي.pdf' }],
  function (p) {
    var out = String(p.name || '').trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-').replace(/-+/g, '-');
    return ok({ text: out });
  });

tool('fs-depth', 'عمق المسار', 'عدد المجلدات في المسار.',
  [{ key: 'path', label: 'المسار', type: 'text', required: true, default: 'assets/img/icons/a.png' }],
  function (p) {
    var parts = String(p.path || '').split('/').filter(Boolean);
    return ok({ depth: Math.max(0, parts.length - 1), text: Math.max(0, parts.length - 1) + ' مجلد' });
  });

tool('fs-size-match', 'تحقق حجم ملف', 'هل الحجم جوه الحد المسموح؟',
  [{ key: 'bytes', label: 'الحجم بالبايت', type: 'number', required: true, default: 2500000 },
   { key: 'maxMb', label: 'أقصى حجم (ميجا)', type: 'number', required: true, default: 5 }],
  function (p) {
    var max = num(p.maxMb) * 1024 * 1024;
    var okSize = num(p.bytes) <= max;
    return ok({ allowed: okSize, text: okSize ? 'جوه الحد' : 'أكبر من ' + money(p.maxMb) + ' ميجا' });
  });

/* ---------- وقت ---------- */

tool('tm-hhmm', 'دقايق لساعة', 'بيحوّل عدد دقايق لصيغة ساعة:دقيقة.',
  [{ key: 'minutes', label: 'الدقايق', type: 'number', required: true, default: 135 }],
  function (p) {
    var m = Math.max(0, Math.round(num(p.minutes)));
    var h = Math.floor(m / 60);
    return ok({ text: ('0' + h).slice(-2) + ':' + ('0' + (m % 60)).slice(-2) });
  });

tool('tm-to-minutes', 'ساعة لدقايق', 'بيحوّل ساعة:دقيقة لعدد دقايق.',
  [{ key: 'value', label: 'الوقت', type: 'text', required: true, default: '02:15' }],
  function (p) {
    var m = /^(\d{1,2}):(\d{1,2})$/.exec(String(p.value || '').trim());
    if (!m) return fail('الصيغة لازم تكون ساعة:دقيقة');
    return ok({ minutes: Number(m[1]) * 60 + Number(m[2]), text: String(Number(m[1]) * 60 + Number(m[2])) });
  });

tool('tm-between', 'فرق بين وقتين', 'الفرق بين وقتين في نفس اليوم.',
  [{ key: 'from', label: 'من', type: 'text', required: true, default: '09:30' },
   { key: 'to', label: 'إلى', type: 'text', required: true, default: '17:00' }],
  function (p) {
    function mins(v) { var m = /^(\d{1,2}):(\d{1,2})$/.exec(String(v || '').trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }
    var a = mins(p.from), b = mins(p.to);
    if (a === null || b === null) return fail('الصيغة لازم تكون ساعة:دقيقة');
    var diff = b - a;
    return ok({ minutes: diff, text: Math.floor(diff / 60) + ' ساعة و' + (diff % 60) + ' دقيقة' });
  });

tool('tm-add', 'زوّد دقايق على وقت', 'بيضيف دقايق لوقت ويرجّع الصيغة.',
  [{ key: 'time', label: 'الوقت', type: 'text', required: true, default: '23:30' },
   { key: 'minutes', label: 'الدقايق', type: 'number', required: true, default: 45 }],
  function (p) {
    var m = /^(\d{1,2}):(\d{1,2})$/.exec(String(p.time || '').trim());
    if (!m) return fail('الصيغة لازم تكون ساعة:دقيقة');
    var total = (Number(m[1]) * 60 + Number(m[2]) + Math.round(num(p.minutes))) % 1440;
    if (total < 0) total += 1440;
    return ok({ text: ('0' + Math.floor(total / 60)).slice(-2) + ':' + ('0' + (total % 60)).slice(-2) });
  });

tool('tm-in-hours', 'جوه مواعيد العمل؟', 'هل الوقت جوه ساعات العمل؟',
  [{ key: 'time', label: 'الوقت', type: 'text', required: true, default: '14:00' },
   { key: 'open', label: 'يفتح', type: 'text', required: true, default: '09:00' },
   { key: 'close', label: 'يقفل', type: 'text', required: true, default: '18:00' }],
  function (p) {
    function mins(v) { var m = /^(\d{1,2}):(\d{1,2})$/.exec(String(v || '').trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }
    var t = mins(p.time), o = mins(p.open), c = mins(p.close);
    if (t === null || o === null || c === null) return fail('في وقت مش مفهوم');
    var inside = t >= o && t <= c;
    return ok({ inside: inside, text: inside ? 'جوه المواعيد' : 'بره المواعيد' });
  });

tool('tm-utc-offset', 'فرق التوقيت', 'بيرجّع فرق توقيت القاهرة عن UTC.',
  [],
  function () {
    var now = new Date();
    var offset = -now.getTimezoneOffset() / 60;
    return ok({ hours: offset, text: 'UTC' + (offset >= 0 ? '+' : '') + offset });
  });

tool('tm-quarter-range', 'مدى ربع السنة', 'أول وآخر يوم في ربع سنة تاريخ.',
  [{ key: 'date', label: 'التاريخ', type: 'text', required: false, default: '' }],
  function (p) {
    var d = p.date ? new Date(String(p.date)) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    var q = Math.floor(d.getMonth() / 3);
    var start = new Date(d.getFullYear(), q * 3, 1);
    var end = new Date(d.getFullYear(), q * 3 + 3, 0);
    function iso(x) { return x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2); }
    return ok({ start: iso(start), end: iso(end), text: iso(start) + ' → ' + iso(end) });
  });

/* ---------- منطق ---------- */

tool('lg-all', 'كل الشروط', 'هل كل القيم صحيحة؟',
  [{ key: 'values', label: 'القيم', type: 'code', required: true, default: 'true, true, 1' }],
  function (p) {
    var yes = ['1', 'true', 'نعم', 'أيوه', 'ايوه', 'yes', 'on', 'صح', 'تمام'];
    var list = csv(p.values).map(function (v) { return yes.indexOf(String(v).toLowerCase()) > -1; });
    var all = list.every(Boolean);
    return ok({ result: all, text: all ? 'كلهم صح' : 'فيه واحد غلط' });
  });

tool('lg-any', 'أي شرط', 'هل فيه قيمة صحيحة؟',
  [{ key: 'values', label: 'القيم', type: 'code', required: true, default: 'false, 0, 1' }],
  function (p) {
    var yes = ['1', 'true', 'نعم', 'أيوه', 'ايوه', 'yes', 'on', 'صح', 'تمام'];
    var list = csv(p.values).map(function (v) { return yes.indexOf(String(v).toLowerCase()) > -1; });
    var any = list.some(Boolean);
    return ok({ result: any, text: any ? 'فيه واحد صح على الأقل' : 'كلهم غلط' });
  });

tool('lg-not', 'نفي', 'بيعكس القيمة المنطقية.',
  [{ key: 'value', label: 'القيمة', type: 'text', required: true, default: 'true' }],
  function (p) {
    var yes = ['1', 'true', 'نعم', 'أيوه', 'ايوه', 'yes', 'on', 'صح', 'تمام'];
    var v = yes.indexOf(String(p.value || '').toLowerCase()) > -1;
    return ok({ result: !v, text: !v ? 'صح' : 'غلط' });
  });

tool('lg-xor', 'واحد بس', 'صح لو واحدة بس من القيمتين صح.',
  [{ key: 'a', label: 'الأولى', type: 'text', required: true, default: 'true' },
   { key: 'b', label: 'التانية', type: 'text', required: true, default: 'false' }],
  function (p) {
    var yes = ['1', 'true', 'نعم', 'أيوه', 'ايوه', 'yes', 'on', 'صح', 'تمام'];
    var a = yes.indexOf(String(p.a || '').toLowerCase()) > -1;
    var b = yes.indexOf(String(p.b || '').toLowerCase()) > -1;
    return ok({ result: a !== b, text: a !== b ? 'واحدة بس صح' : 'الاتنين نفس الحالة' });
  });

tool('lg-coalesce', 'أول قيمة موجودة', 'بيرجّع أول قيمة مش فاضية.',
  [{ key: 'values', label: 'القيم', type: 'code', required: true, default: '\n\nأحمد\nمحمود' }],
  function (p) {
    var list = String(p.values || '').split(/\n/);
    var first = list.filter(function (v) { return String(v).trim() !== ''; })[0];
    return ok({ text: first === undefined ? '' : String(first).trim(), found: first !== undefined });
  });

tool('lg-default', 'قيمة بديلة', 'لو القيمة فاضية بيرجّع البديل.',
  [{ key: 'value', label: 'القيمة', type: 'text', required: false, default: '' },
   { key: 'fallback', label: 'البديل', type: 'text', required: true, default: 'غير محدد' }],
  function (p) {
    var v = String(p.value == null ? '' : p.value).trim();
    return ok({ text: v === '' ? String(p.fallback || '') : v, used: v === '' });
  });

tool('lg-switch-map', 'تطابق قيمة', 'بيحوّل قيمة لقيمة تانية حسب خريطة.',
  [{ key: 'value', label: 'القيمة', type: 'text', required: true, default: 'paid' },
   { key: 'map', label: 'الخريطة', type: 'code', required: true, default: 'paid:مدفوع\npending:معلق' }],
  function (p) {
    var map = {};
    String(p.map || '').split(/\n/).filter(Boolean).forEach(function (l) {
      var a = l.split(/[:،,]/);
      map[String(a[0] || '').trim()] = String(a[1] || '').trim();
    });
    var key = String(p.value || '').trim();
    return ok({ text: map[key] !== undefined ? map[key] : key, matched: map[key] !== undefined });
  });

/* ---------- عشوائي ---------- */

tool('rnd-number', 'رقم عشوائي', 'رقم صحيح عشوائي بين حدين.',
  [{ key: 'min', label: 'من', type: 'number', required: true, default: 1 },
   { key: 'max', label: 'إلى', type: 'number', required: true, default: 100 }],
  function (p) {
    var a = Math.round(num(p.min)), b = Math.round(num(p.max));
    var lo = Math.min(a, b), hi = Math.max(a, b);
    var out = lo + Math.floor(Math.random() * (hi - lo + 1));
    return ok({ value: out, text: String(out) });
  });

tool('rnd-shuffle', 'خلط قايمة', 'بيخلط ترتيب العناصر.',
  [{ key: 'items', label: 'العناصر', type: 'code', required: true, default: 'أ\nب\nج' }],
  function (p) {
    var list = csv(p.items).slice();
    for (var i = list.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = list[i]; list[i] = list[j]; list[j] = tmp;
    }
    return ok({ items: list, text: list.join(' · ') });
  });

tool('rnd-dice', 'رمي زهر', 'بيرمي زهر بعدد الأوجه.',
  [{ key: 'sides', label: 'عدد الأوجه', type: 'number', required: false, default: 6 },
   { key: 'count', label: 'عدد المرات', type: 'number', required: false, default: 1 }],
  function (p) {
    var sides = Math.max(2, Math.round(num(p.sides) || 6));
    var count = Math.max(1, Math.min(20, Math.round(num(p.count) || 1)));
    var out = [];
    for (var i = 0; i < count; i += 1) out.push(1 + Math.floor(Math.random() * sides));
    return ok({ items: out, total: out.reduce(function (s, n) { return s + n; }, 0), text: out.join(' · ') });
  });

tool('rnd-coin', 'قرار بسيط', 'يختار بين خيارين عشوائيًا.',
  [{ key: 'a', label: 'الأول', type: 'text', required: true, default: 'أعمل' },
   { key: 'b', label: 'التاني', type: 'text', required: true, default: 'أستنى' }],
  function (p) { return ok({ text: Math.random() < 0.5 ? String(p.a || '') : String(p.b || '') }); });

/* ---------- ترميز ---------- */

tool('enc-url', 'ترميز رابط', 'بيشفّر نص للاستخدام في رابط.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أحمد علي' },
   { key: 'mode', label: 'النوع', type: 'select', required: false, default: 'encode',
     options: [{ value: 'encode', label: 'تشفير' }, { value: 'decode', label: 'فك' }] }],
  function (p) {
    try {
      return ok({ text: p.mode === 'decode' ? decodeURIComponent(String(p.text || '')) : encodeURIComponent(String(p.text || '')) });
    } catch (error) { return fail('النص مش صالح للفك'); }
  });

tool('enc-hex', 'تحويل Hex', 'بيحوّل نص لـ hex أو العكس.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'abc' },
   { key: 'mode', label: 'النوع', type: 'select', required: false, default: 'toHex',
     options: [{ value: 'toHex', label: 'لـ Hex' }, { value: 'fromHex', label: 'من Hex' }] }],
  function (p) {
    var text = String(p.text || '');
    if (p.mode === 'fromHex') {
      var clean = text.replace(/[^0-9a-f]/gi, '');
      if (clean.length % 2) return fail('عدد خانات Hex لازم يكون زوجي');
      var out = '';
      for (var i = 0; i < clean.length; i += 2) out += String.fromCharCode(parseInt(clean.substr(i, 2), 16));
      return ok({ text: out });
    }
    var hex = '';
    for (var j = 0; j < text.length; j += 1) hex += ('0' + text.charCodeAt(j).toString(16)).slice(-2);
    return ok({ text: hex });
  });

tool('enc-unicode', 'هروب يونيكود', 'بيحوّل النص لرموز \\u أو العكس.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أ' },
   { key: 'mode', label: 'النوع', type: 'select', required: false, default: 'escape',
     options: [{ value: 'escape', label: 'لهروب' }, { value: 'unescape', label: 'من هروب' }] }],
  function (p) {
    var text = String(p.text || '');
    if (p.mode === 'unescape') {
      return ok({ text: text.replace(/\\u([0-9a-fA-F]{4})/g, function (m, hex) { return String.fromCharCode(parseInt(hex, 16)); }) });
    }
    var out = '';
    for (var i = 0; i < text.length; i += 1) out += '\\u' + ('0000' + text.charCodeAt(i).toString(16)).slice(-4);
    return ok({ text: out });
  });

tool('enc-char-freq', 'تكرار الحروف', 'بيعد تكرار كل حرف في النص.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أهلا' }],
  function (p) {
    var counts = {};
    String(p.text || '').split('').forEach(function (ch) {
      if (ch.trim() === '') return;
      counts[ch] = (counts[ch] || 0) + 1;
    });
    return ok({ counts: counts, text: Object.keys(counts).map(function (k) { return k + ':' + counts[k]; }).join(' · ') });
  });

/* ---------- صحة ---------- */

tool('hl-bmi', 'مؤشر كتلة الجسم', 'BMI من الوزن والطول مع التصنيف.',
  [{ key: 'weight', label: 'الوزن (كجم)', type: 'number', required: true, default: 80 },
   { key: 'height', label: 'الطول (سم)', type: 'number', required: true, default: 175 }],
  function (p) {
    var h = num(p.height) / 100;
    if (!h) return fail('الطول لازم يكون أكبر من صفر');
    var bmi = num(p.weight) / (h * h);
    var label = bmi < 18.5 ? 'نقص وزن' : bmi < 25 ? 'وزن طبيعي' : bmi < 30 ? 'زيادة وزن' : 'سمنة';
    return ok({ bmi: r2(bmi), label: label, text: 'BMI ' + money(bmi) + ' — ' + label });
  });

tool('hl-water', 'احتياج الماء', 'لتر ماء تقريبي في اليوم حسب الوزن.',
  [{ key: 'weight', label: 'الوزن (كجم)', type: 'number', required: true, default: 80 }],
  function (p) {
    var liters = num(p.weight) * 0.033;
    return ok({ liters: r2(liters), text: 'حوالي ' + money(liters) + ' لتر في اليوم' });
  });

tool('hl-steps-km', 'خطوات لكيلومتر', 'بيحوّل عدد الخطوات لمسافة.',
  [{ key: 'steps', label: 'الخطوات', type: 'number', required: true, default: 10000 },
   { key: 'stride', label: 'طول الخطوة (سم)', type: 'number', required: false, default: 75 }],
  function (p) {
    var km = (num(p.steps) * num(p.stride)) / 100000;
    return ok({ km: r2(km), text: 'حوالي ' + money(km) + ' كم' });
  });

tool('hl-sleep', 'ساعات النوم', 'بيحسب مدة النوم بين وقتين (عبر منتصف الليل).',
  [{ key: 'sleep', label: 'وقت النوم', type: 'text', required: true, default: '23:30' },
   { key: 'wake', label: 'وقت الصحيان', type: 'text', required: true, default: '07:00' }],
  function (p) {
    function mins(v) { var m = /^(\d{1,2}):(\d{1,2})$/.exec(String(v || '').trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }
    var s = mins(p.sleep), w = mins(p.wake);
    if (s === null || w === null) return fail('الصيغة لازم تكون ساعة:دقيقة');
    var diff = w - s;
    if (diff < 0) diff += 1440;
    return ok({ hours: r2(diff / 60), text: Math.floor(diff / 60) + ' ساعة و' + (diff % 60) + ' دقيقة' });
  });

tool('hl-heart-zone', 'نطاق نبض التمرين', 'نطاق النبض المستهدف حسب العمر.',
  [{ key: 'age', label: 'العمر', type: 'number', required: true, default: 30 }],
  function (p) {
    var max = 220 - num(p.age);
    return ok({ low: Math.round(max * 0.5), high: Math.round(max * 0.85),
      text: 'من ' + Math.round(max * 0.5) + ' لـ ' + Math.round(max * 0.85) + ' نبضة/دقيقة' });
  });

tool('hl-calories', 'سعرات تقديرية', 'تقدير سعرات يومية حسب الوزن والنشاط.',
  [{ key: 'weight', label: 'الوزن (كجم)', type: 'number', required: true, default: 80 },
   { key: 'activity', label: 'النشاط', type: 'select', required: false, default: 'medium',
     options: [{ value: 'low', label: 'قليل' }, { value: 'medium', label: 'متوسط' }, { value: 'high', label: 'عالي' }] }],
  function (p) {
    var factor = p.activity === 'low' ? 26 : p.activity === 'high' ? 38 : 32;
    var kcal = num(p.weight) * factor;
    return ok({ kcal: Math.round(kcal), text: 'حوالي ' + Math.round(kcal) + ' سعرة في اليوم' });
  });

/* ---------- أعمال ---------- */

tool('bz-due-date', 'تاريخ استحقاق', 'تاريخ الاستحقاق من تاريخ الفاتورة + مدة السداد.',
  [{ key: 'date', label: 'تاريخ الفاتورة', type: 'text', required: true, default: '2026-01-01' },
   { key: 'days', label: 'مدة السداد (أيام)', type: 'number', required: true, default: 30 }],
  function (p) {
    var d = new Date(String(p.date));
    if (isNaN(d.getTime())) return fail('التاريخ مش مفهوم');
    d.setDate(d.getDate() + Math.round(num(p.days)));
    var iso = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    return ok({ date: iso, text: iso });
  });

tool('bz-payment-terms', 'نص شروط سداد', 'بيطلع نص شروط السداد.',
  [{ key: 'days', label: 'المدة', type: 'number', required: true, default: 30 },
   { key: 'advance', label: 'مقدم %', type: 'number', required: false, default: 0 }],
  function (p) {
    var text = 'السداد خلال ' + Math.round(num(p.days)) + ' يوم من تاريخ الفاتورة' + (num(p.advance) ? '، مع مقدم ' + money(p.advance) + '% عند التعاقد' : '') + '.';
    return ok({ text: text });
  });

tool('bz-late-fee', 'غرامة تأخير', 'غرامة تأخير شهرية على مبلغ متأخر.',
  [{ key: 'amount', label: 'المبلغ', type: 'number', required: true, default: 5000 },
   { key: 'monthly', label: 'نسبة شهرية %', type: 'number', required: false, default: 2 },
   { key: 'months', label: 'عدد الشهور', type: 'number', required: true, default: 2 }],
  function (p) {
    var fee = num(p.amount) * (num(p.monthly) / 100) * num(p.months);
    return ok({ fee: r2(fee), total: r2(num(p.amount) + fee), text: 'الغرامة ' + money(fee) + ' · الإجمالي ' + money(num(p.amount) + fee) });
  });

tool('bz-approval-needed', 'محتاج موافقة؟', 'هل الخصم أو المبلغ محتاج موافقة؟',
  [{ key: 'amount', label: 'المبلغ', type: 'number', required: true, default: 3000 },
   { key: 'limit', label: 'حد الموافقة', type: 'number', required: true, default: 2000 }],
  function (p) {
    var need = num(p.amount) > num(p.limit);
    return ok({ needed: need, text: need ? 'محتاج موافقة' : 'مش محتاج موافقة' });
  });

tool('bz-quote-validity', 'صلاحية عرض السعر', 'هل عرض السعر لسه ساري؟',
  [{ key: 'date', label: 'تاريخ العرض', type: 'text', required: true, default: '2026-12-01' },
   { key: 'days', label: 'الصلاحية', type: 'number', required: true, default: 14 }],
  function (p) {
    var d = new Date(String(p.date));
    if (isNaN(d.getTime())) return fail('التاريخ مش مفهوم');
    var end = new Date(d.getTime() + Math.round(num(p.days)) * 86400000);
    var valid = end >= new Date();
    var iso = end.getFullYear() + '-' + ('0' + (end.getMonth() + 1)).slice(-2) + '-' + ('0' + end.getDate()).slice(-2);
    return ok({ valid: valid, until: iso, text: valid ? 'ساري لحد ' + iso : 'منتهي من ' + iso });
  });

tool('bz-tax-id', 'تحقق رقم ضريبي', 'بيتحقق من صيغة الرقم الضريبي المصري (٩ أرقام).',
  [{ key: 'value', label: 'الرقم', type: 'text', required: true, default: '123456789' }],
  function (p) {
    var v = String(p.value || '').replace(/\D/g, '');
    return ok({ valid: v.length === 9, text: v.length === 9 ? 'صيغة صحيحة' : 'لازم ٩ أرقام' });
  });

/* ---------- قوايم ---------- */

tool('ls-by-length', 'ترتيب بالطول', 'بيترتب العناصر حسب طول النص.',
  [{ key: 'items', label: 'العناصر', type: 'code', required: true, default: 'أهلا\nأ\nأهلا بيك' },
   { key: 'order', label: 'الاتجاه', type: 'select', required: false, default: 'asc',
     options: [{ value: 'asc', label: 'الأقصر أولًا' }, { value: 'desc', label: 'الأطول أولًا' }] }],
  function (p) {
    var list = String(p.items || '').split(/\n/).filter(Boolean).sort(function (a, b) { return a.length - b.length; });
    if (p.order === 'desc') list.reverse();
    return ok({ items: list, text: list.join(' · ') });
  });

tool('ls-take', 'أول عناصر', 'بيرجّع أول عدد من العناصر.',
  [{ key: 'items', label: 'العناصر', type: 'code', required: true, default: 'أ\nب\nج' },
   { key: 'count', label: 'العدد', type: 'number', required: true, default: 2 }],
  function (p) {
    var list = String(p.items || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean);
    var out = list.slice(0, Math.max(0, Math.round(num(p.count))));
    return ok({ items: out, text: out.join(' · ') });
  });

tool('ls-drop', 'تجاهل أول عناصر', 'بيشيل أول عدد من العناصر.',
  [{ key: 'items', label: 'العناصر', type: 'code', required: true, default: 'أ\nب\nج' },
   { key: 'count', label: 'العدد', type: 'number', required: true, default: 1 }],
  function (p) {
    var list = String(p.items || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean);
    var out = list.slice(Math.max(0, Math.round(num(p.count))));
    return ok({ items: out, text: out.join(' · ') });
  });

tool('ls-pairs', 'أزواج متتالية', 'بيحوّل قايمة لأزواج (١-٢، ٢-٣).',
  [{ key: 'items', label: 'العناصر', type: 'code', required: true, default: 'أ\nب\nج' }],
  function (p) {
    var list = String(p.items || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean);
    var out = [];
    for (var i = 0; i < list.length - 1; i += 1) out.push([list[i], list[i + 1]]);
    return ok({ items: out, count: out.length, text: out.map(function (x) { return x.join('-'); }).join(' · ') });
  });

tool('ls-to-object', 'قايمة لكائن', 'بيحوّل قايمة عناصر لكائن بمفتاح وقيمة.',
  [{ key: 'items', label: 'العناصر', type: 'code', required: true, default: 'سكر:30\nشاي:45' }],
  function (p) {
    var out = {};
    String(p.items || '').split(/\n/).filter(Boolean).forEach(function (l) {
      var a = l.split(/[:،,]/);
      out[String(a[0] || '').trim()] = String(a[1] || '').trim();
    });
    return ok({ data: out, text: JSON.stringify(out) });
  });

tool('ls-sum-values', 'مجموع قايمة أرقام', 'بيجمع أرقام من نص.',
  [{ key: 'items', label: 'الأرقام', type: 'code', required: true, default: '10\n20\n30' }],
  function (p) {
    var list = String(p.items || '').split(/[\s,\n]+/).filter(Boolean).map(num);
    if (!list.length) return fail('محتاج أرقام');
    var total = list.reduce(function (s, n) { return s + n; }, 0);
    return ok({ total: r2(total), count: list.length, text: money(total) });
  });

tool('ls-find', 'دور في قايمة', 'بيرجّع العناصر اللي فيها نص معين.',
  [{ key: 'items', label: 'العناصر', type: 'code', required: true, default: 'أحمد\nمحمود\nسعيد' },
   { key: 'q', label: 'النص', type: 'text', required: true, default: 'محمود' }],
  function (p) {
    var q = String(p.q || '').trim();
    if (!q) return fail('محتاج نص للبحث');
    var out = String(p.items || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(function (s) { return s.indexOf(q) > -1; });
    return ok({ items: out, count: out.length, text: out.join(' · ') || 'مفيش نتايج' });
  });

export const EXTRA5_NODES = NODES;
export default NODES;
