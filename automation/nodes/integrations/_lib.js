/* الأتمتة — أدوات مشتركة لعُقد التكاملات.
 ملف مساعد (مش عقدة): مفيش default export، وبيستورد منه باقي العُقد. */
import { parseJson, scrub } from '../_util.js';

export function str(v) { return v == null ? '' : String(v); }

/* keyvalue -> [{key, value}] */
export function pairs(v) {
 var out = [];
 if (!v) return out;
 if (Array.isArray(v)) {
 v.forEach(function (row) {
 if (row == null) return;
 if (typeof row === 'string') {
 var i = row.indexOf('=');
 if (i > 0) out.push({ key: row.slice(0, i).trim(), value: row.slice(i + 1).trim() });
 return;
 }
 if (typeof row === 'object') {
 var k = row.key != null ? row.key : row.name;
 if (k == null || str(k).trim() === '') return;
 out.push({ key: str(k).trim(), value: row.value });
 }
 });
 return out;
 }
 if (typeof v === 'string') {
 v.split('\n').forEach(function (line) {
 var i = line.indexOf('=');
 if (i > 0) out.push({ key: line.slice(0, i).trim(), value: line.slice(i + 1).trim() });
 });
 return out;
 }
 if (typeof v === 'object') Object.keys(v).forEach(function (k) { out.push({ key: k, value: v[k] }); });
 return out;
}

export function formBody(o) {
 var src = o || {};
 return Object.keys(src).filter(function (k) { return src[k] != null && src[k] !== ''; })
 .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(src[k]); }).join('&');
}

export function headerOf(headers, name) {
 if (!headers) return null;
 try {
 if (typeof headers.get === 'function') return headers.get(name);
 var keys = Object.keys(headers);
 for (var i = 0; i < keys.length; i++) {
 if (String(keys[i]).toLowerCase() === String(name).toLowerCase()) return headers[keys[i]];
 }
 } catch (e) { return null; }
 return null;
}

/* أول مفتاح موجود من الأسماء دي */
export function pick(secrets, names) {
 var s = secrets || {};
 for (var i = 0; i < names.length; i++) { if (s[names[i]]) return s[names[i]]; }
 return '';
}

export function num(v, def) {
 var n = Number(v);
 return isNaN(n) ? def : n;
}

export function sleep(ctx, ms) {
 if (ctx && typeof ctx.sleep === 'function') return ctx.sleep(ms);
 return new Promise(function (r) { setTimeout(r, ms); });
}

export function doFetchOf(ctx) {
 return (ctx && typeof ctx.http === 'function') ? ctx.http : (typeof fetch === 'function' ? fetch : null);
}

/* تحميل ملف من رابط -> {ok, blob, error} */
export async function fetchBlob(ctx, url, timeoutMs) {
 var f = doFetchOf(ctx);
 if (!f) return { ok: false, error: 'طلب الشبكة غير متاح في بيئة التشغيل' };
 try {
 var res = await f(url, { method: 'GET' });
 if (!res || !res.ok) return { ok: false, error: 'تحميل الملف فشل: HTTP ' + ((res && res.status) || '?') };
 var blob = await res.blob();
 if (!blob || !blob.size) return { ok: false, error: 'الملف فاضي أو مش مقروء' };
 return { ok: true, blob: blob };
 } catch (e) {
 return { ok: false, error: 'مش قادر أحمّل الملف من الرابط — لازم رابط مباشر وبيسمح بالتحميل من المتصفح (CORS)' };
 }
}

export function isCors(err) {
 return /failed to fetch|networkerror|load failed|network request failed/i.test(str(err));
}

/* رسالة عربية واضحة لفشل الشبكة */
export function netError(err, what) {
 var m = str(err);
 if (isCors(m)) return what + ' مش بتسمح بالاتصال من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 return m || 'فشل الاتصال';
}

export function msgOf(body) {
 if (!body) return '';
 if (typeof body === 'string') return body.slice(0, 200);
 if (body.error && body.error.message) return str(body.error.message);
 if (body.errors && body.errors[0]) {
 var e = body.errors[0];
 if (typeof e === 'string') return e;
 return str(e.message || e.title || JSON.stringify(e)).slice(0, 200);
 }
 if (body.message) return str(body.message);
 if (body.detail) return str(body.detail);
 if (body.title) return str(body.title);
 if (body.error_description) return str(body.error_description);
 return '';
}

/* خطأ API موحّد: hints خريطة { "401": "نص عربي", code: "..." } */
export function apiError(prefix, res, body, secrets, hints) {
 var msg = msgOf(body) || ('HTTP ' + ((res && res.status) || '?'));
 var extra = '';
 if (hints) {
 if (hints[String(res && res.status)]) extra = ' — ' + hints[String(res.status)];
 else if (body && body.error && body.error.code != null && hints[body.error.code]) extra = ' — ' + hints[body.error.code];
 }
 return { ok: false, data: { status: (res && res.status) || null }, error: scrub(prefix + ' رفض الطلب: ' + msg + extra, secrets) };
}

export function b64(s) {
 var t = str(s);
 if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(t)));
 return Buffer.from(t, 'utf8').toString('base64');
}

export function b64url(s) {
 return b64(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeB64(data) {
 var s = str(data).replace(/-/g, '+').replace(/_/g, '/');
 while (s.length % 4) s += '=';
 try {
 if (typeof atob === 'function') {
 var bin = atob(s);
 var bytes = new Uint8Array(bin.length);
 for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
 if (typeof TextDecoder === 'function') return new TextDecoder('utf-8').decode(bytes);
 return decodeURIComponent(escape(bin));
 }
 return Buffer.from(s, 'base64').toString('utf8');
 } catch (e) { return ''; }
}

export function textOf(html) {
 return str(html)
 .replace(/<style[\s\S]*?<\/style>/gi, ' ')
 .replace(/<script[\s\S]*?<\/script>/gi, ' ')
 .replace(/<br\s*\/?>/gi, '\n')
 .replace(/<\/(p|div|li|h\d)>/gi, '\n')
 .replace(/<[^>]+>/g, ' ')
 .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
 .replace(/[ \t]+/g, ' ')
 .replace(/\n{3,}/g, '\n\n')
 .trim();
}

export function escapeHtml(s) {
 return str(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* نص عادي -> ADF بتاع Jira / Confluence */
export function adf(text) {
 var lines = str(text).split('\n');
 return {
 type: 'doc', version: 1,
 content: lines.map(function (line) {
 return { type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] };
 })
 };
}

export function parseBody(text) {
 return parseJson(text).value;
}
