/* الأتمتة — DynamoDB (SigV4 + JSON)
   POST https://dynamodb.{region}.amazonaws.com/  X-Amz-Target: DynamoDB_20120810.ListTables */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';
import { signAwsV4 } from './_sigv4.js';

export default {
  id: 'dynamodb', group: 'قواعد بيانات', name: 'DynamoDB — الجداول', icon: '▣', color: '#4053d6',
  description: 'بيسرد جداول DynamoDB أو بيقرا عنصر، بتوقيع SigV4.',
  inputs: 1, outputs: [{ id: 'main', label: 'النتيجة' }], requiresKey: true,
  fields: [
    { key: 'accessKeyId', label: 'Access Key ID', type: 'text', required: true, default: '' },
    { key: 'keyName', label: 'اسم الـSecret في الإعدادات', type: 'text', required: false, default: 'awsSecretKey' },
    { key: 'region', label: 'المنطقة', type: 'text', required: true, default: 'us-east-1' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'ListTables', options: [
      { value: 'ListTables', label: 'الجداول' }, { value: 'Scan', label: 'مسح جدول' }] },
    { key: 'table', label: 'اسم الجدول (للمسح)', type: 'text', required: false, default: '' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.action ? 'DynamoDB · ' + p.action : 'DynamoDB'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var sec = secret(ctx.secrets, p, 'awsSecretKey');
    if (!sec) return fail('سر AWS غير مضبوط — ضيفه من إعدادات المنصة (awsSecretKey)');
    if (!p.accessKeyId) return fail('Access Key ID مطلوب');
    if (typeof crypto === 'undefined' || !crypto.subtle) return fail('التوقيع محتاج WebCrypto — شغّل العقدة من محرك السيرفر أو المتصفح');
    var region = p.region || 'us-east-1';
    var action = p.action === 'Scan' ? 'Scan' : 'ListTables';
    if (action === 'Scan' && !p.table) return fail('اسم الجدول مطلوب للمسح');
    var payload = JSON.stringify(action === 'Scan' ? { TableName: String(p.table), Limit: 25 } : {});
    var host = 'dynamodb.' + region + '.amazonaws.com';
    var headers = await signAwsV4({
      accessKeyId: String(p.accessKeyId), secretAccessKey: sec, region: region, service: 'dynamodb',
      method: 'POST', host: host, path: '/', query: '', payload: payload,
      headers: { 'content-type': 'application/x-amz-json-1.0', 'x-amz-target': 'DynamoDB_20120810.' + action }
    });
    var res = await call(ctx, { url: 'https://' + host + '/', method: 'POST', headers: headers, body: payload, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('DynamoDB', res));
    if (action === 'ListTables') {
      var names = (res.json && res.json.TableNames) || [];
      return ok({ count: names.length, tables: names });
    }
    var items = (res.json && res.json.Items) || [];
    return ok({ count: items.length, items: items.slice(0, 50) });
  }
};
