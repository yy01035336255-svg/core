/* فحص التسجيل — كل عقدة في الكتالوج لازم تكون مسجّلة في نفس السجل اللي الـWorker بيبنيه.
   التشغيل: node automation/nodes/registry.test.mjs
   ليه؟ لأن عقدة بتظهر في اللوحة ومش متسجلة في المحرك = «شكل بلا وظيفة»،
   والمستخدم بيشوفها وبترفض عند التشغيل. الفحص ده بيمنع تكرارها. */
import { NODES, catalog, ready } from './index.js';
import { registryFromNodes } from '../engine/bridge.js';
import { CORE_NODES } from '../engine/nodes-core.js';
import { SERVER_NODES } from '../engine/server-nodes.js';

/* العُقد اللي متعمّد إنها ترفض على السيرفر (كود المستخدم + المفاتيح) — مذكورة بالنص */
const INTENTIONALLY_BLOCKED = new Set(['code', 'ai']);

await ready;
const registry = { ...CORE_NODES, ...registryFromNodes(NODES), ...SERVER_NODES };
const all = catalog();
const missing = all.filter(n => !Object.prototype.hasOwnProperty.call(registry, n.id)).map(n => n.id);
const blocked = all.filter(n => INTENTIONALLY_BLOCKED.has(n.id)).map(n => n.id);

console.log('عُقد في الكتالوج: ' + all.length);
console.log('مفاتيح في سجل المحرك: ' + Object.keys(registry).length);
console.log('متسجلة: ' + (all.length - missing.length) + '/' + all.length);
console.log('مرفوضة على السيرفر بالتصميم: ' + (blocked.join(', ') || 'مفيش'));

if (missing.length) {
  console.log('\nناقصة من السجل (' + missing.length + '):');
  missing.slice(0, 50).forEach(id => console.log(' - ' + id));
  process.exit(1);
}
console.log('\nتمام — كل عقدة في الكتالوج ليها منفّذ في المحرك.');
