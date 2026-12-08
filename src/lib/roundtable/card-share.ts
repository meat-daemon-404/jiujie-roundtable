import { isAllowedZhihuUrl } from "./seat-token";
import type { DecisionCard, SourceReference, UserLeaningSnapshot } from "./types";

const HASH_PREFIX = "#card=";
const MAX_ENCODED_LEN = 5800;

interface CompactSharedCardV1 {
  v: 1;
  t: string;
  k?: "personal_choice" | "public_debate";
  f: string[];
  c?: string[];
  d?: string;
  o: Array<[string, string]>;
  p: string[];
  g?: string[];
  a: string[];
  h: string;
  ls?: string;
  l?: [string, string, number, number];
  s: Array<[string, string, string, number]>;
  ts: string;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof btoa === "function"
      ? btoa(binary)
      : Buffer.from(bytes).toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  try {
    if (typeof atob === "function") {
      const binary = atob(padded);
      const out = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        out[i] = binary.charCodeAt(i);
      }
      return out;
    }
    return new Uint8Array(Buffer.from(padded, "base64"));
  } catch {
    return null;
  }
}

function buildCompactPayload(card: DecisionCard, maxSources: number): CompactSharedCardV1 {
  const safeSources = card.sources
    .filter((s) => isAllowedZhihuUrl(s.url))
    .slice(0, maxSources)
    .map<[string, string, string, number]>((s) => [
      s.title.slice(0, 48),
      s.url,
      s.authorName.slice(0, 20),
      Math.max(0, Math.floor(s.voteUpCount || 0)),
    ]);

  const payload: CompactSharedCardV1 = {
    v: 1,
    t: card.dilemmaTitle.slice(0, 60),
    ...(card.topicKind ? { k: card.topicKind } : {}),
    f: card.topFactors.slice(0, 4).map((x) => x.slice(0, 20)),
    ...(card.consensusPoints?.length
      ? { c: card.consensusPoints.slice(0, 2).map((x) => x.slice(0, 48)) }
      : {}),
    ...(card.coreDivergence ? { d: card.coreDivergence.slice(0, 70) } : {}),
    o: card.optionFits.slice(0, 3).map((item) => [item.option.slice(0, 18), item.bestFor.slice(0, 48)]),
    p: card.commonPitfalls.slice(0, 3).map((x) => x.slice(0, 48)),
    ...(card.unverifiedGaps?.length
      ? { g: card.unverifiedGaps.slice(0, 2).map((x) => x.slice(0, 48)) }
      : {}),
    a: (card.nextStepActions ?? []).slice(0, 3).map((x) => x.slice(0, 48)),
    h: card.hostNote.slice(0, 80),
    ...(card.leaningShiftSummary ? { ls: card.leaningShiftSummary.slice(0, 80) } : {}),
    ...(card.leaning
      ? {
          l: [
            card.leaning.leftOption.slice(0, 18),
            card.leaning.rightOption.slice(0, 18),
            Math.max(0, Math.min(100, Math.round(card.leaning.initialValue))),
            Math.max(0, Math.min(100, Math.round(card.leaning.currentValue))),
          ],
        }
      : {}),
    s: safeSources,
    ts: card.generatedAt || new Date().toISOString(),
  };
  return payload;
}

