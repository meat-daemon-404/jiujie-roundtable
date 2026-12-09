import { isPartialSeatConsensus } from "./card-markdown";
import { sampleLeaningMilestones } from "./leaning";
import type { DecisionCard } from "./types";

export const POSTER_THEME = {
  // Core Surfaces (Claude 4-tier warm paper ladder — DESIGN.md §2.1)
  canvas: "#f6f2ea",
  oakWash: "#f4ead9",
  inset: "#faf7f2",
  paper: "#fbf9f5",
  card: "#fffdf9",
  elevated: "#ffffff",
  darkAnchor: "#1c1917",
  darkAnchorInk: "#fbf7ef",
  darkAnchorLabel: "#e5be84",

  // Warm Hairlines & Oak Accents (Zero cool slate/gray borders)
  hairlineSoft: "#ebe1d0",
  hairline: "#dfd2be",
  hairlineStrong: "#d4b88f",
  brass: "#c89d66",
  brassDeep: "#8b5e2b",
  trajectoryMidline: "#d6c7b0",

  // Warm Ink Hierarchy (Notion / Claude neutral ink ladder — projector-safe AA contrast)
  ink: "#1c1917",
  inkBody: "#3d3833",
  inkMuted: "#575049",
  inkFaint: "#6f6860",

  // Brand & Interactive Primary
  zhihuBlue: "#1763e8",
  zhihuBlueDeep: "#1354c7",
  zhihuBlueSoft: "#eaf2ff",

  // Offline Local Editorial Font Stacks (avoid jagged Windows SimSun bitmap fallback)
  editorialFont:
    "'Noto Serif SC', 'Source Han Serif CN', 'Songti SC', 'STZhongsong', 'STSong', 'PingFang SC', 'Microsoft YaHei', Georgia, serif",
  sansFont:
    "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif",
} as const;

export const MAX_POSTER_CANVAS_AREA = 16_000_000;
export const MAX_POSTER_CANVAS_DIM = 16_384;

/**
 * Computes a device-safe render scale capped by the iOS Safari 16M-pixel canvas
 * memory budget and 16,384px maximum single dimension.
 */
export function computeSafePosterScale(
  width: number,
  height: number,
  targetScale = 2
): number {
  return Math.min(
    targetScale,
    Math.sqrt(MAX_POSTER_CANVAS_AREA / Math.max(1, width * height)),
    MAX_POSTER_CANVAS_DIM / Math.max(1, Math.max(width, height))
  );
}

export interface PosterBlock {
  id: string;
  gapTop: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, topY: number) => void;
}

export interface PlacedPosterBlock {
  block: PosterBlock;
  topY: number;
}

/**
 * Pure single-source layout stacker shared by height measurement and Canvas rendering,
 * making measurement/draw drift structurally impossible.
 */
export function stackPosterBlocks(
  blocks: readonly PosterBlock[],
  startY: number,
  bottomPadding: number
): { placed: PlacedPosterBlock[]; totalHeight: number } {
  let cursorY = startY;
  const placed: PlacedPosterBlock[] = [];
  for (const block of blocks) {
    if (block.height <= 0) continue;
    cursorY += block.gapTop;
    placed.push({ block, topY: cursorY });
    cursorY += block.height;
  }
  return { placed, totalHeight: cursorY + bottomPadding };
}

const NO_LINE_START_PUNCT_RE = /^[。，、！？；：）》】」』”’…—%％.,!?;:)\]}]$/;
const LEADING_REACTION_EMOJI_RE = /^(?:🛡️|⚠️|🧭|💬)\s*/u;

export function wrapCanvasText(
  ctx: Pick<CanvasRenderingContext2D, "measureText">,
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
        if (NO_LINE_START_PUNCT_RE.test(ch)) {
          // CJK Kinsoku (避头点): never let closing punctuation or consecutive punctuation runs start a new line.
          const chars = Array.from(line);
          let cutIdx = chars.length;
          while (cutIdx > 0 && NO_LINE_START_PUNCT_RE.test(chars[cutIdx - 1])) {
            cutIdx -= 1;
          }
          if (cutIdx > 0) {
            cutIdx -= 1;
          }
          const carried = chars.slice(cutIdx).join("") + ch;
          if (cutIdx >= 1 && ctx.measureText(carried).width <= maxWidth) {
            lines.push(chars.slice(0, cutIdx).join(""));
            line = carried;
          } else {
            line = test;
          }
        } else {
          lines.push(line);
          line = ch;
        }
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
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, radius);
  } else {
    // Fallback for older WeChat X5 / Safari < 15.4 where CanvasRenderingContext2D.roundRect is absent
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
  }
  ctx.closePath();
}

export function isInlinePosterPreviewPreferred(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  // WeChat / QQ / DingTalk / Weibo / iOS in-app WebViews silently ignore programmatic <a download>
  const isRestrictedWebView = /MicroMessenger|MQQBrowser|QQ\/|DingTalk|Weibo/i.test(ua);
  const isIosWebView =
    /iPhone|iPad|iPod/i.test(ua) && !/Safari\//i.test(ua);
  return isRestrictedWebView || isIosWebView;
}

export interface PosterExportResult {
  ok: boolean;
  mode: "download" | "preview" | "error";
  dataUrl?: string;
}

function drawBorderedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient,
  stroke: string,
  lineWidth = 1.2
) {
  ctx.fillStyle = fill;
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.stroke();
  ctx.restore();
}

