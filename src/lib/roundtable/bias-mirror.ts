import type {
  DilemmaBreakdown,
  ExperienceRecord,
  ListeningMirrorSummary,
  ResonatedPoint,
  RoundtableSeat,
  RoundtableTurn,
  UserLeaningSnapshot,
} from "./types";

export interface BiasMirrorNudge {
  /** Deduplication key for frontend dismiss state, e.g. `${kind}:${suggestedSeatId}` */
  key: string;
  kind: "single_side_resonance" | "leaning_echo" | "unheard_counterpart";
  /** Liu Kanshan's warm, restrained first-person nudge (<= 68 chars) */
  message: string;
  suggestedSeatId: string;
  suggestedSeatLabel: string;
  /** Action button text, e.g. `👂 请「xxx」说句大实话` */
  ctaLabel: string;
  /** Follow-up prompt automatically sent to the suggested counterpart seat */
  prompt: string;
}

export interface ShockScenario {
  id: string;
  /** Short icon/tag, e.g. `💥 变数一`, `🌧️ 变数二`, `📉 变数三` */
  badge: string;
  /** Sharp 8-16 char reality black-swan short title without ellipsis */
  title: string;
  /** <= 18 char one-sentence impact description */
  impactHint: string;
  /** Must start with `【压力测试】` to trigger turn.ts strict grounding boundary */
  prompt: string;
}

export interface SeatShockTag {
  badge: string;
  tone: "shield" | "warn" | "honest" | "neutral";
}

type Sentiment = ExperienceRecord["outcomeSentiment"];

const SHOCK_BADGES = ["💥 变数一", "🌧️ 变数二", "📉 变数三"] as const;
const MAX_NUDGE_MESSAGE_LEN = 68;

const HONEST_BOUNDARY_RE =
  /(原帖未|原帖没|帖里没|原帖里没|未涉及|未提及|没写过|没交代|不敢编|不敢替你|没有遇到|没遇到|没碰上|没经历|经历的边界|经历边界|无法替你|没法替|没法保证|不好说|不同场景|不适用|无法验证)/;
const STRONG_WARN_PAIN_RE = /(后悔|踩坑|吃亏|扛不住|惨痛|劝退|很难回头|崩了|硬伤)/;
const MILD_SHOCK_WORD_RE = /(裁员|失利|落榜)/;
const SHIELD_BUFFER_RE =
  /(退路|缓冲|止损|兜底|保底|备选|储蓄|存款|生活费|副业|转行|切换|试错|提前准备|提前留|积累|熬过|稳住|实习项目|背书)/;

/**
 * Single source of truth for picking the 2 most contrasting seats (positive vs regret,
 * falling back to distinct stances, then [0, 1]). Shared by backend turn orchestration
 * and frontend tabletop clash-arc visualization so the arc never points to the wrong seat.
 */
export function pickClashSeatIndices(seats: RoundtableSeat[]): [number, number] | null {
  if (seats.length < 2) return null;
  if (seats.length === 2) return [0, 1];
  const posIdx = seats.findIndex((s) => s.experiences[0]?.outcomeSentiment === "positive");
  const regIdx = seats.findIndex(
    (s, idx) => idx !== posIdx && s.experiences[0]?.outcomeSentiment === "regret"
  );
  if (posIdx >= 0 && regIdx >= 0) return [posIdx, regIdx];
  const diffStanceIdx = seats.findIndex(
    (s, idx) => idx !== 0 && s.stanceTag !== seats[0].stanceTag
  );
  if (diffStanceIdx > 0) return [0, diffStanceIdx];
  return [0, 1];
}

function getSeatSentiment(seat: RoundtableSeat): Sentiment {
  return seat.experiences[0]?.outcomeSentiment ?? "mixed";
}

function compactText(text: string, maxLen: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return trimmed.slice(0, Math.max(1, maxLen));
}

function fitNudgeMessage(builder: (maxLabelLen: number) => string): string {
  for (const limit of [14, 10, 8, 6, 4]) {
    const candidate = builder(limit);
    if (candidate.length <= MAX_NUDGE_MESSAGE_LEN) {
      return candidate;
    }
  }
  return builder(4).slice(0, MAX_NUDGE_MESSAGE_LEN);
}

