"use client";

import { useEffect, useRef, useState, type ReactNode, type Dispatch, type SetStateAction, type RefObject } from "react";
import { blankFinanceMonth, carriesFinanceValuation, carryFinanceValuations, changeFinanceCategory, financeAssetGroups, financeComparison, financeSummary, financeToday, financeTrendPoint, financeTrendStartMonth, fromFinanceDraft, hasFinanceLoan, isFinanceAsset, maxFinanceEntries, newFinanceMonth, parseFinanceAmount, restoreFinanceDraft, shiftFinanceMonth, toFinanceDraft, validMonth, type FinanceCategory, type FinanceDraft, type FinanceMonth, type FinanceTrend } from "../lib/monthly-finance";
import { FinanceInsights } from "./finance-insights";

const groups: { category: FinanceCategory; title: string; amount: string; hint: string; placeholder: string; area: string }[] = [
  { category: "property", title: "固定资产 · 房产", amount: "房产估值", hint: "每套房写一行。房贷可沿用以前保存的尚欠余额，更新时直接改；不是每月还款额，无贷款填 0。不计入月度资产对比。", placeholder: "例如：Lakeview 房产", area: "balance" },
  { category: "vehicle", title: "固定资产 · 车辆", amount: "车辆估值", hint: "每辆车写一行，填写当前估值，不是购买价。车贷按你的确认默认 0；已有欠款会保留，可随时修改。不计入月度资产对比。", placeholder: "例如：家用车 / BMW", area: "balance" },
  { category: "savings", title: "流动资金 · 储蓄账户", amount: "账户余额", hint: "预留 5 个账户，可改名或增减。每个账户只记一次。", placeholder: "银行 / 账户名称", area: "balance" },
  { category: "cash", title: "流动资金 · 现金", amount: "现金余额", hint: "只填手头现金；不再重复填写银行余额。", placeholder: "例如：家中现金", area: "balance" },
  { category: "investment", title: "股票基金", amount: "当前市值", hint: "填非养老金账户的股票、基金市值，不是投入本金。养老金中的投资只在养老金里记录一次。", placeholder: "股票或基金名称", area: "balance" },
  { category: "pension", title: "养老金", amount: "账户余额 / 市值", hint: "Super、SMSF 等每个账户一行，填当前余额，不是本月缴款。不计入流动资金或月度资产对比。", placeholder: "例如：Taylor Super / Alex Super / SMSF", area: "balance" },
  { category: "credit", title: "负债 · 信用卡", amount: "尚欠金额", hint: "从月度可对比净资产中扣除。填正数欠款，不是信用额度；已还清填 0，留空表示待补。", placeholder: "信用卡名称", area: "balance" },
  { category: "household_income", title: "家庭收入", amount: "本月收入", hint: "同一来源可以合计填一行。", placeholder: "例如：工资、其他收入", area: "household" },
  { category: "household_expense", title: "家庭支出", amount: "本月支出", hint: "Residence A 的水电、物业、网络、保险记在这里；不再分摊进短租。大额整修和 AI 费用可单列。", placeholder: "例如：水电、整修、AI 工具与额度", area: "household" },
  { category: "rental_income", title: "短租收入", amount: "本月收入", hint: "名称可写房屋和平台。核对月报是到账金额还是住宿归属收入，不混用；跨月到账差异写在本月备注。", placeholder: "例如：Lakeview · Airbnb", area: "rental" },
  { category: "rental_expense", title: "短租支出", amount: "本月支出", hint: "Residence A 仅保留出租日用品。季付、年付项目保留周期标记，金额按本月实付；平台已扣费用不重复记。", placeholder: "例如：电费（季付）、保险（年付）、清洁", area: "rental" },
];
const flowSuggestions: Partial<Record<FinanceCategory, string[]>> = {
  household_income: ["工资", "利息", "其他收入"],
  household_expense: ["房贷", "水电", "物业", "网络", "保险", "日常", "餐饮", "宝宝", "交通", "医疗", "整修", "AI 工具与额度", "设备", "话费", "护照", "宠物", "税"],
  rental_income: ["Airbnb 到账", "Booking.com 到账", "Stayz 到账"],
  rental_expense: ["出租日用品", "清洁", "贷款（月付）", "网络（月付，不含 Residence A）", "电费（月付）", "电费（季付）", "水费（季付）", "Council（季付）", "保险（月付）", "保险（年付）", "维修（一次性）"],
};
export function financeQuickNames(category: FinanceCategory, entries: FinanceDraft["entries"], sources: (FinanceMonth | FinanceDraft | null)[]) {
  const existingKeys = new Set(entries.map(e => e.key));
  const existing = new Set(entries.filter(e => e.category === category).map(e => e.name.trim().toLowerCase()));
  const choices = [...sources.flatMap(s => s?.entries.filter(e => e.category === category && !existingKeys.has(e.key)).map(e => e.name) || []), ...(flowSuggestions[category] || [])];
  return choices.map(name => name.trim()).filter(name => { const key = name.toLowerCase(); if (!name || existing.has(key)) return false; existing.add(key); return true; });
}
const money = (cents: number) => new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(cents / 100);
export function financeEditTime(date: string | null | undefined, seconds = false) {
  if (!date || !Number.isFinite(Date.parse(date))) return "时间未知";
  return new Intl.DateTimeFormat("zh-CN", { timeZone: "Australia/Brisbane", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: seconds ? "2-digit" : undefined, hourCycle: "h23" }).format(new Date(date));
}
type History = { version: number; created_at: string; reviewed: number };
type ResponseData = { data: FinanceMonth | null; previous: FinanceMonth | null; carrySource: FinanceMonth | null; history: History[]; trends: FinanceTrend[] };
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

