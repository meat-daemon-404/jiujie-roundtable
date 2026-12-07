import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ZhihuApiError, ZhihuClient } from "@/lib/zhihu/client";
import {
  createSession,
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
} from "@/lib/zhihu/oauth";

const mockCookieJar = new Map<string, string>();
const mockSetCookieCalls: Array<{ name: string; value: string; options?: Record<string, unknown> }> = [];
const mockDeletedCookies: string[] = [];

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn(async () => {}),
  };
});

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => {
      const value = mockCookieJar.get(name);
      return value !== undefined ? { name, value } : undefined;
    },
    set: (name: string, value: string, options?: Record<string, unknown>) => {
      mockCookieJar.set(name, value);
      mockSetCookieCalls.push({ name, value, options });
    },
    delete: (name: string) => {
      mockCookieJar.delete(name);
      mockDeletedCookies.push(name);
    },
  })),
}));

import { GET as callbackGet } from "../auth/zhihu/callback/route";
import { GET as loginGet } from "../auth/zhihu/login/route";
import { POST as logoutPost } from "../auth/zhihu/logout/route";
import { GET as meGet } from "../auth/zhihu/me/route";
import { GET as healthGet } from "../health/route";
import { GET as hotDilemmasGet } from "../hot-dilemmas/route";

