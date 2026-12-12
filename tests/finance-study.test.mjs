import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { financeCalendarWeek, financeWeekDates, FINANCE_WEEKS, studyVaseWeek } from "../lib/finance-study.ts";
import { parseFinanceStudy } from "../scripts/sync-finance-study.mjs";

const study = JSON.parse(readFileSync(new URL("../data/finance-study.json", import.meta.url), "utf8"));

test("course weeks start Friday in Brisbane; 12 Thursdays conclude before the preview week", () => {
  assert.deepEqual(financeWeekDates(0), { start: "2026-11-27", end: "2026-12-03" });
  assert.deepEqual(financeWeekDates(1), { start: "2026-12-04", end: "2026-12-10" });
  assert.equal(financeCalendarWeek(new Date("2026-12-03T13:59:59Z")), 0);
  assert.equal(financeCalendarWeek(new Date("2026-12-03T14:00:00Z")), 1);
  assert.equal(financeCalendarWeek(new Date("2026-12-10T14:00:00Z")), 2);
  for (let week = 1; week <= 12; week++) {
    const day = financeWeekDates(week).end;
    assert.equal(new Date(day + "T00:00:00Z").getUTCDay(), 4);
    assert.equal(studyVaseWeek(day), week);
  }
  assert.deepEqual(financeWeekDates(12), { start: "2027-02-19", end: "2027-02-25" });
  assert.deepEqual(financeWeekDates(13), { start: "2027-02-26", end: "2027-03-04" });
  for (const day of ["2026-12-03", "2026-12-09", "2027-03-04", "2027-03-11", "2026-02-29", "invalid"]) assert.equal(studyVaseWeek(day), null);
});

test("both annual tracks contain 48 topics and the preparation log is sourced separately", () => {
  assert.equal(study.modules.length, 4);
  for (const track of ["real", "classic"]) {
    assert.equal(study.months.flatMap(month => month[track]).length, FINANCE_WEEKS);
    assert.equal(study.logs[track][0].week, "示例");
  }
  assert.match(study.months[0].real[0], /真实阅读断点/);
  assert.match(study.months[0].classic[0], /第一篇第 1 章/);
  assert.match(study.logs.real[0].material, /演示材料/);
  assert.doesNotMatch(JSON.stringify(study), /\.{2}\/视频制作|\/Users\//);
});

test("import uses the two explicit tables and keeps original study entries distinct", () => {
  const months = Array.from({ length: 12 }, (_, i) => `| 第 ${i + 1} 月 | ① A。② B。③ C。④ D。 | 产出 |`).join("\n");
  const modules = [..."一二三四"].map((n, i) => `## 第${n}门课 · 课程${i + 1}（第 1–3 个月）`).join("\n");
  const outline = `双线年度大纲 v4.0\n${modules}\n${months}\n## 经典线 · 读书\n${months}`;
  const journal = "## 现实财经学习记录\n| 学习周 | 材料 | 卡点 | 下一步 | 视频 |\n| --- | --- | --- | --- | --- |\n| 待开课 | [素材](../private.md) | 卡点 | 下一步 | 暂无 |\n| 第 1 周 | 新课 | 按原话保留 | 继续 | 待定 |\n## 经济经典学习记录\n| 学习周 | 材料 | 卡点 | 下一步 | 视频 |\n| --- | --- | --- | --- | --- |\n| 待开课 | 分工 | | | |";
  const parsed = parseFinanceStudy(outline, journal);
  assert.deepEqual(parsed.logs.real.map(row => [row.week, row.material]), [["待开课", "素材"], ["第 1 周", "新课"]]);
  assert.equal(parsed.logs.classic[0].material, "分工");
  assert.throws(() => parseFinanceStudy(outline, "## 现实财经学习记录"), /双线记录/);
});

test("learning panel renders the preparation dates, both tracks and all week options", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-01T08:00:00Z") });
  const input = readFileSync(new URL("../app/finance-study.tsx", import.meta.url), "utf8")
    .replace('import data from "../data/finance-study.json";', `const data = ${JSON.stringify(study)};`)
    .replace('"../lib/finance-study"', JSON.stringify(new URL("../lib/finance-study.ts", import.meta.url).href));
  const code = ts.transpileModule(input, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText
    .replace('"react/jsx-runtime"', JSON.stringify(import.meta.resolve("react/jsx-runtime")))
    .replace('"react"', JSON.stringify(import.meta.resolve("react")));
  const { FinanceStudy } = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
  const html = renderToStaticMarkup(createElement(FinanceStudy));
  assert.match(html, /2026-11-27 至 2026-12-03/);
  assert.match(html, /现实财经 6 小时，《国富论》4 小时/);
  assert.match(html, /<option value="1">第 1 周 · 2026-12-04/);
  assert.match(html, /<option value="48">第 48 周 · 日期待定/);
  assert.equal(html.match(/· 示例/g)?.length, 2);
  t.mock.timers.setTime(new Date("2027-03-04T08:00:00Z").getTime());
  const preview = renderToStaticMarkup(createElement(FinanceStudy));
  assert.match(preview, /下一门课预习/);
  assert.match(preview, /2027-02-26 至 2027-03-04/);
  assert.match(preview, /不安排正式学习打卡/);
});
