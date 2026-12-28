/* الأتمتة — تكامل Gmail (إرسال / قراءة / بحث)
 بيستخدم Gmail API بتوكن Google من ctx.secrets (افتراضيًا googleToken).
 المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

function statusHint(status) {
 if (status === 401) return 'توكن Google مش صالح أو انتهى — جدّده من إعدادات المنصة.';
 if (status === 403) return 'التوكن مش معاه صلاحية على Gmail — راجع صلاحيات Google.';
 if (status === 429) return 'تجاوزت حد طلبات Gmail — جرّب بعد شوية.';
 return null;
}

function apiError(res, body, secrets, prefix) {
 var hint = statusHint(res.status);
 var msg = (body && body.error && body.error.message) || String(res.text || '').slice(0, 200) || ('HTTP ' + res.status);
 return fail(scrub((prefix || 'Gmail') + ' رفض الطلب: ' + msg + (hint ? ' — ' + hint : ''), secrets), { status: res.status });
}

function b64(s) {
 var str = String(s == null ? '' : s);
 if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(str)));
 return Buffer.from(str, 'utf8').toString('base64');
}

function b64url(s) {
 return b64(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeB64(data) {
 var s = String(data == null ? '' : data).replace(/-/g, '+').replace(/_/g, '/');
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

function stripHtml(html) {
 return String(html || '')
 .replace(/<style[\s\S]*?<\/style>/gi, ' ')
 .replace(/<script[\s\S]*?<\/script>/gi, ' ')
 .replace(/<br\s*\/?>/gi, '\n')
 .replace(/<\/p>/gi, '\n')
 .replace(/<[^>]+>/g, ' ')
 .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
 .replace(/[ \t]+/g, ' ')
 .replace(/\n{3,}/g, '\n\n')
 .trim();
}

function collectParts(part, acc) {
 if (!part) return acc;
 var mime = String(part.mimeType || '').toLowerCase();
 var data = part.body && part.body.data;
 if (data) {
 if (mime === 'text/plain') acc.plain += decodeB64(data);
 else if (mime === 'text/html') acc.html += decodeB64(data);
 else if (!mime) acc.plain += decodeB64(data);
 }
 var parts = part.parts || [];
 for (var i = 0; i < parts.length; i++) collectParts(parts[i], acc);
 return acc;
}

function headerMap(payload) {
 var map = {};
 var hs = (payload && payload.headers) || [];
 for (var i = 0; i < hs.length; i++) {
 var h = hs[i] || {};
 map[String(h.name || '').toLowerCase()] = h.value;
 }
 return map;
}

var node = {
 id: 'gmail-box',
 group: 'تواصل',
 name: 'Gmail — رسائل',
 icon: '✉️',
 color: '#ea4335',
 description: 'يبعت إيميل من Gmail، يقرأ آخر الرسائل، أو يبحث في الصندوق.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'send',
 options: [
 { value: 'send', label: 'إرسال رسالة' },
 { value: 'list', label: 'قراءة آخر الرسائل' },
 { value: 'search', label: 'بحث' }
 ] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken',
 help: 'توكن Google اللي بيبدأ بـ ya29. — بيتحفظ في إعدادات المنصة.' },
 { key: 'to', label: 'المستلم', type: 'text', required: true, default: '', placeholder: 'name@example.com',
 showIf: { field: 'mode', equals: 'send' } },
 { key: 'cc', label: 'نسخة (CC)', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'send' } },
 { key: 'subject', label: 'الموضوع', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'send' } },
 { key: 'body', label: 'النص', type: 'code', required: true, default: '{{input}}',
 showIf: { field: 'mode', equals: 'send' }, help: 'تقدر تستخدم {{input.field}}.' },
 { key: 'html', label: 'النص HTML', type: 'boolean', required: false, default: false,
 showIf: { field: 'mode', equals: 'send' } },
 { key: 'query', label: 'جملة البحث', type: 'text', required: true, default: '',
 placeholder: 'from:someone@example.com newer_than:7d', showIf: { field: 'mode', equals: 'search' },
 help: 'نفس صيغة بحث Gmail.' },
 { key: 'maxResults', label: 'أقصى عدد رسائل', type: 'number', required: false, default: 5,
 showIf: { field: 'mode', in: ['list', 'search'] }, help: 'من 1 لـ 20.' },
 { key: 'maxChars', label: 'أقصى طول لنص الرسالة', type: 'number', required: false, default: 1500,
 showIf: { field: 'mode', in: ['list', 'search'] } }
 ],

 subtitle: function (p) {
 if (!p) return 'رسائل';
 if (p.mode === 'send') return (p.subject || 'إيميل') + (p.to ? ' → ' + p.to : '');
 if (p.mode === 'search') return 'بحث: ' + String(p.query || '').slice(0, 30);
 return 'آخر ' + (p.maxResults || 5) + ' رسالة';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'googleToken';
 var token = secrets[keyName] || secrets.googleToken || '';
 if (!token) return fail('مفتاح Google مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var auth = { Authorization: 'Bearer ' + token };
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var mode = p.mode || 'send';
 var timeoutMs = 30000;

 if (mode === 'send') {
 var to = template(p.to, scope).trim();
 if (!to || to.indexOf('@') === -1) return fail('المستلم مطلوب وبريد صحيح');
 var subject = template(p.subject, scope);
 var bodyText = template(p.body, scope);
 var cc = template(p.cc || '', scope).trim();
 var from = (ctx.settings && ctx.settings.email) || '';

 var headers = [
 'To: ' + to,
 cc ? 'Cc: ' + cc : null,
 from ? 'From: ' + from : null,
 'Subject: =?UTF-8?B?' + b64(subject) + '?=',
 'MIME-Version: 1.0',
 'Content-Type: ' + (p.html ? 'text/html' : 'text/plain') + '; charset="UTF-8"',
 'Content-Transfer-Encoding: base64'
 ].filter(Boolean).join('\r\n');
 var mime = headers + '\r\n\r\n' + b64(bodyText);

 var sendRes = await httpCall(ctx, { url: BASE + '/messages/send', method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
 body: JSON.stringify({ raw: b64url(mime) }), timeoutMs: timeoutMs });
 if (sendRes.error) return fail(scrub(sendRes.error, secrets));
 var sendBody = parseJson(sendRes.text).value;
 if (!sendRes.ok) return apiError(sendRes, sendBody, secrets, 'Gmail');
 return ok({ mode: 'send', sent: true, messageId: (sendBody && sendBody.id) || null,
 threadId: (sendBody && sendBody.threadId) || null, to: to, subject: subject, keyMasked: maskSecret(token) });
 }

 /* قراءة / بحث */
 var max = Math.min(20, Math.max(1, Number(p.maxResults) || 5));
 var maxChars = Math.max(0, Number(p.maxChars) || 1500);
 var q = mode === 'search' ? template(p.query, scope).trim() : '';
 if (mode === 'search' && !q) return fail('اكتب جملة البحث الأول');

 var listUrl = BASE + '/messages?maxResults=' + max;
 if (q) listUrl += '&q=' + encodeURIComponent(q);
 var listRes = await httpCall(ctx, { url: listUrl, method: 'GET', headers: auth, timeoutMs: timeoutMs });
 if (listRes.error) return fail(scrub(listRes.error, secrets));
 var listBody = parseJson(listRes.text).value;
 if (!listRes.ok) return apiError(listRes, listBody, secrets, 'Gmail');

 var stubs = (listBody && listBody.messages) || [];
 var messages = [];
 for (var i = 0; i < stubs.length; i++) {
 var mid = stubs[i] && stubs[i].id;
 if (!mid) continue;
 var dres = await httpCall(ctx, { url: BASE + '/messages/' + encodeURIComponent(mid) + '?format=full',
 method: 'GET', headers: auth, timeoutMs: timeoutMs });
 if (dres.error) { messages.push({ id: mid, error: scrub(dres.error, secrets) }); continue; }
 var dbody = parseJson(dres.text).value;
 if (!dres.ok) { messages.push({ id: mid, error: 'مش قادر أقرأ الرسالة' }); continue; }
 var payload = (dbody && dbody.payload) || {};
 var hmap = headerMap(payload);
 var acc = collectParts(payload, { plain: '', html: '' });
 var text = acc.plain || stripHtml(acc.html);
 if (maxChars && text.length > maxChars) text = text.slice(0, maxChars) + '…';
 messages.push({
 id: mid,
 threadId: (dbody && dbody.threadId) || (stubs[i] && stubs[i].threadId) || null,
 from: hmap.from || '',
 to: hmap.to || '',
 subject: hmap.subject || '',
 date: hmap.date || '',
 labels: (dbody && dbody.labelIds) || [],
 snippet: (dbody && dbody.snippet) || '',
 body: text
 });
 }

 return ok({ mode: mode, query: q || null, count: messages.length,
 resultSizeEstimate: (listBody && listBody.resultSizeEstimate) || null, messages: messages });
 }
};

export default node;
