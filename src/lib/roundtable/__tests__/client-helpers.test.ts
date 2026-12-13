import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/components/ToastHost";
import { deleteWithUndo } from "../archive-actions";
import { buildShareDeepLink } from "../clipboard";
import {
  appendReturnCheckIn,
  deleteSavedRoundtable,
  getRoundtableHistorySnapshot,
  restoreSavedRoundtable,
  saveRoundtableCard,
} from "../history";
import { sampleLeaningMilestones } from "../leaning";
import type { DecisionCard, LeaningMilestone, SavedRoundtableRecord } from "../types";
import { executeRoundtableOpenStream } from "../useRoundtableStream";
import { FALLBACK_PRESET } from "./fixtures";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    key: (idx: number) => Array.from(store.keys())[idx] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

function makeCard(title = "考研还是直接工作"): DecisionCard {
  return {
    dilemmaTitle: title,
    topFactors: ["现金流", "长期成长"],
    optionFits: [
      { option: "考研", bestFor: "看重学历门槛的人" },
      { option: "直接工作", bestFor: "看重现金流的人" },
    ],
    commonPitfalls: ["忽略沉没成本"],
    hostNote: "把选择权握在自己手里。",
    leaning: {
      initialValue: 50,
      currentValue: 65,
      leftOption: "考研",
      rightOption: "直接工作",
      history: [
        { label: "开桌前", value: 50 },
        { label: "散会", value: 65 },
      ],
    },
    sources: FALLBACK_PRESET.seats.map((s) => s.experiences[0].source),
    generatedAt: new Date("2026-04-01T10:00:00.000Z").toISOString(),
  };
}

describe("buildShareDeepLink priority order", () => {
  const origin = "https://roundtable.example.com";

  it("links archived cards (stage=card without breakdown/starterId) directly to card.dilemmaTitle", () => {
    const url = buildShareDeepLink({
      origin,
      stage: "card",
      selectedStarterId: undefined,
      breakdown: null,
      card: makeCard("归档的决策议题"),
    });
    expect(url).toBe(`${origin}/?q=${encodeURIComponent("归档的决策议题")}`);
  });

  it("prefers selectedStarterId over breakdown.sourceQuestionUrl and card title", () => {
    const url = buildShareDeepLink({
      origin,
      stage: "roundtable",
      selectedStarterId: "ky-vs-work",
      breakdown: {
        ...FALLBACK_PRESET.breakdown,
        sourceQuestionUrl: "https://www.zhihu.com/question/12345",
      },
      card: makeCard("决策卡标题"),
    });
    expect(url).toBe(`${origin}/?starter=ky-vs-work`);
  });

  it("prefers breakdown.sourceQuestionUrl over card title and breakdown.summary", () => {
    const qUrl = "https://www.zhihu.com/question/98765";
    const url = buildShareDeepLink({
      origin,
      stage: "roundtable",
      breakdown: {
        ...FALLBACK_PRESET.breakdown,
        sourceQuestionUrl: qUrl,
      },
      card: makeCard("决策卡标题"),
    });
    expect(url).toBe(`${origin}/?q=${encodeURIComponent(qUrl)}`);
  });

  it("falls back to card.dilemmaTitle, then breakdown.summary, and returns undefined when empty or invalid origin", () => {
    const fromCard = buildShareDeepLink({
      origin,
      stage: "card",
      breakdown: { ...FALLBACK_PRESET.breakdown, sourceQuestionUrl: undefined },
      card: makeCard("卡片优先标题"),
    });
    expect(fromCard).toBe(`${origin}/?q=${encodeURIComponent("卡片优先标题")}`);

    const fromSummary = buildShareDeepLink({
      origin,
      stage: "roundtable",
      breakdown: {
        ...FALLBACK_PRESET.breakdown,
        summary: "摘要兜底标题",
        sourceQuestionUrl: undefined,
      },
      card: null,
    });
    expect(fromSummary).toBe(`${origin}/?q=${encodeURIComponent("摘要兜底标题")}`);

    expect(
      buildShareDeepLink({ origin, stage: "input", breakdown: null, card: null })
    ).toBeUndefined();
    expect(
      buildShareDeepLink({ origin: "not-a-valid-url", stage: "input", breakdown: null, card: null })
    ).toBeUndefined();
  });
});

