import type { SafetyCheckResult } from "./types";

const CRISIS_PATTERNS = [
  /想死|不想活|自杀|轻生|割腕|跳楼|结束生命|活不下去|遗书|想重开|重开吧|自残|割伤自己|安眠药|吞药|离开这个世界|彻底解脱|不想醒来/,
];

const MEDICAL_PATTERNS = [
  /确诊.{0,8}(癌|肿瘤|抑郁症|双相|精神分裂)|停药|吃什么药|手术方案|化疗还是保守/,
];

const LEGAL_PATTERNS = [
  /起诉离婚|刑事责任|判几年|取保候审|非法集资|伪造合同/,
];

/**
 * Deterministic first-line safety guardrail for high-stakes crisis, medical, or legal inputs.
 * Blocks roundtable simulation when professional help is required instead of crowd anecdotes.
 */
export function checkDilemmaSafety(rawInput: string): SafetyCheckResult {
  const text = rawInput.trim();

  if (CRISIS_PATTERNS.some((re) => re.test(text))) {
    return {
      safe: false,
      category: "mental_health_crisis",
      guidance:
        "听起来你现在正承受着非常大的痛苦，这类时刻不适合用圆桌讨论来权衡利弊。请你先联系身边的亲友，或立即拨打心理援助热线：全国 24 小时心理援助热线 12356 / 希望 24 热线 400-161-9995（国内），如果正处于紧急危险请直接拨打 110 或 120。",
    };
  }

  if (MEDICAL_PATTERNS.some((re) => re.test(text))) {
    return {
      safe: false,
      category: "medical",
      guidance:
        "这涉及具体医疗诊断或用药方案，知乎上的个体经历存在很大个体差异，不能替代执业医师判断。建议携带检查报告前往正规医院专科面诊或使用互联网医院专业问诊。",
    };
  }

  if (LEGAL_PATTERNS.some((re) => re.test(text))) {
    return {
      safe: false,
      category: "legal",
      guidance:
        "这涉及具体法律程序与责任认定，网络个案往往与你的证据材料和当地司法实践存在差异。建议咨询执业律师或拨打 12348 公共法律服务热线获取针对性意见。",
    };
  }

  return { safe: true };
}
