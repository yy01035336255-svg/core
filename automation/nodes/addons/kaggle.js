/* الأتمتة — Kaggle
   GET https://www.kaggle.com/api/v1/datasets/list — Basic (username:api key) */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'kaggle', group: 'بيانات', name: 'Kaggle — الداتاسيتس', icon: '◇', color: '#20beff',
  description: 'بيدوّر على داتاسيتس في Kaggle ويرجّع روابطها.',
  inputs: 1, outputs: [{ id: 'main', label: 'الداتاسيتس' }], requiresKey: true,
  fields: [
    { key: 'username', label: 'اسم المستخدم', type: 'text', required: true, default: '' },
    { key: 'keyName', label: 'اسم مفتاح الـAPI في الإعدادات', type: 'text', required: false, default: 'kaggleKey' },
    { key: 'search', label: 'كلمة البحث', type: 'text', required: false, default: '' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.search ? 'Kaggle · ' + p.search : 'Kaggle'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'kaggleKey');
    if (!key) return fail('مفتاح Kaggle غير مضبوط — ضيفه من إعدادات المنصة (kaggleKey)');
    if (!p.username) return fail('اسم مستخدم Kaggle مطلوب');
    var url = 'https://www.kaggle.com/api/v1/datasets/list?page=1';
    if (p.search) url += '&search=' + encodeURIComponent(String(p.search));
    var res = await call(ctx, {
      url: url, method: 'GET',
      headers: { Authorization: 'Basic ' + btoa(String(p.username) + ':' + key), Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Kaggle', res));
    var list = Array.isArray(res.json) ? res.json : [];
    return ok({ count: list.length, items: list.map(function (d) { return { ref: d.ref, title: d.title, size: d.totalBytes, updated: d.lastUpdated }; }) });
  }
};
