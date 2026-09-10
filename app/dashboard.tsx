"use client";

import { useMemo, useState,useRef } from "react";


import { OperationsPanel } from "./operations-panel";
import { Agenda } from "./agenda";
import { FinanceWorkspace } from "./finance-workspace";
import { FamilyHealthWorkspace,type HealthTarget } from "./family-health";

type View = "today" | "agenda" | "projects" | "network" | "business" | "finance" | "health" | "knowledge" | "chief";

const nav: { id: View; icon: string; label: string }[] = [
  { id: "agenda", icon: "▦", label: "日历首页" },
  { id: "today", icon: "⌂", label: "待办与接入" },
  { id: "projects", icon: "↳", label: "协调项目" },
  { id: "network", icon: "◎", label: "人脉" },
  { id: "business", icon: "▥", label: "经营" },
  { id: "finance", icon: "$", label: "财务" },
  { id: "health", icon: "♡", label: "健康" },
  { id: "knowledge", icon: "◇", label: "知识与写作" },
  { id: "chief", icon: "✦", label: "AI 参谋" },
];

const contacts = [
 {name:"示例联系人 A",initials:"A",role:"示例顾问",circle:"合作",source:"虚构示例",last:"未记录",next:"确认合作时间",score:50,tint:"sage"},
 {name:"示例联系人 B",initials:"B",role:"示例供应商",circle:"业务",source:"虚构示例",last:"未记录",next:"比较报价",score:50,tint:"amber"},
];

function Logo() {
  return <div className="logo"><img src="/icon.svg" alt="家庭 OS" /></div>;
}

function Sidebar({ view, onView }: { view: View; onView: (v: View) => void }) {
  return <aside className="sidebar">
    <div className="brand"><Logo /><div><strong>家庭 OS 模板</strong><small>FAMILY OPERATING SYSTEM</small></div></div>
    <nav>{nav.map(item => <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => onView(item.id)}><b>{item.icon}</b>{item.label}{item.id === "chief" && <em>3</em>}</button>)}</nav>
    <div className="sidebar-bottom">
      <div className="privacy"><span>◉</span><div><strong>独立家庭空间</strong><small>使用前配置自己的账号</small></div></div>
      <div className="profile"><div className="avatar">T</div><div><strong>Taylor</strong><small>虚构示例账户</small></div><button aria-label="更多">•••</button></div>
    </div>
  </aside>;
}

