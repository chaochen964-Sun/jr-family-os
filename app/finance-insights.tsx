"use client";
import { useState } from "react";
import { buildFinanceAIReport, financeComparison, financeObservations, financeSummary, shiftFinanceMonth, type FinanceMonth, type FinanceTrend } from "../lib/monthly-finance";
const money = (cents: number) => new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(cents / 100);
export function FinanceInsights({ month, saved, previous, trends, dirty }: { month: string; saved: FinanceMonth | null; previous: FinanceMonth | null; trends: FinanceTrend[]; dirty: boolean }) {
  const [range, setRange] = useState(6), [metric, setMetric] = useState<"combined" | "comparableAssets">("combined"), [copied, setCopied] = useState(""), [showReport, setShowReport] = useState(false);
  const months = Array.from({ length: range }, (_, i) => shiftFinanceMonth(month, i - range + 1));
  const values = months.map(key => { const point = trends.find(t => t.month === key); return point?.summary.complete ? point.summary[metric] : null; });
  const valid = values.filter((n): n is number => n !== null), low = Math.min(0, ...valid), high = Math.max(0, ...valid), extent = high - low || 100;
  const x = (i: number) => 78 + (i / (range - 1)) * 642, y = (n: number) => 34 + ((high - n) / extent) * 144;
  const diff = financeComparison(saved, previous), current = saved ? financeSummary(saved) : null, before = previous ? financeSummary(previous) : null;
  const report = saved ? buildFinanceAIReport(saved, trends) : "";
  const comparisons = current && before ? [
    ["家庭收入", current.sums.household_income, before.sums.household_income], ["家庭支出", current.sums.household_expense, before.sums.household_expense], ["家庭结余", current.household, before.household],
    ["短租收入", current.sums.rental_income, before.sums.rental_income], ["短租支出", current.sums.rental_expense, before.sums.rental_expense], ["短租结余", current.rental, before.rental], ["合计结余", current.combined, before.combined],
    ["流动资金", current.assetGroups.liquid, before.assetGroups.liquid], ["股票基金", current.assetGroups.investment, before.assetGroups.investment], ["可对比资产合计", current.comparableAssets, before.comparableAssets],
  ] as const : [];
  async function copy() {
    setShowReport(true);
    try { await navigator.clipboard.writeText(report); setCopied("月报已复制。粘贴到你常用的 GPT 对话即可分析；没有自动发送。"); }
    catch { setCopied("浏览器没有允许复制，请从下方月报中手动选择并复制。"); }
  }
  return <section className="mf-insights">
    <div className="mf-insight-title"><div><p>MONTHLY REVIEW</p><h3>每月对比与趋势</h3></div><div>{[6, 12].map(n => <button type="button" key={n} aria-pressed={range === n} onClick={() => setRange(n)}>近 {n} 个月</button>)}</div></div>
    <p className="mf-summary-note">只使用已保存且已核对的月账。资产对比＝流动资金＋股票基金，不含固定资产和养老金，也不扣负债。{dirty && "本页还有未保存修改，尚未计入这里。"}</p>
    <div className="mf-tabs"><button type="button" aria-pressed={metric === "combined"} className={metric === "combined" ? "selected" : ""} onClick={() => setMetric("combined")}>家庭＋短租结余</button><button type="button" aria-pressed={metric === "comparableAssets"} className={metric === "comparableAssets" ? "selected" : ""} onClick={() => setMetric("comparableAssets")}>流动资金＋股票基金</button></div>
    {valid.length ? <div className="mf-chart"><svg viewBox="0 0 760 230" role="img" aria-label={`近 ${range} 个月${metric === "combined" ? "家庭与短租结余" : "流动资金与股票基金合计"}趋势，缺失和未核对月份留空；准确金额见下方表格。`}>
      <line x1="78" x2="720" y1={y(0)} y2={y(0)} stroke="#b7c8bc" strokeDasharray="4 3" />
      <text x="70" y="30" textAnchor="end">{money(high)}</text><text x="70" y="186" textAnchor="end">{money(low)}</text>
      {values.map((n, i) => <g key={months[i]}>{n !== null && <>{i > 0 && values[i - 1] !== null && <line x1={x(i - 1)} y1={y(values[i - 1]!)} x2={x(i)} y2={y(n)} stroke="#a91b43" strokeWidth="3" />}<circle cx={x(i)} cy={y(n)} r="4.5" fill="#a91b43"><title>{`${months[i]}：${money(n)}`}</title></circle></>}<text x={x(i)} y="215" textAnchor="middle">{months[i].slice(2)}</text></g>)}
    </svg>{valid.length === 1 && <p>目前只有 1 个已核对月份；积累更多月份后才能观察趋势。</p>}</div> : <p className="mf-empty">这里还没有已核对月份。填好并保存后，图表会随月账更新；空月份不会画成零。</p>}
    <details className="mf-comparison"><summary>查看每月金额与本月对比</summary><div className="mf-table-scroll"><table><caption>所选月份及之前 {range - 1} 个月 · AUD</caption><thead><tr><th>月份</th><th>状态</th><th>家庭结余</th><th>短租结余</th><th>合计结余</th><th>流动资金＋股票基金</th></tr></thead><tbody>{months.map(key => { const p = trends.find(t => t.month === key); return <tr key={key}><th>{key}</th><td>{!p ? "未填写" : p.summary.complete ? "已核对" : "草稿"}</td>{(["household", "rental", "combined", "comparableAssets"] as const).map(k => <td key={k}>{p?.summary.complete ? money(p.summary[k]) : "—"}</td>)}</tr>; })}</tbody></table></div>
      {diff && <div className="mf-table-scroll"><table><caption>{month} 与 {previous!.month} 的变化 · 仅已核对项目</caption><thead><tr><th>指标</th><th>本月</th><th>上月</th><th>金额变化</th></tr></thead><tbody>{comparisons.map(([label, a, b]) => <tr key={label}><th>{label}</th><td>{money(a)}</td><td>{money(b)}</td><td>{a > b ? "+" : ""}{money(a - b)}</td></tr>)}</tbody></table></div>}
      {!diff && <p className="mf-summary-note">本月与上月均保存并标记已核对后，才显示逐项对比。</p>}
    </details>
    <div className="mf-analysis"><h3>本月观察 <small>自动规则分析 · 非 AI</small></h3><ul>{financeObservations(saved, previous).map(note => <li key={note}>{note}</li>)}</ul></div>
    <div className="mf-ai"><div><h3>交给 GPT 深入分析</h3><p>网页内 AI 尚未接通。可复制月度收支及流动资金、股票基金汇总，粘贴到 GPT / Codex；不含固定资产、养老金数值、账户名称或月备注。复制不会自动发送或调用模型。</p></div><button type="button" disabled={!saved} onClick={() => void copy()}>复制月报给 GPT 分析</button></div>
    {copied && <p role="status" className="mf-notice">{copied}</p>}
    {showReport && <label className="mf-ai-report">将发送给 GPT 的内容（可先检查）<textarea aria-label="供 GPT 分析的月度汇总" readOnly rows={8} value={report} onFocus={e => e.target.select()} /></label>}
  </section>;
}
