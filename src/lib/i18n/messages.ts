export type Locale = "zh" | "en";

export const MESSAGES: Record<
  Locale,
  {
    brand: string;
    trackBadge: string;
    tagline: string;
    switchDilemma: string;
    steps: [string, string, string, string];
    heroPill: string;
    heroTitle1: string;
    heroTitle2: string;
    inputLabel: string;
    inputPlaceholder: string;
    shortcutHint: string;
    analyzeCta: string;
    analyzingCta: string;
    archiveTitle: string;
    startersTitle: string;
    instantJoin: string;
    viewAgenda: string;
    hotListTitle: string;
    allCategories: string;
    agendaTitle: string;
    agendaWaiting: string;
    agendaOptions: string;
    agendaFactors: string;
    agendaLeaning: string;
    agendaFollowup: string;
    agendaFollowupPlaceholder: string;
    reSearchZhihu: string;
    ringBellCta: string;
    minutesTitle: string;
    minutesSub: string;
    interruptBtn: string;
    roundLabel: (n: number) => string;
    resonateBtn: string;
    resonatedBtn: string;
    clashBtn: string;
    nextRoundBtn: string;
    includeZhida: string;
    generateCardBtn: string;
    speakBtn: string;
    speakPlaceholder: string;
    cancelTarget: string;
    targetingPrefix: string;
    previewTitle: string;
    previewBadge: string;
    yourSeatBadge: string;
    seatStageTitle: (n: number) => string;
    positiveTag: string;
    mixedTag: string;
    regretTag: string;
    hostRole: string;
    leaningLabel: string;
    leaningNeutral: string;
    leaningToward: (opt: string) => string;
    cardBadge: string;
    savePng: string;
    exportMd: string;
    copyIdea: string;
    copiedIdea: string;
    backToTable: string;
    newDilemma: string;
    leaningTrajectory: string;
    resonatedSectionTitle: string;
    pitfallsTitle: string;
    zhidaTitle: string;
    hostNoteTitle: string;
    sourcesTitle: (n: number) => string;
    relatedTitle: string;
    disclaimer: string;
    zhihuUrlHint: string;
    zhihuUrlDetected: string;
    bestMatchBadge: (score: number) => string;
    voiceModeOn: string;
    voiceModeOff: string;
    readAloud: string;
    stopReading: string;
    nextStepTitle: string;
    exportIcs: string;
    normalFollowUpTab: string;
    stressTestTab: string;
    chairActionCall: string;
    chairActionCalled: string;
    userSeatTitle: string;
    userSeatIdle: string;
    topicBadge: string;
  }
