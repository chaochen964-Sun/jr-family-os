"use client";

import { useEffect, useRef, useState } from "react";
import { blankTaxRecord, estimateAnnualTax, fromTaxDraft, restoreTaxDraft, taxPeople, taxYear, toTaxDraft, type TaxCategory, type TaxDraft, type TaxPerson, type TaxRecord } from "../lib/annual-tax";
import { TaxCalculator } from "./tax-calculator";

const money = (cents: number) => new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(cents / 100);
const when = (s: string) => new Intl.DateTimeFormat("zh-CN", { timeZone: "Australia/Brisbane", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(s));
const groups: { category: TaxCategory; title: string; hint: string; placeholder: string }[] = [
  { category: "trust", title: "店铺 Trust 应税分配", hint: "填分配报表中归属于本人的应税金额，不是银行到账分红。含资本利得、franking credits 等复杂成分，请让会计确认应税金额；本版不计算相关税收抵免。", placeholder: "例如：示例商店 Trust · 本人份额" },
  { category: "rental_income", title: "租金收入", hint: "填写本财年本人份额的税务毛收入；共同持有房产不要每人重复填全部金额。", placeholder: "例如：示例房源 B · 本人租金份额" },
  { category: "rental_deduction", title: "租赁可抵税开销", hint: "只填本财年本人可申报的份额，不等于月账中的全部支出。贷款本金不可作为租赁扣除；利息、维修、资本支出和私人使用比例请按税务规则核对。", placeholder: "例如：房屋清洁 · 可扣除份额" },
  { category: "other_income", title: "其他应税收入", hint: "例如银行利息、股票/基金应税收入。不要填投资账户余额或养老金余额，也不要重复添加工资、Trust、租金。", placeholder: "例如：银行利息" },
  { category: "other_deduction", title: "其他可抵税开销", hint: "填写经核实可申报的扣除，不是所有家庭支出；雇主报销部分和已计入租赁扣除的费用不要再填。", placeholder: "例如：工作相关费用 · 可扣除部分" },
];
type History = { version: number; created_at: string; reviewed: number };
async function requestTax(url: string, options?: RequestInit) {
  const controller = new AbortController(), timer = window.setTimeout(() => controller.abort(),20000);
  try {
    const response = await fetch(url,{ ...options, signal: controller.signal, cache: "no-store" });
    let body; try { body = await response.json(); } catch { throw new Error("未收到可读取的结果，请确认登录后重试。输入仍保留。"); }
    if (!response.ok) throw new Error(body.error || "税务记录暂时不可用");
    return body;
  } finally { window.clearTimeout(timer); }
}

export function AnnualTax() {
  const [person, setPerson] = useState<TaxPerson>("Taylor");
  return <div className="jr-finance jr-tax">
    <div className="mf-heading"><div><p>ANNUAL TAX · AUD · 2025–26</p><h2>家庭税务估算</h2></div><span>私密记录 · 每人独立保存</span></div>
    <div className="mf-monthbar"><strong>2025 年 7 月 1 日 → 2026 年 6 月 30 日</strong><small>独立于月账，不自动导入或重复计算每月余额</small></div>
    <p className="mf-summary-note">三位成年人分别估算，不把全家收入合并套用一个税率。请先确认每人的税务居民身份；本版仅估算全年澳洲成年税务居民的普通所得税。</p>
    <p className="tc-jump"><a href="#jr-tax-calculator">只想试几个数字？跳到下方快速税务计算器 ↓</a></p>
    <div className="mf-tabs" aria-label="选择税务成员">{taxPeople.map(p => <button key={p} type="button" aria-pressed={p === person} className={p === person ? "selected" : ""} onClick={() => setPerson(p)}>{p}</button>)}</div>
    {taxPeople.map(p => <div key={p} hidden={p !== person}><TaxEditor person={p} /></div>)}
    <TaxCalculator />
    <TaxRules />
  </div>;
}

function TaxEditor({ person }: { person: TaxPerson }) {
  const [draft,setDraft] = useState<TaxDraft | null>(null), [saved,setSaved] = useState<TaxRecord | null>(null);
  const [history,setHistory] = useState<History[]>([]), [busy,setBusy] = useState(false), [dirty,setDirty] = useState(false);
  const [error,setError] = useState(""), [notice,setNotice] = useState(""), [storageOk,setStorageOk] = useState(true), [reload,setReload] = useState(0);
  const live = useRef(true), retry = useRef<{ fingerprint: string; id: string } | null>(null);
  const storageKey = `jr-tax-draft:${taxYear}:${person}`, url = `/api/tax?year=${taxYear}&person=${person}`;
  useEffect(() => { live.current = true; return () => { live.current = false; }; },[]);
  useEffect(() => {
    let active = true;
    requestTax(url).then(result => {
      if (!active) return;
      let cached: TaxDraft | null = null;
      try { cached = restoreTaxDraft(sessionStorage.getItem(storageKey),person); } catch { setStorageOk(false); }
      setSaved(result.data); setHistory(result.history); setDraft(cached || toTaxDraft(result.data || blankTaxRecord(person))); setDirty(Boolean(cached)); setError("");
      if (cached) setNotice(cached.version === (result.data?.version || 0) ? "已找回本设备未保存的输入，请核对后保存。" : "本设备草稿与云端版本不同，输入已保留。请先对照保存记录，不会自动覆盖。");
    }).catch(e => { if (active) setError(e.message || "读取失败"); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  },[person,url,storageKey,reload]);
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload",guard); return () => window.removeEventListener("beforeunload",guard);
  },[dirty]);
  function keep(next: TaxDraft) {
    setDraft(next); setDirty(true); setError(""); setNotice("");
    try { sessionStorage.setItem(storageKey,JSON.stringify(next)); } catch { setStorageOk(false); }
  }
  function edit(patch: Partial<TaxDraft>) { if (draft) keep({ ...draft,...patch,reviewed: false }); }
  function add(category: TaxCategory) {
    if (!draft) return;
    if (draft.entries.length >= 100) { setError("每位成员每个财年最多 100 项。"); return; }
    edit({ entries: [...draft.entries,{ key: crypto.randomUUID(), category, name: "", amount: "" }] });
  }
  function refresh() {
    if (busy || (dirty && !window.confirm(`重新读取会放弃 ${person} 尚未保存的输入，确定吗？`))) return;
    try { sessionStorage.removeItem(storageKey); } catch { setError("无法清除本机暂存草稿，已保留输入。请先保存或复制内容。"); return; }
    setBusy(true); setNotice(""); setError(""); setReload(n => n + 1);
  }
  async function save() {
    if (!draft || busy) return;
    setError(""); setNotice("");
    try {
      const data = fromTaxDraft(draft), fingerprint = JSON.stringify(data);
      if (retry.current?.fingerprint !== fingerprint) retry.current = { fingerprint, id: crypto.randomUUID() };
      setBusy(true);
      const result = await requestTax("/api/tax",{ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...data,requestId: retry.current.id }) });
      if (!live.current) return;
      const value = result.data as TaxRecord;
      setDraft(toTaxDraft(value)); setSaved(value); setDirty(false); retry.current = null;
      setHistory(list => [{ version: value.version, created_at: value.savedAt!, reviewed: value.reviewed ? 1 : 0 },...list.filter(r => r.version !== value.version)].slice(0,12));
      try { if (sessionStorage.getItem(storageKey) === JSON.stringify(draft)) sessionStorage.removeItem(storageKey); } catch { /* Server copy remains authoritative. */ }
      setNotice(`${person} · 2025–26 已保存。登录同一账号的手机和电脑可以读取。`);
    } catch (e) { if (live.current) setError(e instanceof Error && e.name !== "AbortError" ? e.message : "网络未确认保存结果，输入仍保留。请重试，不会重复添加。"); }
    finally { if (live.current) setBusy(false); }
  }
  async function restore(version: number) {
    if (busy || !window.confirm(`将 ${person} 第 ${version} 版载入为草稿？本页未保存输入会被替换；云端要再次保存才会改变。`)) return;
    setBusy(true); setError("");
    try {
      const [old,latest] = await Promise.all([requestTax(`${url}&version=${version}`),requestTax(url)]);
      if (!live.current) return;
      setSaved(latest.data); setHistory(latest.history);
      keep({ ...toTaxDraft(old.data),version: latest.data?.version || 0, reviewed: false }); setNotice("已载入历史记录。核对并保存后会新增版本。");
    } catch (e) { if (live.current) setError(e instanceof Error ? e.message : "历史记录读取失败"); }
    finally { if (live.current) setBusy(false); }
  }
  if (!draft) return <section className="mf-loading" aria-live="polite">{error || `正在读取 ${person} 的税务记录…`}{error && <button type="button" disabled={busy} onClick={refresh}>重新读取</button>}</section>;
  let calculation: ReturnType<typeof estimateAnnualTax> | null = null, invalid = "";
  try { calculation = estimateAnnualTax(fromTaxDraft({ ...draft,reviewed: false })); } catch (e) { invalid = e instanceof Error ? e.message : "请核对金额格式"; }
  const field = (key: "gross" | "salary" | "rfba" | "withheld", title: string, hint: string) => <label><span>{title} · AUD</span><input type="text" inputMode="decimal" maxLength={40} value={draft[key]} placeholder={key === "salary" ? "没有工资填 0" : "可稍后补充"} onChange={e => edit({ [key]: e.target.value })} /><small>{hint}</small></label>;
  return <>
    <div className="mf-state"><span className={dirty ? "mf-unsaved" : ""}>{dirty ? `${person} · 有未保存修改` : saved ? `${person} · 已保存 ${when(saved.savedAt!)}` : `${person} · 尚未填写`}</span><button type="button" disabled={busy} onClick={refresh}>重新读取</button></div>
    {error && <p className="mf-error" role="alert">{error}</p>}{notice && <p className="mf-notice" role="status">{notice}</p>}
    {!storageOk && <p className="mf-error">本机暂存不可用，请保存后再离开；切换姓名不会清除当前输入。</p>}
    <form onSubmit={e => { e.preventDefault(); void save(); }}><fieldset className="mf-fieldset" disabled={busy}>
      <section className="mf-ledger">
        <h3>{person} · 全年工资与税务身份</h3>
        <div className="tax-fields">
          <label><span>税务居民身份</span><select value={draft.residency} onChange={e => edit({ residency: e.target.value as TaxRecord["residency"] })}><option value="unknown">待确认（先记录，不套用税率）</option><option value="resident">确认：全年澳洲成年税务居民</option><option value="other">非居民 / 部分年度 / 其他情况</option></select><small>国籍、居住地址或 Medicare 卡不能单独决定税务居民身份。</small></label>
          <label><span>Medicare levy 估算口径</span><select value={draft.medicare} onChange={e => edit({ medicare: e.target.value as TaxRecord["medicare"] })}><option value="unknown">待确认，暂不计算</option><option value="ordinary">普通个人口径（不含家庭 / SAPTO 减免）</option><option value="exempt">已确认：全年完全豁免基本 levy</option></select><small>有私人住院险不等于豁免基本 levy；部分年度豁免请选择待确认。</small></label>
          {field("gross","全年 Gross 工资（参考）","只记录，不加入税额。若金额含雇主 super 或其他福利，请在备注说明。")}
          {field("salary","全年应税工资 Taxable salary","仅工资的应税部分，不是整份报税表最终 taxable income。会再加下面的 Trust、租金和其他收入。")}
          {field("rfba","Reportable fringe benefits（RFBA）","按 income statement 的报告金额填写；不等于 gross 减 taxable。不加入普通所得税或基本 Medicare，但可能影响 MLS / HELP。")}
          {field("withheld","全年已预缴 PAYG / Tax withheld","可填工资预扣税＋本人 PAYG instalments；同一金额只计一次。不包含 franking credits 等抵免。")}
        </div>
      </section>
      <div className="mf-ledgers tax-ledgers">{groups.map(group => <section key={group.category} className="mf-ledger"><div className="mf-ledger-head"><div><h3>{group.title}</h3><p>{group.hint}</p></div></div>
        {!draft.entries.some(e => e.category === group.category) && <p className="mf-empty">暂无项目。有此类收入或扣除时，点击下方添加。</p>}
        {draft.entries.filter(e => e.category === group.category).map((entry,index) => <div className="mf-entry" key={entry.key}>
          <label><span>项目名称 {index + 1}</span><input maxLength={160} value={entry.name} placeholder={group.placeholder} onChange={e => edit({ entries: draft.entries.map(row => row.key === entry.key ? { ...row,name: e.target.value } : row) })} /></label>
          <label><span>全年本人金额 · AUD</span><input type="text" inputMode="decimal" maxLength={40} value={entry.amount} placeholder="未填" onChange={e => edit({ entries: draft.entries.map(row => row.key === entry.key ? { ...row,amount: e.target.value } : row) })} /></label>
          <button type="button" className="mf-remove" aria-label={`移除${entry.name || "未命名税务项目"}`} onClick={() => { if (window.confirm(`移除「${entry.name || "未命名项目"}」？已保存的历史版本仍会保留。`)) edit({ entries: draft.entries.filter(row => row.key !== entry.key) }); }}>移除</button>
        </div>)}<button type="button" className="mf-add" onClick={() => add(group.category)}>＋ 添加{group.title}项目</button>
      </section>)}</div>
      <section className="mf-close"><label className="mf-month-note">{person} · 财年备注<textarea rows={2} maxLength={3000} value={draft.note} onChange={e => edit({ note: e.target.value })} placeholder="待会计核实的分配、扣除、配偶资料、特殊抵免等。不需要填写 TFN 或银行卡号。" /></label><label className="mf-reviewed"><input type="checkbox" checked={draft.reviewed} onChange={e => keep({ ...draft,reviewed: e.target.checked })} /><span>已核对本人的全年应税项目及扣除，无发生额的类别确实为空</span></label><small>这不是报税申报，也不会发送给 ATO。可以先保存草稿。</small></section>
      <TaxEstimate calculation={calculation} invalid={invalid} reviewed={draft.reviewed} medicare={draft.medicare} person={person} />
      <div className="mf-savebar"><div><strong>{dirty ? "修改尚未保存" : saved ? `${person} · 第 ${saved.version} 版` : "新税务记录"}</strong><small>逐人保存 · 手机和电脑读取同一份记录</small></div><button type="submit" className="primary">{busy ? "保存 / 读取中…" : `保存 ${person} 税务`}</button></div>
    </fieldset></form>
    <details className="mf-history"><summary>{person} 的保存记录 · {history.length ? `最近 ${history.length} 版` : "尚未保存"}</summary>{history.map(r => <div key={r.version}><span>第 {r.version} 版 · {when(r.created_at)} · {r.reviewed ? "已核对" : "草稿"}</span><button type="button" disabled={busy} onClick={() => void restore(r.version)}>载入为草稿</button></div>)}<p>历史版本不会覆盖月账或其他成员。载入后再次保存，才会更新云端。</p></details>
  </>;
}

