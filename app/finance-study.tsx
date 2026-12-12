"use client";

import { useState } from "react";
import data from "../data/finance-study.json";
import { financeCalendarWeek, financeWeekDates, FINANCE_TRIAL_WEEKS } from "../lib/finance-study";

const tracks = [
  { key: "real", name: "现实财经", hours: 6, preparation: "选一段短的英伟达或 Alphabet 材料，记下第一句跟不上的地方。", method: "3 小时讨论和阅读 · 2 小时查材料或做表 · 1 小时复述" },
  { key: "classic", name: "《国富论》", hours: 4, preparation: "选定译本，定位导论和第一篇第 1 章；页码按手上的版本。", method: "2 小时读原文 · 1 小时补背景与讨论 · 1 小时画论证并复述" },
] as const;
const dateRange = (week: number) => {
  const { start, end } = financeWeekDates(week);
  return `${start} 至 ${end}`;
};
const weekLabel = (week: number) => week < 0 ? "下一门课预习" : week === 0 ? "课前准备" : `第 ${week} 周`;

export function FinanceStudy() {
  const calendarWeek = financeCalendarWeek(new Date());
  const prepWeek = FINANCE_TRIAL_WEEKS + 1;
  const scheduled = calendarWeek > FINANCE_TRIAL_WEEKS ? -1 : calendarWeek;
  const [selected, setSelected] = useState<number | null>(null);
  const week = selected ?? scheduled;
  const month = week > 0 ? data.months[Math.floor((week - 1) / 4)] : null;
  const index = (week - 1) % 4;

  return <>
    <section className="panel finance-study-plan" aria-labelledby="finance-study-title">
      <h2 id="finance-study-title">投资与财经一年课程</h2>
      <p className="study-schedule"><strong>{calendarWeek > prepWeek ? "下一门课开课日期待定" : weekLabel(scheduled)}</strong>
        {calendarWeek <= prepWeek && <span>{dateRange(calendarWeek)}</span>}</p>
      <p className="study-muted">正式开课后每周计划 10 小时：现实财经 6 小时，《国富论》4 小时。周五开始，周四复盘。{calendarWeek === 0 && " 12 月 4 日起为第 1 周。"}</p>
      <div className="study-week-controls">
        <label htmlFor="finance-study-week">查看周次</label>
        <select id="finance-study-week" value={week} onChange={event => setSelected(Number(event.target.value))}>
          <option value={0}>课前准备</option>
          {data.modules.map((title, module) => <optgroup key={title} label={title}>
            {module === 1 && <option value={-1}>下一门课预习 · 不打卡</option>}
            {Array.from({ length: 12 }, (_, i) => 12 * module + i + 1)
              .map(n => <option value={n} key={n}>{weekLabel(n)} · {n <= FINANCE_TRIAL_WEEKS ? financeWeekDates(n).start : "日期待定"}</option>)}
          </optgroup>)}
        </select>
        {week !== scheduled && <button type="button" className="academy-return" onClick={() => setSelected(null)}>回到当前周</button>}
      </div>
      <h3>{weekLabel(week)}{week > 0 && "计划"}</h3>
      <p className="study-muted">{week > FINANCE_TRIAL_WEEKS ? "开课日期待定" : dateRange(week < 0 ? prepWeek : week)}{month && ` · ${data.modules[Math.floor((week - 1) / 12)]}`}</p>
      {week < 0 ? <p>这周留作预习「{data.modules[1]}」，不安排正式学习打卡。</p> : <div className="study-tracks">
        {tracks.map(track => <section key={track.key} aria-label={track.name + "计划"}>
          <h4>{track.name}</h4>
          <p>{month ? month[track.key][index] : track.preparation}</p>
          <p className="study-muted">{track.method}</p>
        </section>)}
      </div>}
      {month && <details className="study-disclosure">
        <summary>查看两条线的本月产出</summary>
        <p><strong>现实财经：</strong>{month.realOutput}</p>
        <p><strong>《国富论》：</strong>{month.classicOutput}</p>
      </details>}
      <details className="study-disclosure">
        <summary>年度路线 · 4 门课、48 个学习周</summary>
        <ol>{data.modules.map((title, i) => <li key={title}>第 {i * 12 + 1}–{(i + 1) * 12} 周：{title}</li>)}</ol>
        <p>《国富论》全年配合现实线的主题穿读。其余时间留作回顾、补课或休息。</p>
      </details>
    </section>
    <section className="panel finance-study-log" aria-labelledby="finance-study-log-title">
      <h3 id="finance-study-log-title">实际进度</h3>
      <p className="study-muted">按《双线学习记录》展示最近记录。计划周次不等于实际进度。</p>
      <div className="study-tracks">
        {tracks.map(track => {
          const rows = data.logs[track.key], latest = rows.at(-1);
          const showLog = (row: typeof rows[number]) => <dl className="study-log-entry">
            {[
              ["材料", row.material],
              ["卡点与复述", row.reflection],
              [track.key === "real" ? "下一步" : "现实类比", row.next],
              ["视频记录", row.video],
            ].filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>;
          return <section key={track.key} aria-label={track.name + "实际进度"}>
            <h4>{track.name}{latest && ` · ${latest.week}`}</h4>
            {latest ? showLog(latest) : <p>这条线还没有学习记录。</p>}
            {rows.length > 1 && <details className="study-disclosure"><summary>先前记录（{rows.length - 1}）</summary>
              {rows.slice(0, -1).reverse().map((row, i) => <div key={i}><p><strong>{row.week}</strong></p>{showLog(row)}</div>)}
            </details>}
          </section>;
        })}
      </div>
      <p className="study-muted">Vlog 单独记录：启动后每周两期，制作另计 6 小时；不算入学习时数。</p>
      <p className="study-muted">{data.edition} · 实际记录以最近一次导入为准。</p>
    </section>
  </>;
}
