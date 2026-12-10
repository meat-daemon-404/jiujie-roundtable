import { getEdgeStoreValue, putEdgeStoreValue, resetEdgeStoreForTest } from "@/lib/cache/edge-store";
import { getRuntimeEnv, type RuntimeContext } from "@/server/runtime";

export interface ZhihuOAuthConfig {
  appId: string;
  appKey: string;
  redirectUri: string;
}

export interface ZhihuUserProfile {
  uid: string;
  hashId: string;
  fullname: string;
  gender: string;
  headline: string;
  avatarPath: string;
  url: string;
}

export interface AuthSession {
  sessionId: string;
  expiresAt: number;
  user: ZhihuUserProfile;
}

const AUTHORIZE_URL = "https://openapi.zhihu.com/authorize";
const TOKEN_URL = "https://openapi.zhihu.com/access_token";
const USER_URL = "https://openapi.zhihu.com/user";

export const SESSION_COOKIE_NAME = "jiujie_sid";
export const OAUTH_STATE_COOKIE_NAME = "jiujie_oauth_state";

const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder("utf-8");

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/");
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(`${padded}${"=".repeat(padLen)}`);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  const bytesA = UTF8_ENCODER.encode(a);
  const bytesB = UTF8_ENCODER.encode(b);
  if (bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

async function sha256Base64Url(input: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", UTF8_ENCODER.encode(input));
  return bytesToBase64Url(new Uint8Array(digest));
}

async function hmacSha256Base64Url(secret: string, payload: string): Promise<string> {
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    UTF8_ENCODER.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await globalThis.crypto.subtle.sign("HMAC", key, UTF8_ENCODER.encode(payload));
  return bytesToBase64Url(new Uint8Array(sig));
}

export function getZhihuOAuthConfig(rt?: RuntimeContext): ZhihuOAuthConfig | null {
  const appId = getRuntimeEnv("ZHIHU_OAUTH_APP_ID", rt)?.trim() ?? "";
  const appKey = getRuntimeEnv("ZHIHU_OAUTH_APP_KEY", rt)?.trim() ?? "";
  const redirectUri = getRuntimeEnv("ZHIHU_OAUTH_REDIRECT_URI", rt)?.trim() ?? "";
  if (!appId || !appKey || !redirectUri) return null;
  return { appId, appKey, redirectUri };
}

function parseHttpOrigin(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname &&
      parsed.origin !== "null"
    ) {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed URLs and fall through
  }
  return null;
}

/**
 * Resolves the public-facing HTTP(S) origin for OAuth redirects safely
 * (never trusting client-controlled X-Forwarded-Host / Host headers).
 */
export function resolvePublicOrigin(
  request: Request,
  config: ZhihuOAuthConfig | null,
  rt?: RuntimeContext
): string {
  const redirectUri = config?.redirectUri?.trim();
  if (redirectUri) {
    const configuredOrigin = parseHttpOrigin(redirectUri);
    if (configuredOrigin) {
      return configuredOrigin;
    }
  }

  for (const envOrigin of [
    getRuntimeEnv("APP_PUBLIC_ORIGIN", rt)?.trim(),
    getRuntimeEnv("NEXT_PUBLIC_SITE_URL", rt)?.trim(),
  ]) {
    if (!envOrigin) continue;
    const parsedEnvOrigin = parseHttpOrigin(envOrigin);
    if (parsedEnvOrigin) {
      return parsedEnvOrigin;
    }
  }

  const parsedRequestUrl = new URL(request.url);
  if (
    parsedRequestUrl.hostname === "0.0.0.0" ||
    parsedRequestUrl.hostname === "[::]" ||
    parsedRequestUrl.hostname === "::"
  ) {
    return `http://localhost:${parsedRequestUrl.port || "3000"}`;
  }

  return parsedRequestUrl.origin;
}

