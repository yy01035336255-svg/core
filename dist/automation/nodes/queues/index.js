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
import awslambda from './awslambda.js';
import gcf from './gcf.js';
import azurefn from './azurefn.js';
import cfworker from './cfworker.js';
import supabaseedge from './supabaseedge.js';
import ngrok from './ngrok.js';
import tally from './tally.js';
import googleforms from './googleforms.js';

export const NODES = [
  inngest, triggerdev, hookdeck, svix, calcom, calendly, typeform, jotform,
  awslambda, gcf, azurefn, cfworker, supabaseedge, ngrok, tally, googleforms
];
export const MAP = NODES.reduce(function (m, n) { m[n.id] = n; return m; }, {});
export function getNode(id) { return MAP[id] || null; }
export default NODES;
