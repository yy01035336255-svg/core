/* الأتمتة — Zabbix (JSON-RPC)
   POST {url}/api_jsonrpc.php  {method:"apiinfo.version"} أو {method:"host.get"} بتوكن Bearer */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'zabbix', group: 'برمجة', name: 'Zabbix — الهوستات', icon: '▲', color: '#d40000',
  description: 'بيقرا هوستات Zabbix أو إصدار الـAPI عبر JSON-RPC.',
  inputs: 1, outputs: [{ id: 'main', label: 'النتيجة' }], requiresKey: false,
  fields: [
    { key: 'url', label: 'رابط Zabbix', type: 'text', required: true, default: 'https://zabbix.example.com' },
    { key: 'keyName', label: 'اسم التوكن في الإعدادات (اختياري)', type: 'text', required: false, default: 'zabbixToken' },
    { key: 'method', label: 'المطلوب', type: 'select', required: true, default: 'host.get', options: [
      { value: 'apiinfo.version', label: 'إصدار الـAPI' }, { value: 'host.get', label: 'الهوستات' }, { value: 'problem.get', label: 'المشاكل المفتوحة' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
  ],
  subtitle: function (p) { return p && p.method ? 'Zabbix · ' + p.method : 'Zabbix'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط Zabbix فاضي');
    var token = secret(ctx.secrets, p, 'zabbixToken');
    var body = { jsonrpc: '2.0', method: p.method || 'host.get', params: p.method === 'apiinfo.version' ? {} : {}, id: 1 };
    var headers = { 'Content-Type': 'application/json-rpc' };
    if (token) headers.Authorization = 'Bearer ' + token;
    var res = await call(ctx, { url: url + '/api_jsonrpc.php', method: 'POST', headers: headers, body: JSON.stringify(body), timeoutMs: Number(p.timeoutMs) || 20000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Zabbix', res));
    if (res.json && res.json.error) return fail('Zabbix: ' + (res.json.error.data || res.json.error.message || 'خطأ'));
    var result = res.json && res.json.result;
    var list = Array.isArray(result) ? result : [];
    return ok({ count: list.length, result: Array.isArray(result) ? list.slice(0, 50) : result });
  }
};
