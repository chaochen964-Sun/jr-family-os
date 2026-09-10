"use client";

import { useEffect, useRef, useState, type ReactNode, type Dispatch, type SetStateAction, type RefObject } from "react";
import { blankFinanceMonth, changeFinanceCategory, copyFinanceNames, financeAssetGroups, financeSummary, financeToday, financeTrendPoint, fromFinanceDraft, hasFinanceLoan, isFinanceAsset, maxFinanceEntries, parseFinanceAmount, restoreFinanceDraft, shiftFinanceMonth, toFinanceDraft, validMonth, type FinanceCategory, type FinanceDraft, type FinanceMonth, type FinanceTrend } from "../lib/monthly-finance";
import { FinanceInsights } from "./finance-insights";

const groups: { category: FinanceCategory; title: string; amount: string; hint: string; placeholder: string; area: string }[] = [
  { category: "property", title: "固定资产 · 房产", amount: "房产估值", hint: "每套房写一行。无贷款填 0；房贷填尚欠余额，不是每月还款额。不计入月度资产对比。", placeholder: "例如：示例房源 B 房产", area: "balance" },
  { category: "vehicle", title: "固定资产 · 车辆", amount: "车辆估值", hint: "每辆车写一行，填写当前估值，不是购买价。无车贷填 0。不计入月度资产对比。", placeholder: "例如：家用车 / BMW", area: "balance" },
  { category: "savings", title: "流动资金 · 储蓄账户", amount: "账户余额", hint: "预留 5 个账户，可改名或增减。每个账户只记一次。", placeholder: "银行 / 账户名称", area: "balance" },
  { category: "cash", title: "流动资金 · 现金", amount: "现金余额", hint: "只填手头现金；不再重复填写银行余额。", placeholder: "例如：家中现金", area: "balance" },
  { category: "investment", title: "股票基金", amount: "当前市值", hint: "填非养老金账户的股票、基金市值，不是投入本金。养老金中的投资只在养老金里记录一次。", placeholder: "股票或基金名称", area: "balance" },
  { category: "pension", title: "养老金", amount: "账户余额 / 市值", hint: "Super、SMSF 等每个账户一行，填当前余额，不是本月缴款。不计入流动资金或月度资产对比。", placeholder: "例如：Taylor Super / Alex Super / SMSF", area: "balance" },
  { category: "credit", title: "负债 · 信用卡", amount: "尚欠金额", hint: "不计入流动资金。填正数欠款，不是信用额度；已还清填 0。", placeholder: "信用卡名称", area: "balance" },
  { category: "household_income", title: "家庭收入", amount: "本月收入", hint: "同一来源可以合计填一行。", placeholder: "例如：工资、其他收入", area: "household" },
  { category: "household_expense", title: "家庭支出", amount: "本月支出", hint: "只填本月家庭支出，短租支出另记。", placeholder: "例如：食品、交通、水电", area: "household" },
  { category: "rental_income", title: "短租收入", amount: "本月收入", hint: "名称可写房屋和平台；同一笔收入只记一次。", placeholder: "例如：示例房源 B · Airbnb", area: "rental" },
  { category: "rental_expense", title: "短租支出", amount: "本月支出", hint: "若收入已填平台到账净额，已扣平台费不要再记一次。", placeholder: "例如：示例房源 B · 清洁", area: "rental" },
];
const money = (cents: number) => new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(cents / 100);
const when = (date: string) => new Intl.DateTimeFormat("zh-CN", { timeZone: "Australia/Brisbane", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(date));
type History = { version: number; created_at: string; reviewed: number };
type ResponseData = { data: FinanceMonth | null; previous: FinanceMonth | null; history: History[]; trends: FinanceTrend[] };
async function financeRequest(url: string, options?: RequestInit) {
  const controller = new AbortController(), timeout = window.setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(url, { ...options, cache: "no-store", signal: controller.signal });
    let body;
    try { body = await response.json(); } catch { throw new Error("未收到可读取的结果，请确认登录后重试。输入会保留。"); }
    if (!response.ok) throw new Error(body.error || "月账暂时无法读取或保存，请重试。");
    return body;
  } finally { window.clearTimeout(timeout); }
}

