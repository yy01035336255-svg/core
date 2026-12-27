// التحقق من توكن فايربيس جوه الـWorker — من غير أي مفتاح API.
// بنتحقق من التوقيع بمفاتيح جوجل العامة (RS256) بالـWebCrypto، وبنكاش المفاتيح.
// ده بيشتغل من Cloudflare عادي، ومش محتاج مفتاح ولا service account.

const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

type Jwk = { kid: string; kty: string; n: string; e: string; alg?: string };
type Certs = { keys: Record<string, Jwk>; expires: number };
let cached: Certs | null = null;

function b64urlToBytes(input: string): Uint8Array {
  const s = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const bin = atob(s + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64urlToText(input: string): string {
  return new TextDecoder().decode(b64urlToBytes(input));
}

async function getCerts(): Promise<Record<string, Jwk>> {
  const now = Date.now();
  if (cached && cached.expires > now) return cached.keys;
  const res = await fetch(JWKS_URL, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("jwks_unavailable");
  const data = await res.json() as { keys?: Jwk[] };
  const keys: Record<string, Jwk> = {};
  for (const k of (data.keys || [])) if (k && k.kid) keys[k.kid] = k;
  const cc = res.headers.get("cache-control") || "";
  const m = cc.match(/max-age=(\d+)/);
  const ttl = m ? Number(m[1]) * 1000 : 3600 * 1000;
  cached = { keys, expires: now + ttl };
  return keys;
}

export interface FirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

/* بيرمي استثناء لو التوكن مش سليم */
export async function verifyFirebaseIdToken(token: string, projectId: string): Promise<FirebaseUser> {
  if (!token || !projectId) throw new Error("no_token");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("bad_token");

  const header = JSON.parse(b64urlToText(parts[0])) as { alg?: string; kid?: string };
  if (header.alg !== "RS256" || !header.kid) throw new Error("bad_header");

  const keys = await getCerts();
  const jwk = keys[header.kid];
  if (!jwk) throw new Error("unknown_kid");

  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: jwk.kty || "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );

  const signed = new TextEncoder().encode(parts[0] + "." + parts[1]);
  const sig = b64urlToBytes(parts[2]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, signed);
  if (!ok) throw new Error("bad_signature");

  const payload = JSON.parse(b64urlToText(parts[1])) as {
    aud?: string; iss?: string; sub?: string; exp?: number; iat?: number;
    email?: string; email_verified?: boolean;
  };
  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) throw new Error("bad_aud");
  if (payload.iss !== "https://securetoken.google.com/" + projectId) throw new Error("bad_iss");
  if (!payload.sub) throw new Error("bad_sub");
  if (!payload.exp || payload.exp < now) throw new Error("expired");
  if (payload.iat && payload.iat > now + 300) throw new Error("bad_iat");

  return {
    uid: payload.sub,
    email: String(payload.email || "").toLowerCase(),
    emailVerified: payload.email_verified === true,
  };
}

export async function whoami(
  req: Request,
  projectId: string,
  allow: { email?: string; uid?: string },
): Promise<FirebaseUser | null> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  try {
    const user = await verifyFirebaseIdToken(token, projectId);
    const email = (allow.email || "").toLowerCase();
    if (email && user.email === email && user.emailVerified) return user;
    if (allow.uid && user.uid === allow.uid) return user;
    return null;
  } catch {
    return null;
  }
}