export function TaxEstimate({ calculation: c, invalid, reviewed, medicare, person }: { calculation: ReturnType<typeof estimateAnnualTax> | null; invalid: string; reviewed: boolean; medicare: TaxRecord["medicare"]; person: string }) {
  return <section className="tax-estimate" aria-label={`${person} 税务估算`}><div className="mf-heading"><h3>{person} · 基础税额估算</h3><span>{reviewed ? "输入已核对" : "草稿预览 · 输入待核对"}</span></div>
    {invalid ? <p className="mf-error">{invalid}</p> : !c?.ready ? <p>{c?.missing ? "请填应税工资（没有填 0），并补齐已添加项目的名称与金额。" : "确认全年澳洲成年税务居民身份后显示估算。其他身份可保存资料，但本版不套用居民税率。"}</p> : <>
      <dl className="tax-breakdown"><div><dt>工资＋Trust＋租金＋其他应税收入</dt><dd>{money(c.income)}</dd></div><div><dt>减：可抵税开销</dt><dd>{money(c.deductions)}</dd></div><div><dt>估算总应税收入（不低于 0）</dt><dd>{money(c.taxableCents)}</dd></div><div><dt>居民阶梯所得税 · 边际档 {c.marginalRate}%</dt><dd>{money(c.baseCents)}</dd></div><div><dt>减：实际使用的低收入抵免 LITO</dt><dd>{money(c.litoCents)}</dd></div><div><dt>基础所得税（扣 LITO 后）</dt><dd>{money(c.incomeTaxCents)}</dd></div><div><dt>Medicare 基本 levy{medicare === "ordinary" ? " · 个人口径" : medicare === "exempt" ? " · 按你确认的全年豁免" : ""}</dt><dd>{c.medicareCents === null ? "待确认 · 未包含" : money(c.medicareCents)}</dd></div><div className="tax-total"><dt>已计算税额小计{c.medicareCents === null ? "（不含 Medicare）" : ""}</dt><dd>{money(c.subtotalCents)}</dd></div></dl>
      {c.afterWithheldCents !== null && <p className="tax-payg">基础税额小计 − 已预缴：{money(c.afterWithheldCents)}。{c.afterWithheldCents < 0 ? "负值只说明已预缴超过当前小计，并非确定退款。" : "这不是最终需补缴金额。"}</p>}
      {medicare === "ordinary" && <p className="mf-summary-note">Medicare 暂按普通个人门槛估算，未计算家庭减免、SAPTO 较高门槛或部分年度豁免；符合条件时实际 levy 可能更低。</p>}
      {c.deductions > c.income && <p className="mf-summary-note">扣除超过所填收入，应税收入暂按 0；未判断亏损可否当年抵扣、递延或结转，请交会计核实。</p>}
    </>}
    <div className="tax-warning"><strong>尚未计算，不能当作 0：</strong>Medicare levy surcharge（MLS）、HELP / HECS 等学习贷款、SAPTO、小企业所得税抵免、franking / 海外税收抵免及特殊税率收入。RFBA 可能影响 MLS 和 HELP。当前是基础估算，不是最终税单；报税前请由注册税务代理核实。</div>
  </section>;
}

