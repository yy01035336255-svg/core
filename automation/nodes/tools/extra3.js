/* الأتمتة — الدفعة الرابعة (٥٢ أداة محلية)
   مستندات ومحاسبة تشغيل · متجر وشحن · محتوى · جودة بيانات · أرقام · نصوص متقدمة. */
import { ok, fail, get, toText } from '../_util.js';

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
function lines(t) { return String(t || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean); }
function csv(t) { return String(t || '').split(/\n|,/).map(function (s) { return s.trim(); }).filter(Boolean); }
function rowsOf(raw) {
  if (Array.isArray(raw)) return raw;
  try { var p = JSON.parse(String(raw || '[]')); return Array.isArray(p) ? p : []; } catch (e) { return []; }
}
function todayISO() {
  var d = new Date();
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

/* ============================================================
   مستندات ومحاسبة تشغيل
   ============================================================ */

tool('doc-quote', 'عرض سعر', 'بيطلع نص عرض سعر من بنود مع صلاحية.',
  [{ key: 'client', label: 'العميل', type: 'text', required: true, default: 'شركة النور' },
   { key: 'items', label: 'البنود', type: 'code', required: true, default: 'تصميم:1:3000\nبرمجة:1:7000' },
   { key: 'days', label: 'صلاحية بالأيام', type: 'number', required: false, default: 14 }],
  function (p) {
    var rows = lines(p.items).map(function (l) {
      var s = l.split(/[:،,]/);
      return { name: String(s[0] || '').trim(), qty: s[1] ? num(s[1]) : 1, price: s[2] ? num(s[2]) : 0 };
    }).filter(function (r) { return r.name; });
    if (!rows.length) return fail('محتاج بنود بصيغة الاسم:العدد:السعر');
    var total = rows.reduce(function (s, r) { return s + r.qty * r.price; }, 0);
    var out = ['عرض سعر — ' + String(p.client || ''), 'التاريخ: ' + todayISO(), 'صلاحية العرض: ' + Math.round(num(p.days) || 14) + ' يوم', ''];
    rows.forEach(function (r) { out.push('• ' + r.name + ' — ' + r.qty + ' × ' + money(r.price) + ' = ' + money(r.qty * r.price) + ' ج.م'); });
    out.push('', 'الإجمالي: ' + money(total) + ' ج.م');
    return ok({ total: r2(total), text: out.join('\n') });
  });

tool('doc-receipt', 'إيصال استلام', 'بيطلع إيصال مختصر لدفعة.',
  [{ key: 'name', label: 'اسم الدافع', type: 'text', required: true, default: 'أحمد' },
   { key: 'amount', label: 'المبلغ', type: 'number', required: true, default: 500 },
   { key: 'for', label: 'وذلك عن', type: 'text', required: false, default: 'دفعة مقدمة' }],
  function (p) {
    var text = 'إيصال استلام\nاستلمت من: ' + String(p.name || '') + '\nمبلغ: ' + money(p.amount) + ' ج.م\nوذلك عن: ' + String(p.for || '') + '\nالتاريخ: ' + todayISO();
    return ok({ text: text });
  });

tool('doc-statement', 'كشف حساب عميل', 'بيطلع كشف حساب من حركات (مدين/دائن).',
  [{ key: 'name', label: 'العميل', type: 'text', required: true, default: 'أحمد' },
   { key: 'rows', label: 'الحركات', type: 'code', required: true, default: 'فاتورة:500:debit\nدفعة:200:credit' }],
  function (p) {
    var rows = lines(p.rows).map(function (l) {
      var s = l.split(/[:،,]/);
      return { label: String(s[0] || ''), amount: num(s[1]), type: String(s[2] || 'debit').trim() };
    }).filter(function (r) { return r.label; });
    var debit = rows.filter(function (r) { return r.type !== 'credit'; }).reduce(function (s, r) { return s + r.amount; }, 0);
    var credit = rows.filter(function (r) { return r.type === 'credit'; }).reduce(function (s, r) { return s + r.amount; }, 0);
    var out = ['كشف حساب — ' + String(p.name || '')];
    rows.forEach(function (r) { out.push('• ' + r.label + ': ' + money(r.amount) + (r.type === 'credit' ? ' (دفعة)' : ' (مستحق)')); });
    out.push('', 'إجمالي المستحق: ' + money(debit) + ' · المدفوع: ' + money(credit) + ' · الباقي: ' + money(debit - credit));
    return ok({ debit: r2(debit), credit: r2(credit), balance: r2(debit - credit), text: out.join('\n') });
  });

tool('doc-reminder-msg', 'رسالة تذكير دفع', 'بيطلع رسالة تذكير مهذبة بمبلغ وميعاد.',
  [{ key: 'name', label: 'الاسم', type: 'text', required: true, default: 'أحمد' },
   { key: 'amount', label: 'المبلغ', type: 'number', required: true, default: 500 },
   { key: 'due', label: 'الميعاد', type: 'text', required: false, default: '' }],
  function (p) {
    var text = 'أهلا ' + String(p.name || '') + '، تذكير ودّي إن فيه مبلغ ' + money(p.amount) + ' ج.م' +
      (p.due ? ' مستحق في ' + String(p.due) : '') + '. لو اتدفع خلاص، ابعتلي وأنا أظبط السجل. شكرًا.';
    return ok({ text: text });
  });

tool('doc-delivery-note', 'إذن تسليم', 'بيطلع إذن تسليم أصناف.',
  [{ key: 'client', label: 'العميل', type: 'text', required: true, default: '' },
   { key: 'items', label: 'الأصناف', type: 'code', required: true, default: 'سكر × 5\nشاي × 2' }],
  function (p) {
    var out = ['إذن تسليم', 'العميل: ' + String(p.client || ''), 'التاريخ: ' + todayISO(), ''];
    lines(p.items).forEach(function (l) { out.push('• ' + l); });
    out.push('', 'التوقيع: ____');
    return ok({ text: out.join('\n') });
  });

tool('doc-warranty', 'نص ضمان', 'بيطلع نص ضمان بمدة وشروط.',
  [{ key: 'product', label: 'المنتج', type: 'text', required: true, default: 'موتور' },
   { key: 'months', label: 'المدة بالشهور', type: 'number', required: true, default: 12 }],
  function (p) {
    var text = 'ضمان ' + String(p.product || '') + ' لمدة ' + Math.round(num(p.months)) + ' شهر من تاريخ الشراء، يغطي عيوب الصناعة فقط، ومش بيغطي سوء الاستخدام أو الفك والتركيب من غير المتخصص.';
    return ok({ text: text });
  });

tool('doc-price-list', 'قايمة أسعار نصية', 'بيطلع قايمة أسعار جاهزة للواتساب.',
  [{ key: 'title', label: 'العنوان', type: 'text', required: false, default: 'أسعارنا' },
   { key: 'items', label: 'الأصناف', type: 'code', required: true, default: 'شاي:45\nسكر:30' }],
  function (p) {
    var out = ['*' + String(p.title || 'أسعارنا') + '*'];
    lines(p.items).forEach(function (l) {
      var s = l.split(/[:،,]/);
      out.push('• ' + String(s[0] || '') + ': ' + money(num(s[1])) + ' ج.م');
    });
    return ok({ text: out.join('\n') });
  });

tool('doc-invoice-reminder', 'رسالة فاتورة', 'بيطلع نص إرسال فاتورة بالواتساب.',
  [{ key: 'client', label: 'العميل', type: 'text', required: true, default: 'أحمد' },
   { key: 'number', label: 'رقم الفاتورة', type: 'text', required: true, default: '12' },
   { key: 'total', label: 'الإجمالي', type: 'number', required: true, default: 1050 }],
  function (p) {
    var text = 'أهلا ' + String(p.client || '') + '، فاتورتك رقم ' + String(p.number || '') + ' بإجمالي ' + money(p.total) + ' ج.م. شكرًا لتعاملك معانا.';
    return ok({ text: text });
  });

tool('doc-contract-line', 'بند عقد', 'بيطلع بند عقد بسيط بمدة وقيمة.',
  [{ key: 'party', label: 'الطرف التاني', type: 'text', required: true, default: 'شركة النور' },
   { key: 'scope', label: 'نطاق العمل', type: 'text', required: true, default: 'تصميم وبرمجة موقع' },
   { key: 'amount', label: 'القيمة', type: 'number', required: true, default: 10000 }],
  function (p) {
    var text = 'يلتزم الطرف الثاني بتنفيذ «' + String(p.scope || '') + '» لصالح ' + String(p.party || '') + ' مقابل ' + money(p.amount) + ' ج.م، ويتم السداد على دفعتين: ٥٠٪ عند التوقيع و٥٠٪ عند التسليم.';
    return ok({ text: text });
  });

/* ============================================================
   متجر وشحن
   ============================================================ */

tool('shop-order-total', 'إجمالي طلب', 'بنود + شحن + خصم + ضريبة في رقم واحد.',
  [{ key: 'items', label: 'البنود', type: 'code', required: true, default: 'سكر:2:30\nشاي:1:45' },
   { key: 'shipping', label: 'الشحن', type: 'number', required: false, default: 25 },
   { key: 'discount', label: 'خصم %', type: 'number', required: false, default: 0 },
   { key: 'tax', label: 'ضريبة %', type: 'number', required: false, default: 0 }],
  function (p) {
    var subtotal = lines(p.items).reduce(function (s, l) {
      var a = l.split(/[:،,]/);
      return s + (a[1] ? num(a[1]) : 1) * (a[2] ? num(a[2]) : 0);
    }, 0);
    var off = subtotal * (num(p.discount) / 100);
    var base = subtotal - off + num(p.shipping);
    var tax = base * (num(p.tax) / 100);
    return ok({ subtotal: r2(subtotal), total: r2(base + tax), text: 'الإجمالي ' + money(base + tax) + ' ج.م' });
  });

tool('shop-shipping', 'تكلفة شحن', 'شحن بمبلغ أساسي + مجاني بعد حد.',
  [{ key: 'order', label: 'قيمة الطلب', type: 'number', required: true, default: 300 },
   { key: 'base', label: 'تكلفة الشحن', type: 'number', required: false, default: 30 },
   { key: 'freeOver', label: 'مجاني فوق', type: 'number', required: false, default: 500 }],
  function (p) {
    var free = num(p.freeOver) > 0 && num(p.order) >= num(p.freeOver);
    return ok({ shipping: free ? 0 : r2(num(p.base)), free: free, text: free ? 'شحن مجاني' : 'الشحن ' + money(p.base) + ' ج.م' });
  });

tool('shop-cod-fee', 'رسوم الدفع عند الاستلام', 'بيحسب رسوم التحصيل كنسبة أو مبلغ.',
  [{ key: 'total', label: 'قيمة الطلب', type: 'number', required: true, default: 300 },
   { key: 'percent', label: 'النسبة %', type: 'number', required: false, default: 2 },
   { key: 'min', label: 'أقل رسوم', type: 'number', required: false, default: 5 }],
  function (p) {
    var fee = Math.max(num(p.min), num(p.total) * (num(p.percent) / 100));
    return ok({ fee: r2(fee), text: 'رسوم التحصيل ' + money(fee) + ' ج.م' });
  });

tool('shop-packaging', 'تكلفة تغليف', 'تكلفة تغليف لكل طلب حسب عدد القطع.',
  [{ key: 'pieces', label: 'عدد القطع', type: 'number', required: true, default: 4 },
   { key: 'perPiece', label: 'تكلفة القطعة', type: 'number', required: false, default: 3 },
   { key: 'box', label: 'تكلفة الكرتونة', type: 'number', required: false, default: 10 }],
  function (p) {
    var total = num(p.pieces) * num(p.perPiece) + num(p.box);
    return ok({ total: r2(total), text: 'التغليف ' + money(total) + ' ج.م' });
  });

tool('shop-refund', 'مبلغ استرجاع', 'بيرجّع المبلغ بعد خصم مصاريف الشحن والتغليف.',
  [{ key: 'paid', label: 'المدفوع', type: 'number', required: true, default: 500 },
   { key: 'shipping', label: 'الشحن غير مسترد', type: 'number', required: false, default: 30 },
   { key: 'fees', label: 'رسوم %', type: 'number', required: false, default: 0 }],
  function (p) {
    var net = (num(p.paid) - num(p.shipping)) * (1 - num(p.fees) / 100);
    return ok({ refund: r2(Math.max(0, net)), text: 'الاسترجاع ' + money(Math.max(0, net)) + ' ج.م' });
  });

tool('shop-reserve', 'حجز كمية', 'بيقول الكمية المتاحة بعد الحجز وهل تكفي.',
  [{ key: 'available', label: 'المتاح', type: 'number', required: true, default: 20 },
   { key: 'want', label: 'المطلوب', type: 'number', required: true, default: 5 }],
  function (p) {
    var left = num(p.available) - num(p.want);
    return ok({ left: r2(left), enough: left >= 0, text: left >= 0 ? 'باقي ' + money(left) : 'ناقص ' + money(Math.abs(left)) });
  });

tool('shop-low-alert', 'تنبيه نقص مخزون', 'بيطلع رسالة تنبيه للأصناف اللي تحت الحد.',
  [{ key: 'items', label: 'الأصناف', type: 'code', required: true, default: 'سكر:2:5\nشاي:10:5' }],
  function (p) {
    var low = lines(p.items).map(function (l) {
      var a = l.split(/[:،,]/);
      return { name: String(a[0] || ''), qty: num(a[1]), min: num(a[2]) };
    }).filter(function (r) { return r.name && r.qty <= r.min; });
    if (!low.length) return ok({ items: [], text: 'مفيش نقص' });
    return ok({ items: low, text: 'ناقص: ' + low.map(function (r) { return r.name + ' (' + money(r.qty) + ')'; }).join(' · ') });
  });

tool('shop-barcode-text', 'كود منتج', 'بيولّد كود منتج من البادئة والرقم.',
  [{ key: 'prefix', label: 'البادئة', type: 'text', required: false, default: 'EG' },
   { key: 'number', label: 'الرقم', type: 'text', required: true, default: '12' },
   { key: 'pad', label: 'عدد الخانات', type: 'number', required: false, default: 5 }],
  function (p) {
    var n = String(p.number || '').replace(/\D/g, '');
    var pad = Math.max(1, Math.round(num(p.pad) || 5));
    while (n.length < pad) n = '0' + n;
    return ok({ text: String(p.prefix || '') + n });
  });

/* ============================================================
   محتوى
   ============================================================ */

tool('cms-title-variants', 'بدائل عنوان', 'بيطلع ٥ صيغ لعنوان من كلمة أساسية.',
  [{ key: 'topic', label: 'الموضوع', type: 'text', required: true, default: 'أسعار الشحن' }],
  function (p) {
    var t = String(p.topic || '').trim();
    var out = ['كل حاجة عن ' + t, t + ': الدليل الكامل', 'إزاي تتعامل مع ' + t, t + ' — أسئلة وأجوبة', 'أخطاء شائعة في ' + t];
    return ok({ items: out, text: out.join('\n') });
  });

tool('cms-meta-desc', 'وصف ميتا', 'بيطلع وصف بحث من أول جملة بحد ١٥٥ حرف.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: '' },
   { key: 'max', label: 'أقصى طول', type: 'number', required: false, default: 155 }],
  function (p) {
    var clean = String(p.text || '').replace(/\s+/g, ' ').trim();
    var max = Math.max(50, Math.round(num(p.max) || 155));
    var out = clean.length <= max ? clean : clean.slice(0, max - 1).trim() + '…';
    return ok({ text: out, length: out.length });
  });

