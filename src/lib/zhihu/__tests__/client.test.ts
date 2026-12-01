import { beforeEach, describe, expect, it, vi } from "vitest";
import { getZhihuCacheStats, resetZhihuClientStateForTests, ZhihuClient } from "../client";

describe("ZhihuClient caching, singleflight & quota protection", () => {
  beforeEach(() => {
    resetZhihuClientStateForTests();
  });

  it("deduplicates concurrent zhihuSearch calls via singleflight and caches results", async () => {
    const mockFetch = vi.fn<typeof fetch>(async () => {
      await new Promise((r) => setTimeout(r, 15));
      return new Response(
        JSON.stringify({
          Code: 0,
          Msg: "ok",
          Data: {
            Items: [
              {
                Title: "测试回答",
                Url: "http://www.zhihu.com/question/1/answer/2",
                Excerpt: "亲历分享",
                VoteUpCount: 100,
                CommentCount: 10,
                AuthorName: "知友A",
              },
            ],
          },
        }),
        { status: 200 }
      );
    });

    const client = new ZhihuClient({ accessSecret: "test-secret", fetchImpl: mockFetch });
    const [a, b] = await Promise.all([
      client.zhihuSearch("考研还是工作", 10),
      client.zhihuSearch("考研还是工作", 10),
    ]);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(a.Items[0].Url).toBe("https://www.zhihu.com/question/1/answer/2");
    expect(b.Items[0].Url).toBe("https://www.zhihu.com/question/1/answer/2");

    // Subsequent call hits LRU cache with 0 network calls
    await client.zhihuSearch("考研还是工作", 10);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(getZhihuCacheStats().searchEntries).toBe(1);
  });

  it("short-caches genuinely empty search results to prevent repeated quota burn", async () => {
    const mockFetch = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ Code: 0, Msg: "ok", Data: { Items: [] } }), { status: 200 })
    );
    const client = new ZhihuClient({ accessSecret: "test-secret", fetchImpl: mockFetch });

    const r1 = await client.zhihuSearch("极冷门无结果词", 10);
    const r2 = await client.zhihuSearch("极冷门无结果词", 10);
    expect(r1.Items).toEqual([]);
    expect(r2.Items).toEqual([]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("caches and singleflights askZhida completions to protect daily 100-req quota", async () => {
    const mockFetch = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "理性视角：先核对现金流与退路。" } }],
        }),
        { status: 200 }
      )
    );
    const client = new ZhihuClient({ accessSecret: "test-secret", fetchImpl: mockFetch });

    const [res1, res2] = await Promise.all([
      client.askZhida("zhida-fast-1p5", [{ role: "user", content: "考研还是工作" }]),
      client.askZhida("zhida-fast-1p5", [{ role: "user", content: "考研还是工作" }]),
    ]);
    expect(res1.choices[0].message.content).toContain("理性视角");
    expect(res2.choices[0].message.content).toContain("理性视角");
    expect(mockFetch).toHaveBeenCalledTimes(1);

    await client.askZhida("zhida-fast-1p5", [{ role: "user", content: "考研还是工作" }]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(getZhihuCacheStats().zhidaEntries).toBe(1);
  });
});
