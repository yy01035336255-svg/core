/* الأتمتة — أدوات مشتركة لكل العُقد.
   كل عقدة ترجّع {ok, data, error} وبتستخدم الدوال دي. */

export function ok(data) {
  return { ok: true, data: data === undefined ? null : data, error: null };
}

export function fail(error, data) {
  var msg = error && error.message ? error.message : error;
  return { ok: false, data: data === undefined ? null : data, error: String(msg == null ? 'خطأ غير معروف' : msg) };
}

export function isObj(v) {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

/* "a.b[0].c" -> ["a","b","0","c"] */
export function splitPath(path) {
  return String(path == null ? '' : path)
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(function (s) { return s !== ''; });
}

export function get(obj, path, fallback) {
  if (path == null || path === '') return obj === undefined ? fallback : obj;
  var parts = splitPath(path);
  var cur = obj;
  for (var i = 0; i < parts.length; i++) {
    if (cur == null) return fallback;
    cur = cur[parts[i]];
  }
  return cur === undefined ? fallback : cur;
}

export function setPath(obj, path, value) {
  var parts = splitPath(path);
  if (!parts.length) return obj;
  var cur = obj;
  for (var i = 0; i < parts.length - 1; i++) {
    var k = parts[i];
    if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = /^\d+$/.test(parts[i + 1]) ? [] : {};
    cur = cur[k];
  }
  cur[parts[parts.length - 1]] = value;
  return obj;
}

export function toText(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  try { return JSON.stringify(v, null, 2); } catch (e) { return String(v); }
}

export function parseJson(text) {
  if (typeof text !== 'string') return { ok: true, value: text };
  var t = text.trim();
  if (!t) return { ok: true, value: null };
  try { return { ok: true, value: JSON.parse(t) }; } catch (e) { return { ok: false, error: 'نص JSON غير صالح: ' + e.message }; }
}

/* إخفاء أي مفتاح في أي نص قبل ما يظهر للمستخدم أو في السجل */
export function maskSecret(v) {
  if (v == null) return v;
  var s = String(v);
  if (s.length <= 8) return '••••';
  return '••••' + s.slice(-4);
}

/* يشيل أي سر معروف من نص الرد */
export function scrub(text, secrets) {
  var out = String(text == null ? '' : text);
  if (!secrets) return out;
  Object.keys(secrets).forEach(function (k) {
    var v = secrets[k];
    if (typeof v === 'string' && v.length >= 8) out = out.split(v).join('••••');
  });
  return out;
}

export function truthy(v) {
  if (v === true) return true;
  if (v === false || v == null) return false;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return !['', '0', 'false', 'no', 'off'].includes(v.trim().toLowerCase());
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

function num(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v))) return Number(v);
  return null;
}

/* المقارنات المسموحة في عقدة الشرط */
export const OPERATORS = [
  { value: 'eq', label: 'يساوي (=)' },
  { value: 'neq', label: 'لا يساوي (≠)' },
  { value: 'gt', label: 'أكبر من (>)' },
  { value: 'lt', label: 'أصغر من (<)' },
  { value: 'gte', label: 'أكبر أو يساوي (≥)' },
  { value: 'lte', label: 'أصغر أو يساوي (≤)' },
  { value: 'contains', label: 'يحتوي' },
  { value: 'not_contains', label: 'لا يحتوي' },
  { value: 'starts_with', label: 'يبدأ بـ' },
  { value: 'ends_with', label: 'ينتهي بـ' },
  { value: 'empty', label: 'فاضي' },
  { value: 'not_empty', label: 'مش فاضي' },
  { value: 'in', label: 'ضمن قائمة' },
  { value: 'regex', label: 'يطابق نمط' }
];

