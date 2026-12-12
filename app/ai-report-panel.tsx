"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { AIReportPreview, AIReportResult, AIReportScope, AIReportSaved } from "../lib/ai-report-types";

export type AIReportTarget = AIReportPreview["existingReports"][number];
type Props = {
  scope: AIReportScope | null;
  blockedReason?: string;
  useBlockedReason?: string;
  onBusy?: (busy: boolean) => void;
  onDirty?: (dirty: boolean) => void;
  onUseWeekly?: (result: AIReportResult, preview: AIReportPreview, target: AIReportTarget | null) => Promise<void>;
};
const stamp = (value: string) => new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short", timeZone: "Australia/Brisbane" }).format(new Date(value));

async function reportRequest<T>(body: object): Promise<T> {
  const controller = new AbortController(), timeout = window.setTimeout(() => controller.abort(), 65_000);
  try {
    const response = await fetch("/api/ai-reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store", signal: controller.signal });
    const value = await response.json().catch(() => null);
    if (!response.ok || !value) throw new Error(value?.error || "未收到服务器确认。没有自动重试，请稍后重新检查资料。");
    return value as T;
  } catch (e) {
    if (e instanceof Error && (e.name === "AbortError" || e instanceof TypeError)) throw new Error("连接中断或超时，未收到结果确认。生成调用可能已计费，请先核对用量；没有自动重试。");
    throw e;
  } finally { window.clearTimeout(timeout); }
}

export function AIReportPanel(props: Props) {
  // A different ledger revision or report period must never inherit the previous response.
  return <ReportSession key={JSON.stringify(props.scope)} {...props} />;
}