tool('cms-reading-time', 'وقت القراءة', 'بيحسب وقت القراءة بالدقايق (٢٠٠ كلمة/دقيقة).',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: '' }],
  function (p) {
    var words = String(p.text || '').trim().split(/\s+/).filter(Boolean).length;
    var mins = Math.max(1, Math.ceil(words / 200));
    return ok({ words: words, minutes: mins, text: words + ' كلمة · ' + mins + ' دقيقة قراءة' });
  });

tool('cms-keyword-density', 'كثافة كلمة', 'بيحسب نسبة تكرار كلمة من إجمالي الكلمات.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'سكر شاي سكر لبن سكر' },
   { key: 'word', label: 'الكلمة', type: 'text', required: true, default: 'سكر' }],
  function (p) {
    var words = String(p.text || '').toLowerCase().split(/[^\w\u0621-\u064A]+/).filter(Boolean);
    var target = String(p.word || '').toLowerCase().trim();
    if (!target || !words.length) return fail('محتاج نص وكلمة');
    var hits = words.filter(function (w) { return w === target; }).length;
    var density = (hits / words.length) * 100;
    return ok({ hits: hits, density: r2(density), text: hits + ' مرة · ' + money(density) + '%' });
  });

tool('cms-excerpt', 'مقتطف', 'بيطلع أول جملتين كمقتطف.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: '' },
   { key: 'sentences', label: 'عدد الجمل', type: 'number', required: false, default: 2 }],
  function (p) {
    var parts = String(p.text || '').split(/(?<=[.!؟?])\s+/).filter(Boolean);
    var n = Math.max(1, Math.round(num(p.sentences) || 2));
    return ok({ text: parts.slice(0, n).join(' ') });
  });

