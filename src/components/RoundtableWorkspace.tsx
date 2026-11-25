"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  deleteSavedRoundtable,
  getRoundtableHistorySnapshot,
  getServerHistorySnapshot,
  saveRoundtableCard,
  subscribeRoundtableHistory,
} from "@/lib/roundtable/history";
import type { RoundtableStreamEvent } from "@/lib/roundtable/pipeline";
import { getPresetById, STARTER_DILEMMAS } from "@/lib/roundtable/presets";
import type {
  DecisionCard,
  DilemmaBreakdown,
  RoundtableSeat,
  RoundtableTurn,
  SafetyCheckResult,
  SourceReference,
  UserLeaningSnapshot,
} from "@/lib/roundtable/types";
import { DecisionCardView } from "./DecisionCardView";
import { KanshanHost, type KanshanMood } from "./KanshanHost";
import { RoundtableStage } from "./RoundtableStage";
import { SeatAvatar } from "./SeatAvatar";
import { SourceDialog, type SourceModalPayload } from "./SourceDialog";
import { ZhihuAuthBadge } from "./ZhihuAuthBadge";

type Stage = "input" | "breakdown" | "roundtable" | "card";

interface HotDilemma {
  title: string;
  url: string;
  summary: string;
}

const CITATION_SPLIT = /(\[(?:来源|SRC):[A-Za-z0-9_-]+\])/g;
const CITATION_ID = /^\[(?:来源|SRC):([A-Za-z0-9_-]+)\]$/;

const QUICK_FOLLOWUPS = [
  "你当时最难熬的瞬间是什么？",
  "如果重来一次，你会怎么调整选择？",
  "普通人最容易忽略什么隐性代价？",
];

const STAGE_STEPS: Array<{ key: Stage; label: string }> = [
  { key: "input", label: "抛出纠结" },
  { key: "breakdown", label: "议程确认" },
  { key: "roundtable", label: "圆桌交锋" },
  { key: "card", label: "个人决策卡" },
];

