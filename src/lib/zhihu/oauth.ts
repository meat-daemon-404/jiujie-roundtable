import crypto from "node:crypto";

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
  accessToken: string;
  expiresAt: number;
  user: ZhihuUserProfile;
}

const AUTHORIZE_URL = "https://openapi.zhihu.com/authorize";
const TOKEN_URL = "https://openapi.zhihu.com/access_token";
const USER_URL = "https://openapi.zhihu.com/user";

export const SESSION_COOKIE_NAME = "jiujie_sid";
export const OAUTH_STATE_COOKIE_NAME = "jiujie_oauth_state";

// Keep server-side session map on globalThis so Next.js dev HMR doesn't wipe active logins.
const globalForAuth = globalThis as unknown as {
  __jiujieAuthSessions?: Map<string, AuthSession>;
};
const sessionStore =
  globalForAuth.__jiujieAuthSessions ?? (globalForAuth.__jiujieAuthSessions = new Map());

export function getZhihuOAuthConfig(): ZhihuOAuthConfig | null {
  const appId = process.env.ZHIHU_OAUTH_APP_ID?.trim() ?? "";
  const appKey = process.env.ZHIHU_OAUTH_APP_KEY?.trim() ?? "";
  const redirectUri = process.env.ZHIHU_OAUTH_REDIRECT_URI?.trim() ?? "";
  if (!appId || !appKey || !redirectUri) return null;
  return { appId, appKey, redirectUri };
}

const VALID_FORWARDED_HOST_RE =
  /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*|\[[0-9a-fA-F:]+\])(?::([1-9]\d{0,4}))?$/;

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
 * Resolves the public-facing HTTP(S) origin for OAuth redirects behind containers
 * or reverse proxies (avoiding leaking internal bind addresses like 0.0.0.0:3000):
 * 1. Valid http(s) origin from `config.redirectUri`
 * 2. Validated `x-forwarded-proto` + `x-forwarded-host` headers
 * 3. Fallback to `new URL(request.url).origin`
 */
export function resolvePublicOrigin(request: Request, config: ZhihuOAuthConfig | null): string {
  const redirectUri = config?.redirectUri?.trim();
  if (redirectUri) {
    const configuredOrigin = parseHttpOrigin(redirectUri);
    if (configuredOrigin) {
      return configuredOrigin;
    }
  }

  const fallbackOrigin = new URL(request.url).origin;

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ?? "";
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase() ?? "";

  if (forwardedHost && (forwardedProto === "http" || forwardedProto === "https")) {
    const hostMatch = VALID_FORWARDED_HOST_RE.exec(forwardedHost);
    if (hostMatch) {
      const portStr = hostMatch[1];
      const portNum = portStr ? Number(portStr) : null;
      if (portNum === null || (portNum >= 1 && portNum <= 65535)) {
        try {
          const candidate = new URL(`${forwardedProto}://${forwardedHost}`);
          if (
            candidate.protocol === `${forwardedProto}:` &&
            candidate.username === "" &&
            candidate.password === "" &&
            candidate.pathname === "/" &&
            candidate.search === "" &&
            candidate.hash === "" &&
            candidate.hostname.length > 0 &&
            candidate.hostname.length <= 253 &&
            candidate.origin !== "null"
          ) {
            return candidate.origin;
          }
        } catch {
          // Fall back safely on invalid forwarded host.
        }
      }
    }
  }

  return fallbackOrigin;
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

/**
 * Losslessly parses `/user` JSON text so 64-bit integer `uid` (which may exceed
 * Number.MAX_SAFE_INTEGER) is converted to a string before JSON.parse runs.
 */
export function parseZhihuUserLossless(rawJson: string): ZhihuUserProfile | null {
  const safeJson = rawJson.replace(/"uid"\s*:\s*(\d+)/g, '"uid":"$1"');
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(safeJson) as Record<string, unknown>;
  } catch {
    return null;
  }

  // Handle wrapped `{ code: 20000, data: { ... } }` or direct `{ uid, ... }`
  const maybeCode = parsed.code;
  if (typeof maybeCode === "number" && maybeCode !== 0 && maybeCode !== 20000) {
    return null;
  }

  const candidate =
    parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)
      ? (parsed.data as Record<string, unknown>)
      : parsed;

  const uid = candidate.uid !== undefined && candidate.uid !== null ? String(candidate.uid).trim() : "";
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
    avatarPath: typeof candidate.avatar_path === "string" ? candidate.avatar_path : "",
    url: typeof candidate.url === "string" ? candidate.url : "",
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
    cache: "no-store",
  });

  if (!resp.ok) {
    throw new Error(`Zhihu OAuth token HTTP ${resp.status}`);
  }

  const raw = (await resp.json()) as Record<string, unknown>;
  const data =
    raw.data && typeof raw.data === "object" && !Array.isArray(raw.data)
      ? (raw.data as Record<string, unknown>)
      : raw;

  const accessToken = typeof data.access_token === "string" ? data.access_token.trim() : "";
  const expiresIn = typeof data.expires_in === "number" && data.expires_in > 0 ? data.expires_in : 3600;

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
    cache: "no-store",
  });

  if (!resp.ok) {
    throw new Error(`Zhihu /user HTTP ${resp.status}`);
  }

  const rawText = await resp.text();
  const profile = parseZhihuUserLossless(rawText);
  if (!profile) {
    throw new Error("Zhihu /user response missing valid user identity");
  }
  return profile;
}

