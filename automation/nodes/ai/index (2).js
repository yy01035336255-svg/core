/* الأتمتة — عُقد الذكاء الاصطناعي (automation/nodes/ai/)
   كلها بـHTTP API حقيقي بتوكن (أو webhook/رابط). */
import ai21 from './ai21.js';
import cerebras from './cerebras.js';
import cohere from './cohere.js';
import deepseek from './deepseek.js';
import e2b from './e2b.js';
import exa from './exa.js';
import fal from './fal.js';
import firecrawl from './firecrawl.js';
import fireworks from './fireworks.js';
import helicone from './helicone.js';
import ideogram from './ideogram.js';
import jina from './jina.js';
import langfuse from './langfuse.js';
import mistral from './mistral.js';
import novita from './novita.js';
import nvidia from './nvidia.js';
import ollama from './ollama.js';
import openrouter from './openrouter.js';
import perplexity from './perplexity.js';
import piston from './piston.js';
import portkey from './portkey.js';
import sambanova from './sambanova.js';
import serper from './serper.js';
import sourcegraph from './sourcegraph.js';
import tavily from './tavily.js';
import together from './together.js';
import voyage from './voyage.js';
import xai from './xai.js';

export var NODES = [
  ai21, cerebras, cohere, deepseek, e2b, exa, fal, firecrawl, fireworks, helicone, ideogram, jina, langfuse, mistral, novita, nvidia, ollama, openrouter, perplexity, piston, portkey, sambanova, serper, sourcegraph, tavily, together, voyage, xai
];
export default NODES;
