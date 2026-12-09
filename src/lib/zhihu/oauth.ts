import crypto from "node:crypto";
import { edgeCacheGetValue, edgeCachePutValue } from "@/lib/cache/edge-cache";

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

export function getZhihuOAuthConfig(): ZhihuOAuthConfig | null {
  const appId = process.env.ZHIHU_OAUTH_APP_ID?.trim() ?? "";
  const appKey = process.env.ZHIHU_OAUTH_APP_KEY?.trim() ?? "";
  const redirectUri = process.env.ZHIHU_OAUTH_REDIRECT_URI?.trim() ?? "";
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
    // Ignore malformed URLs and fall through to next resolution source.
  }
  return null;
}

/**
 * Resolves the public-facing HTTP(S) origin for OAuth redirects safely
 * (never trusting client-controlled X-Forwarded-Host / Host headers):
 * 1. Valid http(s) origin from `config.redirectUri`
 * 2. Explicit `process.env.APP_PUBLIC_ORIGIN` (if valid http/https URL)
 * 3. Fallback to `new URL(request.url).origin` (normalizing bind-all hosts `0.0.0.0` / `[::]` to `http://localhost:${port || 3000}`)
 */
export function resolvePublicOrigin(request: Request, config: ZhihuOAuthConfig | null): string {
  const redirectUri = config?.redirectUri?.trim();
  if (redirectUri) {
    const configuredOrigin = parseHttpOrigin(redirectUri);
    if (configuredOrigin) {
      return configuredOrigin;
    }
  }

  for (const envOrigin of [
    process.env.APP_PUBLIC_ORIGIN?.trim(),
    process.env.NEXT_PUBLIC_SITE_URL?.trim(),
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
  return crypto.randomBytes(24).toString("base64url");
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

  // Handle wrapped `{ code: 20000, data: { ... } }` or direct `{ uid, ... }`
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
  fetchImpl: typeof fetch = fetch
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
  fetchImpl: typeof fetch = fetch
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

const globalForRevoked = globalThis as unknown as {
  __jiujieRevokedSessions?: Map<string, number>;
  __jiujieEphemeralOAuthSecret?: string;
};
const revokedMap: Map<string, number> =
  globalForRevoked.__jiujieRevokedSessions instanceof Map
    ? globalForRevoked.__jiujieRevokedSessions
    : (globalForRevoked.__jiujieRevokedSessions = new Map<string, number>());

function tokenFingerprint(sessionId: string): string {
  return crypto.createHash("sha256").update(sessionId, "utf8").digest("base64url");
}

function getSessionSecret(): string {
  const configured =
    process.env.SESSION_SECRET?.trim() ||
    process.env.ZHIHU_OAUTH_APP_KEY?.trim() ||
    process.env.ROUNDTABLE_SIGNING_SECRET?.trim() ||
    process.env.ZHIHU_ACCESS_SECRET?.trim();
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    if (!globalForRevoked.__jiujieEphemeralOAuthSecret) {
      globalForRevoked.__jiujieEphemeralOAuthSecret = crypto.randomBytes(32).toString("hex");
      console.warn(
        "[zhihu/oauth] No signing secret configured in production; generated an ephemeral per-process secret. Set SESSION_SECRET for persistent sessions."
      );
    }
    return globalForRevoked.__jiujieEphemeralOAuthSecret;
  }
  return "jiujie-oauth-local-dev-session-secret";
}

function signSessionPayload(encodedPayload: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(encodedPayload)
    .digest("base64url");
}

function encodeStatelessSession(expiresAt: number, user: ZhihuUserProfile): string {
  const compactUser: ZhihuUserProfile = {
    uid: user.uid,
    hashId: user.hashId,
    fullname: truncateChars(user.fullname, 40),
    gender: user.gender,
    headline: truncateChars(user.headline, 80),
    avatarPath: sanitizeHttpsUrl(user.avatarPath),
    url: sanitizeHttpsUrl(user.url),
  };
  const payload = Buffer.from(JSON.stringify({ exp: expiresAt, u: compactUser }), "utf8").toString(
    "base64url"
  );
  const sig = signSessionPayload(payload);
  return `v1.${payload}.${sig}`;
}

function decodeStatelessSession(
  token: string,
  now: number = Date.now()
): { expiresAt: number; user: ZhihuUserProfile } | null {
  if (!token.startsWith("v1.")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  const expected = signSessionPayload(payload);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(sig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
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
 * Issues a purely stateless HMAC-signed session token (`v1.<payload>.<sig>`).
 * No OAuth access_token is ever retained in server RAM or exposed in cookies.
 */
export function createSession(expiresInSec: number, user: ZhihuUserProfile): AuthSession {
  const now = Date.now();
  pruneRevoked(now);
  const expiresAt = now + expiresInSec * 1000;
  const sessionId = encodeStatelessSession(expiresAt, user);
  const decoded = decodeStatelessSession(sessionId, now);
  return {
    sessionId,
    expiresAt,
    user: decoded?.user ?? user,
  };
}

export function getSession(sessionId: string | undefined): AuthSession | null {
  if (!sessionId) return null;
  const now = Date.now();
  const fp = tokenFingerprint(sessionId);
  const revokedUntil = revokedMap.get(fp);
  if (revokedUntil !== undefined) {
    if (revokedUntil > now) return null;
    revokedMap.delete(fp);
  }
  const stateless = decodeStatelessSession(sessionId, now);
  if (!stateless) return null;
  return {
    sessionId,
    expiresAt: stateless.expiresAt,
    user: stateless.user,
  };
}

export async function isSessionRevokedAtEdge(sessionId: string | undefined): Promise<boolean> {
  if (!sessionId) return false;
  const now = Date.now();
  const fp = tokenFingerprint(sessionId);
  const revokedUntil = revokedMap.get(fp);
  if (revokedUntil !== undefined) {
    if (revokedUntil > now) return true;
    revokedMap.delete(fp);
  }
  const edgeRevoked = await edgeCacheGetValue<boolean>("oauth_revoked", fp);
  return edgeRevoked === true;
}

export async function getSessionVerifiedCrossIsolate(
  sessionId: string | undefined
): Promise<AuthSession | null> {
  const session = getSession(sessionId);
  if (!session) return null;
  if (await isSessionRevokedAtEdge(sessionId)) {
    return null;
  }
  return session;
}

export function deleteSession(sessionId: string | undefined): void {
  if (!sessionId) return;
  const now = Date.now();
  const stateless = decodeStatelessSession(sessionId, now);
  if (stateless && stateless.expiresAt > now) {
    pruneRevoked(now);
    const fp = tokenFingerprint(sessionId);
    revokedMap.set(fp, stateless.expiresAt);
    const remainingSec = Math.max(60, Math.ceil((stateless.expiresAt - now) / 1000));
    edgeCachePutValue("oauth_revoked", fp, true, remainingSec);
  }
}
