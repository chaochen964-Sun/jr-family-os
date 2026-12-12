"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { actionSources, actionStatuses, reviewDecisions, type ActionCard, type ActionSource, type ActionStatus, type BehaviorExperiment, type HouseholdSnapshot, type LifeProjectReview, type ReviewDecision, type WeeklyReview } from "../lib/action-lab";

const emptyCard = (): ActionCard => ({ id: "", title: "", source: "自己", why: "", value: "", path: "", cost: "", test: "", goCriteria: "", stopCriteria: "", nextAction: "", feedbackDate: "", status: "Clarify", created_at: "", updated_at: "" });
const emptyExperiment = (): BehaviorExperiment => ({ id: "", trigger: "", oldPattern: "", newPattern: "", experiment: "", result: "", learning: "", systemUpdate: "", status: "Test", created_at: "", updated_at: "" });
const emptySnapshot = (): HouseholdSnapshot => ({ cashOffset: "", investments: "", propertyValueDebt: "", monthlyFixedCost: "", businessCapital: "", rubyIncome: "", jackIncome: "", goals: "", updated_at: null });
const emptyWeekly = (): WeeklyReview => ({ id: "", weekStart: new Date().toISOString().slice(0, 10), completed: "", outcomes: "", delays: "", newPits: "", dropCandidates: "", nextThree: "", created_at: "", updated_at: "" });
const stamp = (value: string | null) => value ? new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", timeZone: "Australia/Brisbane" }).format(new Date(value)) : "未设反馈日";

