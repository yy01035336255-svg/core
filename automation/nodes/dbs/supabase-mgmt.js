/* الأتمتة — Supabase Management
   GET p.projectRef ? 'https://api.supabase.com/v1/projects/' + encodeURIComponent(t(p.projectRef)) : 'https://api.supabase.com/v1/projects'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'supabase-mgmt', group: 'قواعد بيانات', name: 'Supabase Management', icon: '▤', color: '#EA580C',
  description: 'يسرد مشاريع Supabase عبر Management API.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'supabaseMgmtToken' }",
    "{ key: 'projectRef', label: 'مرجع المشروع (اختياري)', type: 'text', required: false, default: '' }"
  ],
  subtitle: function (p) { return 'Supabase Management'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'supabaseMgmtToken'] || secrets.supabaseMgmtToken || '';
    if (!key) return fail('مفتاح Supabase Management غير مضبوط — ضيفه من إعدادات المنصة (supabaseMgmtToken)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: p.projectRef ? 'https://api.supabase.com/v1/projects/' + encodeURIComponent(t(p.projectRef)) : 'https://api.supabase.com/v1/projects', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Supabase Management رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { projects: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
