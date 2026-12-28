/* الأتمتة — عُقد قسم «تواصل» (automation/nodes/comms/)
   كل ملف بيصدّر عقدة بـ default، والسجل بيستوردهم من هنا. */
import teams from './teams.js';
import zoom from './zoom.js';
import meet from './meet.js';
import webex from './webex.js';
import matrix from './matrix.js';
import zendesk from './zendesk.js';
import freshdesk from './freshdesk.js';

export const NODES = [teams, zoom, meet, webex, matrix, zendesk, freshdesk];
export const MAP = NODES.reduce(function (m, n) { m[n.id] = n; return m; }, {});
export function getNode(id) { return MAP[id] || null; }
export default NODES;
