import { describe, expect, it } from "vitest";
import { buildAuthorFollowUpDraft } from "../author-reply";

describe("buildAuthorFollowUpDraft", () => {
  it("builds a polite, grounded Zhihu comment referencing title, author, dilemma, and user context", () => {
    const draft = buildAuthorFollowUpDraft(
      {
        title: "双非计算机考研上岸 985，读完三年回头看值不值得？ - 知乎",
        authorName: "清风架构师",
      },
      "考研、工作还是考公怎么选？",
      "双非大三，有一段小厂前端实习"
    );
    expect(draft).toContain("清风架构师老师");
    expect(draft).toContain("《双非计算机考研上岸 985，读完三年回头看值不值得？》");
    expect(draft).not.toContain("- 知乎");
    expect(draft).toContain("考研、工作还是考公怎么选？");
    expect(draft).toContain("双非大三，有一段小厂前端实习");
  });

  it("falls back gracefully when author is generic and context is empty", () => {
    const draft = buildAuthorFollowUpDraft({
      title: "现在买房还是租房划算？",
      authorName: "知乎用户",
    });
    expect(draft).toContain("刚看完答主在《现在买房还是租房划算？》里的真实分享");
    expect(draft).not.toContain("个人情况");
  });
});