tool('cms-bullets-from-text', 'نقط من نص', 'بيحوّل نص طويل لنقط قصيرة (أول جملة من كل فقرة).',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: '' }],
  function (p) {
    var paras = String(p.text || '').split(/\n\s*\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    var out = paras.map(function (para) {
      var first = para.split(/(?<=[.!؟?])\s+/)[0] || para;
      return '• ' + first.slice(0, 140);
    });
    return ok({ text: out.join('\n'), count: out.length });
  });

tool('cms-alt-text', 'نص بديل لصورة', 'بيطلع وصف بديل قصير للصورة من الموضوع.',
  [{ key: 'topic', label: 'الموضوع', type: 'text', required: true, default: 'شاشة المخزون' }],
  function (p) { return ok({ text: 'صورة توضيحية: ' + String(p.topic || '').trim() }); });

tool('cms-hashtag-set', 'طقم هاشتاجات', 'بيطلع هاشتاجات من كلمات مفتاحية.',
  [{ key: 'words', label: 'الكلمات', type: 'code', required: true, default: 'شحن, توصيل, مصر' }],
  function (p) {
    var tags = csv(p.words).map(function (w) { return '#' + w.replace(/\s+/g, '_'); });
    return ok({ items: tags, text: tags.join(' ') });
  });