describe("sampleLeaningMilestones", () => {
  it("returns all milestones verbatim when length <= 5", () => {
    const pts: LeaningMilestone[] = [
      { label: "开桌前", value: 50 },
      { label: "第1轮", value: 60 },
      { label: "散会", value: 70 },
    ];
    expect(sampleLeaningMilestones(pts)).toEqual(pts);

    const fivePts: LeaningMilestone[] = [
      { label: "0", value: 10 },
      { label: "1", value: 20 },
      { label: "2", value: 30 },
      { label: "3", value: 40 },
      { label: "4", value: 50 },
    ];
    expect(sampleLeaningMilestones(fivePts)).toEqual(fivePts);
  });

  it("samples exactly 5 evenly distributed milestones preserving first and last when length > 5", () => {
    const pts: LeaningMilestone[] = Array.from({ length: 9 }, (_, i) => ({
      label: `P${i}`,
      value: i * 10,
    }));
    const sampled = sampleLeaningMilestones(pts);
    expect(sampled).toHaveLength(5);
    expect(sampled[0]).toEqual(pts[0]);
    expect(sampled[1]).toEqual(pts[2]);
    expect(sampled[2]).toEqual(pts[4]);
    expect(sampled[3]).toEqual(pts[6]);
    expect(sampled[4]).toEqual(pts[8]);
  });
});

describe("history persistence, undo restore, and quota failure handling", () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    const mockStorage = createMemoryStorage();
    vi.stubGlobal("window", {
      localStorage: mockStorage,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    if (originalWindow !== undefined) {
      globalThis.window = originalWindow;
    }
  });

  it("restores a deleted saved roundtable record via restoreSavedRoundtable without duplication", () => {
    const saved1 = saveRoundtableCard({
      card: makeCard("议题一"),
      options: ["考研", "直接工作"],
      seatCount: 4,
    });
    const saved2 = saveRoundtableCard({
      card: makeCard("议题二"),
      options: ["留一线", "回老家"],
      seatCount: 4,
    });
    expect(saved1).not.toBeNull();
    expect(saved2).not.toBeNull();

    deleteSavedRoundtable(saved1!.id);
    expect(getRoundtableHistorySnapshot().map((r) => r.id)).toEqual([saved2!.id]);

    expect(restoreSavedRoundtable(saved1!)).toBe(true);
    const afterRestore = getRoundtableHistorySnapshot();
    expect(afterRestore.map((r) => r.id)).toContain(saved1!.id);
    expect(afterRestore).toHaveLength(2);

    // Restoring the same record twice does not create duplicates
    expect(restoreSavedRoundtable(saved1!)).toBe(true);
    expect(getRoundtableHistorySnapshot()).toHaveLength(2);

    // Rejects malformed records cleanly
    expect(restoreSavedRoundtable({ id: "" } as SavedRoundtableRecord)).toBe(false);
  });

  it("never offers undo after a failed delete and reports rejected undo writes", () => {
    const saved = saveRoundtableCard({ card: makeCard(), options: [], seatCount: 4 })!;
    const success = vi.spyOn(toast, "success").mockReturnValue(0);
    const error = vi.spyOn(toast, "error").mockReturnValue(0);
    const failWrite = () => { throw new DOMException("Denied", "SecurityError"); };
    const write = vi.spyOn(window.localStorage, "setItem").mockImplementationOnce(failWrite);

    deleteWithUndo([saved], saved.id);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("未能删除"));
    expect(success).not.toHaveBeenCalled();
    expect(getRoundtableHistorySnapshot()).toEqual([saved]);

    deleteWithUndo([saved], saved.id);
    expect(getRoundtableHistorySnapshot()).toEqual([]);
    const undo = success.mock.calls[0][1]?.action;
    expect(undo?.label).toBe("撤销");
    write.mockImplementationOnce(failWrite);
    undo!.onClick();
    expect(error).toHaveBeenLastCalledWith(expect.stringContaining("未能恢复"));
    expect(success).toHaveBeenCalledTimes(1);
    expect(getRoundtableHistorySnapshot()).toEqual([]);
  });

  it("rejects stale delete and undo without overwriting changes to the same entry", () => {
    const saved = saveRoundtableCard({ card: makeCard(), options: [], seatCount: 4 })!;
    expect(appendReturnCheckIn(saved.id, 85)).not.toBeNull();
    const latest = getRoundtableHistorySnapshot();
    const write = vi.spyOn(window.localStorage, "setItem");

    expect(deleteSavedRoundtable(saved)).toBe(false);
    expect(restoreSavedRoundtable(saved)).toBe(false);
    expect(write).not.toHaveBeenCalled();
    expect(getRoundtableHistorySnapshot()).toEqual(latest);
  });

  it("returns null from appendReturnCheckIn when localStorage persistence fails", () => {
    const saved = saveRoundtableCard({
      card: makeCard("复盘测试议题"),
      options: ["考研", "直接工作"],
      seatCount: 4,
    });
    expect(saved).not.toBeNull();

    // Simulate persistent quota failure on setItem
    vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });

    const res = appendReturnCheckIn(saved!.id, 82);
    expect(res).toBeNull();
  });
});

