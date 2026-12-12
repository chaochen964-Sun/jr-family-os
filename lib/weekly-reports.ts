export type ReportSection = { heading: string; body: string };

// Split only standalone headings; every other line remains verbatim as report text.
export function reportSections(body: string): ReportSection[] {
  const sections: ReportSection[] = [];
  let heading = "报告正文", lines: string[] = [];
  const flush = () => { if (lines.join("\n").trim() || heading !== "报告正文") sections.push({ heading, body: lines.join("\n").trim() }); };
  for (const line of body.split(/\r?\n/)) {
    const title = line.trim().replace(/^#{1,3}\s+/, "").replace(/^\*\*(.*)\*\*$/, "$1");
    const isHeading = title.length < 100 && (
      /^#{1,3}\s+/.test(line.trim()) ||
      /^[一二三四五六七八九十]+[、）.]/.test(title) ||
      /^[1-6][）).、]\s*(?:各家店|各店|店铺|餐饮|短租|Airbnb|家庭财务|ProjectX|家庭健康|家庭与|阅读|写作)/.test(title) ||
      /^(本周一句话总览|关键数字|与上周相比|异常\s*[／/]\s*风险|异常与风险|等待他人|需要 Taylor|需要Taylor|下周最重要|数据来源|资料范围|存档说明|\d+月\d+日用户补充确认)/.test(title)
    );
    if (isHeading) { flush(); heading = title; lines = []; } else lines.push(line);
  }
  flush();
  return sections;
}
