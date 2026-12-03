import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import "./globals.css";

function resolveMetadataBase(): URL {
  const candidates = [
    process.env.NEXT_PUBLIC_SITE_URL?.trim(),
    process.env.APP_PUBLIC_ORIGIN?.trim(),
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim().replace(/^https?:\/\//i, "")}`
      : undefined,
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed;
      }
    } catch {
      // Ignore malformed env value rather than crashing SSR/build
    }
  }
  return new URL(`http://localhost:${process.env.PORT || "3000"}`);
}

const METADATA_BASE = resolveMetadataBase();

export const viewport: Viewport = {
  themeColor: "#f6f2ea",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: METADATA_BASE,
  title: "纠结圆桌 · 让知乎上的“过来人”陪你做决定",
  description:
    "2026 知乎黑客松 S3 参赛项目（AI × 陪伴与交互）：刘看山主持，召集知乎真实经历者围坐空间圆桌，白盒溯源、客观体检、多声线听会，最后生成带 15 分钟行动与 7 日复盘日历的个人决策卡。",
  openGraph: {
    title: "纠结圆桌 · 让知乎上的“过来人”陪你做决定",
    description:
      "不是冷冰冰的 AI 端水摘要，而是请知乎上走过每条路的真实“过来人”围坐一桌当面聊，每句可溯源原帖。",
    type: "website",
    locale: "zh_CN",
    siteName: "纠结圆桌 Jiujie Roundtable",
    images: [
      {
        url: "/og-cover.png",
        width: 1200,
        height: 630,
        alt: "纠结圆桌 · 让知乎上的“过来人”陪你做决定",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "纠结圆桌 · Jiujie Roundtable",
    description: "刘看山主持的知乎真实“过来人”空间圆桌会议室。",
    images: ["/og-cover.png"],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-[#f6f2ea] text-[#1c1917]">
        {children}
        <Toaster
          theme="dark"
          position="bottom-center"
          offset={20}
          mobileOffset={16}
          toastOptions={{
            style: {
              background: "rgba(28, 25, 23, 0.96)",
              color: "#fbf7ef",
              border: "1px solid rgba(200, 157, 102, 0.38)",
              borderRadius: "16px",
              boxShadow:
                "inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 16px 38px -12px rgba(28, 25, 23, 0.45)",
              fontSize: "13px",
            },
          }}
        />
      </body>
    </html>
  );
}
