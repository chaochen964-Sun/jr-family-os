"use client";

import { useState } from "react";
import { blankTaxCalculator, calculateTaxScenario, calculatorFormulaLines, type TaxCalculatorInput, blankRentalProperty, rentalExpenseFields, calculateRentalProperty, calculateQldLandTax, type RentalProperty } from "../lib/tax-calculator";
const money = (cents: number) => new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(cents / 100);

export function TaxCalculator() {
  const [input,setInput] = useState<TaxCalculatorInput>(() => ({ ...blankTaxCalculator(), mode: "rental", properties: [blankRentalProperty()] }));
  const [landValue, setLandValue] = useState("");
  const [landEligible, setLandEligible] = useState(false);
  function edit(patch: Partial<TaxCalculatorInput>) { setInput(previous => ({ ...previous,...patch })); }
  return <section id="jr-tax-calculator" className="tax-calculator" aria-labelledby="tax-calculator-heading" tabIndex={-1}>
    <div className="mf-heading"><div><p>RENTAL & TAX · 2025–26 · AUD</p><h2 id="tax-calculator-heading">快速税务计算器 · 出租房明细</h2></div><button type="button" onClick={() => { setInput(blankTaxCalculator()); setLandValue(""); setLandEligible(false); }}>清空试算</button></div>
    <p className="tc-intro">按房屋填写全年租金与费用，查看本人租赁净收益及所得税估算。这里只做临时试算，不读取或修改上方三人的记录；离开财务页面或刷新后清空。</p>
    <p className="tc-scope">固定假设：2025–26 财年，全年澳洲成年税务居民，普通收入。不是非居民、部分年度居民或特殊税率计算器。</p>
    <div className="tc-workspace"><div className="tc-inputs">
      <div className="mf-tabs" aria-label="试算方式"><button type="button" aria-pressed={input.mode === "rental"} className={input.mode === "rental" ? "selected" : ""} onClick={() => edit({ mode: "rental", properties: input.properties ?? [blankRentalProperty()] })}>工资＋出租房明细</button><button type="button" aria-pressed={input.mode === "total"} className={input.mode === "total" ? "selected" : ""} onClick={() => edit({ mode: "total" })}>直接填应税总额</button><button type="button" aria-pressed={input.mode === "parts"} className={input.mode === "parts" ? "selected" : ""} onClick={() => edit({ mode: "parts" })}>按收入与扣除相加</button></div>
      {input.mode === "total" ? <label className="tc-field"><span>全年总应税收入 · AUD</span><input type="text" inputMode="decimal" maxLength={40} value={input.taxable} placeholder="例如 90000" onChange={e => edit({ taxable: e.target.value })} /><small>已包括工资、Trust、租金等应税收入，并已减可抵税开销。不要填 Gross 或再次扣除费用。</small></label> : <><p className="tc-help">仅算下方分项，不再叠加另一种模式的总额。未填分项按 0 试算。</p><div className="tax-fields">{([
        ["salary","全年应税工资"], ["trust","Trust 应税分配"], ["rental","租金毛收入（本人份额）"], ["other","其他应税收入"], ["deductions","可抵税开销合计（本人份额）"],
      ] as const).filter(([key]) => input.mode !== "rental" || key !== "rental").map(([key,label]) => <label key={key}><span>{input.mode === "rental" && key === "deductions" ? "其他可扣除费用（不含下方出租房费用）" : label} · AUD</span><input type="text" inputMode="decimal" maxLength={40} value={input.mode === "rental" && key === "deductions" ? input.nonRentalDeductions ?? "" : input[key]} placeholder="未填按 0 试算" onChange={e => edit({ [input.mode === "rental" && key === "deductions" ? "nonRentalDeductions" : key]: e.target.value })} /></label>)}</div><p className="tc-help">Trust 用应税分配金额，不是现金到账；扣除须符合税务规则，不包含贷款本金或重复费用。Gross、RFBA 和资产余额不要作为额外收入加入。</p>{input.mode === "rental" && <RentalWorksheet properties={input.properties ?? []} onChange={properties => edit({ properties })} />}</>}
      <label className="tc-field"><span>Medicare levy 试算口径</span><select value={input.medicare} onChange={e => edit({ medicare: e.target.value as TaxCalculatorInput["medicare"] })}><option value="ordinary">普通个人口径（计入基本 levy）</option><option value="unknown">待确认（仅看所得税，不计 levy）</option><option value="exempt">假设全年完全豁免基本 levy</option></select><small>普通口径未算家庭减免、SAPTO 较高门槛或部分年度豁免；私人住院险不等于基本 levy 豁免。</small></label>
    </div><TaxCalculatorResult input={input} /></div>
    <QldLandTax value={landValue} onChange={setLandValue} eligible={landEligible} onEligible={setLandEligible} />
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
    {scenario.portfolio && <div className="tc-rental-summary"><h3>出租房汇总 · 本人份额</h3><p>租金收入 {money(scenario.portfolio.income)} − 扣除 {money(scenario.portfolio.deductions)} = <strong>{money(scenario.portfolio.income - scenario.portfolio.deductions)}</strong></p><small>负数表示租赁亏损；按输入费用均可当年扣除的假设并入本次试算，不代表已确认扣除资格。</small></div>}
    <h3>计算过程</h3>
    <ol className="tc-formulas"><li><strong>总应税收入</strong><p>{input.mode !== "total" ? `max(0, ${money(scenario.income)} − ${money(scenario.deductions)}) = ${money(scenario.taxableCents)}` : `直接使用已扣除费用的总额 ${money(scenario.taxableCents)}`}</p><small>以整澳元计算：{money(r.taxable * 100)}；忽略不足一澳元的部分。</small></li>
      <li><strong>阶梯所得税</strong><div className="tc-band-list">{r.bands.map(b => <div key={b.lower}><span>{b.upper === null ? `超过 ${money(b.lower * 100)}` : `${money(b.lower * 100)} 至 ${money(b.upper * 100)}`}</span><span>{money(b.amountCents)} × {b.rate}% = {money(b.taxCents)}</span></div>)}</div><p>各档相加 = {money(r.baseCents)}</p></li>
      <li><strong>减：低收入抵免 LITO</strong><p>{lines.lito}</p><p>实际可用：{lines.usedLito}</p><small>抵免最多抵至所得税为 0，不抵 Medicare，也不会产生负所得税。</small></li>
      <li><strong>加：Medicare 基本 levy</strong><p>{lines.levy}</p></li>
      <li><strong>基础税额小计</strong><p>{lines.total}</p></li></ol>
    {scenario.deductions > scenario.income && <p className="mf-summary-note">扣除超过收入，当前按应税收入 0 试算；不判断亏损能否当年抵扣或结转。</p>}
  </div>;
}