const MAX_SESSIONS = 2000;

const globalForRevoked = globalThis as unknown as {
  __jiujieRevokedSessions?: Set<string>;
};
const revokedSet =
  globalForRevoked.__jiujieRevokedSessions ??
  (globalForRevoked.__jiujieRevokedSessions = new Set());

function getSessionSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    process.env.ZHIHU_OAUTH_APP_KEY?.trim() ||
    process.env.ROUNDTABLE_SIGNING_SECRET?.trim() ||
    process.env.ZHIHU_ACCESS_SECRET?.trim() ||
    "jiujie-oauth-local-dev-session-secret"
  );
}

function signSessionPayload(encodedPayload: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(encodedPayload)
    .digest("base64url");
}

function encodeStatelessSession(expiresAt: number, user: ZhihuUserProfile): string {
  const payload = Buffer.from(JSON.stringify({ exp: expiresAt, u: user }), "utf8").toString(
    "base64url"
  );
  const sig = signSessionPayload(payload);
  return `v1.${payload}.${sig}`;
}

function decodeStatelessSession(token: string): { expiresAt: number; user: ZhihuUserProfile } | null {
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
    if (typeof parsed.exp !== "number" || !parsed.u || parsed.exp <= Date.now()) return null;
    return { expiresAt: parsed.exp, user: parsed.u };
  } catch {
    return null;
  }
}

function pruneSessions(now: number = Date.now()): void {
  for (const [id, sess] of sessionStore.entries()) {
    if (sess.expiresAt <= now) {
      sessionStore.delete(id);
    }
  }
  while (sessionStore.size >= MAX_SESSIONS) {
    const oldest = sessionStore.keys().next().value;
    if (oldest === undefined) break;
    sessionStore.delete(oldest);
  }
  if (revokedSet.size > MAX_SESSIONS) {
    revokedSet.clear();
  }
}

export function createSession(
  accessToken: string,
  expiresInSec: number,
  user: ZhihuUserProfile
): AuthSession {
  const now = Date.now();
  pruneSessions(now);
  const expiresAt = now + expiresInSec * 1000;
  // Stateless signed token works across serverless/multi-instance deployments without leaking accessToken
  const sessionId = encodeStatelessSession(expiresAt, user);
  const session: AuthSession = {
    sessionId,
    accessToken,
    expiresAt,
    user,
  };
  sessionStore.set(sessionId, session);
  return session;
}

export function getSession(sessionId: string | undefined): AuthSession | null {
  if (!sessionId || revokedSet.has(sessionId)) return null;
  const inMemory = sessionStore.get(sessionId);
  if (inMemory) {
    if (inMemory.expiresAt <= Date.now()) {
      sessionStore.delete(sessionId);
      return null;
    }
    return inMemory;
  }
  const stateless = decodeStatelessSession(sessionId);
  if (!stateless) return null;
  return {
    sessionId,
    accessToken: "",
    expiresAt: stateless.expiresAt,
    user: stateless.user,
  };
}

export function deleteSession(sessionId: string | undefined): void {
  if (sessionId) {
    sessionStore.delete(sessionId);
    revokedSet.add(sessionId);
  }
}
