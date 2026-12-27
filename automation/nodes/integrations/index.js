/* الأتمتة — سجل عُقد التكاملات (automation/nodes/integrations/)
 المحرك والكانفاس بيستوردوا من هنا: INTEGRATION_NODES / INTEGRATION_MAP / integrationCatalog().
 الملفات دي مكتفية بذاتها — مش بتلمس index.js بتاع automation/nodes/.
 */
import sheetsRows from './sheets.js';
import gmailBox from './gmail.js';
import slackBot from './slack.js';
import telegram from './telegram.js';
import discord from './discord.js';
import notion from './notion.js';
import airtable from './airtable.js';
import email from './email.js';

export const INTEGRATION_NODES = [
 sheetsRows, gmailBox, slackBot, telegram, discord, notion, airtable, email
];

export const INTEGRATION_MAP = INTEGRATION_NODES.reduce(function (m, n) { m[n.id] = n; return m; }, {});

export function getIntegrationNode(id) { return INTEGRATION_MAP[id] || null; }

/* قائمة خفيفة للكانفاس: بدون دوال التنفيذ */
export function integrationCatalog() {
 return INTEGRATION_NODES.map(function (n) {
 return {
 id: n.id, group: n.group, name: n.name, icon: n.icon, color: n.color,
 description: n.description, inputs: n.inputs, outputs: n.outputs,
 fields: n.fields, requiresKey: !!n.requiresKey
 };
 });
}

/* المفاتيح اللي كل عقدة محتاجاها — لصفحة الإعدادات */
export const INTEGRATION_SECRETS = [
 { key: 'googleToken', label: 'توكن Google', usedBy: ['sheets-rows', 'gmail-box'], help: 'توكن OAuth بيبدأ بـ ya29. — للشيت والـ Gmail.' },
 { key: 'slackWebhook', label: 'ويب هوك Slack', usedBy: ['slack-bot'], help: 'رابط incoming webhook.' },
 { key: 'slackToken', label: 'توكن بوت Slack', usedBy: ['slack-bot'], help: 'xoxb-... — للإرسال ببوت وإنشاء قناة والرد في thread.' },
 { key: 'telegramToken', label: 'توكن بوت تليجرام', usedBy: ['telegram'], help: 'من BotFather.' },
 { key: 'discordWebhook', label: 'ويب هوك ديسكورد', usedBy: ['discord'], help: 'رابط الويب هوك من إعدادات السيرفر.' },
 { key: 'notionToken', label: 'مفتاح Notion', usedBy: ['notion'], help: 'secret_... أو ntn_... من Notion integrations.' },
 { key: 'airtableToken', label: 'مفتاح Airtable', usedBy: ['airtable'], help: 'Personal access token بيبدأ بـ pat.' },
 { key: 'emailKey', label: 'مفتاح خدمة البريد', usedBy: ['email'], help: 'Resend أو Brevo أو Mailgun حسب اللي مختاره.' }
];

if (typeof window !== 'undefined') {
 window.AutomationIntegrations = {
 NODES: INTEGRATION_NODES, MAP: INTEGRATION_MAP,
 getNode: getIntegrationNode, catalog: integrationCatalog, SECRETS: INTEGRATION_SECRETS
 };
}