function Topbar({ view }: { view: View }) {
const titles: Record<View, string> = { agenda: "让生活和工作有一份清晰日程", today: "今天，先做重要的事", projects: "把多人、多步骤的事情安排明白", network: "让关系持续产生价值", business: "看清经营，而不只是记账", finance: "把三套账，变成一张家庭财务地图", health: "记录自己的健康与预约", knowledge: "把输入变成长期创作资产", chief: "你的 AI Chief of Staff" };
  return <header className="topbar"><div><p>{new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long", timeZone: "Australia/Brisbane" }).format(new Date())}</p><h1>{titles[view]}</h1></div><div className="top-actions"><button className="search">⌕ <span>搜索任何内容</span><kbd>⌘ K</kbd></button><button className="bell" aria-label="通知">♢<i /></button><button className="add">＋ <span>快速添加</span></button></div></header>;
}

function Projects() {
 const steps=["确定目标与日期","分配负责人","确认前置条件","执行任务","核对结果","归档记录"];
 return <section className="panel"><h2>示例项目：社区活动筹备</h2><p>以下是虚构流程，尚未连接任何个人账户。</p><div className="timeline">{steps.map((title,i)=><article key={title}><div className="step-marker"><b>{i+1}</b></div><div className="step-copy"><strong>{title}</strong><small>示例负责人 {i+1}</small><p>待确认</p></div></article>)}</div></section>;
}

function Today() {
  return <>
    <blockquote className="home-mantra"><p>先安排今天最重要的一件事。</p></blockquote>
    <OperationsPanel />
  </>;
}
function Network() {
  const [query, setQuery] = useState("");
  const list = useMemo(() => contacts.filter(c => `${c.name}${c.role}${c.circle}`.toLowerCase().includes(query.toLowerCase())), [query]);
  return <><div className="section-intro"><div><p>NETWORK OS</p><h2>关系不是通讯录，是可以持续经营的网络</h2></div><button className="primary">＋ 新联系人</button></div>
    <section className="network-summary"><div><small>活跃联系人</small><strong>2</strong><em>过去 90 天</em></div><div><small>待跟进</small><strong>0</strong><em className="warn">尚未记录</em></div><div><small>本月新连接</small><strong>0</strong><em>尚未记录</em></div><div><small>高价值连接者</small><strong>0</strong><em>评分 80+</em></div></section>
    <section className="event-strip"><p>活动列表尚未配置。联系人均为虚构示例。</p></section>
    <section className="panel table-panel"><div className="table-tools"><div className="input">⌕<input value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索姓名、行业或圈层" /></div><button>全部圈层⌄</button><button>待跟进⌄</button><button>筛选</button></div>
      <div className="contact-grid head"><span>联系人</span><span>圈层 / 来源</span><span>最近互动</span><span>下一步</span><span>连接者评分</span></div>
      {list.map(c => <div className="contact-grid" key={c.name}><div className="person"><div className={`person-avatar ${c.tint}`}>{c.initials}</div><div><strong>{c.name}</strong><small>{c.role}</small></div></div><div><b>{c.circle}</b><small>{c.source}</small></div><div><b>{c.last}</b><small>微信交流</small></div><div><b>{c.next}</b><small>建议 7 天内</small></div><div className="score"><strong>{c.score}</strong><span><i style={{width: `${c.score}%`}} /></span></div></div>)}
    </section>
  </>;
}

function Business() {
 const rows=[{period:"示例周期 A",income:1000,payment:800},{period:"示例周期 B",income:1200,payment:900}];
 return <section className="panel"><h2>经营概览 · 虚构示例</h2><p>连接自己的账本后，可在这里展示经营汇总。</p>{rows.map(x=><div className="store-week-row" key={x.period}><strong>{x.period}</strong><span>收入 {x.income}</span><span>支出 {x.payment}</span><span>结余 {x.income-x.payment}</span></div>)}</section>;
}

function Finance() {
  return <FinanceWorkspace><LegacyFinance /></FinanceWorkspace>;
}

function LegacyFinance() {return <section className="panel"><h2>建立自己的财务基线</h2><p>模板不含既有账目。分别整理家庭收入、支出、资产与负债，并使用上方工作区保存。</p></section>;}

function Knowledge() {return <section className="panel"><h2>学习与写作框架</h2><p>示例流程：阅读 → 笔记 → 问题 → 草稿 → 修订。请添加自己的课程和作品。</p><ul>{["示例阅读项目","示例写作项目","每周回顾"].map(x=><li key={x}>{x}</li>)}</ul></section>;}

function HealthReference() {
 const [done,setDone]=useState<number[]>([]);
 return <section className="panel"><h2>个人习惯清单 · 虚构示例</h2><p>没有预设病史、身体测量或医疗计划。下面的勾选只在当前页面保留。</p>{["记录今天的状态","整理个人计划","回顾本周安排"].map((x,i)=><button key={x} onClick={()=>setDone(v=>v.includes(i)?v.filter(n=>n!==i):[...v,i])}>{done.includes(i)?"✓":"○"} {x}</button>)}</section>;
}

function Chief() {
  return <OperationsPanel briefOnly />;
}

export function Dashboard() {
  const [view, setView] = useState<View>("agenda"),[healthDirty,setHealthDirty]=useState(false),[healthTarget,setHealthTarget]=useState<HealthTarget|undefined>(),[agendaDay,setAgendaDay]=useState<string|undefined>();
  const healthBusy=useRef(false);
  function navigate(next:View){if(next===view)return;if(view==="health"&&healthBusy.current){window.alert("健康档案正在保存或载入，请等处理完成后再切换。");return;}if(view==="health"&&healthDirty&&!window.confirm("健康档案尚未保存。放弃修改并离开？"))return;setHealthDirty(false);setHealthTarget(undefined);setAgendaDay(undefined);setView(next);}
  return <div className="app-shell"><Sidebar view={view} onView={navigate} /><main><Topbar view={view} /><div className="content">{view === "today" && <Today />}{view === "agenda" && <Agenda initialDay={agendaDay} onHealthAppointmentOpen={(member,appointment)=>{setHealthTarget({member,appointment});setView("health");}} />}{view === "projects" && <Projects />}{view === "network" && <Network />}{view === "business" && <Business />}{view === "finance" && <Finance />}{view === "health" && <><FamilyHealthWorkspace target={healthTarget} onDirty={setHealthDirty} onBusy={busy=>{healthBusy.current=busy;}} onCalendar={day=>{setAgendaDay(day);setView("agenda");}}/><details className="fh-reference"><summary>习惯清单示例</summary><HealthReference/></details></>}{view === "knowledge" && <Knowledge />}{view === "chief" && <Chief />}</div></main><nav className="mobile-nav">{nav.map(n => <button key={n.id} onClick={() => navigate(n.id)} className={view===n.id?"active":""}><span>{n.icon}</span>{n.label.replace("知识与写作","知识").replace("协调项目","项目")}</button>)}</nav></div>;
}
