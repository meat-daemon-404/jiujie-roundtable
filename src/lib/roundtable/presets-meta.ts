import type {
  DilemmaBreakdown,
  EvidenceAudit,
  ExperienceRecord,
  RoundtableSeat,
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

export interface FeaturedSeatPreview {
  seatId: string;
  label: string;
  stanceTag: string;
  outcomeSentiment: ExperienceRecord["outcomeSentiment"];
  quote: string;
  voteUpCount: number;
  sourceTitle: string;
}

export interface FeaturedPresetPreview {
  id: string;
  title: string;
  seats: readonly FeaturedSeatPreview[];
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

const STARTER_ID_SET = new Set(STARTER_DILEMMAS.map((s) => s.id));

export function isKnownStarterId(starterId: string): boolean {
  return STARTER_ID_SET.has(starterId);
}

/**
 * Lightweight preview cards for the 3 featured Stage-1 roundtable posts (~3 KB),
 * allowing LandingView to render instant 4-seat interactive previews without
 * statically bundling the 106 KB `data/presets/starters.json` payload into `/`.
 */
export const FEATURED_PRESET_PREVIEWS: Readonly<Record<string, FeaturedPresetPreview>> = {
  "ky-vs-work": {
    id: "ky-vs-work",
    title: "双非计算机大三：考研、工作还是考公？",
    seats: [
      {
        seatId: "seat_1",
        label: "二战逆袭大厂",
        stanceTag: "考研翻身",
        outcomeSentiment: "positive",
        quote:
          "社招跳槽拿了几家大厂offer，涨幅比较满意，薪酬方案超过应届生ssp offer(总包50万左右)，自己的感受来说，已经完全释怀当时没考上研的遗憾了，可能当时上了研究生今年校招也不会拿到这样的offer…",
        voteUpCount: 135,
        sourceTitle: "一个二战失败的计算机学生如何求职?",
      },
      {
        seatId: "seat_2",
        label: "三战上岸人",
        stanceTag: "死磕考研",
        outcomeSentiment: "positive",
        quote:
          "毕业以后就是回家复习，总结第一年没做好的事情，向上岸的同学取经等，按部就班地复习到12月的考试。自己的感觉是第二年的复习其实已经到了自己能力范围内的极限，且抱着“今年一定可以考上，即使考不上也可以上班或者调剂”的心态，还是坚决报了科软。",
        voteUpCount: 121,
        sourceTitle: "科软二战失败三战上岸9回忆贴",
      },
      {
        seatId: "seat_3",
        label: "双非本科就业",
        stanceTag: "直接工作",
        outcomeSentiment: "positive",
        quote:
          "26届，双非一本计算机毕业生，已毕业3个月，大学四年成绩前1%，目前就职于哈啰后端开发，写一下大学四年的回忆录吧，并穿插一下和上交大学生接触的爱情故事。 一、出生背景：疾病、饥饿、病痛的童年 自己是从小县城考出来的。",
        voteUpCount: 175,
        sourceTitle: "26 届双非本计算机毕业回忆录",
      },
      {
        seatId: "seat_4",
        label: "考公三年未果",
        stanceTag: "听家考公",
        outcomeSentiment: "regret",
        quote:
          "本人的表妹，2024 年毕业于昆明某职业技术学校，三年专科，二年本科，考公考编三年，至今未上岸。父母已经去逝，几位哥哥出资帮助，出谋划策。表妹的哥哥们，这两年给她谋划出的三条路。 第一条路：三年的应届生身份期间努力考公考编。",
        voteUpCount: 27,
        sourceTitle: "92本科,没有考进体制内,感觉人生没有意义了,怎么办?",
      },
    ],
  },
  "bigtech-vs-soe": {
    id: "bigtech-vs-soe",
    title: "大厂高薪加班 vs 国企低薪稳定",
    seats: [
      {
        seatId: "seat_1",
        label: "后悔进国企",
        stanceTag: "选国企",
        outcomeSentiment: "regret",
        quote:
          "也曾在多次沟通调节中试图不断说服自己，适者生存，应对环境，为此坚持了一年半载。 想要在温室里用不多的想法和激情去实现工作的正面意义，却在一件件没有结果和落地的专项工作中燃烧殆尽。",
        voteUpCount: 799,
        sourceTitle: "国企待久了是什么感觉?",
      },
      {
        seatId: "seat_2",
        label: "大厂幸存者",
        stanceTag: "选大厂",
        outcomeSentiment: "mixed",
        quote:
          "站在2025年的今天，我真实感受到了通缩所带来的压力。从我短暂的学生时代所看见的： 2018-2020 互联网大厂的疯狂。BAT大厂非常乐意接受本科生，并且当时就算是没有经验的只要会一些基本算法中小厂都是可以进入的。",
        voteUpCount: 1100,
        sourceTitle: "选择互联网大厂还是央国企",
      },
      {
        seatId: "seat_3",
        label: "国企真香党",
        stanceTag: "选国企",
        outcomeSentiment: "positive",
        quote:
          "后来大修结束了，我回到家，我什么也没说，只是在那些老工干活闷头干活的时候，我认真的看，认真的学。 第二阶段，体制内的“糖”，确实甜过。",
        voteUpCount: 162,
        sourceTitle: "国企待久了是什么感觉?",
      },
      {
        seatId: "seat_4",
        label: "跳槽后悔者",
        stanceTag: "选大厂",
        outcomeSentiment: "regret",
        quote:
          "鄙人以前在垄断国企工作过数年，工作的时候，一个比一个会吹牛逼，离职后就没几个不后悔的，还有离职后又托关系回来的，回来干了几年又离职了。 最夸张的是，身为天之骄子，进入该垄断国企之前，我从来没想过我会和那么多的劳改犯一起工作。",
        voteUpCount: 205,
        sourceTitle: "国企待久了就有什么感受?",
      },
    ],
  },
  "sz-vs-hometown": {
    id: "sz-vs-hometown",
    title: "深圳工作三年：留湾区还是回二线省会？",
    seats: [
      {
        seatId: "seat_1",
        label: "卖房回济南",
        stanceTag: "离开深圳",
        outcomeSentiment: "positive",
        quote:
          "前几天回了趟深圳，去卖房了，攒了小半辈子的房子。 从此，与深圳的生活暂时画上了句号。 此时，我落户济南刚好2年。 当我落地深圳，并坐上深圳地铁5号线，飞驰在塘朗那片林海中时，看着头顶淡蓝色的天，眼前青翠的绿，我问自己，后悔离开深圳吗？",
        voteUpCount: 207,
        sourceTitle: "放弃生活了13年的深圳,我后悔了吗?",
      },
      {
        seatId: "seat_2",
        label: "深郑往返者",
        stanceTag: "回省会",
        outcomeSentiment: "regret",
        quote:
          "2024.12.19 上一篇文章 深圳待了6年，现在回到郑州3年，混成这个鸟样子··· 主要讲了我当初毕业后深圳打拼了6年，后来因为各种不顺利，就选择了回老家的郑州发展，然而现实给了我当头一棒，郑州3年的工作经历，比较曲折…",
        voteUpCount: 143,
        sourceTitle: "毕业后到深圳打拼6年回了郑州,3年后又返回了深圳的我的现状~",
      },
      {
        seatId: "seat_3",
        label: "体制内归乡",
        stanceTag: "回小县城",
        outcomeSentiment: "positive",
        quote:
          "今年我29岁。三年前，我从深圳回到了老家小县城。 2019年毕业后，我分别在成都和深圳上过班，但都是从事的是跨境电商，亚马逊运营的工作，薪资水平算是中等吧，22年在深圳上班平均月薪1w左右。",
        voteUpCount: 13,
        sourceTitle: "那些从一线城市回到小县城的人,都过的怎么样了",
      },
      {
        seatId: "seat_4",
        label: "铁心扎根深圳",
        stanceTag: "留深买房",
        outcomeSentiment: "mixed",
        quote:
          "这几天刚好在看房子，斗胆答一下。 我是铁了心要在深圳扎根的，所以刻板印象就是，有自己的房子才能算扎根。 我对于房子的需求，就是住，就是为了孩子上学，不太关注涨跌的问题。",
        voteUpCount: 89,
        sourceTitle: "要不要在深圳买房?",
      },
    ],
  },
};

export function getFeaturedPresetPreview(presetId: string): FeaturedPresetPreview | null {
  return FEATURED_PRESET_PREVIEWS[presetId] ?? null;
}

let loadedPresetsCache: PresetDilemma[] | null = null;
let loadedPresetsMap: Map<string, PresetDilemma> | null = null;
let presetsPromise: Promise<PresetDilemma[]> | null = null;

/**
 * Lazily loads the full 106 KB `data/presets/starters.json` in a dedicated async chunk.
 * Call speculatively on Stage 1 idle or pointer hover so starter clicks remain instant.
 */
export function preloadPresets(): Promise<PresetDilemma[]> {
  if (loadedPresetsCache) {
    return Promise.resolve(loadedPresetsCache);
  }
  if (!presetsPromise) {
    presetsPromise = import("../../../data/presets/starters.json")
      .then((mod) => {
        const raw = (mod as { default?: unknown }).default ?? mod;
        const list = Array.isArray(raw) ? (raw as PresetDilemma[]) : [];
        loadedPresetsCache = list;
        loadedPresetsMap = new Map(list.map((item) => [item.id, item]));
        return list;
      })
      .catch((err) => {
        presetsPromise = null;
        throw err;
      });
  }
  return presetsPromise;
}

export function getLoadedPresetById(presetId: string): PresetDilemma | null {
  return loadedPresetsMap?.get(presetId) ?? null;
}

export async function loadPresetById(presetId: string): Promise<PresetDilemma | null> {
  const cached = getLoadedPresetById(presetId);
  if (cached) return cached;
  try {
    await preloadPresets();
    return loadedPresetsMap?.get(presetId) ?? null;
  } catch {
    return null;
  }
}
