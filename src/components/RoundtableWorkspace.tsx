"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { MESSAGES, type Locale } from "@/lib/i18n/messages";
import {
  appendReturnCheckIn,
  appendReturnCheckInByTitle,
  deleteSavedRoundtable,
  getRoundtableHistorySnapshot,
  getServerHistorySnapshot,
  saveRoundtableCard,
  subscribeRoundtableHistory,
  updateSavedCardActions,
} from "@/lib/roundtable/history";
import type { RoundtableStreamEvent } from "@/lib/roundtable/pipeline";
import { getPresetById, STARTER_DILEMMAS, type StarterDilemmaMeta } from "@/lib/roundtable/presets";
import type {
  DecisionCard,
  DilemmaBreakdown,
  EvidenceAudit,
  ResonatedPoint,
  RoundtableSeat,
  RoundtableTurn,
  SafetyCheckResult,
  SourceReference,
  UserLeaningSnapshot,
} from "@/lib/roundtable/types";
import {
  clearActiveSession,
  getActiveSessionSnapshot,
  getServerActiveSessionSnapshot,
  saveActiveSession,
  subscribeActiveSession,
} from "@/lib/roundtable/session";
import { enrichSeatSimilarity } from "@/lib/roundtable/similarity";
import { extractZhihuQuestionUrl } from "@/lib/roundtable/url";
import { useRoundtableVoice } from "@/lib/roundtable/useRoundtableVoice";
import { ArchiveSection } from "./ArchiveSection";
import { DecisionCardView } from "./DecisionCardView";
import { KanshanHost, type KanshanMood } from "./KanshanHost";
import { MinutesPanel } from "./MinutesPanel";
import { RoundtableStage } from "./RoundtableStage";
import { SalonAmbientHero } from "./SalonAmbientHero";
import { SourceDialog, type SourceModalPayload } from "./SourceDialog";
import { ZhihuAuthBadge } from "./ZhihuAuthBadge";

type Stage = "input" | "breakdown" | "roundtable" | "card";
type CategoryFilter = "ALL" | StarterDilemmaMeta["category"];

interface HotDilemma {
  title: string;
  url: string;
  summary: string;
}

const CITATION_SPLIT = /(\[(?:来源|SRC):[A-Za-z0-9_-]+\])/g;
const CATEGORIES: Array<{ key: CategoryFilter; labelZh: string; labelEn: string }> = [
  { key: "ALL", labelZh: "全部 (8)", labelEn: "All (8)" },
  { key: "升学深造", labelZh: "升学深造", labelEn: "Grad & Study" },
  { key: "求职职场", labelZh: "求职职场", labelEn: "Career & Jobs" },
  { key: "湾区与生活", labelZh: "湾区与生活", labelEn: "GBA & Life" },
];

function deriveContextChips(bd: DilemmaBreakdown | null): string[] {
  if (!bd) return [];
  if (Array.isArray(bd.quickContextChips) && bd.quickContextChips.length > 0) {
    return bd.quickContextChips.slice(0, 4);
  }
  const isDebate = bd.topicKind === "public_debate";
  const fromFactors = (bd.keyFactors || [])
    .slice(0, 2)
    .map((f) => (isDebate ? `更关注「${f.slice(0, 10)}」` : `最看重「${f.slice(0, 10)}」`));
  const extras = isDebate
    ? ["想听一线从业者实话", "想看反方质疑论据"]
    : ["更怕试错成本太高", "想先低成本验证几个月"];
  return Array.from(new Set([...fromFactors, ...extras])).slice(0, 4);
}

