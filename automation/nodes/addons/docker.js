/* الأتمتة — Docker Engine API
   GET {host}/v1.43/containers/json?all=1 · /images/json · /info
   محتاج الـEngine API مفتوح على الشبكة (DOCKER_HOST بـtcp). */
import { ok, fail } from '../_util.js';
import { base, call, refuse, netHint } from './_common.js';

var PATHS = {
  containers: '/v1.43/containers/json?all=1',
  running: '/v1.43/containers/json',
  images: '/v1.43/images/json',
  info: '/v1.43/info'
};

export default {
  id: 'docker', group: 'سيرفرات', name: 'Docker — الحاويات', icon: '⬢', color: '#2496ed',
  description: 'بيقرا الحاويات والصور من Docker Engine API (محتاج الـAPI مفتوح على tcp).',
  inputs: 1, outputs: [{ id: 'main', label: 'الحاويات' }], requiresKey: false,
  fields: [
    { key: 'host', label: 'رابط الـEngine', type: 'text', required: true, default: 'http://127.0.0.1:2375', help: 'زي http://server:2375 — الـsocket المحلي مش بيتقري من المتصفح.' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'containers', options: [
      { value: 'containers', label: 'كل الحاويات' }, { value: 'running', label: 'الشغالة بس' },
      { value: 'images', label: 'الصور' }, { value: 'info', label: 'معلومات الـEngine' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Docker · ' + p.action : 'Docker'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var host = base(p.host);
    if (!host) return fail('رابط الـEngine فاضي');
    var action = PATHS[p.action] ? p.action : 'containers';
    var res = await call(ctx, { url: host + PATHS[action], method: 'GET', headers: { Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 20000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Docker', res));
    var body = res.json;
    if (action === 'info') {
      return ok({ engine: body && body.Name, containers: body && body.Containers, running: body && body.ContainersRunning, images: body && body.Images, version: body && body.ServerVersion });
    }
    var list = Array.isArray(body) ? body : [];
    return ok({
      count: list.length,
      items: list.map(function (x) {
        return action === 'images'
          ? { id: String(x.Id || '').slice(0, 12), tags: x.RepoTags || [], size: x.Size }
          : { id: String(x.Id || '').slice(0, 12), name: (x.Names && x.Names[0]) || x.Image, image: x.Image, state: x.State, status: x.Status };
      })
    });
  }
};