function drawBrassSpecularLine(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  alpha = 0.8
) {
  ctx.save();
  const grad = ctx.createLinearGradient(x, y, x + w, y);
  grad.addColorStop(0, "rgba(200, 157, 102, 0)");
  grad.addColorStop(0.5, `rgba(200, 157, 102, ${alpha})`);
  grad.addColorStop(1, "rgba(200, 157, 102, 0)");
  ctx.strokeStyle = grad;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.stroke();
  ctx.restore();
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
  ctx.strokeStyle = POSTER_THEME.brass;
  ctx.lineWidth = 1.5;
  ctx.lineCap = "square";

  const corners = [
    { x: inset, y: inset, dx: 1, dy: 1 },
    { x: width - inset, y: inset, dx: -1, dy: 1 },
    { x: inset, y: height - inset, dx: 1, dy: -1 },
    { x: width - inset, y: height - inset, dx: -1, dy: -1 },
  ];

  for (const c of corners) {
    ctx.beginPath();
    ctx.moveTo(c.x, c.y + c.dy * arm);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(c.x + c.dx * arm, c.y);
    ctx.stroke();

    const ix = c.x + c.dx * (innerInset - inset);
    const iy = c.y + c.dy * (innerInset - inset);
    ctx.save();
    ctx.strokeStyle = "rgba(200, 157, 102, 0.48)";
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
  const outerR = 48;
  const innerR = 40;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.11);

  const sealGrad = ctx.createRadialGradient(0, 0, 8, 0, 0, outerR);
  sealGrad.addColorStop(0, "rgba(232, 208, 168, 0.24)");
  sealGrad.addColorStop(1, "rgba(200, 157, 102, 0.08)");
  ctx.fillStyle = sealGrad;
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#b3884d";
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = POSTER_THEME.brass;
  ctx.lineWidth = 1.05;
  ctx.setLineDash([3, 2.5]);
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = "rgba(139, 94, 43, 0.36)";
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-35, -11);
  ctx.lineTo(35, -11);
  ctx.moveTo(-35, 11);
  ctx.lineTo(35, 11);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillStyle = "#9c6f38";
  ctx.font = `600 8.5px ${fontFamily}`;
  ctx.fillText("SALON ARCHIVE", 0, -23, 56);
  ctx.fillText(isDebate ? "DEBATE REVIEW" : "DECISION CARD", 0, 23, 56);

  ctx.fillStyle = POSTER_THEME.brassDeep;
  ctx.font = `700 9.5px ${fontFamily}`;
  ctx.fillText("◯ 纠结圆桌 · 2026", 0, 0.5, 76);

  ctx.restore();
}

const SHOCK_PILL_COLORS: Record<
  "shield" | "warn" | "honest" | "neutral",
  { bg: string; border: string; text: string; dot: string }
> = {
  shield: { bg: "#ecfdf5", border: "#a7f3d0", text: "#065f46", dot: "#059669" },
  warn: { bg: "#fffbeb", border: "#fcd34d", text: "#92400e", dot: "#d97706" },
  honest: { bg: "#eef2ff", border: "#c7d2fe", text: "#3730a3", dot: "#4f46e5" },
  neutral: {
    bg: POSTER_THEME.inset,
    border: POSTER_THEME.hairline,
    text: POSTER_THEME.inkBody,
    dot: POSTER_THEME.brassDeep,
  },
};

function layoutPillRows(
  ctx: CanvasRenderingContext2D,
  pills: Array<{ text: string; tone: "shield" | "warn" | "honest" | "neutral" }>,
  maxRowWidth: number,
  font: string,
  extraWidth = 22
): Array<Array<{ text: string; tone: "shield" | "warn" | "honest" | "neutral"; width: number }>> {
  ctx.font = font;
  const rows: Array<
    Array<{ text: string; tone: "shield" | "warn" | "honest" | "neutral"; width: number }>
  > = [];
  let currentRow: Array<{
    text: string;
    tone: "shield" | "warn" | "honest" | "neutral";
    width: number;
  }> = [];
  let rowW = 0;

  for (const pill of pills) {
    const w = Math.min(maxRowWidth, Math.ceil(ctx.measureText(pill.text).width) + extraWidth);
    const gap = currentRow.length > 0 ? 8 : 0;
    if (currentRow.length > 0 && rowW + gap + w > maxRowWidth) {
      rows.push(currentRow);
      currentRow = [{ ...pill, width: w }];
      rowW = w;
    } else {
      currentRow.push({ ...pill, width: w });
      rowW += gap + w;
    }
  }
  if (currentRow.length > 0) rows.push(currentRow);
  return rows;
}

