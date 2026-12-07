import { connection, NextResponse } from "next/server";
import { checkRequestRateLimit } from "@/lib/cache/rate-limit";
import { isSameOriginRequest, readJsonWithLimit } from "@/lib/http/request-guard";
import { createLlmClient } from "@/lib/llm/client";
import { isValidImageDataUrl, MAX_EXTRACTED_TEXT_CHARS, redactBasicPii } from "@/lib/roundtable/attachment";
import { checkDilemmaSafety } from "@/lib/roundtable/safety";

const EXTRACT_SYSTEM_PROMPT = `你是「纠结圆桌」的轻量化材料提炼助手。用户上传了一张截图（如 Offer 对比、聊天记录、院校/租房清单、知乎长图）或一份个人文字材料。
请把其中的核心纠结、关键选项与客观约束提炼为一段自然、简洁的第一人称中文描述（控制在 60-220 字，单段或两句，直接可填入输入框开启圆桌讨论）。
严格要求：
1. 自动隐私脱敏：绝不输出任何真实人名、手机号、微信号、邮箱、证件号、银行卡号或具体门牌号（可用“公司A/公司B”“某大厂”“某国企”替代敏感实体名）。
2. 忠实材料：保留真实的薪资区间、城市、年限、专业或关键顾虑等决策信息，绝不脑补材料里没有的事实。
3. 若图片/文件完全看不出任何决策纠结（例如纯风景照或空白图），请直接用一句话说明看到了什么并提醒用户补充一句话描述。
4. 只输出提炼后的正文，不要加“提炼结果：”等前缀或 Markdown 符号。`;

export async function POST(request: Request) {
  await connection();
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "拒绝跨站调用。" }, { status: 403 });
  }
  const rl = checkRequestRateLimit(request, "extract", 15, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `识别过于频繁，请 ${rl.retryAfterSec} 秒后再试。` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const parsed = await readJsonWithLimit<{
    imageDataUrl?: unknown;
    fileText?: unknown;
    fileName?: unknown;
  }>(request, 900 * 1024);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const imageDataUrl = typeof parsed.data.imageDataUrl === "string" ? parsed.data.imageDataUrl.trim() : "";
  const rawFileText = typeof parsed.data.fileText === "string" ? parsed.data.fileText.trim() : "";
  const fileName =
    typeof parsed.data.fileName === "string" ? parsed.data.fileName.trim().slice(0, 80) : "";

  if (!imageDataUrl && !rawFileText) {
    return NextResponse.json(
      { error: "请上传一张清晰截图（PNG/JPG/WebP）或文本文件（TXT/MD/CSV/JSON）。" },
      { status: 400 }
    );
  }

  if (imageDataUrl && !isValidImageDataUrl(imageDataUrl)) {
    return NextResponse.json(
      { error: "图片格式不支持或体积过大，请上传 10MB 以内的 PNG/JPG/WebP 截图。" },
      { status: 400 }
    );
  }

  const boundedText = rawFileText ? redactBasicPii(rawFileText.slice(0, MAX_EXTRACTED_TEXT_CHARS)) : "";
  if (boundedText) {
    const preSafety = checkDilemmaSafety(boundedText);
    if (!preSafety.safe) {
      return NextResponse.json({ safe: false, safety: preSafety });
    }
  }

  const llm = createLlmClient();
  if (!llm.isConfigured) {
    if (boundedText) {
      return NextResponse.json({
        safe: true,
        mode: "heuristic",
        text: boundedText.replace(/\s+/g, " ").slice(0, 260),
      });
    }
    return NextResponse.json(
      { error: "当前离线示例模式暂不支持图片识别，请直接输入文字或粘贴知乎链接。" },
      { status: 503 }
    );
  }

  try {
    const extracted = imageDataUrl
      ? await llm.completeMultimodal(
          [
            { role: "system", content: EXTRACT_SYSTEM_PROMPT },
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: "请帮我提炼这张截图里的核心纠结、选项与关键背景信息，并自动隐藏隐私。",
                },
                {
                  type: "image_url",
                  image_url: { url: imageDataUrl },
                },
              ],
            },
          ],
          { tier: "fast", temperature: 0.25, maxTokens: 320, timeoutMs: 18_000, signal: request.signal }
        )
      : await llm.complete(
          [
            { role: "system", content: EXTRACT_SYSTEM_PROMPT },
            {
              role: "user",
              content: `文件名：${fileName || "未命名文档"}\n文件内容：\n${boundedText}`,
            },
          ],
          { tier: "fast", temperature: 0.25, maxTokens: 320, timeoutMs: 15_000, signal: request.signal }
        );

    const cleanText = redactBasicPii(extracted.replace(/\*\*|__/g, "").replace(/\s+/g, " ")).slice(
      0,
      420
    );
    if (!cleanText) {
      return NextResponse.json(
        { error: "未能从该文件中提取到有效内容，请换一张清晰截图或补充一句话描述。" },
        { status: 422 }
      );
    }

    const postSafety = checkDilemmaSafety(cleanText);
    if (!postSafety.safe) {
      return NextResponse.json({ safe: false, safety: postSafety });
    }

    return NextResponse.json({
      safe: true,
      mode: "llm",
      text: cleanText,
    });
  } catch (err) {
    if (request.signal.aborted) {
      return NextResponse.json({ error: "识别已取消。" }, { status: 499 });
    }
    console.error("[/api/roundtable/extract] error:", err instanceof Error ? err.message : err);
    if (boundedText) {
      return NextResponse.json({
        safe: true,
        mode: "heuristic",
        text: boundedText.replace(/\s+/g, " ").slice(0, 260),
      });
    }
    return NextResponse.json(
      { error: "识图服务暂时繁忙，请稍后重试或直接输入文字描述。" },
      { status: 502 }
    );
  }
}