export function RoundtableWorkspace() {
  const locale: Locale = "zh";
  const t = MESSAGES[locale];

  const [demoMode, setDemoMode] = useState(false);
  const [stage, setStage] = useState<Stage>("input");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("ALL");
  const [rawInput, setRawInput] = useState("");
  const [selectedStarterId, setSelectedStarterId] = useState<string | undefined>(undefined);
  const [followUpNote, setFollowUpNote] = useState("");
  const [breakdown, setBreakdown] = useState<DilemmaBreakdown | null>(null);
  const [safetyBlock, setSafetyBlock] = useState<SafetyCheckResult | null>(null);
  const [seats, setSeats] = useState<RoundtableSeat[]>([]);
  const [seatSignature, setSeatSignature] = useState<string | undefined>(undefined);
  const [sources, setSources] = useState<SourceReference[]>([]);
  const [evidenceAudit, setEvidenceAudit] = useState<EvidenceAudit | null>(null);
  const [degradedReason, setDegradedReason] = useState<string | null>(null);
  const [runtimeMode, setRuntimeMode] = useState<string>("");
  const [turns, setTurns] = useState<RoundtableTurn[]>([]);
  const [resonatedMap, setResonatedMap] = useState<Record<string, ResonatedPoint>>({});
  const [streamingTurnId, setStreamingTurnId] = useState<string | null>(null);
  const [speakingSpeakerType, setSpeakingSpeakerType] = useState<"host" | "seat" | null>(null);
  const [speakingSeatId, setSpeakingSeatId] = useState<string | null>(null);
  const [roundIndex, setRoundIndex] = useState(0);
  const [userFollowUp, setUserFollowUp] = useState("");
  const [promptTab, setPromptTab] = useState<"normal" | "stress">("normal");
  const [targetSeatId, setTargetSeatId] = useState<string>("");
  const [includeZhida, setIncludeZhida] = useState(false);
  const [leaning, setLeaning] = useState<UserLeaningSnapshot | undefined>(undefined);
  const [card, setCard] = useState<DecisionCard | null>(null);
  const savedHistory = useSyncExternalStore(
    subscribeRoundtableHistory,
    getRoundtableHistorySnapshot,
    getServerHistorySnapshot
  );
  const activeSession = useSyncExternalStore(
    subscribeActiveSession,
    getActiveSessionSnapshot,
    getServerActiveSessionSnapshot
  );
  const [sourceModal, setSourceModal] = useState<SourceModalPayload | null>(null);
  const [hotDilemmas, setHotDilemmas] = useState<HotDilemma[]>([]);
  const [loadingText, setLoadingText] = useState<string | null>(null);
  const [isConvening, setIsConvening] = useState(false);
  const [showContextDrawer, setShowContextDrawer] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const followUpInputRef = useRef<HTMLInputElement>(null);
  const conveneAbortRef = useRef<AbortController | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const followUpNoteRef = useRef(followUpNote);
  const leaningRef = useRef(leaning);
  const userTurnSeqRef = useRef(0);
  const deepLinkAppliedRef = useRef(false);
  const openStarterRef = useRef<(starterId: string, directConvene: boolean) => void>(() => {});
  const voice = useRoundtableVoice();
  const voiceModeRef = useRef(false);

  useEffect(() => {
    voiceModeRef.current = voice.voiceMode;
  }, [voice.voiceMode]);

  useEffect(() => {
    followUpNoteRef.current = followUpNote;
  }, [followUpNote]);

  useEffect(() => {
    leaningRef.current = leaning;
  }, [leaning]);

  useEffect(() => {
    if (stage !== "roundtable" || !breakdown || seats.length === 0 || streamingTurnId || loadingText) {
      return;
    }
    saveActiveSession({
      stage: "roundtable",
      rawInput,
      selectedStarterId,
      followUpNote,
      breakdown,
      seats,
      seatSignature,
      sources,
      evidenceAudit,
      runtimeMode,
      degradedReason,
      turns,
      roundIndex,
      leaning,
      resonatedMap,
    });
  }, [
    stage,
    breakdown,
    seats,
    seatSignature,
    sources,
    evidenceAudit,
    runtimeMode,
    degradedReason,
    turns,
    roundIndex,
    leaning,
    resonatedMap,
    rawInput,
    selectedStarterId,
    followUpNote,
    streamingTurnId,
    loadingText,
  ]);

  const detectedQuestionUrl = useMemo(() => extractZhihuQuestionUrl(rawInput), [rawInput]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const auth = url.searchParams.get("auth");
    const err = url.searchParams.get("auth_error");
    if (!auth && !err) return;

    url.searchParams.delete("auth");
    url.searchParams.delete("auth_error");
    window.history.replaceState({}, "", url.pathname + url.search);

    const map: Record<string, string> = {
      unconfigured: "知乎 OAuth 凭证尚未配置，你可以继续免登录完整体验。",
      invalid_state: "登录校验已过期，请重新点击知乎账号登录。",
      missing_code: "未收到知乎授权码，已取消登录，你可以继续免登录体验。",
      exchange_failed: "知乎登录凭证交换失败，请稍后重试或继续免登录体验。",
    };
    const nextNotice =
      auth === "ok"
        ? { ok: true, text: "知乎账号登录成功，欢迎入座纠结圆桌！" }
        : { ok: false, text: map[err ?? ""] || "知乎登录未完成，你可以继续免登录体验。" };

    queueMicrotask(() => setAuthNotice(nextNotice));
  }, []);

  useEffect(() => {
    if (deepLinkAppliedRef.current) return;
    deepLinkAppliedRef.current = true;
    const url = new URL(window.location.href);
    const starterParam = url.searchParams.get("starter")?.trim();
    const queryParam = url.searchParams.get("q")?.trim();
    const demoParam = url.searchParams.get("demo")?.trim();
    if (demoParam === "1") {
      queueMicrotask(() => setDemoMode(true));
    }
    if (!starterParam && !queryParam) return;

    url.searchParams.delete("starter");
    url.searchParams.delete("q");
    window.history.replaceState({}, "", url.pathname + url.search);

    if (starterParam && getPresetById(starterParam)) {
      queueMicrotask(() => openStarterRef.current(starterParam, true));
    } else if (queryParam) {
      queueMicrotask(() => setRawInput(queryParam.slice(0, 800)));
    }
  }, []);

  const sourceMap = useMemo(
    () => new Map(sources.map((s) => [s.sourceId, s])),
    [sources]
  );

  const seatIndexMap = useMemo(
    () => new Map(seats.map((s, idx) => [s.seatId, idx])),
    [seats]
  );

  const spokenSeatIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of turns) {
      if (item.seatId && item.turnId !== streamingTurnId) {
        ids.add(item.seatId);
      }
    }
    return ids;
  }, [turns, streamingTurnId]);

  const dynamicFollowUps = useMemo(() => {
    if (!breakdown) {
      return [
        "你当时最难熬的瞬间是什么？",
        "如果重来一次，你会怎么调整选择？",
        "普通人最容易忽略什么隐性代价？",
      ];
    }
    const opt0 = breakdown.options[0] || "第一条路";
    const opt1 = breakdown.options[1] || "另一条路";
    const factor0 = breakdown.keyFactors[0] || "长期成本";
    return [
      `先走「${opt0}」再转「${opt1}」，现实可行吗？`,
      `关于「${factor0}」，最容易忽略什么隐性代价？`,
      "如果时光倒流，你会给自己设什么止损线？",
    ];
  }, [breakdown]);

  const stressTestPrompts = useMemo(() => {
    const opt0 = breakdown?.options[0] || "方案 A";
    const opt1 = breakdown?.options[1] || "方案 B";
    return [
      `【压力测试】假设选了「${opt0}」一年后发现不适合，最现实的止损退路是什么？`,
      `【压力测试】假设存款或家庭支持突然砍半，「${opt0}」和「${opt1}」谁更抗风险？`,
      `【压力测试】假设先用 3 个月做低成本试错，第一步具体怎么验证？`,
    ];
  }, [breakdown]);

  const activePromptChips = promptTab === "stress" ? stressTestPrompts : dynamicFollowUps;

  const voiceActiveTurn = useMemo(
    () => (voice.speakingTurnId ? turns.find((item) => item.turnId === voice.speakingTurnId) : undefined),
    [voice.speakingTurnId, turns]
  );

  const effectiveSpeakingSpeakerType: "host" | "seat" | null =
    speakingSpeakerType ??
    (voiceActiveTurn && voiceActiveTurn.speakerType !== "user"
      ? voiceActiveTurn.speakerType
      : null);

  const effectiveSpeakingSeatId: string | null = speakingSeatId ?? voiceActiveTurn?.seatId ?? null;

  const filteredStarters = useMemo(
    () =>
      categoryFilter === "ALL"
        ? STARTER_DILEMMAS
        : STARTER_DILEMMAS.filter((s) => s.category === categoryFilter),
    [categoryFilter]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (sourceModal) return;
      if (targetSeatId) setTargetSeatId("");
      if (voice.speakingTurnId) voice.stop();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sourceModal, targetSeatId, voice]);

  useEffect(() => {
    fetch("/api/hot-dilemmas")
      .then((r) => r.json())
      .then((d: { items?: HotDilemma[] }) => {
        if (Array.isArray(d.items)) setHotDilemmas(d.items);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (stage === "roundtable" && turns.length > 0) {
      transcriptEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [turns, stage]);

  const isBusy = Boolean(loadingText) || isConvening || Boolean(streamingTurnId);

  const kanshanMood: KanshanMood = useMemo(() => {
    if (loadingText || isConvening) return "laptop";
    if (streamingTurnId) return speakingSeatId ? "idle" : "sway";
    if (stage === "input") return "wave";
    if (stage === "breakdown") return "idle";
    if (stage === "card") return "dribble";
    return "sway";
  }, [loadingText, isConvening, streamingTurnId, speakingSeatId, stage]);

  const activeQuote = useMemo(() => {
    const latest = [...turns].reverse().find((item) => item.content.trim().length > 0);
    if (!latest) return undefined;
    const stripped = latest.content.replace(CITATION_SPLIT, "").trim();
    return stripped.length > 48 ? `${stripped.slice(0, 48)}…` : stripped;
  }, [turns]);

  const toggleResonate = (turn: RoundtableTurn) => {
    setResonatedMap((prev) => {
      if (prev[turn.turnId]) {
        const copy = { ...prev };
        delete copy[turn.turnId];
        return copy;
      }
      const clean = turn.content.replace(CITATION_SPLIT, "").trim();
      return {
        ...prev,
        [turn.turnId]: {
          turnId: turn.turnId,
          speakerName: turn.speakerName,
          excerpt: clean.length > 110 ? `${clean.slice(0, 110)}…` : clean,
        },
      };
    });
  };

  const handleInterruptStream = () => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    voice.stop();
    setStreamingTurnId(null);
    setSpeakingSpeakerType(null);
    setSpeakingSeatId(null);
    followUpInputRef.current?.focus();
  };

  const consumeTurnStream = async (
    payload: {
      breakdown: DilemmaBreakdown;
      seats: RoundtableSeat[];
      seatSignature?: string;
      history: RoundtableTurn[];
      userMessage?: string;
      targetSeatId?: string;
      roundIndex: number;
      mode?: "normal" | "clash";
      leaning?: UserLeaningSnapshot;
    },
    baseTurns: RoundtableTurn[]
  ) => {
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    const resp = await fetch("/api/roundtable/turn", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({ ...payload, stream: true }),
      signal: controller.signal,
    });

    if (!resp.ok || !resp.body) {
      const err = await resp.json().catch(() => ({ error: "发言生成失败" }));
      throw new Error(err.error || "发言生成失败");
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let workingTurns = [...baseTurns];

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";

        for (const chunk of chunks) {
          const line = chunk
            .split(/\r?\n/)
            .map((l) => l.trim())
            .find((l) => l.startsWith("data:"));
          if (!line) continue;

          const event = JSON.parse(line.slice(5).trim()) as RoundtableStreamEvent;

          if (event.type === "turn_start") {
            setStreamingTurnId(event.turnId);
            setSpeakingSpeakerType(event.speakerType);
            setSpeakingSeatId(event.seatId ?? null);
            const placeholder: RoundtableTurn = {
              turnId: event.turnId,
              speakerType: event.speakerType,
              seatId: event.seatId,
              speakerName: event.speakerName,
              content: "",
              citedSourceIds: [],
            };
            workingTurns = [...workingTurns, placeholder];
            setTurns(workingTurns);
          } else if (event.type === "turn_delta") {
            workingTurns = workingTurns.map((item) =>
              item.turnId === event.turnId ? { ...item, content: item.content + event.delta } : item
            );
            setTurns(workingTurns);
          } else if (event.type === "turn_done") {
            workingTurns = workingTurns.map((item) =>
              item.turnId === event.turn.turnId ? event.turn : item
            );
            setTurns(workingTurns);
            setSpeakingSpeakerType(null);
            setSpeakingSeatId(null);
            if (voiceModeRef.current && event.turn.speakerType !== "user") {
              const sIdx = event.turn.seatId
                ? payload.seats.findIndex((s) => s.seatId === event.turn.seatId)
                : -1;
              voice.enqueue({
                turnId: event.turn.turnId,
                speakerType: event.turn.speakerType,
                seatIndex: sIdx >= 0 ? sIdx : undefined,
                text: event.turn.content,
              });
            }
          } else if (event.type === "safety_block") {
            voice.stop();
            setSafetyBlock(event.safety);
            setStreamingTurnId(null);
            setSpeakingSpeakerType(null);
            setSpeakingSeatId(null);
            return;
          } else if (event.type === "error") {
            throw new Error(event.message);
          }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      throw err;
    } finally {
      reader.releaseLock();
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
      }
      setStreamingTurnId(null);
      setSpeakingSpeakerType(null);
      setSpeakingSeatId(null);
    }
  };

  const contextChips = useMemo(() => deriveContextChips(breakdown), [breakdown]);
  const selectedContextParts = useMemo(
    () =>
      followUpNote
        .split(/[；;]\s*/)
        .map((s) => s.trim())
        .filter(Boolean),
    [followUpNote]
  );

  const applyFollowUpNote = (nextNote: string) => {
    setFollowUpNote(nextNote);
    followUpNoteRef.current = nextNote;
    if (breakdown && seats.length > 0) {
      const trimmed = nextNote.trim();
      setSeats((prev) =>
        enrichSeatSimilarity(prev, breakdown, {
          followUpNote: trimmed,
          hasUserBackground: trimmed.length >= 2 || (!selectedStarterId && breakdown.rawInput.length >= 10),
        })
      );
    }
  };

  const toggleContextChip = (chip: string) => {
    const parts = followUpNote
      .split(/[；;]\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    const exists = parts.includes(chip);
    const nextParts = exists ? parts.filter((p) => p !== chip) : [...parts, chip];
    applyFollowUpNote(nextParts.join("；"));
  };

  const runConveneAndStream = async (
    bd: DilemmaBreakdown,
    opts?: {
      preferPresetId?: string;
      initialLeaning?: UserLeaningSnapshot;
    }
  ) => {
    conveneAbortRef.current?.abort();
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    conveneAbortRef.current = controller;

    setErrorMsg(null);
    setResonatedMap({});
    setSeats([]);
    setSeatSignature(undefined);
    setSources([]);
    setEvidenceAudit(null);
    setDegradedReason(null);
    setTurns([]);
    setRoundIndex(0);
    setShowContextDrawer(false);
    setIsConvening(true);
    setStage("roundtable");
    setLoadingText(null);

    try {
      const conveneResp = await fetch("/api/roundtable/convene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          breakdown: bd,
          followUpNote: followUpNoteRef.current,
          preferPresetId: opts?.preferPresetId,
        }),
        signal: controller.signal,
      });
      const convened = await conveneResp.json();
      if (!conveneResp.ok) throw new Error(convened.error || "召集失败");

      const latestNote = followUpNoteRef.current.trim();
      const rawSeats = (convened.seats as RoundtableSeat[] | undefined) || [];
      const enrichedSeats = enrichSeatSimilarity(rawSeats, bd, {
        followUpNote: latestNote,
        hasUserBackground:
          latestNote.length >= 2 || (!opts?.preferPresetId && bd.rawInput.trim().length >= 10),
      });

      setSeats(enrichedSeats);
      setSeatSignature(convened.seatSignature || undefined);
      setSources(convened.sources || []);
      setEvidenceAudit(convened.evidenceAudit ?? null);
      setDegradedReason(convened.degraded ? convened.degradedReason : null);
      setRuntimeMode(convened.mode || "");
      setIsConvening(false);

      await consumeTurnStream(
        {
          breakdown: bd,
          seats: enrichedSeats,
          seatSignature: convened.seatSignature || undefined,
          history: [],
          roundIndex: 0,
          leaning: leaningRef.current ?? opts?.initialLeaning,
        },
        []
      );
      setRoundIndex(1);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : "召集失败");
      setStage("breakdown");
    } finally {
      if (conveneAbortRef.current === controller) {
        conveneAbortRef.current = null;
      }
      setIsConvening(false);
      setLoadingText(null);
    }
  };

  const handleAnalyze = async (
    inputOverride?: string,
    starterId?: string,
    explicitQuestionUrl?: string
  ) => {
    const text = (inputOverride ?? rawInput).trim();
    if (text.length < 4) {
      setErrorMsg("请先写下你的纠结（至少 4 个字），或者直接粘贴一条知乎问题链接。");
      return;
    }
    setRawInput(text);
    setSelectedStarterId(starterId);
    setFollowUpNote("");
    followUpNoteRef.current = "";
    setErrorMsg(null);
    setSafetyBlock(null);
    setResonatedMap({});
    const qUrl = explicitQuestionUrl || extractZhihuQuestionUrl(text) || undefined;
    setLoadingText(
      qUrl
        ? "刘看山正在直连读取该知乎问题并召集答主入座…"
        : "刘看山正在拆解你的问题并准备组局…"
    );

    try {
      const resp = await fetch("/api/roundtable/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawInput: text, questionUrl: qUrl }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "拆解失败");

      if (data.safe === false) {
        setSafetyBlock(data.safety);
        setLoadingText(null);
        return;
      }

      const bd = data.breakdown as DilemmaBreakdown;
      const initialLeaning: UserLeaningSnapshot = {
        initialValue: 50,
        currentValue: 50,
        leftOption: bd.options[0] || "路径 A",
        rightOption: bd.options[1] || "路径 B",
        history: [{ label: "开桌前", value: 50 }],
      };
      setBreakdown(bd);
      setLeaning(initialLeaning);
      leaningRef.current = initialLeaning;

      // Very short vague inputs (< 8 chars without URL) pause gently for confirmation;
      // all normal dilemmas & Zhihu URLs go straight into the Roundtable warm-up lobby!
      if (!qUrl && text.length < 8) {
        setLoadingText(null);
        setStage("breakdown");
        return;
      }

      await runConveneAndStream(bd, {
        preferPresetId: starterId,
        initialLeaning,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "请求失败");
      setLoadingText(null);
    }
  };

  const handleOpenStarter = async (starterId: string, directConvene: boolean) => {
    const pack = getPresetById(starterId);
    const starter = STARTER_DILEMMAS.find((s) => s.id === starterId);
    if (!pack || !starter) {
      if (starter) await handleAnalyze(starter.prompt, starter.id);
      return;
    }

    setRawInput(starter.prompt);
    setSelectedStarterId(starterId);
    setErrorMsg(null);
    setSafetyBlock(null);
    setResonatedMap({});
    setBreakdown(pack.breakdown);

    const initialLeaning: UserLeaningSnapshot = {
      initialValue: 50,
      currentValue: 50,
      leftOption: pack.breakdown.options[0] || "路径 A",
      rightOption: pack.breakdown.options[1] || "路径 B",
      history: [{ label: "开桌前", value: 50 }],
    };
    setLeaning(initialLeaning);

    if (!directConvene) {
      setStage("breakdown");
      return;
    }

    const packSources = Array.from(
      new Map(
        pack.seats.flatMap((s) => s.experiences.map((e) => [e.sourceId, e.source]))
      ).values()
    );
    // 0ms optimistic roundtable render, then ~30ms server convene to obtain valid HMAC seatSignature
    setSeats(pack.seats);
    setSeatSignature(undefined);
    setSources(packSources);
    setEvidenceAudit(
      pack.evidenceAudit ?? {
        rawFetched: packSources.length,
        dedupOrFiltered: 0,
        candidatesKept: packSources.length,
        firstPersonCount: pack.seats
          .flatMap((s) => s.experiences)
          .filter((e) => e.isFirstPerson).length,
        seatSourceCount: packSources.length,
        totalVotes: packSources.reduce((sum, s) => sum + (s.voteUpCount || 0), 0),
      }
    );
    setDegradedReason(null);
    setRuntimeMode("preset_instant");
    setTurns([]);
    setStage("roundtable");

    try {
      const conveneResp = await fetch("/api/roundtable/convene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          breakdown: pack.breakdown,
          preferPresetId: starterId,
        }),
      });
      const convened = await conveneResp.json();
      if (!conveneResp.ok) throw new Error(convened.error || "预置圆桌入座校验失败");

      const signedSeats = (convened.seats as RoundtableSeat[] | undefined) ?? pack.seats;
      const sig = convened.seatSignature as string | undefined;
      setSeats(signedSeats);
      setSeatSignature(sig);
      if (Array.isArray(convened.sources)) setSources(convened.sources);
      if (convened.evidenceAudit) setEvidenceAudit(convened.evidenceAudit);

      await consumeTurnStream(
        {
          breakdown: pack.breakdown,
          seats: signedSeats,
          seatSignature: sig,
          history: [],
          roundIndex: 0,
          leaning: initialLeaning,
        },
        []
      );
      setRoundIndex(1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "开场发言失败");
    }
  };

  useEffect(() => {
    openStarterRef.current = (starterId: string, directConvene: boolean) => {
      void handleOpenStarter(starterId, directConvene);
    };
  });

  const handleCopyInviteLink = async () => {
    const shareUrl = new URL(window.location.origin);
    if (selectedStarterId) {
      shareUrl.searchParams.set("starter", selectedStarterId);
    } else if (breakdown?.sourceQuestionUrl) {
      shareUrl.searchParams.set("q", breakdown.sourceQuestionUrl);
    } else if (breakdown?.summary) {
      shareUrl.searchParams.set("q", breakdown.summary);
    }
    await navigator.clipboard.writeText(shareUrl.toString());
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  };

  const handleRandomStarter = () => {
    if (isBusy || STARTER_DILEMMAS.length === 0) return;
    const pick = STARTER_DILEMMAS[Math.floor(Math.random() * STARTER_DILEMMAS.length)];
    void handleOpenStarter(pick.id, true);
  };

  const handleConvene = async (forceLive = false) => {
    if (!breakdown) return;
    await runConveneAndStream(breakdown, {
      preferPresetId: forceLive ? undefined : selectedStarterId,
      initialLeaning: leaning,
    });
  };

  const handleNextTurn = async (
    customMessage?: string,
    turnMode: "normal" | "clash" = "normal",
    overrideTargetSeatId?: string
  ) => {
    if (!breakdown || seats.length === 0 || isBusy) return;
    const msg = (customMessage ?? userFollowUp).trim();
    const effectiveTargetId = overrideTargetSeatId ?? targetSeatId;
    setErrorMsg(null);

    const nextHistory: RoundtableTurn[] = msg
      ? [
          ...turns,
          {
            turnId: `user_${(userTurnSeqRef.current += 1)}`,
            speakerType: "user",
            speakerName: effectiveTargetId
              ? `你（点名追问：${seats.find((s) => s.seatId === effectiveTargetId)?.label ?? ""}）`
              : "你（圆桌插话）",
            content: msg,
            citedSourceIds: [],
          },
        ]
      : turns;

    if (msg) {
      setTurns(nextHistory);
      setUserFollowUp("");
    }

    try {
      await consumeTurnStream(
        {
          breakdown,
          seats,
          seatSignature,
          history: nextHistory,
          userMessage: msg || undefined,
          targetSeatId: turnMode === "clash" ? undefined : effectiveTargetId || undefined,
          roundIndex,
          mode: turnMode,
          leaning,
        },
        nextHistory
      );
      setRoundIndex((r) => r + 1);
      setTargetSeatId("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "生成失败");
    }
  };

  const handleChallengeTurn = (turn: RoundtableTurn) => {
    if (isBusy || seats.length < 2) return;
    const currentSeat = seats.find((s) => s.seatId === turn.seatId);
    const currentSentiment = currentSeat?.experiences[0]?.outcomeSentiment;
    const others = seats.filter((s) => s.seatId !== turn.seatId);
    const opponent =
      others.find(
        (s) =>
          currentSentiment &&
          s.experiences[0]?.outcomeSentiment &&
          s.experiences[0]?.outcomeSentiment !== currentSentiment
      ) ??
      others.find((s) => s.stanceTag !== currentSeat?.stanceTag) ??
      others[0];
    if (!opponent) return;
    const clean = turn.content.replace(CITATION_SPLIT, "").trim();
    const snippet = clean.length > 40 ? `${clean.slice(0, 40)}…` : clean;
    void handleNextTurn(
      `针对刚才「${turn.speakerName}」说的“${snippet}”，你怎么看？请结合你的知乎亲历直接反驳或补充对方没提到的另一面代价。`,
      "normal",
      opponent.seatId
    );
  };

  const handleGenerateCard = async () => {
    if (!breakdown || isBusy) return;
    voice.stop();
    setErrorMsg(null);
    setLoadingText("刘看山正在把本场圆桌精华整理成你的个人决策卡…");

    try {
      const resonatedPoints = Object.values(resonatedMap);
      const baseLeaningHistory = leaning?.history?.length
        ? leaning.history.filter((m) => m.label !== "散会")
        : leaning
          ? [{ label: "开桌前", value: leaning.initialValue }]
          : [];
      const finalLeaning: UserLeaningSnapshot | undefined = leaning
        ? {
            ...leaning,
            history: [
              ...baseLeaningHistory,
              { label: "散会", value: leaning.currentValue },
            ],
          }
        : undefined;
      const resp = await fetch("/api/roundtable/card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          breakdown,
          seats,
          seatSignature,
          history: turns,
          includeZhida,
          leaning: finalLeaning,
          resonatedPoints,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "决策卡生成失败");
      const generated = data.card as DecisionCard;
      setCard(generated);
      saveRoundtableCard({
        card: generated,
        options: breakdown.options,
        seatCount: seats.length,
      });
      clearActiveSession();
      setStage("card");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "决策卡生成失败");
    } finally {
      setLoadingText(null);
    }
  };

  const handleResumeActiveSession = () => {
    if (!activeSession || isBusy) return;
    streamAbortRef.current?.abort();
    voice.stop();
    setRawInput(activeSession.rawInput);
    setSelectedStarterId(activeSession.selectedStarterId);
    setFollowUpNote(activeSession.followUpNote);
    setBreakdown(activeSession.breakdown);
    setSafetyBlock(null);
    setSeats(activeSession.seats);
    setSeatSignature(activeSession.seatSignature);
    setSources(activeSession.sources);
    setEvidenceAudit(activeSession.evidenceAudit);
    setRuntimeMode(activeSession.runtimeMode);
    setDegradedReason(activeSession.degradedReason);
    setTurns(activeSession.turns);
    userTurnSeqRef.current = activeSession.turns.length;
    setRoundIndex(activeSession.roundIndex);
    setLeaning(activeSession.leaning);
    setResonatedMap(activeSession.resonatedMap);
    setTargetSeatId("");
    setCard(null);
    setErrorMsg(null);
    setStage(activeSession.stage);
  };

  const handleRestart = () => {
    conveneAbortRef.current?.abort();
    streamAbortRef.current?.abort();
    voice.stop();
    clearActiveSession();
    setStage("input");
    setRawInput("");
    setSelectedStarterId(undefined);
    setFollowUpNote("");
    followUpNoteRef.current = "";
    setBreakdown(null);
    setSafetyBlock(null);
    setSeats([]);
    setSeatSignature(undefined);
    setSources([]);
    setEvidenceAudit(null);
    setDegradedReason(null);
    setTurns([]);
    setResonatedMap({});
    setIsConvening(false);
    setShowContextDrawer(false);
    setStreamingTurnId(null);
    setSpeakingSpeakerType(null);
    setSpeakingSeatId(null);
    setRoundIndex(0);
    setTargetSeatId("");
    setLeaning(undefined);
    leaningRef.current = undefined;
    setCard(null);
    setErrorMsg(null);
  };

  const modeLabel =
    runtimeMode === "live_question_url"
      ? locale === "zh"
        ? "🔗 知乎原问题直连 · 4 席"
        : "🔗 Direct Zhihu Question"
      : runtimeMode === "live_llm"
        ? locale === "zh"
          ? "知乎实时检索 · 智能编排"
          : "Live Zhihu + AI"
        : runtimeMode === "preset_instant"
          ? locale === "zh"
            ? "真实知乎原帖包 · 秒开"
            : "Real Zhihu Pack · Instant"
          : runtimeMode === "live_heuristic"
            ? locale === "zh"
              ? "知乎实时检索"
              : "Live Zhihu"
            : locale === "zh"
              ? "预置真实示例降级"
              : "Fallback Pack";

  const containerWidth = stage === "roundtable" ? "max-w-7xl" : "max-w-5xl";
  const stageKeys: Array<"input" | "roundtable" | "card"> = ["input", "roundtable", "card"];
  const currentStepIdx =
    stage === "input" ? 0 : stage === "card" ? 2 : 1;
  const resonatedCount = Object.keys(resonatedMap).length;

  return (
    <div
      className={`mx-auto flex w-full ${containerWidth} ${demoMode ? "demo-mode" : ""} flex-1 flex-col gap-5 px-4 py-5 sm:px-6`}
    >
      {/* Salon Top Bar + Meeting Progress Stepper */}
      <header className="flex flex-col gap-3 border-b border-stone-200/80 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-stone-900 text-lg text-amber-200 shadow-xs">
              ◯
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-stone-900 sm:text-2xl">
                  {t.brand}
                </h1>
                <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                  {t.trackBadge}
                </span>
              </div>
              <p className="text-xs text-stone-500">{t.tagline}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {demoMode && (
              <button
                type="button"
                onClick={() => setDemoMode(false)}
                className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                🎬 演示模式 · 退出
              </button>
            )}
            <ZhihuAuthBadge locale={locale} />
            {stage === "roundtable" && (
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-medium text-blue-800 transition hover:bg-blue-100"
              >
                {linkCopied ? "已复制链接 ✓" : "🔗 分享本场"}
              </button>
            )}
            {stage !== "input" && (
              <button
                type="button"
                onClick={handleRestart}
                className="rounded-xl border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                {t.switchDilemma}
              </button>
            )}
          </div>
        </div>

        {/* 3-Step Meeting Stepper — revealed once user enters the roundtable flow */}
        {stage !== "input" && (
          <nav aria-label="圆桌进度" className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {stageKeys.map((key, idx) => {
              const isCurrent = idx === currentStepIdx;
              const isDone = idx < currentStepIdx;
              const canClickBack =
                (key === "roundtable" && seats.length > 0 && stage === "card") ||
                (key === "input" && !isBusy);

              return (
                <div key={key} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!canClickBack}
                    aria-current={isCurrent ? "step" : undefined}
                    onClick={() => {
                      if (!canClickBack) return;
                      if (key === "input") handleRestart();
                      else setStage(key);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium transition ${
                      isCurrent
                        ? "bg-stone-900 text-white"
                        : isDone
                          ? "bg-emerald-50 text-emerald-800"
                          : "bg-stone-100 text-stone-400"
                    } ${canClickBack ? "cursor-pointer hover:ring-1 hover:ring-stone-400" : "cursor-default"}`}
                  >
                    <span>{isDone ? "✓" : idx + 1}</span>
                    <span>{t.steps[idx]}</span>
                  </button>
                  {idx < stageKeys.length - 1 && (
                    <span className="text-stone-300" aria-hidden="true">
                      →
                    </span>
                  )}
                </div>
              );
            })}
          </nav>
        )}
      </header>

      {/* OAuth / Error / Safety Banner */}
      {authNotice && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-xs font-medium ${
            authNotice.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          <span>{authNotice.text}</span>
          <button
            type="button"
            onClick={() => setAuthNotice(null)}
            className="shrink-0 opacity-70 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {errorMsg}
        </div>
      )}

      {safetyBlock && !safetyBlock.safe && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm leading-relaxed text-amber-950"
        >
          <p className="font-semibold">刘看山的特别提醒</p>
          <p className="mt-2">{safetyBlock.guidance}</p>
        </div>
      )}

      {/* === STAGE 1: SALON INVITATION LANDING === */}
      {stage === "input" && (
        <div className="stage-fade-in space-y-7">
          {activeSession && activeSession.seats.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200/90 bg-gradient-to-r from-blue-50/90 via-[#fdfbf7] to-amber-50/60 px-4 py-3 shadow-xs">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-sm text-white shadow-2xs">
                  🔄
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-stone-900">
                    发现上次未散场的圆桌 · 已聊{" "}
                    <span className="tabular-nums text-blue-700">{activeSession.turns.length}</span>{" "}
                    条
                  </p>
                  <p className="truncate text-xs text-stone-600">
                    「{activeSession.breakdown.summary}」
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleResumeActiveSession}
                  className="min-h-8 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-blue-700 disabled:opacity-40"
                >
                  一键续聊
                </button>
                <button
                  type="button"
                  onClick={clearActiveSession}
                  className="min-h-8 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-stone-50"
                >
                  忽略
                </button>
              </div>
            </div>
          )}

          <section className="grid items-center gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100/80 px-3 py-1 text-xs font-semibold text-amber-900">
                  不用一个人反复内耗 · 4 位知乎过来人围桌陪你聊
                </span>
                <h2 className="mt-3 text-3xl font-bold leading-tight tracking-tight text-stone-900 sm:text-4xl">
                  {t.heroTitle1}
                  <span className="text-blue-700">{t.heroTitle2}</span>
                </h2>
              </div>

              <KanshanHost
                mood={kanshanMood}
                locale={locale}
                compact
                message="说出你的纠结，或直接贴一条知乎问题链接。我会把真正走过每条路的过来人请到圆桌前，陪你交锋权衡，最后还能拆开附带真实知乎原话的「过来人时间胶囊」。"
              />

              <div className="rounded-3xl border border-stone-200/90 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="dilemma-input"
                    className="block text-sm font-semibold text-stone-800"
                  >
                    {t.inputLabel}
                  </label>
                  <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-blue-700">
                    🔗 {t.zhihuUrlHint}
                  </span>
                </div>
                <textarea
                  id="dilemma-input"
                  rows={4}
                  maxLength={800}
                  value={rawInput}
                  onChange={(e) => {
                    setRawInput(e.target.value);
                    setSelectedStarterId(undefined);
                  }}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !isBusy) {
                      e.preventDefault();
                      handleAnalyze();
                    }
                  }}
                  placeholder={t.inputPlaceholder}
                  className="mt-2.5 w-full resize-none rounded-2xl border border-stone-200 bg-[#faf7f2] p-4 text-sm leading-relaxed text-stone-900 focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100"
                />
                {detectedQuestionUrl && (
                  <div className="mt-2.5 rounded-xl border border-blue-200 bg-blue-50/80 px-3 py-1.5 text-xs font-medium text-blue-800">
                    {t.zhihuUrlDetected}
                  </div>
                )}
                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setRawInput("我也在纠结这个问题 https://www.zhihu.com/question/275359100");
                        setSelectedStarterId(undefined);
                      }}
                      className="min-h-9 rounded-lg border border-blue-200/80 bg-blue-50/60 px-2.5 py-1 text-xs font-medium text-blue-700 transition hover:bg-blue-100 disabled:opacity-40"
                    >
                      🔗 试用知乎原问题链接
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleRandomStarter}
                      className="min-h-9 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-40"
                    >
                      🎲 随机秒开一桌
                    </button>
                    <span className="hidden text-xs tabular-nums text-stone-400 sm:inline">
                      {loadingText || `${t.shortcutHint} · ${rawInput.length}/800`}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleAnalyze()}
                    className="w-full rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50 sm:w-auto"
                  >
                    {loadingText ? t.analyzingCta : t.analyzeCta}
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              <RoundtableStage mode="preview" locale={locale} kanshanMood={kanshanMood} />
            </div>
          </section>

          <SalonAmbientHero
            disabled={isBusy}
            onTryZhihuUrl={() => {
              setRawInput("我也在纠结这个问题 https://www.zhihu.com/question/275359100");
              setSelectedStarterId(undefined);
              document.getElementById("dilemma-input")?.focus();
            }}
            onTryRandom={handleRandomStarter}
          />

          {/* Saved History Archive + Return-Visit Companion Check-In */}
          <ArchiveSection
            items={savedHistory}
            title={t.archiveTitle}
            onOpenCard={(savedCard) => {
              setCard(savedCard);
              setStage("card");
            }}
            onDelete={deleteSavedRoundtable}
            onCheckIn={appendReturnCheckIn}
          />

          {/* 8 Starter presets with category filter & 0ms Instant Open */}
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-xs font-semibold tracking-wider text-stone-500 uppercase">
                {t.startersTitle}
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    aria-pressed={categoryFilter === cat.key}
                    onClick={() => setCategoryFilter(cat.key)}
                    className={`min-h-8 rounded-full px-3 py-1 text-xs font-medium transition ${
                      categoryFilter === cat.key
                        ? "bg-stone-900 text-white"
                        : "border border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
                    }`}
                  >
                    {cat.labelZh}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {filteredStarters.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-2xl border border-stone-200/90 bg-white/90 p-4 transition hover:border-blue-300 hover:bg-white hover:shadow-sm"
                >
                  <div>
                    <span className="inline-block rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                      {item.tag}
                    </span>
                    <p className="mt-2 text-sm font-bold leading-snug text-stone-900">
                      {item.title}
                    </p>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-stone-500">
                      {item.prompt}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center gap-2 border-t border-stone-100 pt-2.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleOpenStarter(item.id, true)}
                      className="min-h-9 flex-1 rounded-lg bg-stone-900 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-40"
                    >
                      {t.instantJoin}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleOpenStarter(item.id, false)}
                      className="min-h-9 rounded-lg px-2 py-1.5 text-xs font-medium text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 disabled:opacity-40"
                    >
                      {t.viewAgenda}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Live Zhihu hot list dilemmas */}
          {hotDilemmas.length > 0 && (
            <section>
              <h3 className="text-xs font-semibold tracking-wider text-stone-500 uppercase">
                {t.hotListTitle}
              </h3>
              <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                {hotDilemmas.map((h) => (
                  <button
                    key={h.url}
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      handleAnalyze(
                        `知乎热榜热议「${h.title}」，想听听真正亲历过不同路径的知乎过来人怎么看、怎么权衡。`,
                        undefined,
                        h.url
                      )
                    }
                    className="rounded-xl border border-amber-200/70 bg-amber-50/50 px-4 py-2.5 text-left text-xs font-medium text-stone-800 transition hover:border-amber-400 hover:bg-amber-50"
                  >
                    🔥 {h.title}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* === OPTIONAL AGENDA PREVIEW (only via "先看议程" or <8-char vague input) === */}
      {stage === "breakdown" && breakdown && (
        <section className="stage-fade-in mx-auto w-full max-w-3xl space-y-5">
          <KanshanHost
            mood={kanshanMood}
            locale={locale}
            message={
              loadingText ||
              (breakdown.topicKind === "public_debate"
                ? "议题拆解好了！你可以顺手选一下最关心的视角，或直接摇铃请 4 位一线亲历者入座开聊。"
                : "圆桌议程已拟好！顺手点选一两个贴合你的处境标签，或直接摇铃请 4 位知乎过来人入座。")
            }
          />

          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold tracking-wider text-blue-600 uppercase">
                    {breakdown.topicKind === "public_debate" ? "多视角思辨议题" : t.agendaTitle}
                  </span>
                  {breakdown.sourceQuestionUrl && (
                    <a
                      href={breakdown.sourceQuestionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      🔗 直连知乎原问题答主 ↗
                    </a>
                  )}
                </div>
                <h2 className="mt-1.5 text-xl font-bold text-stone-900">{breakdown.summary}</h2>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {breakdown.options.map((opt, i) => (
                    <span
                      key={opt}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        i === 2
                          ? "border-amber-200 bg-amber-50/70 text-amber-900"
                          : "border-stone-200 bg-[#faf7f2] text-stone-800"
                      }`}
                    >
                      {i === 2 ? `折中 · ${opt}` : opt}
                    </span>
                  ))}
                  {breakdown.keyFactors.map((f) => (
                    <span
                      key={f}
                      className="rounded-lg bg-blue-50/80 px-2.5 py-1 text-xs font-medium text-blue-800"
                    >
                      #{f}
                    </span>
                  ))}
                </div>
              </div>
              <span className="hidden shrink-0 whitespace-nowrap rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900 sm:inline-block">
                {t.agendaWaiting}
              </span>
            </div>

            {leaning && (
              <div className="mt-4 rounded-2xl border border-stone-200/80 bg-[#faf7f2] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <label htmlFor="initial-leaning" className="font-semibold text-stone-800">
                    {breakdown.topicKind === "public_debate"
                      ? "开桌前，你目前更倾向认同哪一派？（选填）"
                      : t.agendaLeaning}
                  </label>
                  <span className="font-semibold tabular-nums text-blue-700">
                    {leaning.initialValue < 40
                      ? `偏向「${leaning.leftOption}」`
                      : leaning.initialValue > 60
                        ? `偏向「${leaning.rightOption}」`
                        : breakdown.options[2]
                          ? `居中 · ${breakdown.options[2]}`
                          : "暂时中立观望"}
                    {" · "}
                    {leaning.initialValue}%
                  </span>
                </div>
                {breakdown.options[2] && (
                  <div className="mt-1.5 flex justify-center">
                    <button
                      type="button"
                      onClick={() =>
                        setLeaning((prev) =>
                          prev
                            ? { ...prev, initialValue: 50, currentValue: 50, history: [{ label: "开桌前", value: 50 }] }
                            : prev
                        )
                      }
                      className="rounded-full border border-amber-200 bg-amber-50/90 px-2.5 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                    >
                      折中/第三路：{breakdown.options[2]}
                    </button>
                  </div>
                )}
                <div className="mt-2.5 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                  <div className="flex items-center justify-between text-xs text-stone-600 sm:contents">
                    <span className="max-w-[46%] truncate sm:max-w-[120px]">
                      {leaning.leftOption}
                    </span>
                    <span className="max-w-[46%] truncate text-right sm:order-3 sm:max-w-[120px]">
                      {leaning.rightOption}
                    </span>
                  </div>
                  <input
                    id="initial-leaning"
                    type="range"
                    min={0}
                    max={100}
                    value={leaning.initialValue}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setLeaning((prev) =>
                        prev
                          ? {
                              ...prev,
                              initialValue: v,
                              currentValue: v,
                              history: [{ label: "开桌前", value: v }],
                            }
                          : prev
                      );
                    }}
                    style={{ "--progress": `${leaning.initialValue}%` } as React.CSSProperties}
                    className="leaning-slider h-2 w-full cursor-pointer sm:order-2 sm:flex-1"
                  />
                </div>
              </div>
            )}

            <div className="mt-4 rounded-2xl border border-blue-100 bg-blue-50/40 p-4">
              <p className="text-xs font-semibold text-blue-900">
                {breakdown.topicKind === "public_debate"
                  ? "点选你最想聚焦的视角（可多选，选填）："
                  : "补充你的个人处境，帮你标出「🎯 处境高度相似」的过来人（可多选，选填）："}
              </p>
              {breakdown.followUpQuestions.length > 0 && (
                <p className="mt-1.5 text-xs text-stone-600">
                  刘看山小问：{breakdown.followUpQuestions[0]}
                </p>
              )}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {contextChips.map((chip) => {
                  const active = selectedContextParts.includes(chip);
                  return (
                    <button
                      key={chip}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleContextChip(chip)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        active
                          ? "border-blue-600 bg-blue-600 text-white shadow-2xs"
                          : "border-blue-200/80 bg-white text-blue-900 hover:bg-blue-50"
                      }`}
                    >
                      {active ? "✓ " : "+ "}
                      {chip}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={followUpNote}
                onChange={(e) => applyFollowUpNote(e.target.value)}
                placeholder={
                  breakdown.topicKind === "public_debate"
                    ? "也可以自由补充你最想追问的细节，留空直接开桌…"
                    : t.agendaFollowupPlaceholder
                }
                className="mt-3 w-full rounded-xl border border-blue-200 bg-white px-3.5 py-2.5 text-sm text-stone-900 outline-none focus:border-blue-400"
              />
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setStage("input")}
                  className="rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-stone-600 hover:bg-stone-50"
                >
                  ← 修改纠结
                </button>
                <details className="text-xs text-stone-400">
                  <summary className="cursor-pointer select-none hover:text-stone-600">
                    查看知乎检索词
                  </summary>
                  <p className="mt-1 text-[11px] text-stone-500">
                    {breakdown.searchQueries.slice(0, 2).join(" · ")}
                  </p>
                </details>
              </div>
              <div className="flex flex-wrap gap-2">
                {selectedStarterId && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleConvene(true)}
                    className="rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                  >
                    {t.reSearchZhihu}
                  </button>
                )}
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleConvene(false)}
                  className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
                >
                  {loadingText ? "正在摇铃入座…" : t.ringBellCta}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* === STAGE 2 (DIRECT): SPATIAL ROUNDTABLE STUDIO & WARM-UP LOBBY === */}
      {stage === "roundtable" && (
        <section className="stage-fade-in space-y-4">
          {degradedReason && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              ⚠️ {degradedReason}
            </div>
          )}

          {/* Non-blocking 4-second Warm-Up Lobby while real Zhihu veterans take their seats */}
          {isConvening && seats.length === 0 && breakdown && (
            <div className="mx-auto w-full max-w-3xl space-y-4">
              <div className="rounded-3xl border border-[#e3d4be] bg-gradient-to-br from-[#fffdf9] via-[#fbf7ef] to-[#f4ece0] p-6 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200/70 pb-4">
                  <div className="flex items-start gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/assets/kanshan/laptop.gif"
                      alt="刘看山正在召集知乎过来人"
                      width={48}
                      height={48}
                      className="h-12 w-12 shrink-0 rounded-2xl bg-white/90 object-contain p-1 shadow-2xs"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
                          正在召集 4 位知乎过来人入座…
                        </span>
                        {breakdown.sourceQuestionUrl && (
                          <a
                            href={breakdown.sourceQuestionUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            🔗 直连知乎原问题答主 ↗
                          </a>
                        )}
                      </div>
                      <h2 className="mt-1.5 text-lg font-bold text-stone-900">
                        {breakdown.summary}
                      </h2>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {breakdown.options.map((opt, i) => (
                          <span
                            key={opt}
                            className={`rounded-lg border px-2.5 py-0.5 text-xs font-semibold ${
                              i === 2
                                ? "border-amber-200 bg-amber-50/80 text-amber-900"
                                : "border-stone-200 bg-white text-stone-800"
                            }`}
                          >
                            {i === 2 ? `折中 · ${opt}` : opt}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      conveneAbortRef.current?.abort();
                      setIsConvening(false);
                      setStage("input");
                    }}
                    className="shrink-0 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-stone-50"
                  >
                    ✕ 取消并改议题
                  </button>
                </div>

                {/* Optional warm-up interactions during the 4s fetch — zero blocking! */}
                <div className="mt-4 space-y-3">
                  <p className="text-xs font-medium text-stone-600">
                    入座间隙可顺手点选（不选也会自动开桌，入座后随时可调整）：
                  </p>

                  {leaning && (
                    <div className="rounded-2xl border border-stone-200/80 bg-white/90 px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <label htmlFor="warmup-leaning" className="font-semibold text-stone-800">
                          {breakdown.topicKind === "public_debate"
                            ? "你目前更认同哪一派视角？"
                            : "开桌前，你现在心里更偏向哪一边？"}
                        </label>
                        <span className="font-semibold tabular-nums text-blue-700">
                          {leaning.initialValue < 40
                            ? `偏向「${leaning.leftOption}」`
                            : leaning.initialValue > 60
                              ? `偏向「${leaning.rightOption}」`
                              : breakdown.options[2]
                                ? `居中 · ${breakdown.options[2]}`
                                : "中立观望"}
                          {" · "}
                          {leaning.initialValue}%
                        </span>
                      </div>
                      <div className="mt-2 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                        <div className="flex items-center justify-between text-xs text-stone-600 sm:contents">
                          <span className="max-w-[46%] truncate sm:max-w-[116px]">
                            {leaning.leftOption}
                          </span>
                          <span className="max-w-[46%] truncate text-right sm:order-3 sm:max-w-[116px]">
                            {leaning.rightOption}
                          </span>
                        </div>
                        <input
                          id="warmup-leaning"
                          type="range"
                          min={0}
                          max={100}
                          value={leaning.initialValue}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setLeaning((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    initialValue: v,
                                    currentValue: v,
                                    history: [{ label: "开桌前", value: v }],
                                  }
                                : prev
                            );
                          }}
                          style={{ "--progress": `${leaning.initialValue}%` } as React.CSSProperties}
                          className="leaning-slider h-2 w-full cursor-pointer sm:order-2 sm:flex-1"
                        />
                      </div>
                    </div>
                  )}

                  <div className="rounded-2xl border border-blue-100/90 bg-white/85 px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {contextChips.map((chip) => {
                        const active = selectedContextParts.includes(chip);
                        return (
                          <button
                            key={chip}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleContextChip(chip)}
                            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                              active
                                ? "border-blue-600 bg-blue-600 text-white shadow-2xs"
                                : "border-blue-200/80 bg-blue-50/40 text-blue-900 hover:bg-blue-50"
                            }`}
                          >
                            {active ? "✓ " : "+ "}
                            {chip}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={followUpNote}
                      onChange={(e) => applyFollowUpNote(e.target.value)}
                      placeholder="顺手补充一句话背景，入座后自动标出最像你的过来人…"
                      className="mt-2.5 w-full rounded-xl border border-stone-200 bg-[#faf7f2] px-3 py-2 text-xs text-stone-900 outline-none focus:border-blue-400 focus:bg-white"
                    />
                  </div>

                  <details className="text-xs text-stone-400">
                    <summary className="cursor-pointer select-none hover:text-stone-600">
                      查看知乎检索词
                    </summary>
                    <p className="mt-1 text-[11px] text-stone-500">
                      {breakdown.searchQueries.slice(0, 2).join(" · ")}
                    </p>
                  </details>
                </div>
              </div>
            </div>
          )}

          {seats.length > 0 && (
            <>
              {/* Live 0ms Personal Context Bar — refine similarity anytime inside the roundtable */}
              {breakdown && (
                <div className="rounded-2xl border border-stone-200/80 bg-white/90 px-3.5 py-2.5 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-expanded={showContextDrawer}
                      onClick={() => setShowContextDrawer((v) => !v)}
                      className="inline-flex items-center gap-2 text-xs font-semibold text-stone-700 transition hover:text-blue-700"
                    >
                      <span>
                        {breakdown.topicKind === "public_debate"
                          ? "🔍 补充我最关心的视角"
                          : "🎯 补充我的处境（实时点亮最像你的过来人）"}
                      </span>
                      {selectedContextParts.length > 0 && (
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-blue-700">
                          已选 {selectedContextParts.length} 项
                        </span>
                      )}
                      <span className="text-stone-400">{showContextDrawer ? "▴" : "▾"}</span>
                    </button>
                    {breakdown.sourceQuestionUrl && (
                      <a
                        href={breakdown.sourceQuestionUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-blue-50/80 px-2.5 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                      >
                        🔗 直连原知乎问题 ↗
                      </a>
                    )}
                  </div>

                  {showContextDrawer && (
                    <div className="mt-2.5 border-t border-stone-100 pt-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        {contextChips.map((chip) => {
                          const active = selectedContextParts.includes(chip);
                          return (
                            <button
                              key={chip}
                              type="button"
                              aria-pressed={active}
                              onClick={() => toggleContextChip(chip)}
                              className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                                active
                                  ? "border-blue-600 bg-blue-600 text-white"
                                  : "border-stone-200 bg-[#faf7f2] text-stone-700 hover:border-blue-300 hover:bg-blue-50/50"
                              }`}
                            >
                              {active ? "✓ " : "+ "}
                              {chip}
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={followUpNote}
                          onChange={(e) => applyFollowUpNote(e.target.value)}
                          placeholder="输入你的具体处境（如存款、城市、年级或顾虑），立即实时更新席位匹配…"
                          className="min-w-[200px] flex-1 rounded-xl border border-stone-200 bg-[#faf7f2] px-3 py-1.5 text-xs text-stone-900 outline-none focus:border-blue-400 focus:bg-white"
                        />
                        {followUpNote.trim() && (
                          <button
                            type="button"
                            onClick={() => applyFollowUpNote("")}
                            className="rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs text-stone-500 hover:bg-stone-50"
                          >
                            清空
                          </button>
                        )}
                        <span className="text-[11px] text-emerald-700">
                          ✓ 本地 0ms 实时更新匹配，不中断圆桌
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid items-start gap-5 min-[960px]:grid-cols-12">
            {/* LEFT: Sticky Spatial Circular Roundtable */}
            <div className="min-[960px]:sticky min-[960px]:top-4 min-[960px]:col-span-7">
              <RoundtableStage
                mode="live"
                locale={locale}
                breakdown={breakdown}
                topicSummary={breakdown?.summary}
                seats={seats}
                spokenSeatIds={spokenSeatIds}
                kanshanMood={kanshanMood}
                speakingSpeakerType={effectiveSpeakingSpeakerType}
                speakingSeatId={effectiveSpeakingSeatId}
                targetSeatId={targetSeatId}
                activeQuote={activeQuote}
                modeLabel={modeLabel}
                evidenceAudit={evidenceAudit}
                isBusy={isBusy}
                leaning={leaning}
                onChangeLeaning={(v) =>
                  setLeaning((prev) => {
                    if (!prev) return prev;
                    const label = `第${Math.max(1, roundIndex)}轮`;
                    const base = prev.history?.length
                      ? prev.history
                      : [{ label: "开桌前", value: prev.initialValue }];
                    const existingIdx = base.findIndex((m) => m.label === label);
                    const nextHistory =
                      existingIdx >= 0
                        ? base.map((m, i) => (i === existingIdx ? { label, value: v } : m))
                        : [...base, { label, value: v }];
                    return { ...prev, currentValue: v, history: nextHistory };
                  })
                }
                onSelectSeat={(id) => setTargetSeatId((prev) => (prev === id ? "" : id))}
                onOpenSources={(list, label) => setSourceModal({ sources: list, seatLabel: label })}
                onAskWithWeights={(prompt, topSeatId) =>
                  void handleNextTurn(prompt, "normal", topSeatId)
                }
              />
            </div>

            {/* RIGHT: Live Salon Minutes & Interactive Console */}
            <MinutesPanel
              t={t}
              turns={turns}
              seats={seats}
              seatIndexMap={seatIndexMap}
              sourceMap={sourceMap}
              resonatedMap={resonatedMap}
              resonatedCount={resonatedCount}
              streamingTurnId={streamingTurnId}
              roundIndex={roundIndex}
              isBusy={isBusy}
              targetSeatId={targetSeatId}
              onClearTargetSeat={() => setTargetSeatId("")}
              userFollowUp={userFollowUp}
              onChangeFollowUp={setUserFollowUp}
              followUpInputRef={followUpInputRef}
              transcriptEndRef={transcriptEndRef}
              promptTab={promptTab}
              onTogglePromptTab={() =>
                setPromptTab((prev) => (prev === "stress" ? "normal" : "stress"))
              }
              activePromptChips={activePromptChips}
              includeZhida={includeZhida}
              onChangeIncludeZhida={setIncludeZhida}
              voice={voice}
              onInterruptStream={handleInterruptStream}
              onToggleResonate={toggleResonate}
              onChallengeTurn={handleChallengeTurn}
              onOpenSource={(src) => setSourceModal({ sources: [src] })}
              onNextTurn={handleNextTurn}
              onGenerateCard={handleGenerateCard}
            />
          </div>
            </>
          )}
        </section>
      )}

      {/* === STAGE 4: DECISION CARD === */}
      {stage === "card" && card && (
        <div className="stage-fade-in mx-auto w-full max-w-3xl space-y-4">
          <KanshanHost
            mood="dribble"
            locale={locale}
            message="本场圆桌已经帮你浓缩成一张个人决策卡，并自动收进了你的本地圆桌档案。你可以保存高清图片、导出文字纪要、加入 7 日复盘日历，或回到圆桌继续追问。"
            compact
          />
          <DecisionCardView
            key={card.generatedAt}
            card={card}
            turns={turns}
            locale={locale}
            initialCompletedActions={
              savedHistory.find((h) => h.dilemmaTitle === card.dilemmaTitle)
                ?.completedActionIndices ?? []
            }
            onToggleAction={(indices) => updateSavedCardActions(card.dilemmaTitle, indices)}
            onRecordReturnCheckIn={(val) => {
              const updated = appendReturnCheckInByTitle(card.dilemmaTitle, val);
              if (updated) setCard(updated);
            }}
            onRestart={handleRestart}
            onReopenTopic={(title) => {
              handleRestart();
              void handleAnalyze(title);
            }}
            onBackToRoundtable={seats.length > 0 ? () => setStage("roundtable") : undefined}
          />
        </div>
      )}

      <SourceDialog payload={sourceModal} locale={locale} onClose={() => setSourceModal(null)} />
    </div>
  );
}
