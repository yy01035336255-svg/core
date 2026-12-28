/* الأتمتة — تكامل Notion (صفحة جديدة / صف في قاعدة بيانات)
 التوكن من ctx.secrets (افتراضيًا notionToken) وعمره ما يظهر في أي ناتج.
 محتاج إن الصفحة/القاعدة تكون متشاركة مع التكامل (Share من Notion).
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var API = 'https://api.notion.com/v1/pages';
var VERSION = '2022-06-28';

function notionError(res, body, secrets) {
 var msg = (body && (body.message || (body.error && body.code))) || String(res.text || '').slice(0, 200) || ('HTTP ' + res.status);
 if (res.status === 401) msg = 'التوكن غلط أو انتهى — راجع مفتاح Notion في إعدادات المنصة';
 else if (res.status === 404) msg = 'الصفحة أو قاعدة البيانات مش موجودة أو مش متشاركة مع التكامل — اعمل Share من Notion';
 else if (res.status === 403) msg = 'التكامل مش معاه صلاحية على الصفحة دي';
 else if (res.status === 400) msg = msg + ' — راجع أسماء الأعمدة وأنواعها';
 return fail(scrub('Notion رفض الطلب: ' + msg, secrets), { status: res.status });
}

/* keyvalue -> [{key, value}] */
function pairs(v) {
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
 if (k == null || String(k).trim() === '') return;
 out.push({ key: String(k).trim(), value: row.value });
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
 if (typeof v === 'object') {
 Object.keys(v).forEach(function (k) { out.push({ key: k, value: v[k] }); });
 }
 return out;
}

function richText(s) {
 var text = String(s == null ? '' : s);
 if (!text) return [];
 return text.split('\n').slice(0, 100).map(function (line) {
 return { type: 'text', text: { content: line.slice(0, 2000) } };
 });
}