function RentalWorksheet({ properties, onChange }: { properties: RentalProperty[]; onChange: (p: RentalProperty[]) => void }) {
  const edit = (index: number, patch: Partial<RentalProperty>) => onChange(properties.map((p, i) => i === index ? { ...p, ...patch } : p));
  return <div className="tc-rentals"><h3>出租房收支 · 2025–26</h3>
    <p className="tc-help">租金填整套房实际毛收入，包含相关租赁收入，不要先减中介费。费用可选择整套房金额或已归属本人的金额，避免重复分摊。</p>
    {properties.map((property, index) => <fieldset className="tc-property" key={index}><legend>出租房 {index + 1}</legend>
      <div className="tax-fields"><label><span>房屋简称（无需地址）</span><input value={property.name} maxLength={80} onChange={e => edit(index, { name: e.target.value })} /></label>
      <label><span>本人产权比例 %</span><input inputMode="decimal" value={property.share} maxLength={6} onChange={e => edit(index, { share: e.target.value })} /><small>按法律产权比例填写。</small></label>
      <label><span>整套房全年租金毛收入 · AUD</span><input inputMode="decimal" value={property.rent} maxLength={40} placeholder="没有收入填 0" onChange={e => edit(index, { rent: e.target.value })} /></label></div>
      <details className="tc-expense-details" open><summary>费用明细与分摊</summary><p className="tc-help">每项“可扣除比例”需结合出租期间、私人用途及费用性质核对；不能把所有费用统一按出租天数相乘。已填分摊后金额时比例填 100%。空白按 0 试算，尚未确认的费用不要当作已确认扣除。</p>
      {rentalExpenseFields.map(([key, label]) => {
        const expense = property.expenses[key];
        const update = (patch: Partial<typeof expense>) => edit(index, { expenses: { ...property.expenses, [key]: { ...expense, ...patch } } });
        return <div className="tc-expense-row" key={key}><label><span>{label} · AUD</span><input inputMode="decimal" value={expense.amount} maxLength={40} placeholder="未填按 0" onChange={e => update({ amount: e.target.value })} /></label>
          <label><span>金额口径</span><select value={expense.basis} onChange={e => update({ basis: e.target.value as "property" | "personal" })}><option value="property">整套房（再乘产权比例）</option><option value="personal">本人金额（不再乘产权）</option></select></label>
          <label><span>可扣除比例 %</span><input inputMode="decimal" maxLength={6} value={expense.percent} onChange={e => update({ percent: e.target.value })} /></label></div>;
      })}<p className="tc-help">地税默认填本人评税单中归属这套房、符合本财年扣除时点的金额；多套房分配合计不能重复。贷款仅填利息；若为单独购买本人份额的借款，选择本人金额。折旧与资本工程只填报告已核定的本年度扣除额，不填购置或装修总价。</p></details>
      <RentalPropertyResult property={property} />
      <button type="button" onClick={() => onChange(properties.filter((_, i) => i !== index))}>移除出租房 {index + 1}</button>
    </fieldset>)}
    <button type="button" disabled={properties.length >= 20} onClick={() => onChange([...properties, blankRentalProperty()])}>＋ 添加出租房</button>
    <p className="tc-help">混合自住、低价租给亲友、初始维修、资本改善、空地或复杂借款需要会计核对。本页不自动判断费用资格或计算房产出售 CGT。<a href="https://www.ato.gov.au/forms-and-instructions/rental-properties-2025">ATO 出租房指南</a></p>
  </div>;
}

