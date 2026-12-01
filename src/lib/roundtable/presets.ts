import startersData from "../../../data/presets/starters.json";
import type {
  DilemmaBreakdown,
  EvidenceAudit,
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
    const lowerText = text.toLowerCase();
    const matched = LOADED_PRESETS.find((p) => {
      if (p.rawInput === text) return true;
      const lowerTag = p.tag.toLowerCase();
      if (lowerText.includes(lowerTag)) return true;
      const tokens = lowerTag
        .split(/[\s/·与、，,]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2);
      return tokens.some((tok) => lowerText.includes(tok));
    });
    if (matched) return matched;
  }
  const first = LOADED_PRESETS[0];
  if (!first) {
    throw new Error("Preset pack data/presets/starters.json is empty or missing");
  }
  return first;
}
