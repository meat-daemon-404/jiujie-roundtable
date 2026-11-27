import { describe, expect, it } from "vitest";
import {
  cleanTextForSpeech,
  pickVoiceForSpeaker,
  selectChineseVoicePool,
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
});