export async function exportDecisionCardPoster(
  card: DecisionCard,
  completedActionIndices: number[] = [],
  zhihuUserName?: string | null,
  preferInlinePreview = isInlinePosterPreviewPreferred()
): Promise<PosterExportResult> {
  const scale = 2;
  const width = 900;
  const padding = 54;
  const contentWidth = width - padding * 2;
  const sansFont = POSTER_THEME.sansFont;
  const editorialFont = POSTER_THEME.editorialFont;
  const completedSet = new Set(completedActionIndices);
  const isDebate = card.topicKind === "public_debate";

  const measureCanvas = document.createElement("canvas");
  const mctx = measureCanvas.getContext("2d");
  if (!mctx) {
    measureCanvas.width = 0;
    measureCanvas.height = 0;
    return { ok: false, mode: "error" };
  }

  const blocks: PosterBlock[] = [];

  // 1. Editorial Masthead Title (leaves breathing room for top-right brass salon seal)
  const titleMaxWidth = contentWidth - 124;
  mctx.font = `700 32px ${editorialFont}`;
  const titleLines = wrapCanvasText(mctx, card.dilemmaTitle, titleMaxWidth);
  blocks.push({
    id: "title",
    gapTop: 0,
    height: titleLines.length * 46,
    draw: (ctx, topY) => {
      ctx.fillStyle = POSTER_THEME.ink;
      ctx.font = `700 32px ${editorialFont}`;
      let y = topY + 32;
      for (const l of titleLines) {
        ctx.fillText(l, padding, y, titleMaxWidth);
        y += 46;
      }
    },
  });

  // 2. Emotional Leaning Trajectory (warm parchment surface + #d6c7b0 oak midline)
  mctx.font = `600 17px ${sansFont}`;
  const leaningLines = card.leaningShiftSummary
    ? wrapCanvasText(mctx, `◆ ${card.leaningShiftSummary}`, contentWidth - 36)
    : [];
  const sparkPoints =
    card.leaning?.history && card.leaning.history.length >= 2
      ? sampleLeaningMilestones(card.leaning.history)
      : [];
  if (leaningLines.length > 0 || sparkPoints.length >= 2) {
    const sparkBoxH = sparkPoints.length >= 2 ? 116 : 0;
    const leaningH =
      16 +
      (leaningLines.length > 0 ? leaningLines.length * 26 + 8 : 0) +
      (sparkBoxH > 0 ? sparkBoxH + 14 : 6);
    blocks.push({
      id: "leaning",
      gapTop: 14,
      height: leaningH,
      draw: (ctx, topY) => {
        drawBorderedBox(
          ctx,
          padding,
          topY,
          contentWidth,
          leaningH,
          16,
          POSTER_THEME.inset,
          POSTER_THEME.hairline,
          1.2
        );

        let ly = topY + 34;
        if (leaningLines.length > 0) {
          ctx.fillStyle = POSTER_THEME.zhihuBlueDeep;
          ctx.font = `600 17px ${sansFont}`;
          for (const l of leaningLines) {
            ctx.fillText(l, padding + 18, ly, contentWidth - 36);
            ly += 26;
          }
        }

        if (sparkPoints.length >= 2) {
          const boxX = padding + 16;
          const boxY =
            leaningLines.length > 0 ? topY + 16 + leaningLines.length * 26 + 8 : topY + 16;
          const boxW = contentWidth - 32;
          const boxH = 116;
          drawBorderedBox(
            ctx,
            boxX,
            boxY,
            boxW,
            boxH,
            12,
            POSTER_THEME.card,
            POSTER_THEME.hairlineSoft,
            1
          );

          if (card.leaning) {
            const optionLabelMaxW = (boxW - 44) / 2;
            ctx.fillStyle = POSTER_THEME.inkMuted;
            ctx.font = `500 12.5px ${sansFont}`;
            ctx.textAlign = "left";
            ctx.fillText(`← ${card.leaning.leftOption}`, boxX + 14, boxY + 20, optionLabelMaxW);
            ctx.textAlign = "right";
            ctx.fillText(
              `${card.leaning.rightOption} →`,
              boxX + boxW - 14,
              boxY + 20,
              optionLabelMaxW
            );
            ctx.textAlign = "left";
          }

          const chartLeft = boxX + 70;
          const chartRight = boxX + boxW - 70;
          const chartTop = boxY + 36;
          const chartBottom = boxY + 78;
          const midY = (chartTop + chartBottom) / 2;

          ctx.save();
          ctx.strokeStyle = POSTER_THEME.trajectoryMidline;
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

          ctx.strokeStyle = POSTER_THEME.zhihuBlue;
          ctx.lineWidth = 2.8;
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
            ctx.fillStyle = POSTER_THEME.card;
            ctx.beginPath();
            ctx.arc(c.x, c.y, 5.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = POSTER_THEME.zhihuBlue;
            ctx.lineWidth = 2.4;
            ctx.stroke();

            ctx.fillStyle = POSTER_THEME.inkBody;
            ctx.font = `500 12.5px ${sansFont}`;
            ctx.fillText(`${c.label} ${c.value}%`, c.x, boxY + boxH - 12, 132);
          }
          ctx.textAlign = "left";
        }
      },
    });
  }

  // 3. Anti-confirmation-bias Listening Mirror
  if (card.listeningMirror) {
    const mirror = card.listeningMirror;
    mctx.font = `700 16.5px ${sansFont}`;
    const headlineLines = wrapCanvasText(mctx, `◉ ${mirror.headline}`, contentWidth - 36);
    const sentimentParts = [
      mirror.sentimentBreakdown.positive > 0 ? `正向 ${mirror.sentimentBreakdown.positive}` : "",
      mirror.sentimentBreakdown.mixed > 0 ? `中性 ${mirror.sentimentBreakdown.mixed}` : "",
      mirror.sentimentBreakdown.regret > 0 ? `踩坑 ${mirror.sentimentBreakdown.regret}` : "",
    ].filter(Boolean);
    mctx.font = `600 14px ${sansFont}`;
    const sentimentLines = sentimentParts.length
      ? wrapCanvasText(mctx, sentimentParts.join(" · "), contentWidth - 36)
      : [];
    mctx.font = `400 15.5px ${sansFont}`;
    const noteLines = wrapCanvasText(mctx, mirror.note, contentWidth - 36);
    const boxH =
      18 +
      headlineLines.length * 24 +
      (sentimentLines.length > 0 ? 5 + sentimentLines.length * 21 : 0) +
      (noteLines.length > 0 ? 5 + noteLines.length * 24 : 0) +
      14;

    blocks.push({
      id: "listening-mirror",
      gapTop: 14,
      height: boxH,
      draw: (ctx, topY) => {
        drawBorderedBox(
          ctx,
          padding,
          topY,
          contentWidth,
          boxH,
          16,
          mirror.balanced ? "#f2fbf7" : "#fdf8ee",
          mirror.balanced ? "#a7f3d0" : "#e5cc9c",
          1.3
        );

        let my = topY + 32;
        ctx.fillStyle = mirror.balanced ? "#065f46" : "#8b5e2b";
        ctx.font = `700 16.5px ${sansFont}`;
        for (const l of headlineLines) {
          ctx.fillText(l, padding + 18, my, contentWidth - 36);
          my += 24;
        }
        if (sentimentLines.length > 0) {
          my += 5;
          ctx.fillStyle = mirror.balanced ? "#047857" : "#9a6423";
          ctx.font = `600 14px ${sansFont}`;
          for (const l of sentimentLines) {
            ctx.fillText(l, padding + 18, my, contentWidth - 36);
            my += 21;
          }
        }
        if (noteLines.length > 0) {
          my += 5;
          ctx.fillStyle = mirror.balanced ? "#064e3b" : POSTER_THEME.inkBody;
          ctx.font = `400 15.5px ${sansFont}`;
          for (const l of noteLines) {
            ctx.fillText(l, padding + 18, my, contentWidth - 36);
            my += 24;
          }
        }
      },
    });
  }

  // 4. What-If Reality Shock Stress-Test Log (clean semantic dot pills, zero emoji tofu)
  const testedShocks = (card.testedShocks ?? []).slice(0, 3);
  if (testedShocks.length > 0) {
    const pillFont = `600 13px ${sansFont}`;
    const shockEntries = testedShocks.map((shock) => {
      mctx.font = `700 15.5px ${sansFont}`;
      const titleLinesLocal = wrapCanvasText(mctx, `• 「${shock.title}」`, contentWidth - 48);
      const pillRows = layoutPillRows(
        mctx,
        shock.reactions.map((r) => ({
          text: `${r.seatLabel} · ${r.badge.replace(LEADING_REACTION_EMOJI_RE, "")}`,
          tone: r.tone,
        })),
        contentWidth - 52,
        pillFont,
        30
      );
      const entryH =
        12 + titleLinesLocal.length * 22 + (pillRows.length > 0 ? 6 + pillRows.length * 32 : 4) + 8;
      return { titleLines: titleLinesLocal, pillRows, entryH };
    });
    const shockBoxH = 46 + shockEntries.reduce((acc, e) => acc + e.entryH + 8, 0) + 6;

    blocks.push({
      id: "tested-shocks",
      gapTop: 14,
      height: shockBoxH,
      draw: (ctx, topY) => {
        drawBorderedBox(
          ctx,
          padding,
          topY,
          contentWidth,
          shockBoxH,
          16,
          "#fdf8ee",
          POSTER_THEME.hairlineStrong,
          1.3
        );

        ctx.fillStyle = POSTER_THEME.brassDeep;
        ctx.font = `700 16.5px ${sansFont}`;
        ctx.fillText(
          "◆ 本场现实变数压测实录（按知乎原帖抗压边界）",
          padding + 18,
          topY + 30,
          contentWidth - 36
        );

        let curY = topY + 46;
        for (const entry of shockEntries) {
          drawBorderedBox(
            ctx,
            padding + 14,
            curY,
            contentWidth - 28,
            entry.entryH,
            12,
            POSTER_THEME.card,
            POSTER_THEME.hairlineSoft,
            1
          );

          ctx.fillStyle = POSTER_THEME.ink;
          ctx.font = `700 15.5px ${sansFont}`;
          let ty = curY + 26;
          for (const tl of entry.titleLines) {
            ctx.fillText(tl, padding + 24, ty, contentWidth - 48);
            ty += 22;
          }

          let py = ty + 2;
          ctx.font = pillFont;
          for (const row of entry.pillRows) {
            let px = padding + 26;
            for (const pill of row) {
              const colors = SHOCK_PILL_COLORS[pill.tone];
              drawBorderedBox(ctx, px, py, pill.width, 25, 12.5, colors.bg, colors.border, 1);

              ctx.fillStyle = colors.dot;
              ctx.beginPath();
              ctx.arc(px + 12, py + 12.5, 3, 0, Math.PI * 2);
              ctx.fill();

              ctx.fillStyle = colors.text;
              ctx.fillText(pill.text, px + 20, py + 17, pill.width - 28);
              px += pill.width + 8;
            }
            py += 32;
          }
          curY += entry.entryH + 8;
        }
      },
    });
  }

  // 5. Section 01: Top Factors (non-breaking warm card pills matching DecisionCardView)
  const factorPillFont = `600 15.5px ${sansFont}`;
  const factorPillRows = layoutPillRows(
    mctx,
    card.topFactors.map((f, i) => ({ text: `#${i + 1} ${f}`, tone: "neutral" as const })),
    contentWidth,
    factorPillFont,
    24
  );
  blocks.push({
    id: "factors",
    gapTop: 22,
    height: 36 + Math.max(1, factorPillRows.length) * 38,
    draw: (ctx, topY) => {
      ctx.fillStyle = POSTER_THEME.zhihuBlue;
      ctx.font = `700 21px ${editorialFont}`;
      ctx.fillText(
        isDebate ? "一、本场最核心的争论焦点" : "一、本场最关键的考量维度",
        padding,
        topY + 22,
        contentWidth
      );
      ctx.font = factorPillFont;
      let py = topY + 38;
      for (const row of factorPillRows) {
        let px = padding;
        for (const pill of row) {
          drawBorderedBox(
            ctx,
            px,
            py,
            pill.width,
            30,
            10,
            POSTER_THEME.card,
            POSTER_THEME.hairline,
            1.1
          );
          ctx.fillStyle = POSTER_THEME.ink;
          ctx.fillText(pill.text, px + 12, py + 20.5, pill.width - 20);
          px += pill.width + 8;
        }
        py += 38;
      }
    },
  });

  // 6. Consensus & Core Divergence (warm inset card + violet semantic divergence line)
  const partialConsensus = isPartialSeatConsensus(card);
  const fullSeatLabel =
    card.totalSeatCount && card.totalSeatCount < 4 ? `${card.totalSeatCount} 席` : "四席";
  const consensusBoxTitle = partialConsensus
    ? `▪ 已发言 ${card.participatingSeatCount} 席共识 & 核心分歧本质`
    : `▪ ${fullSeatLabel}共识底线 & 核心分歧本质`;
  mctx.font = `400 17.5px ${sansFont}`;
  const consensusLines = (card.consensusPoints ?? [])
    .slice(0, 2)
    .flatMap((c) => wrapCanvasText(mctx, `• ${c}`, contentWidth - 36));
  const divergenceLines = card.coreDivergence
    ? wrapCanvasText(mctx, `核心分歧：${card.coreDivergence}`, contentWidth - 36)
    : [];
  if (consensusLines.length > 0 || divergenceLines.length > 0) {
    const hasDivider = consensusLines.length > 0 && divergenceLines.length > 0;
    const boxH =
      48 +
      consensusLines.length * 26 +
      (hasDivider ? 16 : 0) +
      divergenceLines.length * 26 +
      14;
    blocks.push({
      id: "consensus",
      gapTop: 14,
      height: boxH,
      draw: (ctx, topY) => {
        drawBorderedBox(
          ctx,
          padding,
          topY,
          contentWidth,
          boxH,
          16,
          POSTER_THEME.inset,
          POSTER_THEME.hairline,
          1.2
        );

        ctx.fillStyle = POSTER_THEME.ink;
        ctx.font = `700 18.5px ${sansFont}`;
        ctx.fillText(consensusBoxTitle, padding + 18, topY + 32, contentWidth - 36);

        ctx.fillStyle = POSTER_THEME.inkBody;
        ctx.font = `400 17.5px ${sansFont}`;
        let iy = topY + 60;
        for (const l of consensusLines) {
          ctx.fillText(l, padding + 18, iy, contentWidth - 36);
          iy += 26;
        }
        if (divergenceLines.length > 0) {
          if (hasDivider) {
            ctx.save();
            ctx.strokeStyle = POSTER_THEME.hairlineSoft;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(padding + 18, iy - 10);
            ctx.lineTo(padding + contentWidth - 18, iy - 10);
            ctx.stroke();
            ctx.restore();
            iy += 16;
          }
          ctx.fillStyle = "#5b21b6";
          ctx.font = `500 17.5px ${sansFont}`;
          for (const l of divergenceLines) {
            ctx.fillText(l, padding + 18, iy, contentWidth - 36);
            iy += 26;
          }
        }
      },
    });
  }

  // 7. Section 02: Option Fits (elevated warm paper cards with #dfd2be hairlines)
  const fitBlocks = card.optionFits.map((fit) => {
    mctx.font = `700 19px ${sansFont}`;
    const optionLines = wrapCanvasText(mctx, `• ${fit.option}`, contentWidth - 36);
    mctx.font = `400 17.5px ${sansFont}`;
    const descLines = wrapCanvasText(mctx, fit.bestFor, contentWidth - 40);
    return {
      optionLines,
      descLines,
      boxH: 18 + optionLines.length * 28 + descLines.length * 27 + 14,
    };
  });
  if (fitBlocks.length > 0) {
    const fitsH = 38 + fitBlocks.reduce((acc, b) => acc + b.boxH + 12, 0) - 12;
    blocks.push({
      id: "option-fits",
      gapTop: 22,
      height: fitsH,
      draw: (ctx, topY) => {
        ctx.fillStyle = POSTER_THEME.zhihuBlue;
        ctx.font = `700 21px ${editorialFont}`;
        ctx.fillText(
          isDebate ? "二、各方立场的核心判断与前提" : "二、每条路分别适合什么样的人",
          padding,
          topY + 22,
          contentWidth
        );
        let y = topY + 38;
        for (const block of fitBlocks) {
          drawBorderedBox(
            ctx,
            padding,
            y,
            contentWidth,
            block.boxH,
            16,
            POSTER_THEME.card,
            POSTER_THEME.hairline,
            1.2
          );
          ctx.fillStyle = POSTER_THEME.ink;
          ctx.font = `700 19px ${sansFont}`;
          let ly = y + 32;
          for (const ol of block.optionLines) {
            ctx.fillText(ol, padding + 18, ly, contentWidth - 36);
            ly += 28;
          }
          ctx.fillStyle = POSTER_THEME.inkBody;
          ctx.font = `400 17.5px ${sansFont}`;
          for (const dl of block.descLines) {
            ctx.fillText(dl, padding + 24, ly, contentWidth - 40);
            ly += 27;
          }
          y += block.boxH + 12;
        }
      },
    });
  }

  // 8. Resonated Points
  mctx.font = `400 17.5px ${sansFont}`;
  const resonatedBlocks = (card.resonatedPoints ?? []).slice(0, 3).map((pt) =>
    wrapCanvasText(mctx, `• ${pt.speakerName}：${pt.excerpt}`, contentWidth - 36)
  );
  if (resonatedBlocks.length > 0) {
    const boxH = 48 + resonatedBlocks.reduce((acc, lines) => acc + lines.length * 26 + 8, 0) + 10;
    blocks.push({
      id: "resonated",
      gapTop: 18,
      height: boxH,
      draw: (ctx, topY) => {
        drawBorderedBox(ctx, padding, topY, contentWidth, boxH, 16, "#f2fbf7", "#a7f3d0", 1.2);
        ctx.fillStyle = "#065f46";
        ctx.font = `700 19px ${sansFont}`;
        ctx.fillText(
          isDebate ? "◆ 本场最具启发的一线亲历者原话" : "◆ 本场最戳中你的过来人原话",
          padding + 18,
          topY + 32,
          contentWidth - 36
        );
        ctx.fillStyle = "#064e3b";
        ctx.font = `400 17.5px ${sansFont}`;
        let ry = topY + 60;
        for (const lines of resonatedBlocks) {
          for (const l of lines) {
            ctx.fillText(l, padding + 18, ry, contentWidth - 36);
            ry += 26;
          }
          ry += 8;
        }
      },
    });
  }

  // 9. Section 03: Common Pitfalls
  mctx.font = `400 18.5px ${sansFont}`;
  const pitfallBlocks = card.commonPitfalls.map((pit, idx) =>
    wrapCanvasText(mctx, `${idx + 1}. ${pit}`, contentWidth)
  );
  if (pitfallBlocks.length > 0) {
    const pitH = 40 + pitfallBlocks.reduce((acc, lines) => acc + lines.length * 29 + 6, 0);
    blocks.push({
      id: "pitfalls",
      gapTop: 22,
      height: pitH,
      draw: (ctx, topY) => {
        ctx.fillStyle = POSTER_THEME.brassDeep;
        ctx.font = `700 21px ${editorialFont}`;
        ctx.fillText(
          isDebate ? "三、讨论常见误区" : "三、知乎过来人最常提到的 3 个坑",
          padding,
          topY + 22,
          contentWidth
        );
        ctx.fillStyle = POSTER_THEME.inkBody;
        ctx.font = `400 18.5px ${sansFont}`;
        let y = topY + 54;
        for (const lines of pitfallBlocks) {
          for (const l of lines) {
            ctx.fillText(l, padding, y, contentWidth);
            y += 29;
          }
          y += 6;
        }
      },
    });
  }

  // 10. Honest Blind Spots (warm inset #faf7f2 + #dfd2be hairline)
  mctx.font = `400 17.5px ${sansFont}`;
  const gapBlocks = (card.unverifiedGaps ?? []).slice(0, 2).map((gap) =>
    wrapCanvasText(mctx, `• ${gap}`, contentWidth - 36)
  );
  if (gapBlocks.length > 0) {
    const boxH = 46 + gapBlocks.reduce((acc, lines) => acc + lines.length * 26 + 6, 0) + 12;
    blocks.push({
      id: "gaps",
      gapTop: 14,
      height: boxH,
      draw: (ctx, topY) => {
        drawBorderedBox(
          ctx,
          padding,
          topY,
          contentWidth,
          boxH,
          16,
          POSTER_THEME.inset,
          POSTER_THEME.hairline,
          1.2
        );
        ctx.fillStyle = POSTER_THEME.ink;
        ctx.font = `700 18.5px ${sansFont}`;
        ctx.fillText(
          isDebate
            ? "▪ 公开讨论尚待验证的盲区（诚实边界）"
            : "▪ 过来人替你定不了的盲区（诚实边界）",
          padding + 18,
          topY + 31,
          contentWidth - 36
        );
        ctx.fillStyle = POSTER_THEME.inkBody;
        ctx.font = `400 17.5px ${sansFont}`;
        let gy = topY + 58;
        for (const lines of gapBlocks) {
          for (const l of lines) {
            ctx.fillText(l, padding + 18, gy, contentWidth - 36);
            gy += 26;
          }
          gy += 6;
        }
      },
    });
  }

  // 11. Next-Step 15-Minute Validation Actions
  mctx.font = `400 17.5px ${sansFont}`;
  const actionBlocks = (card.nextStepActions ?? []).slice(0, 3).map((act, idx) => {
    const isDone = completedSet.has(idx);
    return {
      isDone,
      lines: wrapCanvasText(mctx, `${isDone ? "☑" : "☐"} ${idx + 1}. ${act}`, contentWidth - 36),
    };
  });
  if (actionBlocks.length > 0) {
    const boxH = 48 + actionBlocks.reduce((acc, item) => acc + item.lines.length * 26 + 8, 0) + 10;
    blocks.push({
      id: "actions",
      gapTop: 16,
      height: boxH,
      draw: (ctx, topY) => {
        drawBorderedBox(
          ctx,
          padding,
          topY,
          contentWidth,
          boxH,
          16,
          "#f2f6fe",
          "rgba(23, 99, 232, 0.24)",
          1.2
        );
        ctx.fillStyle = POSTER_THEME.zhihuBlueDeep;
        ctx.font = `700 19px ${sansFont}`;
        ctx.fillText(
          isDebate ? "◆ 一手信源核查与延伸观察" : "◆ 今晚 15 分钟最小验证行动",
          padding + 18,
          topY + 32,
          contentWidth - 36
        );
        ctx.font = `400 17.5px ${sansFont}`;
        let ay = topY + 60;
        for (const item of actionBlocks) {
          ctx.fillStyle = item.isDone ? "#047857" : POSTER_THEME.ink;
          for (const l of item.lines) {
            ctx.fillText(l, padding + 18, ay, contentWidth - 36);
            ay += 26;
          }
          ay += 8;
        }
      },
    });
  }

  // 12. Grounded Veteran Time Capsules (up to 2, leaning-ordered, zero 1-sided bar)
  const rawCapsules = card.futureLetters ?? [];
  const orderedCapsules =
    card.leaning && card.leaning.currentValue > 55 && rawCapsules.length >= 2
      ? [rawCapsules[1], rawCapsules[0]]
      : rawCapsules.slice(0, 2);

  for (let cIdx = 0; cIdx < orderedCapsules.length; cIdx += 1) {
    const capsule = orderedCapsules[cIdx];
    const headerText = isDebate
      ? `◉ 一线亲历者核心观点 · ${capsule.option}`
      : `◉ 过来人时间胶囊 · ${capsule.option}`;
    mctx.font = `700 17.5px ${sansFont}`;
    const headerLines = wrapCanvasText(mctx, headerText, contentWidth - 40);
    mctx.font = `600 16.5px ${sansFont}`;
    const cTitleLines = wrapCanvasText(mctx, capsule.title, contentWidth - 40);

    let quoteLines: string[] = [];
    let quoteBoxH = 0;
    if (capsule.verbatimQuote) {
      mctx.font = `400 15.5px ${sansFont}`;
      quoteLines = wrapCanvasText(mctx, `“${capsule.verbatimQuote}”`, contentWidth - 72);
      quoteBoxH = 40 + quoteLines.length * 23;
    }

    mctx.font = `400 16.5px ${sansFont}`;
    const letterLines = wrapCanvasText(mctx, capsule.letter, contentWidth - 40);
    const boxH =
      14 +
      headerLines.length * 24 +
      4 +
      cTitleLines.length * 23 +
      8 +
      (quoteBoxH > 0 ? quoteBoxH + 10 : 24) +
      letterLines.length * 24 +
      14;

    blocks.push({
      id: `capsule-${cIdx}`,
      gapTop: cIdx === 0 ? 18 : 12,
      height: boxH,
      draw: (ctx, topY) => {
        const capsuleGrad = ctx.createLinearGradient(
          padding,
          topY,
          padding + contentWidth,
          topY + boxH
        );
        capsuleGrad.addColorStop(0, "#fdf9f0");
        capsuleGrad.addColorStop(1, POSTER_THEME.oakWash);
        drawBorderedBox(
          ctx,
          padding,
          topY,
          contentWidth,
          boxH,
          16,
          capsuleGrad,
          POSTER_THEME.hairlineStrong,
          1.4
        );

        let cursor = topY + 14;
        ctx.fillStyle = POSTER_THEME.brassDeep;
        ctx.font = `700 17.5px ${sansFont}`;
        for (const hl of headerLines) {
          ctx.fillText(hl, padding + 20, cursor + 18, contentWidth - 40);
          cursor += 24;
        }

        cursor += 4;
        ctx.fillStyle = POSTER_THEME.ink;
        ctx.font = `600 16.5px ${sansFont}`;
        for (const tl of cTitleLines) {
          ctx.fillText(tl, padding + 20, cursor + 14, contentWidth - 40);
          cursor += 23;
        }

        cursor += 8;
        const authorLabel = capsule.sourceAuthor || capsule.groundedSeatLabel;
        const votesSuffix =
          capsule.sourceVotes && capsule.sourceVotes > 0 ? `（${capsule.sourceVotes} 赞）` : "";

        if (quoteLines.length > 0 && quoteBoxH > 0) {
          const qx = padding + 20;
          const qw = contentWidth - 40;
          drawBorderedBox(
            ctx,
            qx,
            cursor,
            qw,
            quoteBoxH,
            10,
            POSTER_THEME.card,
            POSTER_THEME.hairlineSoft,
            1
          );

          ctx.fillStyle = POSTER_THEME.brassDeep;
          ctx.font = `600 14px ${sansFont}`;
          ctx.fillText(
            `知乎原帖实录 · ${authorLabel}${votesSuffix}`,
            qx + 14,
            cursor + 22,
            qw - 28
          );

          ctx.fillStyle = POSTER_THEME.inkBody;
          ctx.font = `400 15.5px ${sansFont}`;
          let qy = cursor + 44;
          for (const ql of quoteLines) {
            ctx.fillText(ql, qx + 14, qy, qw - 28);
            qy += 23;
          }
          cursor += quoteBoxH + 10;
        } else {
          ctx.fillStyle = POSTER_THEME.brassDeep;
          ctx.font = `500 14px ${sansFont}`;
          ctx.fillText(
            `依据：${capsule.groundedSeatLabel}${capsule.sourceAuthor ? ` · ${capsule.sourceAuthor}` : ""}${votesSuffix}`,
            padding + 20,
            cursor + 14,
            contentWidth - 40
          );
          cursor += 24;
        }

        ctx.fillStyle = POSTER_THEME.inkBody;
        ctx.font = `400 16.5px ${sansFont}`;
        for (const ll of letterLines) {
          ctx.fillText(ll, padding + 20, cursor + 16, contentWidth - 40);
          cursor += 24;
        }
      },
    });
  }

  // 12.5 Optional Zhihu Zhida Rational Supplement
  if (card.zhidaPerspective?.trim()) {
    mctx.font = `400 17px ${sansFont}`;
    const zhidaLines = wrapCanvasText(mctx, card.zhidaPerspective.trim(), contentWidth - 40);
    const zhidaH = 50 + zhidaLines.length * 25 + 16;
    blocks.push({
      id: "zhida-perspective",
      gapTop: 18,
      height: zhidaH,
      draw: (ctx, topY) => {
        drawBorderedBox(ctx, padding, topY, contentWidth, zhidaH, 16, "#f4f6ff", "#c7d2fe", 1.3);

        ctx.fillStyle = "#3730a3";
        ctx.font = `700 16px ${sansFont}`;
        ctx.fillText("◆ 知乎直答 · 理性补充视角", padding + 20, topY + 32, contentWidth - 40);

        ctx.fillStyle = POSTER_THEME.inkBody;
        ctx.font = `400 17px ${sansFont}`;
        let zy = topY + 60;
        for (const line of zhidaLines) {
          ctx.fillText(line, padding + 20, zy, contentWidth - 40);
          zy += 25;
        }
      },
    });
  }

  // 13. Claude-style Dark Anchor Liu Kanshan Closing Note (#1c1917 + #c89d66 brass rim & top specular line)
  mctx.font = `500 20.5px ${editorialFont}`;
  const hostNoteLines = wrapCanvasText(mctx, card.hostNote, contentWidth - 52);
  const noteBoxH = 60 + hostNoteLines.length * 33 + 22;
  blocks.push({
    id: "host-note",
    gapTop: 22,
    height: noteBoxH,
    draw: (ctx, topY) => {
      drawBorderedBox(
        ctx,
        padding,
        topY,
        contentWidth,
        noteBoxH,
        20,
        POSTER_THEME.darkAnchor,
        "rgba(200, 157, 102, 0.45)",
        1.4
      );
      drawBrassSpecularLine(ctx, padding + 32, topY + 1, contentWidth - 64, 0.85);

      ctx.fillStyle = POSTER_THEME.darkAnchorLabel;
      ctx.font = `600 15.5px ${sansFont}`;
      ctx.fillText("刘看山对你说", padding + 26, topY + 36, contentWidth - 52);

      ctx.fillStyle = POSTER_THEME.darkAnchorInk;
      ctx.font = `500 20.5px ${editorialFont}`;
      let ny = topY + 73;
      for (const l of hostNoteLines) {
        ctx.fillText(l, padding + 26, ny, contentWidth - 52);
        ny += 33;
      }
    },
  });

  // 14. Source Attribution Footer (with origin & mentionedYear metadata)
  const topSourceLines = card.sources.slice(0, 4).map((s) => {
    const shortTitle = `${s.title.slice(0, 24)}${s.title.length > 24 ? "…" : ""}`;
    const voteLabel =
      s.voteUpCount > 0
        ? `${s.voteUpCount} 赞`
        : s.origin === "direct_question"
          ? "原问题直连"
          : "知乎原帖";
    const yearTag = s.mentionedYear ? ` · ${s.mentionedYear}` : "";
    return `• 《${shortTitle}》— ${s.authorName}（${voteLabel}${yearTag}）`;
  });
  if (card.sources.length > 4) {
    topSourceLines.push(`……等共 ${card.sources.length} 篇知乎原帖`);
  }
  const footerH = 34 + topSourceLines.length * 22;
  blocks.push({
    id: "footer",
    gapTop: 22,
    height: footerH,
    draw: (ctx, topY) => {
      ctx.save();
      ctx.strokeStyle = POSTER_THEME.hairline;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padding, topY);
      ctx.lineTo(width - padding, topY);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = POSTER_THEME.inkMuted;
      ctx.font = `600 14.5px ${sansFont}`;
      ctx.fillText(
        `共溯源 ${card.sources.length} 篇知乎真实回答/文章 · 内容基于知乎开放能力整理，仅供参考`,
        padding,
        topY + 24,
        contentWidth
      );
      if (topSourceLines.length > 0) {
        ctx.fillStyle = POSTER_THEME.inkFaint;
        ctx.font = `400 13.5px ${sansFont}`;
        let sy = topY + 48;
        for (const srcLine of topSourceLines) {
          ctx.fillText(srcLine, padding, sy, contentWidth);
          sy += 22;
        }
      }
    },
  });

  // Single-source vertical layout computation
  const { placed, totalHeight: height } = stackPosterBlocks(blocks, 124, 52);
  const effectiveScale = computeSafePosterScale(width, height, scale);

  const canvas = document.createElement("canvas");
  try {
    canvas.width = Math.ceil(width * effectiveScale);
    canvas.height = Math.ceil(height * effectiveScale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return { ok: false, mode: "error" };

    ctx.scale(effectiveScale, effectiveScale);

    // Level 0: Warm parchment outer canvas (#f6f2ea)
    ctx.fillStyle = POSTER_THEME.canvas;
    ctx.fillRect(0, 0, width, height);

    // Level 2: Elevated warm paper card frame (#fffdf9 -> #fdfbf6 -> #f4ead9) + warm oak border (#d4b88f)
    const cardGrad = ctx.createLinearGradient(20, 20, width - 20, height - 20);
    cardGrad.addColorStop(0, POSTER_THEME.card);
    cardGrad.addColorStop(0.58, "#fdfbf6");
    cardGrad.addColorStop(1, POSTER_THEME.oakWash);
    drawBorderedBox(
      ctx,
      20,
      20,
      width - 40,
      height - 40,
      28,
      cardGrad,
      POSTER_THEME.hairlineStrong,
      2.4
    );

    // Inner specular highlight rim & top brass salon signature line
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = 1;
    drawRoundedRect(ctx, 22, 22, width - 44, height - 44, 26);
    ctx.stroke();
    ctx.restore();
    drawBrassSpecularLine(ctx, 68, 20.5, width - 136, 0.72);

    drawVintageCornerOrnaments(ctx, width, height);
    drawBrassSalonSeal(ctx, width - padding - 50, 88, sansFont, isDebate);

    ctx.fillStyle = POSTER_THEME.zhihuBlue;
    ctx.font = `700 19.5px ${sansFont}`;
    ctx.fillText(
      isDebate ? "◯ 纠结圆桌 · 多方观点复盘卡" : "◯ 纠结圆桌 · 个人决策卡",
      padding,
      70,
      titleMaxWidth
    );

    const trimmedUserName = zhihuUserName?.trim();
    ctx.fillStyle = POSTER_THEME.brassDeep;
    ctx.font = `500 13.5px ${sansFont}`;
    ctx.fillText(
      trimmedUserName
        ? `为 ${trimmedUserName} 整理 · ${formatPosterDate(card.generatedAt)} · 溯源 ${card.sources.length} 篇原帖`
        : `2026 知乎黑客松 S3 · 沙龙典藏版 · ${formatPosterDate(card.generatedAt)} · 溯源 ${card.sources.length} 篇原帖`,
      padding,
      93,
      titleMaxWidth
    );

    ctx.save();
    ctx.strokeStyle = POSTER_THEME.hairlineSoft;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padding, 108);
    ctx.lineTo(width - padding - 122, 108);
    ctx.stroke();
    ctx.restore();

    for (const { block, topY } of placed) {
      block.draw(ctx, topY);
    }

    const filename = isDebate
      ? `纠结圆桌-多方观点复盘卡-${Date.now()}.png`
      : `纠结圆桌-决策卡-${Date.now()}.png`;

    if (preferInlinePreview) {
      const dataUrl = canvas.toDataURL("image/png");
      if (dataUrl.startsWith("data:image/png;base64,") && dataUrl.length > 64) {
        return { ok: true, mode: "preview", dataUrl };
      }
      return { ok: false, mode: "error" };
    }

    if (typeof canvas.toBlob === "function") {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((result) => resolve(result), "image/png")
      );
      if (blob && blob.size > 0) {
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.download = filename;
        link.href = objectUrl;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 15_000);
        return { ok: true, mode: "download" };
      }
    }
    const dataUrl = canvas.toDataURL("image/png");
    if (!dataUrl.startsWith("data:image/png;base64,") || dataUrl.length <= 64) {
      return { ok: false, mode: "error" };
    }
    const link = document.createElement("a");
    link.download = filename;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    link.remove();
    return { ok: true, mode: "download" };
  } catch (err) {
    console.error("Failed to export decision card PNG:", err);
    return { ok: false, mode: "error" };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    measureCanvas.width = 0;
    measureCanvas.height = 0;
  }
}

export async function downloadDecisionCardPng(
  card: DecisionCard,
  completedActionIndices: number[] = [],
  zhihuUserName?: string | null
): Promise<boolean> {
  const res = await exportDecisionCardPoster(card, completedActionIndices, zhihuUserName, false);
  return res.ok;
}
