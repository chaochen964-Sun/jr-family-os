"use client";

import { useEffect, useState,useRef } from "react";
import { financeBaseline } from "../data/finance";
import { OperationsPanel } from "./operations-panel";
import { Agenda } from "./agenda";
import { AtelierMotionControl } from "./atelier-motion";
import { FinanceWorkspace } from "./finance-workspace";
import { FamilyHealthWorkspace,type HealthTarget } from "./family-health";
import { ActionLab } from "./action-lab";
import { WeeklyReports } from "./weekly-reports";
import { AIReportPanel } from "./ai-report-panel";
import { FamilyMilestones } from "./family-milestones";
import { CompanyAnnualReports } from "./company-annual-reports";
import { BusinessBasArchive } from "./business-bas-archive";
import { BusinessMonthlyReports } from "./business-monthly-reports";

type View = "today" | "agenda" | "projects" | "action" | "business" | "finance" | "health" | "memories" | "chief";

const nav: { id: View; label: string }[] = [
  { id: "agenda", label: "日历首页" }, { id: "today", label: "待办与接入" },
  { id: "projects", label: "总管周报" }, { id: "action", label: "Action Lab" },
  { id: "business", label: "经营" }, { id: "finance", label: "财务" },
  { id: "health", label: "健康" }, { id: "memories", label: "家庭记事" },
  { id: "chief", label: "AI 参谋" },
];
const primaryViews: View[] = ["agenda", "today", "finance", "health"];

function NavIcon({ name }: { name: View | "more" }) {
  const paths: Record<View | "more", string> = {
    agenda: "M5 5h14v15H5z M5 9h14 M8 3v4 M16 3v4 M8 12h2 M14 12h2 M8 16h2",
    today: "M9 6h11 M9 12h11 M9 18h11 M3 6l1 1 2-3 M3 12l1 1 2-3 M3 18l1 1 2-3",
    projects: "M5 3v13q0 3 3 3h12 M5 8h15 M16 4l4 4-4 4 M16 15l4 4-4 4",
    action: "M9 3h6 M10 3v5l-5 9a3 3 0 0 0 2.6 4.5h8.8A3 3 0 0 0 19 17l-5-9V3 M8 15h8 M10 11h4",
    business: "M4 20V4 M4 20h17 M8 16v-5 M13 16V7 M18 16v-8",
    finance: "M4 6h15v14H4z M4 6V4h13 M14 11h7v5h-7z M17 13.5h1",
    health: "M12 20 4 12a5 5 0 0 1 8-6 5 5 0 0 1 8 6Z M6 12h3l2-4 2 8 2-4h3",
    memories: "M12 22V10 M12 15C4 15 3 9 4 4c6 0 8 5 8 9 M12 11C12 5 17 2 21 3c0 5-3 9-9 9 M12 19l-4 3 M12 19l4 3",
    chief: "m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z",
    more: "M4 5h16 M4 12h16 M4 19h16",
  };
  return <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

function MobileNav({ view, onView }: { view: View; onView: (v: View) => void }) {
  const moreRef = useRef<HTMLDetailsElement>(null);
  function closeMore(returnFocus = false) {
    if (!moreRef.current) return;
    moreRef.current.open = false;
    if (returnFocus) moreRef.current.querySelector("summary")?.focus();
  }
  return <nav className="mobile-nav" aria-label="快捷导航">
    {primaryViews.map(id => { const item = nav.find(n => n.id === id)!; return <button key={id} type="button" aria-current={view === id ? "page" : undefined} className={view === id ? "active" : ""} onClick={() => { onView(id); closeMore(); }}><NavIcon name={id} /><span>{id === "agenda" ? "日历" : id === "today" ? "待办" : item.label}</span></button>; })}
    <details className="mobile-more" ref={moreRef}>
      <summary className={!primaryViews.includes(view) ? "active" : ""} onKeyDown={e => { if (e.key === "Escape") closeMore(true); }}><NavIcon name="more" /><span>更多</span></summary>
      <div className="mobile-more-panel"><strong>全部功能</strong>{nav.filter(n => !primaryViews.includes(n.id)).map(item => <button key={item.id} type="button" aria-current={view === item.id ? "page" : undefined} className={view === item.id ? "active" : ""} onClick={() => { onView(item.id); closeMore(true); }}><NavIcon name={item.id} /><span>{item.label}</span></button>)}</div>
    </details>
  </nav>;
}

function Logo() {
  return <div className="logo"><img src="/jr-ring-logo.png" alt="JR 红宝石戒指" width={256} height={256} /></div>;
}

function Sidebar({ view, onView }: { view: View; onView: (v: View) => void }) {
  return <aside className="sidebar">
    <div className="brand"><Logo /><div><strong>杰克宝石</strong><small>FAMILY OPERATING SYSTEM</small></div></div>
    <nav aria-label="全部功能">{nav.map(item => <button key={item.id} type="button" aria-current={view === item.id ? "page" : undefined} className={view === item.id ? "active" : ""} onClick={() => onView(item.id)}><NavIcon name={item.id} />{item.label}{item.id === "chief" && <em>3</em>}</button>)}</nav>
    <div className="sidebar-bottom">
      <div className="privacy"><span>◉</span><div><strong>家庭私密空间</strong><small>所有模块独立授权</small></div></div>
      <div className="profile"><div className="avatar">R</div><div><strong>Taylor</strong><ProfileDate /></div><button aria-label="更多">•••</button></div>
    </div>
  </aside>;
}

function ProfileDate() {
  const [label,setLabel] = useState("布里斯班 · 日期读取中");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      const now = new Date();
      setLabel("布里斯班 · " + new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", weekday: "long", timeZone: "Australia/Brisbane" }).format(now));
      const next = new Date(now); next.setHours(24, 0, 5, 0);
      timer = setTimeout(update, Math.max(1000, next.getTime() - now.getTime()));
    };
    update();
    return () => clearTimeout(timer);
  }, []);
  return <small>{label}</small>;
}