export function MonthlyFinance({ children }: { children: ReactNode }) {
  const [month, setMonth] = useState(() => financeToday().slice(0, 7));
  const [busy, setBusy] = useState(false);
  const canLeaveRef = useRef<() => boolean>(() => true);
  function go(next: string) { if (!busy && validMonth(next) && canLeaveRef.current()) setMonth(next); }
  return <div className="jr-finance">
    <div className="mf-heading"><div><p>MONTHLY FINANCE · AUD</p><h2>一个月，一本清楚的账</h2></div><span>家庭私密 · 手动录入</span></div>
    <div className="mf-monthbar"><button type="button" aria-label="上一个月" disabled={busy || !validMonth(shiftFinanceMonth(month, -1))} onClick={() => go(shiftFinanceMonth(month, -1))}>‹</button><label>记账月份<input disabled={busy} type="month" min="2000-01" max="2100-12" value={month} onChange={e => go(e.target.value)} /></label><button type="button" aria-label="下一个月" disabled={busy || !validMonth(shiftFinanceMonth(month, 1))} onClick={() => go(shiftFinanceMonth(month, 1))}>›</button><button type="button" disabled={busy} onClick={() => go(financeToday().slice(0, 7))}>本月</button><small>每个月单独保存；切换月份不会把余额累加。</small></div>
    <MonthEditor key={month} month={month} busy={busy} setBusy={setBusy} canLeaveRef={canLeaveRef} />
    <details className="mf-legacy"><summary>以前整理的家庭与店铺历史账（不计入上方月账）</summary><div className="mf-legacy-note">以下为历史基线参考，不是本月余额。新模式不会自动从旧账或聊天记录搬入金额。</div>{children}</details>
  </div>;
}

