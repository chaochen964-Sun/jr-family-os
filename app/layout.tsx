import type { Metadata } from "next";
import "./globals.css";
import "./operations.css";
import "./notes.css";
import "./weekly-reports.css";
import "./agenda.css";
import "./monthly-finance.css";
import "./investment-trades.css";
import "./family-health.css";
import "./rental-sync.css";
import "./interface.css";
import "./atelier.css";
import "./atelier-motion.css";
import "./action-lab.css";
import "./calendar-icons.css";
import "./family-milestones.css";
import "./company-annual-reports.css";
import "./business-monthly-reports.css";
import "./ai-reports.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://jr.example.invalid"),
  title: "杰克宝石",
  description: "家庭、事业、财务、健康、行动实验与创作的私人 AI 操作系统",
  // One approved ring mark; phone tiles keep an opaque cobalt background.
  icons: {
    icon: { url: "/jr-ring-favicon.png", sizes: "64x64", type: "image/png" },
    shortcut: "/favicon.ico",
    apple: { url: "/jr-ring-apple-touch.png", sizes: "180x180", type: "image/png" },
  },
  openGraph: {
    title: "杰克宝石",
    description: "让重要的事，被看见。",
    images: [{ url: "/og.png", width: 1730, height: 909, alt: "杰克宝石" }],
  },
  twitter: { card: "summary_large_image", title: "杰克宝石", description: "让重要的事，被看见。", images: ["/og.png"] },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