export function encodeSharedCardUrl(origin: string, card: DecisionCard): string | null {
  if (!origin || !card.dilemmaTitle?.trim()) return null;
  try {
    const base = new URL(origin);
    const encoder = new TextEncoder();
    for (const maxSources of [6, 4, 2, 0]) {
      const payload = buildCompactPayload(card, maxSources);
      const encoded = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
      if (encoded.length <= MAX_ENCODED_LEN) {
        return `${base.origin}/${HASH_PREFIX}${encoded}`;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function decodeSharedCardFromHash(hash: string): DecisionCard | null {
  if (!hash || !hash.startsWith(HASH_PREFIX)) return null;
  const encoded = hash.slice(HASH_PREFIX.length).trim();
  if (!encoded || encoded.length > MAX_ENCODED_LEN + 200) return null;

  const bytes = base64UrlToBytes(encoded);
  if (!bytes) return null;

  try {
    const raw = JSON.parse(new TextDecoder().decode(bytes)) as Partial<CompactSharedCardV1>;
    if (!raw || raw.v !== 1 || typeof raw.t !== "string" || !raw.t.trim()) {
      return null;
    }

    const cleanStrings = (arr: unknown, maxItems: number, maxLen: number): string[] =>
      Array.isArray(arr)
        ? arr
            .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
            .slice(0, maxItems)
            .map((x) => x.trim().slice(0, maxLen))
        : [];

    const optionFits = Array.isArray(raw.o)
      ? raw.o
          .filter(
            (pair): pair is [string, string] =>
              Array.isArray(pair) &&
              typeof pair[0] === "string" &&
              typeof pair[1] === "string" &&
              pair[0].trim().length > 0 &&
              pair[1].trim().length > 0
          )
          .slice(0, 3)
          .map(([option, bestFor]) => ({
            option: option.trim().slice(0, 24),
            bestFor: bestFor.trim().slice(0, 64),
          }))
      : [];

    const sources: SourceReference[] = Array.isArray(raw.s)
      ? raw.s
          .filter(
            (row): row is [string, string, string, number] =>
              Array.isArray(row) &&
              typeof row[0] === "string" &&
              typeof row[1] === "string" &&
              isAllowedZhihuUrl(row[1])
          )
          .slice(0, 6)
          .map(([title, url, authorName, voteUpCount], idx) => ({
            sourceId: `shared_src_${idx + 1}`,
            title: title.trim().slice(0, 64),
            url: url.trim(),
            authorName:
              typeof authorName === "string" && authorName.trim()
                ? authorName.trim().slice(0, 24)
                : "知乎答主",
            voteUpCount:
              typeof voteUpCount === "number" && Number.isFinite(voteUpCount)
                ? Math.max(0, Math.floor(voteUpCount))
                : 0,
            commentCount: 0,
            authorityLevel: "社区参考",
            excerpt: "",
          }))
      : [];

    const leaning: UserLeaningSnapshot | undefined =
      Array.isArray(raw.l) &&
      typeof raw.l[0] === "string" &&
      typeof raw.l[1] === "string" &&
      typeof raw.l[2] === "number" &&
      typeof raw.l[3] === "number"
        ? {
            leftOption: raw.l[0].slice(0, 24),
            rightOption: raw.l[1].slice(0, 24),
            initialValue: Math.max(0, Math.min(100, Math.round(raw.l[2]))),
            currentValue: Math.max(0, Math.min(100, Math.round(raw.l[3]))),
          }
        : undefined;

    const topicKind =
      raw.k === "public_debate" || raw.k === "personal_choice" ? raw.k : "personal_choice";

    return {
      dilemmaTitle: raw.t.trim().slice(0, 80),
      topicKind,
      topFactors: cleanStrings(raw.f, 4, 24),
      consensusPoints: cleanStrings(raw.c, 2, 64),
      coreDivergence: typeof raw.d === "string" ? raw.d.trim().slice(0, 80) : undefined,
      optionFits,
      commonPitfalls: cleanStrings(raw.p, 3, 64),
      unverifiedGaps: cleanStrings(raw.g, 2, 64),
      nextStepActions: cleanStrings(raw.a, 3, 64),
      hostNote:
        typeof raw.h === "string" && raw.h.trim()
          ? raw.h.trim().slice(0, 100)
          : "听完过来人的故事，决定权依然在你手里。",
      leaningShiftSummary: typeof raw.ls === "string" ? raw.ls.trim().slice(0, 100) : undefined,
      leaning,
      sources,
      generatedAt:
        typeof raw.ts === "string" && !Number.isNaN(Date.parse(raw.ts))
          ? raw.ts
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}
