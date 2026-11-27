import { buildDecisionReviewIcs } from "./ics";
import type { DecisionCard, LeaningMilestone, RoundtableTurn } from "./types";

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  const paragraphs = text.split(/\r?\n/);
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    let line = "";
    for (const ch of trimmed) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line.length > 0) {
        lines.push(line);
        line = ch;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function isPartialSeatConsensus(card: DecisionCard): boolean {
  return Boolean(
    card.participatingSeatCount &&
      card.totalSeatCount &&
      card.participatingSeatCount < card.totalSeatCount
  );
}

function formatPosterDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}.${m}.${day}`;
}

function drawVintageCornerOrnaments(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
) {
  const inset = 36;
  const arm = 20;
  const innerInset = 42;
  const innerArm = 9;

  ctx.save();
  ctx.strokeStyle = "#bfa071";
  ctx.lineWidth = 1.6;
  ctx.lineCap = "square";

  const corners = [
    { x: inset, y: inset, dx: 1, dy: 1 },
    { x: width - inset, y: inset, dx: -1, dy: 1 },
    { x: inset, y: height - inset, dx: 1, dy: -1 },
    { x: width - inset, y: height - inset, dx: -1, dy: -1 },
  ];

  for (const c of corners) {
    // Outer book-page L-bracket
    ctx.beginPath();
    ctx.moveTo(c.x, c.y + c.dy * arm);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(c.x + c.dx * arm, c.y);
    ctx.stroke();

    // Fine inner secondary tick
    const ix = c.x + c.dx * (innerInset - inset);
    const iy = c.y + c.dy * (innerInset - inset);
    ctx.save();
    ctx.strokeStyle = "rgba(180, 142, 86, 0.55)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ix, iy + c.dy * innerArm);
    ctx.lineTo(ix, iy);
    ctx.lineTo(ix + c.dx * innerArm, iy);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawBrassSalonSeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  fontFamily: string,
  isDebate = false
) {
  const outerR = 49;
  const innerR = 41;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.11);

  // Subtle warm brass halo fill
  const sealGrad = ctx.createRadialGradient(0, 0, 8, 0, 0, outerR);
  sealGrad.addColorStop(0, "rgba(232, 208, 168, 0.24)");
  sealGrad.addColorStop(1, "rgba(200, 157, 102, 0.08)");
  ctx.fillStyle = sealGrad;
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.fill();

  // Outer brass ring
  ctx.strokeStyle = "#b3884d";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.stroke();

  // Inner concentric ring
  ctx.strokeStyle = "#cca66f";
  ctx.lineWidth = 1.1;
  ctx.setLineDash([3, 2.5]);
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Center stamp band rules
  ctx.strokeStyle = "rgba(164, 122, 62, 0.45)";
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-36, -11);
  ctx.lineTo(36, -11);
  ctx.moveTo(-36, 11);
  ctx.lineTo(36, 11);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // Top & bottom micro-inscriptions
  ctx.fillStyle = "#a37b43";
  ctx.font = `600 8.5px ${fontFamily}`;
  ctx.fillText("SALON ARCHIVE", 0, -23, 56);
  ctx.fillText(isDebate ? "DEBATE REVIEW" : "DECISION CARD", 0, 23, 56);

  // Center main brass seal text
  ctx.fillStyle = "#825c28";
  ctx.font = `700 9.5px ${fontFamily}`;
  ctx.fillText("◯ 纠结圆桌 · 2026", 0, 0.5, 76);

  ctx.restore();
}

function sampleMilestones(rawPts: LeaningMilestone[]): LeaningMilestone[] {
  if (rawPts.length <= 5) return rawPts;
  return [
    rawPts[0],
    rawPts[Math.floor(rawPts.length * 0.25)],
    rawPts[Math.floor(rawPts.length * 0.5)],
    rawPts[Math.floor(rawPts.length * 0.75)],
    rawPts[rawPts.length - 1],
  ];
}

export function downloadDecisionCardPng(
  card: DecisionCard,
  completedActionIndices: number[] = []
) {
  const scale = 2;
  const width = 900;
  const padding = 54;
  const contentWidth = width - padding * 2;
  const fontFamily = "'PingFang SC', 'Microsoft YaHei', sans-serif";
  const completedSet = new Set(completedActionIndices);
  const isDebate = card.topicKind === "public_debate";

  const measureCanvas = document.createElement("canvas");
  const mctx = measureCanvas.getContext("2d");
  if (!mctx) return;

  const titleMaxWidth = contentWidth - 124;
  mctx.font = `700 32px ${fontFamily}`;
  const titleLines = wrapCanvasText(mctx, card.dilemmaTitle, titleMaxWidth);

  mctx.font = `600 18px ${fontFamily}`;
  const leaningLines = card.leaningShiftSummary
    ? wrapCanvasText(mctx, `🧭 ${card.leaningShiftSummary}`, contentWidth - 32)
    : [];
  const sparkPoints =
    card.leaning?.history && card.leaning.history.length >= 2
      ? sampleMilestones(card.leaning.history)
      : [];
  const sparkHeight = sparkPoints.length >= 2 ? 122 : 0;

  const mirror = card.listeningMirror;
  let mirrorHeadlineLines: string[] = [];
  let mirrorSentimentLines: string[] = [];
  let mirrorNoteLines: string[] = [];
  let mirrorBoxH = 0;

  if (mirror) {
    mctx.font = `700 17px ${fontFamily}`;
    mirrorHeadlineLines = wrapCanvasText(mctx, `🪞 ${mirror.headline}`, contentWidth - 36);

    const sentimentParts = [
      mirror.sentimentBreakdown.positive > 0 ? `正向 ${mirror.sentimentBreakdown.positive}` : "",
      mirror.sentimentBreakdown.mixed > 0 ? `中性 ${mirror.sentimentBreakdown.mixed}` : "",
      mirror.sentimentBreakdown.regret > 0 ? `踩坑 ${mirror.sentimentBreakdown.regret}` : "",
    ].filter(Boolean);
    if (sentimentParts.length > 0) {
      mctx.font = `600 14.5px ${fontFamily}`;
      mirrorSentimentLines = wrapCanvasText(
        mctx,
        sentimentParts.join(" · "),
        contentWidth - 36
      );
    }

    mctx.font = `400 16px ${fontFamily}`;
    mirrorNoteLines = wrapCanvasText(mctx, mirror.note, contentWidth - 36);

    mirrorBoxH =
      16 +
      mirrorHeadlineLines.length * 24 +
      (mirrorSentimentLines.length > 0 ? 4 + mirrorSentimentLines.length * 22 : 0) +
      (mirrorNoteLines.length > 0 ? 4 + mirrorNoteLines.length * 24 : 0) +
      10;
  }

  const testedShockBlocks = (card.testedShocks ?? []).slice(0, 3).map((shock) => {
    const reactionsText = shock.reactions
      .map((r) => `${r.seatLabel}（${r.badge}）`)
      .join(" · ");
    mctx.font = `400 16px ${fontFamily}`;
    return wrapCanvasText(
      mctx,
      `• 「${shock.title}」→ ${reactionsText || "已完成原帖边界推演"}`,
      contentWidth - 36
    );
  });
  const shockBoxH =
    testedShockBlocks.length > 0
      ? 42 + testedShockBlocks.reduce((acc, lines) => acc + lines.length * 24 + 6, 0) + 10
      : 0;

  mctx.font = `500 20px ${fontFamily}`;
  const factorLines = wrapCanvasText(
    mctx,
    card.topFactors.map((f, i) => `#${i + 1} ${f}`).join("    "),
    contentWidth
  );

  const partialConsensus = isPartialSeatConsensus(card);
  const fullSeatLabel =
    card.totalSeatCount && card.totalSeatCount < 4 ? `${card.totalSeatCount} 席` : "四席";
  const consensusBoxTitle = partialConsensus
    ? `🤝 已发言 ${card.participatingSeatCount} 席共识 & 核心分歧本质`
    : `🤝 ${fullSeatLabel}共识底线 & 核心分歧本质`;

  mctx.font = `400 18px ${fontFamily}`;
  const consensusLines = (card.consensusPoints ?? [])
    .slice(0, 2)
    .flatMap((c) => wrapCanvasText(mctx, `• ${c}`, contentWidth - 36));
  const divergenceLines = card.coreDivergence
    ? wrapCanvasText(mctx, `⚡ 分歧本质：${card.coreDivergence}`, contentWidth - 36)
    : [];
  const insightBoxH =
    consensusLines.length > 0 || divergenceLines.length > 0
      ? 44 +
        consensusLines.length * 26 +
        (divergenceLines.length > 0 ? 10 + divergenceLines.length * 26 : 0) +
        14
      : 0;

  const fitBlocks = card.optionFits.map((fit) => {
    mctx.font = `700 20px ${fontFamily}`;
    const optionLines = wrapCanvasText(mctx, `• ${fit.option}`, contentWidth - 36);
    mctx.font = `400 18px ${fontFamily}`;
    const descLines = wrapCanvasText(mctx, fit.bestFor, contentWidth - 40);
    return {
      optionLines,
      descLines,
      boxH: 18 + optionLines.length * 28 + descLines.length * 28 + 14,
    };
  });

  mctx.font = `400 19px ${fontFamily}`;
  const pitfallBlocks = card.commonPitfalls.map((pit, idx) =>
    wrapCanvasText(mctx, `${idx + 1}. ${pit}`, contentWidth)
  );

  mctx.font = `400 18px ${fontFamily}`;
  const resonatedBlocks = (card.resonatedPoints ?? []).slice(0, 3).map((pt) =>
    wrapCanvasText(mctx, `• ${pt.speakerName}：${pt.excerpt}`, contentWidth - 36)
  );
  const resonatedBoxH =
    resonatedBlocks.length > 0
      ? 48 + resonatedBlocks.reduce((acc, lines) => acc + lines.length * 26 + 8, 0) + 12
      : 0;

  mctx.font = `400 18px ${fontFamily}`;
  const gapBlocks = (card.unverifiedGaps ?? []).slice(0, 2).map((gap) =>
    wrapCanvasText(mctx, `• ${gap}`, contentWidth - 36)
  );
  const gapBoxH =
    gapBlocks.length > 0
      ? 44 + gapBlocks.reduce((acc, lines) => acc + lines.length * 26 + 6, 0) + 12
      : 0;

  mctx.font = `400 18px ${fontFamily}`;
  const actionBlocks = (card.nextStepActions ?? []).slice(0, 3).map((act, idx) => {
    const isDone = completedSet.has(idx);
    return {
      isDone,
      lines: wrapCanvasText(mctx, `${isDone ? "☑" : "☐"} ${idx + 1}. ${act}`, contentWidth - 36),
    };
  });
  const actionBoxH =
    actionBlocks.length > 0
      ? 48 + actionBlocks.reduce((acc, item) => acc + item.lines.length * 26 + 8, 0) + 12
      : 0;

  const rawCapsules = card.futureLetters ?? [];
  const orderedCapsules =
    card.leaning && card.leaning.currentValue > 55 && rawCapsules.length >= 2
      ? [rawCapsules[1], rawCapsules[0]]
      : rawCapsules.slice(0, 2);

  const capsuleBlocks = orderedCapsules.map((capsule) => {
    const headerText = isDebate
      ? `🎙️ 一线亲历者核心观点 · ${capsule.option}`
      : `🕰️ 过来人时间胶囊 · ${capsule.option}`;
    mctx.font = `700 18px ${fontFamily}`;
    const headerLines = wrapCanvasText(mctx, headerText, contentWidth - 40);

    mctx.font = `600 16.5px ${fontFamily}`;
    const cTitleLines = wrapCanvasText(mctx, capsule.title, contentWidth - 40);

    let quoteLines: string[] = [];
    let quoteBoxH = 0;
    if (capsule.verbatimQuote) {
      mctx.font = `400 15.5px ${fontFamily}`;
      quoteLines = wrapCanvasText(mctx, `“${capsule.verbatimQuote}”`, contentWidth - 72);
      quoteBoxH = 40 + quoteLines.length * 23;
    }

    mctx.font = `400 16.5px ${fontFamily}`;
    const letterLines = wrapCanvasText(mctx, capsule.letter, contentWidth - 40);

    const boxH =
      14 +
      headerLines.length * 24 +
      4 +
      cTitleLines.length * 23 +
      8 +
      (quoteBoxH > 0 ? quoteBoxH + 10 : 24) +
      letterLines.length * 24 +
      12;

    return {
      capsule,
      headerLines,
      titleLines: cTitleLines,
      quoteLines,
      quoteBoxH,
      letterLines,
      boxH,
    };
  });

  mctx.font = `600 21px ${fontFamily}`;
  const hostNoteLines = wrapCanvasText(mctx, card.hostNote, contentWidth - 48);
  const noteBoxH = 58 + hostNoteLines.length * 32 + 24;

  const topSourceLines = card.sources.slice(0, 4).map((s) => {
    const shortTitle = `${s.title.slice(0, 26)}${s.title.length > 26 ? "…" : ""}`;
    const voteLabel = s.voteUpCount > 0 ? `（${s.voteUpCount} 赞）` : "（原问题回答）";
    return `• 《${shortTitle}》— ${s.authorName}${voteLabel}`;
  });
  if (card.sources.length > 4) {
    topSourceLines.push(`……等共 ${card.sources.length} 篇`);
  }

  const titleStartY = 148;
  let calcY = titleStartY + titleLines.length * 44;
  if (leaningLines.length > 0 || sparkHeight > 0) {
    const leaningH =
      (leaningLines.length > 0 ? 22 + leaningLines.length * 28 : 16) +
      (sparkHeight > 0 ? sparkHeight + 10 : 0);
    calcY += 8 + leaningH + 10;
  }
  if (mirrorBoxH > 0) calcY += mirrorBoxH + 14;
  if (shockBoxH > 0) calcY += shockBoxH + 14;
  calcY += 14 + 38 + factorLines.length * 32;
  if (insightBoxH > 0) calcY += 14 + insightBoxH + 8;
  calcY += 22 + 34 + fitBlocks.reduce((acc, b) => acc + b.boxH + 12, 0);
  if (resonatedBoxH > 0) calcY += 14 + resonatedBoxH + 10;
  calcY += 14 + 36 + pitfallBlocks.reduce((acc, lines) => acc + lines.length * 30 + 6, 0);
  if (gapBoxH > 0) calcY += 14 + gapBoxH + 10;
  if (actionBoxH > 0) calcY += 14 + actionBoxH + 10;
  if (capsuleBlocks.length > 0) {
    calcY += 14 + capsuleBlocks.reduce((acc, c) => acc + c.boxH + 12, 0);
  }

  const noteY = calcY + 24;
  const sourcesFooterH = topSourceLines.length > 0 ? 28 + topSourceLines.length * 22 : 0;
  const footerY = noteY + noteBoxH + 42;
  const height = footerY + sourcesFooterH + 58;

  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.scale(scale, scale);

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#fbf8f2");
  grad.addColorStop(0.55, "#ffffff");
  grad.addColorStop(1, "#f5ede0");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "#d6be9c";
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 22, 22, width - 44, height - 44, 28);
  ctx.stroke();

  // Four-corner vintage book-page flourishes & top-right circular brass salon seal
  drawVintageCornerOrnaments(ctx, width, height);
  drawBrassSalonSeal(ctx, width - padding - 50, 88, fontFamily, isDebate);

  // Magazine editorial masthead
  ctx.fillStyle = "#1763e8";
  ctx.font = `700 20px ${fontFamily}`;
  ctx.fillText(
    isDebate ? "◯ 纠结圆桌 · 多方观点复盘卡" : "◯ 纠结圆桌 · 个人决策卡",
    padding,
    70,
    titleMaxWidth
  );

  ctx.fillStyle = "#8c6838";
  ctx.font = `500 13.5px ${fontFamily}`;
  ctx.fillText(
    `2026 知乎黑客松 S3 · 沙龙典藏版 · ${formatPosterDate(card.generatedAt)} · 溯源 ${card.sources.length} 篇原帖`,
    padding,
    93,
    titleMaxWidth
  );

  // Editorial brass hairline rule beneath masthead
  ctx.save();
  ctx.strokeStyle = "rgba(198, 165, 118, 0.65)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(padding, 108);
  ctx.lineTo(width - padding - 122, 108);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = "#1c1917";
  ctx.font = `700 32px ${fontFamily}`;
  let y = titleStartY;
  for (const l of titleLines) {
    ctx.fillText(l, padding, y, titleMaxWidth);
    y += 44;
  }

  if (leaningLines.length > 0 || sparkHeight > 0) {
    y += 8;
    const leaningH =
      (leaningLines.length > 0 ? 22 + leaningLines.length * 28 : 16) +
      (sparkHeight > 0 ? sparkHeight + 10 : 0);
    ctx.fillStyle = "#eff6ff";
    drawRoundedRect(ctx, padding, y - 20, contentWidth, leaningH, 16);
    ctx.fill();

    let ly = y + 6;
    if (leaningLines.length > 0) {
      ctx.fillStyle = "#1e40af";
      ctx.font = `600 18px ${fontFamily}`;
      for (const l of leaningLines) {
        ctx.fillText(l, padding + 16, ly, contentWidth - 32);
        ly += 28;
      }
    }

    if (sparkPoints.length >= 2) {
      const boxX = padding + 16;
      const boxY = ly - 4;
      const boxW = contentWidth - 32;
      const boxH = 110;
      ctx.fillStyle = "rgba(255,255,255,0.88)";
      drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 12);
      ctx.fill();

      // Top leftOption / rightOption micro-labels
      if (card.leaning) {
        const optionLabelMaxW = (boxW - 44) / 2;
        ctx.fillStyle = "#64748b";
        ctx.font = `500 12.5px ${fontFamily}`;
        ctx.textAlign = "left";
        ctx.fillText(`← ${card.leaning.leftOption}`, boxX + 14, boxY + 18, optionLabelMaxW);
        ctx.textAlign = "right";
        ctx.fillText(`${card.leaning.rightOption} →`, boxX + boxW - 14, boxY + 18, optionLabelMaxW);
        ctx.textAlign = "left";
      }

      const chartLeft = boxX + 70;
      const chartRight = boxX + boxW - 70;
      const chartTop = boxY + 32;
      const chartBottom = boxY + 74;
      const midY = (chartTop + chartBottom) / 2;

      ctx.save();
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(chartLeft, midY);
      ctx.lineTo(chartRight, midY);
      ctx.stroke();
      ctx.restore();

      const coords = sparkPoints.map((pt, i) => {
        const px =
          sparkPoints.length === 1
            ? (chartLeft + chartRight) / 2
            : chartLeft + (i / (sparkPoints.length - 1)) * (chartRight - chartLeft);
        const clamped = Math.max(0, Math.min(100, pt.value));
        const py = chartBottom - (clamped / 100) * (chartBottom - chartTop);
        return { x: px, y: py, label: pt.label, value: clamped };
      });

      ctx.strokeStyle = "#1763e8";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      coords.forEach((c, idx) => {
        if (idx === 0) ctx.moveTo(c.x, c.y);
        else ctx.lineTo(c.x, c.y);
      });
      ctx.stroke();

      ctx.textAlign = "center";
      for (const c of coords) {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(c.x, c.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#1763e8";
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.fillStyle = "#475569";
        ctx.font = `500 13px ${fontFamily}`;
        ctx.fillText(`${c.label} ${c.value}%`, c.x, boxY + boxH - 12, 132);
      }
      ctx.textAlign = "left";
    }

    y += leaningH + 10;
  }

  if (mirror && mirrorBoxH > 0) {
    const mirrorTop = y - 14;
    ctx.fillStyle = mirror.balanced ? "#ecfdf5" : "#fffbeb";
    drawRoundedRect(ctx, padding, mirrorTop, contentWidth, mirrorBoxH, 16);
    ctx.fill();

    ctx.save();
    ctx.strokeStyle = mirror.balanced ? "#a7f3d0" : "#fde68a";
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, padding, mirrorTop, contentWidth, mirrorBoxH, 16);
    ctx.stroke();
    ctx.restore();

    let my = mirrorTop + 30;
    ctx.fillStyle = mirror.balanced ? "#065f46" : "#92400e";
    ctx.font = `700 17px ${fontFamily}`;
    for (const l of mirrorHeadlineLines) {
      ctx.fillText(l, padding + 18, my, contentWidth - 36);
      my += 24;
    }

    if (mirrorSentimentLines.length > 0) {
      my += 4;
      ctx.fillStyle = mirror.balanced ? "#047857" : "#b45309";
      ctx.font = `600 14.5px ${fontFamily}`;
      for (const l of mirrorSentimentLines) {
        ctx.fillText(l, padding + 18, my, contentWidth - 36);
        my += 22;
      }
    }

    if (mirrorNoteLines.length > 0) {
      my += 4;
      ctx.fillStyle = mirror.balanced ? "#064e3b" : "#78350f";
      ctx.font = `400 16px ${fontFamily}`;
      for (const l of mirrorNoteLines) {
        ctx.fillText(l, padding + 18, my, contentWidth - 36);
        my += 24;
      }
    }

    y += mirrorBoxH + 14;
  }

  if (shockBoxH > 0) {
    const shockTop = y - 14;
    ctx.fillStyle = "#fffbeb";
    drawRoundedRect(ctx, padding, shockTop, contentWidth, shockBoxH, 16);
    ctx.fill();

    ctx.save();
    ctx.strokeStyle = "#fcd34d";
    ctx.lineWidth = 1.4;
    drawRoundedRect(ctx, padding, shockTop, contentWidth, shockBoxH, 16);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "#92400e";
    ctx.font = `700 17px ${fontFamily}`;
    ctx.fillText(
      "💥 本场现实变数压测实录（按知乎原帖抗压边界）",
      padding + 18,
      shockTop + 28,
      contentWidth - 36
    );
    ctx.fillStyle = "#78350f";
    ctx.font = `400 16px ${fontFamily}`;
    let sy = shockTop + 54;
    for (const lines of testedShockBlocks) {
      for (const l of lines) {
        ctx.fillText(l, padding + 18, sy, contentWidth - 36);
        sy += 24;
      }
      sy += 6;
    }
    y += shockBoxH + 14;
  }

  y += 14;
  ctx.fillStyle = "#1763e8";
  ctx.font = `700 22px ${fontFamily}`;
  ctx.fillText(
    isDebate ? "一、本场最核心的争论焦点" : "一、本场最关键的考量维度",
    padding,
    y,
    contentWidth
  );
  y += 38;
  ctx.fillStyle = "#44403c";
  ctx.font = `500 20px ${fontFamily}`;
  for (const l of factorLines) {
    ctx.fillText(l, padding, y, contentWidth);
    y += 32;
  }

  if (insightBoxH > 0) {
    y += 14;
    ctx.fillStyle = "#f5f3ff";
    drawRoundedRect(ctx, padding, y, contentWidth, insightBoxH, 16);
    ctx.fill();
    ctx.fillStyle = "#5b21b6";
    ctx.font = `700 19px ${fontFamily}`;
    ctx.fillText(consensusBoxTitle, padding + 18, y + 30, contentWidth - 36);
    ctx.fillStyle = "#3b0764";
    ctx.font = `400 18px ${fontFamily}`;
    let iy = y + 58;
    for (const l of consensusLines) {
      ctx.fillText(l, padding + 18, iy, contentWidth - 36);
      iy += 26;
    }
    if (divergenceLines.length > 0) {
      iy += 10;
      for (const l of divergenceLines) {
        ctx.fillText(l, padding + 18, iy, contentWidth - 36);
        iy += 26;
      }
    }
    y += insightBoxH + 8;
  }

  y += 22;
  ctx.fillStyle = "#1763e8";
  ctx.font = `700 22px ${fontFamily}`;
  ctx.fillText(
    isDebate ? "二、各方立场的核心判断与前提" : "二、每条路分别适合什么样的人",
    padding,
    y,
    contentWidth
  );
  y += 34;
  for (const block of fitBlocks) {
    ctx.fillStyle = "#faf7f2";
    drawRoundedRect(ctx, padding, y, contentWidth, block.boxH, 16);
    ctx.fill();
    ctx.fillStyle = "#1c1917";
    ctx.font = `700 20px ${fontFamily}`;
    let ly = y + 32;
    for (const ol of block.optionLines) {
      ctx.fillText(ol, padding + 18, ly, contentWidth - 36);
      ly += 28;
    }
    ctx.fillStyle = "#57534e";
    ctx.font = `400 18px ${fontFamily}`;
    for (const dl of block.descLines) {
      ctx.fillText(dl, padding + 24, ly, contentWidth - 40);
      ly += 28;
    }
    y += block.boxH + 12;
  }

  if (resonatedBlocks.length > 0) {
    y += 14;
    ctx.fillStyle = "#ecfdf5";
    drawRoundedRect(ctx, padding, y, contentWidth, resonatedBoxH, 16);
    ctx.fill();
    ctx.fillStyle = "#065f46";
    ctx.font = `700 20px ${fontFamily}`;
    ctx.fillText(
      isDebate ? "💡 本场最具启发的一线亲历者原话" : "💡 本场最戳中你的过来人原话",
      padding + 18,
      y + 32,
      contentWidth - 36
    );
    ctx.fillStyle = "#064e3b";
    ctx.font = `400 18px ${fontFamily}`;
    let ry = y + 60;
    for (const lines of resonatedBlocks) {
      for (const l of lines) {
        ctx.fillText(l, padding + 18, ry, contentWidth - 36);
        ry += 26;
      }
      ry += 8;
    }
    y += resonatedBoxH + 10;
  }

  y += 14;
  ctx.fillStyle = "#b45309";
  ctx.font = `700 22px ${fontFamily}`;
  ctx.fillText(
    isDebate ? "三、讨论常见误区" : "三、知乎过来人最常提到的 3 个坑",
    padding,
    y,
    contentWidth
  );
  y += 36;
  ctx.fillStyle = "#44403c";
  ctx.font = `400 19px ${fontFamily}`;
  for (const lines of pitfallBlocks) {
    for (const l of lines) {
      ctx.fillText(l, padding, y, contentWidth);
      y += 30;
    }
    y += 6;
  }

  if (gapBlocks.length > 0) {
    y += 14;
    ctx.fillStyle = "#f5f5f4";
    drawRoundedRect(ctx, padding, y, contentWidth, gapBoxH, 16);
    ctx.fill();
    ctx.fillStyle = "#44403c";
    ctx.font = `700 19px ${fontFamily}`;
    ctx.fillText(
      isDebate
        ? "🔍 公开讨论尚待验证的盲区（诚实边界）"
        : "❓ 过来人替你定不了的盲区（诚实边界）",
      padding + 18,
      y + 30,
      contentWidth - 36
    );
    ctx.fillStyle = "#57534e";
    ctx.font = `400 18px ${fontFamily}`;
    let gy = y + 58;
    for (const lines of gapBlocks) {
      for (const l of lines) {
        ctx.fillText(l, padding + 18, gy, contentWidth - 36);
        gy += 26;
      }
      gy += 6;
    }
    y += gapBoxH + 10;
  }

  if (actionBlocks.length > 0) {
    y += 14;
    ctx.fillStyle = "#eff6ff";
    drawRoundedRect(ctx, padding, y, contentWidth, actionBoxH, 16);
    ctx.fill();
    ctx.fillStyle = "#1d4ed8";
    ctx.font = `700 20px ${fontFamily}`;
    ctx.fillText(
      isDebate ? "🧐 一手信源核查与延伸观察" : "✅ 今晚 15 分钟最小验证行动",
      padding + 18,
      y + 32,
      contentWidth - 36
    );
    ctx.font = `400 18px ${fontFamily}`;
    let ay = y + 60;
    for (const item of actionBlocks) {
      ctx.fillStyle = item.isDone ? "#047857" : "#1e3a8a";
      for (const l of item.lines) {
        ctx.fillText(l, padding + 18, ay, contentWidth - 36);
        ay += 26;
      }
      ay += 8;
    }
    y += actionBoxH + 10;
  }

  if (capsuleBlocks.length > 0) {
    y += 14;
    for (const cap of capsuleBlocks) {
      const capsuleGrad = ctx.createLinearGradient(
        padding,
        y,
        padding + contentWidth,
        y + cap.boxH
      );
      capsuleGrad.addColorStop(0, "#fdf9f0");
      capsuleGrad.addColorStop(1, "#f6ebd6");
      ctx.fillStyle = capsuleGrad;
      drawRoundedRect(ctx, padding, y, contentWidth, cap.boxH, 16);
      ctx.fill();

      ctx.save();
      ctx.strokeStyle = "#d6be9c";
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, padding, y, contentWidth, cap.boxH, 16);
      ctx.stroke();
      ctx.restore();

      let cursor = y + 14;
      ctx.fillStyle = "#78350f";
      ctx.font = `700 18px ${fontFamily}`;
      for (const hl of cap.headerLines) {
        ctx.fillText(hl, padding + 20, cursor + 18, contentWidth - 40);
        cursor += 24;
      }

      cursor += 4;
      ctx.fillStyle = "#292524";
      ctx.font = `600 16.5px ${fontFamily}`;
      for (const tl of cap.titleLines) {
        ctx.fillText(tl, padding + 20, cursor + 14, contentWidth - 40);
        cursor += 23;
      }

      cursor += 8;
      const authorLabel = cap.capsule.sourceAuthor || cap.capsule.groundedSeatLabel;
      const votesSuffix =
        cap.capsule.sourceVotes && cap.capsule.sourceVotes > 0
          ? `（${cap.capsule.sourceVotes} 赞）`
          : "";

      if (cap.quoteLines.length > 0 && cap.quoteBoxH > 0) {
        const qx = padding + 20;
        const qw = contentWidth - 40;
        ctx.fillStyle = "rgba(255, 252, 245, 0.88)";
        drawRoundedRect(ctx, qx, cursor, qw, cap.quoteBoxH, 10);
        ctx.fill();

        // Warm amber left accent rule
        ctx.fillStyle = "#d97706";
        drawRoundedRect(ctx, qx, cursor + 6, 4, cap.quoteBoxH - 12, 2);
        ctx.fill();

        ctx.fillStyle = "#92400e";
        ctx.font = `600 14.5px ${fontFamily}`;
        ctx.fillText(
          `知乎原帖实录 · ${authorLabel}${votesSuffix}`,
          qx + 16,
          cursor + 22,
          qw - 28
        );

        ctx.fillStyle = "#57534e";
        ctx.font = `400 15.5px ${fontFamily}`;
        let qy = cursor + 44;
        for (const ql of cap.quoteLines) {
          ctx.fillText(ql, qx + 16, qy, qw - 28);
          qy += 23;
        }
        cursor += cap.quoteBoxH + 10;
      } else {
        ctx.fillStyle = "#92400e";
        ctx.font = `500 14.5px ${fontFamily}`;
        ctx.fillText(
          `依据：${cap.capsule.groundedSeatLabel}${cap.capsule.sourceAuthor ? ` · ${cap.capsule.sourceAuthor}` : ""}${votesSuffix}`,
          padding + 20,
          cursor + 14,
          contentWidth - 40
        );
        cursor += 24;
      }

      ctx.fillStyle = "#44403c";
      ctx.font = `400 16.5px ${fontFamily}`;
      for (const ll of cap.letterLines) {
        ctx.fillText(ll, padding + 20, cursor + 16, contentWidth - 40);
        cursor += 24;
      }

      y += cap.boxH + 12;
    }
  }

  ctx.fillStyle = "#1c1917";
  drawRoundedRect(ctx, padding, noteY, contentWidth, noteBoxH, 20);
  ctx.fill();
  ctx.fillStyle = "#fbbf24";
  ctx.font = `600 17px ${fontFamily}`;
  ctx.fillText("刘看山对你说", padding + 24, noteY + 36, contentWidth - 48);
  ctx.fillStyle = "#fafaf9";
  ctx.font = `600 21px ${fontFamily}`;
  let ny = noteY + 72;
  for (const l of hostNoteLines) {
    ctx.fillText(l, padding + 24, ny, contentWidth - 48);
    ny += 32;
  }

  ctx.fillStyle = "#57534e";
  ctx.font = `600 15px ${fontFamily}`;
  ctx.fillText(
    `共溯源 ${card.sources.length} 篇知乎真实回答/文章 · 内容基于知乎开放能力整理，仅供参考`,
    padding,
    footerY,
    contentWidth
  );
  if (topSourceLines.length > 0) {
    ctx.fillStyle = "#78716c";
    ctx.font = `400 14px ${fontFamily}`;
    let sy = footerY + 26;
    for (const srcLine of topSourceLines) {
      ctx.fillText(srcLine, padding, sy, contentWidth);
      sy += 22;
    }
  }

  try {
    const dataUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.download = isDebate
      ? `纠结圆桌-多方观点复盘卡-${Date.now()}.png`
      : `纠结圆桌-决策卡-${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
  } catch (err) {
    console.error("Failed to export decision card PNG:", err);
  }
}

export function buildMinutesMarkdown(
  card: DecisionCard,
  turns: RoundtableTurn[] = [],
  completedActionIndices: number[] = []
): string {
  const completedSet = new Set(completedActionIndices);
  const isDebate = card.topicKind === "public_debate";
  const lines: string[] = [
    isDebate ? `# 纠结圆桌 · 多方观点复盘卡` : `# 纠结圆桌 · 个人决策纪要`,
    ``,
    `> 议题：**${card.dilemmaTitle}**`,
    `> 生成时间：${new Date(card.generatedAt).toLocaleString("zh-CN")}`,
    ...(card.listeningMirror
      ? [`> 🪞 本场倾听镜像：${card.listeningMirror.headline}（${card.listeningMirror.note}）`]
      : []),
    ``,
  ];

  if (card.leaningShiftSummary || card.leaning?.history?.length) {
    lines.push(isDebate ? `## 观点认同度演化轨迹` : `## 内心倾向轨迹`, ``);
    if (card.leaningShiftSummary) {
      lines.push(`- ${card.leaningShiftSummary}`);
    }
    if (card.leaning?.history && card.leaning.history.length >= 2) {
      const chain = card.leaning.history.map((m) => `${m.label} ${m.value}%`).join(" → ");
      lines.push(isDebate ? `- 倾向节点：${chain}` : `- 心路节点：${chain}`);
    }
    lines.push(``);
  }

  if (card.testedShocks?.length) {
    lines.push(
      `## 💥 现实变数压力测试实录`,
      ``,
      ...card.testedShocks.map((s) => {
        const summary = s.reactions.map((r) => `${r.seatLabel}：${r.badge}`).join("；");
        return `- **「${s.title}」** — ${summary || "已完成原帖边界推演"}`;
      }),
      ``
    );
  }

  if (card.consensusPoints?.length || card.coreDivergence) {
    const partialConsensus = isPartialSeatConsensus(card);
    const fullSeatLabel =
      card.totalSeatCount && card.totalSeatCount < 4 ? `${card.totalSeatCount} 席` : "四席";
    const consensusHeading = partialConsensus
      ? `## 已发言 ${card.participatingSeatCount} 席共识与核心分歧本质`
      : `## ${fullSeatLabel}共识底线与核心分歧本质`;
    const consensusBulletLabel = partialConsensus
      ? `已发言 ${card.participatingSeatCount} 席共识`
      : `${fullSeatLabel}共识`;

    lines.push(consensusHeading, ``);
    if (card.consensusPoints?.length) {
      lines.push(...card.consensusPoints.map((c) => `- **${consensusBulletLabel}**：${c}`));
    }
    if (card.coreDivergence) {
      lines.push(`- **分歧本质**：${card.coreDivergence}`);
    }
    lines.push(``);
  }

  lines.push(
    isDebate ? `## 一、最核心的争论焦点` : `## 一、最关键的考量维度`,
    ``,
    ...card.topFactors.map((f, i) => `${i + 1}. ${f}`),
    ``,
    isDebate ? `## 二、各方立场的核心判断与前提` : `## 二、每条路分别适合什么样的人`,
    ``,
    ...card.optionFits.map((o) => `- **${o.option}**：${o.bestFor}`),
    ``,
    isDebate ? `## 三、讨论常见误区` : `## 三、知乎过来人最常提到的 3 个坑`,
    ``,
    ...card.commonPitfalls.map((p, i) => `${i + 1}. ${p}`),
    ``
  );

  if (card.zhidaPerspective) {
    lines.push(`## 知乎直答 · 理性补充视角`, ``, card.zhidaPerspective, ``);
  }

  if (card.futureLetters?.length) {
    lines.push(
      isDebate
        ? `## 一线亲历者核心观点 · 原帖实录`
        : `## 过来人时间胶囊 · 回望提醒（基于本场知乎原帖实录）`,
      ``,
      ...card.futureLetters.flatMap((l) => [
        `### ${l.title}（依据：${l.groundedSeatLabel}${l.sourceAuthor ? ` · ${l.sourceAuthor}` : ""}）`,
        ``,
        ...(l.verbatimQuote ? [`> 知乎原话摘录：“${l.verbatimQuote}”`, ``] : []),
        l.letter,
        ``,
      ])
    );
  }

  if (card.resonatedPoints?.length) {
    lines.push(
      isDebate ? `## 最具启发的一线亲历者原话` : `## 最戳中你的过来人原话`,
      ``,
      ...card.resonatedPoints.map((r) => `- **${r.speakerName}**：${r.excerpt}`),
      ``
    );
  }

  if (card.unverifiedGaps?.length) {
    lines.push(
      isDebate
        ? `## 公开讨论尚待验证的盲区（诚实边界）`
        : `## 仍待你亲自核实的盲区（诚实边界）`,
      ``,
      ...card.unverifiedGaps.map((g) => `- ${g}`),
      ``
    );
  }

  if (card.nextStepActions?.length) {
    lines.push(
      isDebate ? `## 一手信源核查与延伸观察` : `## 今晚 15 分钟最小验证行动`,
      ``,
      ...card.nextStepActions.map((a, idx) => `- [${completedSet.has(idx) ? "x" : " "}] ${a}`),
      ``
    );
  }

  lines.push(`## 刘看山对你说`, ``, `> ${card.hostNote}`, ``);

  if (turns.length > 0) {
    lines.push(
      `## 本场圆桌实录`,
      ``,
      ...turns.map((t) => `- **${t.speakerName}**：${t.content}`),
      ``
    );
  }

  lines.push(
    `## 溯源知乎原帖（共 ${card.sources.length} 篇）`,
    ``,
    ...card.sources.map(
      (s) =>
        `- [《${s.title}》](${s.url}) — ${s.authorName}${
          s.voteUpCount > 0 ? `（${s.voteUpCount} 赞）` : "（原问题回答）"
        }`
    ),
    ``
  );

  if (card.relatedQuestions?.length) {
    lines.push(
      `## 知乎延伸讨论`,
      ``,
      ...card.relatedQuestions.map((q) => `- [${q.title}](${q.url})`),
      ``
    );
  }

  return lines.join("\n");
}

export function downloadMinutesMarkdown(
  card: DecisionCard,
  turns: RoundtableTurn[] = [],
  completedActionIndices: number[] = []
) {
  const md = buildMinutesMarkdown(card, turns, completedActionIndices);
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download =
    card.topicKind === "public_debate"
      ? `纠结圆桌-观点复盘纪要-${Date.now()}.md`
      : `纠结圆桌-会议纪要-${Date.now()}.md`;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadReviewIcs(card: DecisionCard) {
  const ics = buildDecisionReviewIcs(card, { daysAhead: 7 });
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = `纠结圆桌-7日复盘提醒.ics`;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