async function postLab(payload: unknown) {
  const response = await fetch("/api/action-lab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || "Action Lab 未保存");
  return value;
}

function Field({ label, value, onChange, area = false, required = false, placeholder = "" }: { label: string; value: string; onChange: (value: string) => void; area?: boolean; required?: boolean; placeholder?: string }) {
  return <label>{label}{area ? <textarea required={required} rows={3} maxLength={1500} value={value} placeholder={placeholder} onChange={event => onChange(event.target.value)} /> : <input required={required} maxLength={180} value={value} placeholder={placeholder} onChange={event => onChange(event.target.value)} />}</label>;
}

export function ActionLab() {
  const [cards, setCards] = useState<ActionCard[]>([]), [experiments, setExperiments] = useState<BehaviorExperiment[]>([]), [projects, setProjects] = useState<LifeProjectReview[]>([]), [snapshot, setSnapshot] = useState<HouseholdSnapshot>(emptySnapshot()), [weekly, setWeekly] = useState<WeeklyReview[]>([]);
  const [card, setCard] = useState<ActionCard>(emptyCard()), [experiment, setExperiment] = useState<BehaviorExperiment>(emptyExperiment()), [review, setReview] = useState<WeeklyReview>(emptyWeekly());
  const [tab, setTab] = useState<"cards" | "experiments" | "life" | "weekly">("cards"), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const reload = useCallback(async () => {
    try {
      const response = await fetch("/api/action-lab", { cache: "no-store" }), value = await response.json();
      if (!response.ok) throw new Error(value.error);
      setCards(value.cards || []); setExperiments(value.experiments || []); setProjects(value.projects || []); setSnapshot(value.snapshot || emptySnapshot()); setWeekly(value.weekly || []); setError("");
    } catch (reloadError) { setError((reloadError as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void reload(), 0);
    return () => window.clearTimeout(timer);
  }, [reload]);
  async function save(payload: unknown, message: string) {
    setBusy(true); setError(""); setNotice("");
    try { await postLab(payload); setNotice(message); await reload(); return true; }
    catch (saveError) { setError((saveError as Error).message); return false; }
    finally { setBusy(false); }
  }
  const waiting = cards.filter(item => item.status === "Waiting").slice(0, 3);
  const ideaCards = cards.filter(item => item.source === "自己" && /idea|点子|想法|产品|商业|生意/i.test(`${item.title} ${item.path} ${item.test}`)).slice(0, 4);
  const activeExperiments = experiments.filter(item => !["Done", "Drop"].includes(item.status)).slice(0, 3);
  const scoreRows = useMemo(() => projects.map(project => ({ ...project, load: [project.stress, project.rubyHours, project.jackHours].filter(Boolean).join(" / ") || "未填" })), [projects]);
  return <div className="action-lab">
    <section className="action-hero">
      <div><h2>Action Lab / 行动实验室</h2><p>先判断，再执行。把兴奋、责任和机会变成小实验，而不是自动开新坑。</p></div>
      <div className="decision-loop">{["WHY", "VALUE", "PATH", "TEST", "FEEDBACK"].map(step => <span key={step}>{step}</span>)}<strong>Continue / Adjust / Stop</strong></div>
    </section>
    <section className="daily-decision panel"><h3>每日决策提醒</h3><div>{["WHY 真正目标", "VALUE 具体价值", "PATH 当前/更优路径", "NEXT 最小明确动作", "FEEDBACK 何时获得反馈"].map(item => <span key={item}>{item}</span>)}</div><ul><li>我做的事与结果有什么关系？</li><li>这是在推进，还是因为兴奋开新坑？</li><li>做到什么程度应该继续、调整或停止？</li></ul></section>
    {error && <p className="ops-error" role="alert">{error}</p>}{notice && <p className="jr-action-feedback" role="status">{notice}</p>}
    <nav className="lab-tabs" aria-label="Action Lab 功能">{[["cards", "评估卡"], ["experiments", "行为实验"], ["life", "家庭复盘"], ["weekly", "Weekly Close Loop"]].map(([key, label]) => <button key={key} className={tab === key ? "active" : ""} onClick={() => setTab(key as typeof tab)}>{label}</button>)}</nav>
    {loading ? <p>正在读取 Action Lab…</p> : <>
      {tab === "cards" && <section className="lab-grid">
        <form className="panel lab-form" onSubmit={async event => { event.preventDefault(); if (await save({ action: "save_card", card }, "评估卡已保存。")) setCard(emptyCard()); }}>
          <h3>新增任务 / Idea 评估卡</h3><Field label="标题" required value={card.title} onChange={value => setCard({ ...card, title: value })} placeholder="例如：Food Van 新路线验证" />
          <div className="lab-row"><label>来源<select value={card.source} onChange={event => setCard({ ...card, source: event.target.value as ActionSource })}>{actionSources.map(value => <option key={value}>{value}</option>)}</select></label><label>状态<select value={card.status} onChange={event => setCard({ ...card, status: event.target.value as ActionStatus })}>{actionStatuses.map(value => <option key={value}>{value}</option>)}</select></label><label>Feedback/Review date<input type="date" value={card.feedbackDate || ""} onChange={event => setCard({ ...card, feedbackDate: event.target.value })} /></label></div>
          <Field label="WHY" area value={card.why} onChange={value => setCard({ ...card, why: value })} /><Field label="VALUE" area value={card.value} onChange={value => setCard({ ...card, value: value })} /><Field label="PATH / 替代路径" area value={card.path} onChange={value => setCard({ ...card, path: value })} /><Field label="COST（时间 / 资金 / 维护）" area value={card.cost} onChange={value => setCard({ ...card, cost: value })} /><Field label="最小 TEST" area value={card.test} onChange={value => setCard({ ...card, test: value })} /><Field label="Go criteria" area value={card.goCriteria} onChange={value => setCard({ ...card, goCriteria: value })} /><Field label="Stop / Drop criteria" area value={card.stopCriteria} onChange={value => setCard({ ...card, stopCriteria: value })} /><Field label="Next Action" area value={card.nextAction} onChange={value => setCard({ ...card, nextAction: value })} />
          <button disabled={busy}>保存评估卡</button>
        </form>
        <section className="panel lab-list"><h3>正在评估</h3>{cards.length ? cards.map(item => <article key={item.id}><button onClick={() => setCard(item)}>编辑</button><small>{item.source} · {item.status} · {stamp(item.feedbackDate)}</small><strong>{item.title}</strong><p>{item.nextAction || item.test || "还没有最小动作，先 Clarify。"}</p></article>) : <p>还没有评估卡。模糊任务先进入 Clarify。</p>}</section>
        <section className="panel idea-lot"><h3>Idea Parking Lot</h3>{ideaCards.length ? ideaCards.map(item => <p key={item.id}><b>{item.title}</b><span>{item.test || "先验证需求、替代方案、第一批用户、付费意愿、维护和获客成本。"}</span></p>) : <p>新商业 / 产品 Idea 默认先验证需求，不直接进入 Build。</p>}</section>
      </section>}
      {tab === "experiments" && <section className="lab-grid">
        <form className="panel lab-form" onSubmit={async event => { event.preventDefault(); if (await save({ action: "save_experiment", experiment }, "行为实验已保存。")) setExperiment(emptyExperiment()); }}>
          <h3>Behavior Experiments</h3><Field label="Trigger" required value={experiment.trigger} onChange={value => setExperiment({ ...experiment, trigger: value })} /><Field label="旧模式" area value={experiment.oldPattern} onChange={value => setExperiment({ ...experiment, oldPattern: value })} /><Field label="新模式" area value={experiment.newPattern} onChange={value => setExperiment({ ...experiment, newPattern: value })} /><Field label="Experiment" area value={experiment.experiment} onChange={value => setExperiment({ ...experiment, experiment: value })} /><Field label="Result" area value={experiment.result} onChange={value => setExperiment({ ...experiment, result: value })} /><Field label="Learning" area value={experiment.learning} onChange={value => setExperiment({ ...experiment, learning: value })} /><Field label="System Update" area value={experiment.systemUpdate} onChange={value => setExperiment({ ...experiment, systemUpdate: value })} />
          <label>状态<select value={experiment.status} onChange={event => setExperiment({ ...experiment, status: event.target.value as ActionStatus })}>{actionStatuses.map(value => <option key={value}>{value}</option>)}</select></label><button disabled={busy}>保存行为实验</button>
        </form>
        <section className="panel lab-list"><h3>Personal Operating Manual</h3>{experiments.length ? experiments.map(item => <article key={item.id}><button onClick={() => setExperiment(item)}>编辑</button><small>{item.status}</small><strong>{item.trigger}</strong><p>{item.systemUpdate || item.learning || "实验完成后，把系统更新写在这里。"}</p></article>) : <p>先记录一个反复出现的触发场景。</p>}</section>
      </section>}
      {tab === "life" && <section className="life-review">
        <form className="panel snapshot" onSubmit={event => { event.preventDefault(); void save({ action: "save_snapshot", snapshot }, "Household Snapshot 已保存。"); }}><h3>Household Snapshot</h3><div className="snapshot-grid">{Object.entries({ cashOffset: "现金 / offset", investments: "投资资产", propertyValueDebt: "房产市值和贷款", monthlyFixedCost: "每月固定开支", businessCapital: "生意投入资本", rubyIncome: "Taylor 收入", jackIncome: "Alex 收入" }).map(([key, label]) => <Field key={key} label={label} value={snapshot[key as keyof HouseholdSnapshot] as string} onChange={value => setSnapshot({ ...snapshot, [key]: value })} />)}</div><Field label="未来 3–5 年三个最重要家庭目标" area value={snapshot.goals} onChange={value => setSnapshot({ ...snapshot, goals: value })} /><button disabled={busy}>保存家庭快照</button></form>
        <section className="panel life-table"><h3>Life & Family Review</h3>{scoreRows.map(project => <form key={project.id} onSubmit={event => { event.preventDefault(); void save({ action: "save_life_project", project }, `${project.name} 已保存。`); }}><strong>{project.name}</strong><div className="life-fields"><Field label="每月净收入/价值" value={project.monthlyValue} onChange={value => setProjects(items => items.map(item => item.id === project.id ? { ...item, monthlyValue: value } : item))} /><Field label="占用资金" value={project.capitalUsed} onChange={value => setProjects(items => items.map(item => item.id === project.id ? { ...item, capitalUsed: value } : item))} /><Field label="Taylor 每周小时" value={project.rubyHours} onChange={value => setProjects(items => items.map(item => item.id === project.id ? { ...item, rubyHours: value } : item))} /><Field label="Alex 每周小时" value={project.jackHours} onChange={value => setProjects(items => items.map(item => item.id === project.id ? { ...item, jackHours: value } : item))} /></div><div className="score-fields">{(["stress", "certainty", "growth", "rubyWillingness"] as const).map(key => <label key={key}>{key === "stress" ? "压力" : key === "certainty" ? "确定性" : key === "growth" ? "增长潜力" : "Taylor 长期意愿"}<input type="number" min="1" max="5" value={project[key] ?? ""} onChange={event => setProjects(items => items.map(item => item.id === project.id ? { ...item, [key]: event.target.value ? Number(event.target.value) : null } : item))} /></label>)}<label>决策<select value={project.decision} onChange={event => setProjects(items => items.map(item => item.id === project.id ? { ...item, decision: event.target.value as ReviewDecision } : item))}>{reviewDecisions.map(value => <option key={value}>{value}</option>)}</select></label></div><Field label="当前最大问题" area value={project.biggestIssue} onChange={value => setProjects(items => items.map(item => item.id === project.id ? { ...item, biggestIssue: value } : item))} /><button disabled={busy}>保存这一行</button></form>)}</section>
      </section>}
      {tab === "weekly" && <section className="lab-grid">
        <form className="panel lab-form" onSubmit={async event => { event.preventDefault(); if (await save({ action: "save_weekly", review }, "Weekly Close Loop 已保存。")) setReview(emptyWeekly()); }}><h3>Weekly Close Loop</h3><label>周开始日期<input type="date" value={review.weekStart} onChange={event => setReview({ ...review, weekStart: event.target.value })} /></label><Field label="本周完成" area value={review.completed} onChange={value => setReview({ ...review, completed: value })} /><Field label="实际结果" area value={review.outcomes} onChange={value => setReview({ ...review, outcomes: value })} /><Field label="拖延原因" area value={review.delays} onChange={value => setReview({ ...review, delays: value })} /><Field label="新坑" area value={review.newPits} onChange={value => setReview({ ...review, newPits: value })} /><Field label="该 Drop 的项目" area value={review.dropCandidates} onChange={value => setReview({ ...review, dropCandidates: value })} /><Field label="下周最重要 3 件事" area value={review.nextThree} onChange={value => setReview({ ...review, nextThree: value })} /><button disabled={busy}>保存周复盘</button></form>
        <section className="panel today-priorities"><h3>日常优先显示</h3><p><b>今日必须完成 1–3 件：</b>{cards.filter(item => item.status === "Continue" || item.status === "Test").slice(0, 3).map(item => item.nextAction || item.title).join("；") || "先从评估卡中选出。"}</p><p><b>Waiting Feedback：</b>{waiting.map(item => item.title).join("；") || "暂无等待反馈。"}</p><p><b>本周实验：</b>{activeExperiments.map(item => item.trigger).join("；") || "暂无进行中行为实验。"}</p></section>
        <section className="panel lab-list"><h3>历史周复盘</h3>{weekly.length ? weekly.map(item => <article key={item.id}><button onClick={() => setReview(item)}>编辑</button><small>{item.weekStart}</small><strong>{item.nextThree || "未填写下周三件事"}</strong><p>{item.dropCandidates || item.delays || "已保存，可继续补充。"}</p></article>) : <p>本周结束时写第一条。</p>}</section>
      </section>}
    </>}
  </div>;
}
