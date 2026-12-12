"use client";

import { useEffect, useState } from "react";
import type { CompanyAnnualReport, ReportAmount } from "../lib/company-annual-report-types";

const money = (amount: number) => `${amount < 0 ? "−" : ""}A$${Math.abs(amount).toLocaleString("en-AU")}`;
function Pages({ pages }: { pages: number[] }) {
  return <span className="annual-pages">原 PDF 第 {pages.join("、")} 页</span>;
}
function Amounts({ rows }: { rows: ReportAmount[] }) {
  return <dl className="annual-amounts">{rows.map(row => <div key={row.label}>
    <dt>{row.label}<Pages pages={row.pages} />{row.note && <small>{row.note}</small>}</dt>
    <dd>{money(row.amount)}</dd>
  </div>)}</dl>;
}

export function AnnualReportContent({ report: r }: { report: CompanyAnnualReport }) {
  return <article className="panel annual-report" aria-labelledby={`annual-${r.id}`}>
    <header className="annual-heading">
      <h3 id={`annual-${r.id}`}>{r.title}</h3>
      <p>{r.company.business} · {r.period.start} 至 {r.period.end} · {r.currency}</p>
      <p>年度汇总，独立于日常流水和家庭资产；不重复计入收入支出。</p>
    </header>
    <p className="annual-status">{r.status.review} · {r.status.signature} · {r.status.lodgement}</p>
    <p>{r.confirmation.by} 于 {r.confirmation.date} 确认（确认日不是签署或付款日期）。</p>
    <p className="annual-caution">{r.confirmation.numericNote}</p>
    <dl className="annual-key-figures">
      {r.keyFigures.map(row => <div key={row.label}><dt>{row.label}</dt><dd>{money(row.amount)}</dd><small>{row.note}<Pages pages={row.pages} /></small></div>)}
    </dl>
    <p className="annual-caution">{r.taxNote}<Pages pages={r.tax.pages} /></p>
    <details className="annual-detail" open>
      <summary>年度经营数据</summary>
      <Amounts rows={r.profitAndLoss} />
      <p>{r.tax.reconciliation}<Pages pages={r.tax.pages} /></p>
    </details>
    <details className="annual-detail">
      <summary>6 月 30 日资产负债快照</summary>
      <Amounts rows={r.balanceSheet} />
    </details>
    {r.supplementarySections?.map(section => <details className="annual-detail" key={section.title}>
      <summary>{section.title}</summary>
      <p>{section.note}</p>
      <Amounts rows={section.rows} />
    </details>)}
    <section className="annual-invoice" aria-labelledby={`invoice-${r.id}`}>
      <h4 id={`invoice-${r.id}`}>会计费：{money(r.invoice.total)} · {r.invoice.paymentStatus}</h4>
      <p>到期 {r.invoice.dueOn}；开票 {r.invoice.issuedOn}；含 GST {money(r.invoice.gst)}。{r.invoice.number}<Pages pages={r.invoice.pages} /></p>
      <p>付款状态依据 {r.confirmation.by} 于 {r.confirmation.date} 的确认；未自动新增银行或家庭付款流水。这是新财年的账单，未并入截至 2026 年 6 月 30 日的上述费用。</p>
    </section>
    {r.reviewItems.length > 0 && <details className="annual-detail">
      <summary>核对记录（已处理 {r.reviewItems.filter(item => item.status === "resolved").length} 项 · 待处理 {r.reviewItems.filter(item => item.status === "pending").length} 项）</summary>
      <p>以下处理状态依据 {r.confirmation.by} 于 {r.confirmation.date} 的确认；页码仅用于定位原 PDF 中的相关内容，不是修订或签署证明。</p>
      <ul>{r.reviewItems.map(item => <li key={item.text}>{item.text}<Pages pages={item.pages} /></li>)}</ul>
      <p>这里只保留核对清单，没有自动创建待办、预约、付款或提交申报。</p>
    </details>}
    <details className="annual-detail annual-source">
      <summary>来源、店铺对应关系与记录口径</summary>
      <p>{r.source.filename}，共 {r.source.pageCount} 页；收到日期 {r.receivedOn}。以上页码按整份 PDF 的页序计，不是各附件的内部页码。</p>
      <p>{r.company.name} · ABN {r.company.abn}。{r.period.commencedThisYear && "税表标注本年度开始经营（PDF 第 17 页）。"}</p>
      <ul>{r.company.mappingEvidence.map(evidence => <li key={evidence}>{evidence}</li>)}</ul>
      <p>结构化年度记录 · 第 {r.version} 版。原 PDF 不作为公开资源发布；后续确认以新版本更新本条，不另行重复累计。</p>
    </details>
  </article>;
}

export function CompanyAnnualReports() {
  const [reports, setReports] = useState<CompanyAnnualReport[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(""); setReports(null);
    async function load() {
      try {
        const response = await fetch("/api/business/annual-reports", { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "年度汇总暂时无法读取。");
        if (!controller.signal.aborted) setReports(data.reports);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "年度汇总暂时无法读取。");
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);
  if (error) return <section className="panel annual-feedback"><p role="alert">{error}</p><button type="button" onClick={() => setAttempt(n => n + 1)}>重新读取年度汇总</button></section>;
  if (reports === null) return <p className="annual-feedback" role="status">正在读取私人年度汇总…</p>;
  if (reports.length === 0) return <p className="annual-feedback">暂无已保存的经营主体年度汇总。</p>;
  return <section className="annual-reports" aria-label="经营主体年度汇总">{reports.map(report => <AnnualReportContent key={report.id} report={report} />)}</section>;
}