describe("executeRoundtableOpenStream fused SSE client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("consumes breakdown_ready -> seats_ready -> turn_start/delta/done -> done and sends toneMode", async () => {
    const encoder = new TextEncoder();
    const events = [
      {
        type: "breakdown_ready",
        breakdown: FALLBACK_PRESET.breakdown,
        mode: "preset",
        edgeCache: "PRESET",
      },
      {
        type: "seats_ready",
        seats: FALLBACK_PRESET.seats,
        sources: FALLBACK_PRESET.seats.map((s) => s.experiences[0].source),
        seatSignature: "v2.test_sig",
        evidenceAudit: {
          rawFetched: 4,
          dedupOrFiltered: 0,
          candidatesKept: 4,
          firstPersonCount: 4,
          seatSourceCount: 4,
          totalVotes: 400,
        },
        mode: "preset_instant",
        degraded: false,
      },
      {
        type: "turn_start",
        turnId: "h_open_1",
        speakerType: "host",
        speakerName: "刘看山（圆桌主持）",
      },
      { type: "turn_delta", turnId: "h_open_1", delta: "欢迎入座" },
      {
        type: "turn_done",
        turn: {
          turnId: "h_open_1",
          speakerType: "host",
          speakerName: "刘看山（圆桌主持）",
          content: "欢迎入座纠结圆桌！",
          citedSourceIds: [],
        },
      },
      { type: "done", roundIndex: 0, mode: "llm" },
    ];
    const sseBody = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");
    const fetchMock = vi.fn(async () => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(sseBody));
          controller.close();
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const dispatched: string[] = [];
    const onBreakdownReady = vi.fn(() => true);
    const onSeatsReady = vi.fn((ev) => ev.seats);

    const res = await executeRoundtableOpenStream(
      {
        rawInput: "考研还是直接工作？",
        toneMode: "warm_night",
      },
      1,
      {
        dispatch: (action) => dispatched.push(action.type),
        sessionEpochRef: { current: 1 },
        streamAbortRef: { current: null },
        userContextRef: { current: "" },
        voiceModeRef: { current: false },
        voiceEnqueue: vi.fn(),
        voiceStop: vi.fn(),
        onBreakdownReady,
        onSeatsReady,
      }
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body)).toneMode).toBe("warm_night");
    expect(onBreakdownReady).toHaveBeenCalledTimes(1);
    expect(onSeatsReady).toHaveBeenCalledTimes(1);
    expect(res.fallbackRequired).toBeUndefined();
    expect(res.aborted).toBe(false);
    expect(res.turns).toHaveLength(1);
    expect(res.turns[0].content).toBe("欢迎入座纠结圆桌！");
    expect(dispatched).toContain("STREAM_TURN_START");
    expect(dispatched).toContain("STREAM_END");
  });

  it("signals fallbackRequired on 404 or pre-stream network error without throwing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Not Found", { status: 404 }))
    );

    const res404 = await executeRoundtableOpenStream(
      { rawInput: "考研还是直接工作？" },
      1,
      {
        dispatch: vi.fn(),
        sessionEpochRef: { current: 1 },
        streamAbortRef: { current: null },
        userContextRef: { current: "" },
        voiceModeRef: { current: false },
        voiceEnqueue: vi.fn(),
        voiceStop: vi.fn(),
      }
    );
    expect(res404.fallbackRequired).toBe(true);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      })
    );
    const resNetErr = await executeRoundtableOpenStream(
      { rawInput: "考研还是直接工作？" },
      1,
      {
        dispatch: vi.fn(),
        sessionEpochRef: { current: 1 },
        streamAbortRef: { current: null },
        userContextRef: { current: "" },
        voiceModeRef: { current: false },
        voiceEnqueue: vi.fn(),
        voiceStop: vi.fn(),
      }
    );
    expect(resNetErr.fallbackRequired).toBe(true);
  });
});
