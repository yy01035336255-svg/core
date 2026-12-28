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
import facebook from './facebook.js';
import instagram from './instagram.js';
import xPost from './x.js';
import linkedin from './linkedin.js';
import tiktok from './tiktok.js';
import youtube from './youtube.js';
import { PRODUCTIVITY_SECRETS } from './productivity/index.js';

export const INTEGRATION_NODES = [
 sheetsRows, gmailBox, slackBot, telegram, discord, notion, airtable, email,
 facebook, instagram, xPost, linkedin, tiktok, youtube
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
 { key: 'googleToken', label: 'توكن Google', usedBy: ['sheets-rows', 'gmail-box', 'youtube'], help: 'توكن OAuth بيبدأ بـ ya29. — للشيت والـ Gmail؛ وليوتيوب لازم يكون معاه youtube.upload.' },
 { key: 'slackWebhook', label: 'ويب هوك Slack', usedBy: ['slack-bot'], help: 'رابط incoming webhook.' },
 { key: 'slackToken', label: 'توكن بوت Slack', usedBy: ['slack-bot'], help: 'xoxb-... — للإرسال ببوت وإنشاء قناة والرد في thread.' },
 { key: 'telegramToken', label: 'توكن بوت تليجرام', usedBy: ['telegram'], help: 'من BotFather.' },
 { key: 'discordWebhook', label: 'ويب هوك ديسكورد', usedBy: ['discord'], help: 'رابط الويب هوك من إعدادات السيرفر.' },
 { key: 'notionToken', label: 'مفتاح Notion', usedBy: ['notion'], help: 'secret_... أو ntn_... من Notion integrations.' },
 { key: 'airtableToken', label: 'مفتاح Airtable', usedBy: ['airtable'], help: 'Personal access token بيبدأ بـ pat.' },
 { key: 'emailKey', label: 'مفتاح خدمة البريد', usedBy: ['email'], help: 'Brevo أو Resend أو Mailgun حسب اللي مختاره.' },
 { key: 'facebookToken', label: 'توكن صفحة فيسبوك', usedBy: ['facebook', 'instagram'], help: 'Page access token بصلاحية pages_manage_posts — بيغطي فيسبوك وإنستجرام.' },
 { key: 'instagramToken', label: 'توكن إنستجرام', usedBy: ['instagram'], help: 'اختياري — لو فاضي بيستخدم facebookToken.' },
 { key: 'xToken', label: 'توكن X (تويتر)', usedBy: ['x-post'], help: 'OAuth 2.0 user context بصلاحية tweet.write.' },
 { key: 'linkedinToken', label: 'توكن لينكدإن', usedBy: ['linkedin'], help: 'بصلاحية w_member_social (و w_organization_social للصفحات).' },
 { key: 'tiktokToken', label: 'توكن تيك توك', usedBy: ['tiktok'], help: 'توكن مستخدم بصلاحية video.publish.' }
].concat(PRODUCTIVITY_SECRETS);

if (typeof window !== 'undefined') {
 window.AutomationIntegrations = {
 NODES: INTEGRATION_NODES, MAP: INTEGRATION_MAP,
 getNode: getIntegrationNode, catalog: integrationCatalog, SECRETS: INTEGRATION_SECRETS
 };
}
