import type { DilemmaBreakdown, RoundtableSeat, RoundtableTurn } from "./types";

export interface ReverseQuestionOption {
  label: string;
  contextTag: string;
  replyPrompt: string;
}

export interface ReverseQuestionCardData {
  seatId: string;
  seatLabel: string;
  seatIndex: number;
  question: string;
  options: [ReverseQuestionOption, ReverseQuestionOption, ReverseQuestionOption];
}

function pickAskingSeat(
  seats: RoundtableSeat[],
  turns: RoundtableTurn[]
): { seat: RoundtableSeat; index: number } | null {
  if (seats.length === 0) return null;

  const spokenSeatIds = new Set(
    turns
      .filter((t) => t.speakerType === "seat" && t.seatId)
      .map((t) => t.seatId as string)
  );

  // Prefer a reality-check ("regret") seat that has already spoken so the cross-examination feels pointed & grounded
  const spokenRegretIdx = seats.findIndex(
    (s) => spokenSeatIds.has(s.seatId) && s.experiences[0]?.outcomeSentiment === "regret"
  );
  if (spokenRegretIdx >= 0) {
    return { seat: seats[spokenRegretIdx], index: spokenRegretIdx };
  }

  // Otherwise pick any regret seat on the table
  const anyRegretIdx = seats.findIndex(
    (s) => s.experiences[0]?.outcomeSentiment === "regret"
  );
  if (anyRegretIdx >= 0) {
    return { seat: seats[anyRegretIdx], index: anyRegretIdx };
  }

  // Fallback to the latest seat who spoke, or Seat 0
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    const turn = turns[i];
    if (turn.speakerType === "seat" && turn.seatId) {
      const idx = seats.findIndex((s) => s.seatId === turn.seatId);
      if (idx >= 0) return { seat: seats[idx], index: idx };
    }
  }

  return { seat: seats[0], index: 0 };
}

/**
 * Generates a dilemma-grounded "Reverse Cross-Examination" card where a seated Zhihu veteran
 * actively turns the table and asks the user 1 pointed reality-check question with 3 1-tap candid answers.
 * Breaks the passive "user asks -> AI lists pros/cons" pattern of static comparison tools.
 */
