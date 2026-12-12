import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const numbers = "①②③④";
const plain = (s) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*/g, "").replaceAll("\\|", "|").trim();
const cells = (line) => line.trim().slice(1, -1).split(/(?<!\\)\|/).map(plain);

function planMonths(section) {
  const rows = section.split(/\r?\n/).filter(line => /^\|\s*第\s*\d+\s*月\s*\|/.test(line));
  const months = rows.map(line => {
    const [month, sequence, output] = cells(line);
    const weeks = sequence.split(new RegExp(`[${numbers}]`)).slice(1).map(text => text.trim().replace(/。$/, ""));
    if (weeks.length !== 4 || weeks.some(week => !week) || !output) throw new Error(`大纲中的${month}不是四个完整学习周`);
    return { month: Number(month.match(/\d+/)[0]), weeks, output };
  });
  if (months.length !== 12 || months.some((month, i) => month.month !== i + 1)) throw new Error("大纲须有连续 12 个月");
  return months;
}

function logRows(section) {
  if (!/^\|\s*学习周\s*\|/m.test(section)) throw new Error("学习记录缺少「学习周」表头");
  return section.split(/\r?\n/).filter(line => /^\|/.test(line)).map(cells)
    .filter(([week]) => week && week !== "学习周" && !/^:?-+:?$/.test(week))
    .map(row => {
      if (row.length !== 5) throw new Error(`「${row[0]}」未按五栏记录`);
      const [week, material, reflection, next, video] = row;
      return { week, material, reflection, next, video };
    });
}

export function parseFinanceStudy(outline, journal) {
  const splitPlan = outline.indexOf("## 经典线 ·");
  const splitLog = journal.indexOf("## 经济经典学习记录");
  const realLog = journal.indexOf("## 现实财经学习记录");
  const edition = outline.match(/^双线年度大纲[^\r\n]+/m)?.[0].trim();
  if (!edition || splitPlan < 0 || realLog < 0 || splitLog <= realLog) throw new Error("未找到双线课程或双线记录标题");
  const real = planMonths(outline.slice(0, splitPlan)), classic = planMonths(outline.slice(splitPlan));
  const modules = Array.from(outline.slice(0, splitPlan).matchAll(/^## 第[一二三四]门课 · (.+?)（第.+?个月）\s*$/gm), match => match[1]);
  if (modules.length !== 4) throw new Error("未找到完整的四门现实财经课");
  return {
    edition, modules,
    months: real.map((month, i) => ({ real: month.weeks, classic: classic[i].weeks, realOutput: month.output, classicOutput: classic[i].output })),
    logs: { real: logRows(journal.slice(realLog, splitLog)), classic: logRows(journal.slice(splitLog)) },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [outline, journal] = process.argv.slice(2);
  if (!outline || !journal) throw new Error("用法：node scripts/sync-finance-study.mjs 年度课程.md 双线学习记录.md");
  const data = parseFinanceStudy(readFileSync(outline, "utf8"), readFileSync(journal, "utf8"));
  writeFileSync(new URL("../data/finance-study.json", import.meta.url), JSON.stringify(data, null, 2) + "\n");
  process.stdout.write(`已导入 ${data.months.length * 4} 个计划周、${data.logs.real.length + data.logs.classic.length} 条实记。\n`);
}
