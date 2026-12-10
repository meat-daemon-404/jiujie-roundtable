/// <reference lib="webworker" />

import { renderPosterToOffscreenBlob } from "./card-poster-renderer";
import type { DecisionCard } from "./types";

interface PosterWorkerRequest {
  card: DecisionCard;
  completedActionIndices: number[];
  zhihuUserName?: string | null;
}

self.onmessage = async (event: MessageEvent<PosterWorkerRequest>) => {
  try {
    const { card, completedActionIndices, zhihuUserName } = event.data;
    const blob = await renderPosterToOffscreenBlob(card, completedActionIndices, zhihuUserName);
    if (blob && blob.size > 0) {
      self.postMessage({ ok: true, blob });
    } else {
      self.postMessage({ ok: false });
    }
  } catch {
    self.postMessage({ ok: false });
  }
};