export function deriveReverseQuestion(
  breakdown: DilemmaBreakdown | null | undefined,
  seats: RoundtableSeat[],
  turns: RoundtableTurn[]
): ReverseQuestionCardData | null {
  if (!breakdown || seats.length === 0) return null;

  const spokenSeats = turns.filter((t) => t.speakerType === "seat");
  if (spokenSeats.length < 2) return null;

  // Hide once the user has already spoken or replied
  if (turns.some((t) => t.speakerType === "user")) return null;

  const picked = pickAskingSeat(seats, turns);
  if (!picked) return null;

  const corpus = `${breakdown.summary} ${breakdown.rawInput} ${breakdown.options.join(" ")} ${breakdown.keyFactors.join(" ")}`;
  const optA = (breakdown.options[0] || "方案 A").slice(0, 14);
  const optB = (breakdown.options[1] || "方案 B").slice(0, 14);
  const primaryFactor = (breakdown.keyFactors[0] || "最坏退路").slice(0, 12);

  if (breakdown.topicKind === "public_debate") {
    const c0 = breakdown.quickContextChips?.[0] || "一线落地与真实岗位体感";
    const c1 = breakdown.quickContextChips?.[1] || "3 年后的长期趋势与风险";
    const c2 = breakdown.quickContextChips?.[2] || "反方最扎心的质疑论据";
    return {
      seatId: picked.seat.seatId,
      seatLabel: picked.seat.label,
      seatIndex: picked.index,
      question: `各方观点都亮出来了，反问你一句：看「${breakdown.summary.slice(0, 20)}」这件事，站在你自己的位置上，你此刻最怕漏看哪一层？`,
      options: [
        {
          label: c0,
          contextTag: c0,
          replyPrompt: `说实话，我最关心「${c0}」——请结合原帖里的一线真实情况，直接告诉我最容易被忽略的真相。`,
        },
        {
          label: c1,
          contextTag: c1,
          replyPrompt: `我更在意「${c1}」——别只看眼前热闹，请各位基于原帖把中长期的代价和边界摊开讲。`,
        },
        {
          label: c2,
          contextTag: c2,
          replyPrompt: `我想听听「${c2}」——如果主流判断错了，最先踩坑的会是哪类人？`,
        },
      ],
    };
  }

  if (/(考研|二战|三战|考公|考编|上岸|应届)/.test(corpus)) {
    return {
      seatId: picked.seat.seatId,
      seatLabel: picked.seat.label,
      seatIndex: picked.index,
      question:
        "先别急着站队，我当面反问你一句实在的：如果真再赌一年，万一差几分落榜还失去应届身份，你的存款和家里能兜底多久？",
      options: [
        {
          label: "存款撑不到半年，全靠自己扛",
          contextTag: "存款紧张撑不到半年、需独自承担试错成本",
          replyPrompt:
            "摊个实话：我手里存款撑不到半年，基本只能靠自己扛。按我这个底牌，各位怎么看我该不该继续硬冲，还是先保现金流？",
        },
        {
          label: "家里能托底 1 年，但会施压",
          contextTag: "家里可托底 1 年但伴随家庭预期压力",
          replyPrompt:
            "家里愿意再托底一年，但同时也会盯着结果、催着求稳。带着这份家庭压力，各位觉得哪条路后劲更稳？",
        },
        {
          label: "其实我还没认真算过最坏退路",
          contextTag: "尚未算清失利后的保底退路",
          replyPrompt:
            "被你问住了，我其实一直只想着上岸，还没认真算过万一落榜的退路。请各位直接用亲历帮我算算最坏账。",
        },
      ],
    };
  }

  if (/(读博|直博|导师|博士|科研|延毕)/.test(corpus)) {
    return {
      seatId: picked.seat.seatId,
      seatLabel: picked.seat.label,
      seatIndex: picked.index,
      question:
        "读博最怕用“再等等”掩盖方向动摇——当面问你一句真话：你是真的对科研有热情，还是更怕现在直接去卷求职？",
      options: [
        {
          label: "确实怕现在求职不顺，想先缓冲",
          contextTag: "对直接求职有顾虑、倾向用深造做缓冲",
          replyPrompt:
            "说实话，我有一半是担心现在直接求职不够顺，想用深造当缓冲。如果抱着这种心态读博，过来人会怎么劝我？",
        },
        {
          label: "有科研兴趣，但最怕遇坑延毕",
          contextTag: "有科研兴趣、最担心导师风格与延毕风险",
          replyPrompt:
            "我对研究本身不排斥，但最怕遇到卡毕业的导师、耗掉四五年青春。各位觉得读前哪几个信号最致命？",
        },
        {
          label: "手头有保底退路，想赌更高上限",
          contextTag: "手头有保底选项、更看重长期职业上限",
          replyPrompt:
            "我手头其实有实习或就业退路，主要在权衡要不要为了长期上限博一把。请各位对比一下 3 年后的真实落差。",
        },
      ],
    };
  }

  if (/(深圳|一线|二线|回老家|省会|买房|租房|港硕|留学|30\s*万|香港)/.test(corpus)) {
    return {
      seatId: picked.seat.seatId,
      seatLabel: picked.seat.label,
      seatIndex: picked.index,
      question:
        "先别光看别人晒的账面数字，我当面反问你一句：未来 3 年里，下面这三条你到底最不能妥协哪一条？",
      options: [
        {
          label: "绝不能接受收入和机会腰斩",
          contextTag: "无法接受收入与岗位机会大幅缩水",
          replyPrompt:
            "说真话，我最不能接受收入和上升机会大幅缩水，哪怕累一点也愿意拼。按这条底线，各位怎么看两边的真实账？",
        },
        {
          label: "安家压力与生活松弛感更重要",
          contextTag: "优先考虑定居成本与生活松弛感",
          replyPrompt:
            "我更在意安家成本和日常喘口气的感觉，不想一直透支焦虑。按这个优先级，各位有没有踩过“以为轻松其实更卷”的坑？",
        },
        {
          label: "最怕掏空积蓄后没有回头路",
          contextTag: "担心一次性大额投入不可逆、无退路",
          replyPrompt:
            "我最怕一次性把家里或自己积蓄砸进去，结果回报不如预期还回不了头。请各位结合亲历聊聊怎么把试错成本压到最低？",
        },
      ],
    };
  }

  if (/(大厂|国企|辞职|裸辞|跳槽|副业|独立开发|内耗|失眠|35\s*岁|职场|裁员)/.test(corpus)) {
    return {
      seatId: picked.seat.seatId,
      seatLabel: picked.seat.label,
      seatIndex: picked.index,
      question:
        "听完两边的账，我反问你一句最实在的：如果接下来 6 个月突然断了稳定现金流，你的抗风险底线到底在哪？",
      options: [
        {
          label: "刚性开销大，断粮 2 个月就慌",
          contextTag: "刚性开销高、无法承受现金流中断",
          replyPrompt:
            "摊牌说：我房租和固定开销不小，现金流断两个月心态就会崩。在这个前提下，请各位直接告诉我哪条路最容易翻车？",
        },
        {
          label: "有半年以上缓冲，更怕温水煮青蛙",
          contextTag: "有半年以上存款缓冲、更怕丧失成长空间",
          replyPrompt:
            "我手头有半年以上的缓冲存款，反而更怕一直耗在没成长的地方温水煮青蛙。请各位帮我看看激进一点的真实代价。",
        },
        {
          label: "比起钱，现在身心快撑不住了",
          contextTag: "当前精力严重透支、优先保住身心状态",
          replyPrompt:
            "说实话，比起再多赚一点，我现在的状态和睡眠已经快扛不住了。请过来人聊聊，先止损换环境会不会留下后悔的坑？",
        },
      ],
    };
  }

  return {
    seatId: picked.seat.seatId,
    seatLabel: picked.seat.label,
    seatIndex: picked.index,
    question: `听完大家各自踩过的坑，我当面反问你一句：在「${optA}」和「${optB}」之间，你此刻最扛不住的到底是哪一种后果？`,
    options: [
      {
        label: `最怕选了「${optA}」后发现没退路`,
        contextTag: `最担心选择「${optA}」后试错成本不可逆`,
        replyPrompt: `说实话，我最怕选了「${optA}」后走不通又退不回来。请各位结合真实经历，直接说说这条路最隐蔽的止损点在哪？`,
      },
      {
        label: `最怕选了「${optB}」后几年后不甘心`,
        contextTag: `最担心选择「${optB}」后长期留遗憾`,
        replyPrompt: `我更怕为了眼前稳妥选了「${optB}」，过两三年回头看不甘心。请走过这条路的过来人说说真实后劲。`,
      },
      {
        label: `其实我对「${primaryFactor}」还没摸清底`,
        contextTag: `对「${primaryFactor}」的关键信息尚未核实清楚`,
        replyPrompt: `被问到点子上了，我其实对「${primaryFactor}」还停留在想象阶段。请各位帮我拆一拆这个环节最真实的坑。`,
      },
    ],
  };
}