function collectSpokenSeatIds(seats: RoundtableSeat[], turns: RoundtableTurn[]): Set<string> {
  const validSeatIds = new Set(seats.map((s) => s.seatId));
  const seatIdByLabel = new Map(seats.map((s) => [s.label, s.seatId]));
  const spoken = new Set<string>();

  for (const turn of turns) {
    const attributedSeatId = turn.seatId ?? turn.originSeatId;
    if (attributedSeatId && validSeatIds.has(attributedSeatId)) {
      spoken.add(attributedSeatId);
    } else if (turn.speakerType === "seat" && seatIdByLabel.has(turn.speakerName)) {
      spoken.add(seatIdByLabel.get(turn.speakerName)!);
    }
  }
  return spoken;
}

function resolveResonatedSeats(
  seats: RoundtableSeat[],
  turns: RoundtableTurn[],
  resonatedMap: Record<string, ResonatedPoint>
): { uniqueSeats: RoundtableSeat[]; matchedSeatIdsPerPoint: string[] } {
  const seatById = new Map(seats.map((s) => [s.seatId, s]));
  const seatByLabel = new Map(seats.map((s) => [s.label, s]));
  const turnById = new Map(turns.map((t) => [t.turnId, t]));

  const seenSeatIds = new Set<string>();
  const uniqueSeats: RoundtableSeat[] = [];
  const matchedSeatIdsPerPoint: string[] = [];

  for (const [key, point] of Object.entries(resonatedMap)) {
    const turn = turnById.get(point.turnId) ?? turnById.get(key);
    let seat: RoundtableSeat | undefined;

    if (turn?.speakerType === "seat" && turn.seatId) {
      seat = seatById.get(turn.seatId);
    }
    if (!seat && point.speakerName) {
      seat = seatByLabel.get(point.speakerName);
    }
    if (!seat && turn?.speakerName) {
      seat = seatByLabel.get(turn.speakerName);
    }

    if (seat) {
      matchedSeatIdsPerPoint.push(seat.seatId);
      if (!seenSeatIds.has(seat.seatId)) {
        seenSeatIds.add(seat.seatId);
        uniqueSeats.push(seat);
      }
    }
  }

  return { uniqueSeats, matchedSeatIdsPerPoint };
}

function matchesOptionSide(seat: RoundtableSeat, sideLabel: string): boolean {
  const side = sideLabel.trim();
  if (!side) return false;
  const seatText = `${seat.stanceTag} ${seat.label} ${seat.experiences[0]?.chosenOption ?? ""}`;
  const key = side.slice(0, Math.min(2, side.length));
  if (key.length >= 2 && seatText.includes(key)) return true;
  const stanceKey = seat.stanceTag.trim().slice(0, 2);
  return stanceKey.length >= 2 && side.includes(stanceKey);
}

