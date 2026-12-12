import type { Metadata } from "next";
import { QuickCapture } from "./quick-capture";

export const metadata: Metadata = { title: "JR 随手记 · 杰克宝石" };
export default function CapturePage() { return <QuickCapture />; }