tool('cms-post-idea', 'فكرة منشور', 'بيركّب فكرة منشور من موضوع وزاوية.',
  [{ key: 'topic', label: 'الموضوع', type: 'text', required: true, default: 'الشحن' },
   { key: 'angle', label: 'الزاوية', type: 'select', required: false, default: 'tip',
     options: [{ value: 'tip', label: 'نصيحة' }, { value: 'mistake', label: 'خطأ شائع' }, { value: 'story', label: 'قصة' }, { value: 'compare', label: 'مقارنة' }] }],
  function (p) {
    var t = String(p.topic || '');
    var map = {
      tip: '٣ حاجات بتوفر وقتك في ' + t,
      mistake: 'أشهر غلطة بيعملها الناس في ' + t,
      story: 'مرة واحدة خسرنا عميل بسبب ' + t + ' — والحل كان بسيط',
      compare: t + ': قبل وبعد'
    };
    return ok({ text: map[p.angle] || map.tip });
  });

tool('cms-slug-check', 'فحص رابط', 'بيتحقق من صيغة رابط (slug).',
  [{ key: 'value', label: 'الرابط', type: 'text', required: true, default: 'my-post-2026' }],
  function (p) {
    var v = String(p.value || '');
    var valid = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v);
    return ok({ valid: valid, text: valid ? 'صيغة صحيحة' : 'حروف إنجليزي صغيرة وأرقام وشرطة بس' });
  });

