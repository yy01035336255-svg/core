/* الأتمتة — سجل عُقد الإنتاجية (automation/nodes/integrations/productivity/)
 nodes/index.js بيسحب المجلد ده تلقائيًا: بيستورد default أو NODES.
 الملفات دي مكتفية بذاتها ومش بتلمس أي مجلد تاني. */
import drive from './drive.js';
import docs from './docs.js';
import slides from './slides.js';
import calendar from './calendar.js';
import tasks from './tasks.js';
import contacts from './contacts.js';
import forms from './forms.js';
import trello from './trello.js';
import asana from './asana.js';
import clickup from './clickup.js';
import jira from './jira.js';
import linear from './linear.js';
import monday from './monday.js';
import todoist from './todoist.js';
import dropbox from './dropbox.js';
import onedrive from './onedrive.js';
import box from './box.js';
import github from './github.js';
import gitlab from './gitlab.js';
import bitbucket from './bitbucket.js';
import figma from './figma.js';
import confluence from './confluence.js';
import miro from './miro.js';
import evernote from './evernote.js';

export const NODES = [
 drive, docs, slides, calendar, tasks, contacts, forms,
 trello, asana, clickup, jira, linear, monday, todoist,
 dropbox, onedrive, box,
 github, gitlab, bitbucket,
 figma, confluence, miro, evernote
];

export const PRODUCTIVITY_NODES = NODES;
export const PRODUCTIVITY_MAP = NODES.reduce(function (m, n) { m[n.id] = n; return m; }, {});

export function getProductivityNode(id) { return PRODUCTIVITY_MAP[id] || null; }

export function productivityCatalog() {
 return NODES.map(function (n) {
 return {
 id: n.id, group: n.group, name: n.name, icon: n.icon, color: n.color,
 description: n.description, inputs: n.inputs, outputs: n.outputs,
 fields: n.fields, requiresKey: !!n.requiresKey
 };
 });
}

/* المفاتيح اللي عُقد الإنتاجية محتاجاها — لصفحة الإعدادات */
export const PRODUCTIVITY_SECRETS = [
 { key: 'trelloKey', label: 'Trello — API key', usedBy: ['trello'], help: 'من trello.com/app-key.' },
 { key: 'trelloToken', label: 'Trello — Token', usedBy: ['trello'], help: 'التوكن اللي بيتولد من نفس الصفحة.' },
 { key: 'asanaToken', label: 'Asana — توكن', usedBy: ['asana'], help: 'Personal access token من Asana.' },
 { key: 'clickupToken', label: 'ClickUp — توكن', usedBy: ['clickup'], help: 'Personal token (pk_...). محتاج بروكسي المحرك.' },
 { key: 'atlassianEmail', label: 'Atlassian — الإيميل', usedBy: ['jira', 'confluence'], help: 'إيميل حساب أتلاسيان.' },
 { key: 'atlassianToken', label: 'Atlassian — API token', usedBy: ['jira', 'confluence'], help: 'من id.atlassian.com → Security. محتاج بروكسي المحرك.' },
 { key: 'linearToken', label: 'Linear — توكن', usedBy: ['linear'], help: 'Personal API key من Settings → API.' },
 { key: 'mondayToken', label: 'Monday — توكن', usedBy: ['monday'], help: 'Personal API token. محتاج بروكسي المحرك.' },
 { key: 'todoistToken', label: 'Todoist — توكن', usedBy: ['todoist'], help: 'API token من Settings → Integrations. محتاج بروكسي المحرك.' },
 { key: 'dropboxToken', label: 'Dropbox — توكن', usedBy: ['dropbox'], help: 'OAuth token بصلاحية files.content.write/read.' },
 { key: 'onedriveToken', label: 'OneDrive — توكن مايكروسوفت', usedBy: ['onedrive'], help: 'Microsoft Graph token بصلاحية Files.ReadWrite.' },
 { key: 'boxToken', label: 'Box — توكن', usedBy: ['box'], help: 'Developer token. محتاج بروكسي المحرك.' },
 { key: 'githubToken', label: 'GitHub — توكن', usedBy: ['github'], help: 'Fine-grained token بصلاحية Issues وPull requests.' },
 { key: 'gitlabToken', label: 'GitLab — توكن', usedBy: ['gitlab'], help: 'Personal access token بصلاحية api.' },
 { key: 'bitbucketUser', label: 'Bitbucket — اسم المستخدم', usedBy: ['bitbucket'], help: 'اسم المستخدم بتاع أتلاسيان/بت بكت.' },
 { key: 'bitbucketAppPassword', label: 'Bitbucket — App password', usedBy: ['bitbucket'], help: 'App password بصلاحية Issues.' },
 { key: 'figmaToken', label: 'Figma — توكن', usedBy: ['figma'], help: 'Personal access token من Figma settings.' },
 { key: 'miroToken', label: 'Miro — توكن', usedBy: ['miro'], help: 'Access token من Miro app settings.' },
 { key: 'emailKey', label: 'مفتاح خدمة البريد (لإيفرنوت)', usedBy: ['evernote'], help: 'نفس مفتاح عقدة البريد — بيتبعت بيه ملاحظة على إيميل إيفرنوت.' }
];

if (typeof window !== 'undefined') {
 window.AutomationProductivity = {
 NODES: NODES, MAP: PRODUCTIVITY_MAP, getNode: getProductivityNode,
 catalog: productivityCatalog, SECRETS: PRODUCTIVITY_SECRETS
 };
}

export default NODES;