export function RentalPropertyResult({ property }: { property: RentalProperty }) {
  try {
    const result = calculateRentalProperty(property);
    if (!result.entered) return <p className="tc-help">填写租金或费用后显示本人的租赁结果。</p>;
    return <div className="tc-property-result" aria-live="polite"><p>本人收入 {money(result.income)} − 本人扣除 {money(result.deductions)} = <strong>{money(result.net)}</strong></p>
      {result.expenses.some(e => e.needsReview) && <small>含分摊或需核对费用：{result.expenses.filter(e => e.needsReview).map(e => e.label).join("、")}。请保留凭证及计算依据，交会计核实。</small>}</div>;
  } catch (e) { return <p className="mf-error" role="alert">{e instanceof Error ? e.message : "请核对出租房输入"}</p>; }
}

export function QldLandTax({ value, onChange, eligible, onEligible }: { value: string; onChange: (v: string) => void; eligible: boolean; onEligible: (v: boolean) => void }) {
  let result: ReturnType<typeof calculateQldLandTax> = null, error = "";
  if (eligible) { try { result = calculateQldLandTax(value); } catch (e) { error = e instanceof Error ? e.message : "请核对土地价值"; } }
  return <details className="tc-land-tax"><summary>昆州地税独立估算</summary>
    <p>使用昆州个人税率（核对日期：2026-09-11）。以相关年度 6 月 30 日午夜的持有情况评税，不适用公司、Trust 或 absentee。这里的结果不自动计入上方出租房费用。</p>
    <label className="tc-land-eligibility"><input type="checkbox" checked={eligible} onChange={e => onEligible(e.target.checked)} />我符合昆州普通个人土地持有人口径（非 Trustee／Absentee）</label>
    <label className="tc-field"><span>本人名下昆州应税土地价值合计 · AUD</span><input inputMode="decimal" value={value} maxLength={40} placeholder="例如 680000" onChange={e => onChange(e.target.value)} /><small>使用 QRO 的 taxable value，合计本人独有土地及共有份额，并先扣除获准豁免。不填房屋市价、买入价或租金；不要重复乘产权比例。不要假设自住房一定全部豁免。</small></label>
    {!eligible ? <p>确认适用口径后显示估算。</p> : error ? <p role="alert" className="mf-error">{error}</p> : result ? <div className="tc-property-result" aria-live="polite"><strong>预计地税 {money(result.cents)}</strong><p>{result.rate === 0 ? "应税土地价值低于 $600,000，按此口径估算为 0。" : `${money(result.base * 100)} ＋ ${money(result.excess * 100)} × ${result.rate}% = ${money(result.cents)}`}</p></div> : <p>填写合计土地价值后显示估算。</p>}
    <p className="tc-help">最终以 QRO 评税为准。所得税中的地税扣除还涉及归属房屋及扣除时点，不能直接把本估算重复填入每套房。<a href="https://qro.qld.gov.au/land-tax/calculate/individual/">查看 QRO 税率及适用范围</a></p>
  </details>;
}