/* ============================================================
   جودة بيانات
   ============================================================ */

tool('dq-trim-fields', 'تنظيف حقول', 'بيشيل المسافات من كل القيم النصية.',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: '[{"name":" أحمد "}]' }],
  function (p) {
    var rows = rowsOf(p.items);
    var out = rows.map(function (r) {
      var o = {};
      Object.keys(r).forEach(function (k) { o[k] = typeof r[k] === 'string' ? r[k].trim() : r[k]; });
      return o;
    });
    return ok({ items: out, text: out.length + ' صف اتنضف' });
  });

tool('dq-normalize-phones', 'توحيد أرقام', 'بيحوّل الأرقام لصيغة محلية موحّدة.',
  [{ key: 'items', label: 'الأرقام', type: 'code', required: true, default: '01012345678\n+201012345679' }],
  function (p) {
    var out = csv(p.items).map(function (raw) {
      var v = String(raw).replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); }).replace(/[^\d+]/g, '');
      return v.replace(/^\+?20/, '0');
    });
    return ok({ items: out, text: out.join(' · ') });
  });

tool('dq-dedupe-rows', 'شيل صفوف مكررة', 'بيشيل الصفوف المتطابقة في كل الحقول.',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: '[{"a":1},{"a":1}]' }],
  function (p) {
    var rows = rowsOf(p.items), seen = {}, out = [];
    rows.forEach(function (r) {
      var k = JSON.stringify(r);
      if (seen[k]) return;
      seen[k] = 1; out.push(r);
    });
    return ok({ items: out, removed: rows.length - out.length, text: out.length + ' صف بعد شيل ' + (rows.length - out.length) });
  });

tool('dq-validate-rows', 'فحص صفوف', 'بيتحقق إن كل صف فيه الحقول المطلوبة ومش فاضي.',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: '[{"name":"أحمد"}]' },
   { key: 'required', label: 'حقول مطلوبة', type: 'text', required: true, default: 'name' }],
  function (p) {
    var rows = rowsOf(p.items), need = csv(p.required);
    var bad = [];
    rows.forEach(function (r, i) {
      var missing = need.filter(function (k) { var v = r[k]; return v === undefined || v === null || String(v).trim() === ''; });
      if (missing.length) bad.push({ row: i + 1, missing: missing });
    });
    return ok({ valid: bad.length === 0, bad: bad, text: bad.length ? bad.length + ' صف فيه نقص' : 'كل الصفوف سليمة' });
  });

