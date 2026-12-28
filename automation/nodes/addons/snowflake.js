/* الأتمتة — Snowflake (SQL API v2)
   POST https://{account}.snowflakecomputing.com/api/v2/statements
   Bearer + X-Snowflake-Authorization-Token-Type: PROGRAMMATIC_ACCESS_TOKEN أو KEYPAIR_JWT */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'snowflake', group: 'قواعد بيانات', name: 'Snowflake — استعلام SQL', icon: '▣', color: '#29b5e8',
  description: 'بينفّذ استعلام على Snowflake ويرجّع الصفوف.',
  inputs: 1, outputs: [{ id: 'main', label: 'الصفوف' }], requiresKey: true,
  fields: [
    { key: 'account', label: 'الحساب', type: 'text', required: true, default: 'ab12345.eu-central-1', help: 'زي ab12345.eu-central-1 من غير .snowflakecomputing.com' },
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'snowflakeToken' },
    { key: 'tokenType', label: 'نوع التوكن', type: 'select', required: true, default: 'PROGRAMMATIC_ACCESS_TOKEN', options: [
      { value: 'PROGRAMMATIC_ACCESS_TOKEN', label: 'Programmatic Access Token' },
      { value: 'KEYPAIR_JWT', label: 'Key-pair JWT' }] },
    { key: 'sql', label: 'الاستعلام', type: 'code', required: true, default: 'select current_version()' },
    { key: 'warehouse', label: 'الـwarehouse (اختياري)', type: 'text', required: false, default: '' },
    { key: 'role', label: 'الدور (اختياري)', type: 'text', required: false, default: '' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 60000 }
  ],
  subtitle: function (p) { return p && p.account ? 'Snowflake · ' + p.account : 'Snowflake'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'snowflakeToken');
    if (!token) return fail('توكن Snowflake غير مضبوط — ضيفه من إعدادات المنصة (snowflakeToken)');
    var account = tpl(ctx, p.account).replace(/^https?:\/\//, '').replace(/\.snowflakecomputing\.com.*$/, '');
    if (!account) return fail('اسم حساب Snowflake مطلوب');
    var body = { statement: tpl(ctx, p.sql) };
    if (p.warehouse) body.warehouse = tpl(ctx, p.warehouse);
    if (p.role) body.role = tpl(ctx, p.role);
    var res = await call(ctx, {
      url: 'https://' + account + '.snowflakecomputing.com/api/v2/statements', method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'X-Snowflake-Authorization-Token-Type': p.tokenType || 'PROGRAMMATIC_ACCESS_TOKEN',
        'Content-Type': 'application/json', Accept: 'application/json'
      },
      body: JSON.stringify(body), timeoutMs: Number(p.timeoutMs) || 60000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Snowflake', res));
    var data = (res.json && res.json.data) || [];
    var meta = (res.json && res.json.resultSetMetaData) || {};
    return ok({
      rows: data.length,
      columns: (meta.rowType || []).map(function (c) { return c.name; }),
      statementHandle: (res.json && res.json.statementHandle) || null,
      first: data.slice(0, 20)
    });
  }
};