export function buildZhihuAuthorizeUrl(config: ZhihuOAuthConfig, state: string): string {
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("app_id", config.appId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  return url.toString();
}

export function generateRandomToken(): string {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

const UPSTREAM_TIMEOUT_MS = 10_000;
const MIN_EXPIRES_IN_SEC = 60;
const MAX_EXPIRES_IN_SEC = 7 * 86400;

const TRUSTED_ZHIHU_UPGRADE_HOST_RE = /(?:^|\.)(?:zhihu\.com|zhimg\.com)$/i;

function sanitizeHttpsUrl(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (!parsed.hostname) return "";
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
    if (parsed.protocol === "http:" && TRUSTED_ZHIHU_UPGRADE_HOST_RE.test(parsed.hostname)) {
      parsed.protocol = "https:";
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}

function truncateChars(value: string, maxLen: number): string {
  const chars = Array.from(value);
  return chars.length <= maxLen ? value : chars.slice(0, maxLen).join("");
}

/**
 * Losslessly parses `/user` JSON text so 64-bit integer `uid` (which may exceed
 * Number.MAX_SAFE_INTEGER) is converted to a string before JSON.parse runs.
 */
export function parseZhihuUserLossless(rawJson: string): ZhihuUserProfile | null {
  const safeJson = rawJson.replace(/"uid"\s*:\s*(\d+)/g, '"uid":"$1"');
  let rawParsed: unknown;
  try {
    rawParsed = JSON.parse(safeJson) as unknown;
  } catch {
    return null;
  }
  if (!rawParsed || typeof rawParsed !== "object" || Array.isArray(rawParsed)) {
    return null;
  }
  const parsed = rawParsed as Record<string, unknown>;

  const maybeCode = parsed.code;
  if (typeof maybeCode === "number" && maybeCode !== 0 && maybeCode !== 20000) {
    return null;
  }

  const candidate =
    parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)
      ? (parsed.data as Record<string, unknown>)
      : parsed;

  const uid =
    typeof candidate.uid === "string" || typeof candidate.uid === "number"
      ? String(candidate.uid).trim()
      : "";
  const hashId = typeof candidate.hash_id === "string" ? candidate.hash_id.trim() : "";
  const fullname = typeof candidate.fullname === "string" ? candidate.fullname.trim() : "";

  if (!uid && !hashId) {
    return null;
  }

  return {
    uid,
    hashId,
    fullname: fullname || "知乎用户",
    gender: typeof candidate.gender === "string" ? candidate.gender : "unknown",
    headline: typeof candidate.headline === "string" ? candidate.headline : "",
    avatarPath: sanitizeHttpsUrl(candidate.avatar_path),
    url: sanitizeHttpsUrl(candidate.url),
  };
}

export async function exchangeAuthorizationCode(
  config: ZhihuOAuthConfig,
  authorizationCode: string,
  fetchImpl: typeof fetch = (input, init) => globalThis.fetch(input, init)
): Promise<{ accessToken: string; expiresInSec: number }> {
  const form = new URLSearchParams();
  form.set("app_id", config.appId);
  form.set("app_key", config.appKey);
  form.set("grant_type", "authorization_code");
  form.set("redirect_uri", config.redirectUri);
  form.set("code", authorizationCode);

  const resp = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    cache: "no-store",
  });

  if (!resp.ok) {
    await resp.body?.cancel().catch(() => {});
    throw new Error(`Zhihu OAuth token HTTP ${resp.status}`);
  }

  let raw: Record<string, unknown>;
  try {
    const parsed = (await resp.json()) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("non-object token payload");
    }
    raw = parsed as Record<string, unknown>;
  } catch {
    throw new Error(`Zhihu OAuth token returned invalid JSON (HTTP ${resp.status})`);
  }
  const data =
    raw.data && typeof raw.data === "object" && !Array.isArray(raw.data)
      ? (raw.data as Record<string, unknown>)
      : raw;

  const accessToken = typeof data.access_token === "string" ? data.access_token.trim() : "";
  const rawExpiresIn =
    typeof data.expires_in === "number"
      ? data.expires_in
      : typeof data.expires_in === "string" && data.expires_in.trim() !== ""
        ? Number(data.expires_in.trim())
        : NaN;
  const expiresIn =
    Number.isFinite(rawExpiresIn) && rawExpiresIn > 0
      ? Math.min(MAX_EXPIRES_IN_SEC, Math.max(MIN_EXPIRES_IN_SEC, Math.floor(rawExpiresIn)))
      : 3600;

  if (!accessToken) {
    throw new Error("Zhihu OAuth token exchange returned no access_token");
  }

  return { accessToken, expiresInSec: expiresIn };
}