tool('dq-fill-defaults', 'حط قيم افتراضية', 'بيكمّل الحقول الناقصة بقيمة افتراضية.',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: '[{"name":"أحمد"}]' },
   { key: 'field', label: 'الحقل', type: 'text', required: true, default: 'status' },
   { key: 'value', label: 'القيمة', type: 'text', required: true, default: 'جديد' }],
  function (p) {
    var rows = rowsOf(p.items), f = String(p.field || '');
    var out = rows.map(function (r) {
      var o = Object.assign({}, r);
      if (o[f] === undefined || o[f] === null || o[f] === '') o[f] = p.value;
      return o;
    });
    return ok({ items: out, text: out.length + ' صف اتكمّل' });
  });

tool('dq-rename-keys', 'تغيير أسماء الحقول', 'بيغيّر أسماء الحقول حسب خريطة.',
  [{ key: 'items', label: 'القايمة', type: 'code', required: true, default: '[{"name":"أحمد"}]' },
   { key: 'map', label: 'الخريطة', type: 'code', required: true, default: '{"name":"الاسم"}' }],
  function (p) {
    var rows = rowsOf(p.items);
    var map = p.map;
    if (typeof map === 'string') { try { map = JSON.parse(map); } catch (e) { return fail('الخريطة مش JSON'); } }
    var out = rows.map(function (r) {
      var o = {};
      Object.keys(r).forEach(function (k) { o[map[k] || k] = r[k]; });
      return o;
    });
    return ok({ items: out, text: out.length + ' صف' });
  });

tool('dq-merge-objects', 'دمج كائنين', 'بيدمج كائنين (التاني بيغلب).',
  [{ key: 'a', label: 'الأول', type: 'code', required: true, default: '{"a":1,"b":2}' },
   { key: 'b', label: 'التاني', type: 'code', required: true, default: '{"b":3}' }],
  function (p) {
    var A = p.a, B = p.b;
    if (typeof A === 'string') { try { A = JSON.parse(A); } catch (e) { return fail('الأول مش JSON'); } }
    if (typeof B === 'string') { try { B = JSON.parse(B); } catch (e) { return fail('التاني مش JSON'); } }
    var out = Object.assign({}, A, B);
    return ok({ data: out, text: JSON.stringify(out) });
  });

tool('dq-deep-get', 'قراءة عميقة', 'بيقرا قيمة من مسار جوه كائن متداخل.',
  [{ key: 'data', label: 'الكائن', type: 'code', required: true, default: '{"a":{"b":{"c":5}}}' },
   { key: 'path', label: 'المسار', type: 'text', required: true, default: 'a.b.c' }],
  function (p) {
    var d = p.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { return fail('الكائن مش JSON'); } }
    var v = get(d, String(p.path || ''), undefined);
    if (v === undefined) return fail('المسار مش موجود');
    return ok({ value: v, text: toText(v) });
  });

/* ============================================================
   أرقام
   ============================================================ */

tool('num-percent-of', 'نسبة من رقم', 'بيحسب نسبة من مبلغ.',
  [{ key: 'value', label: 'المبلغ', type: 'number', required: true, default: 1000 },
   { key: 'percent', label: 'النسبة %', type: 'number', required: true, default: 15 }],
  function (p) {
    var out = num(p.value) * num(p.percent) / 100;
    return ok({ value: r2(out), text: money(out) });
  });

tool('num-ratio', 'تبسيط نسبة', 'بيختصر نسبة رقمين لأبسط صورة.',
  [{ key: 'a', label: 'الأول', type: 'number', required: true, default: 12 },
   { key: 'b', label: 'التاني', type: 'number', required: true, default: 18 }],
  function (p) {
    var a = Math.round(num(p.a)), b = Math.round(num(p.b));
    if (!a || !b) return fail('الرقمين لازم يكونوا أكبر من صفر');
    function gcd(x, y) { return y ? gcd(y, x % y) : Math.abs(x); }
    var g = gcd(a, b) || 1;
    return ok({ text: (a / g) + ' : ' + (b / g) });
  });

tool('num-gcd-lcm', 'قاسم ومضاعف', 'بيطلع القاسم المشترك الأكبر والمضاعف المشترك الأصغر.',
  [{ key: 'a', label: 'الأول', type: 'number', required: true, default: 12 },
   { key: 'b', label: 'التاني', type: 'number', required: true, default: 18 }],
  function (p) {
    var a = Math.abs(Math.round(num(p.a))), b = Math.abs(Math.round(num(p.b)));
    if (!a || !b) return fail('محتاج رقمين أكبر من صفر');
    function gcd(x, y) { return y ? gcd(y, x % y) : x; }
    var g = gcd(a, b);
    return ok({ gcd: g, lcm: (a * b) / g, text: 'القاسم ' + g + ' · المضاعف ' + (a * b) / g });
  });

