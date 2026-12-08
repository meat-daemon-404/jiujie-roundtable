import type { SourceReference } from "./types";

/**
 * Generates a grounded, polite, zero-AI-cliché comment/follow-up draft referencing the
 * real Zhihu answer and the user's current dilemma, driving genuine human-to-human
 * interaction back to Zhihu creators.
 */
export function buildAuthorFollowUpDraft(
  source: Pick<SourceReference, "title" | "authorName">,
  dilemmaSummary?: string,
  userContext?: string
): string {
  const cleanTitle = source.title.replace(/\s*[-—–|｜]\s*知乎\s*$/, "").trim().slice(0, 48);
  const cleanSummary = (dilemmaSummary ?? "").trim().slice(0, 44);
  const cleanContext = (userContext ?? "").replace(/\s+/g, " ").trim().slice(0, 48);
  const authorHint =
    source.authorName && !/^知乎(答主|用户)$/.test(source.authorName.trim())
      ? `${source.authorName.trim()}老师`
      : "答主";

  const opening = cleanTitle
    ? `刚看完${authorHint}在《${cleanTitle}》里的真实分享，很有共鸣！`
    : `刚看完${authorHint}的这篇真实分享，很有共鸣！`;

  const dilemmaPart = cleanSummary
    ? `我目前也在权衡「${cleanSummary}」${cleanContext ? `（个人情况：${cleanContext}）` : ""}，`
    : cleanContext
      ? `结合我目前的情况（${cleanContext}），`
      : "";

  return `${opening}${dilemmaPart}想真诚请教下：放在当下这个环境里，如果重选一次，你觉得最不能踩的坑或最关键的判断点是什么？先谢过！`;
}