export async function fetchZhihuUserProfile(
  accessToken: string,
  fetchImpl: typeof fetch = (input, init) => globalThis.fetch(input, init)
): Promise<ZhihuUserProfile> {
  const resp = await fetchImpl(USER_URL, {
    method: "GET",
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    cache: "no-store",
  });

  if (!resp.ok) {
    await resp.body?.cancel().catch(() => {});
    throw new Error(`Zhihu /user HTTP ${resp.status}`);
  }

  const rawText = await resp.text();
  const profile = parseZhihuUserLossless(rawText);
  if (!profile) {
    throw new Error("Zhihu /user response missing valid user identity");
  }
  return profile;
}

const MAX_REVOKED = 4000;
const KV_REVOKED_PREFIX = "revoked:";

const globalForRevoked = globalThis as unknown as {
  __jiujieRevokedSessions?: Map<string, number>;
  __jiujieEphemeralOAuthSecret?: string;
};

function getRevokedMap(): Map<string, number> {
  if (!(globalForRevoked.__jiujieRevokedSessions instanceof Map)) {
    globalForRevoked.__jiujieRevokedSessions = new Map<string, number>();
  }
  return globalForRevoked.__jiujieRevokedSessions;
}

export function clearLocalRevokedCacheForTest(): void {
  getRevokedMap().clear();
  resetEdgeStoreForTest({ preserveKv: true });
}

function getSessionSecret(rt?: RuntimeContext): string {
  // Never reuse ZHIHU_ACCESS_SECRET for OAuth session cookies
  const configured =
    getRuntimeEnv("APP_SESSION_SECRET", rt)?.trim() ||
    getRuntimeEnv("SESSION_SECRET", rt)?.trim() ||
    getRuntimeEnv("ZHIHU_OAUTH_APP_KEY", rt)?.trim() ||
    getRuntimeEnv("ROUNDTABLE_SIGNING_SECRET", rt)?.trim();
  if (configured) {
    return configured;
  }
  if (getRuntimeEnv("NODE_ENV", rt) === "production") {
    if (!globalForRevoked.__jiujieEphemeralOAuthSecret) {
      const rand = new Uint8Array(32);
      globalThis.crypto.getRandomValues(rand);
      globalForRevoked.__jiujieEphemeralOAuthSecret = bytesToHex(rand);
      console.warn(
        "[zhihu/oauth] No signing secret configured in production; generated an ephemeral per-isolate secret. Set APP_SESSION_SECRET or SESSION_SECRET for persistent sessions."
      );
    }
    return globalForRevoked.__jiujieEphemeralOAuthSecret;
  }
  return "jiujie-oauth-local-dev-session-secret";
}

async function encodeStatelessSession(
  expiresAt: number,
  user: ZhihuUserProfile,
  rt?: RuntimeContext
): Promise<string> {
  const compactUser: ZhihuUserProfile = {
    uid: user.uid,
    hashId: user.hashId,
    fullname: truncateChars(user.fullname, 40),
    gender: user.gender,
    headline: truncateChars(user.headline, 80),
    avatarPath: sanitizeHttpsUrl(user.avatarPath),
    url: sanitizeHttpsUrl(user.url),
  };
  const payload = bytesToBase64Url(
    UTF8_ENCODER.encode(JSON.stringify({ exp: expiresAt, u: compactUser }))
  );
  const sig = await hmacSha256Base64Url(getSessionSecret(rt), payload);
  return `v1.${payload}.${sig}`;
}

