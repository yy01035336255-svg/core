// جلب آمن للينكات: منع SSRF (عناوين داخلية)، فحص DNS، تحويلات محدودة، وسقف حجم.
// نفس منطق readlink، في مكان مشترك عشان jobs تستعمله من غير تكرار.

const ALLOWED_PORTS = ["", "80", "443", "8080", "8443"];

function parseIpv6(ip: string): number[] | null {
  let raw = String(ip || "").trim().toLowerCase();
  if (!raw || raw.indexOf("%") !== -1) return null;
  if (raw.indexOf(".") !== -1) {
    const at = raw.lastIndexOf(":");
    if (at < 0) return null;
    const v4 = raw.slice(at + 1).match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (!v4) return null;
    const octets = v4.slice(1).map(Number);
    if (octets.some((n) => n > 255)) return null;
    const high = ((octets[0] << 8) | octets[1]).toString(16);
    const low = ((octets[2] << 8) | octets[3]).toString(16);
    raw = raw.slice(0, at) + ":" + high + ":" + low;
  }
  const halves = raw.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - left.length - right.length;
  if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 1)) return null;
  const groups = left.concat(Array(Math.max(0, missing)).fill("0"), right);
  if (groups.length !== 8 || groups.some((part) => !/^[0-9a-f]{1,4}$/.test(part))) return null;
  return groups.map((part) => parseInt(part, 16));
}

export function blockedIp(ip: string): boolean {
  const v = String(ip || "").trim().toLowerCase();
  if (!v) return true;
  const v4 = v.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b, c] = v4.slice(1).map(Number);
    if (v4.slice(1).some((part) => Number(part) > 255)) return true;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0 && c === 0) return true;
    if (a === 192 && b === 0 && c === 2) return true;
    if (a === 192 && b === 88 && c === 99) return true;
    if (a === 192 && b === 31 && c === 196) return true;
    if (a === 192 && b === 52 && c === 193) return true;
    if (a === 192 && b === 175 && c === 48) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && c === 100) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a >= 224) return true;
    return false;
  }
  if (v.indexOf(":") > -1) {
    const words = parseIpv6(v);
    if (!words) return true;
    // Only global-unicast 2000::/3 is accepted; this rejects ULA, link-local,
    // loopback, unspecified, multicast, mapped, translated and reserved space.
    if ((words[0] & 0xe000) !== 0x2000) return true;
    // IETF special-purpose, benchmark, 6to4, and documentation ranges.
    if (words[0] === 0x2001 && words[1] <= 0x01ff) return true;
    if (words[0] === 0x2001 && words[1] === 0x0db8) return true;
    if (words[0] === 0x2001 && words[1] === 0x0002) return true;
    if (words[0] === 0x2002) return true;
    if (words[0] === 0x3fff && (words[1] & 0xfff0) === 0) return true;
    return false;
  }
  return true;
}

export function blockedHost(host: string): boolean {
  const h = String(host || "").toLowerCase().replace(/\.$/, "");
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (h === "metadata.google.internal" || h === "metadata") return true;
  if (/^[\d.]+$/.test(h) || h.indexOf(":") > -1) return blockedIp(h);
  return false;
}

interface DnsRecords { cnames: string[]; addresses: string[] }

function cnameHost(value: unknown): string {
  const raw = String(value || "").trim().toLowerCase();
  const host = raw.replace(/\.$/, "");
  if (!host || host.length > 253 || !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))*$/.test(host)) return "";
  if (blockedHost(host)) return "";
  return host;
}

