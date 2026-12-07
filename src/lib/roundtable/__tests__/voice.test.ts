import { describe, expect, it } from "vitest";
import {
  cleanTextForSpeech,
  computeChunkWatchdogMs,
  formatChineseVoiceLabel,
  pickVoiceForSpeaker,
  resolveSpeechParams,
  selectChineseVoicePool,
  splitSpeechChunks,
} from "../useRoundtableVoice";

describe("useRoundtableVoice helpers", () => {
  it("strips citation markers, emojis, and fallback notices cleanly for natural speech", () => {
    const raw =
      "（网络稍有波动，先为你摘录本席核心原帖观点）知乎答主提到：不要盲目二战。[来源:zh_12345] 💡 止损很关键！";
    expect(cleanTextForSpeech(raw)).toBe("知乎答主提到：不要盲目二战。 止损很关键！");
  });

  it("ranks neural zh-CN voices first and assigns distinct voices across host and 4 seats", () => {
    const voices = [
      { name: "English US", lang: "en-US" },
      { name: "Microsoft HiuGaai Online (Natural)", lang: "zh-HK" },
      { name: "Microsoft Xiaoxiao Online (Natural)", lang: "zh-CN" },
      { name: "Microsoft Yunxi Online (Natural)", lang: "zh-CN" },
      { name: "Microsoft Yunyang Online (Natural)", lang: "zh-CN" },
      { name: "Microsoft Xiaoyi Online (Natural)", lang: "zh-CN" },
      { name: "Microsoft Yunjian Online (Natural)", lang: "zh-CN" },
    ];

    const pool = selectChineseVoicePool(voices);
    expect(pool.length).toBe(6);
    // Mandarin zh-CN Natural voices should precede zh-HK
    expect(pool[5].lang).toBe("zh-HK");

    const host = pickVoiceForSpeaker(pool, "host");
    const seat0 = pickVoiceForSpeaker(pool, "seat", 0);
    const seat1 = pickVoiceForSpeaker(pool, "seat", 1);
    const seat2 = pickVoiceForSpeaker(pool, "seat", 2);
    const seat3 = pickVoiceForSpeaker(pool, "seat", 3);

    const uniqueNames = new Set([host?.name, seat0?.name, seat1?.name, seat2?.name, seat3?.name]);
    expect(uniqueNames.size).toBe(5);
  });

  it("gracefully reuses a single Chinese voice when only one exists", () => {
    const pool = selectChineseVoicePool([{ name: "Google 普通话", lang: "zh-CN" }]);
    expect(pickVoiceForSpeaker(pool, "host")?.name).toBe("Google 普通话");
    expect(pickVoiceForSpeaker(pool, "seat", 2)?.name).toBe("Google 普通话");
  });

  it("splits speech text on sentence boundaries and slices overlong clauses at comma/space or hard maxChunkLen", () => {
    expect(splitSpeechChunks("   ")).toEqual([]);

    const sentences = splitSpeechChunks("第一句交代背景。第二句反问？第三句强调！第四句补充；\n第五句收尾");
    expect(sentences).toEqual([
      "第一句交代背景。",
      "第二句反问？",
      "第三句强调！",
      "第四句补充；",
      "第五句收尾",
    ]);

    // Prefers comma break when clause exceeds maxChunkLen
    const commaClause = "前半句讲清楚核心成本，后半句讲清楚止损条件和退路安排";
    const commaChunks = splitSpeechChunks(commaClause, 14);
    expect(commaChunks).toEqual(["前半句讲清楚核心成本，", "后半句讲清楚止损条件和退路安", "排"]);
    expect(commaChunks.every((c) => c.length <= 14)).toBe(true);

    // Hard-slices unpunctuated long runs at maxChunkLen
    const unpunctuated = "甲".repeat(25);
    const hardChunks = splitSpeechChunks(unpunctuated, 10);
    expect(hardChunks).toEqual(["甲".repeat(10), "甲".repeat(10), "甲".repeat(5)]);
    expect(hardChunks.every((c) => c.length <= 10)).toBe(true);
  });

  it("computes bounded per-chunk TTS watchdog timeouts scaling cleanly with playback rate", () => {
    expect(computeChunkWatchdogMs(10, 1)).toBe(10_000);
    expect(computeChunkWatchdogMs(40, 1)).toBe(16_800);
    expect(computeChunkWatchdogMs(40, 1.5)).toBe(11_200);
    expect(computeChunkWatchdogMs(80, 1.25)).toBe(26_880);
  });

  it("formats OS Chinese voice names cleanly and resolves pinned voice + tone presets within safe bounds", () => {
    expect(formatChineseVoiceLabel("Microsoft Xiaoxiao Online (Natural) - Chinese (Mainland)")).toBe(
      "晓晓 · 自然"
    );
    expect(formatChineseVoiceLabel("Microsoft Yunxi Online (Natural)")).toBe("云希 · 自然");
    expect(formatChineseVoiceLabel("Tingting")).toBe("婷婷");

    const pool = selectChineseVoicePool([
      { name: "Microsoft Xiaoxiao Online (Natural)", lang: "zh-CN" },
      { name: "Microsoft Yunxi Online (Natural)", lang: "zh-CN" },
      { name: "Microsoft Yunyang Online (Natural)", lang: "zh-CN" },
    ]);

    const autoRes = resolveSpeechParams({
      pool,
      speakerType: "seat",
      seatIndex: 1,
      preferredVoiceName: "auto",
      tonePreset: "natural",
      playbackRate: 1,
    });
    expect(autoRes.voice?.name).toBe("Microsoft Yunyang Online (Natural)");

    const pinnedDeep = resolveSpeechParams({
      pool,
      speakerType: "seat",
      seatIndex: 1,
      preferredVoiceName: "Microsoft Yunxi Online (Natural)",
      tonePreset: "deep",
      playbackRate: 1.25,
    });
    expect(pinnedDeep.voice?.name).toBe("Microsoft Yunxi Online (Natural)");
    expect(pinnedDeep.pitch).toBeLessThan(autoRes.pitch);
    expect(pinnedDeep.pitch).toBeGreaterThanOrEqual(0.65);
    expect(pinnedDeep.rate).toBeLessThanOrEqual(2);

    const warmRes = resolveSpeechParams({
      pool,
      speakerType: "host",
      preferredVoiceName: "auto",
      tonePreset: "warm",
      playbackRate: 1,
    });
    expect(warmRes.rate).toBeLessThan(1);
  });
});
