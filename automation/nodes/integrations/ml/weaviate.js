/* الأتمتة — Weaviate: كائنات وبحث دلالي
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function wvHint(status, body) {
 var msg = (body && (body.error && (body.error.message || body.error[0] && body.error[0].message)) || body.message) || '';
 if (typeof msg === 'object') { try { msg = JSON.stringify(msg); } catch (e) { msg = ''; } }
 if (status === 401 || status === 403) return 'مفتاح Weaviate مرفوض — راجع المفتاح في إعدادات اللوحة.';
 if (status === 404) return 'المجموعة (class) أو الكائن مش موجود — راجع الاسم.';
 if (status === 422) return 'Weaviate رفض البيانات: ' + String(msg).slice(0, 200);
 if (status === 429) return 'تجاوزت حد طلبات Weaviate — استنى شوية.';
 return msg ? ('Weaviate: ' + String(msg).slice(0, 240)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Weaviate من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

function esc(s) { return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/"/g, '\\"'); }

var node = {
 id: 'weaviate',
 group: 'ذكاء اصطناعي',
 name: 'Weaviate — بحث دلالي',
 icon: '🧩',
 color: '#61b749',
 description: 'يضيف كائنات ويبحث دلاليًا (nearText) ويحذف كائنات من Weaviate.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: false,
 fields: [
 { key: 'url', label: 'رابط الكلاستر', type: 'text', required: true, default: '',
 placeholder: 'https://my-cluster.weaviate.cloud' },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'weaviateKey',
 help: 'API key — سيبه فاضي في النسخة المحلية اللي مش محتاجة مفتاح.' },
 { key: 'className', label: 'اسم المجموعة (class)', type: 'text', required: true, default: 'Document' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'nearText',
 options: [
 { value: 'nearText', label: 'بحث بالمعنى' },
 { value: 'graphql', label: 'استعلام GraphQL حر' },
 { value: 'create', label: 'إضافة كائن' },
 { value: 'delete', label: 'حذف كائن' },
 { value: 'schema', label: 'قراءة المخطط' }
 ] },
 { key: 'query', label: 'نص البحث', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'nearText' } },
 { key: 'properties', label: 'الحقول', type: 'code', required: true, default: '{"title":"","content":""}', showIf: { field: 'mode', equals: 'create' }, help: 'JSON' },
 { key: 'vector', label: 'المتجه (اختياري)', type: 'code', required: false, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'graphql', label: 'استعلام GraphQL', type: 'code', required: true, default: '', showIf: { field: 'mode', equals: 'graphql' } },
 { key: 'objectId', label: 'معرّف الكائن (UUID)', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'delete' } },
 { key: 'limit', label: 'عدد النتائج', type: 'number', required: false, default: 5, showIf: { field: 'mode', equals: 'nearText' } },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Weaviate';
 return (p.className || 'Document') + ' · ' + String(p.mode || '');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var base = template(p.url, scope).trim().replace(/\/+$/, '');
 if (!/^https?:\/\//i.test(base)) return fail('رابط الكلاستر غلط — لازم يبدأ بـ https://');
 var key = secrets[p.keyName || 'weaviateKey'] || '';
 var headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
 if (key) headers.Authorization = 'Bearer ' + key;

 var cls = template(p.className, scope).trim();
 if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(cls)) return fail('اسم المجموعة غير صالح (حروف إنجليزي وأرقام و_)');
 var mode = p.mode || 'nearText';
 var url = base, method = 'POST', body;

 if (mode === 'nearText') {
 var q = template(p.query, scope).trim();
 if (!q) return fail('نص البحث فاضي');
 url += '/v1/graphql';
 body = JSON.stringify({ query: '{ Get { ' + cls + '(nearText: { concepts: ["' + esc(q) + '"] }, limit: '
 + Math.min(Math.max(Number(p.limit) || 5, 1), 100) + ') { _additional { id distance } } } }' });
 } else if (mode === 'graphql') {
 var gq = template(p.graphql, scope).trim();
 if (!gq) return fail('استعلام GraphQL فاضي');
 url += '/v1/graphql';
 body = JSON.stringify({ query: gq });
 } else if (mode === 'create') {
 var props = parseJson(template(p.properties, scope) || '{}');
 if (!props.ok) return fail('الحقول لازم تكون JSON صالح: ' + props.error);
 url += '/v1/objects';
 var obj = { class: cls, properties: props.value || {} };
 var vec = parseJson(template(p.vector, scope) || '');
 if (vec.ok && Array.isArray(vec.value) && vec.value.length) obj.vector = vec.value.map(Number);
 body = JSON.stringify(obj);
 } else if (mode === 'delete') {
 var oid = template(p.objectId, scope).trim();
 if (!oid) return fail('معرّف الكائن (UUID) مطلوب');
 url += '/v1/objects/' + encodeURIComponent(cls) + '/' + encodeURIComponent(oid);
 method = 'DELETE';
 } else if (mode === 'schema') {
 url += '/v1/schema';
 method = 'GET';
 } else return fail('عملية غير معروفة: ' + mode);

 var res = await httpCall(ctx, { url: url, method: method, headers: headers, body: body, timeoutMs: Number(p.timeoutMs) || 30000 });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok || (data && data.errors)) {
 var hint = wvHint(res.status, data) || (data && data.errors && data.errors[0] && data.errors[0].message);
 return fail(scrub('Weaviate رفض الطلب: ' + (hint || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 if (mode === 'nearText' || mode === 'graphql') {
 var result = (data && data.data) || {};
 var rows = [];
 var g = result.Get || {};
 Object.keys(g).forEach(function (k) { if (Array.isArray(g[k])) rows = rows.concat(g[k]); });
 return ok({ count: rows.length, results: rows, className: cls, keyMasked: key ? maskSecret(key) : null });
 }
 if (mode === 'create') return ok({ id: (data && data.id) || null, className: cls, created: true, keyMasked: key ? maskSecret(key) : null });
 if (mode === 'delete') return ok({ deleted: true, id: template(p.objectId, scope).trim(), className: cls });
 var classes = (data && data.classes) || [];
 return ok({ count: classes.length, classes: classes.map(function (c) { return { name: c.class, properties: (c.properties || []).map(function (x) { return x.name; }) }; }) });
 }
};

export default node;