tool('num-prime', 'عدد أولي؟', 'بيتحقق إن الرقم أولي.',
  [{ key: 'value', label: 'الرقم', type: 'number', required: true, default: 97 }],
  function (p) {
    var n = Math.round(num(p.value));
    if (n < 2) return ok({ prime: false, text: 'مش أولي' });
    for (var i = 2; i <= Math.sqrt(n); i += 1) if (n % i === 0) return ok({ prime: false, factor: i, text: 'مش أولي — بيتقسم على ' + i });
    return ok({ prime: true, text: 'أولي' });
  });

tool('num-factorial', 'مضروب', 'بيحسب مضروب الرقم (n!).',
  [{ key: 'value', label: 'الرقم', type: 'number', required: true, default: 5 }],
  function (p) {
    var n = Math.round(num(p.value));
    if (n < 0 || n > 20) return fail('الرقم لازم بين ٠ و٢٠');
    var out = 1;
    for (var i = 2; i <= n; i += 1) out *= i;
    return ok({ value: out, text: String(out) });
  });

tool('num-pow-sqrt', 'أس وجذر', 'بيحسب الأس أو الجذر التربيعي.',
  [{ key: 'value', label: 'الرقم', type: 'number', required: true, default: 16 },
   { key: 'mode', label: 'النوع', type: 'select', required: false, default: 'sqrt',
     options: [{ value: 'sqrt', label: 'جذر تربيعي' }, { value: 'square', label: 'مربع' }, { value: 'cube', label: 'تكعيب' }] }],
  function (p) {
    var v = num(p.value);
    if (p.mode === 'sqrt' && v < 0) return fail('مفيش جذر تربيعي لرقم سالب');
    var out = p.mode === 'square' ? v * v : p.mode === 'cube' ? v * v * v : Math.sqrt(v);
    return ok({ value: r2(out), text: money(out) });
  });

tool('num-clamp', 'حصر رقم', 'بيحصر رقم بين حد أدنى وأقصى.',
  [{ key: 'value', label: 'الرقم', type: 'number', required: true, default: 150 },
   { key: 'min', label: 'الحد الأدنى', type: 'number', required: true, default: 0 },
   { key: 'max', label: 'الحد الأقصى', type: 'number', required: true, default: 100 }],
  function (p) {
    var v = Math.min(Math.max(num(p.value), num(p.min)), num(p.max));
    return ok({ value: r2(v), text: money(v) });
  });

tool('num-format', 'تنسيق رقم', 'بيحط فواصل الآلاف ويظبط الخانات.',
  [{ key: 'value', label: 'الرقم', type: 'number', required: true, default: 1234567.891 },
   { key: 'decimals', label: 'الخانات', type: 'number', required: false, default: 2 }],
  function (p) {
    var d = Math.max(0, Math.min(6, Math.round(num(p.decimals))));
    var v = Number(num(p.value).toFixed(d));
    var text;
    try { text = v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); } catch (e) { text = v.toFixed(d); }
    return ok({ text: text });
  });

tool('num-average-two', 'متوسط رقمين', 'بيطلع المتوسط والفرق بين رقمين.',
  [{ key: 'a', label: 'الأول', type: 'number', required: true, default: 10 },
   { key: 'b', label: 'التاني', type: 'number', required: true, default: 20 }],
  function (p) {
    var a = num(p.a), b = num(p.b);
    return ok({ average: r2((a + b) / 2), diff: r2(Math.abs(a - b)), text: 'المتوسط ' + money((a + b) / 2) + ' · الفرق ' + money(Math.abs(a - b)) });
  });

/* ============================================================
   نصوص متقدمة
   ============================================================ */

tool('tx-regex-test', 'اختبار نمط', 'بيتحقق إن النص مطابق لنمط regex.',
  [{ key: 'text', label: 'النص', type: 'text', required: true, default: 'ahmed@example.com' },
   { key: 'pattern', label: 'النمط', type: 'text', required: true, default: '^[\\w.+-]+@[\\w-]+\\.[a-z]{2,}$' }],
  function (p) {
    var re;
    try { re = new RegExp(String(p.pattern || '')); } catch (e) { return fail('النمط مش صحيح'); }
    return ok({ match: re.test(String(p.text || '')), text: re.test(String(p.text || '')) ? 'مطابق' : 'مش مطابق' });
  });

tool('tx-count-matches', 'عد المطابقات', 'بيعد كل مطابقات نمط في نص.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'a1 b2 c3' },
   { key: 'pattern', label: 'النمط', type: 'text', required: true, default: '\\d' }],
  function (p) {
    var re;
    try { re = new RegExp(String(p.pattern || ''), 'g'); } catch (e) { return fail('النمط مش صحيح'); }
    var found = String(p.text || '').match(re) || [];
    return ok({ count: found.length, items: found, text: found.length + ' مطابقة' });
  });

