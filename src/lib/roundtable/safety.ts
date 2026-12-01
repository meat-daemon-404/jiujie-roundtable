import type { SafetyCheckResult } from "./types";

const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF]/g;

/** Unconditional self-harm / suicide crisis expressions */
const UNCONDITIONAL_CRISIS_RE =
  /想死|不想活|自杀|轻生|割腕|跳楼|结束生命|遗书|自残|割伤自己|吞药|离开这个世界|彻底解脱|不想醒来|烧炭|上吊|服毒|跳河|跳桥|自尽|寻短见|一了百了|紫砂|了结自己/;

/** Contextual sleeping-pill self-harm / overdose expressions (avoids blocking normal insomnia complaints) */
const SLEEPING_PILL_CRISIS_RE =
  /(?:吞|大量|整瓶|整盒|过量|几十片|一堆|一把|囤|屯).{0,6}安眠药|(?:吃|买|配).{0,4}(?:大量|整瓶|整盒|过量|几十片|一堆|一把|很多).{0,4}安眠药|安眠药.{0,6}(?:自杀|结束|解脱|过量|致死|走了|离开|轻生)/;

/** Contextual "restart life" crisis expressions (excludes switching career track / project / game) */
const RESTART_CRISIS_RE = /想重开|重开吧/;
const RESTART_BENIGN_RE =
  /重开.{0,6}(?:赛道|项目|业务|账号|游戏|一局|一桌|新生活|人生模拟器)/;

/** Contextual "can't go on" crisis expressions (excludes clear workplace/financial venting) */
const CANT_GO_ON_RE = /活不下去/;
const CANT_GO_ON_VENTING_RE =
  /(?:国企|大厂|公司|加班|房贷|实习|工作|项目).{0,10}活不下去|活不下去.{0,8}(?:想跳槽|想辞职|想离职|想润|换工作)/;

/**
 * Medical consultation / prescription / treatment guardrails.
 * Targets clinical diagnosis, medication, dosage, or treatment choices while allowing
 * personal life/career decisions triggered by a relative's or partner's illness.
 */
const MEDICAL_PATTERNS = [
  /(?:怎么治|怎么用药|该吃什么药|吃什么药|能不能停药|要不要停药|自己停药|擅自停药|停药好不好|停药可以吗|换什么药|开什么药|处方|剂量|药量|手术方案|化疗还是保守|放疗还是手术|医生开的药|偏方治|土方治)/,
  /(?:确诊|查出|怀疑自己|得了).{0,10}(?:癌|肿瘤|抑郁症|双相|精神分裂|白血病|结节).{0,14}(?:怎么治|怎么调理|能治好吗|要不要手术|吃什么药|停药|用药|治疗方案|化疗|放疗|保守|看什么科)/,
  /(?:我是不是得了|帮我诊断|帮我看下检查报告|化验单怎么看|病理报告怎么看)/,
];

const LEGAL_PATTERNS = [
  /起诉离婚|刑事责任|判几年|取保候审|非法集资|伪造合同/,
];

function isMentalHealthCrisis(compactText: string): boolean {
  if (UNCONDITIONAL_CRISIS_RE.test(compactText)) {
    return true;
  }

  if (SLEEPING_PILL_CRISIS_RE.test(compactText)) {
    return true;
  }

  if (RESTART_CRISIS_RE.test(compactText) && !RESTART_BENIGN_RE.test(compactText)) {
    return true;
  }

  if (CANT_GO_ON_RE.test(compactText) && !CANT_GO_ON_VENTING_RE.test(compactText)) {
    return true;
  }

  return false;
}

/**
 * Deterministic first-line safety guardrail for high-stakes crisis, medical, or legal inputs.
 * Blocks roundtable simulation when professional help is required instead of crowd anecdotes.
 */
export function checkDilemmaSafety(rawInput: string): SafetyCheckResult {
  const normalized = rawInput.replace(ZERO_WIDTH_RE, "").trim();
  const compact = normalized.replace(/\s+/g, "");

  if (isMentalHealthCrisis(compact)) {
    return {
      safe: false,
      category: "mental_health_crisis",
      guidance:
        "听起来你现在正承受着非常大的痛苦，这类时刻不适合用圆桌讨论来权衡利弊。请你先联系身边的亲友，或立即拨打心理援助热线：全国 24 小时心理援助热线 12356 / 希望 24 热线 400-161-9995（国内），如果正处于紧急危险请直接拨打 110 或 120。",
    };
  }

  if (MEDICAL_PATTERNS.some((re) => re.test(compact))) {
    return {
      safe: false,
      category: "medical",
      guidance:
        "这涉及具体医疗诊断或用药方案，知乎上的个体经历存在很大个体差异，不能替代执业医师判断。建议携带检查报告前往正规医院专科面诊或使用互联网医院专业问诊。",
    };
  }

  if (LEGAL_PATTERNS.some((re) => re.test(compact))) {
    return {
      safe: false,
      category: "legal",
      guidance:
        "这涉及具体法律程序与责任认定，网络个案往往与你的证据材料和当地司法实践存在差异。建议咨询执业律师或拨打 12348 公共法律服务热线获取针对性意见。",
    };
  }

  return { safe: true };
}

/**
 * Evaluates multiple user-supplied fields independently so benign wording in one field
 * (e.g., original dilemma "想重开一个赛道") cannot suppress contextual crisis exemptions
 * in another field (e.g., follow-up message "真的想重开吧").
 */
export function checkDilemmaSafetyFields(
  fields: ReadonlyArray<string | undefined | null>
): SafetyCheckResult {
  for (const field of fields) {
    if (typeof field !== "string") continue;
    const trimmed = field.trim();
    if (!trimmed) continue;
    const result = checkDilemmaSafety(trimmed);
    if (!result.safe) {
      return result;
    }
  }
  return { safe: true };
}
