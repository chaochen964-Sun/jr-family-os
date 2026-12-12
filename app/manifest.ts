import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "杰克宝石",
    short_name: "杰克宝石",
    description: "家庭、事业、财务、健康、行动实验与创作的私人 AI 操作系统",
    start_url: "/",
    display: "standalone",
    background_color: "#f5f0dd",
    theme_color: "#182f68",
    lang: "zh-CN",
    icons: [
      { src: "/jr-ring-app-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/jr-ring-app-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/jr-ring-app-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
