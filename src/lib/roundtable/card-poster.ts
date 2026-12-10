import {
  buildPosterLayout,
  computeSafePosterScale,
  isInlinePosterPreviewPreferred,
  MAX_POSTER_CANVAS_AREA,
  MAX_POSTER_CANVAS_DIM,
  paintPosterCanvas,
  POSTER_THEME,
  renderPosterToOffscreenBlob,
  stackPosterBlocks,
  wrapCanvasText,
  type PlacedPosterBlock,
  type PosterBlock,
  type PosterCanvasCtx,
  type PosterExportResult,
} from "./card-poster-renderer";
import type { DecisionCard } from "./types";

export {
  computeSafePosterScale,
  isInlinePosterPreviewPreferred,
  MAX_POSTER_CANVAS_AREA,
  MAX_POSTER_CANVAS_DIM,
  POSTER_THEME,
  renderPosterToOffscreenBlob,
  stackPosterBlocks,
  wrapCanvasText,
  type PlacedPosterBlock,
  type PosterBlock,
  type PosterCanvasCtx,
  type PosterExportResult,
};

function tryRenderPosterViaWorker(
  card: DecisionCard,
  completedActionIndices: number[],
  zhihuUserName?: string | null
): Promise<Blob | null> {
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    let worker: Worker | null = null;
    const finish = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker?.terminate();
      worker = null;
      resolve(blob);
    };
    const timer = setTimeout(() => finish(null), 6000);
    try {
      worker = new Worker(new URL("./poster-worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (event: MessageEvent<{ ok?: boolean; blob?: Blob }>) => {
        const blob = event.data?.ok && event.data.blob instanceof Blob ? event.data.blob : null;
        finish(blob);
      };
      worker.onerror = () => finish(null);
      worker.postMessage({ card, completedActionIndices, zhihuUserName });
    } catch {
      finish(null);
    }
  });
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : null;
      resolve(result && result.startsWith("data:image/png;base64,") ? result : null);
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

function renderPosterMainThread(
  card: DecisionCard,
  completedActionIndices: number[],
  zhihuUserName?: string | null
): Promise<{ blob: Blob | null; dataUrl: string | null }> {
  const scale = 2;
  const width = 900;
  const padding = 54;
  const measureCanvas = document.createElement("canvas");
  const mctx = measureCanvas.getContext("2d");
  if (!mctx) {
    measureCanvas.width = 0;
    measureCanvas.height = 0;
    return Promise.resolve({ blob: null, dataUrl: null });
  }

  const layout = buildPosterLayout(mctx, card, completedActionIndices, width, padding);
  const effectiveScale = computeSafePosterScale(width, layout.height, scale);
  const canvas = document.createElement("canvas");
  return (async () => {
    try {
      canvas.width = Math.ceil(width * effectiveScale);
      canvas.height = Math.ceil(layout.height * effectiveScale);
      const ctx = canvas.getContext("2d");
      if (!ctx) return { blob: null, dataUrl: null };

      paintPosterCanvas(ctx, card, zhihuUserName, layout, width, padding, effectiveScale);

      const blob =
        typeof canvas.toBlob === "function"
          ? await new Promise<Blob | null>((resolve) =>
              canvas.toBlob((result) => resolve(result), "image/png")
            )
          : null;
      if (blob && blob.size > 0) {
        return { blob, dataUrl: null };
      }
      const dataUrl = canvas.toDataURL("image/png");
      if (dataUrl.startsWith("data:image/png;base64,") && dataUrl.length > 64) {
        return { blob: null, dataUrl };
      }
      return { blob: null, dataUrl: null };
    } finally {
      canvas.width = 0;
      canvas.height = 0;
      measureCanvas.width = 0;
      measureCanvas.height = 0;
    }
  })();
}

export async function renderCardPosterDataUrl(
  card: DecisionCard,
  completedActionIndices: number[] = [],
  zhihuUserName?: string | null
): Promise<string | null> {
  const workerBlob = await tryRenderPosterViaWorker(card, completedActionIndices, zhihuUserName);
  if (workerBlob && workerBlob.size > 0) {
    const dataUrl = await blobToDataUrl(workerBlob);
    if (dataUrl) return dataUrl;
  }
  const fallback = await renderPosterMainThread(card, completedActionIndices, zhihuUserName);
  if (fallback.dataUrl) return fallback.dataUrl;
  if (fallback.blob) return blobToDataUrl(fallback.blob);
  return null;
}

export async function exportDecisionCardPoster(
  card: DecisionCard,
  completedActionIndices: number[] = [],
  zhihuUserName?: string | null,
  preferInlinePreview = isInlinePosterPreviewPreferred()
): Promise<PosterExportResult> {
  const isDebate = card.topicKind === "public_debate";
  const filename = isDebate
    ? `纠结圆桌-多方观点复盘卡-${Date.now()}.png`
    : `纠结圆桌-决策卡-${Date.now()}.png`;

  try {
    let blob = await tryRenderPosterViaWorker(card, completedActionIndices, zhihuUserName);
    let dataUrl: string | null = null;
    if (!blob || blob.size === 0) {
      const mainRes = await renderPosterMainThread(card, completedActionIndices, zhihuUserName);
      blob = mainRes.blob;
      dataUrl = mainRes.dataUrl;
    }

    if (preferInlinePreview) {
      const resolvedDataUrl = dataUrl ?? (blob ? await blobToDataUrl(blob) : null);
      if (resolvedDataUrl && resolvedDataUrl.length > 64) {
        return { ok: true, mode: "preview", dataUrl: resolvedDataUrl };
      }
      return { ok: false, mode: "error" };
    }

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

    if (dataUrl && dataUrl.length > 64) {
      const link = document.createElement("a");
      link.download = filename;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      link.remove();
      return { ok: true, mode: "download" };
    }
    return { ok: false, mode: "error" };
  } catch (err) {
    console.error("Failed to export decision card PNG:", err);
    return { ok: false, mode: "error" };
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
