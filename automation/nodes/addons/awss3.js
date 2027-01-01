/* الأتمتة — AWS S3 (توقيع SigV4)
   GET https://{bucket}.s3.{region}.amazonaws.com/?list-type=2 — بيتوقّع بـWebCrypto */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';
import { signAwsV4 } from './_sigv4.js';

export default {
  id: 'aws-s3', group: 'سيرفرات', name: 'AWS S3 — الملفات', icon: '⬢', color: '#111111',
  description: 'بيسرد ملفات bucket على AWS S3 بتوقيع SigV4 (من غير أي مكتبة).',
  inputs: 1, outputs: [{ id: 'main', label: 'الملفات' }], requiresKey: true,
  fields: [
    { key: 'accessKeyId', label: 'Access Key ID', type: 'text', required: true, default: '' },
    { key: 'keyName', label: 'اسم الـSecret في الإعدادات', type: 'text', required: false, default: 'awsSecretKey' },
    { key: 'sessionName', label: 'اسم توكن الجلسة في الإعدادات (اختياري)', type: 'text', required: false, default: 'awsSessionToken' },
    { key: 'region', label: 'المنطقة', type: 'text', required: true, default: 'us-east-1' },
    { key: 'bucket', label: 'اسم الـBucket', type: 'text', required: true, default: '' },
    { key: 'prefix', label: 'بادئة (اختياري)', type: 'text', required: false, default: '' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.bucket ? 'S3 · ' + p.bucket : 'AWS S3'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var sec = secret(ctx.secrets, p, 'awsSecretKey');
    if (!sec) return fail('سر AWS غير مضبوط — ضيفه من إعدادات المنصة (awsSecretKey)');
    if (!p.accessKeyId) return fail('Access Key ID مطلوب');
    var bucket = tpl(ctx, p.bucket);
    var region = tpl(ctx, p.region) || 'us-east-1';
    if (!bucket) return fail('اسم الـbucket مطلوب');
    if (typeof crypto === 'undefined' || !crypto.subtle) return fail('التوقيع محتاج WebCrypto — شغّل العقدة من محرك السيرفر أو المتصفح');
    var host = bucket + '.s3.' + region + '.amazonaws.com';
    var query = 'list-type=2' + (p.prefix ? '&prefix=' + encodeURIComponent(tpl(ctx, p.prefix)) : '');
    var headers = await signAwsV4({
      accessKeyId: String(p.accessKeyId), secretAccessKey: sec, region: region, service: 's3',
      method: 'GET', host: host, path: '/', query: query, payload: '',
      headers: {}, sessionToken: secret(ctx.secrets, p, 'awsSessionToken') || null
    });
    var res = await call(ctx, { url: 'https://' + host + '/?' + query, method: 'GET', headers: headers, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) {
      var body = String(res.text || '');
      var code = (body.match(/<Code>([^<]+)<\/Code>/) || [])[1];
      var msg = (body.match(/<Message>([^<]+)<\/Message>/) || [])[1];
      return fail('S3 رفض الطلب (HTTP ' + res.status + '): ' + (code || '') + (msg ? ' — ' + msg : ''));
    }
    var xml = String(res.text || '');
    var keys = [];
    var re = /<Key>([^<]+)<\/Key>/g, m;
    while ((m = re.exec(xml))) keys.push(m[1]);
    return ok({ bucket: bucket, count: keys.length, keys: keys.slice(0, 100), truncated: /<IsTruncated>true<\/IsTruncated>/.test(xml) });
  }
};