function Topbar({ view }: { view: View }) {
const titles: Record<View, string> = { agenda: "让生活和工作有一份清晰日程", today: "今天，先做重要的事", projects: "这一周，看清进展与下一步", action: "行动前，先做一个小实验", business: "看清经营，而不只是记账", finance: "把三套账，变成一张家庭财务地图", health: "恢复代谢、体力和自主感", memories: "把走过的日子，留给未来的我们", chief: "你的 AI Chief of Staff" };
  return <header className={`topbar atelier-topbar${view === "memories" ? " journal-topbar" : ""}`}>
    <div className="atelier-heading"><p>{new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long", timeZone: "Australia/Brisbane" }).format(new Date())}</p><h1>{titles[view]}</h1><span className="topbar-location">{nav.find(item => item.id === view)?.label}</span>{view !== "memories" && <AtelierMotionControl />}</div>
    <div className="atelier-painting" aria-hidden="true"><img src="/jr-starry-wheatfields.jpg" width="1536" height="1024" alt="" fetchPriority="high" /></div>
  </header>;
}


function Today() {
  return <>
    <blockquote className="home-mantra"><span>◆</span><div><p>感受到痛苦的时候，不要惊慌。静下心，感受它的感受——那是生命的质感。</p><small>It&apos;s our choices that show what we truly are.</small></div></blockquote>
    <OperationsPanel />
  </>;
}
function Business() {
  return <>
    <BusinessMonthlyReports />
    <section aria-labelledby="business-tax-title">
      <h2 id="business-tax-title">店铺税务</h2>
      <BusinessBasArchive />
      <CompanyAnnualReports />
    </section>
  </>;
}

function Finance({ onAIBusy, onAIDirty }: { onAIBusy: (busy: boolean) => void; onAIDirty: (dirty: boolean) => void }) {
  return <FinanceWorkspace onAIBusy={onAIBusy} onAIDirty={onAIDirty}><LegacyFinance /></FinanceWorkspace>;
}

function LegacyFinance() {
  const [scope, setScope] = useState("all");
  const ledgers = [
    { id: "family", mark: "家", name: "家庭账本", subtitle: "工资与其他收入 · 日常支出 · 房贷/负债 · 储蓄", status: "未录入", source: "家庭账共享记录" },
    { id: "stay", mark: "住", name: "短租账本", subtitle: "Rental B · Lakeview · Airbnb 家，和家庭日常严格分开", status: "未录入", source: "家庭账共享记录" },
    { id: "store", mark: "店", name: "Store A", subtitle: "销售 · 供应商 · 人工 · 运营费 · GST · Cash out", status: "示例", source: "旧账 + 银行流水 + Xero" },
  ];
  const visibleLedgers = scope === "all" ? ledgers : ledgers.filter(x => x.id === scope);
  return <>
    <section className="finance-hero"><div><p>FAMILY FINANCE · PRIVATE</p><h2>家庭、短租、店铺分开记账，<br/>最后合成一个家庭未来。</h2><span>本副本无家庭或店铺财务数据。</span></div><div className="finance-readiness"><small>最近家庭资产基线 · Jun 2026</small><strong>—</strong><span>现金 + 基金/股票 + SMSF</span><em>不含房产、企业价值和负债，不等于净资产</em></div></section>
    <div className="finance-toolbar"><div className="segmented">{[["all","家庭总览"],["family","家庭"],["stay","短租"],["store","店铺"]].map(x => <button key={x[0]} className={scope === x[0] ? "active" : ""} onClick={() => setScope(x[0])}>{x[1]}</button>)}</div><button className="primary">＋ 导入记录</button></div>
    <section className="finance-empty-metrics">{[["6月现金余额","—","用户月度总结"],["基金与股票","—","Jun 2026"],["SMSF 投资","—","Jun 2026"],["完整家庭净资产","待建立","尚缺房产与全部负债"]].map(x => <article key={x[0]}><small>{x[0]}</small><strong>{x[1]}</strong><span>{x[2]}</span></article>)}</section>
    <section className="ledger-grid">{visibleLedgers.map(ledger => <article className="panel ledger-card" key={ledger.id}><div className="ledger-title"><span>{ledger.mark}</span><div><strong>{ledger.name}</strong><small>{ledger.subtitle}</small></div></div><div className="ledger-state"><p><b>状态</b>{ledger.status}</p><p><b>首选来源</b>{ledger.source}</p></div><button>开始建立 →</button></article>)}</section>
    <section className="panel monthly-finance"><div className="panel-head"><div><p>MONTHLY BASELINE</p><h3>家庭与短租经营结余</h3></div><span>不含店铺 · AUD</span></div><div className="monthly-head"><span>月份</span><span>家庭收入</span><span>家庭支出</span><span>家庭结余</span><span>短租结余</span><span>合计经营结余</span></div>{financeBaseline.householdAndShortStay.map(x => <div className="monthly-row" key={x.month}><strong>{x.month}</strong><span>${x.householdIncome.toLocaleString("en-AU",{minimumFractionDigits:2})}</span><span>${x.householdExpense.toLocaleString("en-AU",{minimumFractionDigits:2})}</span><span>+${x.householdSurplus.toLocaleString("en-AU",{minimumFractionDigits:2})}</span><span>{x.shortStaySurplus < 0 ? "−" : "+"}${Math.abs(x.shortStaySurplus).toLocaleString("en-AU",{minimumFractionDigits:2})}</span><span>+${x.operatingSurplus.toLocaleString("en-AU",{minimumFractionDigits:2})}</span></div>)}</section>
    <section className="finance-note"><b>现金与投资</b><p>投资转入不会被当作消费。</p><em>示例不包含私人账目。</em></section>
    <div className="finance-layout">
      <section className="panel close-panel"><div className="panel-head"><div><p>MONTHLY CLOSE</p><h3>每月结账流程</h3></div><span>未开始</span></div>{[
        ["01","导入并核对流水","银行、平台、POS 与现金"],
        ["02","归类收入和支出","家庭与业务不可混在一起"],
        ["03","核对平台与账户余额","找重复、遗漏和异常"],
        ["04","确认税金与大额支出预留","仅记录，税务判断交给会计"],
        ["05","生成家庭财务月报","现金流、利润、净资产和风险"],
      ].map(x => <div className="close-step" key={x[0]}><b>{x[0]}</b><div><strong>{x[1]}</strong><small>{x[2]}</small></div><em>待完成</em></div>)}</section>
      <section className="panel planning-panel"><div className="panel-head"><div><p>PLANNING BASELINE</p><h3>建立规划前必须回答</h3></div></div><ul><li><b>家庭固定开支</b><span>每月最低需要多少现金</span></li><li><b>应急储备</b><span>当前可维持多少个月</span></li><li><b>债务与利率</b><span>房贷、车贷、信用卡和商业贷款</span></li><li><b>税金与经营预留</b><span>与日常可花资金分开</span></li><li><b>未来 1–5 年目标</b><span>住房、孩子、父母、健康和事业</span></li></ul><p>这些基线齐全后，AI 才能做情景比较；不会替代会计师或持牌财务顾问。</p></section>
    </div>
    <section className="panel finance-import"><div><p>FIRST DATA SLICE</p><h3>建议从最近完整的一个月开始</h3><span>先导入一个家庭主账户、Airbnb/Booking 结算，以及一个店铺账户；确认分类规则后，再扩展历史数据。</span></div><div className="import-options"><button><b>CSV</b><small>银行或会计导出</small></button><button><b>平台</b><small>Airbnb / Booking</small></button><button><b>票据</b><small>账单与收据文件</small></button></div></section>
    <p className="finance-privacy">财务模块默认为 restricted：不向人脉、写作或健康模块暴露交易明细；AI 参谋只接收你授权的汇总指标。</p>
  </>;
}

function HealthReference() {
  const habits = [
    { title: "今天不喝含糖饮料", note: "水、无糖茶或咖啡都可以；先处理最容易进入身体的糖。", mark: "水" },
    { title: "按时吃饭，不饿到失控", note: "每餐先安排蛋白质和蔬菜，不用戒掉所有碳水。", mark: "餐" },
    { title: "一餐后走 10 分钟", note: "很累时做 5 分钟也算完成，重点是恢复连续行动。", mark: "走" },
    { title: "准备一份救急加餐", note: "无糖酸奶、鸡蛋、坚果或水果，避免极饿时只剩甜食。", mark: "备" },
  ];
  const [done, setDone] = useState<number[]>([]);
  const [energy, setEnergy] = useState(2);
  const [craving, setCraving] = useState(4);
  return <>
    <section className="health-hero">
      <div><p>METABOLIC RESET · PRIVATE</p><h2>这不是意志力考试。<br/>先把身体和环境调回来。</h2><span>示例目标：保持健康习惯。暂不设激进热量或目标体重。</span></div>
      <div className="health-baseline"><small>健康参考</small><strong>未填写</strong><span>示例</span><em>无私人记录</em></div>
    </section>
    <section className="medical-first"><b>1</b><div><small>示例</small><strong>预约 GP</strong><p>在上方选择成员，再添加预约。</p></div></section>
    <p>以下为示例计划；打勾与评分仅用于当前页面，不会保存为健康记录。</p>
    <div className="health-layout">
      <section className="panel habit-panel"><div className="panel-head"><div><p>TODAY · MINIMUM PLAN</p><h3>今天只守住四个动作</h3></div><span className="habit-count">{done.length}/4</span></div>
        <div className="habit-list">{habits.map((habit, i) => <button key={habit.title} className={done.includes(i) ? "done" : ""} onClick={() => setDone(x => x.includes(i) ? x.filter(n => n !== i) : [...x, i])}><i>{done.includes(i) ? "✓" : habit.mark}</i><div><strong>{habit.title}</strong><small>{habit.note}</small></div></button>)}</div>
        <p className="reset-rule"><b>中断恢复规则：</b>下一餐直接回到正常计划，不挨饿补偿，也不因为一次甜食宣布“今天失败”。</p>
      </section>
      <section className="panel checkin-panel"><div className="panel-head"><div><p>30-SECOND CHECK-IN</p><h3>记录信号，不评判自己</h3></div></div>
        <label><span>今天的精力</span><strong>{energy}/5</strong><input aria-label="今天的精力" type="range" min="1" max="5" value={energy} onChange={e => setEnergy(Number(e.target.value))}/></label>
        <label><span>今天的嗜糖强度</span><strong>{craving}/5</strong><input aria-label="今天的嗜糖强度" type="range" min="1" max="5" value={craving} onChange={e => setCraving(Number(e.target.value))}/></label>
        <div className="checkin-note"><small>先观察 14 天</small><p>同时记下睡眠、触发时间和当时是否饥饿。系统要找规律，不是算你的“自制力分数”。</p></div>
      </section>
    </div>
    <section className="panel craving-card"><div className="panel-head"><div><p>CRAVING PROTOCOL</p><h3>想吃糖时，照这个顺序走</h3></div><span>约 10 分钟</span></div><div className="craving-flow">{[["01","暂停","先不和冲动争辩"],["02","喝水或无糖茶","给身体一点时间"],["03","检查是否真饿","饿就先吃蛋白质＋纤维"],["04","仍然想吃","放在正餐后，取一份坐下吃"],["05","记录触发","不羞耻、不补偿"]].map(x => <div key={x[0]}><b>{x[0]}</b><strong>{x[1]}</strong><small>{x[2]}</small></div>)}</div></section>
    <section className="phase-grid">
      <article><small>WEEK 1–2</small><strong>稳定</strong><p>完成医学基线；取消液体糖；规律吃饭；每天一餐后走 5–10 分钟。</p></article>
      <article><small>WEEK 3–6</small><strong>建立体力</strong><p>逐步增加到两餐后短走；经专业人员确认后，每周加入 2 次短力量练习。</p></article>
      <article><small>WEEK 7–12</small><strong>按数据调整</strong><p>根据睡眠和身体反应，再设体重与饮食目标。</p></article>
    </section>
    <div className="health-bottom">
      <section className="panel measure-card"><div className="panel-head"><div><p>PROGRESS SIGNALS</p><h3>什么才算进步</h3></div></div><div className="signal-grid"><div><strong>每天</strong><span>精力、嗜糖、饮料、走路</span></div><div><strong>每周</strong><span>体重可选，仅一次</span></div><div><strong>每月</strong><span>腰围与活动能力</span></div><div><strong>复诊</strong><span>由 GP 解读血糖和化验</span></div></div></section>
      <section className="panel missing-card"><div className="panel-head"><div><p>NEEDED TO PERSONALISE</p><h3>按需补充资料</h3></div></div><p>请按实际情况填写档案。</p></section>
    </div>
    <p className="medical-note">若出现明显口渴和尿多、视力模糊、呕吐或腹痛、快速不明原因掉重、严重虚弱或意识异常，请尽快寻求医疗帮助；严重时拨打 000。本模块用于支持行动，不能替代医生诊断。</p>
  </>;
}

function Chief({ onBusy, onDirty }: { onBusy: (busy: boolean) => void; onDirty: (dirty: boolean) => void }) {
  const [day] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Brisbane", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()));
  return <><AIReportPanel scope={{ kind: "chief", day }} onBusy={onBusy} onDirty={onDirty} /><OperationsPanel briefOnly /></>;
}

export function Dashboard() {
  const [view, setView] = useState<View>("agenda"),[healthDirty,setHealthDirty]=useState(false),[healthTarget,setHealthTarget]=useState<HealthTarget|undefined>(),[agendaDay,setAgendaDay]=useState<string|undefined>();
  const healthBusy=useRef(false), reportBusy=useRef(false), financeAIBusy=useRef(false), chiefBusy=useRef(false); const [reportDirty,setReportDirty]=useState(false), [financeAIDirty,setFinanceAIDirty]=useState(false), [chiefDirty,setChiefDirty]=useState(false);
  useEffect(() => { const initial=new URLSearchParams(window.location.search).get("view"); if(initial==="today"||initial==="projects"||initial==="memories") setView(initial); }, []);
  function navigate(next:View){if(next===view)return;if(view==="projects"&&reportBusy.current){window.alert("周报正在生成或保存，请稍等。");return;}if(view==="projects"&&reportDirty&&!window.confirm("周报有尚未保存的内容。已放入编辑区的草稿可恢复，未使用的 AI 结果会丢失，仍要离开吗？"))return;if(view==="finance"&&financeAIBusy.current){window.alert("月账 AI 分析正在处理，请稍等。");return;}if(view==="finance"&&financeAIDirty&&!window.confirm("月账 AI 分析尚未保存，离开会丢失这次结果。仍要离开吗？"))return;if(view==="chief"&&chiefBusy.current){window.alert("AI 简报正在处理，请稍等。");return;}if(view==="chief"&&chiefDirty&&!window.confirm("今日 AI 简报不会自动保存，离开后会消失。仍要离开吗？"))return;setReportDirty(false);setFinanceAIDirty(false);setChiefDirty(false);if(view==="health"&&healthBusy.current){window.alert("健康档案正在保存或载入，请等处理完成后再切换。");return;}if(view==="health"&&healthDirty&&!window.confirm("健康档案尚未保存。放弃修改并离开？"))return;setHealthDirty(false);setHealthTarget(undefined);setAgendaDay(undefined);setView(next);}
  return <div className="app-shell"><a className="skip-content" href="#jr-main">跳到主要内容</a><Sidebar view={view} onView={navigate} /><main id="jr-main" tabIndex={-1}><Topbar view={view} /><div className="content">{view === "today" && <Today />}{view === "agenda" && <Agenda initialDay={agendaDay} onHealthAppointmentOpen={(member,appointment)=>{setHealthTarget({member,appointment});setView("health");}} />}{view === "projects" && <WeeklyReports onDirty={setReportDirty} onBusy={busy=>{reportBusy.current=busy;}} />}{view === "action" && <ActionLab />}{view === "business" && <Business />}{view === "finance" && <Finance onAIBusy={busy=>{financeAIBusy.current=busy;}} onAIDirty={setFinanceAIDirty} />}{view === "health" && <><FamilyHealthWorkspace target={healthTarget} onDirty={setHealthDirty} onBusy={busy=>{healthBusy.current=busy;}} onCalendar={day=>{setAgendaDay(day);setView("agenda");}}/><div className="health-memory-shortcut"><div><strong>我们的家庭故事</strong><p>那些重要的往事，画成一卷家人的故事。</p></div><button type="button" onClick={()=>navigate("memories")}>翻开家庭故事 →</button></div><details className="fh-reference"><summary>Taylor 原有控糖计划 · 参考与历史基线</summary><HealthReference/></details></>}{view === "memories" && <FamilyMilestones />}{view === "chief" && <Chief onBusy={busy=>{chiefBusy.current=busy;}} onDirty={setChiefDirty} />}</div></main><MobileNav view={view} onView={navigate} /></div>;
}
