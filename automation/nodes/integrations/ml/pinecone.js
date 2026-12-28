/* الأتمتة — Pinecone: قاعدة متجهات (upsert / query / delete / stats)
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function pcHint(status, body) {
 var msg = (body && (body.message || body.error)) || '';
 if (typeof msg === 'object') { try { msg = msg.message || JSON.stringify(msg); } catch (e) { msg = ''; } }
 if (status === 401) return 'مفتاح Pinecone غلط أو انتهى — راجع المفتاح في إعدادات المنصة.';
 if (status === 403) return 'المفتاح مش معاه صلاحية على الفهرس ده.';
 if (status === 404) return 'الفهرس مش موجود — راجع رابط الفهرس (host).';
 if (status === 400 && /dimension/i.test(msg)) return 'أبعاد المتجه مش مطابقة لأبعاد الفهرس — راجع موديل الـ embeddings.';
 if (status === 429) return 'تجاوزت حد طلبات Pinecone — استنى شوية.';
 return msg ? ('Pinecone: ' + String(msg).slice(0, 240)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Pinecone من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'pinecone',
 group: 'ذكاء اصطناعي',
 name: 'Pinecone — قاعدة متجهات',
 icon: '🌲',
 color: '#1c17ff',
 description: 'يخزّن متجهات ويبحث بأقرب جيران ويحذفها من فهرس Pinecone.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'host', label: 'رابط الفهرس (host)', type: 'text', required: true, default: '',
 placeholder: 'https://my-index-xxxx.svc.aped-4627-b74a.pinecone.io',
 help: 'من صفحة الفهرس في لوحة Pinecone.' },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'pineconeKey' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'query',
 options: [
 { value: 'query', label: 'بحث بأقرب متجه' },
 { value: 'upsert', label: 'تخزين متجهات' },
 { value: 'delete', label: 'حذف متجهات' },
 { value: 'stats', label: 'إحصاءات الفهرس' }
 ] },
 { key: 'vector', label: 'المتجه', type: 'code', required: true, default: '[0.1, 0.2, 0.3]',
 showIf: { field: 'mode', equals: 'query' }, help: 'مصفوفة أرقام — تقدر تستخدم {{input.vector}}.' },
 { key: 'vectors', label: 'المتجهات', type: 'code', required: true, default: '[{"id":"1","values":[0.1,0.2],"metadata":{}}]',
 showIf: { field: 'mode', equals: 'upsert' }, help: 'مصفوفة من {id, values, metadata}.' },
 { key: 'ids', label: 'المعرّفات المحذوفة', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'delete' }, help: 'مفصولة بفواصل.' },
 { key: 'topK', label: 'عدد النتائج', type: 'number', required: false, default: 5, showIf: { field: 'mode', equals: 'query' } },
 { key: 'namespace', label: 'الـ namespace', type: 'text', required: false, default: '' },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Pinecone';
 if (p.mode === 'query') return 'بحث topK ' + (p.topK || 5);
 if (p.mode === 'upsert') return 'تخزين متجهات';
 if (p.mode === 'delete') return 'حذف متجهات';
 return 'إحصاءات';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'pineconeKey';
 var key = secrets[keyName] || '';
 if (!key) return fail('مفتاح Pinecone مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var host = template(p.host, scope).trim().replace(/\/+$/, '');
 if (!/^https?:\/\//i.test(host)) return fail('رابط الفهرس غلط — لازم يبدأ بـ https://');

 var mode = p.mode || 'query';
 var url = host, method = 'POST', body;
 var ns = template(p.namespace, scope).trim();

 if (mode === 'query') {
 var v = parseJson(template(p.vector, scope) || '[]');
 if (!v.ok || !Array.isArray(v.value) || !v.value.length) return fail('المتجه لازم يكون مصفوفة أرقام — تقدر تجيبه من عقدة الـ embeddings');
 url += '/query';
 body = JSON.stringify({ vector: v.value.map(Number), topK: Math.min(Math.max(Number(p.topK) || 5, 1), 100),
 includeMetadata: true, includeValues: false, namespace: ns || undefined });
 } else if (mode === 'upsert') {
 var vs = parseJson(template(p.vectors, scope) || '[]');
 if (!vs.ok || !Array.isArray(vs.value) || !vs.value.length) return fail('المتجهات لازم تكون مصفوفة من {id, values}');
 var bad = null;
 vs.value.forEach(function (x) {
 if (!x || !x.id || !Array.isArray(x.values)) bad = 'كل عنصر لازم يكون فيه id و values';
 });
 if (bad) return fail(bad);
 url += '/vectors/upsert';
 body = JSON.stringify({ vectors: vs.value, namespace: ns || undefined });
 } else if (mode === 'delete') {
 var ids = String(template(p.ids, scope) || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
 if (!ids.length) return fail('اكتب معرّف واحد على الأقل للحذف');
 url += '/vectors/delete';
 body = JSON.stringify({ ids: ids, namespace: ns || undefined });
 } else if (mode === 'stats') {
 url += '/describe_index_stats';
 body = JSON.stringify({});
 } else return fail('عملية غير معروفة: ' + mode);

 var res = await httpCall(ctx, { url: url, method: method, timeoutMs: Number(p.timeoutMs) || 30000,
 headers: { 'Api-Key': key, 'Content-Type': 'application/json', Accept: 'application/json' }, body: body });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('Pinecone رفض الطلب: ' + (pcHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 if (mode === 'query') {
 var matches = (data && data.matches) || [];
 return ok({ count: matches.length, matches: matches.map(function (m) {
 return { id: m.id, score: m.score, metadata: m.metadata || null };
 }), namespace: data.namespace || ns || null, keyMasked: maskSecret(key) });
 }
 if (mode === 'upsert') return ok({ upserted: data.upsertedCount != null ? data.upsertedCount : null, keyMasked: maskSecret(key) });
 if (mode === 'delete') return ok({ deleted: true, ids: String(template(p.ids, scope) || '').split(',').length, keyMasked: maskSecret(key) });
 return ok({ totalVectors: (data && data.totalVectorCount) || 0, dimensions: (data && data.dimension) || null,
 namespaces: (data && data.namespaces) || {}, keyMasked: maskSecret(key) });
 }
};

export default node;
