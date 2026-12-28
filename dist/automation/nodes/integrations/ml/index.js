/* الأتمتة — عُقد الذكاء الاصطناعي (automation/nodes/integrations/ml/)
 كل عقدة في ملف مستقل. الملف ده بيجمعهم ويصدّرهم للمحرك والكانفاس.
 الملفات مكتفية بذاتها — بتستورد من ../../_util.js بس.
 */
import openaiChat from './openai-chat.js';
import openaiImage from './openai-image.js';
import openaiEmbed from './openai-embed.js';
import anthropic from './anthropic.js';
import gemini from './gemini.js';
import groq from './groq.js';
import huggingface from './huggingface.js';
import pinecone from './pinecone.js';
import weaviate from './weaviate.js';
import elevenlabs from './elevenlabs.js';
import whisper from './whisper.js';
import replicate from './replicate.js';
import stability from './stability.js';

export const NODES = [
 openaiChat, openaiImage, openaiEmbed, anthropic, gemini,
 groq, huggingface, pinecone, weaviate,
 elevenlabs, whisper, replicate, stability
];

export default NODES;
