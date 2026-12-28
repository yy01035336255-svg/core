/* الأتمتة — AppSheet (API v2)
   POST https://api.appsheet.com/api/v2/apps/{appId}/tables/{table}/Action
   هيدر ApplicationAccessKey. Action: Find */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'appsheet', group: 'إنتاجية', name: 'AppSheet — صفوف', icon: '○', color: '#4285f4',
  description: 'بيقرا صفوف من جدول AppSheet عبر الـAPI (Action=Find).',
  inputs: 1, outputs: [{ id: 'main', label: 'الصفوف' }], requiresKey: true,
  fields: [
    { key: 'appId', label: 'App ID', type: 'text', required: true, default: '' },
    { key: 'table', label: 'اسم الجدول', type: 'text', required: true, default: '' },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'appsheetKey', help: 'Application Access Key من AppSheet.' },
    { key: 'selector', label: 'فلتر (اختياري)', type: 'text', required: false, default: '', help: 'زي Filter(Orders, [Status]="جديد")' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.table ? 'AppSheet · ' + p.table : 'AppSheet'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'appsheetKey');
    if (!key) return fail('مفتاح AppSheet غير مضبوط — ضيفه من إعدادات المنصة (appsheetKey)');
    var appId = tpl(ctx, p.appId);
    var table = tpl(ctx, p.table);
    if (!appId || !table) return fail('App ID واسم الجدول مطلوبين');
    var body = { Action: 'Find', Properties: { Locale: 'en-US', Timezone: 'Egypt Standard Time' }, Rows: [] };
    if (p.selector) body.Rows = []; body.Selector = tpl(ctx, p.selector);
    var res = await call(ctx, {
      url: 'https://api.appsheet.com/api/v2/apps/' + encodeURIComponent(appId) + '/tables/' + encodeURIComponent(table) + '/Action',
      method: 'POST',
      headers: { ApplicationAccessKey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('AppSheet', res));
    var list = Array.isArray(res.json) ? res.json : [];
    return ok({ count: list.length, items: list.slice(0, 50) });
  }
};