function MonthEditor({ month, busy, setBusy, canLeaveRef }: { month: string; busy: boolean; setBusy: Dispatch<SetStateAction<boolean>>; canLeaveRef: RefObject<() => boolean> }) {
  const [draft, setDraft] = useState<FinanceDraft | null>(null), [saved, setSaved] = useState<FinanceMonth | null>(null);
  const [previous, setPrevious] = useState<FinanceMonth | null>(null), [history, setHistory] = useState<History[]>([]);
  const [trends, setTrends] = useState<FinanceTrend[]>([]);
  const [area, setArea] = useState("balance"), [dirty, setDirty] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [reload, setReload] = useState(0), [storageOk, setStorageOk] = useState(true);
  const request = useRef<{ fingerprint: string; id: string } | null>(null);
  const live = useRef(true);
  const storageKey = `jr-finance-draft:${month}`;
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => {
    canLeaveRef.current = () => storageOk || !dirty || window.confirm("草稿无法暂存在浏览器中。切换月份会丢失未保存输入；仍要离开吗？建议先保存。");
    return () => { canLeaveRef.current = () => true; };
  }, [canLeaveRef, dirty, storageOk]);
  useEffect(() => {
    let active = true;
    financeRequest(`/api/finance?month=${month}`).then((result: ResponseData) => {
      if (!active) return;
      setSaved(result.data); setPrevious(result.previous); setHistory(result.history); setTrends(result.trends);
      let cached: FinanceDraft | null = null;
      try { cached = restoreFinanceDraft(sessionStorage.getItem(storageKey), month); } catch { setStorageOk(false); }
      setDraft(cached || toFinanceDraft(result.data || blankFinanceMonth(month))); setDirty(Boolean(cached)); setError("");
      if (cached) setNotice(cached.version === (result.data?.version || 0) ? "已找回本设备未保存的输入，请核对后保存。" : "本设备有未保存输入，但云端已有新版本。输入已保留，请先对照保存记录，避免覆盖。");
    }).catch(e => { if (active) setError(e.message || "读取失败，请重试。"); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [month, reload, storageKey, setBusy]);
  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", guard); return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  function keep(next: FinanceDraft) {
    setDraft(next); setDirty(true); setNotice(""); setError("");
    try { sessionStorage.setItem(storageKey, JSON.stringify(next)); } catch { setStorageOk(false); }
  }
  function edit(key: string, patch: Partial<FinanceDraft["entries"][number]>) {
    if (draft) keep({ ...draft, reviewed: false, entries: draft.entries.map(e => e.key === key ? { ...e, ...patch } : e) });
  }
  function reclassify(key: string, category: FinanceCategory) {
    if (!draft) return;
    try {
      const next = changeFinanceCategory(draft, key, category);
      keep(next); setNotice(`已移到「${groups.find(g => g.category === category)?.title}」，名称和金额保留。点击「保存本月」后生效；其他月份不变。`);
    } catch (e) { setError(e instanceof Error ? e.message : "类别调整失败，原内容已保留。"); }
  }
  function add(category: FinanceCategory) {
    if (!draft) return;
    if (draft.entries.length >= maxFinanceEntries) { setError("一个月最多保存 200 项；同类项目可以合计填写。"); return; }
    keep({ ...draft, reviewed: false, entries: [...draft.entries, { key: crypto.randomUUID(), category, name: "", amount: "", mortgage: "" }] });
  }
  function remove(key: string) {
    if (!draft) return;
    const entry = draft.entries.find(e => e.key === key);
    if (entry && !window.confirm(`从本月移除「${entry.name || "未命名项目"}」？以前保存的版本仍会保留。`)) return;
    keep({ ...draft, reviewed: false, entries: draft.entries.filter(e => e.key !== key) });
  }
  async function save() {
    if (!draft || busy) return;
    setError(""); setNotice("");
    try {
      const data = fromFinanceDraft(draft), fingerprint = JSON.stringify(data);
      if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, id: crypto.randomUUID() };
      setBusy(true);
      const result = await financeRequest("/api/finance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...data, requestId: request.current.id }) });
      const value = result.data as FinanceMonth;
      if (!live.current) return;
      setSaved(value); setDraft(toFinanceDraft(value)); setDirty(false); request.current = null;
      setTrends(list => [...list.filter(p => p.month !== month), financeTrendPoint(value)].sort((a, b) => a.month.localeCompare(b.month)));
      setHistory(list => [{ version: value.version, created_at: value.savedAt!, reviewed: value.reviewed ? 1 : 0 }, ...list.filter(r => r.version !== value.version)].slice(0, 12));
      try { if (sessionStorage.getItem(storageKey) === JSON.stringify(draft)) sessionStorage.removeItem(storageKey); } catch { /* The server copy is authoritative. */ }
      setNotice(`${month} 已保存${value.reviewed ? "并标记已核对" : "为草稿"}；登录同一账号的手机和电脑可读取。`);
    } catch (e) { setError(e instanceof Error && e.name !== "AbortError" ? e.message : "网络暂时没有确认保存结果，输入仍保留。请重试，不会重复增加项目。"); }
    finally { setBusy(false); }
  }
  async function restore(version: number) {
    if (!draft || busy || !window.confirm(`将第 ${version} 版载入为草稿？本页尚未保存的输入会被替换，云端内容要点击保存后才会改变。`)) return;
    setBusy(true); setError("");
    try {
      // Read latest too: restoration is a new revision against the current head,
      // never a rollback or an overwrite of a concurrent edit.
      const [old, latest] = await Promise.all([financeRequest(`/api/finance?month=${month}&version=${version}`), financeRequest(`/api/finance?month=${month}`)]);
      if (!live.current) return;
      setSaved(latest.data); setHistory(latest.history); setPrevious(latest.previous); setTrends(latest.trends);
      keep({ ...toFinanceDraft(old.data), version: latest.data?.version || 0, reviewed: false });
      setNotice(`已载入第 ${version} 版。请核对，点击「保存本月」才会写入新版本。`);
    } catch (e) { setError(e instanceof Error ? e.message : "版本读取失败"); }
    finally { setBusy(false); }
  }
  function refresh() {
    if (busy || (dirty && !window.confirm("重新读取会放弃本页未保存的输入，改用云端最新月账。确定吗？"))) return;
    try { sessionStorage.removeItem(storageKey); } catch { /* A read error will keep the current input visible. */ }
    setBusy(true); setError(""); setNotice(""); setReload(n => n + 1);
  }
  if (!draft) return <section className="mf-loading" aria-live="polite">{error || "正在读取这个月的账本…"}{error && <button type="button" onClick={refresh}>重新读取</button>}</section>;
  let invalid = 0;
  const readAmount = (raw: string) => { try { return parseFinanceAmount(raw); } catch { invalid++; return null; } };
  const partial = { reviewed: draft.reviewed, entries: draft.entries.map(({ amount, mortgage, ...e }) => ({ ...e, amountCents: readAmount(amount), mortgageCents: hasFinanceLoan(e.category) ? readAmount(mortgage) : null })) };
  const summary = financeSummary(partial), before = previous ? financeSummary(previous) : null;
  const hasBalances = partial.entries.some(e => (isFinanceAsset(e.category) || e.category === "credit") && (e.amountCents !== null || e.mortgageCents !== null));
  const hasFlow = (scope: string) => partial.entries.some(e => e.category.startsWith(scope) && e.amountCents !== null);
  const show = (value: number, has: boolean) => summary.complete || has ? money(value) : "待填写";
  const amountBad = (raw: string) => { try { parseFinanceAmount(raw); return false; } catch { return true; } };
  const label = summary.complete ? "已核对项目合计" : "已填部分合计 · 尚未核对";
  return <>
    <div className="mf-state"><span className={dirty ? "mf-unsaved" : ""}>{dirty ? "● 有未保存修改" : saved ? `✓ 已保存 · ${when(saved.savedAt!)}` : "新月份 · 尚未保存"}</span><button type="button" disabled={busy} onClick={refresh}>重新读取</button></div>
    {!storageOk && <p className="mf-error" role="alert">浏览器无法暂存草稿。请先保存，再切换月份或页面。</p>}
    {error && <p className="mf-error" role="alert">{error}</p>}
    {notice && <p className="mf-notice" role="status">{notice}</p>}
    <section className="mf-overview" aria-label="本月财务汇总">
      <article><small>本月总览 · 资产减负债</small><strong>{show(summary.net, hasBalances)}</strong><span>{label} · 非月度对比值</span><div>资产总额（未扣贷款）{show(summary.assets, hasBalances)}<br />全部负债 {show(summary.liabilities, hasBalances)}<br />房贷、车贷在总览中只扣一次</div></article>
      <article><small>家庭月结余</small><strong>{show(summary.household, hasFlow("household"))}</strong><span>家庭收入 − 家庭支出</span><div>收入 {show(summary.sums.household_income, hasFlow("household_income"))}<br />支出 {show(summary.sums.household_expense, hasFlow("household_expense"))}</div></article>
      <article><small>短租月结余</small><strong>{show(summary.rental, hasFlow("rental"))}</strong><span>短租收入 − 短租支出</span><div>收入 {show(summary.sums.rental_income, hasFlow("rental_income"))}<br />支出 {show(summary.sums.rental_expense, hasFlow("rental_expense"))}</div></article>
      <article className="mf-combined"><small>家庭 ＋ 短租月结余</small><strong>{show(summary.combined, hasFlow("household") || hasFlow("rental"))}</strong><span>不含店铺账 · 不等于税务利润</span><div>{summary.complete && before?.complete ? `比 ${previous!.month} ${summary.combined - before.combined >= 0 ? "增加" : "减少"} ${money(Math.abs(summary.combined - before.combined))}` : previous ? "两个月都标记已核对后显示结余变化" : "上月尚无手填月账，暂不比较"}</div></article>
    </section>
    <p className="mf-summary-note">{summary.complete ? "已按你核对的项目汇总。" : `${summary.missing ? `还有 ${summary.missing} 处名称或金额未填。` : "请确认是否已录入全部项目。"}当前仅汇总已填部分。`}{invalid > 0 && ` ${invalid} 处金额格式需修正。`} 资产负债只是所填项目的余额快照，不含未录入的资产与其他贷款。</p>
    <form onSubmit={e => { e.preventDefault(); void save(); }}>
      <fieldset disabled={busy} className="mf-fieldset">
        <div className="mf-controls"><label>资产 / 负债余额日期<input required type="date" min={`${month}-01`} max={new Date(Date.parse(`${shiftFinanceMonth(month, 1)}-01T00:00:00Z`) - 86400000).toISOString().slice(0, 10)} value={draft.snapshotDate} onChange={e => keep({ ...draft, snapshotDate: e.target.value, reviewed: false })} /></label><button type="button" disabled={!previous || Boolean(saved) || dirty} title={saved || dirty ? "仅在尚未填写的新月份使用，避免替换已有项目" : undefined} onClick={() => { if (previous) keep(copyFinanceNames(previous, month)); }}>沿用上月项目名称</button><small>只复制名称，金额留空。收支填写 {month} 当月发生额。</small></div>
        <div className="mf-tabs" aria-label="选择账本">{[["balance", "资产与负债"], ["household", "家庭收支"], ["rental", "短租收支"]].map(([id, title]) => <button type="button" key={id} aria-pressed={area === id} className={area === id ? "selected" : ""} onClick={() => setArea(id)}>{title}</button>)}</div>
        {area === "balance" && <>
          <section className="mf-asset-groups" aria-label="四类资产">{financeAssetGroups.map(group => {
            const has = partial.entries.some(e => (group.categories as readonly string[]).includes(e.category) && e.amountCents !== null);
            return <a key={group.key} href={`#mf-category-${group.categories[0]}`}><h3>{group.label}{group.key === "fixed" ? " · 净值" : ""}</h3><strong>{group.key === "fixed" ? summary.fixedComplete ? show(summary.fixedEquity, has) : "待补齐估值 / 贷款" : show(summary.assetGroups[group.key], has)}</strong><span>{group.key === "fixed" ? `房子＋车估值 − 房贷 − 车贷` : group.detail}</span>{group.key === "fixed" && <small>已填估值 {money(summary.assetGroups.fixed)} · 已填贷款 {money(summary.mortgages + summary.vehicleLoans)}</small>}<small>{group.key === "liquid" || group.key === "investment" ? "计入月度资产对比" : "仅总览 · 不参与对比"}</small></a>;
          })}</section>
          <div className="mf-comparable-total"><strong>月度资产对比值：{show(summary.comparableAssets, partial.entries.some(e => ["savings", "cash", "investment"].includes(e.category) && e.amountCents !== null))}</strong><span>只算流动资金＋股票基金，不含房子、车和养老金；不扣负债，不称净资产。</span></div>
          <p className="mf-summary-note">固定资产显示扣除房贷、车贷后的净值；无贷款请填 0，留空会提示待补齐。上方总览仍按全部估值减全部负债计算，不会重复扣贷款。放错类别时，用「调整类别」移动，不必重复录入。</p>
        </>}
        <div className="mf-ledgers">{groups.filter(g => g.area === area).map(group => {
          const entries = draft.entries.filter(e => e.category === group.category);
          const has = entries.some(e => e.amount.trim() && !amountBad(e.amount));
          return <section className="mf-ledger" id={`mf-category-${group.category}`} key={group.category}>
            <div className="mf-ledger-head"><div><h3>{group.title}</h3><p>{group.hint}</p></div><span>{show(summary.sums[group.category], has)}<small>{hasFinanceLoan(group.category) ? "估值合计" : "已填合计"}</small></span></div>
            {!entries.length && <p className="mf-empty">尚未添加项目。没有此类项目可留空；有的话请在下方添加。</p>}
            {entries.map((e, index) => <div className={`mf-entry ${hasFinanceLoan(e.category) ? "mf-property" : ""}`} key={e.key}>
              <label><span>项目名称 {index + 1}</span><input aria-label={`${group.title}项目名称 ${index + 1}`} maxLength={160} value={e.name} placeholder={group.placeholder} onChange={event => edit(e.key, { name: event.target.value })} /></label>
              <label><span>{group.amount} · AUD</span><input aria-label={`${e.name || group.title + (index + 1)}${group.amount}`} aria-invalid={amountBad(e.amount)} type="text" inputMode="decimal" maxLength={40} value={e.amount} placeholder="未填" onChange={event => edit(e.key, { amount: event.target.value })} /></label>
              {hasFinanceLoan(e.category) && <label><span>{e.category === "vehicle" ? "车贷" : "房贷"}欠款 · AUD</span><input aria-label={`${e.name || group.title}${e.category === "vehicle" ? "车贷" : "房贷"}欠款`} aria-invalid={amountBad(e.mortgage)} type="text" inputMode="decimal" maxLength={40} value={e.mortgage} placeholder="无贷款填 0" onChange={event => edit(e.key, { mortgage: event.target.value })} /></label>}
              <button type="button" className="mf-remove" aria-label={`移除${e.name || "未命名项目"}`} onClick={() => remove(e.key)}>移除</button>
              {isFinanceAsset(e.category) && <label className="mf-reclassify"><span>调整类别</span><select aria-label={`调整${e.name || "未命名项目"}类别`} value={e.category} onChange={event => reclassify(e.key, event.target.value as FinanceCategory)}>{groups.filter(g => isFinanceAsset(g.category)).map(g => <option key={g.category} value={g.category}>{g.title}</option>)}</select></label>}
            </div>)}
            <button type="button" className="mf-add" onClick={() => add(group.category)}>＋ 添加项目</button>
          </section>;
        })}</div>
        <section className="mf-close"><label className="mf-month-note">本月备注<textarea maxLength={3000} rows={2} value={draft.note} placeholder="例如：某项金额仍待确认，或记录本月的大额变化" onChange={e => keep({ ...draft, note: e.target.value, reviewed: false })} /></label><label className="mf-reviewed"><input type="checkbox" checked={draft.reviewed} onChange={e => keep({ ...draft, reviewed: e.target.checked })} /><span>本月已核对：应记项目已填齐，空类别确实无发生额或余额</span></label><small>可以先保存草稿，之后继续填；金额为空不代表 0。</small></section>
        <div className="mf-savebar"><div><strong>{dirty ? "修改尚未保存" : saved ? `${month} · 第 ${saved.version} 版` : `${month} · 新月账`}</strong><small>点击保存后，手机和电脑可读取同一份月账</small></div><button type="submit" className="primary" disabled={busy}>{busy ? "保存 / 读取中…" : "保存本月"}</button></div>
      </fieldset>
    </form>
    <FinanceInsights month={month} saved={saved} previous={previous} trends={trends} dirty={dirty} />
    <details className="mf-help"><summary>避免重复记账的小提示</summary><p>资产余额与月收支分开，股票涨跌或账户余额变化不会自动算收入。账户之间转账、取现、短租转款给家庭，不再新增一笔收入或支出。信用卡消费已记录时，对应还款不要重复当作支出；房贷余额填资产页，每月还款若纳入现金支出只记一次。</p><p>家庭与短租共用的费用请拆分，或只在一边记录。月结余只是所填收入减支出，不是税务利润；账户余额不会根据收支自动推算。全部金额按澳元填写，外币请先统一换算。</p></details>
    <details className="mf-history"><summary>本月保存记录{history.length ? ` · 最近 ${history.length} 个版本` : " · 尚未保存"}</summary>{history.map(r => <div key={r.version}><span>第 {r.version} 版 · {when(r.created_at)} · {r.reviewed ? "已核对" : "草稿"}</span><button type="button" disabled={busy} onClick={() => void restore(r.version)}>载入为草稿</button></div>)}<p>载入旧版不会立即覆盖；核对并保存后会新增版本。移除的已保存项目可以从旧版找回。</p></details>
  </>;
}
