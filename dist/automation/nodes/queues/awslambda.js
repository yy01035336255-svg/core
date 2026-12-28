/* الأتمتة — AWS Lambda (نداء)
   بينادي دالة Lambda عن طريق Function URL. مفتاح اختياري: lambdaAuth (سر الـ URL).
   مخرج: {ok, data, error} — data = {status, body} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'awslambda', group: 'أتمتة', name: 'AWS Lambda', icon: 'λ', color: '#FF9900',
  description: 'بينادي AWS Lambda عن طريق Function URL (مفيش توقيع SigV4).', inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }], requiresKey: false,
  fields: [
    { key: 'functionUrl', label: 'رابط الدالة', type: 'text', required: true, default: '', placeholder: 'https://abc.lambda-url.us-east-1.on.aws/' },
    { key: 'keyName', label: 'اسم المفتاح (اختياري)', type: 'text', required: false, default: 'lambdaAuth',
      help: 'لو الـFunction URL محمي بـIAM، مش هينفع من المتصفح — استخدم Auth type: NONE.' },
    { key: 'payload', label: 'البيانات (JSON)', type: 'code', required: false, default: '{{input}}' }
  ],
  subtitle: function (p) { return String((p && p.functionUrl) || '').replace(/^https?:\/\//, '').slice(0, 30) || 'Lambda'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    if (!p.functionUrl) return fail('رابط الدالة مطلوب');
    var raw = template(p.payload, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var headers = { 'Content-Type': 'application/json' };
    var auth = secrets[p.keyName || 'lambdaAuth'] || '';
    if (auth) headers.Authorization = auth;

    var res = await httpCall(ctx, { url: p.functionUrl, method: 'POST', headers: headers, body: raw || '{}', timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    if (!res.ok) return fail(scrub('Lambda رجّعت خطأ: HTTP ' + res.status + ' ' + String(res.text || '').slice(0, 120), secrets));
    return ok({ status: res.status, body: parseJson(res.text).value, authMasked: auth ? maskSecret(auth) : null });
  }
};
export default node;
