import { describe, expect, it } from "vitest";
import {
  extractZhihuQuestionId,
  extractZhihuQuestionUrl,
  stripZhihuUrls,
} from "../url";

describe("Zhihu question URL parser", () => {
  it("extracts and canonicalizes standard question and answer URLs", () => {
    expect(extractZhihuQuestionUrl("https://www.zhihu.com/question/654321098")).toBe(
      "https://www.zhihu.com/question/654321098"
    );
    expect(
      extractZhihuQuestionUrl("我刷到这个很纠结 https://www.zhihu.com/question/654321098/answer/99887766?utm_id=1")
    ).toBe("https://www.zhihu.com/question/654321098");
    expect(extractZhihuQuestionUrl("http://m.zhihu.com/question/12345")).toBe(
      "https://www.zhihu.com/question/12345"
    );
  });

  it("returns null for non-question Zhihu URLs or plain text", () => {
    expect(extractZhihuQuestionUrl("大厂高薪加班 vs 国企低薪稳定")).toBeNull();
    expect(extractZhihuQuestionUrl("https://zhuanlan.zhihu.com/p/123456")).toBeNull();
    expect(extractZhihuQuestionId("https://www.zhihu.com/question/987654")).toBe("987654");
  });

  it("strips URL cleanly to preserve user note", () => {
    expect(
      stripZhihuUrls("我也是双非研二 https://www.zhihu.com/question/654321098 很纠结")
    ).toBe("我也是双非研二 很纠结");
  });
});