function TaxRules() {
  return <details className="mf-help"><summary>2025–26 税率、计算口径与官方依据</summary>
    <p>本财年固定为 2025-07-01 至 2026-06-30；不会误用 2026–27 的税率。未发送给 AI 或 ATO，不消耗模型 token。</p>
    <div className="mf-table-scroll"><table><caption>全年成年澳洲居民普通所得税（不含 levy / surcharge）</caption><thead><tr><th>总应税收入 AUD</th><th>税额</th></tr></thead><tbody><tr><th>0–18,200</th><td>0</td></tr><tr><th>18,201–45,000</th><td>超过 18,200 部分 × 16%</td></tr><tr><th>45,001–135,000</th><td>4,288 ＋ 超过 45,000 部分 × 30%</td></tr><tr><th>135,001–190,000</th><td>31,288 ＋ 超过 135,000 部分 × 37%</td></tr><tr><th>190,001 以上</th><td>51,638 ＋ 超过 190,000 部分 × 45%</td></tr></tbody></table></div>
    <p>LITO 最高 $700，随应税收入增加逐步减少，只抵减所得税，不制造负所得税。Medicare 普通个人门槛为 $28,011，之后按超出部分的 10% 递增，至 $35,013；更高收入按 2%。应税收入按整澳元计算，估算与 ATO 最终舍入可能有小额差异。</p>
    <p>三位成员不是同一纳税主体；Medicare 家庭口径也不是把三个成年人全部相加。月度财务金额不会自动搬入这里，避免余额、贷款本金与税务收支混用。</p>
    <p>规则核对：2026-09-09。官方依据：<a href="https://www.legislation.gov.au/C2004A03348/2026-07-01/2026-07-01/text/original/epub/OEBPS/document_1/document_1.html" target="_blank" rel="noreferrer">居民税率</a> · <a href="https://www.legislation.gov.au/C2004A05138/2025-01-01/2025-01-01/text/original/epub/OEBPS/document_2/document_2.html" target="_blank" rel="noreferrer">LITO §61-110/115</a> · <a href="https://www.legislation.gov.au/C2004A03351/2026-07-01/2026-07-01/text/original/epub/OEBPS/document_1/document_1.html" target="_blank" rel="noreferrer">Medicare levy 法例</a> · <a href="https://www.ato.gov.au/law/view/document?DocID=SAV%2FFBTGEMP%2F00002&amp;PiT=99991231235958" target="_blank" rel="noreferrer">ATO Fringe benefits 说明</a></p>
  </details>;
}