function ReportSession({ scope, blockedReason, useBlockedReason, onBusy, onDirty, onUseWeekly }: Props) {
  const [preview, setPreview] = useState<AIReportPreview | null>(null);
  const [result, setResult] = useState<AIReportResult | null>(null), [used, setUsed] = useState(false);
  const [targetId, setTargetId] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [operation, setOperation] = useState<"preview" | "generate" | "save" | "use" | null>(null);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const pending = useRef(false), live = useRef(true);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const request = useRef<{ hash: string; id: string } | null>(null);
  const headingId = useId();
  const isFinance = !scope || scope.kind === "finance", isWeekly = scope?.kind === "weekly", isChief = scope?.kind === "chief", busy = operation !== null, hasUnsaved = Boolean(result && !used);
  const usage = result?.usage || preview?.usage;
  const target = preview?.existingReports.find(report => report.id === targetId) || null;
  const needsTarget = Boolean(isWeekly && preview?.existingReports.length && !target);
  const exhausted = Boolean(usage && (usage.remainingUsd <= 0 || usage.attemptsToday >= usage.dailyLimit));
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => { onBusy?.(busy); return () => onBusy?.(false); }, [busy, onBusy]);
  useEffect(() => { onDirty?.(hasUnsaved); return () => onDirty?.(false); }, [hasUnsaved, onDirty]);
  useEffect(() => { if (result) resultHeading.current?.focus(); }, [result]);
  useEffect(() => {
    if (!busy && !hasUnsaved) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy, hasUnsaved]);

  async function inspect() {
    if (!scope || blockedReason || pending.current) return;
    if (hasUnsaved && !window.confirm("重新检查会清除这次尚未保存的 AI 结果。继续吗？")) return;
    pending.current = true; setOperation("preview"); setError(""); setNotice("");
    try {
      const value = await reportRequest<AIReportPreview>({ action: "preview", scope });
      if (!live.current) return;
      setPreview(value); setResult(null); setUsed(false); setAttempted(false);
      setTargetId(value.existingReports.length === 1 ? value.existingReports[0].id : "");
      request.current = null;
    } catch (e) { if (live.current) setError((e as Error).message); }
    finally { pending.current = false; if (live.current) setOperation(null); }
  }
  async function generate() {
    if (!scope || !preview?.configured || blockedReason || needsTarget || exhausted || result || attempted || pending.current) return;
    pending.current = true; setAttempted(true); setOperation("generate"); setError(""); setNotice("");
    // A failed request is never retried automatically. Check sources and usage before preparing another.
    if (request.current?.hash !== preview.sourceHash) request.current = { hash: preview.sourceHash, id: crypto.randomUUID() };
    try {
      const value = await reportRequest<AIReportResult>({ action: "generate", scope, sourceHash: preview.sourceHash, requestId: request.current.id });
      if (live.current) { setResult(value); setUsed(false); }
    } catch (e) { if (live.current) setError(`${(e as Error).message} 没有自动重试，也没有改动原记录。再次生成前，请先重新检查资料和用量。`); }
    finally { pending.current = false; if (live.current) setOperation(null); }
  }
  async function acceptResult() {
    if (!result || !preview || !scope || blockedReason || useBlockedReason || needsTarget || used || pending.current) return;
    pending.current = true; setOperation(isFinance ? "save" : "use"); setError("");
    try {
      if (isFinance) {
        const value = await reportRequest<{ savedAnalysis: AIReportSaved }>({ action: "save_finance", id: result.id, text: result.text });
        if (live.current) { setPreview({ ...preview, savedAnalysis: value.savedAnalysis }); setNotice("分析已保存。原月账金额和账目归属没有改变。"); }
      } else {
        if (!onUseWeekly) throw new Error("周报编辑入口暂不可用，生成结果已保留。");
        await onUseWeekly(result, preview, target);
        if (live.current) setNotice("已转入下方周报编辑区；保存是否成功，请以下方周报状态为准。");
      }
      if (live.current) setUsed(true);
    } catch (e) { if (live.current) setError((e as Error).message); }
    finally { pending.current = false; if (live.current) setOperation(null); }
  }
  return <section className="jr-ai" aria-labelledby={headingId} aria-busy={busy}>
    <div className="jr-ai-heading"><div><h3 id={headingId}>{isFinance ? "月账 AI 分析" : isChief ? "AI 今日简报" : "AI 整理本期周报"}</h3><p>{isFinance ? "先核对已保存的月账汇总，再交给 OpenAI 分析。不会改动原账。" : isChief ? "整理当前手动任务及今起七天的日程、房态；不读取邮件和短信正文或健康档案，只提供建议。" : "只整理 JR 中已保存的资料；缺项会注明待补，不自动创建待办。"}</p></div><button type="button" className="jr-ai-secondary" disabled={busy || Boolean(blockedReason) || !scope} onClick={() => void inspect()}>{operation === "preview" ? "正在检查资料…" : preview ? "重新检查资料" : isFinance ? "检查资料与已存分析" : "检查本期资料"}</button></div>
    <p className="jr-ai-hint">检查资料不会发送给 OpenAI；点击「生成」后才会发送下方汇总。</p>
    {blockedReason && <p className="jr-ai-warning" role="status">{blockedReason}</p>}
    {preview && <>
      {!preview.configured && <p className="jr-ai-warning" role="status">OpenAI API 尚未配置完成，暂时不能生成。请在服务器的安全配置中完成接入；不要把密钥贴到报告或聊天里。</p>}
      {exhausted && <p className="jr-ai-warning" role="status">本月预算或今日调用次数已达到上限，暂时不能生成。已有报告仍可查看。</p>}
      <details className="jr-ai-source"><summary>检查将发送的资料 · {preview.title}</summary><p>仅以下文字会作为本次资料发送。未保存输入、原始附件和照片不在其中。</p><pre>{preview.sourceText}</pre></details>
      {isWeekly && <div className="jr-ai-target">{preview.existingReports.length ? <><label>本期已有周报 · 保留原文并追加<select value={targetId} disabled={busy || Boolean(result)} onChange={e => setTargetId(e.target.value)}><option value="">请选择要补充的报告</option>{preview.existingReports.map(report => <option key={report.id} value={report.id}>{report.title} · 版本 {report.version}</option>)}</select></label><p>{needsTarget ? "同周期有多份报告，请明确选择追加对象后再生成；不会另建重复报告。" : "生成后先放入编辑区，原文及你的补充会保留。"}</p></> : <p>未发现同周期周报。生成后将打开一份新的周报草稿，由你核对保存。</p>}</div>}
      {!result && <div className="jr-ai-actions"><button type="button" disabled={busy || attempted || !preview.configured || exhausted || needsTarget || Boolean(blockedReason)} onClick={() => void generate()}>{operation === "generate" ? "正在生成，请稍等…" : attempted ? "请先重新检查资料与用量" : isFinance ? "生成月账分析" : isChief ? "生成今日简报" : "生成周报"}</button><span>不会自动发送消息、付款或预约</span></div>}
      {preview.savedAnalysis && !result && <details className="jr-ai-saved" open><summary>已保存的月账分析</summary><p>{stamp(preview.savedAnalysis.savedAt)} · {preview.savedAnalysis.model}{scope?.kind === "finance" && preview.savedAnalysis.sourceVersion !== scope.version ? " · 基于旧版月账，未包含后续修改" : " · 与当前月账版本一致"}</p><div className="jr-ai-text">{preview.savedAnalysis.text}</div></details>}
    </>}
    {result && <div className="jr-ai-result"><h4 ref={resultHeading} tabIndex={-1}>{isFinance ? "分析结果" : isChief ? "今日 AI 简报" : "周报预览"}{!used && <span> · 尚未保存</span>}</h4><p className="jr-ai-hint">{stamp(result.generatedAt)} · AI 可能出错，请核对原始记录。{isChief && "此简报不会自动保存，离开页面后消失。"}</p><div className="jr-ai-text">{result.text}</div>{!used && !isChief && <><div className="jr-ai-actions"><button type="button" disabled={busy || Boolean(blockedReason) || Boolean(useBlockedReason) || needsTarget} onClick={() => void acceptResult()}>{operation === "save" ? "正在保存分析…" : operation === "use" ? "正在准备编辑…" : isFinance ? "保存分析" : target ? "保留原文并追加到编辑区" : "放入周报编辑区"}</button></div>{useBlockedReason && <p className="jr-ai-warning">{useBlockedReason}</p>}</>}</div>}
    {error && <p className="jr-ai-error" role="alert">{error}</p>}
    {notice && <p className="jr-ai-notice" role="status">{notice}</p>}
  </section>;
}
