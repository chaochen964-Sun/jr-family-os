"use client";
import { useState } from "react";
import { AIReportPanel } from "./ai-report-panel";
import { buildFinanceAIReport, financeComparison, financeMetricValue, financeObservations, financeSummary, financeTrendStartMonth, shiftFinanceMonth, type FinanceMonth, type FinanceTrend } from "../lib/monthly-finance";
const money = (cents: number) => new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(cents / 100);
export function FinanceInsights({ month, saved, previous, trends, dirty, busy = false, onAIBusy, onAIDirty }: { month: string; saved: FinanceMonth | null; previous: FinanceMonth | null; trends: FinanceTrend[]; dirty: boolean; busy?: boolean; onAIBusy?: (busy: boolean) => void; onAIDirty?: (dirty: boolean) => void }) {
  const [range, setRange] = useState(6), [metric, setMetric] = useState<"combined" | "comparableAssets">("combined"), [copied, setCopied] = useState(""), [showReport, setShowReport] = useState(false);
  const months = Array.from({ length: range }, (_, i) => shiftFinanceMonth(month, i - range + 1)).filter(key => key >= financeTrendStartMonth);
  const values = months.map(key => { const point = trends.find(t => t.month === key); return point ? financeMetricValue(point.summary, metric) : null; });
  const valid = values.filter((n): n is number => n !== null), low = Math.min(0, ...valid), high = Math.max(0, ...valid), extent = high - low || 100;
  const x = (i: number) => months.length === 1 ? 399 : 78 + (i / (months.length - 1)) * 642, y = (n: number) => 34 + ((high - n) / extent) * 144;
  const diff = financeComparison(saved, previous), current = saved ? financeSummary(saved) : null, before = previous ? financeSummary(previous) : null;
  const report = saved ? buildFinanceAIReport(saved, trends) : "";
  const comparisons = current && before && diff ? [
    ["家庭收入", current.sums.household_income, before.sums.household_income, diff.householdIncome], ["家庭支出", current.sums.household_expense, before.sums.household_expense, diff.householdExpense], ["家庭结余", current.household, before.household, diff.household],
    ["短租收入", current.sums.rental_income, before.sums.rental_income, diff.rentalIncome], ["短租支出", current.sums.rental_expense, before.sums.rental_expense, diff.rentalExpense], ["短租结余", current.rental, before.rental, diff.rental], ["合计结余", current.combined, before.combined, diff.combined],
    ["流动资金", current.assetGroups.liquid, before.assetGroups.liquid, diff.liquid], ["股票基金", current.assetGroups.investment, before.assetGroups.investment, diff.investment], ["信用卡欠款（扣减项）", current.sums.credit, before.sums.credit, diff.creditCardDebt], ["可对比净资产", current.comparableAssets, before.comparableAssets, diff.comparableAssets],
  ] as const : [];
  const readyComparisons = comparisons.filter(([, , , change]) => change !== null);
  async function copy() {
    setShowReport(true);
    try { await navigator.clipboard.writeText(report); setCopied("月报已复制。粘贴到你常用的 GPT 对话即可分析；没有自动发送。"); }
    catch { setCopied("浏览器没有允许复制，请从下方月报中手动选择并复制。"); }
  }
  return <section className="mf-insights">
    <div className="mf-insight-title"><div><p>MONTHLY REVIEW</p><h3>每月对比与趋势</h3></div><div>{[6, 12].map(n => <button type="button" key={n} aria-pressed={range === n} onClick={() => setRange(n)}>近 {n} 个月</button>)}</div></div>
    <p className="mf-summary-note">正式趋势从 2026-09 开始，只使用已保存的数据。每项指标分别检查相关项目是否填齐：收支缺项不影响资产曲线，资产缺项不影响收支曲线；未填不当零，填写完整不代表没有遗漏项目。以前月份仅作参考。可对比净资产＝流动资金＋股票基金－信用卡欠款；不含固定资产、养老金及房贷、车贷。沿用估值不代表当月市场价格；金额未变不等于投资没有涨跌。{dirty && "本页还有未保存修改，尚未计入这里。"}</p>
    <div className="mf-tabs"><button type="button" aria-pressed={metric === "combined"} className={metric === "combined" ? "selected" : ""} onClick={() => setMetric("combined")}>家庭＋短租结余</button><button type="button" aria-pressed={metric === "comparableAssets"} className={metric === "comparableAssets" ? "selected" : ""} onClick={() => setMetric("comparableAssets")}>可对比净资产</button></div>
    {current && financeMetricValue(current, metric) === null && <p className="mf-summary-note">{metric === "combined" ? `本月收支尚未填齐，结余曲线暂不画本月点。${current.comparableComplete ? "已保存的资产余额已填齐，可切换「可对比净资产」查看。" : "可切换「可对比净资产」独立查看资产曲线；它只检查相关余额是否填齐。"}` : "本月相关余额尚未填齐，资产曲线暂不画本月点；收支曲线可独立查看。"}</p>}
    {valid.length ? <div className="mf-chart"><svg viewBox="0 0 760 230" role="img" aria-label={`近 ${range} 个月${metric === "combined" ? "家庭与短租结余" : "可对比净资产（已扣信用卡欠款）"}趋势，缺失和当前指标有待补项的月份留空；准确金额见下方表格。`}>
      <line x1="78" x2="720" y1={y(0)} y2={y(0)} stroke="#b7c8bc" strokeDasharray="4 3" />
      <text x="70" y="30" textAnchor="end">{money(high)}</text><text x="70" y="186" textAnchor="end">{money(low)}</text>
      {values.map((n, i) => <g key={months[i]}>{n !== null && <>{i > 0 && values[i - 1] !== null && <line x1={x(i - 1)} y1={y(values[i - 1]!)} x2={x(i)} y2={y(n)} stroke="#a91b43" strokeWidth="3" />}<circle cx={x(i)} cy={y(n)} r="4.5" fill="#a91b43"><title>{`${months[i]}：${money(n)}`}</title></circle></>}<text x={x(i)} y="215" textAnchor="middle">{months[i].slice(2)}</text></g>)}
    </svg>{valid.length === 1 && <p>当前指标只有 1 个月的数据填齐并保存；积累更多月份后才能观察趋势。</p>}</div> : <p className="mf-empty">当前指标还没有可显示的月份。相关项目填齐并保存后，图表会随月账更新；空月份不会画成零。</p>}
    <details className="mf-comparison"><summary>查看每月金额与本月对比</summary><div className="mf-table-scroll"><table><caption>{months.length ? `${months[0]} 至 ${month} · AUD` : "2026-09 以前仅作历史参考"}</caption><thead><tr><th>月份</th><th>状态</th><th>家庭结余</th><th>短租结余</th><th>合计结余</th><th>可对比净资产</th></tr></thead><tbody>{months.map(key => { const p = trends.find(t => t.month === key); return <tr key={key}><th>{key}</th><td>{!p ? "未填写" : p.summary.complete ? "已保存" : "已保存 · 待补"}{Boolean(p?.carriedInvestments) && ` · ${p!.carriedInvestments} 项投资沿用估值`}</td>{(["household", "rental", "combined", "comparableAssets"] as const).map(k => { const value = p ? financeMetricValue(p.summary, k) : null; return <td key={k}>{value === null ? "—" : money(value)}</td>; })}</tr>; })}</tbody></table></div>
      {readyComparisons.length > 0 && <div className="mf-table-scroll"><table><caption>{month} 与 {previous!.month} 的变化 · 仅两月均填齐的指标</caption><thead><tr><th>指标</th><th>本月</th><th>上月</th><th>金额变化</th></tr></thead><tbody>{readyComparisons.map(([label, a, b]) => <tr key={label}><th>{label}</th><td>{money(a)}</td><td>{money(b)}</td><td>{a > b ? "+" : ""}{money(a - b)}</td></tr>)}</tbody></table></div>}
      {readyComparisons.length === 0 && <p className="mf-summary-note">本月与上月均已保存后，分别比较已填齐的收支或资产指标；待补项不按零计算。</p>}
    </details>
    <div className="mf-analysis"><h3>本月观察 <small>自动规则分析 · 非 AI</small></h3><ul>{financeObservations(saved, previous).map(note => <li key={note}>{note}</li>)}</ul></div>
    <AIReportPanel scope={saved ? { kind: "finance", month, version: saved.version } : null} blockedReason={busy ? "月账正在读取或保存，请完成后再分析。" : dirty ? "本页有未保存修改，请先保存月账，再生成分析。" : !saved ? "本月还没有已保存月账。请先填写并保存，再使用 AI 分析。" : undefined} onBusy={onAIBusy} onDirty={onAIDirty} />
    <div className="mf-ai"><div><h3>也可以复制给 GPT</h3><p>复制已保存的月度收支及流动资金、股票基金、信用卡欠款汇总，粘贴到 GPT / Codex；不含固定资产、养老金数值、账户名称或月备注。复制不会自动发送或调用模型。</p></div><button type="button" disabled={!saved} onClick={() => void copy()}>复制月报给 GPT 分析</button></div>
    {copied && <p role="status" className="mf-notice">{copied}</p>}
    {showReport && <label className="mf-ai-report">将发送给 GPT 的内容（可先检查）<textarea aria-label="供 GPT 分析的月度汇总" readOnly rows={8} value={report} onFocus={e => e.target.select()} /></label>}
  </section>;
}
