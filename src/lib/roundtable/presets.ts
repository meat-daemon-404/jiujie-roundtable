import startersData from "../../../data/presets/starters.json";
import type {
  DilemmaBreakdown,
  EvidenceAudit,
  ExperienceRecord,
  RoundtableSeat,
  SourceReference,
} from "./types";

export interface PresetDilemma {
  id: string;
  tag: string;
  title: string;
  rawInput: string;
  isRealZhihuPack?: boolean;
  generatedAt?: string;
  evidenceAudit?: EvidenceAudit;
  breakdown: DilemmaBreakdown;
  seats: RoundtableSeat[];
}

export interface StarterDilemmaMeta {
  id: string;
  category: "升学深造" | "求职职场" | "湾区与生活";
  tag: string;
  title: string;
  prompt: string;
}

export const STARTER_DILEMMAS: StarterDilemmaMeta[] = [
  {
    id: "ky-vs-work",
    category: "升学深造",
    tag: "升学 / 求职",
    title: "双非计算机大三：考研、工作还是考公？",
    prompt: "双非计算机大三，纠结考研还是直接找工作，家里希望我考公，目前有一段小厂前端实习，存款不多。",
  },
  {
    id: "bigtech-vs-soe",
    category: "求职职场",
    tag: "Offer 选择",
    title: "大厂高薪加班 vs 国企低薪稳定",
    prompt: "应届拿到互联网大厂高薪但加班多的 offer，和一个稳定但薪资低一半的国企，怎么选？",
  },
  {
    id: "sz-vs-hometown",
    category: "湾区与生活",
    tag: "城市选择",
    title: "深圳工作三年：留湾区还是回二线省会？",
    prompt: "在深圳工作三年，攒了点钱但买房压力很大，纠结继续留大湾区拼几年还是回二线省会定居。",
  },
  {
    id: "hk-master",
    category: "升学深造",
    tag: "港硕深造",
    title: "普通家庭花 30 万读一年制港硕值不值？",
    prompt: "预算有限，普通家庭纠结要不要花 30 万去香港读一年制授课硕，还是留在国内直接工作。",
  },
  {
    id: "indie-dev",
    category: "求职职场",
    tag: "独立开发",
    title: "副业月入 5000：在职做还是辞职全职？",
    prompt: "自己业余做的 AI 小工具月入 5000 了，纠结继续在职兼顾副业，还是辞职全职做独立开发者。",
  },
  {
    id: "phd-vs-job",
    category: "升学深造",
    tag: "读博深造",
    title: "研二拿到实习转正，导师劝我直博该去吗？",
    prompt: "研二拿到一个中厂算法岗实习转正，导师劝我留下来直博，纠结读博还是硕士毕业直接工作。",
  },
  {
    id: "gap-quit",
    category: "求职职场",
    tag: "裸辞休整",
    title: "工作内耗严重失眠：攒了半年存款要裸辞吗？",
    prompt: "现在的工作内耗很严重、经常失眠，手头有 6 个月存款，纠结先裸辞休息半年还是骑驴找马。",
  },
  {
    id: "love-vs-city",
    category: "湾区与生活",
    tag: "异地与城市",
    title: "恋爱四年毕业异地：该为对方放弃理想城市吗？",
    prompt: "和对象恋爱四年，毕业面临异地，两个人的职业机会在不同城市，纠结该不该为了对方妥协换城市。",
  },
];

const BUILTIN_SOURCES: Record<string, SourceReference> = {
  preset_ky_1: {
    sourceId: "preset_ky_1",
    title: "双非计算机考研上岸 985，读完三年回头看值不值得？",
    url: "https://www.zhihu.com/search?type=content&q=%E5%8F%8C%E9%9D%9E%E8%AE%A1%E7%AE%97%E6%9C%BA%E8%80%83%E7%A0%94%E4%B8%8A%E5%B2%B8",
    authorName: "知乎过来人（离线预置）",
    voteUpCount: 412,
    commentCount: 58,
    authorityLevel: "2",
    excerpt:
      "当年双非本科秋招连大厂简历关都过不了，咬牙脱产一年上岸某 985 专硕。研二暑假靠学校招牌拿到大厂实习转正，对我来说学历门槛确实跨过去了，但前提是目标院校专业课和实习节奏要同时抓。",
  },
  preset_ky_2: {
    sourceId: "preset_ky_2",
    title: "计算机考研二战失利后直接找工作，现在怎么样了？",
    url: "https://www.zhihu.com/search?type=content&q=%E8%AE%A1%E7%AE%97%E6%9C%BA%E8%80%83%E7%A0%94%E4%BA%8C%E6%88%98%E5%A4%B1%E5%88%A9",
    authorName: "知乎过来人（离线预置）",
    voteUpCount: 289,
    commentCount: 44,
    authorityLevel: "2",
    excerpt:
      "一战差 8 分不甘心二战，结果当年扩招缩水又落榜，错过了应届生身份和校招窗口。最后进了一家小厂从零写业务，最大的教训是：如果考研只因为害怕找工作，一定要给自己设止损线，不要盲目二战。",
  },
  preset_ky_3: {
    sourceId: "preset_ky_3",
    title: "双非计算机本科直接工作三年，对比读研的室友后悔吗？",
    url: "https://www.zhihu.com/search?type=content&q=%E8%AE%A1%E7%AE%97%E6%9C%BA%E6%9C%AC%E7%A7%91%E7%9B%B4%E6%8E%A5%E5%B7%A5%E4%BD%9C",
    authorName: "知乎过来人（离线预置）",
    voteUpCount: 536,
    commentCount: 91,
    authorityLevel: "3",
    excerpt:
      "大三暑假就开始实习，毕业拿了中小厂后端 offer，三年跳了两次槽，现在薪资和刚毕业的 985 硕士差不多，还多攒了三年存款和实战经验。不过想进国企、研究所或核心算法岗确实会被卡本科学历。",
  },
  preset_ky_4: {
    sourceId: "preset_ky_4",
    title: "工作两年后再辞职考公，为什么我最后回到了体制内？",
    url: "https://www.zhihu.com/search?type=content&q=%E7%A8%8B%E5%BA%8F%E5%91%98%E5%B7%A5%E4%BD%9C%E4%B8%A4%E5%B9%B4%E8%80%83%E5%85%AC",
    authorName: "知乎过来人（离线预置）",
    voteUpCount: 198,
    commentCount: 37,
    authorityLevel: "2",
    excerpt:
      "家里一直催考公，我先去私企写了两年代码，确认自己真的扛不住长期加班和 35 岁焦虑后，才在职备考上了省会信息中心。先试错再听家里建议，心态比盲从家里稳得多。",
  },
};

