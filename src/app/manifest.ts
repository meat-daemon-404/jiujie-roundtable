import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "纠结圆桌 · Jiujie Roundtable",
    short_name: "纠结圆桌",
    description:
      "刘看山主持的知乎真实“过来人”空间圆桌会议室：白盒溯源、客观体检、多声线听会与个人决策卡。",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f2ea",
    theme_color: "#f6f2ea",
    lang: "zh-CN",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
