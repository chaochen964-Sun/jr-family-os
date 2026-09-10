"use client";

import { useState } from "react";
import { blankTaxCalculator, calculateTaxScenario, calculatorFormulaLines, type TaxCalculatorInput } from "../lib/tax-calculator";
const money = (cents: number) => new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(cents / 100);

export function TaxCalculator() {
  const [input,setInput] = useState(blankTaxCalculator);
  function edit(patch: Partial<TaxCalculatorInput>) { setInput(previous => ({ ...previous,...patch })); }
  return <section id="jr-tax-calculator" className="tax-calculator" aria-labelledby="tax-calculator-heading" tabIndex={-1}>
    <div className="mf-heading"><div><p>QUICK CALCULATOR · 2025–26 · AUD</p><h2 id="tax-calculator-heading">快速税务计算器</h2></div><button type="button" onClick={() => setInput(blankTaxCalculator())}>清空试算</button></div>
    <p className="tc-intro">随手输入数字，即时看公式和估算。这里只做临时试算，不读取或修改上方三人的记录；离开财务页面或刷新后清空。</p>
    <p className="tc-scope">固定假设：2025–26 财年，全年澳洲成年税务居民，普通收入。不是非居民、部分年度居民或特殊税率计算器。</p>
    <div className="tc-workspace"><div className="tc-inputs">
      <div className="mf-tabs" aria-label="试算方式"><button type="button" aria-pressed={input.mode === "total"} className={input.mode === "total" ? "selected" : ""} onClick={() => edit({ mode: "total" })}>直接填应税总额</button><button type="button" aria-pressed={input.mode === "parts"} className={input.mode === "parts" ? "selected" : ""} onClick={() => edit({ mode: "parts" })}>按收入与扣除相加</button></div>
      {input.mode === "total" ? <label className="tc-field"><span>全年总应税收入 · AUD</span><input type="text" inputMode="decimal" maxLength={40} value={input.taxable} placeholder="例如 90000" onChange={e => edit({ taxable: e.target.value })} /><small>已包括工资、Trust、租金等应税收入，并已减可抵税开销。不要填 Gross 或再次扣除费用。</small></label> : <><p className="tc-help">仅算下方分项，不再叠加另一种模式的总额。未填分项按 0 试算。</p><div className="tax-fields">{([
        ["salary","全年应税工资"], ["trust","Trust 应税分配"], ["rental","租金毛收入（本人份额）"], ["other","其他应税收入"], ["deductions","可抵税开销合计（本人份额）"],
      ] as const).map(([key,label]) => <label key={key}><span>{label} · AUD</span><input type="text" inputMode="decimal" maxLength={40} value={input[key]} placeholder="未填按 0 试算" onChange={e => edit({ [key]: e.target.value })} /></label>)}</div><p className="tc-help">Trust 用应税分配金额，不是现金到账；扣除须符合税务规则，不包含贷款本金或重复费用。Gross、RFBA 和资产余额不要作为额外收入加入。</p></>}
      <label className="tc-field"><span>Medicare levy 试算口径</span><select value={input.medicare} onChange={e => edit({ medicare: e.target.value as TaxCalculatorInput["medicare"] })}><option value="ordinary">普通个人口径（计入基本 levy）</option><option value="unknown">待确认（仅看所得税，不计 levy）</option><option value="exempt">假设全年完全豁免基本 levy</option></select><small>普通口径未算家庭减免、SAPTO 较高门槛或部分年度豁免；私人住院险不等于基本 levy 豁免。</small></label>
    </div><TaxCalculatorResult input={input} /></div>
    <p className="tax-warning">本工具包含居民阶梯所得税、LITO 及所选基本 Medicare。未计算 MLS、HELP / HECS、SAPTO、小企业及 franking / 海外税收抵免或特殊税率收入。RFBA 可能影响 MLS / HELP。试算不是最终补税、退款或到手收入，报税前请由注册税务代理核实。</p>
  </section>;
}

export function TaxCalculatorResult({ input }: { input: TaxCalculatorInput }) {
  let scenario: ReturnType<typeof calculateTaxScenario> = null, error = "";
  try { scenario = calculateTaxScenario(input); } catch (e) { error = e instanceof Error ? e.message : "请核对金额"; }
  if (error) return <div className="tc-result"><p className="mf-error" role="alert">{error}</p><p>修正后会重新计算；不显示上一次的过期结果。</p></div>;
  if (!scenario) return <div className="tc-result tc-empty" aria-live="polite"><h3>输入金额，查看税额</h3><p>全年金额可以填整数或两位小数。填 0 会计算零收入；留空则等待输入。</p><p>各档税率只作用于该档内的收入，不会把全部收入按最高一档计税。</p></div>;
  const r = scenario.result, lines = calculatorFormulaLines(scenario,input.medicare);
  return <div className="tc-result" aria-live="polite" aria-label="临时试算结果">
    <div className="tc-answer"><span>基础税额估算 · 全年</span><strong>{money(r.subtotalCents)}</strong><small>{r.medicareCents === null ? "不含 Medicare · 待确认" : input.medicare === "exempt" ? "含 LITO · 按基本 levy 全年豁免假设" : "含 LITO 与普通个人基本 Medicare"}</small></div>
    <p className="tc-rate">当前最高适用所得税档：{r.marginalRate}%。只适用于落入该档的部分，不是全部收入的税率。</p>
    <h3>计算过程</h3>
    <ol className="tc-formulas"><li><strong>总应税收入</strong><p>{input.mode === "parts" ? `max(0, ${money(scenario.income)} − ${money(scenario.deductions)}) = ${money(scenario.taxableCents)}` : `直接使用已扣除费用的总额 ${money(scenario.taxableCents)}`}</p><small>以整澳元计算：{money(r.taxable * 100)}；忽略不足一澳元的部分。</small></li>
      <li><strong>阶梯所得税</strong><div className="tc-band-list">{r.bands.map(b => <div key={b.lower}><span>{b.upper === null ? `超过 ${money(b.lower * 100)}` : `${money(b.lower * 100)} 至 ${money(b.upper * 100)}`}</span><span>{money(b.amountCents)} × {b.rate}% = {money(b.taxCents)}</span></div>)}</div><p>各档相加 = {money(r.baseCents)}</p></li>
      <li><strong>减：低收入抵免 LITO</strong><p>{lines.lito}</p><p>实际可用：{lines.usedLito}</p><small>抵免最多抵至所得税为 0，不抵 Medicare，也不会产生负所得税。</small></li>
      <li><strong>加：Medicare 基本 levy</strong><p>{lines.levy}</p></li>
      <li><strong>基础税额小计</strong><p>{lines.total}</p></li></ol>
    {scenario.deductions > scenario.income && <p className="mf-summary-note">扣除超过收入，当前按应税收入 0 试算；不判断亏损能否当年抵扣或结转。</p>}
  </div>;
}