function makeExp(
  sourceId: string,
  chosenOption: string,
  outcomeSentiment: ExperienceRecord["outcomeSentiment"],
  backgroundTag: string,
  keyTakeaway: string
): ExperienceRecord {
  const source = BUILTIN_SOURCES[sourceId];
  return {
    sourceId,
    isFirstPerson: true,
    hasOutcome: true,
    chosenOption,
    outcomeSentiment,
    backgroundTag,
    keyTakeaway,
    quote: source.excerpt,
    credibilityScore: 0.9,
    source,
  };
}

export const FALLBACK_PRESET: PresetDilemma = {
  id: "ky-vs-work",
  tag: "升学 / 求职",
  title: "双非计算机大三：考研、工作还是考公？",
  rawInput: STARTER_DILEMMAS[0].prompt,
  breakdown: {
    rawInput: STARTER_DILEMMAS[0].prompt,
    summary: "双非计算机大三学生，在考研提学历、直接就业攒经验、顺应家庭考公三条路之间权衡。",
    options: ["考研冲名校", "直接找工作", "准备考公"],
    keyFactors: ["第一学历门槛", "经济与时间成本", "应届生校招窗口", "个人抗压与家庭期望"],
    userProfile: {
      stage: "本科大三",
      background: "双非计算机，有一段小厂实习",
      constraints: ["存款不多", "家里倾向考公"],
    },
    searchQueries: [
      "双非计算机 考研还是直接工作 后悔吗",
      "计算机考研二战失败 去工作 体验",
      "计算机本科直接工作 三年后 感受",
    ],
    followUpQuestions: [
      "如果你直接找工作，更想去互联网写代码，还是更看重稳定和准点下班？",
      "家里愿意支持你脱产备考 1–2 年吗，还是希望你毕业尽快经济独立？",
    ],
  },
  seats: [
    {
      seatId: "seat_1",
      label: "考研上岸·跨过门槛",
      stanceTag: "选了考研",
      outcomeTag: "觉得值得",
      personaSummary: "双非逆袭 985 专硕，用学历敲开大厂校招大门",
      experiences: [
        makeExp(
          "preset_ky_1",
          "考研冲名校",
          "positive",
          "双非本科→985专硕",
          "学历帮我跨过了大厂简历关，但读研期间同样要拼实习"
        ),
      ],
    },
    {
      seatId: "seat_2",
      label: "二战失利·踩过时间坑",
      stanceTag: "选了考研",
      outcomeTag: "提醒止损",
      personaSummary: "二战落榜失去应届生身份，提醒设好止损线",
      experiences: [
        makeExp(
          "preset_ky_2",
          "考研冲名校",
          "regret",
          "计算机二战失利转社招",
          "为逃避求职盲目二战，丢掉应届身份的代价很大"
        ),
      ],
    },
    {
      seatId: "seat_3",
      label: "直接就业·三年跳槽",
      stanceTag: "直接工作",
      outcomeTag: "不后悔",
      personaSummary: "大三实习入行，三年攒下经验与存款",
      experiences: [
        makeExp(
          "preset_ky_3",
          "直接找工作",
          "positive",
          "双非本科直接后端开发",
          "三年实战和存款不输应届硕士，只是算法和体制门槛确实受限"
        ),
      ],
    },
    {
      seatId: "seat_4",
      label: "先工作再考公·自己选",
      stanceTag: "先试错再考公",
      outcomeTag: "心态更稳",
      personaSummary: "先在私企体验两年，确认想要稳定后再上岸体制内",
      experiences: [
        makeExp(
          "preset_ky_4",
          "准备考公",
          "mixed",
          "私企两年后在职考公上岸",
          "先亲身体验企业节奏再决定考公，比一毕业就听家里安排更不容易后悔"
        ),
      ],
    },
  ],
};

const LOADED_PRESETS: PresetDilemma[] = Array.isArray(startersData)
  ? (startersData as PresetDilemma[])
  : [];

export function getPresetById(presetId: string): PresetDilemma | null {
  return LOADED_PRESETS.find((p) => p.id === presetId) ?? null;
}

export function findMatchingPreset(presetId?: string, rawInput?: string): PresetDilemma {
  if (presetId) {
    const exact = LOADED_PRESETS.find((p) => p.id === presetId);
    if (exact) return exact;
  }
  if (rawInput) {
    const text = rawInput.trim();
    const matched = LOADED_PRESETS.find(
      (p) => text.includes(p.tag.slice(0, 2)) || p.rawInput === text
    );
    if (matched) return matched;
  }
  return LOADED_PRESETS[0] ?? FALLBACK_PRESET;
}
