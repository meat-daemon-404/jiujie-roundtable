import { beforeEach, describe, expect, it, vi } from "vitest";
import { FALLBACK_PRESET } from "@/lib/roundtable/__tests__/fixtures";
import { clearServerRoundtableSessionsForTests } from "@/lib/roundtable/session-store";

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn(async () => {}),
  };
});

import { POST as analyzePost } from "../analyze/route";
import { POST as cardPost } from "../card/route";
import { POST as convenePost } from "../convene/route";
import { POST as turnPost } from "../turn/route";

describe("Roundtable API Route Handler HTTP boundaries", () => {
  beforeEach(() => {
    clearServerRoundtableSessionsForTests();
  });

  it("rejects cross-origin POST requests with HTTP 403 across all 4 roundtable routes", async () => {
    const handlers = [
      { path: "/api/roundtable/analyze", fn: analyzePost },
      { path: "/api/roundtable/convene", fn: convenePost },
      { path: "/api/roundtable/turn", fn: turnPost },
      { path: "/api/roundtable/card", fn: cardPost },
    ];

    for (const h of handlers) {
      const req = new Request(`http://localhost:3000${h.path}`, {
        method: "POST",
        headers: {
          host: "localhost:3000",
          origin: "https://evil.example",
          "content-type": "application/json",
        },
        body: JSON.stringify({ rawInput: "考研还是工作" }),
      });
      const resp = await h.fn(req);
      expect(resp.status, `${h.path} must reject cross-origin`).toBe(403);
    }
  });

  it("rejects oversized request bodies on /analyze with HTTP 413", async () => {
    const req = new Request("http://localhost:3000/api/roundtable/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rawInput: "x".repeat(20_000) }),
    });
    const resp = await analyzePost(req);
    expect(resp.status).toBe(413);
  });

  it("blocks cross-field crisis bypass on /turn when benign rawInput is paired with crisis userMessage", async () => {
    const req = new Request("http://localhost:3000/api/roundtable/turn", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        breakdown: {
          ...FALLBACK_PRESET.breakdown,
          rawInput: "考研二战失败，想重开一个赛道转行前端",
          summary: "二战失败后转行前端选择",
        },
        presetId: FALLBACK_PRESET.id,
        history: [],
        userMessage: "压力太大了，真的想重开吧",
        stream: false,
      }),
    });
    const resp = await turnPost(req);
    expect(resp.status).toBe(200);
    const data = (await resp.json()) as { safe?: boolean; safety?: { category?: string } };
    expect(data.safe).toBe(false);
    expect(data.safety?.category).toBe("mental_health_crisis");
  });

  it("blocks crisis content injected via leaning option labels on /card", async () => {
    const req = new Request("http://localhost:3000/api/roundtable/card", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        breakdown: FALLBACK_PRESET.breakdown,
        presetId: FALLBACK_PRESET.id,
        history: [],
        leaning: {
          initialValue: 50,
          currentValue: 80,
          leftOption: "实在活不下去了想结束生命",
          rightOption: "继续工作",
        },
      }),
    });
    const resp = await cardPost(req);
    expect(resp.status).toBe(400);
    const data = (await resp.json()) as { safe?: boolean; safety?: { category?: string } };
    expect(data.safe).toBe(false);
    expect(data.safety?.category).toBe("mental_health_crisis");
  });

  it("returns 403 SESSION_EXPIRED on /turn and /card when sessionId is evicted without fallback seats", async () => {
    for (const [path, handler] of [
      ["/api/roundtable/turn", turnPost],
      ["/api/roundtable/card", cardPost],
    ] as const) {
      const req = new Request(`http://localhost:3000${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          breakdown: FALLBACK_PRESET.breakdown,
          sessionId: "rt_s_expired_session_id",
          history: [],
          stream: false,
        }),
      });
      const resp = await handler(req);
      expect(resp.status).toBe(403);
      const data = (await resp.json()) as { code?: string };
      expect(data.code).toBe("SESSION_EXPIRED");
    }
  });
});