> = {
  zh: {
    brand: "纠结圆桌",
    trackBadge: "知乎黑客松 S3 · 陪伴与交互",
    tagline: "不是冷冰冰的 AI 摘要，而是请知乎上走过每条路的“过来人”围坐一桌陪你聊",
    switchDilemma: "← 换个纠结",
    steps: ["抛出纠结", "议程确认", "圆桌交锋", "个人决策卡"],
    heroPill: "知乎开放能力实时召集 · 每句可溯源原帖",
    heroTitle1: "把你的纠结放到圆桌中央，",
    heroTitle2: "听 4 位过来人当面聊",
    inputLabel: "抛出你最近反复权衡的选择",
    inputPlaceholder:
      "例如：双非计算机大三，纠结考研还是直接找工作… 或者直接粘贴任意知乎问题链接（zhihu.com/question/…）一键开桌！",
    shortcutHint: "按快捷键可快速提交",
    analyzeCta: "拟定圆桌议程 →",
    analyzingCta: "正在准备议程…",
    archiveTitle: "我的圆桌档案",
    startersTitle: "一键入座 · 8 场高频人生圆桌（内置真实知乎原帖包 · 0 等待开桌）",
    instantJoin: "⚡ 秒入圆桌",
    viewAgenda: "先看议程",
    hotListTitle: "今日知乎热榜 · 正在热议的选择",
    allCategories: "全部",
    agendaTitle: "圆桌会议议程单",
    agendaWaiting: "待召集 4 席",
    agendaOptions: "本场核心分歧路径",
    agendaFactors: "重点权衡维度",
    agendaLeaning: "开桌前，你现在心里更偏向哪一边？",
    agendaFollowup: "入座前，刘看山想多了解一点你的处境（选填）：",
    agendaFollowupPlaceholder: "补充你的底线或顾虑，留空也可以直接开桌…",
    reSearchZhihu: "重新实时搜知乎",
    ringBellCta: "摇铃开桌 · 请过来人入座 →",
    minutesTitle: "圆桌会议实录",
    minutesSub: "点击发言里的 [来源] 核对原帖 · 对扎心观点点 👍 记入决策卡",
    interruptBtn: "✋ 打断插话",
    roundLabel: (n) => `第 ${n} 轮`,
    resonateBtn: "👍 说到点上了",
    resonatedBtn: "👍 已记入共鸣",
    clashBtn: "⚡ 挑起 1v1 交锋",
    nextRoundBtn: "下一轮讨论",
    includeZhida: "附知乎直答",
    generateCardBtn: "生成我的决策卡 →",
    speakBtn: "发言",
    speakPlaceholder: "在圆桌插话，抛出你的顾虑…",
    cancelTarget: "取消点名",
    targetingPrefix: "正在点名追问：",
    previewTitle: "圆桌席位示意图",
    previewBadge: "4 席待入座",
    yourSeatBadge: "🪑 你的席位 · 随时插话 / 点名追问",
    seatStageTitle: (n) => `圆桌现场 · ${n} 位知乎过来人已入座`,
    positiveTag: "正向",
    mixedTag: "折中",
    regretTag: "避坑",
    hostRole: "圆桌主持",
    leaningLabel: "🧭 我此刻的内心倾向（拖动会同步影响圆桌回应与决策卡）",
    leaningNeutral: "仍在中间权衡",
    leaningToward: (opt) => `偏向「${opt}」`,
    cardBadge: "◯ 我的个人决策卡",
    savePng: "保存高清决策卡",
    exportMd: "导出文字纪要",
    copyIdea: "复制知乎想法文案",
    copiedIdea: "已复制知乎想法文案 ✓",
    backToTable: "← 回到圆桌继续聊",
    newDilemma: "开一桌新纠结",
    leaningTrajectory: "🧭 本场内心倾向轨迹",
    resonatedSectionTitle: "💡 本场最戳中你的过来人原话",
    pitfallsTitle: "知乎过来人最常提到的 3 个坑",
    zhidaTitle: "知乎直答 · 理性补充视角",
    hostNoteTitle: "刘看山对你说",
    sourcesTitle: (n) => `本场圆桌溯源的知乎原帖（共 ${n} 篇）`,
    relatedTitle: "延伸讨论 · 知乎上大家还在纠结的相关问题",
    disclaimer: "提示：内容基于知乎开放能力检索结果整理生成，仅供参考，不替代专业决策建议。",
    zhihuUrlHint: "支持直接粘贴知乎问题链接",
    zhihuUrlDetected: "🔗 已识别知乎问题链接 · 将直连拉取该问题下的真实答主入座圆桌",
    bestMatchBadge: (score) => `🎯 最像你 ${score}%`,
    voiceModeOn: "🔊 听会中",
    voiceModeOff: "🔇 听会模式",
    readAloud: "🔊 朗读",
    stopReading: "⏹ 停止",
    nextStepTitle: "✅ 今晚 15 分钟最小验证行动（可勾选）",
    exportIcs: "📅 7日复盘日历",
    normalFollowUpTab: "💬 常规追问",
    stressTestTab: "🧪 压力测试",
    chairActionCall: "点名",
    chairActionCalled: "已点名 ✓",
    userSeatTitle: "当事者席位",
    userSeatIdle: "面向全桌倾听，可随时插话",
    topicBadge: "本场议题",
  },
  en: {
    brand: "Jiujie Roundtable",
    trackBadge: "Zhihu Hackathon S3 · Companion & Interaction",
    tagline:
      "Not another generic AI summary — sit down with 4 real Zhihu veterans who walked each path",
    switchDilemma: "← New Dilemma",
    steps: ["Share Dilemma", "Agenda", "Roundtable", "Decision Card"],
    heroPill: "Powered by Zhihu Open APIs · 100% Source-Grounded",
    heroTitle1: "Put your toughest choice on the table, ",
    heroTitle2: "hear 4 real veterans debate it",
    inputLabel: "What decision are you torn between?",
    inputPlaceholder:
      "e.g., CS junior torn between grad school or working... or paste any Zhihu question URL (zhihu.com/question/...) directly!",
    shortcutHint: "Press shortcut to submit",
    analyzeCta: "Draft Roundtable Agenda →",
    analyzingCta: "Drafting agenda…",
    archiveTitle: "My Roundtable Archive",
    startersTitle: "Instant Seating · 8 High-Stakes Dilemmas (Real Zhihu Packs · 0ms Open)",
    instantJoin: "⚡ Instant Join",
    viewAgenda: "Agenda",
    hotListTitle: "Zhihu Hot List · Trending Choices Today",
    allCategories: "All",
    agendaTitle: "Roundtable Meeting Agenda",
    agendaWaiting: "4 Seats Ready",
    agendaOptions: "Core Paths in Tension",
    agendaFactors: "Key Trade-off Dimensions",
    agendaLeaning: "Before we start, which way does your gut lean right now?",
    agendaFollowup: "Quick context for Liu Kanshan before seating (optional):",
    agendaFollowupPlaceholder: "Add constraints like budget or family expectations, or leave blank…",
    reSearchZhihu: "Live Re-Search Zhihu",
    ringBellCta: "Ring the Bell · Seat 4 Veterans →",
    minutesTitle: "Live Roundtable Minutes",
    minutesSub: "Click [Source] to verify original Zhihu posts · 👍 resonate to save to your card",
    interruptBtn: "✋ Interrupt",
    roundLabel: (n) => `Round ${n}`,
    resonateBtn: "👍 Resonates",
    resonatedBtn: "👍 Saved",
    clashBtn: "⚡ Spark 1v1 Clash",
    nextRoundBtn: "Next Round",
    includeZhida: "+ Zhihu Zhida",
    generateCardBtn: "Generate Decision Card →",
    speakBtn: "Speak",
    speakPlaceholder: "Jump into the table with your concern…",
    cancelTarget: "Clear",
    targetingPrefix: "Addressing directly: ",
    previewTitle: "Roundtable Seating Preview",
    previewBadge: "4 Seats Open",
    yourSeatBadge: "🪑 Your Seat · Interrupt or Call on Anyone",
    seatStageTitle: (n) => `Live Salon · ${n} Zhihu Veterans Seated`,
    positiveTag: "Positive",
    mixedTag: "Balanced",
    regretTag: "Caution",
    hostRole: "Host",
    leaningLabel: "🧭 My Gut Leaning (dynamically steers the debate & final Decision Card)",
    leaningNeutral: "Still torn in the middle",
    leaningToward: (opt) => `Leaning toward "${opt}"`,
    cardBadge: "◯ My Personal Decision Card",
    savePng: "Save HD Card",
    exportMd: "Export Minutes (.md)",
    copyIdea: "Copy Zhihu Idea",
    copiedIdea: "Copied ✓",
    backToTable: "← Back to Table",
    newDilemma: "Start New Table",
    leaningTrajectory: "🧭 My Gut-Leaning Trajectory",
    resonatedSectionTitle: "💡 Points That Resonated Most With You",
    pitfallsTitle: "Top 3 Pitfalls Highlighted by Veterans",
    zhidaTitle: "Zhihu Zhida · Objective Second Opinion",
    hostNoteTitle: "A Note from Liu Kanshan",
    sourcesTitle: (n) => `Grounded Zhihu Sources (${n} verified posts)`,
    relatedTitle: "Continue Reading · Related Discussions on Zhihu",
    disclaimer:
      "Note: Generated strictly from retrieved Zhihu posts for reference only; not professional advice.",
    zhihuUrlHint: "Paste any Zhihu question URL directly",
    zhihuUrlDetected: "🔗 Zhihu Question URL detected — will pull real answers directly from this question",
    bestMatchBadge: (score) => `🎯 Closest Match ${score}%`,
    voiceModeOn: "🔊 Audio On",
    voiceModeOff: "🔇 Podcast Mode",
    readAloud: "🔊 Listen",
    stopReading: "⏹ Stop",
    nextStepTitle: "✅ Tonight's 15-Min Low-Risk Actions",
    exportIcs: "📅 7-Day Review (.ics)",
    normalFollowUpTab: "💬 Follow-ups",
    stressTestTab: "🧪 Stress Test",
    chairActionCall: "Ask",
    chairActionCalled: "Selected ✓",
    userSeatTitle: "Your Seat",
    userSeatIdle: "Listening in — interrupt anytime",
    topicBadge: "Topic",
  },
};