describe("Platform API routes (OAuth, Health, Hot Dilemmas)", () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    mockCookieJar.clear();
    mockSetCookieCalls.length = 0;
    mockDeletedCookies.length = 0;
    delete process.env.ZHIHU_OAUTH_APP_ID;
    delete process.env.ZHIHU_OAUTH_APP_KEY;
    delete process.env.ZHIHU_OAUTH_REDIRECT_URI;
    delete process.env.ZHIHU_ACCESS_SECRET;
    process.env.SESSION_SECRET = ["unit", "test", "session", "key"].join("-");

    const g = globalThis as unknown as {
      __jiujieHotDilemmasCooldown?: unknown;
      __jiujieHealthQuotaState?: unknown;
    };
    g.__jiujieHotDilemmasCooldown = undefined;
    g.__jiujieHealthQuotaState = undefined;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...savedEnv };
  });

  it("/api/auth/zhihu/login redirects cleanly with auth_error=unconfigured when OAuth env is absent", async () => {
    const req = new Request("https://jiujie.example/api/auth/zhihu/login", {
      headers: { host: "jiujie.example" },
    });
    const resp = await loginGet(req);
    expect(resp.status).toBe(307);
    expect(resp.headers.get("location")).toBe("https://jiujie.example/?auth_error=unconfigured");
    expect(resp.headers.get("cache-control")).toContain("no-store");
  });

  it("/api/auth/zhihu/login sets HttpOnly state cookie and redirects to Zhihu authorize endpoint when configured", async () => {
    process.env.ZHIHU_OAUTH_APP_ID = "app_123";
    process.env.ZHIHU_OAUTH_APP_KEY = "key_secret_456";
    process.env.ZHIHU_OAUTH_REDIRECT_URI = "https://jiujie.example/api/auth/zhihu/callback";

    const req = new Request("https://jiujie.example/api/auth/zhihu/login", {
      headers: { host: "jiujie.example" },
    });
    const resp = await loginGet(req);
    expect(resp.status).toBe(307);
    const location = resp.headers.get("location") ?? "";
    expect(location).toContain("app_id=app_123");
    expect(location).toContain("redirect_uri=https%3A%2F%2Fjiujie.example%2Fapi%2Fauth%2Fzhihu%2Fcallback");

    const stateCall = mockSetCookieCalls.find((c) => c.name === OAUTH_STATE_COOKIE_NAME);
    expect(stateCall).toBeDefined();
    expect(stateCall?.options?.httpOnly).toBe(true);
    expect(stateCall?.options?.secure).toBe(true);
    expect(stateCall?.options?.sameSite).toBe("lax");
  });

  it("/api/auth/zhihu/callback blocks mismatched state and succeeds with lossless 64-bit uid on valid exchange", async () => {
    process.env.ZHIHU_OAUTH_APP_ID = "app_123";
    process.env.ZHIHU_OAUTH_APP_KEY = "key_secret_456";
    process.env.ZHIHU_OAUTH_REDIRECT_URI = "https://jiujie.example/api/auth/zhihu/callback";

    // 1. Mismatched state -> invalid_state
    mockCookieJar.set(OAUTH_STATE_COOKIE_NAME, "expected_state_token");
    const badReq = new NextRequest(
      "https://jiujie.example/api/auth/zhihu/callback?state=wrong_token&authorization_code=code_1"
    );
    const badResp = await callbackGet(badReq);
    expect(badResp.status).toBe(307);
    expect(badResp.headers.get("location")).toBe("https://jiujie.example/?auth_error=invalid_state");
    expect(mockDeletedCookies).toContain(OAUTH_STATE_COOKIE_NAME);

    // 2. Valid state + code exchange -> HMAC session cookie + auth=ok
    mockCookieJar.set(OAUTH_STATE_COOKIE_NAME, "valid_state_token");
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: "zh_access_tok",
            expires_in: 7200,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          '{"code":0,"data":{"uid":9007199254740993123,"fullname":"泽火革","headline":"AI黑客松独狼","avatar_path":"http://pic1.zhimg.com/avatar.jpg"}}',
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    const okReq = new NextRequest(
      "https://jiujie.example/api/auth/zhihu/callback?state=valid_state_token&authorization_code=code_ok"
    );
    const okResp = await callbackGet(okReq);
    expect(okResp.status).toBe(307);
    expect(okResp.headers.get("location")).toBe("https://jiujie.example/?auth=ok");

    const sidCookie = mockSetCookieCalls.find((c) => c.name === SESSION_COOKIE_NAME);
    expect(sidCookie).toBeDefined();
    expect(sidCookie?.options?.httpOnly).toBe(true);
    expect(sidCookie?.options?.secure).toBe(true);

    // Verify /me reads the issued HMAC session cookie and preserves exact 64-bit uid + HTTPS avatar
    const meResp = await meGet();
    expect(meResp.status).toBe(200);
    expect(meResp.headers.get("cache-control")).toContain("no-store");
    const meJson = await meResp.json();
    expect(meJson.authenticated).toBe(true);
    expect(meJson.user.uid).toBe("9007199254740993123");
    expect(meJson.user.fullname).toBe("泽火革");
    expect(meJson.user.avatarPath).toBe("https://pic1.zhimg.com/avatar.jpg");
  });

  it("/api/auth/zhihu/logout blocks cross-origin CSRF (403) and clears session on same-origin POST", async () => {
    const session = createSession(3600, {
      uid: "12345",
      hashId: "hash_12345",
      fullname: "测试用户",
      headline: "",
      avatarPath: "",
      gender: "0",
      url: "https://www.zhihu.com/people/test",
    });
    mockCookieJar.set(SESSION_COOKIE_NAME, session.sessionId);

    const evilReq = new Request("https://jiujie.example/api/auth/zhihu/logout", {
      method: "POST",
      headers: { host: "jiujie.example", origin: "https://attacker.example" },
    });
    const evilResp = await logoutPost(evilReq);
    expect(evilResp.status).toBe(403);
    expect(mockCookieJar.has(SESSION_COOKIE_NAME)).toBe(true);

    const goodReq = new Request("https://jiujie.example/api/auth/zhihu/logout", {
      method: "POST",
      headers: { host: "jiujie.example", origin: "https://jiujie.example" },
    });
    const goodResp = await logoutPost(goodReq);
    expect(goodResp.status).toBe(200);
    expect(mockDeletedCookies).toContain(SESSION_COOKIE_NAME);
    expect(mockCookieJar.has(SESSION_COOKIE_NAME)).toBe(false);
  });

  it("/api/health returns no-store diagnostics and caches ?quota=1 lookups", async () => {
    process.env.ZHIHU_ACCESS_SECRET = ["unit", "test", "zhihu"].join("-");
    const quotaSpy = vi.spyOn(ZhihuClient.prototype, "getQuota").mockResolvedValue([
      {
        APIID: "zhihu_search",
        APIName: "知乎搜索",
        TotalUsed: 200,
        RemainingQuota: 4800,
        TotalQuota: 5000,
      },
    ]);

    const req1 = new Request("http://localhost:3000/api/health?quota=1");
    const resp1 = await healthGet(req1);
    expect(resp1.status).toBe(200);
    expect(resp1.headers.get("cache-control")).toContain("no-store");
    const body1 = await resp1.json();
    expect(body1.ok).toBe(true);
    expect(body1.quota).toEqual([{ apiId: "zhihu_search", remaining: 4800, total: 5000 }]);

    // Second call within TTL must reuse cached quota without calling Zhihu again
    const resp2 = await healthGet(new Request("http://localhost:3000/api/health?quota=1"));
    expect(resp2.status).toBe(200);
    expect(quotaSpy).toHaveBeenCalledTimes(1);
  });

  it("/api/hot-dilemmas enforces no-store on empty/error with 60s cooldown, and filters non-Zhihu URLs on success", async () => {
    // 1. Unconfigured -> no-store
    const unconfResp = await hotDilemmasGet(new Request("http://localhost:3000/api/hot-dilemmas"));
    expect(unconfResp.status).toBe(200);
    expect(unconfResp.headers.get("cache-control")).toContain("no-store");
    const unconfJson = await unconfResp.json();
    expect(unconfJson.source).toBe("unconfigured");

    // 2. Configured live hit with mixed valid + non-Zhihu URL -> caches public s-maxage=3600 and drops invalid URL
    process.env.ZHIHU_ACCESS_SECRET = ["unit", "test", "zhihu"].join("-");
    const hotSpy = vi.spyOn(ZhihuClient.prototype, "getHotList").mockResolvedValueOnce({
      Total: 2,
      Items: [
        {
          Title: "考研还是直接就业怎么选？",
          Url: "https://www.zhihu.com/question/123456",
          ThumbnailUrl: "",
          Summary: "高赞真实讨论",
        },
        {
          Title: "恶意外部链接题目怎么选？",
          Url: "https://evil.example/question/999",
          ThumbnailUrl: "",
          Summary: "外部链接",
        },
      ],
    });
    const okResp = await hotDilemmasGet(new Request("http://localhost:3000/api/hot-dilemmas"));
    expect(okResp.status).toBe(200);
    expect(okResp.headers.get("cache-control")).toContain("s-maxage=3600");
    expect(okResp.headers.get("cache-control")).toContain("stale-while-revalidate=7200");
    const okJson = await okResp.json();
    expect(okJson.items).toHaveLength(1);
    expect(okJson.items[0].url).toBe("https://www.zhihu.com/question/123456");
    expect(okJson.items[0].kind).toBe("choice");

    // 3. Failure enters 60s cooldown so second request does NOT hammer Zhihu again
    hotSpy.mockRejectedValueOnce(new Error("Zhihu 429"));
    const fail1 = await hotDilemmasGet(new Request("http://localhost:3000/api/hot-dilemmas"));
    expect(fail1.headers.get("cache-control")).toContain("no-store");
    expect((await fail1.json()).source).toBe("degraded");

    const fail2 = await hotDilemmasGet(new Request("http://localhost:3000/api/hot-dilemmas"));
    expect(fail2.headers.get("cache-control")).toContain("no-store");
    expect((await fail2.json()).source).toBe("degraded");
    expect(hotSpy).toHaveBeenCalledTimes(2);
  });

  it("/api/hot-dilemmas filters out trivia, weather, and military news while keeping genuine dilemmas and value debates", async () => {
    process.env.ZHIHU_ACCESS_SECRET = ["unit", "test", "zhihu"].join("-");
    vi.spyOn(ZhihuClient.prototype, "getHotList").mockResolvedValueOnce({
      Total: 5,
      Items: [
        {
          Title: "为什么英语“black tea”会被中国人翻译为“红茶”？",
          Url: "https://www.zhihu.com/question/2043466686905447828",
          ThumbnailUrl: "",
          Summary: "翻译者是色盲吗？还是说这个人不知道英语的红色是什么？",
        },
        {
          Title: "新一代智能化枪械亮相珠海航展，实现自动锁敌、自动击发、自动毁伤，实战价值有多大？",
          Url: "https://www.zhihu.com/question/2111981991000274495",
          ThumbnailUrl: "",
          Summary: "军事装备展示报道",
        },
        {
          Title: "手机天气预报显示12月多地出现31℃反常高温，是真的吗？",
          Url: "https://www.zhihu.com/question/2111675083508937299",
          ThumbnailUrl: "",
          Summary: "网友表示：我在南半球还是在北半球？",
        },
        {
          Title: "2026届拿到大厂和国企两个 offer 该怎么选？",
          Url: "https://www.zhihu.com/question/987654321",
          ThumbnailUrl: "",
          Summary: "纠结待遇与稳定性",
        },
        {
          Title: "南京「零元面馆」殷巷店暂停营业，从免费到经营模式调整，停业是其必然结局吗？",
          Url: "https://www.zhihu.com/question/2111909321026151920",
          ThumbnailUrl: "",
          Summary: "公益商业可持续性讨论",
        },
      ],
    });

    const resp = await hotDilemmasGet(new Request("http://localhost:3000/api/hot-dilemmas"));
    expect(resp.status).toBe(200);
    expect(resp.headers.get("cache-control")).toBe(
      "public, s-maxage=3600, stale-while-revalidate=7200"
    );
    const json = await resp.json();
    const byUrl = new Map(
      (json.items as Array<{ url: string; kind: string }>).map((item) => [item.url, item.kind])
    );
    expect(byUrl.get("https://www.zhihu.com/question/987654321")).toBe("choice");
    expect(byUrl.get("https://www.zhihu.com/question/2111909321026151920")).toBe("debate");
    expect(byUrl.has("https://www.zhihu.com/question/2043466686905447828")).toBe(false);
    expect(byUrl.has("https://www.zhihu.com/question/2111981991000274495")).toBe(false);
    expect(byUrl.has("https://www.zhihu.com/question/2111675083508937299")).toBe(false);
  });

  it("/api/hot-dilemmas enters extended 30-minute cooldown on Zhihu quota exhaustion (code 30002)", async () => {
    process.env.ZHIHU_ACCESS_SECRET = ["unit", "test", "zhihu"].join("-");
    const hotSpy = vi
      .spyOn(ZhihuClient.prototype, "getHotList")
      .mockRejectedValueOnce(new ZhihuApiError("quota exceeded", 30002, 200, false));

    const resp = await hotDilemmasGet(new Request("http://localhost:3000/api/hot-dilemmas"));
    expect(resp.status).toBe(200);
    expect((await resp.json()).source).toBe("degraded");
    const g = globalThis as unknown as { __jiujieHotDilemmasCooldown?: { until: number } };
    expect(g.__jiujieHotDilemmasCooldown?.until).toBeGreaterThan(Date.now() + 20 * 60_000);

    // Subsequent request returns immediately from cooldown without hitting Zhihu again
    const resp2 = await hotDilemmasGet(new Request("http://localhost:3000/api/hot-dilemmas"));
    expect((await resp2.json()).source).toBe("degraded");
    expect(hotSpy).toHaveBeenCalledTimes(1);
  });
});
