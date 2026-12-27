/* الأتمتة — عقدة ٢: طلب HTTP
   GET / POST / PUT / DELETE / PATCH مع headers و body، وقراءة JSON من الرد.
   مخرج: {ok, data, error} — data = {status, ok, headers, json, text, body} */
import { ok, fail, template, httpCall, parseJson, headerGet, get, isObj, maskSecret } from './_util.js';

var SENSITIVE = /authorization|api[-_]?key|token|secret|cookie|password/i;

var node = {
  id: 'http',
  group: 'action',
  name: 'طلب HTTP',
  icon: '🌐',
  color: '#3b82f6',
  description: 'يبعت طلب لخدمة خارجية ويرجّع الرد (JSON أو نص).',
  inputs: 1,
  outputs: [{ id: 'main', label: 'الرد' }],
  fields: [
    { key: 'method', label: 'نوع الطلب', type: 'select', required: true, default: 'GET',
      options: [{ value: 'GET', label: 'GET' }, { value: 'POST', label: 'POST' }, { value: 'PUT', label: 'PUT' },
                { value: 'DELETE', label: 'DELETE' }, { value: 'PATCH', label: 'PATCH' }] },
    { key: 'url', label: 'الرابط', type: 'text', required: true, placeholder: 'https://api.example.com/v1/items',
      help: 'تقدر تستخدم {{input.field}} جوه الرابط.' },
    { key: 'headers', label: 'الهيدرز', type: 'keyvalue', required: false, default: [],
      help: 'مثال: Authorization = Bearer ...' },
    { key: 'query', label: 'باراميترات الرابط', type: 'keyvalue', required: false, default: [] },
    { key: 'bodyType', label: 'نوع الجسم', type: 'select', required: false, default: 'none',
      options: [{ value: 'none', label: 'بدون' }, { value: 'json', label: 'JSON' },
                { value: 'text', label: 'نص' }, { value: 'form', label: 'نموذج (form)' }] },
    { key: 'body', label: 'الجسم', type: 'code', required: false, default: '',
      placeholder: '{"name":"{{input.name}}"}', showIf: { field: 'bodyType', in: ['json', 'text', 'form'] } },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 },
    { key: 'failOnError', label: 'يفشل لو الرد فيه خطأ', type: 'boolean', required: false, default: true },
    { key: 'responsePath', label: 'استخراج حقل من الرد', type: 'text', required: false, default: '',
      placeholder: 'data.items', help: 'اختياري — يرجّع الحقل ده بس في data.result.' }
  ],

  subtitle: function (p) {
    return (p && p.method ? p.method : 'GET') + ' ' + String((p && p.url) || '').replace(/^https?:\/\//, '').slice(0, 40);
  },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var scope = { input: ctx.input, params: p, vars: ctx.vars || {} };
    var url = template(p.url, scope);
    if (!url) return fail('الرابط مطلوب');
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;

    var qs = toPairs(p.query, scope);
    if (qs.length) {
      var sep = url.indexOf('?') === -1 ? '?' : '&';
      url += sep + qs.map(function (kv) { return encodeURIComponent(kv[0]) + '=' + encodeURIComponent(kv[1]); }).join('&');
    }

    var headers = {};
    toPairs(p.headers, scope).forEach(function (kv) { if (kv[0]) headers[kv[0]] = kv[1]; });

    var bodyType = p.bodyType || 'none';
    var body;
    if (bodyType === 'json') {
      var raw = template(p.body, scope);
      var parsed = parseJson(raw);
      if (!parsed.ok) return fail('جسم JSON غير صالح: ' + parsed.error);
      body = JSON.stringify(parsed.value);
      if (!headerGet(headers, 'content-type')) headers['Content-Type'] = 'application/json';
    } else if (bodyType === 'form') {
      body = new URLSearchParams(toPairs(p.body, scope)).toString();
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
    } else if (bodyType === 'text') {
      body = template(p.body, scope);
      if (!headerGet(headers, 'content-type')) headers['Content-Type'] = 'text/plain; charset=utf-8';
    }

    var res = await httpCall(ctx, { url: url, method: String(p.method || 'GET').toUpperCase(), headers: headers, body: body, timeoutMs: p.timeoutMs });
    if (res.error) return fail(res.error, { url: url });

    var ctype = headerGet(res.headers, 'content-type');
    var parsedBody = null;
    if (/json/i.test(ctype) || /^\s*[\[{]/.test(res.text || '')) parsedBody = parseJson(res.text).value;

    var safeHeaders = {};
    Object.keys(headers || {}).forEach(function (k) { safeHeaders[k] = SENSITIVE.test(k) ? maskSecret(headers[k]) : headers[k]; });

    var data = {
      status: res.status,
      ok: !!res.ok,
      url: url,
      requestHeaders: safeHeaders,
      contentType: ctype,
      json: parsedBody,
      text: res.text,
      body: parsedBody === null ? res.text : parsedBody
    };
    if (p.responsePath) data.result = get(parsedBody === null ? res.text : parsedBody, p.responsePath, null);

    if (!res.ok && p.failOnError !== false) {
      return fail('HTTP ' + res.status + (res.statusText ? ' ' + res.statusText : ''), data);
    }
    return ok(data);
  }
};

/* keyvalue ممكن ييجي [{key,value}] أو {k:v} أو "k=v" لكل سطر */
function toPairs(v, scope) {
  if (!v) return [];
  if (isObj(v)) {
    if (Array.isArray(v.items)) return toPairs(v.items, scope);
    return Object.keys(v).map(function (k) { return [k, template(v[k], scope)]; });
  }
  if (Array.isArray(v)) {
    return v.map(function (row) {
      if (Array.isArray(row)) return [template(row[0], scope), template(row[1], scope)];
      if (isObj(row)) return [template(row.key || row.name, scope), template(row.value, scope)];
      var s = String(row); var i = s.indexOf('=');
      return i === -1 ? [s.trim(), ''] : [s.slice(0, i).trim(), s.slice(i + 1).trim()];
    }).filter(function (kv) { return kv[0]; });
  }
  return String(v).split('\n').map(function (line) {
    var i = line.indexOf('=');
    return i === -1 ? [line.trim(), ''] : [line.slice(0, i).trim(), line.slice(i + 1).trim()];
  }).filter(function (kv) { return kv[0]; });
}

export default node;
