import type { Metadata } from "next";
import "./globals.css";
import "./operations.css";
import "./notes.css";
import "./agenda.css";
import "./monthly-finance.css";
import "./investment-trades.css";
import "./family-health.css";
import "./rental-sync.css";

export const metadata: Metadata = {
 title: "家庭 OS 模板", description: "日历、财务、健康与知识管理通用模板",
 icons: { icon: "/icon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
