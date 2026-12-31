/* ============================================================
   مزوّدو المحتوى المدفوع — صور وفيديو وصوت
   ------------------------------------------------------------
   كل مزوّد ليه شكل طلب مختلف عن التاني، فمش بينفع يمشي على
   مسار الـchat. الملف ده بياخد (المزوّد، المفتاح، الوصف) ويرجّع
   لينك الناتج أو رسالة الخطأ.

   المفاتيح عمرها ما بتوصل للمتصفح: اللي بينده هو /api/proxy،
   والمفتاح بيتقرا من خزنة التوكنات جوه الـworker.

   كل مزوّد متكتب على أحدث شكل منشور في صفحته الرسمية وقت الكتابة.
   مزوّد من غير مفتاح = 409 no_token من المسار، مش من هنا.
   ============================================================ */

export type MediaAnswer = {
  ok: boolean;
  status: number;
  message?: string;
  url?: string;
  text?: string;
  model?: string;
};

export const MEDIA_PROVIDERS = ["bfl", "ideogram", "runway", "luma", "stability", "elevenlabs"];

const REQ_TIMEOUT = 25000;
const POLL_TOTAL = 45000;
const B64_CAP = 900000; // حد آمن لحجم الرد

function withTimeout(ms: number): { signal: AbortSignal; done: () => void } {
  const ctrl = new AbortController();
  const t = setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, ms);
  return { signal: ctrl.signal, done: () => clearTimeout(t) };
}

async function readJson(res: Response): Promise<any> {
  const raw = await res.text();
  try { return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}

function errMsg(data: any, status: number): string {
  const m =
    (data && data.error && (data.error.message || data.error)) ||
    (data && data.detail) ||
    (data && data.message) ||
    (data && data.errors && data.errors[0] && data.errors[0].message) ||
    "";
  return String(m || ("HTTP " + status)).slice(0, 200);
}

/* ---------- Black Forest Labs: صور/فيديو، بيرجّع polling_url ---------- */
async function bfl(key: string, prompt: string, model: string): Promise<MediaAnswer> {
  const m = model || "flux-pro-1.1";
  const t = withTimeout(REQ_TIMEOUT);
  try {
    const res = await fetch("https://api.bfl.ai/v1/" + encodeURIComponent(m), {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-key": key },
      body: JSON.stringify({ prompt }),
      signal: t.signal,
    });
    const data = await readJson(res);
    if (!res.ok) return { ok: false, status: res.status, message: errMsg(data, res.status), model: m };
    const pollUrl = data && (data.polling_url || data.pollingUrl);
    if (!pollUrl) return { ok: false, status: 502, message: "مفيش polling_url في رد BFL", model: m };

    const started = Date.now();
    while (Date.now() - started < POLL_TOTAL) {
      await new Promise((r) => setTimeout(r, 1500));
      const p = withTimeout(REQ_TIMEOUT);
      try {
        const pr = await fetch(pollUrl, { headers: { "x-key": key }, signal: p.signal });
        const pd = await readJson(pr);
        const st = String((pd && pd.status) || "");
        if (st === "Ready" || st === "succeeded" || st === "Success") {
          const url = (pd && pd.result && (pd.result.sample || pd.result.url || pd.result.image)) || "";
          if (url) return { ok: true, status: 200, url: String(url), model: m };
          return { ok: false, status: 502, message: "خلص التوليد من غير لينك", model: m };
        }
        if (st === "Error" || st === "failed" || st === "Content Moderated") {
          return { ok: false, status: 502, message: String((pd && pd.result && pd.result.error) || "التوليد فشل"), model: m };
        }
      } finally { p.done(); }
    }
    return { ok: false, status: 504, message: "التوليد خد أكتر من 45 ثانية — جرّب تاني", model: m };
  } catch (e: any) {
    return { ok: false, status: 0, message: "مفيش اتصال بـBFL", model: m };
  } finally { t.done(); }
}

/* ---------- Ideogram: بيرجّع لينك مباشر ---------- */
async function ideogram(key: string, prompt: string, model: string): Promise<MediaAnswer> {
  const m = model || "V_2";
  const t = withTimeout(REQ_TIMEOUT);
  try {
    const res = await fetch("https://api.ideogram.ai/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Api-Key": key },
      body: JSON.stringify({ image_request: { prompt, model: m, aspect_ratio: "ASPECT_1_1" } }),
      signal: t.signal,
    });
    const data = await readJson(res);
    if (!res.ok) return { ok: false, status: res.status, message: errMsg(data, res.status), model: m };
    const url = data && data.data && data.data[0] && data.data[0].url;
    if (!url) return { ok: false, status: 502, message: "مفيش لينك صورة في رد Ideogram", model: m };
    return { ok: true, status: 200, url: String(url), model: m };
  } catch (e: any) {
    return { ok: false, status: 0, message: "مفيش اتصال بـIdeogram", model: m };
  } finally { t.done(); }
}

