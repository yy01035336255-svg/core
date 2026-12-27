// نداء شبكة آمن لعُقد الأتمتة — نفس قواعد readlink/jobs في مكان واحد:
// فحص العنوان قبل النداء، فحص DNS بعد التحويل، تحويلات محدودة، سقف حجم، ومهلة.
// بيرجّع شكل Response مبسّط: { ok, status, statusText, headers.get, text }.

import { safeUrl, blockedIp } from "../_shared/net.ts";

const MAX_BYTES = 1_000_000;
const MAX_HOPS = 3;

async function resolvesPublic(host: string): Promise<boolean> {
  for (const type of ["A", "AAAA"]) {
    let data: any = null;
    try {
      const res = await fetch(
        "https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(host) + "&type=" + type,
        { headers: { Accept: "application/dns-json" } },
      );
      if (!res.ok) continue;
      data = await res.json();
    } catch {
      continue;
    }
    for (const answer of (data && data.Answer) || []) {
      if (answer && (answer.type === 1 || answer.type === 28) && blockedIp(String(answer.data))) return false;
    }
  }
  return true;
}

export interface SimpleResponse {
  ok: boolean;
  status: number;
  statusText: string;
  url: string;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
  json(): Promise<any>;
}

export type FetchLike = (url: string, init?: Record<string, any>) => Promise<SimpleResponse>;

export async function safeRequest(startUrl: string, init: Record<string, any> = {}): Promise<SimpleResponse> {
  let current = String(startUrl || "");
  const method = String(init.method || "GET").toUpperCase();
  let body = init.body;
  const baseHeaders: Record<string, string> = {
    "User-Agent": "core-automation/1.0 (+dashboard)",
    ...(init.headers && typeof init.headers === "object" ? init.headers : {}),
  };

  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const url = safeUrl(current);
    if (!url) throw new Error("رابط ممنوع أو مش صح: " + String(current).slice(0, 120));
    const host = new URL(url).hostname;
    if (!(await resolvesPublic(host))) throw new Error("العنوان ده بيرجع لعنوان داخلي — مرفوض.");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: baseHeaders,
        body: method === "GET" || method === "HEAD" ? undefined : body,
        redirect: "manual",
        signal: controller.signal,
      });
    } catch (error) {
      clearTimeout(timer);
      const message = String((error as Error).message || error);
      if (/abort/i.test(message)) throw new Error("الطلب خد وقت أكتر من ١٥ ثانية واتلغى.");
      throw new Error("مش قادر أوصل للرابط: " + message.slice(0, 160));
    }
    clearTimeout(timer);

    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location") || "";
      if (!next) throw new Error("تحويل من غير عنوان.");
      current = new URL(next, url).toString();
      if (response.status === 303 || response.status === 301 || response.status === 302) {
        body = undefined;
      }
      continue;
    }

    const declared = Number(response.headers.get("content-length") || 0);
    if (declared > MAX_BYTES) throw new Error("الرد كبير أوي (أكتر من ١ ميجا).");

    const reader = response.body && response.body.getReader ? response.body.getReader() : null;
    let text = "";
    if (reader) {
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.length;
          if (total > MAX_BYTES) { try { await reader.cancel(); } catch { /* مش مهم */ } break; }
          chunks.push(value);
        }
      }
      const merged = new Uint8Array(Math.min(total, MAX_BYTES));
      let offset = 0;
      for (const chunk of chunks) {
        const slice = chunk.subarray(0, Math.max(0, merged.length - offset));
        merged.set(slice, offset);
        offset += slice.length;
        if (offset >= merged.length) break;
      }
      text = new TextDecoder().decode(merged);
    }

    const headerMap = new Map<string, string>();
    response.headers.forEach((value, key) => headerMap.set(key.toLowerCase(), value));
    return {
      ok: response.ok,
      status: response.status,
      statusText: response.statusText || "",
      url,
      headers: { get: (name: string) => headerMap.get(String(name).toLowerCase()) ?? null },
      text: async () => text,
      json: async () => {
        try { return JSON.parse(text); } catch { throw new Error("الرد مش JSON صح."); }
      },
    };
  }
  throw new Error("تحويلات كتير — وقفت.");
}
