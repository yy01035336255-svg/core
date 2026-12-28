/* الأتمتة — أدوات مشتركة لعُقد السيرفرات (automation/nodes/srv/)
   كل عقدة بترجّع {ok, data, error}. الدوال دي بتوحّد: القالب، السر، النداء، ورسالة الخطأ العربي. */
import { template, httpCall, parseJson, scrub } from '../_util.js';

export function tpl(ctx, s) {
  var p = (ctx && ctx.params) || {};
  return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p });
}

export function base(v) {
  return String(v == null ? '' : v).trim().replace(/\/+$/, '');
}

/* المفتاح من ctx.secrets باسم الحقل اللي المستخدم كتبه، وإلا الاسم الافتراضي */
export function secret(secrets, p, fallbackName) {
  var sec = secrets || {};
  var name = String((p && p.keyName) || fallbackName || '');
  return (name && sec[name]) || sec[fallbackName] || '';
}

/* نداء موحّد: بيرجّع {ok, status, json, text, error} */
export async function call(ctx, req) {
  var sec = (ctx && ctx.secrets) || {};
  var res = await httpCall(ctx, req);
  if (res.error) return { ok: false, status: 0, json: null, text: '', error: scrub(res.error, sec) };
  var parsed = parseJson(res.text);
  return { ok: !!res.ok, status: res.status, json: parsed.ok ? parsed.value : null, text: res.text, error: null };
}

export function refuse(label, res) {
  var j = res && res.json;
  var msg = j && (j.message || j.detail || j.reason || j.error_description
    || (j.error && (j.error.message || j.error)) || (Array.isArray(j.errors) && j.errors[0] && j.errors[0].message));
  if (!msg && res && typeof res.text === 'string') msg = res.text.slice(0, 200);
  return label + ' رفض الطلب (HTTP ' + ((res && res.status) || 0) + '): ' + String(msg || 'من غير تفاصيل').slice(0, 300);
}

export function netHint(error) {
  var m = String(error || '');
  if (/failed to fetch|networkerror|load failed|fetch failed|ENOTFOUND|ECONNREFUSED/i.test(m)) {
    return m + ' — الرابط مش متاح من مكان التشغيل (CORS أو السيرفر مش قابل للوصول من بره).';
  }
  return m;
}
