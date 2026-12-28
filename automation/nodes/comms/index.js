/* الأتمتة — عُقد قسم «تواصل» (automation/nodes/comms/)
   كل ملف بيصدّر عقدة بـ default، والسجل بيستوردهم من هنا. */
import teams from './teams.js';
import zoom from './zoom.js';
import meet from './meet.js';
import webex from './webex.js';
import matrix from './matrix.js';
import zendesk from './zendesk.js';
import freshdesk from './freshdesk.js';
import outlook from './outlook.js';
import sendgrid from './sendgrid.js';
import postmark from './postmark.js';
import vonage from './vonage.js';
import messagebird from './messagebird.js';
import infobip from './infobip.js';

export const NODES = [teams, zoom, meet, webex, matrix, zendesk, freshdesk, outlook, sendgrid, postmark, vonage, messagebird, infobip];
export const MAP = NODES.reduce(function (m, n) { m[n.id] = n; return m; }, {});
export function getNode(id) { return MAP[id] || null; }
export default NODES;