export function RoundtableWorkspace() {
  const [stage, setStage] = useState<Stage>("input");
  const [rawInput, setRawInput] = useState("");
  const [selectedStarterId, setSelectedStarterId] = useState<string | undefined>(undefined);
  const [followUpNote, setFollowUpNote] = useState("");
  const [breakdown, setBreakdown] = useState<DilemmaBreakdown | null>(null);
  const [safetyBlock, setSafetyBlock] = useState<SafetyCheckResult | null>(null);
  const [seats, setSeats] = useState<RoundtableSeat[]>([]);
  const [sources, setSources] = useState<SourceReference[]>([]);
  const [degradedReason, setDegradedReason] = useState<string | null>(null);
  const [runtimeMode, setRuntimeMode] = useState<string>("");
  const [turns, setTurns] = useState<RoundtableTurn[]>([]);
  const [streamingTurnId, setStreamingTurnId] = useState<string | null>(null);
  const [speakingSpeakerType, setSpeakingSpeakerType] = useState<"host" | "seat" | null>(null);
  const [speakingSeatId, setSpeakingSeatId] = useState<string | null>(null);
  const [roundIndex, setRoundIndex] = useState(0);
  const [userFollowUp, setUserFollowUp] = useState("");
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
  const [authNotice, setAuthNotice] = useState<{ ok: boolean; text: string } | null>(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    const auth = params.get("auth");
    const err = params.get("auth_error");
    if (auth === "ok") return { ok: true, text: "知乎账号登录成功，欢迎入座纠结圆桌！" };
    if (err) {
      const map: Record<string, string> = {
        unconfigured: "知乎 OAuth 凭证尚未配置，你可以继续免登录完整体验。",
        invalid_state: "登录校验已过期，请重新点击知乎账号登录。",
        missing_code: "未收到知乎授权码，已取消登录，你可以继续免登录体验。",
        exchange_failed: "知乎登录凭证交换失败，请稍后重试或继续免登录体验。",
      };
      return { ok: false, text: map[err] || "知乎登录未完成，你可以继续免登录体验。" };
    }
    return null;
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.has("auth") || url.searchParams.has("auth_error")) {
      url.searchParams.delete("auth");
      url.searchParams.delete("auth_error");
      window.history.replaceState({}, "", url.pathname + url.search);
    }
  }, []);

  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const followUpInputRef = useRef<HTMLInputElement>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const userTurnSeqRef = useRef(0);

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
    for (const t of turns) {
      if (t.seatId && t.turnId !== streamingTurnId) {
        ids.add(t.seatId);
      }
    }
    return ids;
  }, [turns, streamingTurnId]);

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
    const latest = [...turns].reverse().find((t) => t.content.trim().length > 0);
    if (!latest) return undefined;
    const stripped = latest.content.replace(CITATION_SPLIT, "").trim();
    return stripped.length > 48 ? `${stripped.slice(0, 48)}…` : stripped;
  }, [turns]);

  const handleInterruptStream = () => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setStreamingTurnId(null);
    setSpeakingSpeakerType(null);
    setSpeakingSeatId(null);
    followUpInputRef.current?.focus();
  };

  const consumeTurnStream = async (
    payload: {
      breakdown: DilemmaBreakdown;
      seats: RoundtableSeat[];
      history: RoundtableTurn[];
      userMessage?: string;
      targetSeatId?: string;
      roundIndex: number;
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
            workingTurns = workingTurns.map((t) =>
              t.turnId === event.turnId ? { ...t, content: t.content + event.delta } : t
            );
            setTurns(workingTurns);
          } else if (event.type === "turn_done") {
            workingTurns = workingTurns.map((t) =>
              t.turnId === event.turn.turnId ? event.turn : t
            );
            setTurns(workingTurns);
            setSpeakingSpeakerType(null);
            setSpeakingSeatId(null);
          } else if (event.type === "error") {
            throw new Error(event.message);
          }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        // User intentionally interrupted mid-stream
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
    setBreakdown(pack.breakdown);

    const initialLeaning: UserLeaningSnapshot = {
      initialValue: 50,
      currentValue: 50,
      leftOption: pack.breakdown.options[0] || "路径 A",
      rightOption: pack.breakdown.options[1] || "路径 B",
    };
    setLeaning(initialLeaning);

    if (!directConvene) {
      setStage("breakdown");
      return;
    }

    // 0ms Instant Open into live circular roundtable using verified real Zhihu pack
    const packSources = Array.from(
      new Map(pack.seats.flatMap((s) => s.experiences.map((e) => [e.sourceId, e.source]))).values()
    );
    setSeats(pack.seats);
    setSources(packSources);
    setDegradedReason(null);
    setRuntimeMode("preset_instant");
    setTurns([]);
    setStage("roundtable");

    try {
      await consumeTurnStream(
        {
          breakdown: pack.breakdown,
          seats: pack.seats,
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

  const handleAnalyze = async (inputOverride?: string, starterId?: string) => {
    const text = (inputOverride ?? rawInput).trim();
    if (text.length < 4) {
      setErrorMsg("请先写下你的纠结（至少 4 个字），或者直接点下方一个热门案例。");
      return;
    }
    setRawInput(text);
    setSelectedStarterId(starterId);
    setErrorMsg(null);
    setSafetyBlock(null);
    setLoadingText("刘看山正在拆解你的纠结和关键权衡因素…");

    try {
      const resp = await fetch("/api/roundtable/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawInput: text }),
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
      });
      setStage("breakdown");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "请求失败");
    } finally {
      setLoadingText(null);
    }
  };

  const handleConvene = async (forceLive = false) => {
    if (!breakdown) return;
    setErrorMsg(null);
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
      setSources(convened.sources || []);
      setDegradedReason(convened.degraded ? convened.degradedReason : null);
      setRuntimeMode(convened.mode || "");
      setTurns([]);
      setStage("roundtable");
      setLoadingText(null);

      await consumeTurnStream(
        {
          breakdown,
          seats: convened.seats,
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

  const handleNextTurn = async (customMessage?: string) => {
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
          history: nextHistory,
          userMessage: msg || undefined,
          targetSeatId: targetSeatId || undefined,
          roundIndex,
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
    setErrorMsg(null);
    setLoadingText("刘看山正在把本场圆桌精华整理成你的个人决策卡…");

    try {
      const resp = await fetch("/api/roundtable/card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          breakdown,
          seats,
          history: turns,
          includeZhida,
          leaning,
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
    setStage("input");
    setRawInput("");
    setSelectedStarterId(undefined);
    setFollowUpNote("");
    setBreakdown(null);
    setSafetyBlock(null);
    setSeats([]);
    setSources([]);
    setDegradedReason(null);
    setTurns([]);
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
          来源 · {src.voteUpCount}赞
        </button>
      );
    });
  };

  const modeLabel =
    runtimeMode === "live_llm"
      ? "知乎实时检索 + DeepSeek"
      : runtimeMode === "preset_instant"
        ? "真实知乎原帖包 · 秒开"
        : runtimeMode === "live_heuristic"
          ? "知乎实时检索"
          : "预置真实示例降级";

  const containerWidth = stage === "roundtable" ? "max-w-7xl" : "max-w-5xl";
  const currentStepIdx = STAGE_STEPS.findIndex((s) => s.key === stage);

  return (
    <div className={`mx-auto flex w-full ${containerWidth} flex-1 flex-col gap-5 px-4 py-5 sm:px-6`}>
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
                  纠结圆桌
                </h1>
                <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                  知乎黑客松 S3 · 陪伴与交互
                </span>
              </div>
              <p className="text-xs text-stone-500">
                不是冷冰冰的 AI 摘要，而是请知乎上走过每条路的“过来人”围坐一桌陪你聊
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ZhihuAuthBadge />
            {stage !== "input" && (
              <button
                type="button"
                onClick={handleRestart}
                className="rounded-xl border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                ← 换个纠结
              </button>
            )}
          </div>
        </div>

        {/* 4-Step Meeting Stepper */}
        <nav aria-label="圆桌进度" className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {STAGE_STEPS.map((step, idx) => {
            const isCurrent = idx === currentStepIdx;
            const isDone = idx < currentStepIdx;
            const canClickBack =
              (step.key === "roundtable" && seats.length > 0 && stage === "card") ||
              (step.key === "breakdown" && Boolean(breakdown) && stage === "roundtable" && !isBusy);

            return (
              <div key={step.key} className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!canClickBack}
                  onClick={() => {
                    if (canClickBack) setStage(step.key);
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
                  <span>{step.label}</span>
                </button>
                {idx < STAGE_STEPS.length - 1 && (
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
            关闭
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
        <div className="space-y-7">
          <section className="grid items-center gap-6 lg:grid-cols-12">
            {/* Left: Input Desk */}
            <div className="space-y-4 lg:col-span-7">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100/80 px-3 py-1 text-xs font-semibold text-amber-900">
                  知乎开放能力实时召集 · 每句可溯源原帖
                </span>
                <h2 className="mt-3 text-3xl font-bold leading-tight tracking-tight text-stone-900 sm:text-4xl">
                  把你的纠结放到圆桌中央，
                  <span className="text-blue-700">听 4 位过来人当面聊</span>
                </h2>
              </div>

              <div className="rounded-3xl border border-stone-200/90 bg-white p-5 shadow-sm">
                <label
                  htmlFor="dilemma-input"
                  className="block text-sm font-semibold text-stone-800"
                >
                  抛出你最近反复权衡的选择
                </label>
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
                  placeholder="例如：双非计算机大三，纠结考研还是直接找工作，家里希望我考公，目前有一段小厂前端实习，存款不多…"
                  className="mt-2.5 w-full resize-none rounded-2xl border border-stone-200 bg-[#faf7f2] p-4 text-sm leading-relaxed text-stone-900 outline-none focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100"
                />
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-stone-400">
                    {loadingText || `Ctrl/⌘ + Enter 快速提交 · ${rawInput.length}/800 字`}
                  </span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleAnalyze()}
                    className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
                  >
                    {loadingText ? "正在准备议程…" : "拟定圆桌议程 →"}
                  </button>
                </div>
              </div>
            </div>

            {/* Right: Miniature Visual Roundtable Preview */}
            <div className="lg:col-span-5">
              <RoundtableStage mode="preview" kanshanMood={kanshanMood} />
            </div>
          </section>

          {/* Saved History Archive */}
          {savedHistory.length > 0 && (
            <section className="rounded-3xl border border-stone-200/80 bg-white/75 p-4 sm:p-5">
              <h3 className="text-xs font-semibold tracking-wider text-stone-500 uppercase">
                🗂️ 我的圆桌档案（已保存 {savedHistory.length} 张决策卡）
              </h3>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {savedHistory.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-2 rounded-2xl border border-stone-200/90 bg-white p-3.5 shadow-2xs"
                  >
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
                      <p className="mt-1 text-[11px] text-stone-500">
                        {item.seatCount} 席 · {item.sourceCount} 篇知乎原帖
                      </p>
                    </button>
                    <button
                      type="button"
                      aria-label="删除档案"
                      onClick={() => deleteSavedRoundtable(item.id)}
                      className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Starter presets with 0ms Instant Open */}
          <section>
            <h3 className="text-xs font-semibold tracking-wider text-stone-500 uppercase">
              一键入座 · 5 场高频人生圆桌（内置真实知乎原帖包 · 0 等待开桌）
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {STARTER_DILEMMAS.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-2xl border border-stone-200/90 bg-white/90 p-4 transition hover:border-blue-300 hover:bg-white hover:shadow-sm"
                >
                  <div>
                    <span className="inline-block rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                      {item.tag}
                    </span>
                    <p className="mt-2 text-sm font-bold text-stone-900">{item.title}</p>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-stone-500">
                      {item.prompt}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center gap-2 border-t border-stone-100 pt-2.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleOpenStarter(item.id, true)}
                      className="flex-1 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-40"
                    >
                      ⚡ 秒入圆桌
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleOpenStarter(item.id, false)}
                      className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50 disabled:opacity-40"
                    >
                      先看议程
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
                今日知乎热榜 · 正在热议的选择
              </h3>
              <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                {hotDilemmas.map((h) => (
                  <button
                    key={h.url}
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      handleAnalyze(`看到知乎热榜在讨论“${h.title}”，我很纠结该怎么选？`)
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
        <section className="mx-auto w-full max-w-3xl space-y-5">
          <KanshanHost
            mood={kanshanMood}
            message={
              loadingText ||
              "圆桌议程已拟好！你可以顺手标一下现在内心的初步倾向，或者直接摇铃请 4 位知乎过来人入座。"
            }
          />

          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-stone-100 pb-4">
              <div>
                <span className="text-xs font-semibold tracking-wider text-blue-600 uppercase">
                  圆桌会议议程单
                </span>
                <h2 className="mt-1 text-xl font-bold text-stone-900">{breakdown.summary}</h2>
              </div>
              <span className="hidden shrink-0 whitespace-nowrap rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900 sm:inline-block">
                待召集 4 席
              </span>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl bg-[#faf7f2] p-4">
                <p className="text-xs font-semibold text-stone-500">本场核心分歧路径</p>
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
                <p className="text-xs font-semibold text-stone-500">重点权衡维度</p>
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
                    开桌前，你现在心里更偏向哪一边？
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
                        prev ? { ...prev, initialValue: v, currentValue: v } : prev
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
                入座前，刘看山想多了解一点你的处境（选填）：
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
                placeholder="补充你的底线或顾虑，留空也可以直接开桌…"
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
                    重新实时搜知乎
                  </button>
                )}
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleConvene(false)}
                  className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
                >
                  {loadingText ? "正在摇铃入座…" : "摇铃开桌 · 请过来人入座 →"}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* === STAGE 3: SPATIAL ROUNDTABLE STUDIO === */}
      {stage === "roundtable" && (
        <section className="space-y-4">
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
                topicSummary={breakdown?.summary}
                seats={seats}
                spokenSeatIds={spokenSeatIds}
                kanshanMood={kanshanMood}
                speakingSpeakerType={speakingSpeakerType}
                speakingSeatId={speakingSeatId}
                targetSeatId={targetSeatId}
                activeQuote={activeQuote}
                modeLabel={modeLabel}
                isBusy={isBusy}
                leaning={leaning}
                onChangeLeaning={(v) =>
                  setLeaning((prev) => (prev ? { ...prev, currentValue: v } : prev))
                }
                onSelectSeat={(id) => setTargetSeatId((prev) => (prev === id ? "" : id))}
                onOpenSources={(list, label) => setSourceModal({ sources: list, seatLabel: label })}
              />
            </div>

            {/* RIGHT: Live Salon Minutes & Interactive Console */}
            <div className="flex flex-col overflow-hidden rounded-[28px] border border-stone-200/90 bg-white shadow-sm min-[960px]:col-span-5 min-[960px]:max-h-[calc(100vh-140px)]">
              <div className="flex items-center justify-between border-b border-stone-100 bg-[#fbf8f2] px-5 py-3.5">
                <div>
                  <h2 className="text-sm font-bold text-stone-900">圆桌会议实录</h2>
                  <p className="text-[11px] text-stone-500">
                    点击发言里的 [来源] 即可核对知乎原帖
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {streamingTurnId && (
                    <button
                      type="button"
                      onClick={handleInterruptStream}
                      className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      ✋ 打断插话
                    </button>
                  )}
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-stone-500 shadow-2xs">
                    第 {Math.max(1, roundIndex)} 轮
                  </span>
                </div>
              </div>

              <div
                aria-live="polite"
                className="flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5"
              >
                {turns.length === 0 && (
                  <p className="py-8 text-center text-xs text-stone-400">
                    正在请刘看山开场…
                  </p>
                )}

                {turns.map((turn) => {
                  const isStreamingThis = streamingTurnId === turn.turnId;
                  const sIdx = turn.seatId ? (seatIndexMap.get(turn.seatId) ?? -1) : -1;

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
                            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
                              山
                            </span>
                          )}
                          <span>{turn.speakerName}</span>
                        </span>
                        {turn.downgradedToSpeculation && (
                          <span className="rounded bg-amber-200/80 px-1.5 py-0.5 text-[10px] text-amber-900">
                            无直接出处 · 已降级
                          </span>
                        )}
                        {isStreamingThis && (
                          <span className="text-[11px] font-normal text-blue-600">发言中…</span>
                        )}
                      </div>
                      <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed">
                        {renderTurnContent(turn.content)}
                        {isStreamingThis && (
                          <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-blue-600 align-middle" />
                        )}
                      </p>
                    </article>
                  );
                })}
                <div ref={transcriptEndRef} />
              </div>

              <div className="border-t border-stone-200/80 bg-[#fbf8f2] p-4">
                {targetSeatId && (
                  <div className="mb-2 flex items-center justify-between rounded-xl bg-blue-50 px-3 py-1.5 text-xs text-blue-800">
                    <span>
                      正在点名追问：
                      <strong>{seats.find((s) => s.seatId === targetSeatId)?.label}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setTargetSeatId("")}
                      className="text-blue-600 hover:underline"
                    >
                      取消点名
                    </button>
                  </div>
                )}

                <div className="mb-2.5 flex flex-wrap gap-1.5">
                  {QUICK_FOLLOWUPS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleNextTurn(q)}
                      className="rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[11px] text-stone-600 transition hover:border-blue-300 hover:text-blue-800 disabled:opacity-40"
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
                        : "在圆桌插话，抛出你的顾虑…"
                    }
                    className="min-w-0 flex-1 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-blue-400"
                  />
                  <button
                    type="button"
                    disabled={isBusy || !userFollowUp.trim()}
                    onClick={() => handleNextTurn()}
                    className="shrink-0 rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-40"
                  >
                    发言
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/70 pt-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleNextTurn("")}
                      className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40"
                    >
                      下一轮碰撞
                    </button>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-stone-600">
                      <input
                        type="checkbox"
                        checked={includeZhida}
                        onChange={(e) => setIncludeZhida(e.target.checked)}
                        className="rounded border-stone-300 text-blue-600"
                      />
                      附知乎直答
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleGenerateCard}
                    className="rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
                  >
                    生成我的决策卡 →
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* === STAGE 4: DECISION CARD === */}
      {stage === "card" && card && (
        <div className="mx-auto w-full max-w-3xl space-y-4">
          <KanshanHost
            mood="dribble"
            message="本场圆桌已经帮你浓缩成一张个人决策卡，并自动收进了你的本地圆桌档案。你可以保存高清图片，或回到圆桌继续追问。"
            compact
          />
          <DecisionCardView
            card={card}
            turns={turns}
            onRestart={handleRestart}
            onBackToRoundtable={seats.length > 0 ? () => setStage("roundtable") : undefined}
          />
        </div>
      )}

      <SourceDialog payload={sourceModal} onClose={() => setSourceModal(null)} />
    </div>
  );
}
