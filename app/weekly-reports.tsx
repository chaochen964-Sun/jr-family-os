"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { NOTE_BODY_LIMIT, NOTE_TITLE_LIMIT, noteTitle, restoreNoteDraft, type Note, type NoteDraft } from "../lib/notes";
import { reportSections } from "../lib/weekly-reports";
import { AIReportPanel, type AIReportTarget } from "./ai-report-panel";
import type { AIReportPreview, AIReportResult, AIUsage } from "../lib/ai-report-types";

const DRAFT_KEY = "jr-weekly-report-draft-v1";
const stamp = (value: string) => new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Australia/Brisbane" }).format(new Date(value));
type UsageRecord = { kind: string; status: string; chargeMicros: number; createdAt: string };
function APIUsageRecord() {
  const [open, setOpen] = useState(false), [loading, setLoading] = useState(false), [error, setError] = useState("");
  const [data, setData] = useState<{ usage: AIUsage; records: UsageRecord[] } | null>(null);
  async function toggle() {
    if (open) { setOpen(false); return; }
    setOpen(true); setLoading(true); setError(""); setData(null);
    try {
      const response = await fetch("/api/ai-reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "usage" }), cache: "no-store" });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || "读取失败，请关闭后重试。");
      setData(value);
    } catch (e) { setError(e instanceof Error ? e.message : "读取失败，请关闭后重试。"); }
    finally { setLoading(false); }
  }
  const amount = (value: number) => `US$${value.toFixed(4)}`;
  const kinds: Record<string, string> = { finance: "月账分析", weekly: "周报", chief: "AI 参谋" };
  const statuses: Record<string, string> = { completed: "已完成 · 估算", pending: "处理中 · 预留", uncertain: "结果未确认 · 预留" };
  return <div className="weekly-api-usage"><button type="button" className="weekly-secondary" aria-expanded={open} aria-controls="weekly-api-records" onClick={() => void toggle()}>API 使用记录</button>
    {open && <div id="weekly-api-records" aria-live="polite">
      {loading && <p>正在读取使用记录…</p>}{error && <p role="alert">{error}</p>}
      {data && <><p>{data.usage.month} · 已使用及预留 {amount(data.usage.usedAndReservedUsd)} / 月上限 {amount(data.usage.limitUsd)} · 剩余 {amount(data.usage.remainingUsd)}</p>
        <p>JR 各 AI 功能共用额度；金额为系统估算，未确认的调用按预留额计算，不等于 OpenAI 最终账单。</p>
        {data.records.length ? <ul>{data.records.map((row, index) => <li key={`${row.createdAt}-${index}`}><time dateTime={row.createdAt}>{stamp(row.createdAt)}</time> · {kinds[row.kind] || "AI 功能"} · {statuses[row.status] || "状态待核对"} · {amount(row.chargeMicros / 1_000_000)}</li>)}</ul> : <p>本月暂无调用记录。</p>}
        {data.records.length === 100 && <p>仅显示最近 100 条；上方月度汇总包含全部记录。</p>}
      </>}
    </div>}
  </div>;
}
export function previousBrisbaneWeek(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Australia/Brisbane" }).formatToParts(now);
  const day = new Date(`${parts.find(p => p.type === "year")!.value}-${parts.find(p => p.type === "month")!.value}-${parts.find(p => p.type === "day")!.value}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7 - 1);
  const end = day.toISOString().slice(0, 10);
  day.setUTCDate(day.getUTCDate() - 6);
  return { start: day.toISOString().slice(0, 10), end };
}
export function reportPeriodError(start: string, end: string) {
  const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  if (!valid(start) || !valid(end)) return "请选择有效的开始和结束日期。";
  const days = (Date.parse(end) - Date.parse(start)) / 86_400_000;
  return days < 0 ? "结束日期不能早于开始日期。" : days > 30 ? "每次最多整理 31 天，请缩短日期范围。" : "";
}

export function WeeklyReports({ onDirty, onBusy }: { onDirty: (dirty: boolean) => void; onBusy: (busy: boolean) => void }) {
  const [reports, setReports] = useState<Note[]>([]), [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true), [hasMore, setHasMore] = useState(false);
  const [loadError, setLoadError] = useState(""), [checked, setChecked] = useState("");
  const [draft, setDraft] = useState<NoteDraft | null>(null), [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  const [draftWarning, setDraftWarning] = useState("");
  const [period, setPeriod] = useState(previousBrisbaneWeek), [aiBusy, setAIBusy] = useState(false), [aiDirty, setAIDirty] = useState(false);
  const pending = useRef(false), requestNumber = useRef(0);
  const editorRef = useRef<HTMLFormElement>(null);
  const locked = busy || aiBusy, periodError = reportPeriodError(period.start, period.end);
  const current = reports.find(report => report.id === selected) || reports[0];
  const load = useCallback(async (offset = 0) => {
    if (pending.current) return;
    const request = ++requestNumber.current;
    setLoading(true);
    try {
      const response = await fetch(`/api/notes?kind=weekly_report&offset=${offset}`, { cache: "no-store" });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || "周报读取失败，请重试。");
      if (request !== requestNumber.current) return;
      setReports(previous => offset ? [...previous, ...value.notes.filter((n: Note) => !previous.some(p => p.id === n.id))] : value.notes);
      if (!offset) setSelected(value.notes[0]?.id || "");
      setHasMore(value.hasMore); setLoadError(""); setChecked(new Date().toISOString());
    } catch (e) { if (request === requestNumber.current) setLoadError((e as Error).message); }
    finally { if (request === requestNumber.current) setLoading(false); }
  }, []);
  useEffect(() => {
    void load();
    try {
      const restored = restoreNoteDraft(sessionStorage.getItem(DRAFT_KEY));
      if (restored) { setDraft(restored); setDirty(true); setMessage("已恢复未保存的周报草稿。请核对后保存。"); }
    } catch { /* Draft storage is optional, server storage is authoritative. */ }
    return () => { requestNumber.current++; };
  }, [load]);
  useEffect(() => { onDirty(dirty || aiDirty); }, [dirty, aiDirty, onDirty]);
  useEffect(() => { onBusy(locked); }, [locked, onBusy]);
  useEffect(() => {
    try {
      if (dirty && draft) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); else sessionStorage.removeItem(DRAFT_KEY);
      setDraftWarning("");
    } catch { setDraftWarning(dirty ? "此浏览器不能暂存草稿，请保存成功后再离开。" : ""); }
  }, [draft, dirty]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function edit(report?: Note) {
    if (locked) return;
    if (dirty && !window.confirm("放弃当前尚未保存的周报修改？")) return;
    setDraft(report ? { id: report.id, title: report.title, body: report.body, version: report.version } : { id: crypto.randomUUID(), title: "", body: "", version: 0 });
    setDirty(false); setError(""); setMessage("");
  }
  function cancel() {
    if (dirty && !window.confirm("放弃当前尚未保存的周报修改？")) return;
    setDraft(null); setDirty(false); setError("");
  }
  async function save() {
    if (!draft || pending.current || aiBusy) return;
    requestNumber.current++; setLoading(false);
    pending.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save", kind: "weekly_report", ...draft }) });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || "周报未保存，请重试。输入已保留。");
      setReports(previous => [value.note, ...previous.filter(r => r.id !== value.note.id)].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id)));
      setSelected(value.note.id); setDraft(null); setDirty(false); setMessage("周报已保存。手机、iPad 和电脑均可在此查看。");
    } catch (e) { setError((e as Error).message); }
    finally { pending.current = false; setBusy(false); }
  }
  function changePeriod(field: "start" | "end", value: string) {
    if (locked || (aiDirty && !window.confirm("本期 AI 结果尚未保存。切换日期会清除结果，仍要切换吗？"))) return;
    setPeriod(previous => ({ ...previous, [field]: value }));
  }
  async function acceptAIReport(result: AIReportResult, preview: AIReportPreview, target: AIReportTarget | null) {
    if (draft || pending.current) throw new Error("请先保存或取消当前周报编辑，AI 结果会保留。");
    let original: Note | undefined;
    if (target) {
      // Read the selected report afresh; a concurrent edit must not be silently overwritten.
      for (let offset = 0; offset < 1000;) {
        const response = await fetch(`/api/notes?kind=weekly_report&offset=${offset}`, { cache: "no-store" });
        const value = await response.json();
        if (!response.ok) throw new Error(value.error || "无法核对原周报，AI 结果已保留，请稍后重试。");
        const notes = value.notes as Note[];
        original = notes.find(note => note.id === target.id);
        if (original || !value.hasMore || !notes.length) break;
        offset += notes.length;
      }
      if (!original || original.kind !== "weekly_report" || original.version !== target.version) throw new Error("原周报已变化或无法找到。为保护原文，没有打开替换稿；请重新检查本期资料。");
    } else {
      if (preview.existingReports.length) throw new Error("请先选择本期已有的周报，不会创建重复报告。");
      const response = await fetch("/api/ai-reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "preview", scope: { kind: "weekly", ...period } }), cache: "no-store" });
      const latest = await response.json();
      if (!response.ok) throw new Error(latest.error || "无法核对是否已有本期周报，AI 结果已保留。");
      if (latest.existingReports.length) throw new Error("本期刚新增了已保存的周报。为避免重复，没有新建草稿；请重新检查资料并选择追加对象。");
    }
    const body = original ? `${original.body}\n\nAI 补充分析（${period.start}–${period.end}）\n${result.text}` : result.text;
    if (body.length > NOTE_BODY_LIMIT) throw new Error(`保留原文后超过 ${NOTE_BODY_LIMIT.toLocaleString()} 字，不能直接追加。请先在原周报中整理内容；AI 结果仍保留在这里。`);
    setDraft({ id: original?.id || crypto.randomUUID(), title: original?.title || preview.title.slice(0, NOTE_TITLE_LIMIT), body, version: original?.version || 0 });
    setDirty(true); setError(""); setMessage("");
    window.setTimeout(() => { editorRef.current?.querySelector("input")?.focus(); }, 0);
  }
  return <section className="weekly-reports" aria-labelledby="weekly-reports-title">
    <div className="weekly-toolbar"><div><h2 id="weekly-reports-title">总管周报</h2><p>每周的进展、风险与下一步，集中在这里。</p></div><div className="weekly-actions"><button type="button" className="weekly-secondary" disabled={locked || loading} onClick={() => edit()}>添加周报</button><button type="button" disabled={locked || loading} onClick={() => void load()}>{loading ? "正在刷新…" : "刷新周报"}</button></div></div>
    <p className="weekly-hint">刷新只读取已保存的报告，不调用 AI，也不会重新同步日历或账目。{checked && <span role="status">上次读取：{stamp(checked)}</span>}</p>
    <APIUsageRecord />
    <div className="jr-ai-period"><label>报告开始日期<input type="date" value={period.start} disabled={locked} onChange={e => changePeriod("start", e.target.value)} /></label><label>报告结束日期<input type="date" value={period.end} disabled={locked} onChange={e => changePeriod("end", e.target.value)} /></label><p>默认上一个完整周一至周日 · 布里斯班时间<br />可自选，最多 31 天</p></div>
    <AIReportPanel scope={{ kind: "weekly", ...period }} blockedReason={busy ? "周报正在保存，请稍等。" : periodError || undefined} useBlockedReason={draft ? "请先保存或取消下方正在编辑的周报，再使用这次结果。" : undefined} onBusy={setAIBusy} onDirty={setAIDirty} onUseWeekly={acceptAIReport} />
    {message && <p className="weekly-notice" role="status">{message}</p>}
    {loadError && <p className="weekly-error" role="alert">{loadError} 当前已显示的报告会保留。<button type="button" disabled={loading || locked} onClick={() => void load()}>重试读取</button></p>}
    {draft && <form ref={editorRef} className="weekly-editor" onSubmit={e => { e.preventDefault(); void save(); }}>
      <h3>{draft.version ? "编辑这份周报" : "保存新的周报"}</h3>
      <fieldset disabled={locked}><label>报告标题 / 周期<input required maxLength={NOTE_TITLE_LIMIT} value={draft.title} placeholder="例如：总管周报 2026.09.28–10.04" onChange={e => { setDraft({ ...draft, title: e.target.value }); setDirty(true); }} /></label>
        <label>完整报告<textarea required rows={14} maxLength={NOTE_BODY_LIMIT} value={draft.body} placeholder="粘贴整理好的报告。把每一节标题单独放在一行，便于展开阅读。" onChange={e => { setDraft({ ...draft, body: e.target.value }); setDirty(true); }} /></label>
        <p>{draft.body.length.toLocaleString()} / {NOTE_BODY_LIMIT.toLocaleString()} 字{dirty ? " · 尚未保存" : ""}</p>
        <div className="weekly-actions"><button type="submit">{busy ? "正在保存…" : "保存周报"}</button><button type="button" className="weekly-secondary" onClick={cancel}>取消编辑</button></div>
      </fieldset>
      {draftWarning && <p role="alert">{draftWarning}</p>}{error && <p className="weekly-error" role="alert">{error}</p>}
    </form>}
    {current && <><div className="weekly-selection"><label>选择报告<select value={current.id} disabled={locked || !!draft} onChange={e => setSelected(e.target.value)}>{reports.map(r => <option key={r.id} value={r.id}>{noteTitle(r)}</option>)}</select></label>{hasMore && <button type="button" className="weekly-secondary" disabled={loading || locked} onClick={() => void load(reports.length)}>读取更早周报</button>}</div>
      <article className="weekly-paper" key={`${current.id}:${current.version}`}><header><h3>{noteTitle(current)}</h3><div className="weekly-paper-meta"><time dateTime={current.updated_at}>报告保存于 {stamp(current.updated_at)}</time><button type="button" className="weekly-secondary" disabled={locked || !!draft} onClick={() => edit(current)}>编辑这份周报</button></div></header>
        {reportSections(current.body).map((section, index) => index === 0 ? <section className="weekly-overview" key={index}><h4>{section.heading}</h4><p>{section.body}</p></section> : <details className="weekly-section" key={index} open={/补充确认|下周最重要/.test(section.heading)}><summary>{section.heading}</summary><p>{section.body}</p></details>)}
        <details className="weekly-original"><summary>查看完整原文</summary><p>{current.body}</p></details>
      </article></>}
    {!current && <p className="weekly-empty" role="status">{loading ? "正在读取已保存的周报…" : loadError ? "暂时无法读取周报，请重试。" : "还没有已保存的周报。点击「添加周报」粘贴整理好的内容，之后可在这里刷新查看。"}</p>}
  </section>;
}