export function MonthlyFinance({ children, onAIBusy, onAIDirty }: { children: ReactNode; onAIBusy?: (busy: boolean) => void; onAIDirty?: (dirty: boolean) => void }) {
  const [month, setMonth] = useState(() => financeToday().slice(0, 7));
  const [ledgerBusy, setBusy] = useState(false), [aiBusy, setAIBusy] = useState(false), [aiDirty, setAIDirty] = useState(false);
  const busy = ledgerBusy || aiBusy;
  useEffect(() => { onAIBusy?.(aiBusy); return () => onAIBusy?.(false); }, [aiBusy, onAIBusy]);
  useEffect(() => { onAIDirty?.(aiDirty); return () => onAIDirty?.(false); }, [aiDirty, onAIDirty]);
  const canLeaveRef = useRef<() => boolean>(() => true);
  function go(next: string) { if (next !== month && !busy && validMonth(next) && canLeaveRef.current()) setMonth(next); }
  return <div className="jr-finance">
    <div className="mf-heading"><div><p>MONTHLY FINANCE · AUD</p><h2>一个月，一本清楚的账</h2></div><span>家庭私密 · 手动录入</span></div>
    <div className="mf-monthbar"><button type="button" aria-label="上一个月" disabled={busy || !validMonth(shiftFinanceMonth(month, -1))} onClick={() => go(shiftFinanceMonth(month, -1))}>‹</button><label>归属月份<input disabled={busy} type="month" min="2000-01" max="2100-12" value={month} onChange={e => go(e.target.value)} /></label><button type="button" aria-label="下一个月" disabled={busy || !validMonth(shiftFinanceMonth(month, 1))} onClick={() => go(shiftFinanceMonth(month, 1))}>下月账 ›</button><button type="button" disabled={busy} onClick={() => go(financeToday().slice(0, 7))}>本月</button><small>先选这笔月账归哪个月，再填写；每个月单独保存。切换月份不会移动已有记录。</small></div>
    <MonthEditor key={month} month={month} busy={busy} setBusy={setBusy} ledgerBusy={ledgerBusy} aiDirty={aiDirty} setAIBusy={setAIBusy} setAIDirty={setAIDirty} canLeaveRef={canLeaveRef} />
    <details className="mf-legacy"><summary>以前整理的家庭与店铺历史账（不计入上方月账）</summary><div className="mf-legacy-note">以下为历史基线参考，不是本月余额。新模式不会自动从旧账或聊天记录搬入金额。</div>{children}</details>
  </div>;
}