export function compare(left, op, right) {
  var a = left, b = right;
  switch (op) {
    case 'eq': return looseEq(a, b);
    case 'neq': return !looseEq(a, b);
    case 'gt': return cmp(a, b) > 0;
    case 'lt': return cmp(a, b) < 0;
    case 'gte': return cmp(a, b) >= 0;
    case 'lte': return cmp(a, b) <= 0;
    case 'contains':
      if (Array.isArray(a)) return a.some(function (x) { return looseEq(x, b); });
      return toText(a).toLowerCase().indexOf(toText(b).toLowerCase()) !== -1;
    case 'not_contains':
      if (Array.isArray(a)) return !a.some(function (x) { return looseEq(x, b); });
      return toText(a).toLowerCase().indexOf(toText(b).toLowerCase()) === -1;
    case 'starts_with': return toText(a).toLowerCase().indexOf(toText(b).toLowerCase()) === 0;
    case 'ends_with': {
      var sa = toText(a).toLowerCase(), sb = toText(b).toLowerCase();
      return sb === '' || sa.slice(-sb.length) === sb;
    }
    case 'empty':
      return a == null || a === '' || (Array.isArray(a) && a.length === 0) || (isObj(a) && Object.keys(a).length === 0);
    case 'not_empty':
      return !(a == null || a === '' || (Array.isArray(a) && a.length === 0) || (isObj(a) && Object.keys(a).length === 0));
    case 'in': {
      var list = Array.isArray(b) ? b : String(b == null ? '' : b).split(',').map(function (s) { return s.trim(); });
      return list.some(function (x) { return looseEq(x, a); });
    }
    case 'regex':
      try { return new RegExp(String(b == null ? '' : b)).test(toText(a)); } catch (e) { return false; }
    default:
      return false;
  }
}

function looseEq(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (typeof a === 'object' || typeof b === 'object') {
    try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; }
  }
  var na = num(a), nb = num(b);
  if (na !== null && nb !== null) return na === nb;
  return toText(a).trim().toLowerCase() === toText(b).trim().toLowerCase();
}

function cmp(a, b) {
  var na = num(a), nb = num(b);
  if (na !== null && nb !== null) return na === nb ? 0 : (na > nb ? 1 : -1);
  var sa = toText(a), sb = toText(b);
  return sa === sb ? 0 : (sa > sb ? 1 : -1);
}

/* يستبدل {{input.x}} و {{params.y}} جوه نص */
export function template(str, scope) {
  return String(str == null ? '' : str).replace(/\{\{\s*([^}]+?)\s*\}\}/g, function (m, expr) {
    var v = get(scope, expr.trim(), undefined);
    if (v === undefined) return m;
    return typeof v === 'object' ? toText(v) : String(v);
  });
}

/* تنفيذ طلب شبكة موحّد: ctx.http لو المحرك وفّره، وإلا fetch */
export async function httpCall(ctx, req) {
  var doFetch = (ctx && typeof ctx.http === 'function') ? ctx.http : (typeof fetch === 'function' ? fetch : null);
  if (!doFetch) return { ok: false, error: 'طلب الشبكة غير متاح في بيئة التشغيل' };
  var ms = Number(req.timeoutMs) || 30000;
  var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, ms) : null;
  try {
    var res = await doFetch(req.url, {
      method: req.method || 'GET',
      headers: req.headers || {},
      body: req.body == null ? undefined : req.body,
      signal: ctrl ? ctrl.signal : undefined
    });
    var text = await res.text();
    if (timer) clearTimeout(timer);
    return { ok: res.ok, status: res.status, statusText: res.statusText, headers: res.headers, text: text };
  } catch (e) {
    if (timer) clearTimeout(timer);
    var m = e && e.name === 'AbortError' ? 'انتهت مهلة الطلب (' + ms + ' مللي)' : (e && e.message ? e.message : 'فشل الطلب');
    return { ok: false, error: m };
  }
}

export function headerGet(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) || '';
  var want = String(name).toLowerCase();
  var keys = Object.keys(headers);
  for (var i = 0; i < keys.length; i++) if (keys[i].toLowerCase() === want) return headers[keys[i]];
  return '';
}
