"use client";

import { useEffect, useState } from "react";
import type { BusinessMonthlyAmount, BusinessMonthlyReport } from "../lib/business-monthly-report-types";

const money = (amount: string | null) => amount === null ? "待补" : `A$${Number(amount).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const monthLabel = (month: string) => `${month.slice(0, 4)} 年 ${Number(month.slice(5))} 月账本`;

function AmountRows({ rows }: { rows: BusinessMonthlyAmount[] }) {
  return <dl className="business-monthly-breakdown">{rows.map(row => <div key={row.label}>
    <dt>{row.label}{row.note && <small>{row.note}</small>}</dt><dd>{money(row.amount)}</dd>
  </div>)}</dl>;
}

export function MonthlyReportContent({ record: r }: { record: BusinessMonthlyReport }) {
  const figures = [
    ["账本收入", r.totals.revenue], ["支付合计", r.totals.payments],
    ["其中：人工付款", r.totals.employmentPayments], ["账面收支结余", r.totals.surplus],
  ] as const;
  return <article className="business-monthly-record" aria-labelledby={`month-${r.id}`}>
    <header><div><h4 id={`month-${r.id}`}>{monthLabel(r.bookMonth)}</h4><p>{r.periodStart} 至 {r.periodEnd}</p></div>
      <p className={r.status === "incomplete" ? "business-monthly-incomplete" : "business-monthly-status"}>{r.status === "incomplete" ? "记录待补" : "账本记录齐全"}</p>
    </header>
    <dl className="business-monthly-figures">{figures.map(([label, amount]) => <div key={label}><dt>{label}</dt><dd className={amount === null ? "business-monthly-incomplete" : undefined}>{money(amount)}</dd></div>)}</dl>
    {r.missingItems.length > 0 && <ul className="business-monthly-missing">{r.missingItems.map(item => <li key={item}>{item}</li>)}</ul>}
    <details className="business-monthly-detail"><summary>查看{Number(r.bookMonth.slice(5))}月构成与来源</summary>
      {r.knownSubtotals.length > 0 && <><h5>已记录部分，不是完整月总额</h5><AmountRows rows={r.knownSubtotals} /></>}
      {r.components.length > 0 && <><h5>金额构成（已含在合计内，不再相加）</h5><AmountRows rows={r.components} /></>}
      <ul>{r.notes.map(note => <li key={note}>{note}</li>)}</ul>
      <p className="business-monthly-source">来源：{r.source.filename} · {r.source.sheet}<br />结构化月度摘要 · 第 {r.version} 版</p>
    </details>
  </article>;
}

export function MonthlyReportsContent({ records }: { records: BusinessMonthlyReport[] }) {
  const businesses = Array.from(new Set(records.map(record => record.businessId)));
  return <section className="business-monthly" aria-labelledby="business-monthly-title">
    <header className="business-monthly-heading"><h2 id="business-monthly-title">店铺月度汇总</h2>
      <p>2026 年 7–9 月 · AUD · 按原账本的整周归属整理</p>
      <p>账本月份不等于自然月，两家店的覆盖日期不同。账面收支结余不是会计或税务净利润，也不是银行余额；记录齐全不代表已经对账。</p>
    </header>
    {businesses.map(id => {
      const rows = records.filter(record => record.businessId === id).sort((a, b) => a.bookMonth.localeCompare(b.bookMonth));
      return <section className="panel business-monthly-shop" key={id} aria-labelledby={`business-${id}`}>
        <header><h3 id={`business-${id}`}>{rows[0].businessName}</h3><p>{rows[0].legalEntity}{id === "store_a" ? " · 已含 Food Van，不重复累计" : ""}</p></header>
        {rows.map(record => <MonthlyReportContent key={record.id} record={record} />)}
      </section>;
    })}
    <p className="business-monthly-scope">年度与月度汇总不可直接相加。</p>
  </section>;
}

export function BusinessMonthlyReports() {
  const [records, setRecords] = useState<BusinessMonthlyReport[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setRecords(null); setError("");
    async function load() {
      try {
        const response = await fetch("/api/business/monthly-reports", { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "月度汇总暂时无法读取。");
        if (!controller.signal.aborted) setRecords(data.records);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "月度汇总暂时无法读取。");
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);
  if (error) return <section className="panel business-monthly-feedback"><p role="alert">{error}</p><button type="button" onClick={() => setAttempt(n => n + 1)}>重新读取月度汇总</button></section>;
  if (records === null) return <p className="business-monthly-feedback" role="status">正在读取私人店铺月度汇总…</p>;
  if (records.length === 0) return <p className="business-monthly-feedback">暂无已保存的店铺月度汇总。</p>;
  return <MonthlyReportsContent records={records} />;
}
