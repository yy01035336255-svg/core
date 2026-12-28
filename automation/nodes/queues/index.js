/* الأتمتة — عُقد قسم «أتمتة» (automation/nodes/queues/)
   منصات أحداث وطوابير ووظائف سحابية وجداول/فورمات — كلها بـAPI حقيقي. */
import inngest from './inngest.js';
import triggerdev from './triggerdev.js';
import hookdeck from './hookdeck.js';
import svix from './svix.js';
import calcom from './calcom.js';
import calendly from './calendly.js';
import typeform from './typeform.js';
import jotform from './jotform.js';

export const NODES = [inngest, triggerdev, hookdeck, svix, calcom, calendly, typeform, jotform];
export const MAP = NODES.reduce(function (m, n) { m[n.id] = n; return m; }, {});
export function getNode(id) { return MAP[id] || null; }
export default NODES;
