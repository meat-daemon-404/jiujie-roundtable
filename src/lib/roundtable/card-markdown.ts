import { CITATION_ID, CITATION_SPLIT } from "./constants";
import { buildDecisionReviewIcs } from "./ics";
import type { DecisionCard, RoundtableTurn } from "./types";

function formatTurnContentForMarkdown(
  content: string,
  sourceMap: Map<string, DecisionCard["sources"][number]>
): string {
  const resolved = content
    .split(CITATION_SPLIT)
    .map((part) => {
      const match = part.match(CITATION_ID);
      if (!match) return part;
      const src = sourceMap.get(match[1]);
      return src ? `[来源 · ${src.authorName}](${src.url})` : "";
    })
    .join("")
    .trim();
  return resolved.replace(/\r?\n/g, "\n  ");
}

export function isPartialSeatConsensus(card: DecisionCard): boolean {
  return Boolean(
    card.participatingSeatCount &&
      card.totalSeatCount &&
      card.participatingSeatCount < card.totalSeatCount
  );
}

export function buildMinutesMarkdown(
  card: DecisionCard,
  turns: RoundtableTurn[] = [],
  completedActionIndices: number[] = []
): string {
  const completedSet = new Set(completedActionIndices);
  const isDebate = card.topicKind === "public_debate";
  const lines: string[] = [
    isDebate ? `# 纠结圆桌 · 多方观点复盘卡` : `# 纠结圆桌 · 个人决策纪要`,
    ``,
    `> 议题：**${card.dilemmaTitle}**`,
    `> 生成时间：${new Date(card.generatedAt).toLocaleString("zh-CN")}`,
    ...(card.listeningMirror
      ? [`> 🪞 本场倾听镜像：${card.listeningMirror.headline}（${card.listeningMirror.note}）`]
      : []),
    ``,
  ];

  if (card.leaningShiftSummary || card.leaning?.history?.length) {
    lines.push(isDebate ? `## 观点认同度演化轨迹` : `## 内心倾向轨迹`, ``);
    if (card.leaningShiftSummary) {
      lines.push(`- ${card.leaningShiftSummary}`);
    }
    if (card.leaning?.history && card.leaning.history.length >= 2) {
      const chain = card.leaning.history.map((m) => `${m.label} ${m.value}%`).join(" → ");
      lines.push(isDebate ? `- 倾向节点：${chain}` : `- 心路节点：${chain}`);
    }
    lines.push(``);
  }

  if (card.testedShocks?.length) {
    lines.push(
      `## 💥 现实变数压力测试实录`,
      ``,
      ...card.testedShocks.map((s) => {
        const summary = s.reactions.map((r) => `${r.seatLabel}：${r.badge}`).join("；");
        return `- **「${s.title}」** — ${summary || "已完成原帖边界推演"}`;
      }),
      ``
    );
  }

  if (card.consensusPoints?.length || card.coreDivergence) {
    const partialConsensus = isPartialSeatConsensus(card);
    const fullSeatLabel =
      card.totalSeatCount && card.totalSeatCount < 4 ? `${card.totalSeatCount} 席` : "四席";
    const consensusHeading = partialConsensus
      ? `## 已发言 ${card.participatingSeatCount} 席共识与核心分歧本质`
      : `## ${fullSeatLabel}共识底线与核心分歧本质`;
    const consensusBulletLabel = partialConsensus
      ? `已发言 ${card.participatingSeatCount} 席共识`
      : `${fullSeatLabel}共识`;

    lines.push(consensusHeading, ``);
    if (card.consensusPoints?.length) {
      lines.push(...card.consensusPoints.map((c) => `- **${consensusBulletLabel}**：${c}`));
    }
    if (card.coreDivergence) {
      lines.push(`- **分歧本质**：${card.coreDivergence}`);
    }
    lines.push(``);
  }

  lines.push(
    isDebate ? `## 一、最核心的争论焦点` : `## 一、最关键的考量维度`,
    ``,
    ...card.topFactors.map((f, i) => `${i + 1}. ${f}`),
    ``,
    isDebate ? `## 二、各方立场的核心判断与前提` : `## 二、每条路分别适合什么样的人`,
    ``,
    ...card.optionFits.map((o) => `- **${o.option}**：${o.bestFor}`),
    ``,
    isDebate ? `## 三、讨论常见误区` : `## 三、知乎过来人最常提到的 3 个坑`,
    ``,
    ...card.commonPitfalls.map((p, i) => `${i + 1}. ${p}`),
    ``
  );

  if (card.zhidaPerspective) {
    lines.push(`## 知乎直答 · 理性补充视角`, ``, card.zhidaPerspective, ``);
  }

  if (card.futureLetters?.length) {
    lines.push(
      isDebate
        ? `## 一线亲历者核心观点 · 原帖实录`
        : `## 过来人时间胶囊 · 回望提醒（基于本场知乎原帖实录）`,
      ``,
      ...card.futureLetters.flatMap((l) => [
        `### ${l.title}（依据：${l.groundedSeatLabel}${l.sourceAuthor ? ` · ${l.sourceAuthor}` : ""}）`,
        ``,
        ...(l.verbatimQuote ? [`> 知乎原话摘录：“${l.verbatimQuote}”`, ``] : []),
        l.letter,
        ``,
      ])
    );
  }

  if (card.resonatedPoints?.length) {
    lines.push(
      isDebate ? `## 最具启发的一线亲历者原话` : `## 最戳中你的过来人原话`,
      ``,
      ...card.resonatedPoints.map((r) => `- **${r.speakerName}**：${r.excerpt}`),
      ``
    );
  }

  if (card.unverifiedGaps?.length) {
    lines.push(
      isDebate
        ? `## 公开讨论尚待验证的盲区（诚实边界）`
        : `## 仍待你亲自核实的盲区（诚实边界）`,
      ``,
      ...card.unverifiedGaps.map((g) => `- ${g}`),
      ``
    );
  }

  if (card.nextStepActions?.length) {
    lines.push(
      isDebate ? `## 一手信源核查与延伸观察` : `## 今晚 15 分钟最小验证行动`,
      ``,
      ...card.nextStepActions.map((a, idx) => `- [${completedSet.has(idx) ? "x" : " "}] ${a}`),
      ``
    );
  }

  lines.push(`## 刘看山对你说`, ``, `> ${card.hostNote}`, ``);

  const sourceMap = new Map(card.sources.map((s) => [s.sourceId, s]));

  if (turns.length > 0) {
    lines.push(
      `## 本场圆桌实录`,
      ``,
      ...turns.map(
        (t) => `- **${t.speakerName}**：${formatTurnContentForMarkdown(t.content, sourceMap)}`
      ),
      ``
    );
  }

  lines.push(
    `## 溯源知乎原帖（共 ${card.sources.length} 篇）`,
    ``,
    ...card.sources.map((s) => {
      const voteTag =
        s.voteUpCount > 0
          ? s.origin === "direct_question"
            ? `原问题直连 · ${s.voteUpCount} 赞`
            : `${s.voteUpCount} 赞`
          : s.origin === "direct_question"
            ? "原问题回答"
            : "知乎原帖";
      const yearTag = s.mentionedYear ? ` · ${s.mentionedYear} 年` : "";
      return `- [《${s.title}》](${s.url}) — ${s.authorName}（${voteTag}${yearTag}）`;
    }),
    ``
  );

  if (card.relatedQuestions?.length) {
    lines.push(
      `## 知乎延伸讨论`,
      ``,
      ...card.relatedQuestions.map((q) => `- [${q.title}](${q.url})`),
      ``
    );
  }

  return lines.join("\n");
}

export function downloadMinutesMarkdown(
  card: DecisionCard,
  turns: RoundtableTurn[] = [],
  completedActionIndices: number[] = []
) {
  const md = buildMinutesMarkdown(card, turns, completedActionIndices);
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download =
    card.topicKind === "public_debate"
      ? `纠结圆桌-观点复盘纪要-${Date.now()}.md`
      : `纠结圆桌-会议纪要-${Date.now()}.md`;
  link.href = url;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadReviewIcs(card: DecisionCard) {
  const ics = buildDecisionReviewIcs(card, { daysAhead: 7 });
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = `纠结圆桌-7日复盘提醒.ics`;
  link.href = url;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
