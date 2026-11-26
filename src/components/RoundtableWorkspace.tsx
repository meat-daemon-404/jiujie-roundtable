"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { MESSAGES, type Locale } from "@/lib/i18n/messages";
import {
  appendReturnCheckIn,
  deleteSavedRoundtable,
  getRoundtableHistorySnapshot,
  getServerHistorySnapshot,
  saveRoundtableCard,
  subscribeRoundtableHistory,
  updateSavedCardActions,
} from "@/lib/roundtable/history";
import type { RoundtableStreamEvent } from "@/lib/roundtable/pipeline";
import { getPresetById, STARTER_DILEMMAS, type StarterDilemmaMeta } from "@/lib/roundtable/presets";
import { enrichSeatSimilarity } from "@/lib/roundtable/similarity";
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
import { extractZhihuQuestionUrl } from "@/lib/roundtable/url";
import { useRoundtableVoice } from "@/lib/roundtable/useRoundtableVoice";
import { DecisionCardView } from "./DecisionCardView";
import { KanshanHost, type KanshanMood } from "./KanshanHost";
import { RoundtableStage } from "./RoundtableStage";
import { SeatAvatar } from "./SeatAvatar";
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
const CITATION_ID = /^\[(?:来源|SRC):([A-Za-z0-9_-]+)\]$/;
const CATEGORIES: Array<{ key: CategoryFilter; labelZh: string; labelEn: string }> = [
  { key: "ALL", labelZh: "全部 (8)", labelEn: "All (8)" },
  { key: "升学深造", labelZh: "升学深造", labelEn: "Grad & Study" },
  { key: "求职职场", labelZh: "求职职场", labelEn: "Career & Jobs" },
  { key: "湾区与生活", labelZh: "湾区与生活", labelEn: "GBA & Life" },
];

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
  const [showAdvancedTools, setShowAdvancedTools] = useState(false);
  const [showFirstGuide, setShowFirstGuide] = useState(true);
  const [checkInRecordId, setCheckInRecordId] = useState<string | null>(null);
  const [checkInValue, setCheckInValue] = useState(50);
  const [targetSeatId, setTargetSeatId] = useState<string>("");
  const [includeZhida, setIncludeZhida] = useState(false);
  const [leaning, setLeaning] = useState<UserLeaningSnapshot | undefined>(undefined);
  const [card, setCard] = useState<DecisionCard | null>(null);
  const savedHistory = useSyncExternalStore(
    subscribeRoundtableHistory,
    getRoundtableHistorySnapshot,
    getServerHistorySnapshot
  );
  const [sourceModal, setSourceModal] = useState<SourceModalPayload | null>(null);
  const [hotDilemmas, setHotDilemmas] = useState<HotDilemma[]>([]);
  const [loadingText, setLoadingText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const followUpInputRef = useRef<HTMLInputElement>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const userTurnSeqRef = useRef(0);
  const deepLinkAppliedRef = useRef(false);
  const openStarterRef = useRef<(starterId: string, directConvene: boolean) => void>(() => {});
  const voice = useRoundtableVoice();
  const voiceModeRef = useRef(false);

  useEffect(() => {
    voiceModeRef.current = voice.voiceMode;
  }, [voice.voiceMode]);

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

  const isBusy = Boolean(loadingText) || Boolean(streamingTurnId);

  const kanshanMood: KanshanMood = useMemo(() => {
    if (loadingText) return "laptop";
    if (streamingTurnId) return speakingSeatId ? "idle" : "sway";
    if (stage === "input") return "wave";
    if (stage === "breakdown") return "idle";
    if (stage === "card") return "dribble";
    return "sway";
  }, [loadingText, streamingTurnId, speakingSeatId, stage]);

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
    setErrorMsg(null);
    setSafetyBlock(null);
    setResonatedMap({});
    const qUrl = explicitQuestionUrl || extractZhihuQuestionUrl(text) || undefined;
    setLoadingText(
      qUrl
        ? "刘看山正在直连读取该知乎问题下的真实答主观点…"
        : "刘看山正在拆解你的纠结和关键权衡因素…"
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
      setBreakdown(bd);
      setLeaning({
        initialValue: 50,
        currentValue: 50,
        leftOption: bd.options[0] || "路径 A",
        rightOption: bd.options[1] || "路径 B",
        history: [{ label: "开桌前", value: 50 }],
      });
      setStage("breakdown");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "请求失败");
    } finally {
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

    const enrichedPackSeats = enrichSeatSimilarity(pack.seats, pack.breakdown, {
      hasUserBackground: false,
    });
    const packSources = Array.from(
      new Map(
        enrichedPackSeats.flatMap((s) => s.experiences.map((e) => [e.sourceId, e.source]))
      ).values()
    );
    setSeats(enrichedPackSeats);
    setSeatSignature(undefined);
    setSources(packSources);
    setEvidenceAudit(
      pack.evidenceAudit ?? {
        rawFetched: packSources.length,
        dedupOrFiltered: 0,
        candidatesKept: packSources.length,
        firstPersonCount: enrichedPackSeats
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
      await consumeTurnStream(
        {
          breakdown: pack.breakdown,
          seats: enrichedPackSeats,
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
    setErrorMsg(null);
    setResonatedMap({});
    setLoadingText(
      !forceLive && selectedStarterId
        ? "正在请该热门话题的知乎过来人入座…"
        : "正在实时检索知乎真实回答，邀请不同结局的过来人落座…"
    );

    try {
      const conveneResp = await fetch("/api/roundtable/convene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          breakdown,
          followUpNote,
          preferPresetId: forceLive ? undefined : selectedStarterId,
        }),
      });
      const convened = await conveneResp.json();
      if (!conveneResp.ok) throw new Error(convened.error || "召集失败");

      setSeats(convened.seats || []);
      setSeatSignature(convened.seatSignature || undefined);
      setSources(convened.sources || []);
      setEvidenceAudit(convened.evidenceAudit ?? null);
      setDegradedReason(convened.degraded ? convened.degradedReason : null);
      setRuntimeMode(convened.mode || "");
      setTurns([]);
      setStage("roundtable");
      setLoadingText(null);

      await consumeTurnStream(
        {
          breakdown,
          seats: convened.seats,
          seatSignature: convened.seatSignature || undefined,
          history: [],
          roundIndex: 0,
          leaning,
        },
        []
      );
      setRoundIndex(1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "召集失败");
    } finally {
      setLoadingText(null);
    }
  };

  const handleNextTurn = async (customMessage?: string, turnMode: "normal" | "clash" = "normal") => {
    if (!breakdown || seats.length === 0 || isBusy) return;
    const msg = (customMessage ?? userFollowUp).trim();
    setErrorMsg(null);

    const nextHistory: RoundtableTurn[] = msg
      ? [
          ...turns,
          {
            turnId: `user_${(userTurnSeqRef.current += 1)}`,
            speakerType: "user",
            speakerName: targetSeatId
              ? `你（点名追问：${seats.find((s) => s.seatId === targetSeatId)?.label ?? ""}）`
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
          targetSeatId: turnMode === "clash" ? undefined : targetSeatId || undefined,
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

  const handleGenerateCard = async () => {
    if (!breakdown || isBusy) return;
    voice.stop();
    setErrorMsg(null);
    setLoadingText("刘看山正在把本场圆桌精华整理成你的个人决策卡…");

    try {
      const resonatedPoints = Object.values(resonatedMap);
      const finalLeaning: UserLeaningSnapshot | undefined = leaning
        ? {
            ...leaning,
            history: [
              ...(leaning.history?.length
                ? leaning.history
                : [{ label: "开桌前", value: leaning.initialValue }]),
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
      setStage("card");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "决策卡生成失败");
    } finally {
      setLoadingText(null);
    }
  };

  const handleRestart = () => {
    streamAbortRef.current?.abort();
    voice.stop();
    setStage("input");
    setRawInput("");
    setSelectedStarterId(undefined);
    setFollowUpNote("");
    setBreakdown(null);
    setSafetyBlock(null);
    setSeats([]);
    setSeatSignature(undefined);
    setSources([]);
    setEvidenceAudit(null);
    setShowAdvancedTools(false);
    setDegradedReason(null);
    setTurns([]);
    setResonatedMap({});
    setStreamingTurnId(null);
    setSpeakingSpeakerType(null);
    setSpeakingSeatId(null);
    setRoundIndex(0);
    setTargetSeatId("");
    setLeaning(undefined);
    setCard(null);
    setErrorMsg(null);
  };

  const renderTurnContent = (content: string) => {
    const parts = content.split(CITATION_SPLIT);
    return parts.map((part, idx) => {
      const match = part.match(CITATION_ID);
      if (!match) return <span key={idx}>{part}</span>;
      const srcId = match[1];
      const src = sourceMap.get(srcId);
      if (!src) return null;
      return (
        <button
          key={`${srcId}_${idx}`}
          type="button"
          onClick={() => setSourceModal({ sources: [src] })}
          className="mx-1 inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-800 transition hover:bg-blue-100"
        >
          {locale === "zh"
            ? src.voteUpCount > 0
              ? `来源 · ${src.voteUpCount}赞`
              : "来源 · 原问题答主"
            : src.voteUpCount > 0
              ? `Source · ${src.voteUpCount}▲`
              : "Source · Answer"}
        </button>
      );
    });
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
  const stageKeys: Stage[] = ["input", "breakdown", "roundtable", "card"];
  const currentStepIdx = stageKeys.indexOf(stage);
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

          <div className="flex items-center gap-2">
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

        {/* 4-Step Meeting Stepper */}
        <nav aria-label="圆桌进度" className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {stageKeys.map((key, idx) => {
            const isCurrent = idx === currentStepIdx;
            const isDone = idx < currentStepIdx;
            const canClickBack =
              (key === "roundtable" && seats.length > 0 && stage === "card") ||
              (key === "breakdown" && Boolean(breakdown) && stage === "roundtable" && !isBusy);

            return (
              <div key={key} className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!canClickBack}
                  onClick={() => {
                    if (canClickBack) setStage(key);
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
          <section className="grid items-center gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100/80 px-3 py-1 text-xs font-semibold text-amber-900">
                  {t.heroPill}
                </span>
                <h2 className="mt-3 text-3xl font-bold leading-tight tracking-tight text-stone-900 sm:text-4xl">
                  {t.heroTitle1}
                  <span className="text-blue-700">{t.heroTitle2}</span>
                </h2>
              </div>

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
                  className="mt-2.5 w-full resize-none rounded-2xl border border-stone-200 bg-[#faf7f2] p-4 text-sm leading-relaxed text-stone-900 outline-none focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100"
                />
                {detectedQuestionUrl && (
                  <div className="mt-2.5 rounded-xl border border-blue-200 bg-blue-50/80 px-3 py-1.5 text-xs font-medium text-blue-800">
                    {t.zhihuUrlDetected}
                  </div>
                )}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setRawInput("我也在纠结这个问题 https://www.zhihu.com/question/275359100");
                        setSelectedStarterId(undefined);
                      }}
                      className="rounded-lg border border-blue-200/80 bg-blue-50/60 px-2.5 py-1 text-xs font-medium text-blue-700 transition hover:bg-blue-100 disabled:opacity-40"
                    >
                      🔗 试用知乎原问题链接
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleRandomStarter}
                      className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-40"
                    >
                      🎲 随机秒开一桌
                    </button>
                    <span className="text-xs text-stone-400">
                      {loadingText || `${t.shortcutHint} · ${rawInput.length}/800`}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleAnalyze()}
                    className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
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

          {/* Saved History Archive + Return-Visit Companion Check-In */}
          {savedHistory.length > 0 && (
            <section className="rounded-3xl border border-stone-200/80 bg-white/75 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold tracking-wider text-stone-600 uppercase">
                  🗂️ {t.archiveTitle}（{savedHistory.length}）
                </h3>
                <span className="text-xs text-stone-500">
                  🐾 刘看山回访：过几天回来记录一次新倾向，心路曲线会自动追加复盘节点
                </span>
              </div>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {savedHistory.map((item) => {
                  const isCheckingIn = checkInRecordId === item.id && Boolean(item.card.leaning);
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col gap-2 rounded-2xl border border-stone-200/90 bg-white p-3.5 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCard(item.card);
                            setStage("card");
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="line-clamp-1 text-xs font-bold text-stone-900 hover:text-blue-700">
                            {item.dilemmaTitle}
                          </p>
                          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
                            <span>
                              {item.seatCount} 席 · {item.sourceCount} 篇知乎原帖
                            </span>
                            {item.card.nextStepActions?.length ? (
                              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                                ✅ 行动 {item.completedActionIndices?.length ?? 0}/
                                {item.card.nextStepActions.length}
                              </span>
                            ) : null}
                          </p>
                        </button>
                        <button
                          type="button"
                          aria-label="删除档案"
                          onClick={() => deleteSavedRoundtable(item.id)}
                          className="shrink-0 rounded-md px-1.5 py-0.5 text-xs text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                        >
                          ✕
                        </button>
                      </div>

                      {item.card.leaning && !isCheckingIn && (
                        <div className="flex items-center justify-between border-t border-stone-100 pt-2 text-xs">
                          <span className="truncate text-stone-500">
                            上次倾向 {item.card.leaning.currentValue}%
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setCheckInRecordId(item.id);
                              setCheckInValue(item.card.leaning?.currentValue ?? 50);
                            }}
                            className="shrink-0 rounded-lg bg-amber-50 px-2 py-0.5 font-semibold text-amber-900 hover:bg-amber-100"
                          >
                            🐾 回访打卡
                          </button>
                        </div>
                      )}

                      {isCheckingIn && item.card.leaning && (
                        <div className="space-y-2 rounded-xl border border-blue-100 bg-blue-50/50 p-2.5 text-xs">
                          <div className="flex items-center justify-between text-blue-900">
                            <span className="font-semibold">现在你的倾向是？</span>
                            <span className="font-bold">{checkInValue}%</span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-stone-600">
                            <span className="max-w-[64px] truncate">
                              {item.card.leaning.leftOption}
                            </span>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={checkInValue}
                              onChange={(e) => setCheckInValue(Number(e.target.value))}
                              className="h-2 flex-1 cursor-pointer"
                            />
                            <span className="max-w-[64px] truncate text-right">
                              {item.card.leaning.rightOption}
                            </span>
                          </div>
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setCheckInRecordId(null)}
                              className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs text-stone-600"
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                appendReturnCheckIn(item.id, checkInValue);
                                setCheckInRecordId(null);
                              }}
                              className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700"
                            >
                              保存复盘
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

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
                    onClick={() => setCategoryFilter(cat.key)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      categoryFilter === cat.key
                        ? "bg-stone-900 text-white"
                        : "border border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
                    }`}
                  >
                    {locale === "zh" ? cat.labelZh : cat.labelEn}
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
                      className="flex-1 rounded-lg bg-stone-900 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-40"
                    >
                      {t.instantJoin}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleOpenStarter(item.id, false)}
                      className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50 disabled:opacity-40"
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
                      handleAnalyze(`看到知乎热榜在讨论“${h.title}”，我很纠结该怎么选？`, undefined, h.url)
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

      {/* === STAGE 2: MEETING AGENDA BRIEF === */}
      {stage === "breakdown" && breakdown && (
        <section className="stage-fade-in mx-auto w-full max-w-3xl space-y-5">
          <KanshanHost
            mood={kanshanMood}
            locale={locale}
            message={
              loadingText ||
              "圆桌议程已拟好！你可以顺手标一下现在内心的初步倾向，或者直接摇铃请 4 位知乎过来人入座。"
            }
          />

          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-stone-100 pb-4">
              <div>
                <span className="text-xs font-semibold tracking-wider text-blue-600 uppercase">
                  {t.agendaTitle}
                </span>
                <h2 className="mt-1 text-xl font-bold text-stone-900">{breakdown.summary}</h2>
                {breakdown.sourceQuestionUrl && (
                  <a
                    href={breakdown.sourceQuestionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    🔗 直连知乎原问题答主 ↗
                  </a>
                )}
              </div>
              <span className="hidden shrink-0 whitespace-nowrap rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900 sm:inline-block">
                {t.agendaWaiting}
              </span>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl bg-[#faf7f2] p-4">
                <p className="text-xs font-semibold text-stone-500">{t.agendaOptions}</p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {breakdown.options.map((opt) => (
                    <span
                      key={opt}
                      className="rounded-lg border border-stone-200 bg-white px-3 py-1 text-xs font-semibold text-stone-800"
                    >
                      {opt}
                    </span>
                  ))}
                </div>
              </div>
              <div className="rounded-2xl bg-[#faf7f2] p-4">
                <p className="text-xs font-semibold text-stone-500">{t.agendaFactors}</p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {breakdown.keyFactors.map((f) => (
                    <span
                      key={f}
                      className="rounded-lg bg-blue-50 px-3 py-1 text-xs font-medium text-blue-800"
                    >
                      {f}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {leaning && (
              <div className="mt-5 rounded-2xl border border-stone-200/80 bg-[#faf7f2] p-4">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="initial-leaning" className="font-semibold text-stone-800">
                    {t.agendaLeaning}
                  </label>
                  <span className="font-semibold text-blue-700">{leaning.initialValue}%</span>
                </div>
                <div className="mt-2.5 flex items-center gap-3">
                  <span className="max-w-[110px] truncate text-xs text-stone-600">
                    {leaning.leftOption}
                  </span>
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
                    className="leaning-slider h-2 flex-1 cursor-pointer"
                  />
                  <span className="max-w-[110px] truncate text-right text-xs text-stone-600">
                    {leaning.rightOption}
                  </span>
                </div>
              </div>
            )}

              <div className="mt-5 rounded-2xl border border-blue-100 bg-blue-50/40 p-4">
              <p className="text-xs font-semibold text-blue-900">
                补充你的背景（年级 / 存款 / 城市 / 顾虑），帮你标出「🎯 处境高度相似」的过来人（选填）：
              </p>
              <ul className="mt-2 space-y-1 text-sm text-stone-700">
                {breakdown.followUpQuestions.map((q) => (
                  <li key={q}>• {q}</li>
                ))}
              </ul>
              <input
                type="text"
                value={followUpNote}
                onChange={(e) => setFollowUpNote(e.target.value)}
                placeholder={t.agendaFollowupPlaceholder}
                className="mt-3 w-full rounded-xl border border-blue-200 bg-white px-3.5 py-2.5 text-sm text-stone-900 outline-none focus:border-blue-400"
              />
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-stone-400">
                检索词：{breakdown.searchQueries.join(" · ")}
              </p>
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

      {/* === STAGE 3: SPATIAL ROUNDTABLE STUDIO === */}
      {stage === "roundtable" && (
        <section className="stage-fade-in space-y-4">
          {degradedReason && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              ⚠️ {degradedReason}
            </div>
          )}

          <div className="grid items-start gap-5 min-[960px]:grid-cols-12">
            {/* LEFT: Sticky Spatial Circular Roundtable */}
            <div className="min-[960px]:sticky min-[960px]:top-4 min-[960px]:col-span-7">
              <RoundtableStage
                mode="live"
                locale={locale}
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
              />
            </div>

            {/* RIGHT: Live Salon Minutes & Interactive Console */}
            <div className="flex flex-col overflow-hidden rounded-[28px] border border-stone-200/90 bg-white shadow-sm min-[960px]:col-span-5 min-[960px]:max-h-[calc(100vh-140px)]">
              <div className="flex items-center justify-between gap-2 border-b border-stone-100 bg-[#fbf8f2] px-5 py-3.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-stone-900">{t.minutesTitle}</h2>
                    {resonatedCount > 0 && (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        👍 {resonatedCount}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-[11px] text-stone-500">{t.minutesSub}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {voice.supported && (
                    <button
                      type="button"
                      onClick={voice.toggleVoiceMode}
                      title="开启后将用差异化语调自动朗读圆桌发言"
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                        voice.voiceMode
                          ? "bg-blue-600 text-white shadow-2xs"
                          : "border border-stone-200 bg-white text-stone-600 hover:border-blue-300 hover:text-blue-700"
                      }`}
                    >
                      {voice.voiceMode ? t.voiceModeOn : t.voiceModeOff}
                    </button>
                  )}
                  {streamingTurnId && (
                    <button
                      type="button"
                      onClick={handleInterruptStream}
                      className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      {t.interruptBtn}
                    </button>
                  )}
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-stone-500 shadow-2xs">
                    {t.roundLabel(Math.max(1, roundIndex))}
                  </span>
                </div>
              </div>

              {showFirstGuide && (
                <div className="flex items-center justify-between gap-2 border-b border-blue-100 bg-blue-50/60 px-4 py-2 text-xs text-blue-900">
                  <span>💡 三步用透圆桌：① 点 [来源] 核对原帖 → ② 拖倾向滑块 → ③ 生成决策卡</span>
                  <button
                    type="button"
                    onClick={() => setShowFirstGuide(false)}
                    aria-label="关闭引导提示"
                    className="shrink-0 rounded px-1.5 py-0.5 text-blue-600 hover:bg-blue-100"
                  >
                    ✕
                  </button>
                </div>
              )}

              <div
                aria-live="polite"
                className="minutes-scroll flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5"
              >
                {turns.length === 0 && (
                  <p className="py-8 text-center text-xs text-stone-400">正在请刘看山开场…</p>
                )}

                {turns.map((turn) => {
                  const isStreamingThis = streamingTurnId === turn.turnId;
                  const sIdx = turn.seatId ? (seatIndexMap.get(turn.seatId) ?? -1) : -1;
                  const isResonated = Boolean(resonatedMap[turn.turnId]);

                  return (
                    <article
                      key={turn.turnId}
                      className={`rounded-2xl p-3.5 text-sm leading-relaxed transition ${
                        turn.speakerType === "user"
                          ? "ml-6 bg-stone-900 text-stone-50"
                          : turn.downgradedToSpeculation
                            ? "border border-dashed border-amber-300 bg-amber-50/70 text-stone-700"
                            : turn.speakerType === "host"
                              ? "border border-blue-100 bg-blue-50/60 text-stone-800"
                              : "border border-stone-200/70 bg-[#faf7f2] text-stone-800"
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-semibold">
                        <span className="flex items-center gap-2">
                          {sIdx >= 0 && <SeatAvatar index={sIdx} size={22} />}
                          {turn.speakerType === "host" && (
                            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
                              山
                            </span>
                          )}
                          <span>{turn.speakerName}</span>
                        </span>
                        {turn.downgradedToSpeculation ? (
                          <span className="rounded bg-amber-200/80 px-2 py-0.5 text-[11px] text-amber-900">
                            无直接出处 · 已降级
                          </span>
                        ) : isStreamingThis ? (
                          <span className="text-xs font-normal text-blue-600">发言中…</span>
                        ) : turn.speakerType === "host" ? (
                          <span className="rounded-full bg-blue-100/80 px-2 py-0.5 text-[11px] font-medium text-blue-800">
                            🎙️ 主持串场
                          </span>
                        ) : turn.speakerType === "seat" && turn.citedSourceIds.length > 0 ? (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                            📎 依据 {turn.citedSourceIds.length} 篇原帖
                          </span>
                        ) : null}
                      </div>
                      <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed">
                        {renderTurnContent(turn.content)}
                        {isStreamingThis && (
                          <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-blue-600 align-middle" />
                        )}
                      </p>

                      {turn.speakerType !== "user" && !isStreamingThis && (
                        <div className="mt-2 flex items-center justify-end gap-1.5">
                          {voice.supported && (
                            <button
                              type="button"
                              onClick={() => {
                                if (voice.speakingTurnId === turn.turnId) {
                                  voice.stop();
                                } else {
                                  voice.speakNow({
                                    turnId: turn.turnId,
                                    speakerType: turn.speakerType as "host" | "seat",
                                    seatIndex: sIdx >= 0 ? sIdx : undefined,
                                    text: turn.content,
                                  });
                                }
                              }}
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                                voice.speakingTurnId === turn.turnId
                                  ? "bg-blue-600 text-white"
                                  : "border border-stone-200 bg-white text-stone-500 hover:border-blue-300 hover:text-blue-700"
                              }`}
                            >
                              {voice.speakingTurnId === turn.turnId ? t.stopReading : t.readAloud}
                            </button>
                          )}
                          {turn.speakerType === "seat" && (
                            <button
                              type="button"
                              onClick={() => toggleResonate(turn)}
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                                isResonated
                                  ? "bg-emerald-600 text-white"
                                  : "border border-stone-200 bg-white text-stone-500 hover:border-emerald-300 hover:text-emerald-700"
                              }`}
                            >
                              {isResonated ? t.resonatedBtn : t.resonateBtn}
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
                <div ref={transcriptEndRef} />
              </div>

              <div className="border-t border-stone-200/80 bg-[#fbf8f2] p-4">
                {targetSeatId && (
                  <div className="mb-2 flex items-center justify-between rounded-xl bg-blue-50 px-3 py-1.5 text-xs text-blue-800">
                    <span>
                      {t.targetingPrefix}
                      <strong>{seats.find((s) => s.seatId === targetSeatId)?.label}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setTargetSeatId("")}
                      className="text-blue-600 hover:underline"
                    >
                      {t.cancelTarget}
                    </button>
                  </div>
                )}

                <div className="mb-2.5 flex flex-wrap gap-1.5">
                  {activePromptChips.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleNextTurn(q)}
                      className={`rounded-full border px-2.5 py-1 text-left text-xs transition disabled:opacity-40 ${
                        promptTab === "stress"
                          ? "border-rose-200 bg-rose-50/50 text-rose-900 hover:border-rose-400 hover:bg-rose-50"
                          : "border-stone-200 bg-white text-stone-600 hover:border-blue-300 hover:text-blue-800"
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    ref={followUpInputRef}
                    type="text"
                    value={userFollowUp}
                    onChange={(e) => setUserFollowUp(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && userFollowUp.trim() && !isBusy) {
                        e.preventDefault();
                        handleNextTurn();
                      }
                    }}
                    placeholder={
                      targetSeatId
                        ? `向「${seats.find((s) => s.seatId === targetSeatId)?.label}」追问…`
                        : t.speakPlaceholder
                    }
                    className="min-w-0 flex-1 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-blue-400"
                  />
                  <button
                    type="button"
                    disabled={isBusy || !userFollowUp.trim()}
                    onClick={() => handleNextTurn()}
                    className="shrink-0 rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-40"
                  >
                    {t.speakBtn}
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/70 pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleNextTurn("", "normal")}
                      className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40"
                    >
                      {t.nextRoundBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAdvancedTools((prev) => !prev)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                        showAdvancedTools
                          ? "border-blue-300 bg-blue-50 text-blue-800"
                          : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
                      }`}
                    >
                      {showAdvancedTools ? "收起更多玩法 ▲" : "✨ 更多玩法 ▾"}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleGenerateCard}
                    className="rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
                  >
                    {t.generateCardBtn}
                  </button>
                </div>

                {showAdvancedTools && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-stone-200/80 bg-white/80 px-3 py-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleNextTurn("", "clash")}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-40"
                    >
                      {t.clashBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPromptTab((prev) => (prev === "stress" ? "normal" : "stress"))}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                        promptTab === "stress"
                          ? "border-rose-500 bg-rose-600 text-white"
                          : "border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100"
                      }`}
                    >
                      {promptTab === "stress" ? "🧪 压力测试已开 ✓" : "🧪 切换压力测试"}
                    </button>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-stone-600">
                      <input
                        type="checkbox"
                        checked={includeZhida}
                        onChange={(e) => setIncludeZhida(e.target.checked)}
                        className="rounded border-stone-300 text-blue-600"
                      />
                      {t.includeZhida}
                    </label>
                  </div>
                )}
              </div>
            </div>
          </div>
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
            onRestart={handleRestart}
            onBackToRoundtable={seats.length > 0 ? () => setStage("roundtable") : undefined}
          />
        </div>
      )}

      <SourceDialog payload={sourceModal} locale={locale} onClose={() => setSourceModal(null)} />
    </div>
  );
}
