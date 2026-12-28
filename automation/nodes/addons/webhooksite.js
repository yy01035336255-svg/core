/* الأتمتة — Webhook.site
   POST https://webhook.site/token (بينشئ توكن مجاني من غير أي حساب)
   GET  https://webhook.site/token/{id}/requests (بهيدر Api-Key)
   مفيد لاختبار أي webhook في ثانية. */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

var BASE = 'https://webhook.site';

export default {
  id: 'webhooksite', group: 'أتمتة', name: 'Webhook.site — صندوق اختبار', icon: '◈', color: '#1f2937',
  description: 'بينشئ رابط webhook مؤقت وبيقرا اللي وصله — من غير حساب.',
  inputs: 1, outputs: [{ id: 'main', label: 'الرابط/الطلبات' }], requiresKey: false,
  fields: [
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'create', options: [
      { value: 'create', label: 'توكن جديد (رابط تستقبل عليه)' }, { value: 'requests', label: 'الطلبات اللي وصلت' }] },
    { key: 'tokenId', label: 'التوكن (للطلبات)', type: 'text', required: false, default: '{{vars.tokenId}}' },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات (اختياري)', type: 'text', required: false, default: 'webhooksiteKey' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Webhook.site · ' + p.action : 'Webhook.site'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var timeout = Number(p.timeoutMs) || 20000;
    if (p.action === 'requests') {
      var id = tpl(ctx, p.tokenId || '');
      if (!id) return fail('محتاج التوكن — شغّل «توكن جديد» الأول أو اكتب الـtoken id');
      var headers = { Accept: 'application/json' };
      var key = secret(ctx.secrets, p, 'webhooksiteKey');
      if (key) headers['Api-Key'] = key;
      var rq = await call(ctx, { url: BASE + '/token/' + encodeURIComponent(id) + '/requests?sorting=newest', method: 'GET', headers: headers, timeoutMs: timeout });
      if (rq.error) return fail(netHint(rq.error));
      if (!rq.ok) return fail(refuse('Webhook.site', rq));
      var arr = (rq.json && rq.json.data) || [];
      return ok({ count: arr.length, items: arr.map(function (x) { return { method: x.method, ip: x.ip, created: x.created_at, body: x.content }; }) });
    }
    var res = await call(ctx, { url: BASE + '/token', method: 'POST', headers: { Accept: 'application/json' }, body: '', timeoutMs: timeout });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Webhook.site', res));
    var j = res.json || {};
    if (!j.uuid) return fail('Webhook.site مرجّعش توكن');
    return ok({ tokenId: j.uuid, url: 'https://webhook.site/' + j.uuid });
  }
};