/* ---------- Runway: مهمة وبنسأل عليها ---------- */
async function runway(key: string, prompt: string, model: string): Promise<MediaAnswer> {
  const m = model || "gen4_image";
  const H: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: "Bearer " + key,
    "X-Runway-Version": "2024-11-06",
  };
  const t = withTimeout(REQ_TIMEOUT);
  try {
    const res = await fetch("https://api.dev.runwayml.com/v1/text_to_image", {
      method: "POST",
      headers: H,
      body: JSON.stringify({ promptText: prompt, model: m, ratio: "1080:1080" }),
      signal: t.signal,
    });
    const data = await readJson(res);
    if (!res.ok) return { ok: false, status: res.status, message: errMsg(data, res.status), model: m };
    const id = data && data.id;
    if (!id) return { ok: false, status: 502, message: "مفيش id مهمة في رد Runway", model: m };

    const started = Date.now();
    while (Date.now() - started < POLL_TOTAL) {
      await new Promise((r) => setTimeout(r, 2000));
      const p = withTimeout(REQ_TIMEOUT);
      try {
        const pr = await fetch("https://api.dev.runwayml.com/v1/tasks/" + encodeURIComponent(id), { headers: H, signal: p.signal });
        const pd = await readJson(pr);
        const st = String((pd && pd.status) || "");
        if (st === "SUCCEEDED") {
          const out = (pd && pd.output) || [];
          const url = Array.isArray(out) ? out[0] : "";
          if (url) return { ok: true, status: 200, url: String(url), model: m };
          return { ok: false, status: 502, message: "خلصت المهمة من غير لينك", model: m };
        }
        if (st === "FAILED") {
          return { ok: false, status: 502, message: String((pd && pd.failure) || "المهمة فشلت"), model: m };
        }
      } finally { p.done(); }
    }
    return { ok: false, status: 504, message: "Runway خد أكتر من 45 ثانية", model: m };
  } catch (e: any) {
    return { ok: false, status: 0, message: "مفيش اتصال بـRunway", model: m };
  } finally { t.done(); }
}

/* ---------- Luma: توليد وبنسأل عليه ---------- */
async function luma(key: string, prompt: string, model: string): Promise<MediaAnswer> {
  const m = model || "photon-1";
  const H: Record<string, string> = { "Content-Type": "application/json", Authorization: "Bearer " + key };
  const t = withTimeout(REQ_TIMEOUT);
  try {
    const res = await fetch("https://api.lumalabs.ai/dream-machine/v1/generations", {
      method: "POST",
      headers: H,
      body: JSON.stringify({ prompt, model: m }),
      signal: t.signal,
    });
    const data = await readJson(res);
    if (!res.ok) return { ok: false, status: res.status, message: errMsg(data, res.status), model: m };
    const id = data && data.id;
    if (!id) return { ok: false, status: 502, message: "مفيش id في رد Luma", model: m };

    const started = Date.now();
    while (Date.now() - started < POLL_TOTAL) {
      await new Promise((r) => setTimeout(r, 2000));
      const p = withTimeout(REQ_TIMEOUT);
      try {
        const pr = await fetch("https://api.lumalabs.ai/dream-machine/v1/generations/" + encodeURIComponent(id), { headers: H, signal: p.signal });
        const pd = await readJson(pr);
        const st = String((pd && pd.state) || "");
        if (st === "completed") {
          const url = pd && pd.assets && (pd.assets.image || pd.assets.video);
          if (url) return { ok: true, status: 200, url: String(url), model: m };
          return { ok: false, status: 502, message: "خلص التوليد من غير لينك", model: m };
        }
        if (st === "failed") {
          return { ok: false, status: 502, message: String((pd && pd.failure_reason) || "التوليد فشل"), model: m };
        }
      } finally { p.done(); }
    }
    return { ok: false, status: 504, message: "Luma خد أكتر من 45 ثانية", model: m };
  } catch (e: any) {
    return { ok: false, status: 0, message: "مفيش اتصال بـLuma", model: m };
  } finally { t.done(); }
}

