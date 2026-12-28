/* الأتمتة — عُقد التواصل (automation/nodes/integrations/msg/)
 سجل المجموعة: NODES مصفوفة العُقد، و SECRETS المفاتيح اللي العُقد دي محتاجاها.
 loader في nodes/index.js بيسحب المجلد ده تلقائيًا.
 */
import whatsapp from './whatsapp.js';
import whatsappTemplate from './whatsapp-template.js';
import messenger from './messenger.js';
import telegramButtons from './telegram-buttons.js';
import telegramMedia from './telegram-media.js';
import discordBot from './discord-bot.js';
import slackFile from './slack-file.js';
import twilioSms from './twilio-sms.js';
import viber from './viber.js';
import line from './line.js';
import wechat from './wechat.js';
import rocketchat from './rocketchat.js';
import mattermost from './mattermost.js';
import signal from './signal.js';

export const NODES = [
 whatsapp, whatsappTemplate, messenger,
 telegramButtons, telegramMedia,
 discordBot, slackFile, twilioSms,
 viber, line, wechat,
 rocketchat, mattermost, signal
];

export const SECRETS = [
 { key: 'whatsappToken', label: 'توكن WhatsApp Cloud API', usedBy: ['whatsapp', 'whatsapp-template'], help: 'System user token من Meta، بصلاحية whatsapp_business_messaging.' },
 { key: 'whatsappPhoneId', label: 'معرّف رقم واتساب', usedBy: ['whatsapp', 'whatsapp-template'], help: 'Phone number ID — اختياري لو حاطه في العقدة.' },
 { key: 'discordBotToken', label: 'توكن بوت ديسكورد', usedBy: ['discord-bot'], help: 'من Discord Developer Portal → Bot.' },
 { key: 'twilioSid', label: 'Twilio Account SID', usedBy: ['twilio-sms'], help: 'بيبدأ بـ AC.' },
 { key: 'twilioToken', label: 'Twilio Auth Token', usedBy: ['twilio-sms'] },
 { key: 'twilioFrom', label: 'رقم Twilio المرسل', usedBy: ['twilio-sms'], help: 'اختياري — لو مش حاطه في العقدة.' },
 { key: 'viberToken', label: 'توكن بوت Viber', usedBy: ['viber'], help: 'Auth token من لوحة مطوّري Viber.' },
 { key: 'lineToken', label: 'توكن LINE', usedBy: ['line'], help: 'Channel access token.' },
 { key: 'wechatAppId', label: 'WeChat AppID', usedBy: ['wechat'] },
 { key: 'wechatSecret', label: 'WeChat AppSecret', usedBy: ['wechat'] },
 { key: 'rocketchatWebhook', label: 'ويب هوك Rocket.Chat', usedBy: ['rocketchat'] },
 { key: 'rocketchatToken', label: 'توكن Rocket.Chat', usedBy: ['rocketchat'] },
 { key: 'rocketchatUserId', label: 'معرّف مستخدم Rocket.Chat', usedBy: ['rocketchat'] },
 { key: 'mattermostWebhook', label: 'ويب هوك Mattermost', usedBy: ['mattermost'] },
 { key: 'mattermostToken', label: 'توكن بوت Mattermost', usedBy: ['mattermost'] },
 { key: 'signalNumber', label: 'رقم Signal المرسل', usedBy: ['signal'], help: 'الرقم المتسجّل على سيرفر signal-cli.' },
 { key: 'signalBaseUrl', label: 'عنوان سيرفر signal-cli', usedBy: ['signal'], help: 'اختياري — لو مش حاطه في العقدة.' }
];

export default NODES;
