"use client";

import { useState } from "react";
import type { DecisionCard } from "@/lib/roundtable/types";

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  let line = "";
  for (const ch of text) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function downloadDecisionCardPng(card: DecisionCard) {
  const width = 900;
  const padding = 56;
  const contentWidth = width - padding * 2;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = 1280;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, width, 1280);
  grad.addColorStop(0, "#f0f7ff");
  grad.addColorStop(1, "#fffaf5");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, 1280);

  // Header bar
  ctx.fillStyle = "#0284c7";
  ctx.font = "600 22px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.fillText("纠结圆桌 · 我的个人决策卡（知乎黑客松 S3）", padding, 72);

  // Title
  ctx.fillStyle = "#0f172a";
  ctx.font = "700 34px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  let y = 126;
  for (const l of wrapCanvasText(ctx, card.dilemmaTitle, contentWidth)) {
    ctx.fillText(l, padding, y);
    y += 46;
  }

  y += 18;
  // Section 1: Top factors
  ctx.fillStyle = "#0369a1";
  ctx.font = "700 24px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.fillText("一、你最关键的考量因素", padding, y);
  y += 38;
  ctx.fillStyle = "#334155";
  ctx.font = "400 22px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.fillText(card.topFactors.map((f, i) => `${i + 1}. ${f}`).join("   "), padding, y);
  y += 52;

  // Section 2: Option fits
  ctx.fillStyle = "#0369a1";
  ctx.font = "700 24px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.fillText("二、每条路分别适合什么样的人", padding, y);
  y += 40;
  for (const fit of card.optionFits) {
    ctx.fillStyle = "#0f172a";
    ctx.font = "600 22px 'PingFang SC', 'Microsoft YaHei', sans-serif";
    ctx.fillText(`• ${fit.option}`, padding, y);
    y += 32;
    ctx.fillStyle = "#475569";
    ctx.font = "400 20px 'PingFang SC', 'Microsoft YaHei', sans-serif";
    for (const l of wrapCanvasText(ctx, fit.bestFor, contentWidth - 20)) {
      ctx.fillText(l, padding + 20, y);
      y += 30;
    }
    y += 12;
  }

  y += 12;
  // Section 3: Common pitfalls
  ctx.fillStyle = "#b45309";
  ctx.font = "700 24px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.fillText("三、过来人最常提到的 3 个坑", padding, y);
  y += 40;
  ctx.fillStyle = "#334155";
  ctx.font = "400 21px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  for (const [idx, pit] of card.commonPitfalls.entries()) {
    for (const l of wrapCanvasText(ctx, `${idx + 1}. ${pit}`, contentWidth)) {
      ctx.fillText(l, padding, y);
      y += 32;
    }
    y += 8;
  }

  // Host note
  y += 24;
  ctx.fillStyle = "#e0f2fe";
  ctx.fillRect(padding, y, contentWidth, 120);
  ctx.fillStyle = "#0c4a6e";
  ctx.font = "600 22px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  let ny = y + 44;
  for (const l of wrapCanvasText(ctx, `刘看山寄语：${card.hostNote}`, contentWidth - 40)) {
    ctx.fillText(l, padding + 20, ny);
    ny += 34;
  }

  // Footer
  ctx.fillStyle = "#64748b";
  ctx.font = "400 18px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.fillText(
    `共引用 ${card.sources.length} 篇知乎真实回答/文章 · AI 基于知乎内容生成，仅供参考`,
    padding,
    1228
  );

  const link = document.createElement("a");
  link.download = `纠结圆桌-决策卡-${Date.now()}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

export function DecisionCardView({
  card,
  onRestart,
}: {
  card: DecisionCard;
  onRestart: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopyShare = async () => {
    const text = [
      `我在「纠结圆桌」围绕【${card.dilemmaTitle}】听了几位知乎过来人聊完，整理出自己的决策卡：`,
      `核心考量：${card.topFactors.join(" / ")}`,
      ...card.optionFits.map((o) => `- ${o.option}：${o.bestFor}`),
      `避坑提醒：${card.commonPitfalls[0] ?? ""}`,
      `刘看山说：“${card.hostNote}”`,
      `#知乎黑客松 2026 #纠结圆桌`,
    ].join("\n");
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section className="rounded-3xl border border-sky-200 bg-gradient-to-br from-sky-50/80 via-white to-amber-50/50 p-6 shadow-md sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center rounded-full bg-sky-600 px-3 py-1 text-xs font-medium text-white">
          我的个人决策卡
        </span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => downloadDecisionCardPng(card)}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            保存决策卡图片 (PNG)
          </button>
          <button
            type="button"
            onClick={handleCopyShare}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {copied ? "已复制知乎想法文案 ✓" : "复制知乎想法文案"}
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-xs font-medium text-sky-700 hover:bg-sky-100"
          >
            开一桌新纠结
          </button>
        </div>
      </div>

      <h2 className="mt-4 text-2xl font-bold text-slate-900">{card.dilemmaTitle}</h2>

      <div className="mt-5 flex flex-wrap gap-2">
        {card.topFactors.map((factor, i) => (
          <span
            key={factor}
            className="rounded-lg border border-sky-200 bg-white px-3 py-1 text-xs font-medium text-sky-900"
          >
            #{i + 1} {factor}
          </span>
        ))}
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {card.optionFits.map((item) => (
          <div
            key={item.option}
            className="rounded-2xl border border-slate-200 bg-white/90 p-4"
          >
            <h3 className="text-sm font-semibold text-slate-900">{item.option}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.bestFor}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
        <h3 className="text-sm font-semibold text-amber-900">过来人最常提到的 3 个坑</h3>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-amber-950/90">
          {card.commonPitfalls.map((pit) => (
            <li key={pit}>{pit}</li>
          ))}
        </ol>
      </div>

      {card.zhidaPerspective && (
        <div className="mt-4 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
            知乎直答 · 理性补充视角
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
            {card.zhidaPerspective}
          </p>
        </div>
      )}

      <div className="mt-6 rounded-2xl bg-sky-900 px-5 py-4 text-sky-50">
        <p className="text-xs font-medium text-sky-200">刘看山对你说</p>
        <p className="mt-1 text-base font-medium leading-relaxed">{card.hostNote}</p>
      </div>

      <div className="mt-6 border-t border-slate-200 pt-4">
        <p className="text-xs font-semibold text-slate-500">
          本场圆桌引用的知乎原帖（共 {card.sources.length} 篇）
        </p>
        <ul className="mt-2 space-y-1.5">
          {card.sources.map((src) => (
            <li key={src.sourceId} className="text-xs text-slate-600">
              <a
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-slate-300 hover:text-sky-700"
              >
                《{src.title}》 — {src.authorName}（{src.voteUpCount} 赞）↗
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[11px] text-slate-400">
          提示：内容基于知乎开放能力检索结果整理生成，仅供参考，不替代专业决策建议。
        </p>
      </div>
    </section>
  );
}
