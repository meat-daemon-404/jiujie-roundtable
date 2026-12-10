import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, ExternalLink, PlayCircle, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: "1 分 20 秒有声实操演示 · 纠结圆桌（2026 知乎黑客松 S3）",
  description:
    "观看纠结圆桌 1 分 20 秒完整有声演示视频：11ms 边缘启动、4 位真实知乎过来人围桌交锋、白盒原帖溯源与 2× 高清决策卡。",
};

const JUDGE_HIGHLIGHTS = [
  {
    title: "反拍马屁 · 4 席真实知乎亲历",
    desc: "直连知乎站内检索、原问题答主与热榜，用 4 个不同立场过来人当面互相拆台，告别普通 AI 和稀泥。",
  },
  {
    title: "白盒溯源 · 原帖客观体检",
    desc: "每条发言附带高赞知乎原帖链接，点开即看第一人称/数据/绝对化体检高亮与礼貌追问答主草稿。",
  },
  {
    title: "沉浸互动 · 砸黑天鹅与 30 秒直觉测试",
    desc: "支持传截图/文档脱敏开桌、砸入最坏黑天鹅压测退路、差异化音色播客连播，一键带走 2× 高清决策卡。",
  },
  {
    title: "零服务器边缘架构 · 11ms 冷启动",
    desc: "纯静态边缘直出 + ~113 KB gz Hono Worker + 全球 KV 缓存 + 手机原生知乎排布，274 项单测与 10/10 E2E 全绿。",
  },
];

export default function DemoPage() {
  return (
    <div className="min-h-screen bg-[#F6F6F6] text-[#191B1F]">
      <header className="sticky top-0 z-20 border-b border-[#EBEBEB] bg-white shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
        <div className="mx-auto flex max-w-[960px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[#0066FF] text-xs font-bold text-white"
            >
              圆
            </span>
            <span className="font-editorial text-[16px] font-bold tracking-[-0.02em] text-[#191B1F] sm:text-[18px]">
              纠结圆桌
            </span>
            <span className="hidden text-xs text-[#8590A6] sm:inline">
              · 2026 知乎黑客松 S3 参赛作品
            </span>
          </Link>

          <Link
            href="/"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-[4px] bg-[#0066FF] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#005CE6]"
          >
            <span>立即进入体验</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-[960px] space-y-3 px-0 py-3 sm:space-y-4 sm:px-6 sm:py-6">
        <section className="border-y border-[#EBEBEB] bg-white px-4 py-5 sm:rounded-[6px] sm:border sm:p-6 sm:shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#0066FF]/[0.08] px-2.5 py-0.5 text-xs font-semibold text-[#0066FF]">
                <PlayCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>评委 80 秒有声实操演示</span>
              </span>
              <h1 className="font-editorial mt-2 text-xl font-bold tracking-[-0.02em] text-[#191B1F] sm:text-2xl">
                纠结圆桌 · 让 4 位知乎过来人当面把你问醒
              </h1>
              <p className="mt-1 text-sm leading-relaxed text-[#646A73]">
                完整实录：抛出纠结 → 4 席真实知乎答主交锋 → 溯源核验原帖 → 砸黑天鹅压测 → 带走个人决策卡
              </p>
            </div>
          </div>

          <div className="mt-4 overflow-hidden rounded-lg border border-[#EBEBEB] bg-[#111318] shadow-inner">
            <video
              controls
              playsInline
              preload="metadata"
              poster="/og-cover.png"
              className="aspect-video w-full bg-black"
            >
              <source src="/api/media/demo.mp4" type="video/mp4" />
              你的浏览器暂不支持内置视频播放，请直接点击下方按钮进入实时产品体验。
            </video>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#F0F2F7] pt-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#646A73]">
              <span className="inline-flex items-center gap-1 text-[#00875A]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>免登录即可完整体验 · 桌面与微信手机端均已原生适配</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-[4px] bg-[#0066FF] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#005CE6]"
              >
                <span>打开「纠结圆桌」亲自试一局</span>
                <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              </Link>
              <a
                href="https://www.zhihu.com/hackathon/project/60117?activity_code=zhihu_hackathon_2026_p3"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-[4px] border border-[#EBEBEB] bg-white px-4 py-2 text-xs font-medium text-[#373A40] transition-colors hover:border-[#0066FF]/40 hover:text-[#0066FF]"
              >
                <span>返回黑客松作品页</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>

        <section className="border-y border-[#EBEBEB] bg-white px-4 py-5 sm:rounded-[6px] sm:border sm:p-6 sm:shadow-[0_1px_3px_rgba(18,18,18,0.08)]">
          <h2 className="text-sm font-bold text-[#191B1F]">核心看点速览（评委 90 秒重点）</h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {JUDGE_HIGHLIGHTS.map((item) => (
              <div
                key={item.title}
                className="rounded-md border border-[#F0F2F7] bg-[#FAFBFD] p-3.5"
              >
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#191B1F]">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#0066FF]" strokeWidth={2} aria-hidden="true" />
                  <span>{item.title}</span>
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#646A73]">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
