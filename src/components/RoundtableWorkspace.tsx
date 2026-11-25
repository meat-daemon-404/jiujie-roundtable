"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { STARTER_DILEMMAS } from "@/lib/roundtable/presets";
import type { RoundtableStreamEvent } from "@/lib/roundtable/pipeline";
import type {
  DecisionCard,
  DilemmaBreakdown,
  RoundtableSeat,
  RoundtableTurn,
  SafetyCheckResult,
  SourceReference,
} from "@/lib/roundtable/types";
import { DecisionCardView } from "./DecisionCardView";
import { KanshanHost, type KanshanMood } from "./KanshanHost";
import { SourceDialog } from "./SourceDialog";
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

const SEAT_THEMES = [
  {
    card: "border-sky-200/90 bg-gradient-to-br from-sky-50/90 to-white text-sky-950",
    ring: "ring-2 ring-sky-500 shadow-md shadow-sky-100",
    dot: "bg-sky-500",
  },
  {
    card: "border-amber-200/90 bg-gradient-to-br from-amber-50/90 to-white text-amber-950",
    ring: "ring-2 ring-amber-500 shadow-md shadow-amber-100",
    dot: "bg-amber-500",
  },
  {
    card: "border-emerald-200/90 bg-gradient-to-br from-emerald-50/90 to-white text-emerald-950",
    ring: "ring-2 ring-emerald-500 shadow-md shadow-emerald-100",
    dot: "bg-emerald-500",
  },
  {
    card: "border-violet-200/90 bg-gradient-to-br from-violet-50/90 to-white text-violet-950",
    ring: "ring-2 ring-violet-500 shadow-md shadow-violet-100",
    dot: "bg-violet-500",
  },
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
  const [speakingSeatId, setSpeakingSeatId] = useState<string | null>(null);
  const [roundIndex, setRoundIndex] = useState(0);
  const [userFollowUp, setUserFollowUp] = useState("");
  const [targetSeatId, setTargetSeatId] = useState<string>("");
  const [includeZhida, setIncludeZhida] = useState(false);
  const [card, setCard] = useState<DecisionCard | null>(null);
  const [activeSource, setActiveSource] = useState<SourceReference | null>(null);
  const [hotDilemmas, setHotDilemmas] = useState<HotDilemma[]>([]);
  const [loadingText, setLoadingText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const userTurnSeqRef = useRef(0);

  const sourceMap = useMemo(
    () => new Map(sources.map((s) => [s.sourceId, s])),
    [sources]
  );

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

  const kanshanMessage = useMemo(() => {
    if (loadingText) return loadingText;
    if (streamingTurnId) {
      if (speakingSeatId) {
        const seat = seats.find((s) => s.seatId === speakingSeatId);
        return `正在听「${seat?.label ?? "过来人"}」结合知乎亲历发言…`;
      }
      return "刘看山正在梳理本轮分歧点…";
    }
    if (stage === "input") {
      return "你好呀，我是刘看山。把你正在反复权衡的纠结告诉我，我去知乎把走过不同路的“过来人”请到一张桌前陪你聊。";
    }
    if (stage === "breakdown") {
      return "我帮你把纠结里的关键选项和顾虑理出来了。你可以补充一句自己的真实处境，或者直接让我去知乎召集过来人。";
    }
    if (stage === "roundtable") {
      return "过来人都落座啦！点击任意一句里的 [来源] 可以核对知乎原帖，也可以随时插话，或点名追问其中某一位。";
    }
    return "这桌讨论帮你整理成了一张个人决策卡。最终的决定权永远在你自己手里，祝你走得踏实。";
  }, [loadingText, streamingTurnId, speakingSeatId, seats, stage]);

  const consumeTurnStream = async (
    payload: {
      breakdown: DilemmaBreakdown;
      seats: RoundtableSeat[];
      history: RoundtableTurn[];
      userMessage?: string;
      targetSeatId?: string;
      roundIndex: number;
    },
    baseTurns: RoundtableTurn[]
  ) => {
    const resp = await fetch("/api/roundtable/turn", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({ ...payload, stream: true }),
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
            setSpeakingSeatId(null);
          } else if (event.type === "error") {
            throw new Error(event.message);
          }
        }
      }
    } finally {
      reader.releaseLock();
      setStreamingTurnId(null);
      setSpeakingSeatId(null);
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
    setLoadingText("正在拆解你的纠结和关键权衡因素…");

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

      setBreakdown(data.breakdown);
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
        ? "正在加载该热门话题的真实知乎原帖包…"
        : "正在实时检索知乎真实回答，筛选不同选择与结局的过来人…"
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
              : "你（插话）",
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
    setLoadingText("刘看山正在为你汇总过来人的避坑提醒和个人决策卡…");

    try {
      const resp = await fetch("/api/roundtable/card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          breakdown,
          seats,
          history: turns,
          includeZhida,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "决策卡生成失败");
      setCard(data.card);
      setStage("card");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "决策卡生成失败");
    } finally {
      setLoadingText(null);
    }
  };

  const handleRestart = () => {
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
    setSpeakingSeatId(null);
    setRoundIndex(0);
    setTargetSeatId("");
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
          onClick={() => setActiveSource(src)}
          className="mx-1 inline-flex items-center rounded-md bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-800 transition hover:bg-sky-200"
        >
          来源 · {src.voteUpCount}赞
        </button>
      );
    });
  };

  const modeLabel =
    runtimeMode === "live_llm"
      ? "知乎实时检索 + DeepSeek 编排"
      : runtimeMode === "preset_instant"
        ? "知乎真实原帖预置包 · 秒开"
        : runtimeMode === "live_heuristic"
          ? "知乎实时检索"
          : "预置真实示例降级";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              纠结圆桌
            </h1>
            <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700">
              知乎黑客松 S3 · 陪伴与交互
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            让知乎上真正走过每条路的“过来人”围坐一桌，陪你把纠结想透
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ZhihuAuthBadge />
          {stage !== "input" && (
            <button
              type="button"
              onClick={handleRestart}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              ← 重新开始
            </button>
          )}
        </div>
      </header>

      {/* Kanshan dynamic host banner */}
      <KanshanHost mood={kanshanMood} message={kanshanMessage} compact={stage === "roundtable"} />

      {/* Error or Safety guidance */}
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

      {/* Stage 1: Input */}
      {stage === "input" && (
        <section className="space-y-6">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <label htmlFor="dilemma-input" className="block text-sm font-semibold text-slate-800">
              说说你最近最纠结的一个决定
            </label>
            <textarea
              id="dilemma-input"
              rows={4}
              value={rawInput}
              onChange={(e) => {
                setRawInput(e.target.value);
                setSelectedStarterId(undefined);
              }}
              placeholder="例如：双非计算机大三，纠结考研还是直接找工作，家里希望我考公，目前有一段实习…"
              className="mt-3 w-full resize-none rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-900 outline-none focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-100"
            />
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-400">
                所有席位观点严格校验出处，支持点击 [来源] 直达知乎原帖
              </span>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleAnalyze()}
                className="rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-50"
              >
                {loadingText ? "拆解中…" : "帮我拆解纠结 →"}
              </button>
            </div>
          </div>

          {/* Starter presets */}
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              或者点一个高频纠结直接开桌（已内置真实知乎原帖包 · 秒开）
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {STARTER_DILEMMAS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleAnalyze(item.prompt, item.id)}
                  className="group rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-sky-300 hover:shadow-sm"
                >
                  <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 group-hover:bg-sky-50 group-hover:text-sky-700">
                    {item.tag}
                  </span>
                  <p className="mt-2 text-sm font-semibold text-slate-900">{item.title}</p>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500">{item.prompt}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Live Zhihu hot list dilemmas */}
          {hotDilemmas.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                今日知乎热榜 · 大家正在热议的选择
              </h2>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {hotDilemmas.map((h) => (
                  <button
                    key={h.url}
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      handleAnalyze(`看到知乎热榜在讨论“${h.title}”，我很纠结该怎么选？`)
                    }
                    className="rounded-xl border border-sky-100 bg-sky-50/40 px-4 py-3 text-left text-xs font-medium text-slate-700 transition hover:border-sky-300 hover:bg-sky-50"
                  >
                    🔥 {h.title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Stage 2: Breakdown & optional follow-up */}
      {stage === "breakdown" && breakdown && (
        <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <div>
            <span className="text-xs font-semibold text-sky-600">纠结拆解</span>
            <h2 className="mt-1 text-lg font-bold text-slate-900">{breakdown.summary}</h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl bg-slate-50 p-4">
              <p className="text-xs font-semibold text-slate-500">备选路径</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {breakdown.options.map((opt) => (
                  <span
                    key={opt}
                    className="rounded-lg bg-white px-3 py-1 text-xs font-medium text-slate-800 shadow-xs"
                  >
                    {opt}
                  </span>
                ))}
              </div>
            </div>
            <div className="rounded-2xl bg-slate-50 p-4">
              <p className="text-xs font-semibold text-slate-500">核心考量维度</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {breakdown.keyFactors.map((f) => (
                  <span
                    key={f}
                    className="rounded-lg bg-sky-50 px-3 py-1 text-xs font-medium text-sky-800"
                  >
                    {f}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-sky-100 bg-sky-50/50 p-4">
            <p className="text-xs font-semibold text-sky-900">刘看山想多了解 1–2 点（可选）：</p>
            <ul className="mt-2 space-y-1 text-sm text-slate-700">
              {breakdown.followUpQuestions.map((q) => (
                <li key={q}>• {q}</li>
              ))}
            </ul>
            <input
              type="text"
              value={followUpNote}
              onChange={(e) => setFollowUpNote(e.target.value)}
              placeholder="补充你的真实顾虑（比如存款、家人态度），也可以直接留空开桌…"
              className="mt-3 w-full rounded-xl border border-sky-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-sky-400"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-400">
              将检索知乎词条：{breakdown.searchQueries.join(" / ")}
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedStarterId && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleConvene(true)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  重新实时搜知乎
                </button>
              )}
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleConvene(false)}
                className="rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {loadingText ? "正在召集…" : "召集知乎过来人入座 →"}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Stage 3: Live Roundtable */}
      {stage === "roundtable" && (
        <section className="space-y-5">
          {degradedReason && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              ⚠️ {degradedReason}
            </div>
          )}

          {/* Visual Roundtable Stage */}
          <div className="rounded-3xl border border-slate-200/80 bg-white/80 p-4 shadow-sm backdrop-blur sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                本场圆桌席位（共 {seats.length} 席 · 点击可点名追问）
              </h2>
              {runtimeMode && (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                  {modeLabel}
                </span>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {seats.map((seat, i) => {
                const theme = SEAT_THEMES[i % SEAT_THEMES.length];
                const selected = targetSeatId === seat.seatId;
                const isSpeaking = speakingSeatId === seat.seatId;
                const firstSrc = seat.experiences[0]?.source;
                return (
                  <div
                    key={seat.seatId}
                    className={`rounded-2xl border p-4 transition-all ${theme.card} ${
                      isSpeaking || selected ? theme.ring : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${theme.dot} ${
                              isSpeaking ? "animate-ping" : ""
                            }`}
                          />
                          <span className="truncate text-sm font-bold">{seat.label}</span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <span className="rounded-md bg-white/85 px-2 py-0.5 text-[11px] font-medium">
                            {seat.stanceTag}
                          </span>
                          <span className="rounded-md bg-white/85 px-2 py-0.5 text-[11px] font-medium">
                            {seat.outcomeTag}
                          </span>
                          {isSpeaking && (
                            <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-white">
                              发言中…
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setTargetSeatId((prev) => (prev === seat.seatId ? "" : seat.seatId))
                        }
                        className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                          selected
                            ? "bg-sky-600 text-white"
                            : "bg-white/90 text-slate-700 hover:bg-white"
                        }`}
                      >
                        {selected ? "已点名 ✓" : "点名追问"}
                      </button>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed opacity-85">{seat.personaSummary}</p>
                    {firstSrc && (
                      <button
                        type="button"
                        onClick={() => setActiveSource(firstSrc)}
                        className="mt-2.5 inline-flex items-center text-[11px] underline decoration-current/40 hover:opacity-80"
                      >
                        原帖：{firstSrc.authorName}（{firstSrc.voteUpCount} 赞）↗
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live streaming conversation transcript */}
          <div
            aria-live="polite"
            className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            {turns.map((turn) => {
              const isStreamingThis = streamingTurnId === turn.turnId;
              return (
                <article
                  key={turn.turnId}
                  className={`rounded-2xl p-4 text-sm leading-relaxed transition ${
                    turn.speakerType === "user"
                      ? "ml-6 bg-sky-600 text-white sm:ml-10"
                      : turn.downgradedToSpeculation
                        ? "border border-dashed border-amber-300 bg-amber-50/70 text-slate-700"
                        : turn.speakerType === "host"
                          ? "border border-sky-100 bg-sky-50/70 text-slate-800"
                          : "border border-slate-100 bg-slate-50/90 text-slate-800"
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-2 text-xs font-semibold opacity-80">
                    <span>{turn.speakerName}</span>
                    {turn.downgradedToSpeculation && (
                      <span className="rounded bg-amber-200/80 px-1.5 py-0.5 text-[10px] text-amber-900">
                        无直接出处 · 已降级提示
                      </span>
                    )}
                    {isStreamingThis && (
                      <span className="text-[11px] font-normal text-sky-600">实时输出中…</span>
                    )}
                  </div>
                  <p className="whitespace-pre-wrap">
                    {renderTurnContent(turn.content)}
                    {isStreamingThis && (
                      <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-sky-500 align-middle" />
                    )}
                  </p>
                </article>
              );
            })}
            <div ref={transcriptEndRef} />
          </div>

          {/* Interactive follow-up bar */}
          <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex flex-wrap gap-1.5">
              {QUICK_FOLLOWUPS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleNextTurn(q)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-600 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800 disabled:opacity-40"
                >
                  💬 {q}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <input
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
                    ? `向「${seats.find((s) => s.seatId === targetSeatId)?.label}」追问一个具体问题…`
                    : "随时插话，比如：如果我存款不够怎么办？"
                }
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm outline-none focus:border-sky-400 focus:bg-white"
              />
              <button
                type="button"
                disabled={isBusy || !userFollowUp.trim()}
                onClick={() => handleNextTurn()}
                className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-40"
              >
                发送追问
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleNextTurn("")}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                继续碰撞
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={includeZhida}
                  onChange={(e) => setIncludeZhida(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600"
                />
                附带「知乎直答」理性补充视角（消耗 1 次直答额度）
              </label>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleGenerateCard}
                className="rounded-xl bg-sky-600 px-5 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                听够了，生成我的决策卡 →
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Stage 4: Decision Card */}
      {stage === "card" && card && (
        <DecisionCardView card={card} onRestart={handleRestart} />
      )}

      <SourceDialog source={activeSource} onClose={() => setActiveSource(null)} />
    </div>
  );
}