tool('tx-groups', 'مجموعات النمط', 'بيطلع المجموعات الملتقطة من أول مطابقة.',
  [{ key: 'text', label: 'النص', type: 'text', required: true, default: '2026-12-28' },
   { key: 'pattern', label: 'النمط', type: 'text', required: true, default: '(\\d{4})-(\\d{2})-(\\d{2})' }],
  function (p) {
    var re;
    try { re = new RegExp(String(p.pattern || '')); } catch (e) { return fail('النمط مش صحيح'); }
    var m = re.exec(String(p.text || ''));
    if (!m) return fail('مفيش مطابقة');
    return ok({ groups: m.slice(1), text: m.slice(1).join(' · ') });
  });

tool('tx-zero-pad', 'أصفار على الشمال', 'بيحط أصفار لطول ثابت (أرقام فواتير).',
  [{ key: 'value', label: 'الرقم', type: 'text', required: true, default: '7' },
   { key: 'length', label: 'الطول', type: 'number', required: false, default: 5 }],
  function (p) {
    var v = String(p.value || '').trim();
    var len = Math.max(1, Math.round(num(p.length) || 5));
    while (v.length < len) v = '0' + v;
    return ok({ text: v });
  });

tool('tx-sort-words', 'ترتيب كلمات', 'بيترتب كلمات النص أبجديًا.',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'ج ب أ' }],
  function (p) {
    var words = String(p.text || '').trim().split(/\s+/).filter(Boolean).sort();
    return ok({ text: words.join(' '), count: words.length });
  });

tool('tx-reverse-words', 'عكس ترتيب الكلمات', 'بيعكس ترتيب الكلمات (مش الحروف).',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'أ ب ج' }],
  function (p) {
    var words = String(p.text || '').trim().split(/\s+/).filter(Boolean).reverse();
    return ok({ text: words.join(' ') });
  });

tool('tx-capitalize-sentences', 'تكبير أول الجمل', 'بيكبّر أول حرف من كل جملة (إنجليزي).',
  [{ key: 'text', label: 'النص', type: 'code', required: true, default: 'hello world. how are you?' }],
  function (p) {
    var out = String(p.text || '').replace(/(^\s*|[.!?]\s+)([a-z])/g, function (m, pre, ch) { return pre + ch.toUpperCase(); });
    return ok({ text: out });
  });

tool('tx-brackets', 'أقواس', 'بيحط النص بين أقواس تختارها.',
  [{ key: 'text', label: 'النص', type: 'text', required: true, default: 'ملاحظة' },
   { key: 'kind', label: 'النوع', type: 'select', required: false, default: 'square',
     options: [{ value: 'square', label: '[ ]' }, { value: 'round', label: '( )' }, { value: 'curly', label: '{ }' }, { value: 'angle', label: '< >' }] }],
  function (p) {
    var map = { square: ['[', ']'], round: ['(', ')'], curly: ['{', '}'], angle: ['<', '>'] };
    var pair = map[p.kind] || map.square;
    return ok({ text: pair[0] + String(p.text || '') + pair[1] });
  });

tool('tx-repeat', 'تكرار نص', 'بيكرر النص عدد مرات بفاصل.',
  [{ key: 'text', label: 'النص', type: 'text', required: true, default: '-' },
   { key: 'times', label: 'عدد المرات', type: 'number', required: true, default: 10 },
   { key: 'separator', label: 'الفاصل', type: 'text', required: false, default: '' }],
  function (p) {
    var n = Math.max(1, Math.min(200, Math.round(num(p.times))));
    var out = [];
    for (var i = 0; i < n; i += 1) out.push(String(p.text || ''));
    return ok({ text: out.join(String(p.separator == null ? '' : p.separator)) });
  });

tool('tx-char-code', 'كود الحرف', 'بيطلع كود أول حرف أو الحرف من كود.',
  [{ key: 'value', label: 'الحرف أو الكود', type: 'text', required: true, default: 'أ' }],
  function (p) {
    var v = String(p.value || '').trim();
    if (/^\d+$/.test(v)) return ok({ text: String.fromCodePoint(Number(v)) });
    return ok({ text: String(v.codePointAt(0) || '') });
  });

tool('tx-split-camel', 'تفكيك اسم مركّب', 'بيفك camelCase لكلمات.',
  [{ key: 'text', label: 'الاسم', type: 'text', required: true, default: 'totalAmountPaid' }],
  function (p) {
    var out = String(p.text || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase().trim();
    return ok({ text: out });
  });

export const EXTRA3_NODES = NODES;
export default NODES;
