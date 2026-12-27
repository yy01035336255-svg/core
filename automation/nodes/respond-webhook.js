/* الأتمتة — Respond to Webhook (رد على الويب هوك)
   بيحدد الرد اللي المحرك يرجّعه لصاحب الطلب.
   مخرج: {ok, data, error} — data = {response: {status, headers, body}} */
import { ok, fail, template, parseJson } from './_util.js';

var node = {
  id: 'respond-webhook',
  group: 'أساسي',
  name: 'رد على الويب هوك',
  icon: '↩️',
  color: '#0284c7',
  description: 'يحدد الرد (الحالة والجسم) اللي يترجع للي نادى الويب هوك.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }],
  fields: [
    { key: 'status', label: 'كود الحالة', type: 'number', required: true, default: 200 },
    { key: 'bodyType', label: 'نوع الرد', type: 'select', required: true, default: 'json',
      options: [{ value: 'json', label: 'JSON' }, { value: 'text', label: 'نص' }] },
    { key: 'body', label: 'الرد', type: 'code', required: false, default: '{{input}}' },
    { key: 'headers', label: 'هيدرز إضافية', type: 'keyvalue', required: false, default: [] }
  ],

  subtitle: function (p) { return 'HTTP ' + ((p && p.status) || 200); },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var raw = template(p.body == null ? '{{input}}' : p.body, scope);
    var body = raw;
    if ((p.bodyType || 'json') === 'json') {
      var parsed = parseJson(raw);
      if (!parsed.ok) return fail('الرد مش JSON صالح');
      body = parsed.value === null ? null : parsed.value;
    }
    var headers = {};
    (Array.isArray(p.headers) ? p.headers : []).forEach(function (h) {
      if (h && h.key) headers[h.key] = template(h.value, scope);
    });
    var status = Number(p.status) || 200;
    return ok({ response: { status: status, headers: headers, body: body }, status: status });
  }
};

export default node;