async function decodeStatelessSession(
  token: string,
  now: number = Date.now(),
  rt?: RuntimeContext
): Promise<{ expiresAt: number; user: ZhihuUserProfile } | null> {
  if (!token.startsWith("v1.")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  const expected = await hmacSha256Base64Url(getSessionSecret(rt), payload);
  if (!constantTimeStringEqual(expected, sig)) return null;
  try {
    const rawBytes = base64UrlToBytes(payload);
    if (!rawBytes) return null;
    const parsed = JSON.parse(UTF8_DECODER.decode(rawBytes)) as {
      exp?: number;
      u?: ZhihuUserProfile;
    };
    if (typeof parsed.exp !== "number" || !parsed.u || parsed.exp <= now) return null;
    return { expiresAt: parsed.exp, user: parsed.u };
  } catch {
    return null;
  }
}

function pruneRevoked(now: number = Date.now()): void {
  const revokedMap = getRevokedMap();
  for (const [key, expiresAt] of revokedMap.entries()) {
    if (expiresAt <= now) {
      revokedMap.delete(key);
    }
  }
  while (revokedMap.size >= MAX_REVOKED) {
    const oldest = revokedMap.keys().next().value;
    if (oldest === undefined) break;
    revokedMap.delete(oldest);
  }
}

/**
 * Issues a purely stateless Web Crypto HMAC-signed session token (`v1.<payload>.<sig>`).
 * No OAuth access_token is ever retained in server RAM or exposed in cookies.
 */
export async function createSession(
  expiresInSec: number,
  user: ZhihuUserProfile,
  rt?: RuntimeContext
): Promise<AuthSession> {
  const now = Date.now();
  pruneRevoked(now);
  const expiresAt = now + expiresInSec * 1000;
  const sessionId = await encodeStatelessSession(expiresAt, user, rt);
  const decoded = await decodeStatelessSession(sessionId, now, rt);
  return {
    sessionId,
    expiresAt,
    user: decoded?.user ?? user,
  };
}

export async function getSession(
  sessionId: string | undefined,
  rt?: RuntimeContext
): Promise<AuthSession | null> {
  if (!sessionId) return null;
  const now = Date.now();
  const fp = await sha256Base64Url(sessionId);
  const revokedMap = getRevokedMap();
  const revokedUntil = revokedMap.get(fp);
  if (revokedUntil !== undefined) {
    if (revokedUntil > now) return null;
    revokedMap.delete(fp);
  }
  const stateless = await decodeStatelessSession(sessionId, now, rt);
  if (!stateless) return null;
  return {
    sessionId,
    expiresAt: stateless.expiresAt,
    user: stateless.user,
  };
}

export async function isSessionRevokedCrossIsolate(
  sessionId: string | undefined,
  rt?: RuntimeContext
): Promise<boolean> {
  if (!sessionId) return false;
  const now = Date.now();
  const fp = await sha256Base64Url(sessionId);
  const revokedMap = getRevokedMap();
  const revokedUntil = revokedMap.get(fp);
  if (revokedUntil !== undefined) {
    if (revokedUntil > now) return true;
    revokedMap.delete(fp);
  }
  if (rt?.kv) {
    try {
      const kvFlag = await rt.kv.get(`${KV_REVOKED_PREFIX}${fp}`, "text");
      if (kvFlag) {
        revokedMap.set(fp, now + 60_000);
        return true;
      }
    } catch {
      // Fall through to EdgeStore check
    }
  }
  const edgeRevoked = await getEdgeStoreValue<boolean>("oauth_revoked", fp, rt, { useKv: false });
  return edgeRevoked === true;
}

export async function getSessionVerifiedCrossIsolate(
  sessionId: string | undefined,
  rt?: RuntimeContext
): Promise<AuthSession | null> {
  const session = await getSession(sessionId, rt);
  if (!session) return null;
  if (await isSessionRevokedCrossIsolate(sessionId, rt)) {
    return null;
  }
  return session;
}

export async function revokeSessionCrossIsolate(
  sessionId: string | undefined,
  rt?: RuntimeContext
): Promise<void> {
  if (!sessionId) return;
  const now = Date.now();
  const stateless = await decodeStatelessSession(sessionId, now, rt);
  if (stateless && stateless.expiresAt > now) {
    pruneRevoked(now);
    const fp = await sha256Base64Url(sessionId);
    getRevokedMap().set(fp, stateless.expiresAt);
    const remainingSec = Math.max(60, Math.ceil((stateless.expiresAt - now) / 1000));
    const writes: Promise<unknown>[] = [];
    if (rt?.kv) {
      writes.push(
        rt.kv
          .put(`${KV_REVOKED_PREFIX}${fp}`, "1", { expirationTtl: remainingSec })
          .catch(() => undefined)
      );
    }
    writes.push(
      putEdgeStoreValue("oauth_revoked", fp, true, remainingSec, rt, {
        useKv: false,
        bypassWriteGuard: true,
      }).catch(() => undefined)
    );
    await Promise.allSettled(writes);
  }
}

export const deleteSession = revokeSessionCrossIsolate;