export function detectConfirmationBias(params: {
  seats: RoundtableSeat[];
  turns: RoundtableTurn[];
  resonatedMap: Record<string, ResonatedPoint>;
  leaning?: UserLeaningSnapshot;
  breakdown?: DilemmaBreakdown | null;
}): BiasMirrorNudge | null {
  const { seats, turns, resonatedMap, leaning, breakdown } = params;
  const isDebate = breakdown?.topicKind === "public_debate";
  if (seats.length < 2) return null;

  const spokenSeatIds = collectSpokenSeatIds(seats, turns);
  if (spokenSeatIds.size === 0) return null;

  const { uniqueSeats: resonatedSeats } = resolveResonatedSeats(seats, turns, resonatedMap);
  const resonatedSeatIds = new Set(resonatedSeats.map((s) => s.seatId));

  // Rule 1 (highest priority): single_side_resonance
  if (resonatedSeats.length >= 1) {
    const resSentiments = new Set(resonatedSeats.map(getSeatSentiment));
    const resStances = new Set(resonatedSeats.map((s) => s.stanceTag.trim()));
    const allSamePolarSentiment =
      resSentiments.size === 1 && (resSentiments.has("positive") || resSentiments.has("regret"));
    const allSameStance = resStances.size === 1;

    const isSingleSided = resonatedSeats.length === 1 || allSamePolarSentiment || allSameStance;

    if (isSingleSided) {
      const onlySentiment: Sentiment | null =
        resSentiments.size === 1 ? Array.from(resSentiments)[0] : null;
      const oppositePolar: Sentiment | null =
        onlySentiment === "positive"
          ? "regret"
          : onlySentiment === "regret"
            ? "positive"
            : null;

      let bestOpponent: RoundtableSeat | null = null;
      let bestScore = -1;

      for (const candidate of seats) {
        if (resonatedSeatIds.has(candidate.seatId)) continue;
        const candSentiment = getSeatSentiment(candidate);
        const isDifferentStance = !resStances.has(candidate.stanceTag.trim());
        const isOppositePolar = oppositePolar !== null && candSentiment === oppositePolar;
        const isMixedCounter =
          (onlySentiment === "positive" || onlySentiment === "regret") && candSentiment === "mixed";
        const isNonMixedCounter = onlySentiment === "mixed" && candSentiment !== "mixed";
        const isUnspoken = !spokenSeatIds.has(candidate.seatId);

        // Ensure candidate actually represents an opposing dimension relative to the detected bias
        const opposesSentiment = isOppositePolar || isMixedCounter || isNonMixedCounter;
        const validCounterpart =
          allSameStance && !allSamePolarSentiment
            ? isDifferentStance
            : allSamePolarSentiment && !allSameStance
              ? opposesSentiment
              : opposesSentiment || isDifferentStance;

        if (!validCounterpart) continue;

        let score = 0;
        if (isUnspoken) score += 85;
        if (isOppositePolar) score += 60;
        else if (isMixedCounter || isNonMixedCounter) score += 25;
        if (isDifferentStance) score += 30;

        if (score > bestScore) {
          bestScore = score;
          bestOpponent = candidate;
        }
      }

      if (bestOpponent) {
        const primaryResonated = resonatedSeats[0];
        const opponentSpoken = spokenSeatIds.has(bestOpponent.seatId);
        const isFirstGentleLike = resonatedSeats.length === 1;
        const message = fitNudgeMessage((maxLen) => {
          const rLabel = compactText(primaryResonated.label, maxLen);
          const oLabel = compactText(bestOpponent.label, maxLen);
          if (isFirstGentleLike) {
            return opponentSpoken
              ? `看山小提示：你刚赞同了「${rLabel}」，要不要顺手听对面「${oLabel}」再补一句${isDebate ? "另一面论据" : "相反经历"}做对照？`
              : `看山小提示：你刚赞同了「${rLabel}」，桌上「${oLabel}」还没开口，要不要听听${isDebate ? "另一面论据再下判断" : "另一面再拍板"}？`;
          }
          const biasHint =
            onlySentiment === "positive"
              ? "正向利好"
              : onlySentiment === "regret"
                ? "避坑吐槽"
                : compactText(primaryResonated.stanceTag, maxLen);
          return `看山防偏听提醒：你点的共鸣都偏向「${biasHint}」，要不要听对面「${oLabel}」泼盆冷水对照看？`;
        });

        return {
          key: `single_side_resonance:${bestOpponent.seatId}`,
          kind: "single_side_resonance",
          message,
          suggestedSeatId: bestOpponent.seatId,
          suggestedSeatLabel: bestOpponent.label,
          ctaLabel: isFirstGentleLike
            ? `👂 听「${compactText(bestOpponent.label, 12)}」说说${isDebate ? "另一面论据" : "另一面"}`
            : `👂 请「${compactText(bestOpponent.label, 12)}」泼盆冷水`,
          prompt: isFirstGentleLike
            ? isDebate
              ? `我刚才觉得「${primaryResonated.label}」说得很有道理，想再听听不同立场的真实观察做对照。请结合你知乎原帖里的亲历或一线案例，说说我最容易忽略的另一面论据。`
              : `我刚才觉得「${primaryResonated.label}」说得很有道理，想再听听不同方向的真实经历做对照。请结合你知乎原帖里的亲历，说说我最容易忽略的另一面。`
            : isDebate
              ? `我连续对偏向「${primaryResonated.label}」的观点很有共鸣，想主动听听反方意见打破信息茧房。请结合你知乎原帖里的真实观察，给我说说最现实的另一面论据。`
              : `我连续对偏向「${primaryResonated.label}」的观点很有共鸣，想主动听听反方意见打破信息茧房。请结合你知乎原帖里的真实经历，给我说说最现实的另一面代价。`,
        };
      }
    }
  }

  const unspokenSeats = seats.filter((s) => !spokenSeatIds.has(s.seatId));

  // Rule 2: leaning_echo
  if (
    leaning &&
    (leaning.currentValue <= 32 || leaning.currentValue >= 68) &&
    unspokenSeats.length > 0
  ) {
    const leaningSide = leaning.currentValue <= 32 ? leaning.leftOption : leaning.rightOption;

    let bestOpponent = unspokenSeats[0];
    let bestScore = -1;
    for (const candidate of unspokenSeats) {
      const sentiment = getSeatSentiment(candidate);
      const sameSide = matchesOptionSide(candidate, leaningSide);
      let score = 10;
      if (sentiment === "regret") score += sameSide ? 65 : 50;
      else if (sentiment === "mixed") score += 25;
      if (!sameSide) score += 40;

      if (score > bestScore) {
        bestScore = score;
        bestOpponent = candidate;
      }
    }

    const message = fitNudgeMessage((maxLen) => {
      const sideShort = compactText(leaningSide, Math.min(maxLen, 10));
      const oppShort = compactText(bestOpponent.label, maxLen);
      return isDebate
        ? `你现在已经明显偏向「${sideShort}」，但桌上「${oppShort}」还没开口——要不要先听听另一面论据再下判断？`
        : `你现在已经明显偏向「${sideShort}」，但桌上「${oppShort}」还没开口——要不要先听听不同结局再定？`;
    });

    return {
      key: `leaning_echo:${bestOpponent.seatId}`,
      kind: "leaning_echo",
      message,
      suggestedSeatId: bestOpponent.seatId,
      suggestedSeatLabel: bestOpponent.label,
      ctaLabel: `👂 请「${compactText(bestOpponent.label, 12)}」说句大实话`,
      prompt: isDebate
        ? `我现在内心已经有点偏向「${leaningSide}」，但想听完反方视角再做结论。请结合你知乎原帖里的真实经历或一线观察，讲讲我可能低估的现实局限或另一面论据。`
        : `我现在内心已经有点偏向「${leaningSide}」，但想听完不同结局再做决定。请结合你知乎原帖里的真实经历，讲讲我可能低估的现实代价或另一条出路。`,
    };
  }

  // Rule 3: unheard_counterpart
  const userTurnCount = turns.filter((t) => t.speakerType === "user").length;
  if (
    seats.length >= 3 &&
    spokenSeatIds.size <= 2 &&
    unspokenSeats.length > 0 &&
    userTurnCount >= 1
  ) {
    const spokenSeats = seats.filter((s) => spokenSeatIds.has(s.seatId));
    const spokenSentiments = new Set(spokenSeats.map(getSeatSentiment));
    const spokenStances = new Set(spokenSeats.map((s) => s.stanceTag.trim()));

    let bestUnheard = unspokenSeats[0];
    let bestScore = -1;
    for (const candidate of unspokenSeats) {
      const sentiment = getSeatSentiment(candidate);
      let score = 0;
      if (!spokenSentiments.has(sentiment)) score += sentiment === "regret" ? 50 : 35;
      if (!spokenStances.has(candidate.stanceTag.trim())) score += 30;
      if (score > bestScore) {
        bestScore = score;
        bestUnheard = candidate;
      }
    }

    const message = fitNudgeMessage((maxLen) => {
      const oppShort = compactText(bestUnheard.label, maxLen);
      return `看山提醒：已经聊了几轮，桌上「${oppShort}」一直还没发言——要不要也请 TA 补全另一块拼图？`;
    });

    return {
      key: `unheard_counterpart:${bestUnheard.seatId}`,
      kind: "unheard_counterpart",
      message,
      suggestedSeatId: bestUnheard.seatId,
      suggestedSeatLabel: bestUnheard.label,
      ctaLabel: `👂 请「${compactText(bestUnheard.label, 12)}」补充视角`,
      prompt: `前面聊了这么多，还没听过你的角度。请结合你知乎原帖里的亲身经历，补全我们刚才还没聊到的另一面考量。`,
    };
  }

  return null;
}