async function queryDns(host: string, type: "A" | "AAAA", deadline: number): Promise<DnsRecords | null> {
  const remaining = deadline - Date.now();
  if (remaining <= 0) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(4000, remaining));
  try {
    const r = await fetch(
      "https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(host) + "&type=" + type,
      { signal: controller.signal, headers: { Accept: "application/dns-json" } },
    );
    if (!r.ok) return null;
    const data: any = await r.json();
    if (!data || Number(data.Status) !== 0 || (data.Answer !== undefined && data.Answer !== null && !Array.isArray(data.Answer))) return null;
    const cnames: string[] = [];
    const addresses: string[] = [];
    for (const answer of (data.Answer || [])) {
      if (!answer || typeof answer !== "object") return null;
      const answerType = Number(answer.type);
      if (answerType === 5) {
        const target = cnameHost(answer.data);
        if (!target) return null;
        cnames.push(target);
      } else if (answerType === 1 || answerType === 28) {
        const address = String(answer.data || "");
        if (!address || blockedIp(address)) return null;
        addresses.push(address);
      }
    }
    return { cnames, addresses };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function resolvesPublic(host: string, deadline: number): Promise<boolean> {
  const start = String(host || "").trim().toLowerCase().replace(/\.$/, "");
  if (!start || blockedHost(start) || Date.now() >= deadline) return false;
  const pending = [start];
  const seen = new Set<string>();
  let addressCount = 0;
  while (pending.length) {
    const current = pending.shift()!;
    if (blockedHost(current) || seen.has(current) || seen.size >= 16 || Date.now() >= deadline) return false;
    seen.add(current);
    const [a, aaaa] = await Promise.all([queryDns(current, "A", deadline), queryDns(current, "AAAA", deadline)]);
    if (!a || !aaaa) return false;
    addressCount += a.addresses.length + aaaa.addresses.length;
    const targets = new Set(a.cnames.concat(aaaa.cnames));
    if (targets.size > 1) return false;
    if (targets.size === 0 && a.addresses.length + aaaa.addresses.length === 0) return false;
    for (const target of targets) {
      if (seen.has(target)) return false;
      pending.push(target);
    }
  }
  return addressCount > 0;
}

export function safeUrl(value: unknown): string {
  const raw = String(value || "").trim();
  if (!/^https?:\/\//i.test(raw) || raw.length > 500) return "";
  let u: URL;
  try { u = new URL(raw); } catch { return ""; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return "";
  if (u.username || u.password) return "";
  if (blockedHost(u.hostname)) return "";
  if (ALLOWED_PORTS.indexOf(u.port) === -1) return "";
  return u.toString();
}

const MAX_BYTES = 1_000_000;

export interface SafeResult { response: Response; text: string; ms: number }

export async function safeFetch(start: string): Promise<SafeResult> {
  let current = start;
  const deadline = Date.now() + 12000;
  for (let hop = 0; hop < 4; hop++) {
    const url = safeUrl(current);
    if (!url) throw new Error("رابط ممنوع أو مش صح.");
    const host = new URL(url).hostname;
    if (!(await resolvesPublic(host, deadline))) throw new Error("العنوان مش متأكد إنه عام.");
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error("مهلة جلب الصفحة انتهت.");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remaining);
    const started = Date.now();
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        redirect: "manual",
        headers: {
          "User-Agent": "core-jobs/1.0 (+dashboard)",
          "Accept": "text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.5",
        },
      });
      if (response.status >= 300 && response.status < 400) {
        const next = response.headers.get("location") || "";
        if (!next) throw new Error("تحويل من غير عنوان.");
        current = new URL(next, url).toString();
        continue;
      }
      const length = Number(response.headers.get("content-length") || 0);
      if (length > MAX_BYTES) throw new Error("الصفحة كبيرة أوي.");
      const reader = response.body && response.body.getReader ? response.body.getReader() : null;
      if (!reader) return { response, text: "", ms: Date.now() - started };
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.length;
          if (total > MAX_BYTES) { try { await reader.cancel(); } catch { /* ignore */ } break; }
          chunks.push(value);
        }
      }
      if (total > MAX_BYTES) return { response, text: "", ms: Date.now() - started };
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.length; }
      return { response, text: new TextDecoder().decode(merged), ms: Date.now() - started };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("تحويلات كتير — وقفت.");
}

export function stripHtml(html: string): string {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<\/(p|div|h[1-6]|li|br)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
