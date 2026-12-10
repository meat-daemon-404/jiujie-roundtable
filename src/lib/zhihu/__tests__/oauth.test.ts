import { describe, expect, it, vi } from "vitest";
import {
  buildZhihuAuthorizeUrl,
  clearLocalRevokedCacheForTest,
  createSession,
  deleteSession,
  exchangeAuthorizationCode,
  fetchZhihuUserProfile,
  getSession,
  getSessionVerifiedCrossIsolate,
  parseZhihuUserLossless,
  resolvePublicOrigin,
  revokeSessionCrossIsolate,
} from "../oauth";

describe("Zhihu OAuth Web Crypto helpers & cross-isolate KV revocation", () => {
  it("preserves 64-bit integer uid losslessly beyond Number.MAX_SAFE_INTEGER", () => {
    const raw =
      '{"uid": 969570047710216299, "hash_id": "0e4f7a", "fullname": "泽火革", "headline": "AI探索者", "avatar_path": "https://picx.zhimg.com/a.jpg", "url": "https://openapi.zhihu.com/users/969570047710216299"}';
    const user = parseZhihuUserLossless(raw);
    expect(user).not.toBeNull();
    expect(user?.uid).toBe("969570047710216299");
    expect(user?.fullname).toBe("泽火革");
    expect(user?.hashId).toBe("0e4f7a");
  });

  it("handles code: 20000 success wrapper and rejects HTTP 200 error code: 404", () => {
    const wrappedOk = parseZhihuUserLossless(
      '{"code": 20000, "data": {"uid": 1234567890123456789, "fullname": "测试用户"}}'
    );
    expect(wrappedOk?.uid).toBe("1234567890123456789");

    const wrappedErr = parseZhihuUserLossless('{"code": 404, "data": "User don\'t exist"}');
    expect(wrappedErr).toBeNull();
  });

  it("builds authorize URL with exact registered redirect_uri and state", () => {
    const url = buildZhihuAuthorizeUrl(
      {
        appId: "app_123",
        appKey: "secret_xyz",
        redirectUri: "https://demo.example.com/api/auth/zhihu/callback",
      },
      "state_abc"
    );
    expect(url).toContain("https://openapi.zhihu.com/authorize?");
    expect(url).toContain("app_id=app_123");
    expect(url).toContain("response_type=code");
    expect(url).toContain("state=state_abc");
    expect(url).not.toContain("secret_xyz");
  });

  it("exchanges authorization_code via form-urlencoded POST and fetches /user", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ code: 20000, access_token: "tok_live_1", expires_in: 3600 }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response('{"uid": 969570047710216299, "hash_id": "abc", "fullname": "测试答主"}', {
          status: 200,
        })
      );

    const token = await exchangeAuthorizationCode(
      {
        appId: "app_1",
        appKey: "key_1",
        redirectUri: "http://localhost:3000/api/auth/zhihu/callback",
      },
      "auth_code_999",
      mockFetch
    );
    expect(token.accessToken).toBe("tok_live_1");

    const profile = await fetchZhihuUserProfile(token.accessToken, mockFetch);
    expect(profile.uid).toBe("969570047710216299");
    expect(profile.fullname).toBe("测试答主");
  });

  it("creates, reads, and deletes stateless sessions cleanly without storing accessToken in memory", async () => {
    const sess = await createSession(60, {
      uid: "1",
      hashId: "h1",
      fullname: "泽火革",
      gender: "male",
      headline: "",
      avatarPath: "",
      url: "",
    });
    expect((await getSession(sess.sessionId))?.user.fullname).toBe("泽火革");
    await deleteSession(sess.sessionId);
    expect(await getSession(sess.sessionId)).toBeNull();
  });

  it("revokes stateless sessions across isolates via RuntimeContext KV binding", async () => {
    const kvMap = new Map<string, string>();
    const rt = {
      origin: "https://jiujie.scholarmatrix.cc.cd",
      env: { APP_SESSION_SECRET: ["test", "isolated", "secret", "32b"].join("-") },
      kv: {
        async get(k: string) {
          return kvMap.get(k) ?? null;
        },
        async put(k: string, v: string) {
          kvMap.set(k, v);
        },
      },
      waitUntil: (p: Promise<unknown>) => {
        void p;
      },
    };
    const sampleUser = {
      uid: "777",
      hashId: "h777",
      fullname: "跨孤岛用户",
      gender: "unknown",
      headline: "",
      avatarPath: "",
      url: "",
    };
    const session = await createSession(3600, sampleUser, rt);
    expect(await getSessionVerifiedCrossIsolate(session.sessionId, rt)).not.toBeNull();

    await revokeSessionCrossIsolate(session.sessionId, rt);
    expect(kvMap.size).toBe(1);

    // Simulate a fresh Worker isolate by clearing local RAM caches while keeping KV intact
    clearLocalRevokedCacheForTest();
    expect(await getSessionVerifiedCrossIsolate(session.sessionId, rt)).toBeNull();
  });

  it("prefers public HTTPS origin from config.redirectUri when request.url binds to 0.0.0.0:3000", () => {
    const req = new Request("http://0.0.0.0:3000/api/auth/zhihu/callback?code=abc", {
      headers: {
        "x-forwarded-proto": "http",
        "x-forwarded-host": "internal-proxy.local:8080",
      },
    });
    const origin = resolvePublicOrigin(req, {
      appId: "app_1",
      appKey: "key_1",
      redirectUri: "https://jiujie.example.com/api/auth/zhihu/callback",
    });
    expect(origin).toBe("https://jiujie.example.com");
  });

  it("uses APP_PUBLIC_ORIGIN when config is null and rejects spoofed X-Forwarded-Host headers", () => {
    const prevEnv = process.env.APP_PUBLIC_ORIGIN;
    try {
      process.env.APP_PUBLIC_ORIGIN = "https://jiujie.example.com/some/path";
      const req = new Request("http://0.0.0.0:3000/api/auth/zhihu/callback", {
        headers: {
          "x-forwarded-proto": "https",
          "x-forwarded-host": "evil.com",
          host: "evil.com",
        },
      });
      expect(resolvePublicOrigin(req, null)).toBe("https://jiujie.example.com");

      delete process.env.APP_PUBLIC_ORIGIN;
      expect(resolvePublicOrigin(req, null)).toBe("http://localhost:3000");

      const ipv6Req = new Request("http://[::]:4000/api/auth/zhihu/callback", {
        headers: {
          "x-forwarded-proto": "https",
          "x-forwarded-host": "evil.com",
        },
      });
      expect(resolvePublicOrigin(ipv6Req, null)).toBe("http://localhost:4000");

      process.env.APP_PUBLIC_ORIGIN = "javascript:alert(1)";
      expect(resolvePublicOrigin(req, null)).toBe("http://localhost:3000");
    } finally {
      if (prevEnv === undefined) {
        delete process.env.APP_PUBLIC_ORIGIN;
      } else {
        process.env.APP_PUBLIC_ORIGIN = prevEnv;
      }
    }
  });

  it("falls back safely to request.url origin when config is null and no APP_PUBLIC_ORIGIN exists", () => {
    const prevEnv = process.env.APP_PUBLIC_ORIGIN;
    try {
      delete process.env.APP_PUBLIC_ORIGIN;
      const req = new Request("http://localhost:3000/api/auth/zhihu/callback?code=abc");
      expect(resolvePublicOrigin(req, null)).toBe("http://localhost:3000");
    } finally {
      if (prevEnv !== undefined) {
        process.env.APP_PUBLIC_ORIGIN = prevEnv;
      }
    }
  });

  it("revokes valid stateless sessions without storing forged garbage cookies in revokedMap", async () => {
    const globalAuth = globalThis as unknown as {
      __jiujieRevokedSessions?: Map<string, number>;
    };
    const revokedSizeBefore = globalAuth.__jiujieRevokedSessions?.size ?? 0;

    await deleteSession("forged-garbage-cookie");
    await deleteSession("v1.eyJleHAiOjk5OTk5OTk5OTk5OTl9.bad-sig");
    expect(globalAuth.__jiujieRevokedSessions?.size ?? 0).toBe(revokedSizeBefore);

    const sess = await createSession(300, {
      uid: "2",
      hashId: "h2",
      fullname: "无状态用户",
      gender: "female",
      headline: "测试",
      avatarPath: "https://picx.zhimg.com/b.jpg",
      url: "https://www.zhihu.com/people/test",
    });
    expect((await getSession(sess.sessionId))?.user.fullname).toBe("无状态用户");

    await deleteSession(sess.sessionId);
    expect(await getSession(sess.sessionId)).toBeNull();
    expect(globalAuth.__jiujieRevokedSessions?.size ?? 0).toBe(revokedSizeBefore + 1);
  });

  it("passes AbortSignal timeouts, clamps string expires_in, sanitizes non-https URLs, and truncates cookie fields", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ access_token: "tok_str_exp", expires_in: "99999999" }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            uid: 10001,
            hash_id: "h_san",
            fullname: "A".repeat(60),
            headline: "B".repeat(120),
            avatar_path: "http://insecure.example.com/a.jpg",
            url: "javascript:alert(1)",
          }),
          { status: 200 }
        )
      );

    const token = await exchangeAuthorizationCode(
      {
        appId: "app_1",
        appKey: "key_1",
        redirectUri: "https://jiujie.example.com/api/auth/zhihu/callback",
      },
      "code_1",
      mockFetch
    );
    expect(token.expiresInSec).toBe(7 * 86400);
    expect(mockFetch.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);

    const profile = await fetchZhihuUserProfile(token.accessToken, mockFetch);
    expect(mockFetch.mock.calls[1][1]?.signal).toBeInstanceOf(AbortSignal);
    expect(profile.avatarPath).toBe("");
    expect(profile.url).toBe("");

    const sess = await createSession(120, profile);
    const decoded = await getSession(sess.sessionId);
    expect(decoded?.user.fullname.length).toBe(40);
    expect(decoded?.user.headline.length).toBe(80);
  });

  it("uses a per-isolate ephemeral secret in production instead of hardcoded dev fallback or ZHIHU_ACCESS_SECRET", async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevAppSession = process.env.APP_SESSION_SECRET;
    const prevSession = process.env.SESSION_SECRET;
    const prevOAuthKey = process.env.ZHIHU_OAUTH_APP_KEY;
    const prevRoundtable = process.env.ROUNDTABLE_SIGNING_SECRET;
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    const globalSecret = globalThis as unknown as { __jiujieEphemeralOAuthSecret?: string };
    delete globalSecret.__jiujieEphemeralOAuthSecret;
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      delete process.env.APP_SESSION_SECRET;
      delete process.env.SESSION_SECRET;
      delete process.env.ZHIHU_OAUTH_APP_KEY;
      delete process.env.ROUNDTABLE_SIGNING_SECRET;
      // Even when ZHIHU_ACCESS_SECRET is set, oauth must NOT reuse it!
      process.env.ZHIHU_ACCESS_SECRET = ["should", "never", "be", "used"].join("-");
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";

      const s1 = await createSession(60, {
        uid: "10",
        hashId: "h10",
        fullname: "生产用户",
        gender: "unknown",
        headline: "",
        avatarPath: "",
        url: "",
      });
      const s2 = await createSession(60, {
        uid: "11",
        hashId: "h11",
        fullname: "生产用户2",
        gender: "unknown",
        headline: "",
        avatarPath: "",
        url: "",
      });

      expect(globalSecret.__jiujieEphemeralOAuthSecret).toMatch(/^[0-9a-f]{64}$/);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect((await getSession(s1.sessionId))?.user.uid).toBe("10");
      expect((await getSession(s2.sessionId))?.user.uid).toBe("11");
    } finally {
      warnSpy.mockRestore();
      delete globalSecret.__jiujieEphemeralOAuthSecret;
      (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
      if (prevAppSession !== undefined) process.env.APP_SESSION_SECRET = prevAppSession;
      if (prevSession !== undefined) process.env.SESSION_SECRET = prevSession;
      if (prevOAuthKey !== undefined) process.env.ZHIHU_OAUTH_APP_KEY = prevOAuthKey;
      if (prevRoundtable !== undefined) process.env.ROUNDTABLE_SIGNING_SECRET = prevRoundtable;
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
    }
  });

  it("upgrades http:// zhimg.com/zhihu.com user URLs to https:// while dropping arbitrary http:// hosts and handles HTML token errors", async () => {
    const profile = parseZhihuUserLossless(
      JSON.stringify({
        uid: 42,
        fullname: "知友",
        avatar_path: "http://pic1.zhimg.com/v2-abc_l.jpg",
        url: "http://www.zhihu.com/people/demo",
      })
    );
    expect(profile?.avatarPath).toBe("https://pic1.zhimg.com/v2-abc_l.jpg");
    expect(profile?.url).toBe("https://www.zhihu.com/people/demo");

    const evilHttp = parseZhihuUserLossless(
      JSON.stringify({
        uid: 43,
        fullname: "知友2",
        avatar_path: "http://evil.example/avatar.png",
        url: "javascript:alert(1)",
      })
    );
    expect(evilHttp?.avatarPath).toBe("");
    expect(evilHttp?.url).toBe("");

    const htmlFetch: typeof fetch = async () =>
      new Response("<html><body>WAF challenge</body></html>", { status: 200 });
    await expect(
      exchangeAuthorizationCode(
        {
          appId: "app_1",
          appKey: "key_1",
          redirectUri: "https://jiujie.example.com/api/auth/zhihu/callback",
        },
        "code_123",
        htmlFetch
      )
    ).rejects.toThrow("invalid JSON");
  });

  it("rejects JSON null/array payloads and non-primitive object uid without throwing or coercing to [object Object]", async () => {
    expect(parseZhihuUserLossless("null")).toBeNull();
    expect(parseZhihuUserLossless("[]")).toBeNull();
    expect(parseZhihuUserLossless("123")).toBeNull();
    expect(parseZhihuUserLossless('{"uid": {"nested": 1}}')).toBeNull();

    const withHashId = parseZhihuUserLossless('{"uid": {"nested": 1}, "hash_id": "valid_hash"}');
    expect(withHashId).not.toBeNull();
    expect(withHashId?.uid).toBe("");
    expect(withHashId?.hashId).toBe("valid_hash");

    let tokenBodyCancelled = false;
    let userBodyCancelled = false;
    const errorFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          new ReadableStream({
            cancel() {
              tokenBodyCancelled = true;
            },
          }),
          { status: 502 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          new ReadableStream({
            cancel() {
              userBodyCancelled = true;
            },
          }),
          { status: 401 }
        )
      );

    await expect(
      exchangeAuthorizationCode(
        {
          appId: "app_1",
          appKey: "key_1",
          redirectUri: "https://jiujie.example.com/api/auth/zhihu/callback",
        },
        "code_err",
        errorFetch
      )
    ).rejects.toThrow("Zhihu OAuth token HTTP 502");
    expect(tokenBodyCancelled).toBe(true);

    await expect(fetchZhihuUserProfile("tok_err", errorFetch)).rejects.toThrow("Zhihu /user HTTP 401");
    expect(userBodyCancelled).toBe(true);
  });

  it("resolvePublicOrigin honors NEXT_PUBLIC_SITE_URL when APP_PUBLIC_ORIGIN and config are absent", () => {
    const prevApp = process.env.APP_PUBLIC_ORIGIN;
    const prevNext = process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.APP_PUBLIC_ORIGIN;
    process.env.NEXT_PUBLIC_SITE_URL = "https://jiujie.example.com/some/path";
    try {
      const req = new Request("http://0.0.0.0:3000/api/auth/zhihu/login");
      expect(resolvePublicOrigin(req, null)).toBe("https://jiujie.example.com");
    } finally {
      if (prevApp !== undefined) process.env.APP_PUBLIC_ORIGIN = prevApp;
      else delete process.env.APP_PUBLIC_ORIGIN;
      if (prevNext !== undefined) process.env.NEXT_PUBLIC_SITE_URL = prevNext;
      else delete process.env.NEXT_PUBLIC_SITE_URL;
    }
  });
});