export function buildListeningMirror(params: {
  seats: RoundtableSeat[];
  turns: RoundtableTurn[];
  resonatedMap: Record<string, ResonatedPoint>;
  leaning?: UserLeaningSnapshot;
  topicKind?: "personal_choice" | "public_debate";
}): ListeningMirrorSummary {
  const { seats, turns, resonatedMap, topicKind } = params;
  const isDebate = topicKind === "public_debate";
  const peerLabel = isDebate ? "一线答主" : "过来人";
  const totalSeats = seats.length;
  const spokenSeatIds = collectSpokenSeatIds(seats, turns);
  const spokenSeats = seats.filter((s) => spokenSeatIds.has(s.seatId));
  const spokenCount = spokenSeats.length;
  const resonatedCount = Object.keys(resonatedMap).length;

  const sentimentBreakdown = {
    positive: 0,
    mixed: 0,
    regret: 0,
  };
  const spokenStances = new Set<string>();

  for (const seat of spokenSeats) {
    sentimentBreakdown[getSeatSentiment(seat)] += 1;
    if (seat.stanceTag.trim()) {
      spokenStances.add(seat.stanceTag.trim());
    }
  }

  const seatById = new Map(seats.map((s) => [s.seatId, s]));
  const { matchedSeatIdsPerPoint } = resolveResonatedSeats(seats, turns, resonatedMap);
  const resonatedSentiments = new Set<Sentiment>();
  for (const seatId of matchedSeatIdsPerPoint) {
    const seat = seatById.get(seatId);
    if (seat) resonatedSentiments.add(getSeatSentiment(seat));
  }

  const hasSingleSentimentResonanceSkew =
    resonatedCount >= 2 && matchedSeatIdsPerPoint.length >= 2 && resonatedSentiments.size === 1;

  const hasMinSpoken = totalSeats > 0 && spokenCount >= Math.min(3, totalSeats);
  const hasDiverseSentiments =
    sentimentBreakdown.positive > 0 &&
    (sentimentBreakdown.regret > 0 || sentimentBreakdown.mixed > 0);
  const hasDiverseStances = spokenStances.size >= 2;
  const balanced =
    hasMinSpoken && (hasDiverseSentiments || hasDiverseStances) && !hasSingleSentimentResonanceSkew;

  let headline: string;
  let note: string;

  const sentimentParts = [
    sentimentBreakdown.positive > 0 ? `正向${sentimentBreakdown.positive}` : "",
    sentimentBreakdown.mixed > 0 ? `中立${sentimentBreakdown.mixed}` : "",
    sentimentBreakdown.regret > 0 ? `避坑${sentimentBreakdown.regret}` : "",
  ].filter(Boolean);
  const sentimentLabel = sentimentParts.length > 0 ? sentimentParts.join("、") : "多方";

  if (totalSeats === 0 || spokenCount === 0) {
    headline = `已听取 0/${totalSeats} 席 · 尚未开聊`;
    note = `先听取不同立场的${peerLabel}发言，听取均衡画像会自动更新。`;
  } else if (balanced) {
    headline = `已听取 ${spokenCount}/${totalSeats} 席 · 多元视角较均衡`;
    note =
      resonatedCount >= 2
        ? `兼听${sentimentLabel}席，收藏的${resonatedCount}条共鸣视角也较均衡。`
        : resonatedCount === 1
          ? `兼听${sentimentLabel}席，并收藏了 1 条共鸣金句。`
          : isDebate
            ? `兼听${sentimentLabel}席，不同立场论据都纳入了对照。`
            : `兼听${sentimentLabel}席，不同结局都纳入了考量。`;
  } else if (hasSingleSentimentResonanceSkew) {
    headline = `已听取 ${spokenCount}/${totalSeats} 席 · 共鸣偏重单一情绪`;
    note = isDebate
      ? `你收藏的 ${resonatedCount} 条共鸣都落在同一阵营，下结论前建议复盘反方论据。`
      : `你收藏的 ${resonatedCount} 条共鸣都落在同一情绪面，拍板前建议复盘对立视角。`;
  } else if (!hasMinSpoken) {
    headline =
      hasDiverseSentiments || hasDiverseStances
        ? `已听取 ${spokenCount}/${totalSeats} 席 · 尚有未听席位`
        : `已听取 ${spokenCount}/${totalSeats} 席 · 偏重单一视角`;
    note = isDebate
      ? `桌上还有 ${totalSeats - spokenCount} 位${peerLabel}未发言，补全视角后再判断会更全面。`
      : `桌上还有 ${totalSeats - spokenCount} 位${peerLabel}未发言，补全视角后再定会更稳妥。`;
  } else {
    headline = `已听取 ${spokenCount}/${totalSeats} 席 · 偏重单一视角`;
    note = isDebate
      ? "当前已听取的席位立场较接近，建议多追问一句反方的一手证据。"
      : "当前已听取的席位立场或情绪较接近，建议多追问一句反方代价。";
  }

  return {
    spokenCount,
    totalSeats,
    resonatedCount,
    balanced,
    sentimentBreakdown,
    headline,
    note,
  };
}

