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

export const NODES = [apify, browserless, smartsheet, coda, baserow, nocodb, seatable, appsscript];
export const MAP = NODES.reduce(function (m, n) { m[n.id] = n; return m; }, {});
export function getNode(id) { return MAP[id] || null; }
export default NODES;
