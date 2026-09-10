import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "家庭 OS 模板",
    short_name: "家庭 OS 模板",
    description: "家庭、事业、财务、健康、人脉与创作的私人 AI 操作系统",
    start_url: "/",
    display: "standalone",
    background_color: "#f8f4e8",
    theme_color: "#063d34",
    lang: "zh-CN",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