function buildStressPrompt(title: string, isDebate: boolean): string {
  if (isDebate) {
    return `【压力测试】反事实假设「${title}」：请仅依据你知乎原帖中的真实经历或一线观察，说明抗压退路或最先暴露的短板；若原帖未涉及，请坦诚说明经历边界，绝不编造。`;
  }
  return `【压力测试】假设遇到「${title}」这个现实变数：请仅依据你知乎原帖中的真实经历，说明你当年的抗压退路与止损边界；若原帖未涉及该变数，请坦诚说明经历边界，绝不编造。`;
}

function cleanScenarioTitle(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:[+＋•·\-\s]+|\d+\s*[.、)）:：]\s*)+/, "")
    .replace(/^["“「『【]+|["”」』】]+$/g, "")
    .replace(/[。！!？?…]+$/g, "")
    .replace(/\.{2,}$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

interface ScenarioTemplate {
  title: string;
  impactHint: string;
}

function pickFallbackTemplates(breakdown: DilemmaBreakdown | null): ScenarioTemplate[] {
  const isDebate = breakdown?.topicKind === "public_debate";
  if (isDebate) {
    return [
      { title: "行业补贴与红利明年突然退坡", impactHint: "红利退潮后检验真实护城河" },
      { title: "核心技术路线或监管规则剧变", impactHint: "外部规则重洗下的脆弱环节" },
      { title: "拉长到三年后的长期隐性代价", impactHint: "短期高光背后被忽略的成本" },
    ];
  }

  const corpus = breakdown
    ? `${breakdown.rawInput} ${breakdown.summary} ${breakdown.options.join(" ")}`
    : "";

  if (/(异地|恋爱|结婚|对象|伴侣|分手|彩礼|婚后|另一半|感情)/.test(corpus)) {
    return [
      { title: "一方工作变动异地再延两年", impactHint: "时间拉长后信任与机会成本倍增" },
      { title: "双方家庭在定居城市僵持不下", impactHint: "家庭阻力下谁来承担退让代价" },
      { title: "高强度加班导致沟通彻底断层", impactHint: "高压日常里亲密关系的真实韧性" },
    ];
  }

  if (/(考研|二战|考公|体制|读博|直博|读研|专硕|学硕|申博|上岸)/.test(corpus)) {
    return [
      { title: "二战落榜且存款见底无应届身份", impactHint: "校招窗口关闭与资金双重承压" },
      { title: "上岸后发现科研或体制严重内耗", impactHint: "现实落差大于预期时能否止损" },
      { title: "同龄人先工作已涨薪攒下积蓄", impactHint: "时间差带来的心理与经济落差" },
    ];
  }

  if (/(留学|港硕|香港|授课硕|出国|湾区|深圳|上海|北京|买房|定居|落户|二线|回老家|省会)/.test(corpus)) {
    return [
      { title: "毕业半年没拿到预期薪资与岗位", impactHint: "高投入回报周期拉长后的资金压力" },
      { title: "家庭突然需要一笔大额应急开销", impactHint: "突发支出是否会击穿家庭安全垫" },
      { title: "政策变动或租房通勤成本大涨", impactHint: "刚性生活成本上涨后的留存体感" },
    ];
  }

  if (/(大厂|国企|求职|跳槽|裸辞|副业|裁员|实习|转正|独立开发|offer|工作|离职|创业)/i.test(corpus)) {
    return [
      { title: "试用期或入职一年遭遇业务裁员", impactHint: "失去稳定现金流时的抗压退路" },
      { title: "存款与现金流突然砍半行情转冷", impactHint: "空窗期拉长下的财务安全底线" },
      { title: "连续三个月副业零收入或业绩停滞", impactHint: "正反馈断档时还能否稳住心态" },
    ];
  }

  const opt0 = compactText(breakdown?.options[0] ?? "首选方案", 5);
  return [
    { title: `选了「${opt0}」一年后遇挫止损`, impactHint: "走出舒适区遇挫时是否留有退路" },
    { title: "预算存款或时间窗口突然砍半", impactHint: "资源骤减时哪条路更有缓冲余地" },
    { title: "三个月最小试错结果不及预期", impactHint: "早期信号不及预期能否低成本转向" },
  ];
}

const DEFAULT_CUSTOM_IMPACT_HINTS = [
  "检验极端变数下的真实抗压退路",
  "看清最坏情况下是否留有止损余地",
  "提前暴露最易忽略的长期隐性代价",
] as const;

export function deriveShockScenarios(breakdown: DilemmaBreakdown | null): ShockScenario[] {
  const isDebate = breakdown?.topicKind === "public_debate";
  const fallbacks = pickFallbackTemplates(breakdown);

  const customTitles: string[] = [];
  if (Array.isArray(breakdown?.shockScenarios)) {
    const seen = new Set<string>();
    for (const raw of breakdown.shockScenarios) {
      if (typeof raw !== "string") continue;
      const cleaned = cleanScenarioTitle(raw);
      if (cleaned.length < 4 || cleaned.includes("…") || cleaned.includes("...")) continue;
      if (seen.has(cleaned)) continue;
      seen.add(cleaned);
      customTitles.push(cleaned);
      if (customTitles.length >= 3) break;
    }
  }

  const templates: ScenarioTemplate[] = [];
  const usedTitles = new Set<string>();

  for (let i = 0; i < customTitles.length; i++) {
    usedTitles.add(customTitles[i]);
    templates.push({
      title: customTitles[i],
      impactHint: DEFAULT_CUSTOM_IMPACT_HINTS[i] ?? DEFAULT_CUSTOM_IMPACT_HINTS[0],
    });
  }

  for (const fb of fallbacks) {
    if (templates.length >= 3) break;
    if (usedTitles.has(fb.title)) continue;
    usedTitles.add(fb.title);
    templates.push(fb);
  }

  return templates.slice(0, 3).map((tpl, idx) => ({
    id: `shock_${idx + 1}`,
    badge: SHOCK_BADGES[idx] ?? SHOCK_BADGES[0],
    title: tpl.title,
    impactHint: tpl.impactHint,
    prompt: buildStressPrompt(tpl.title, isDebate),
  }));
}

export function buildCustomShockScenario(
  rawTitle: string,
  isDebate = false
): ShockScenario | null {
  const cleaned = Array.from(cleanScenarioTitle(rawTitle)).slice(0, 28).join("").trim();
  if (cleaned.length < 4) return null;
  return {
    id: "shock_custom",
    badge: "⚡ 自定义变数",
    title: cleaned,
    impactHint: "用你自己的极端现实变数检验 4 席抗压底线",
    prompt: buildStressPrompt(cleaned, isDebate),
  };
}

export function classifyShockReaction(
  turnContent: string,
  downgradedToSpeculation?: boolean
): SeatShockTag {
  if (downgradedToSpeculation || HONEST_BOUNDARY_RE.test(turnContent)) {
    return { badge: "🧭 原帖未遇此变数", tone: "honest" };
  }
  const hasStrongWarn = STRONG_WARN_PAIN_RE.test(turnContent);
  const hasShield = SHIELD_BUFFER_RE.test(turnContent);
  // Echoing shock prompt words like "裁员/落榜" while describing a concrete fallback buffer
  // must classify as resilient shield, not mislabeled as a hard warning.
  if (hasShield && !hasStrongWarn) {
    return { badge: "🛡️ 原帖提及应对退路", tone: "shield" };
  }
  if (hasStrongWarn || MILD_SHOCK_WORD_RE.test(turnContent)) {
    return { badge: "⚠️ 亲历硬伤预警", tone: "warn" };
  }
  if (hasShield) {
    return { badge: "🛡️ 原帖提及应对退路", tone: "shield" };
  }
  return { badge: "💬 原帖视角回应", tone: "neutral" };
}

/**
 * Validates that a visual clash pair references two distinct seat indices within the 4-seat tabletop geometry.
 */
export function isValidClashPair(
  pair: { fromIdx: number; toIdx: number; label?: string } | null | undefined
): pair is { fromIdx: number; toIdx: number; label?: string } {
  return Boolean(
    pair &&
      Number.isInteger(pair.fromIdx) &&
      Number.isInteger(pair.toIdx) &&
      pair.fromIdx >= 0 &&
      pair.fromIdx <= 3 &&
      pair.toIdx >= 0 &&
      pair.toIdx <= 3 &&
      pair.fromIdx !== pair.toIdx
  );
}
