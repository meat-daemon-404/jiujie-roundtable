import { describe, expect, it, vi } from "vitest";
import {
  buildZhihuAuthorizeUrl,
  createSession,
  deleteSession,
  exchangeAuthorizationCode,
  fetchZhihuUserProfile,
  getSession,
  parseZhihuUserLossless,
  resolvePublicOrigin,
} from "../oauth";

describe("Zhihu OAuth helpers", () => {
  it("preserves 64-bit integer uid losslessly beyond Number.MAX_SAFE_INTEGER", () => {
    const raw =
      '{"uid": 969570047710216299, "hash_id": "0e4f7a", "fullname": "泽火革", "headline": "AI探索者", "avatar_path": "https://picx.zhimg.com/a.jpg", "url": "https://openapi.zhihu.com/users/969570047710216299"}';
    const user = parseZhihuUserLossless(raw);
    expect(user).not.toBeNull();
    // Plain JSON.parse would corrupt ...6299 to ...6300; lossless parser keeps exact digits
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

  it("creates, reads, and deletes server-side sessions cleanly", () => {
    const sess = createSession("tok_abc", 60, {
      uid: "1",
      hashId: "h1",
      fullname: "泽火革",
      gender: "male",
      headline: "",
      avatarPath: "",
      url: "",
    });
    expect(getSession(sess.sessionId)?.user.fullname).toBe("泽火革");
    deleteSession(sess.sessionId);
    expect(getSession(sess.sessionId)).toBeNull();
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

  it("uses validated x-forwarded-proto and x-forwarded-host when config is null", () => {
    const req = new Request("http://0.0.0.0:3000/api/auth/zhihu/callback", {
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "jiujie.example.com",
      },
    });
    expect(resolvePublicOrigin(req, null)).toBe("https://jiujie.example.com");

    // Rejects malicious Host Header injection and falls back to request.url origin
    const injectedReq = new Request("http://0.0.0.0:3000/api/auth/zhihu/callback", {
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "evil.com@jiujie.example.com/path",
      },
    });
    expect(resolvePublicOrigin(injectedReq, null)).toBe("http://0.0.0.0:3000");
  });

  it("falls back safely to request.url origin when config is null and no proxy headers exist", () => {
    const req = new Request("http://localhost:3000/api/auth/zhihu/callback?code=abc");
    expect(resolvePublicOrigin(req, null)).toBe("http://localhost:3000");
  });
});
