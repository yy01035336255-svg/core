/* الأتمتة — Medium
   GET https://api.medium.com/v1/me · /users/{id}/publications — Bearer */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'medium', group: 'سوشيال ميديا', name: 'Medium — حسابي', icon: '●', color: 'var(--ink, #1c1c1c)',
  description: 'بيقرا بيانات حساب Medium والمقالات المنشورة.',
  inputs: 1, outputs: [{ id: 'main', label: 'الحساب' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'mediumToken' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'me', options: [
      { value: 'me', label: 'بياناتي' }, { value: 'publications', label: 'المجلات' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Medium · ' + p.action : 'Medium'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'mediumToken');
    if (!token) return fail('توكن Medium غير مضبوط — ضيفه من إعدادات المنصة (mediumToken)');
    var headers = { Authorization: 'Bearer ' + token, Accept: 'application/json' };
    var me = await call(ctx, { url: 'https://api.medium.com/v1/me', method: 'GET', headers: headers, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (me.error) return fail(netHint(me.error));
    if (!me.ok) return fail(refuse('Medium', me));
    var user = (me.json && me.json.data) || {};
    if (p.action === 'publications') {
      var pubs = await call(ctx, { url: 'https://api.medium.com/v1/users/' + encodeURIComponent(user.id || '') + '/publications', method: 'GET', headers: headers, timeoutMs: Number(p.timeoutMs) || 30000 });
      if (pubs.error) return fail(netHint(pubs.error));
      if (!pubs.ok) return fail(refuse('Medium', pubs));
      var list = (pubs.json && pubs.json.data) || [];
      return ok({ count: list.length, items: list.map(function (x) { return { id: x.id, name: x.name, url: x.url }; }) });
    }
    return ok({ id: user.id, username: user.username, name: user.name, url: user.url });
  }
};
