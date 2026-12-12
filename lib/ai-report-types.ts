export type AIReportKind = "finance" | "weekly" | "chief";
export type AIReportScope = { kind: "finance"; month: string; version: number } | { kind: "weekly"; start: string; end: string } | { kind: "chief"; day: string };
export type AIUsage = { month: string; limitUsd: number; usedAndReservedUsd: number; remainingUsd: number; attemptsToday: number; dailyLimit: number };
export type AIReportSaved = { id: string; text: string; sourceVersion: number; savedAt: string; model: string };
export type AIReportPreview = {
  title: string; sourceText: string; sourceHash: string; configured: boolean; usage: AIUsage;
  existingReports: { id: string; title: string; version: number }[];
  savedAnalysis: AIReportSaved | null;
};
export type AIReportResult = { id: string; text: string; model: string; sourceVersion: number; generatedAt: string; usage: AIUsage; estimatedCostUsd: number };
