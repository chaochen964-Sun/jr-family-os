import type { Metadata } from "next";
import { Dashboard } from "./dashboard";

export const metadata: Metadata = {
  title: "家庭 OS 模板",
  description: "家庭、事业、财务、健康、人脉与创作的私人 AI 操作系统",
};

export default function Home() {
  return <Dashboard />;
}