function propValue(value) {
 var s = value == null ? '' : value;
 var t = String(s).trim();
 var m = t.match(/^(title|text|rich_text|number|select|status|date|url|email|phone|phone_number|checkbox|multi_select)\s*:\s*([\s\S]*)$/i);
 if (m) {
 var type = m[1].toLowerCase();
 var v = m[2].trim();
 if (type === 'number') return { number: v === '' ? null : Number(v) };
 if (type === 'select') return { select: v ? { name: v } : null };
 if (type === 'status') return { status: v ? { name: v } : null };
 if (type === 'multi_select') return { multi_select: v ? v.split(',').map(function (x) { return { name: x.trim() }; }).filter(function (o) { return o.name; }) : [] };
 if (type === 'date') return { date: v ? { start: v } : null };
 if (type === 'url') return { url: v || null };
 if (type === 'email') return { email: v || null };
 if (type === 'phone' || type === 'phone_number') return { phone_number: v || null };
 if (type === 'checkbox') return { checkbox: /^(true|1|yes|نعم)$/i.test(v) };
 return { rich_text: richText(v) };
 }
 if (t === '') return { rich_text: [] };
 if (/^(true|false|نعم|لا)$/i.test(t)) return { checkbox: /^(true|نعم)$/i.test(t) };
 if (/^-?\d+(\.\d+)?$/.test(t)) return { number: Number(t) };
 if (/^https?:\/\//i.test(t)) return { url: t };
 if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return { date: { start: t } };
 if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return { email: t };
 return { rich_text: [{ type: 'text', text: { content: t.slice(0, 2000) } }] };
}

var node = {
 id: 'notion',
 group: 'بيانات',
 name: 'نوشن',
 icon: '📓',
 color: '#111827',
 description: 'ينشئ صفحة في Notion أو يضيف صف في قاعدة بيانات.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'page',
 options: [{ value: 'page', label: 'صفحة جديدة' }, { value: 'row', label: 'صف في قاعدة بيانات' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'notionToken',
 help: 'مفتاح التكامل من Notion (secret_... أو ntn_...).' },
 { key: 'parentPageId', label: 'معرّف الصفحة الأب', type: 'text', required: true, default: '',
 placeholder: '32 حرف من رابط الصفحة', showIf: { field: 'mode', equals: 'page' },
 help: 'آخر جزء من رابط الصفحة. الصفحة لازم تكون متشاركة مع التكامل.' },
 { key: 'databaseId', label: 'معرّف قاعدة البيانات', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'row' }, help: 'من رابط الداتابيز (قبل ?v=).' },
 { key: 'title', label: 'العنوان', type: 'text', required: true, default: '', help: 'تقدر تستخدم {{input.field}}.' },
 { key: 'text', label: 'محتوى الصفحة', type: 'code', required: false, default: '{{input}}',
 showIf: { field: 'mode', equals: 'page' }, help: 'كل سطر بيبقى فقرة.' },
 { key: 'titleProp', label: 'اسم عمود العنوان', type: 'text', required: false, default: 'Name',
 showIf: { field: 'mode', equals: 'row' }, help: 'اسم عمود العنوان في الجدول (غالبًا Name أو الاسم).' },
 { key: 'props', label: 'الأعمدة والقيم', type: 'keyvalue', required: false, default: '',
 showIf: { field: 'mode', equals: 'row' }, help: 'اسم العمود = القيمة. لو العمود نوعه خاص، اكتب select:Done أو number:5 أو date:2026-01-01.' },
 { key: 'icon', label: 'أيقونة (إيموجي)', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'page' } }
 ],

 subtitle: function (p) {
 if (!p) return 'نوشن';
 return p.mode === 'row' ? 'صف في قاعدة بيانات' : 'صفحة جديدة';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'notionToken';
 var token = secrets[keyName] || secrets.notionToken || '';
 if (!token) return fail('مفتاح Notion مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var title = template(p.title, scope).trim();
 if (!title) return fail('العنوان مطلوب');

 var mode = p.mode || 'page';
 var body;

 if (mode === 'page') {
 var parentId = template(p.parentPageId, scope).trim();
 if (!parentId) return fail('معرّف الصفحة الأب مطلوب');
 var text = template(p.text || '', scope);
 var blocks = String(text || '').split('\n').filter(function (l) { return l.trim() !== ''; }).slice(0, 100)
 .map(function (line) {
 return { object: 'block', type: 'paragraph', paragraph: { rich_text: richText(line.slice(0, 2000)) } };
 });
 body = {
 parent: { page_id: parentId },
 properties: { title: { title: [{ type: 'text', text: { content: title.slice(0, 2000) } }] } }
 };
 if (blocks.length) body.children = blocks;
 var icon = template(p.icon || '', scope).trim();
 if (icon) body.icon = { type: 'emoji', emoji: icon };
 } else {
 var dbId = template(p.databaseId, scope).trim();
 if (!dbId) return fail('معرّف قاعدة البيانات مطلوب');
 var props = {};
 var list = pairs(p.props);
 for (var i = 0; i < list.length; i++) {
 props[list[i].key] = propValue(template(String(list[i].value == null ? '' : list[i].value), scope));
 }
 var tp = String(p.titleProp || 'Name').trim();
 props[tp] = { title: [{ type: 'text', text: { content: title.slice(0, 2000) } }] };
 body = { parent: { database_id: dbId }, properties: props };
 }

 var res = await httpCall(ctx, { url: API, method: 'POST',
 headers: { Authorization: 'Bearer ' + token, 'Notion-Version': VERSION, 'Content-Type': 'application/json' },
 body: JSON.stringify(body), timeoutMs: 30000 });
 if (res.error) {
 var err = scrub(res.error, secrets);
 if (/failed to fetch|networkerror|load failed/i.test(err)) {
 err = 'مش قادر أوصل لـ Notion من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return fail(err);
 }
 var out = parseJson(res.text).value;
 if (!res.ok) return notionError(res, out, secrets);

 return ok({ mode: mode, created: true, pageId: (out && out.id) || null,
 url: (out && out.url) || null, title: title, keyMasked: maskSecret(token) });
 }
};

export default node;
