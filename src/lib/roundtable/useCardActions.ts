"use client";

import type { MutableRefObject } from "react";
import { toast } from "@/components/ToastHost";
import { buildListeningMirror } from "./bias-mirror";
import {
  appendReturnCheckIn,
  buildCardWithReturnCheckIn,
  deleteSavedRoundtable,
  restoreSavedRoundtable,
  saveRoundtableCard,
  updateSavedCardActionsById,
} from "./history";
import type { DecisionCard, UserLeaningSnapshot } from "./types";
import { buildCompactAuthBody } from "./useRoundtableStream";
import {
  createTimedFetchSignal,
  isTimeoutAbortError,
  type UseSessionStoreReturn,
} from "./useSessionStore";

const CARD_TIMEOUT_MS = 30_000;

export interface UseCardActionsDeps {
  store: UseSessionStoreReturn;
  voiceStopRef: MutableRefObject<() => void>;
  spokenSeatIds: ReadonlySet<string>;
  onAnalyzeTopic: (
    inputOverride?: string,
    starterId?: string,
    explicitQuestionUrl?: string,
    preferredTopicKind?: "personal_choice" | "public_debate"
  ) => Promise<void>;
}

export function useCardActions({
  store,
  voiceStopRef,
  spokenSeatIds,
  onAnalyzeTopic,
}: UseCardActionsDeps) {
  const {
    state,
    dispatch,
    refs,
    savedHistory,
    isBusy,
    activePresetAuthId,
    beginNewSessionEpoch,
    clearSessionWithVersion,
    setCardAbort,
    clearCardAbortIf,
    handleRestart,
    handleEditDilemma,
    setStage,
  } = store;

  const {
    stage,
    breakdown,
    seats,
    seatSignature,
    serverSessionId,
    sources,
    turns,
    resonatedMap,
    includeZhida,
    leaning,
    card,
    isCardDrafting,
    activeSavedRecordId,
    testedShocks,
  } = state;

  const handleGenerateCard = async () => {
    if (!breakdown || isBusy) return;
    const epoch = refs.sessionEpochRef.current;
    const controller = new AbortController();
    setCardAbort(controller);

    voiceStopRef.current();

    const resonatedPoints = Object.values(resonatedMap);
    const baseLeaningHistory = leaning?.history?.length
      ? leaning.history.filter((m) => m.label !== "散会")
      : leaning
        ? [{ label: "开桌前", value: leaning.initialValue }]
        : [];
    const finalLeaning: UserLeaningSnapshot | undefined = leaning
      ? {
          ...leaning,
          history: [...baseLeaningHistory, { label: "散会", value: leaning.currentValue }],
        }
      : undefined;

    const listeningMirror = buildListeningMirror({
      seats,
      turns,
      resonatedMap,
      leaning: finalLeaning,
      topicKind: breakdown.topicKind,
    });

    const draftCard: DecisionCard = {
      dilemmaTitle: breakdown.summary,
      topicKind: breakdown.topicKind,
      topFactors: breakdown.keyFactors,
      optionFits: [],
      commonPitfalls: [],
      hostNote: "",
      sources,
      leaning: finalLeaning,
      resonatedPoints: resonatedPoints.length > 0 ? resonatedPoints : undefined,
      listeningMirror,
      participatingSeatCount: spokenSeatIds.size,
      totalSeatCount: seats.length,
      ...(testedShocks.length > 0 ? { testedShocks } : {}),
      generatedAt: new Date().toISOString(),
    };

    dispatch({ type: "START_CARD_DRAFTING", draftCard });

    const timed = createTimedFetchSignal(controller, CARD_TIMEOUT_MS);
    try {
      const sendCardRequest = (forceStatelessHmac: boolean) =>
        fetch("/api/roundtable/card", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            breakdown,
            ...buildCompactAuthBody(
              {
                presetId: activePresetAuthId,
                sessionId: serverSessionId,
                seats,
                seatSignature,
              },
              forceStatelessHmac
            ),
            history: turns,
            includeZhida,
            leaning: finalLeaning,
            resonatedPoints,
            ...(testedShocks.length > 0 ? { testedShocks } : {}),
            userContext: refs.userContextRef.current.trim() || undefined,
          }),
          signal: timed.signal,
        });

      let resp = await sendCardRequest(false);
      let data = await resp.json().catch(() => ({}));
      if (
        resp.status === 403 &&
        data?.code === "SESSION_EXPIRED" &&
        !activePresetAuthId &&
        serverSessionId &&
        seatSignature &&
        seats.length > 0
      ) {
        dispatch({ type: "PATCH", patch: { serverSessionId: undefined } });
        resp = await sendCardRequest(true);
        data = await resp.json().catch(() => ({}));
      } else if (resp.status === 403 && data?.code === "SESSION_EXPIRED") {
        dispatch({ type: "PATCH", patch: { serverSessionId: undefined } });
      }
      timed.cleanup();

      if (epoch !== refs.sessionEpochRef.current || controller.signal.aborted) return;
      if (!resp.ok) {
        if (data.safety && data.safety.safe === false) {
          dispatch({
            type: "PATCH",
            patch: {
              safetyBlock: data.safety,
              loadingText: null,
              isCardDrafting: false,
              card: null,
              stage: "roundtable",
            },
          });
          return;
        }
        throw new Error(data.error || "决策卡生成失败");
      }
      const generated = data.card as DecisionCard;
      const cardWithMirror: DecisionCard = {
        ...generated,
        listeningMirror,
        ...(testedShocks.length > 0 ? { testedShocks } : {}),
      };
      const savedEntry = saveRoundtableCard({
        card: cardWithMirror,
        options: breakdown.options,
        seatCount: seats.length,
      });
      if (!savedEntry) {
        toast.warning("决策卡已生成，但本地存储已满，未能自动归档");
      }
      clearSessionWithVersion();
      dispatch({
        type: "CARD_READY",
        card: cardWithMirror,
        savedRecordId: savedEntry?.id ?? null,
      });
    } catch (err) {
      timed.cleanup();
      const didTimeout = isTimeoutAbortError(err, timed.isTimedOut());
      if (
        (!didTimeout && err instanceof DOMException && err.name === "AbortError") ||
        epoch !== refs.sessionEpochRef.current
      ) {
        return;
      }
      const errMsg = didTimeout
        ? "决策卡提炼超时（30秒），已为你保留圆桌记录，请点击重试"
        : err instanceof Error
          ? err.message
          : "决策卡生成失败";
      toast.error(errMsg);
      dispatch({ type: "CARD_DRAFT_FAILED", error: errMsg });
    } finally {
      timed.cleanup();
      clearCardAbortIf(controller);
    }
  };

  const handleBackToRoundtable = () => {
    setCardAbort(null);
    dispatch({
      type: "PATCH",
      patch: {
        isCardDrafting: false,
        ...(isCardDrafting ? { card: null } : {}),
        stage: "roundtable",
      },
    });
  };

  const handleOpenSavedCard = (savedCard: DecisionCard, recordId?: string) => {
    beginNewSessionEpoch();
    const resolvedId =
      recordId ??
      savedHistory.find((h) => h.card.generatedAt === savedCard.generatedAt)?.id ??
      null;
    dispatch({
      type: "OPEN_SAVED_CARD",
      card: savedCard,
      savedRecordId: resolvedId,
    });
  };

  const handleToggleCardAction = (indices: number[]) => {
    if (!card || !activeSavedRecordId) return;
    if (!updateSavedCardActionsById(activeSavedRecordId, indices)) {
      toast.error("行动进度未保存，请检查浏览器存储空间");
    }
  };

  const handleRecordReturnCheckIn = (val: number) => {
    if (!card || !card.leaning) return;
    if (activeSavedRecordId) {
      const persisted = appendReturnCheckIn(activeSavedRecordId, val);
      if (persisted) {
        dispatch({ type: "PATCH", patch: { card: persisted } });
        toast.success("复盘倾向已记录，心路曲线已更新");
      } else {
        dispatch({ type: "PATCH", patch: { card: buildCardWithReturnCheckIn(card, val) } });
        toast.error("本地存储空间不足，未能保存复盘记录");
      }
    } else {
      dispatch({ type: "PATCH", patch: { card: buildCardWithReturnCheckIn(card, val) } });
      toast.success("复盘倾向已记录，心路曲线已更新");
    }
  };

  const handleDeleteSavedRoundtable = (id: string) => {
    const removed = savedHistory.find((item) => item.id === id);
    if (!removed || !deleteSavedRoundtable(id)) {
      toast.error("未能删除该圆桌档案，请刷新后重试");
      return;
    }
    toast.success("已删除该圆桌档案", {
      action: {
        label: "撤销",
        onClick: () => {
          if (restoreSavedRoundtable(removed)) {
            toast.success("已恢复该圆桌档案");
          } else {
            toast.error("未能恢复该圆桌档案，请检查档案数量和存储空间");
          }
        },
      },
    });
  };

  const handleCheckInSavedCard = (id: string, value: number) => {
    const updated = appendReturnCheckIn(id, value);
    if (updated) {
      toast.success("复盘倾向已记录，心路曲线已更新");
    } else {
      toast.error("本地存储空间不足，未能保存复盘记录");
    }
    return updated;
  };

  const handleReopenTopic = (title: string) => {
    const topicKind = card?.topicKind;
    handleRestart();
    void onAnalyzeTopic(title, undefined, undefined, topicKind);
  };

  const handleStepClick = (key: "input" | "roundtable" | "card") => {
    if (key === "input") {
      if (stage === "card") handleRestart();
      else handleEditDilemma();
    } else if (key === "roundtable" && stage === "card") {
      handleBackToRoundtable();
    } else {
      setStage(key);
    }
  };

  const initialCompletedActions = card
    ? ((activeSavedRecordId
        ? savedHistory.find((h) => h.id === activeSavedRecordId)?.completedActionIndices
        : undefined) ??
      savedHistory.find((h) => h.card.generatedAt === card.generatedAt)?.completedActionIndices ??
      savedHistory.find((h) => h.dilemmaTitle === card.dilemmaTitle)?.completedActionIndices ??
      [])
    : [];

  return {
    initialCompletedActions,
    handleGenerateCard,
    handleBackToRoundtable,
    handleOpenSavedCard,
    handleToggleCardAction,
    handleRecordReturnCheckIn,
    handleDeleteSavedRoundtable,
    handleCheckInSavedCard,
    handleReopenTopic,
    handleStepClick,
  };
}