/* ---------- Stability: بيرجّع بايتات الصورة ---------- */
async function stability(key: string, prompt: string, model: string): Promise<MediaAnswer> {
  const m = model || "core";
  const t = withTimeout(REQ_TIMEOUT);
  try {
    const form = new FormData();
    form.append("prompt", prompt);
    form.append("output_format", "png");
    const res = await fetch("https://api.stability.ai/v2beta/stable-image/generate/" + encodeURIComponent(m), {
      method: "POST",
      headers: { Authorization: "Bearer " + key, Accept: "image/*" },
      body: form,
      signal: t.signal,
    });
    if (!res.ok) {
      const data = await readJson(res);
      return { ok: false, status: res.status, message: errMsg(data, res.status), model: m };
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength > B64_CAP) {
      return { ok: false, status: 413, message: "الصورة كبيرة على الرد (" + Math.round(buf.byteLength / 1024) + " كيلو)", model: m };
    }
    let bin = "";
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return { ok: true, status: 200, text: "data:image/png;base64," + btoa(bin), model: m };
  } catch (e: any) {
    return { ok: false, status: 0, message: "مفيش اتصال بـStability", model: m };
  } finally { t.done(); }
}

/* ---------- ElevenLabs: بيرجّع بايتات صوت ---------- */
async function elevenlabs(key: string, prompt: string, model: string): Promise<MediaAnswer> {
  const voice = model || "21m00Tcm4TlvDq8ikWAM";
  const t = withTimeout(REQ_TIMEOUT);
  try {
    const res = await fetch("https://api.elevenlabs.io/v1/text-to-speech/" + encodeURIComponent(voice), {
      method: "POST",
      headers: { "Content-Type": "application/json", "xi-api-key": key },
      body: JSON.stringify({ text: prompt, model_id: "eleven_multilingual_v2" }),
      signal: t.signal,
    });
    if (!res.ok) {
      const data = await readJson(res);
      return { ok: false, status: res.status, message: errMsg(data, res.status), model: voice };
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength > B64_CAP) {
      return { ok: false, status: 413, message: "الصوت كبير على الرد (" + Math.round(buf.byteLength / 1024) + " كيلو)", model: voice };
    }
    let bin = "";
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return { ok: true, status: 200, text: "data:audio/mpeg;base64," + btoa(bin), model: voice };
  } catch (e: any) {
    return { ok: false, status: 0, message: "مفيش اتصال بـElevenLabs", model: voice };
  } finally { t.done(); }
}

export async function callMedia(provider: string, key: string, opts: { prompt: string; model: string }): Promise<MediaAnswer> {
  const prompt = String(opts.prompt || "").slice(0, 4000);
  const model = String(opts.model || "").slice(0, 80);
  if (!prompt) return { ok: false, status: 400, message: "محتاج وصف لللي عايز تعمله" };
  switch (provider) {
    case "bfl": return bfl(key, prompt, model);
    case "ideogram": return ideogram(key, prompt, model);
    case "runway": return runway(key, prompt, model);
    case "luma": return luma(key, prompt, model);
    case "stability": return stability(key, prompt, model);
    case "elevenlabs": return elevenlabs(key, prompt, model);
    default: return { ok: false, status: 400, message: "المزوّد ده مش من مزوّدي المحتوى" };
  }
}
