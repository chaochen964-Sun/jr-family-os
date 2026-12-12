import { addDays, localDay } from "./agenda.ts";

export const FINANCE_START = "2026-12-04";
export const FINANCE_WEEKS = 48;
export const FINANCE_TRIAL_WEEKS = 12;
const dayMs = 86_400_000;
const timestamp = (day: string) => Date.parse(day + "T00:00:00Z");

export function financeCalendarWeek(now: Date) {
  const day = localDay(now.toISOString());
  return Math.max(0, Math.floor((timestamp(day) - timestamp(FINANCE_START)) / (7 * dayMs)) + 1);
}

export function financeWeekDates(week: number) {
  const start = addDays(FINANCE_START, (week - 1) * 7);
  return { start, end: addDays(start, 6) };
}

export function studyVaseWeek(day: string) {
  const week = (timestamp(day) - timestamp(financeWeekDates(1).end)) / (7 * dayMs) + 1;
  return Number.isInteger(week) && week >= 1 && week <= FINANCE_TRIAL_WEEKS && financeWeekDates(week).end === day ? week : null;
}

export const studyFlowerChoices = [
  { key: "study-finance", label: "现实财经学习", color: "#3d8557" },
  { key: "study-classic", label: "《国富论》阅读", color: "#d49a16" },
  { key: "study-finance-video", label: "现实财经 Vlog", color: "#b73a45" },
  { key: "study-classic-video", label: "《国富论》Vlog", color: "#b73a45" },
] as const;
export type StudyFlowerKey = typeof studyFlowerChoices[number]["key"];
export type StudyFlowerDay = {day: string; iconKey: StudyFlowerKey};
export function isStudyFlowerKey(key: unknown): key is StudyFlowerKey {
  return studyFlowerChoices.some(choice => choice.key === key);
}
