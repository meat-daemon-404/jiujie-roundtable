import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetEdgeStoreForTest } from "@/lib/cache/edge-store";
import { LlmClient } from "@/lib/llm/client";
import { ZhihuClient } from "@/lib/zhihu/client";
import { buildConveneCacheKey } from "@/server/handlers/roundtable-convene";
import { FALLBACK_PRESET } from "./fixtures";
import { streamOpenRoundtable } from "../pipeline/open";

describe("streamOpenRoundtable fused SSE DAG", () => {
  beforeEach(() => {
    resetEdgeStoreForTest();
  });

  it("streams breakdown_ready -> seats_ready -> opening turns -> done for preset fast-path", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    delete process.env.LLM_API_KEY;
    try {
      const events: string[] = [];
      let seatSig = "";
      for await (const ev of streamOpenRoundtable({
        rawInput: "二战考研还是直接找工作？",
        preferPresetId: "ky-vs-work",
      })) {
        events.push(ev.type);
        if (ev.type === "seats_ready") {
          seatSig = ev.seatSignature;
        }
      }
      expect(events[0]).toBe("breakdown_ready");
      expect(events[1]).toBe("seats_ready");
      expect(seatSig.startsWith("v2.")).toBe(true);
      expect(events).toContain("turn_done");
      expect(events[events.length - 1]).toBe("done");
    } finally {
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
    }
  });

  it("emits safety_block immediately without invoking convene or turns on crisis text", async () => {
    const zhihuSpy = vi.spyOn(ZhihuClient.prototype, "zhihuSearch");
    const llmSpy = vi.spyOn(LlmClient.prototype, "completeJson");
    try {
      const events: string[] = [];
      for await (const ev of streamOpenRoundtable({ rawInput: "我不想活了想自杀" })) {
        events.push(ev.type);
      }
      expect(events).toEqual(["safety_block"]);
      expect(zhihuSpy).not.toHaveBeenCalled();
      expect(llmSpy).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("overlaps speculative Zhihu search with analyze on cold-start custom dilemmas and emits valid v2 seats", async () => {
    const prevLlm = process.env.LLM_API_KEY;
    const prevZhihu = process.env.ZHIHU_ACCESS_SECRET;
    process.env.LLM_API_KEY = "mock-llm";
    process.env.ZHIHU_ACCESS_SECRET = "mock-zhihu";

    let searchStartedBeforeAnalyzeResolved = false;
    let analyzeResolved = false;

    const searchSpy = vi.spyOn(ZhihuClient.prototype, "zhihuSearch").mockImplementation(async () => {
      if (!analyzeResolved) {
        searchStartedBeforeAnalyzeResolved = true;
      }
      return {
        HasMore: false,
        Items: Array.from({ length: 6 }, (_, i) => ({
          ContentID: `spec_${i + 1}`,
          ContentType: "Answer",
          Title: "去新加坡工作还是留上海晋升？",
          Url: `https://www.zhihu.com/question/1000${i + 1}/answer/2000${i + 1}`,
          AuthorName: `亲历答主${i + 1}`,
          AuthorAvatar: "",
          AuthorBadge: "",
          AuthorBadgeText: "",
          EditTime: 1700000000,
          VoteUpCount: 120 + i * 20,
          CommentCount: 15,
          AuthorityLevel: "3",
          ContentText:
            i % 2 === 0
              ? `我当年选择去新加坡工作三年，实际体感收入税后还可以，但离家远和身份续签压力很真实，建议算清楚家庭约束。`
              : `我当年选择留上海拿晋升，虽然加班强度大一点，但家人支持和本地人脉积累让我没有后悔，提醒大家别只看表面数字。`,
        })),
      };
    });

    const jsonSpy = vi
      .spyOn(LlmClient.prototype, "completeJson")
      .mockImplementationOnce(async () => {
        await new Promise((r) => setTimeout(r, 25));
        analyzeResolved = true;
        return {
          topicKind: "personal_choice",
          summary: "去新加坡工作还是留上海晋升",
          options: ["去新加坡工作", "留上海晋升"],
          keyFactors: ["税后收入", "家庭距离"],
          userProfile: { stage: "工作五年" },
          searchQueries: ["新加坡工作 留上海 过来人", "海外工作 体验"],
          followUpQuestions: ["你最在意未来三年的什么？"],
        };
      })
      .mockRejectedValueOnce(new Error("skip llm cluster -> heuristic"));

    vi.spyOn(LlmClient.prototype, "streamComplete").mockImplementationOnce(async function* () {
      yield "欢迎入座，先听两位亲历者对比。";
    });
    vi.spyOn(LlmClient.prototype, "complete").mockImplementation(async (messages) => {
      const userPrompt = messages.find((m) => m.role === "user")?.content ?? "";
      const match = userPrompt.match(/\[来源:(zh_spec_\d+)\]/);
      const srcId = match?.[1] ?? "zh_spec_1";
      return `结合我在知乎上的亲历感受，关键是提前算清楚隐性成本和退路 [来源:${srcId}]。`;
    });

    try {
      const events: Array<{ type: string }> = [];
      for await (const ev of streamOpenRoundtable({
        rawInput: "工作五年纠结去新加坡工作还是留上海晋升",
      })) {
        events.push(ev);
      }

      expect(searchStartedBeforeAnalyzeResolved).toBe(true);
      // Speculative search returned 6 rich items -> reused directly without duplicate queries!
      expect(searchSpy).toHaveBeenCalledTimes(1);
      expect(jsonSpy).toHaveBeenCalledTimes(2);
      expect(events[0]?.type).toBe("breakdown_ready");
      expect(events[1]?.type).toBe("seats_ready");
      expect(events.at(-1)?.type).toBe("done");
    } finally {
      vi.restoreAllMocks();
      if (prevLlm !== undefined) process.env.LLM_API_KEY = prevLlm;
      else delete process.env.LLM_API_KEY;
      if (prevZhihu !== undefined) process.env.ZHIHU_ACCESS_SECRET = prevZhihu;
      else delete process.env.ZHIHU_ACCESS_SECRET;
    }
  });

  it("isolates convene cache keys by normalized followUpNote and userProfile while sharing empty-context keys", () => {
    const kEmptyA = buildConveneCacheKey(FALLBACK_PRESET.breakdown, "");
    const kEmptyB = buildConveneCacheKey(FALLBACK_PRESET.breakdown, "   ");
    expect(kEmptyA).toBe(kEmptyB);

    const kNote1 = buildConveneCacheKey(FALLBACK_PRESET.breakdown, "存款只有 3 万");
    const kNote2 = buildConveneCacheKey(FALLBACK_PRESET.breakdown, "存款只有   3   万");
    const kNote3 = buildConveneCacheKey(FALLBACK_PRESET.breakdown, "家里催婚且有房贷");
    expect(kNote1).toBe(kNote2);
    expect(kNote1).not.toBe(kEmptyA);
    expect(kNote1).not.toBe(kNote3);

    const kProf = buildConveneCacheKey(
      {
        ...FALLBACK_PRESET.breakdown,
        userProfile: { stage: "工作3年", background: "外包测试", constraints: ["存款3万"] },
      },
      ""
    );
    expect(kProf).not.toBe(kEmptyA);
  });
});
