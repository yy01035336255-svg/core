/* الأتمتة — عُقد RPA وأدوات الجداول المؤسسية (automation/nodes/rpa/)
   كلها بـAPI حقيقي بتوكن أو رابط. */
import apify from './apify.js';
import browserless from './browserless.js';
import smartsheet from './smartsheet.js';
import coda from './coda.js';
import baserow from './baserow.js';
import nocodb from './nocodb.js';
import seatable from './seatable.js';
import appsscript from './appsscript.js';
import argocd from './argocd.js';
import argoworkflows from './argoworkflows.js';
import rundeck from './rundeck.js';
import camunda from './camunda.js';
import tines from './tines.js';
import stackstorm from './stackstorm.js';
import dify from './dify.js';
import flowise from './flowise.js';
import manychat from './manychat.js';
import botpress from './botpress.js';
import voiceflow from './voiceflow.js';
import langflow from './langflow.js';
import landbot from './landbot.js';
import chatfuel from './chatfuel.js';
import gumloop from './gumloop.js';
import lindy from './lindy.js';
import robocorp from './robocorp.js';

export const NODES = [
  apify, browserless, smartsheet, coda, baserow, nocodb, seatable, appsscript,
  argocd, argoworkflows, rundeck, camunda,
  tines, stackstorm, dify, flowise, manychat, botpress, voiceflow, langflow,
  landbot, chatfuel, gumloop, lindy, robocorp
];
export const MAP = NODES.reduce(function (m, n) { m[n.id] = n; return m; }, {});
export function getNode(id) { return MAP[id] || null; }
export default NODES;
