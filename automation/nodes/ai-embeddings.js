/* الأتمتة — Embeddings (تحويل نص لمتجه)
   بياخد نص ويرجّع متجه أرقام، ويقدر يقارنه بنص تاني (تشابه).
   مخرج: {ok, data, error} — data = {vector, dimensions, similarity?} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from './_util.js';

var node = {
  id: 'ai-embeddings',
  group: 'ذكاء اصطناعي',
  name: 'Embeddings',
  icon: '🔎',
  color: '#7e22ce',
  description: 'يحوّل نص لمتجه أرقام للمقارنة والبحث، وبيقدر يحسب التشابه بين نصين.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'المتجه' }],
  requiresKey: true,
  fields: [
    { key: 'provider', label: 'المزود', type: 'select', required: true, default: 'openai',
      options: [{ value: 'openai', label: 'OpenAI' }, { value: 'gemini', label: 'Google Gemini' },
                { value: 'custom', label: 'مخصص (OpenAI-compatible)' }] },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'openaiKey' },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'text-embedding-3-small' },
    { key: 'endpoint', label: 'عنوان الـ API', type: 'text', required: false, default: '',
      showIf: { field: 'provider', equals: 'custom' } },
    { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' },
    { key: 'compareTo', label: 'نص للمقارنة', type: 'code', required: false, default: '',
      help: 'اختياري — لو موجود، العقدة بتحسب التشابه بين النصين (0 لـ 1).' }
  ],

  subtitle: function (p) { return (p && p.model) || 'embeddings'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'openaiKey'] || secrets.openaiKey || secrets.aiKey || '';
    if (!key) return fail('مفتاح الموديل غير مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + (p.keyName || 'openaiKey') + ')');

    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var text = template(p.text, scope);
    if (!String(text || '').trim()) return fail('النص فاضي');

    var v1 = await embed(ctx, p, key, text);
    if (v1.error) return fail(scrub(v1.error, secrets));

    var data = { vector: v1.vector, dimensions: v1.vector.length, model: v1.model, keyMasked: maskSecret(key) };
    if (p.compareTo) {
      var other = template(p.compareTo, scope);
      var v2 = await embed(ctx, p, key, other);
      if (v2.error) return fail(scrub(v2.error, secrets));
      data.similarity = cosine(v1.vector, v2.vector);
    }
    return ok(data);
  }
};

async function embed(ctx, p, key, text) {
  var provider = p.provider || 'openai';
  var model = String(p.model || 'text-embedding-3-small');
  var req;
  if (provider === 'gemini') {
    req = { url: 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':embedContent',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ content: { parts: [{ text: String(text) }] } }) };
  } else {
    var endpoint = provider === 'custom' ? String(p.endpoint || '') : 'https://api.openai.com/v1/embeddings';
    if (!endpoint) return { error: 'عنوان الـ API مطلوب للمزود المخصص' };
    req = { url: endpoint, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ model: model, input: String(text) }) };
  }
  var res = await httpCall(ctx, { url: req.url, method: 'POST', headers: req.headers, body: req.body, timeoutMs: 30000 });
  if (res.error) return { error: res.error };
  var out = parseJson(res.text).value;
  if (!res.ok) return { error: 'الموديل رفض الطلب: ' + (((out && out.error && out.error.message) || (out && out.error && out.error.type) || ('HTTP ' + res.status))) };
  var vector = provider === 'gemini'
    ? (out && out.embedding && out.embedding.values)
    : (out && out.data && out.data[0] && out.data[0].embedding);
  if (!Array.isArray(vector)) return { error: 'رد المتجه غير مفهوم' };
  return { vector: vector, model: (out && out.model) || model };
}

function cosine(a, b) {
  var n = Math.min(a.length, b.length), dot = 0, na = 0, nb = 0;
  for (var i = 0; i < n; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  if (!na || !nb) return 0;
  return Math.round((dot / (Math.sqrt(na) * Math.sqrt(nb))) * 10000) / 10000;
}

export default node;
