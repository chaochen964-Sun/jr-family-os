import weeklyPlan from "./academy-weeks.json";

export const academy = {
  name: weeklyPlan.name,
  edition: weeklyPlan.edition,
  version: weeklyPlan.version,
  structure: weeklyPlan.structure,
  duration: { courses: 8, totalWeeks: 96 },
  weeklyHours: { total: "8–10", reading: 5, writing: 2.5, discussionAndRevision: 1.5 },
  current: {
    courseCode: "RT101",
    weekCode: "W01",
    note: "课程示例",
  },
  supplements: [
    {
      code: "RT100",
      title: "逻辑与研究工具箱",
      timing: "前置 · 2 周",
      summary: "三段论、归谬、反例、文献检索与 Chicago 17th；建立 R/T/?、论证地图和修订清单。",
      output: "个人研读系统初始化 + 首份文献检索报告",
    },
    {
      code: "GLOBAL",
      title: "Global Perspectives",
      timing: "并行阅读包",
      summary: "阿契贝、博尔赫斯、夏目漱石、泰戈尔，以及鲍德温／勒古恩／库切选篇。",
      output: "每篇 600 字对读，纳入 TH499 参考文献",
    },
  ],
  rubric: ["证据准确性", "推理边界", "反例意识", "写作可检验性"],
  courses: weeklyPlan.courses,
} as const;
