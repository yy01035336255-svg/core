/* الأتمتة — MCP (Model Context Protocol) عبر HTTP
   POST {url} بجسم JSON-RPC: {"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}
   بيشتغل مع أي MCP server بيستخدم Streamable HTTP. */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'mcp', group: 'أتمتة', name: 'MCP — أدوات السيرفر', icon: '◈', color: '#0f766e',
  description: 'بيكلّم MCP server (JSON-RPC) وبيجيب قايمة الأدوات أو بينفّذ أداة.',
  inputs: 1, outputs: [{ id: 'main', label: 'الرد' }], requiresKey: false,
  fields: [
    { key: 'url', label: 'رابط الـMCP server', type: 'text', required: true, default: 'https://mcp.example.com/mcp' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'tools', options: [
      { value: 'tools', label: 'قايمة الأدوات' }, { value: 'call', label: 'تنفيذ أداة' }] },
    { key: 'tool', label: 'اسم الأداة (للتنفيذ)', type: 'text', required: false, default: '' },
    { key: 'args', label: 'مدخلات الأداة (JSON)', type: 'code', required: false, default: '{}' },
    { key: 'keyName', label: 'اسم التوكن في الإعدادات (اختياري)', type: 'text', required: false, default: 'mcpToken' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.action ? 'MCP · ' + p.action : 'MCP'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط الـMCP server فاضي');
    var body;
    if (p.action === 'call') {
      var tool = tpl(ctx, p.tool);
      if (!tool) return fail('اكتب اسم الأداة اللي هتنفّذها');
      var args = {};
      try { args = JSON.parse(String(p.args || '{}')); } catch (e) { return fail('مدخلات الأداة مش JSON صالح: ' + e.message); }
      body = { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: tool, arguments: args } };
    } else {
      body = { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} };
    }
    var headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
    var token = secret(ctx.secrets, p, 'mcpToken');
    if (token) headers.Authorization = 'Bearer ' + token;
    var res = await call(ctx, { url: url, method: 'POST', headers: headers, body: JSON.stringify(body), timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('MCP', res));
    var j = res.json;
    if (!j && typeof res.text === 'string') {
      var line = res.text.split('\n').filter(function (l) { return l.indexOf('data:') === 0; }).pop();
      if (line) { try { j = JSON.parse(line.slice(5).trim()); } catch (e) { j = null; } }
    }
    if (!j) return fail('رد الـMCP مش JSON-RPC مفهوم: ' + String(res.text || '').slice(0, 200));
    if (j.error) return fail('MCP: ' + (j.error.message || JSON.stringify(j.error)).slice(0, 200));
    var result = j.result || {};
    if (p.action === 'call') return ok({ tool: p.tool, result: result });
    var tools = result.tools || [];
    return ok({ count: tools.length, items: tools.map(function (t) { return { name: t.name, description: (t.description || '').slice(0, 120) }; }) });
  }
};