function MonthEditor({ month, busy, setBusy, ledgerBusy, aiDirty, setAIBusy, setAIDirty, canLeaveRef }: { month: string; busy: boolean; setBusy: Dispatch<SetStateAction<boolean>>; ledgerBusy: boolean; aiDirty: boolean; setAIBusy: (busy: boolean) => void; setAIDirty: (dirty: boolean) => void; canLeaveRef: RefObject<() => boolean> }) {
  const [draft, setDraft] = useState<FinanceDraft | null>(null), [saved, setSaved] = useState<FinanceMonth | null>(null);
  const [previous, setPrevious] = useState<FinanceMonth | null>(null), [history, setHistory] = useState<History[]>([]);
  const [carrySource, setCarrySource] = useState<FinanceMonth | null>(null);
  const [trends, setTrends] = useState<FinanceTrend[]>([]);
  const [area, setArea] = useState("balance"), [dirty, setDirty] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [reload, setReload] = useState(0), [storageOk, setStorageOk] = useState(true);
  const request = useRef<{ fingerprint: string; id: string } | null>(null);
  const live = useRef(true);
  const storageKey = `jr-finance-draft:${month}`;
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => {
    canLeaveRef.current = () => (!aiDirty || window.confirm("AI 分析尚未保存。切换月份会丢失这次结果，仍要切换吗？")) && (storageOk || !dirty || window.confirm("草稿无法暂存在浏览器中。切换月份会丢失未保存输入；仍要离开吗？建议先保存。"));
    return () => { canLeaveRef.current = () => true; };
  }, [canLeaveRef, dirty, storageOk, aiDirty]);
  useEffect(() => {
    let active = true;
    financeRequest(`/api/finance?month=${month}`).then((result: ResponseData) => {
      if (!active) return;
      setSaved(result.data); setPrevious(result.previous); setHistory(result.history); setTrends(result.trends); setCarrySource(result.carrySource);
      let cached: FinanceDraft | null = null;
      try { cached = restoreFinanceDraft(sessionStorage.getItem(storageKey), month); } catch { setStorageOk(false); }
      setDraft(cached || (result.data ? toFinanceDraft(result.data) : result.carrySource ? newFinanceMonth(result.carrySource, month) : toFinanceDraft(blankFinanceMonth(month)))); setDirty(Boolean(cached)); setError("");
      if (cached) setNotice(cached.version === (result.data?.version || 0) ? "已找回本设备未保存的输入，请核对后保存。" : "本设备有未保存输入，但云端已有新版本。输入已保留，请先对照保存记录，避免覆盖。");
      else if (!result.data && result.carrySource) {
        const next = newFinanceMonth(result.carrySource, month);
        const huntNotice = result.carrySource.month === "2026-09" && month > "2026-09" ? next.entries.some(e => e.category === "rental_expense" && e.name === "网 monthly") ? " 项目已达上限，网络尚未拆分；请先精简项目，再把 Residence A 网络单列家庭支出。" : " Residence A 的独立保险、网络项目按新归属准备；请核对家庭与短租金额，不重复填写。" : "";
        setNotice(`新月份已带入 ${result.carrySource.month} 的项目名称、估值及已记录的房贷 / 车贷余额；车贷没有记录时默认 0。贷款为沿用余额，不是实时查询，尚未保存。银行、现金、信用卡及收支金额留空。${huntNotice}`);
      }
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
    if (draft) keep({ ...draft, reviewed: false, entries: draft.entries.map(e => e.key === key ? { ...e, ...patch, ...(patch.amount !== undefined ? { valuationDate: undefined } : {}) } : e) });
  }
  function carryValues() {
    if (!draft || !carrySource) return;
    const next = carryFinanceValuations(draft, carrySource);
    const count = next.entries.filter((e, i) => e !== draft.entries[i]).length;
    if (count) keep(next);
    setNotice(count ? `已补齐 ${count} 个项目的空项：估值及已记录贷款沿用 ${carrySource.month}，估值日期保留；车贷没有记录时默认 0。贷款不是实时余额，已填数字未改。请点击「保存月账」。` : "没有可补齐的空项；已有数字不会被覆盖，缺少来源或同名不明确的房贷需手动填写。");
  }
  function reclassify(key: string, category: FinanceCategory) {
    if (!draft) return;
    try {
      const next = changeFinanceCategory(draft, key, category);
      keep(next); setNotice(`已移到「${groups.find(g => g.category === category)?.title}」，名称和金额保留。点击「保存月账」后生效；其他月份不变。`);
    } catch (e) { setError(e instanceof Error ? e.message : "类别调整失败，原内容已保留。"); }
  }
  function add(category: FinanceCategory, name = "") {
    if (!draft) return;
    if (name && draft.entries.some(e => e.category === category && e.name.trim().toLowerCase() === name.trim().toLowerCase())) { setNotice("本月已有这个项目，请直接填写它的金额。"); return; }
    if (draft.entries.length >= maxFinanceEntries) { setError("一个月最多保存 200 项；同类项目可以合计填写。"); return; }
    keep({ ...draft, reviewed: false, entries: [...draft.entries, { key: crypto.randomUUID(), category, name, amount: "", mortgage: category === "vehicle" ? "0.00" : "" }] });
    if (name) setNotice(`已添加「${name}」。只带入名称，请填本月金额后保存。`);
  }
  function remove(key: string) {
    if (!draft) return;
    const entry = draft.entries.find(e => e.key === key);
    if (entry && !window.confirm(`从本月移除「${entry.name || "未命名项目"}」？以前保存的版本仍会保留。`)) return;
    keep({ ...draft, reviewed: false, entries: draft.entries.filter(e => e.key !== key) });
  }
  async function save() {
    if (!draft || busy) return;
    if (aiDirty && !window.confirm("保存月账会更新版本，并清除这次尚未保存的 AI 分析。继续保存月账吗？")) return;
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
      setNotice(`${month} 月账已保存；登录同一账号的手机和电脑可读取。${financeSummary(value).missing ? "未填内容保留为待补，不按 0 计算。" : ""}`);
    } catch (e) { setError(e instanceof Error && e.name !== "AbortError" ? e.message : "网络暂时没有确认保存结果，输入仍保留。请重试，不会重复增加项目。"); }
    finally { setBusy(false); }
  }
  async function restore(record: History) {
    const version = record.version, editedAt = financeEditTime(record.created_at, true);
    if (!draft || busy || !window.confirm(`将 ${editedAt}（布里斯班时间）的保存记录载入本页编辑？本页尚未保存的输入会被替换，云端内容要点击保存后才会改变。`)) return;
    if (aiDirty && !window.confirm("重新核对云端版本可能清除尚未保存的 AI 分析。仍要载入吗？")) return;
    setBusy(true); setError("");
    try {
      // Read latest too: restoration is a new revision against the current head,
      // never a rollback or an overwrite of a concurrent edit.
      const [old, latest] = await Promise.all([financeRequest(`/api/finance?month=${month}&version=${version}`), financeRequest(`/api/finance?month=${month}`)]);
      if (!live.current) return;
      setSaved(latest.data); setHistory(latest.history); setPrevious(latest.previous); setTrends(latest.trends); setCarrySource(latest.carrySource);
      keep({ ...toFinanceDraft(old.data), version: latest.data?.version || 0, reviewed: false });
      setNotice(`已载入 ${editedAt} 的保存记录。点击「保存月账」才会保存新的修改。`);
    } catch (e) { setError(e instanceof Error ? e.message : "版本读取失败"); }
    finally { setBusy(false); }
  }
  function refresh() {
    if (busy || (dirty && !window.confirm("重新读取会放弃本页未保存的输入，改用云端最新月账。确定吗？"))) return;
    if (aiDirty && !window.confirm("重新读取可能清除尚未保存的 AI 分析。仍要读取吗？")) return;
    try { sessionStorage.removeItem(storageKey); } catch { /* A read error will keep the current input visible. */ }
    setBusy(true); setError(""); setNotice(""); setReload(n => n + 1);
  }
  if (!draft) return <section className="mf-loading" aria-live="polite">{error || "正在读取这个月的账本…"}{error && <button type="button" onClick={refresh}>重新读取</button>}</section>;
  let invalid = 0;
  const readAmount = (raw: string) => { try { return parseFinanceAmount(raw); } catch { invalid++; return null; } };
  const partial = { reviewed: draft.reviewed, entries: draft.entries.map(({ amount, mortgage, ...e }) => ({ ...e, amountCents: readAmount(amount), mortgageCents: hasFinanceLoan(e.category) ? readAmount(mortgage) : null })) };
  const summary = financeSummary(partial), comparison = dirty ? null : financeComparison(saved, previous);
  const quickSource = carrySource ? newFinanceMonth(carrySource, month) : null;
  const hasBalances = partial.entries.some(e => (isFinanceAsset(e.category) || e.category === "credit") && (e.amountCents !== null || e.mortgageCents !== null));
  const hasFlow = (scope: string) => partial.entries.some(e => e.category.startsWith(scope) && e.amountCents !== null);
  const show = (value: number, has: boolean) => summary.complete || has ? money(value) : "待填写";
  const amountBad = (raw: string) => { try { parseFinanceAmount(raw); return false; } catch { return true; } };
  const label = summary.complete ? "已填项目合计" : "已填部分合计 · 有待补项";
  return <>
    <div className="mf-state"><span className={dirty ? "mf-unsaved" : ""}>{dirty ? "● 有未保存修改" : saved ? `✓ 已保存 · ${financeEditTime(saved.savedAt)}` : "新月份 · 尚未保存"}</span><button type="button" disabled={busy} onClick={refresh}>重新读取</button></div>
    {!storageOk && <p className="mf-error" role="alert">浏览器无法暂存草稿。请先保存，再切换月份或页面。</p>}
    {error && <p className="mf-error" role="alert">{error}</p>}
    {notice && <p className="mf-notice jr-action-feedback" key={notice} role="status">{notice}</p>}
    <section className="mf-overview" aria-label="本月财务汇总">
      <article><small>本月总览 · 资产减负债</small><strong>{show(summary.net, hasBalances)}</strong><span>{label} · 非月度对比值</span><div>资产总额（未扣贷款）{show(summary.assets, hasBalances)}<br />全部负债 {show(summary.liabilities, hasBalances)}<br />房贷、车贷在总览中只扣一次</div></article>
      <article><small>家庭月结余</small><strong>{show(summary.household, hasFlow("household"))}</strong><span>家庭收入 − 家庭支出</span><div>收入 {show(summary.sums.household_income, hasFlow("household_income"))}<br />支出 {show(summary.sums.household_expense, hasFlow("household_expense"))}</div></article>
      <article><small>短租月结余</small><strong>{show(summary.rental, hasFlow("rental"))}</strong><span>短租收入 − 短租支出</span><div>收入 {show(summary.sums.rental_income, hasFlow("rental_income"))}<br />支出 {show(summary.sums.rental_expense, hasFlow("rental_expense"))}</div></article>
      <article className="mf-combined"><small>家庭 ＋ 短租月结余</small><strong>{show(summary.combined, hasFlow("household") || hasFlow("rental"))}</strong><span>不含店铺账 · 不等于税务利润</span><div>{comparison?.combined != null ? `比 ${previous!.month} ${comparison.combined >= 0 ? "增加" : "减少"} ${money(Math.abs(comparison.combined))}` : dirty ? "保存月账后显示变化" : month <= financeTrendStartMonth ? "正式趋势从 2026-09 开始；以前月份仅作参考" : previous ? "两个月的家庭与短租收支填齐后显示结余变化" : "上月尚无手填月账，暂不比较"}</div></article>
    </section>
    <p className="mf-summary-note">{summary.complete ? "已按填写的项目汇总，不表示未列出的项目没有发生额。" : `${summary.missing ? `还有 ${summary.missing} 处名称或金额未填，可先保存。` : "尚未填写项目。"}当前仅汇总已填部分。`}{invalid > 0 && ` ${invalid} 处金额格式需修正。`} 资产负债只是所填项目的余额快照，不含未录入的资产与其他贷款。</p>
    <form onSubmit={e => { e.preventDefault(); void save(); }}>
      <fieldset disabled={busy} className="mf-fieldset">
        <div className="mf-controls"><label>余额截至日期<input required type="date" min="2000-01-01" max="2100-12-31" value={draft.snapshotDate} onChange={e => keep({ ...draft, snapshotDate: e.target.value, reviewed: false })} /></label><button type="button" disabled={!carrySource} onClick={carryValues}>{carrySource ? `用 ${carrySource.month} 补齐估值与贷款空项` : "暂无以前月份可补齐"}</button><small>余额日期可与归属月份不同，例如 11 月账使用 10 月 31 日余额。保存时间自动记录。新月份可沿用估值与贷款，银行、现金、信用卡及收支另填；已有数字不会被替换。</small></div>
        <div className="mf-tabs" aria-label="选择账本">{[["balance", "资产与负债"], ["household", "家庭收支"], ["rental", "短租收支"]].map(([id, title]) => <button type="button" key={id} aria-pressed={area === id} className={area === id ? "selected" : ""} onClick={() => setArea(id)}>{title}</button>)}</div>
        {area !== "balance" && <p className="mf-summary-note">沿用的名称可以直接改，通常只需填金额。下方「常用项目」可点选添加，金额不会照搬。非每月付款的项目，确认本月未支付时填 0；还没核对时留空。</p>}
        {area === "balance" && <>
          <section className="mf-asset-groups" aria-label="四类资产">{financeAssetGroups.map(group => {
            const has = partial.entries.some(e => (group.categories as readonly string[]).includes(e.category) && e.amountCents !== null);
            return <a key={group.key} href={`#mf-category-${group.categories[0]}`}><h3>{group.label}{group.key === "fixed" ? " · 净值" : ""}</h3><strong>{group.key === "fixed" ? summary.fixedComplete ? show(summary.fixedEquity, has) : "待补齐估值 / 贷款" : show(summary.assetGroups[group.key], has)}</strong><span>{group.key === "fixed" ? `房子＋车估值 − 房贷 − 车贷` : group.detail}</span>{group.key === "fixed" && <small>已填估值 {money(summary.assetGroups.fixed)} · 已填贷款 {money(summary.mortgages + summary.vehicleLoans)}</small>}<small>{group.key === "liquid" || group.key === "investment" ? "计入月度资产对比" : "仅总览 · 不参与对比"}</small></a>;
          })}</section>
          <div className="mf-comparable-total"><strong>月度可对比净资产：{summary.comparableComplete ? show(summary.comparableAssets, partial.entries.some(e => ["savings", "cash", "investment", "credit"].includes(e.category) && e.amountCents !== null)) : "待补齐余额 / 信用卡欠款"}</strong><span>流动资金＋股票基金－信用卡欠款。不含房子、车、养老金及房贷、车贷；不等于家庭总净资产。</span></div>
          <p className="mf-summary-note">固定资产显示扣除房贷、车贷后的净值。房贷可用上方按钮补齐，未知余额仍留空；车贷默认 0，已有欠款不覆盖。沿用贷款并非银行实时余额。上方总览按全部估值减全部负债计算，不会重复扣贷款。放错类别时，用「调整类别」移动，不必重复录入。</p>
        </>}
        <div className="mf-ledgers">{groups.filter(g => g.area === area).map(group => {
          const entries = draft.entries.filter(e => e.category === group.category);
          const quickNames = financeQuickNames(group.category, draft.entries, [saved, quickSource]);
          const has = entries.some(e => e.amount.trim() && !amountBad(e.amount));
          return <section className="mf-ledger" id={`mf-category-${group.category}`} key={group.category}>
            <div className="mf-ledger-head"><div><h3>{group.title}</h3><p>{group.hint}</p></div><span>{show(summary.sums[group.category], has)}<small>{hasFinanceLoan(group.category) ? "估值合计" : "已填合计"}</small></span></div>
            {!entries.length && <p className="mf-empty">尚未添加项目。没有此类项目可留空；有的话请在下方添加。</p>}
            {entries.map((e, index) => <div className={`mf-entry ${hasFinanceLoan(e.category) ? "mf-property" : ""}`} key={e.key}>
              <label><span>项目名称 {index + 1}</span><input aria-label={`${group.title}项目名称 ${index + 1}`} maxLength={160} value={e.name} placeholder={group.placeholder} onChange={event => edit(e.key, { name: event.target.value })} /></label>
              <label><span>{group.amount} · AUD</span><input aria-label={`${e.name || group.title + (index + 1)}${group.amount}`} aria-invalid={amountBad(e.amount)} type="text" inputMode="decimal" maxLength={40} value={e.amount} placeholder="未填" onChange={event => edit(e.key, { amount: event.target.value })} /></label>
              {hasFinanceLoan(e.category) && <label><span>{e.category === "vehicle" ? "车贷" : "房贷"}欠款 · AUD</span><input aria-label={`${e.name || group.title}${e.category === "vehicle" ? "车贷" : "房贷"}欠款`} aria-invalid={amountBad(e.mortgage)} type="text" inputMode="decimal" maxLength={40} value={e.mortgage} placeholder="无贷款填 0" onChange={event => edit(e.key, { mortgage: event.target.value })} /></label>}
              <button type="button" className="mf-remove" aria-label={`移除${e.name || "未命名项目"}`} onClick={() => remove(e.key)}>移除</button>
              {(isFinanceAsset(e.category) || e.category.endsWith("_expense")) && <label className="mf-reclassify"><span>{isFinanceAsset(e.category) ? "调整类别" : "支出归属"}</span><select aria-label={`调整${e.name || "未命名项目"}类别`} value={e.category} onChange={event => reclassify(e.key, event.target.value as FinanceCategory)}>{groups.filter(g => isFinanceAsset(e.category) ? isFinanceAsset(g.category) : g.category.endsWith("_expense")).map(g => <option key={g.category} value={g.category}>{g.title}</option>)}</select></label>}
              {carriesFinanceValuation(e.category) && e.amount.trim() && !amountBad(e.amount) && <p className="mf-valuation-date">{e.valuationDate && e.valuationDate < draft.snapshotDate ? `沿用上次估值 · 估值日期 ${e.valuationDate}` : `估值日期 ${e.valuationDate || draft.snapshotDate}`}<span>重新填写金额时，会使用余额截至日期；不会改动以前月份。</span></p>}
            </div>)}
            <div className="mf-entry-actions"><button type="button" className="mf-add" onClick={() => add(group.category)}>＋ 自定义项目</button>{group.area !== "balance" && <label className="mf-quick-add"><span>常用项目 · 只带名称</span><select aria-label={`${group.title}常用项目`} value="" onChange={event => { if (event.target.value) add(group.category, event.target.value); }}><option value="">选择后添加到本月</option>{quickNames.map(name => <option key={name} value={name}>{name}</option>)}</select></label>}</div>
          </section>;
        })}</div>
        <section className="mf-close"><label className="mf-month-note">本月备注<textarea maxLength={3000} rows={2} value={draft.note} placeholder="例如：某项金额仍待确认，或记录本月的大额变化" onChange={e => keep({ ...draft, note: e.target.value, reviewed: false })} /></label><small>可随时保存月账，之后继续填写；空白项保留为待补，不按 0 计算。</small></section>
        <div className="mf-savebar"><div><strong>{month} 月账{dirty ? " · 修改尚未保存" : ""}</strong><span className="mf-last-edit">Last Edit：{saved ? financeEditTime(saved.savedAt) : "尚未保存"}</span><small>布里斯班时间 · 保存后手机和电脑同步</small></div><button type="submit" className="primary" disabled={busy}>{busy ? "保存 / 读取中…" : "保存月账"}</button></div>
      </fieldset>
    </form>
    <FinanceInsights month={month} saved={saved} previous={previous} trends={trends} dirty={dirty} busy={ledgerBusy} onAIBusy={setAIBusy} onAIDirty={setAIDirty} />
    <details className="mf-help"><summary>记账口径与跨月付款</summary><p>资产余额与月收支分开，股票涨跌或账户余额变化不会自动算收入。账户之间转账、取现、短租转款给家庭，不再新增一笔收入或支出。信用卡消费已记录时，对应还款不要重复当作支出；房贷余额填资产页，每月还款若纳入现金支出只记一次。店铺代付按月末已结清处理，不计家庭消费或新增收入。</p><p>家庭管理账按你的选择：Residence A 水电、物业、网络及保险全部归家庭，出租日用品归短租，不按面积分摊。修改支出归属会移动原项目，不复制金额；确认保存后才生效，不会自动改以前月份。这不是报税分摊规则。</p><p>平台月报的住宿收入与实际到账可能跨月；两者不要混在同一收入合计。季付水电、年付保险按实际付款记录，名称保留周期，本月备注可补覆盖月份。经营平均成本需要覆盖期间才能计算，不改写实际现金支出。整修、热水系统等一次性费用单列；AI 额度与订阅按实际支付记录。</p><p>月结余只是所填收入减支出，不是税务利润；账户余额不会根据收支自动推算。全部金额按澳元填写，外币请先统一换算。</p></details>
    <details className="mf-history"><summary>本月保存记录{history.length ? ` · 最近 ${history.length} 次保存` : " · 尚未保存"}</summary>{history.map(r => <div key={r.version}><span>{financeEditTime(r.created_at, true)} · 已保存月账</span><button type="button" disabled={busy} aria-label={`载入 ${financeEditTime(r.created_at, true)} 的记录编辑`} onClick={() => void restore(r)}>载入编辑</button></div>)}<p>时间均为布里斯班时间。载入旧记录不会立即覆盖；再次保存会新增记录。移除的已保存项目可以从旧记录找回。</p></details>
  </>;
}
