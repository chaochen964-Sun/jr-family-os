"use client";
import {useCallback,useEffect,useState,useRef} from "react";
import { validHealthMember,type HealthMember } from "../lib/family-health";
import { RentalCalendarPanel } from "./rental-calendar-panel";
import type { RentalCalendarSource,RentalSyncResult } from "../lib/rental-sync";
import {localDay,shiftMonth,onDay,stale,dayLabel,agendaStamp,normalizeTime,shiftPreset,clockTime,isRentalItem,rentalBoundary,rentalDayTitle,rentalNoteOnDay,rentalDaySort,type AgendaItem} from "../lib/agenda";
const statuses:Record<string,string>={new:"待确认",todo:"必须处理",waiting:"等待别人",ai:"待 AI 整理",week:"本周重点",done:"已完成",ignored:"归档 / 无需处理"};
const platformNames:Record<string,string>={health:"健康预约",airbnb_ical:"Airbnb",booking_ical:"Booking.com",vrbo_ical:"Stayz",manual:"我的安排",apple_messages:"短信",airbnb_email:"Airbnb 邮件",booking_email:"Booking 邮件"};
const healthStatuses:Record<string,string>={planned:"待预约 / 待确认",booked:"已确认",completed:"已完成",cancelled:"已取消"};
function time(value:string|null){return value&&value.length>10?new Intl.DateTimeFormat("en-GB",{timeZone:"Australia/Brisbane",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(value)):"";}
export function Agenda({initialDay,onHealthAppointmentOpen}:{initialDay?:string;onHealthAppointmentOpen?:(member:HealthMember,key:string)=>void}={}){
 const today=localDay(new Date().toISOString());
 const [month,setMonth]=useState((initialDay||today).slice(0,7)),[day,setDay]=useState(initialDay||today),[items,setItems]=useState<AgendaItem[]>([]),[error,setError]=useState(""),[notice,setNotice]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[truncated,setTruncated]=useState(false),[healthTruncated,setHealthTruncated]=useState(false);
 const [scope,setScope]=useState("all"),[archive,setArchive]=useState(false),[editing,setEditing]=useState<AgendaItem|null|undefined>(undefined);
 const [mode,setMode]=useState<"month"|"day">("month");
 const [title,setTitle]=useState(""),[body,setBody]=useState(""),[note,setNote]=useState(""),[date,setDate]=useState(""),[end,setEnd]=useState(""),[startTime,setStartTime]=useState(""),[endTime,setEndTime]=useState(""),[status,setStatus]=useState("new");
 const editorRef=useRef<HTMLElement>(null);
 const dayRef=useRef<HTMLElement>(null);
 const [calendarSources,setCalendarSources]=useState<RentalCalendarSource[]>([]),[syncResult,setSyncResult]=useState<RentalSyncResult[]|null>(null),[syncError,setSyncError]=useState("");
 const syncLock=useRef(false),[syncing,setSyncing]=useState(false);
 useEffect(()=>{if(editing!==undefined)editorRef.current?.scrollIntoView({behavior:"smooth",block:"start"});},[editing]);
 const reload=useCallback(async(signal?:AbortSignal)=>{setLoading(true);try{const r=await fetch("/api/operations?month="+month,{cache:"no-store",signal});const v=await r.json();if(!r.ok)throw new Error(v.error);if(signal?.aborted)return;setItems(v.items);setCalendarSources(v.calendarSources||[]);setTruncated(v.truncated);setHealthTruncated(!!v.healthTruncated);setError("");}catch(e){if((e as Error).name!=="AbortError")setError((e as Error).message);}finally{if(!signal?.aborted)setLoading(false);}},[month]);
 useEffect(()=>{const controller=new AbortController();void reload(controller.signal);return()=>controller.abort();},[reload]);
 async function syncCalendars(){if(syncLock.current||busy)return;syncLock.current=true;setSyncing(true);setBusy(true);setSyncError("");setSyncResult(null);try{const r=await fetch("/api/operations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"sync_calendars"})});const v=await r.json();if(!r.ok||!Array.isArray(v.results))throw new Error("同步结果不完整");setSyncResult(v.results);await reload();}catch{setSyncError("本次结果未完整返回，已保存记录仍保留。请稍后重试；没有收到结果不代表全部更新失败。");await reload();}finally{syncLock.current=false;setSyncing(false);setBusy(false);}}
 function open(item:AgendaItem|null){if(editing!==undefined&&!window.confirm("放弃当前未保存的编辑，打开另一个事项吗？"))return;if(item?.provider==="health"){if(validHealthMember(item.health_member)&&item.health_appointment&&onHealthAppointmentOpen)onHealthAppointmentOpen(item.health_member,item.health_appointment);else setError("请到健康栏选择成员，修改对应预约。");return;}setEditing(item);setTitle(item?.title||"");setBody(item?.body||"");setNote(item?.next_step||"");setDate(item?.due_at?localDay(item.due_at):item?"":day);setEnd(item?.end_at?localDay(item.end_at):"");setStartTime(time(item?.due_at||null));setEndTime(time(item?.end_at||null));setStatus(item?.status||"new");setNotice("");}
 function preset(code:"GE"|"HW"){const start=date||day,p=shiftPreset(code,start);setDate(start);setTitle(p.title);setStartTime(p.start);setEndTime(p.end);setEnd(p.endDate);}
 function selectDay(d:string){setDay(d);dayRef.current?.scrollIntoView({behavior:"smooth",block:"start"});}
 function move(value:string){if(editing!==undefined&&!window.confirm("尚未保存的编辑会关闭，继续切换日期吗？"))return;setEditing(undefined);setMonth(value);setDay(value+"-01");}
 const filtered=items.filter(i=>(archive||!["done","ignored"].includes(i.status))&&(scope==="all"||(scope==="stays"?isRentalItem(i):!isRentalItem(i))));
 const scheduled=filtered.filter(i=>onDay(i,day)).sort((a,b)=>(a.due_at||"").localeCompare(b.due_at||"")),undated=filtered.filter(i=>!i.due_at);
 const plans=scheduled.filter(i=>!isRentalItem(i)),stays=scheduled.filter(isRentalItem).sort((a,b)=>rentalDaySort(a,b,day));
 const first=new Date(month+"-01T00:00:00Z"),offset=(first.getUTCDay()+6)%7,days=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
 const platform=!!editing?.provider.endsWith("_ical"),manual=!editing||editing.provider==="manual";
 async function save(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");try{
   const start=normalizeTime(startTime),finish=normalizeTime(endTime);
   if(!platform&&((start&&!date)||(finish&&!end)||(!!start!==!!finish&&!!end)))throw new Error("请补全开始和结束日期、时间；全天日程请清空两个时间。");
   const stamp=agendaStamp;
   const r=await fetch("/api/operations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:editing?"save_agenda":"create_item",id:editing?.id,title,body,nextStep:note,dueAt:stamp(date,startTime),endAt:stamp(end,endTime),status})});
   const v=await r.json();if(!r.ok)throw new Error(v.error);
   setEditing(undefined);setNotice("已保存到 JR，手机和电脑均可查看。未向任何人发送消息。");await reload();
 }catch(e){setError((e as Error).message);editorRef.current?.scrollIntoView({behavior:"smooth",block:"start"});}finally{setBusy(false);}}
 function record(item:AgendaItem){const rental=isRentalItem(item),boundary=rentalBoundary(item,day);return <article className={"agenda-event "+(rental?"stay":item.provider==="health"?"health":"")} key={item.id}>
   <div><small>{platformNames[item.provider]||item.provider} · {item.provider==="health"?healthStatuses[item.health_status||""]:statuses[item.status]} · {dayLabel(item,day)}</small><h3>{rental&&boundary?rentalDayTitle(item,day):item.title}</h3>
   {item.due_at&&<p>{localDay(item.due_at)}{item.due_at.length>10&&" "+clockTime(item.due_at)}{item.end_at&&" → "+localDay(item.end_at)+(item.end_at.length>10?" "+clockTime(item.end_at):"")}</p>}
   {item.next_step&&(rental&&boundary==="arrival"?<details className="agenda-stay-notes"><summary>住宿备注 / 后续退租安排</summary><p className="agenda-note">{item.next_step}</p></details>:<p className="agenda-note">{item.next_step}</p>)}
   {rental&&<details className="agenda-stay-notes"><summary>查看原始房态</summary><p>{item.title}</p><p>{item.body}</p></details>}
   {(stale(item)||!item.source_enabled||item.source_status==="error")&&<p className="ops-warning">来源暂停、同步异常或此条未出现在最近同步中，请回平台核实。</p>}
   {item.provider==="manual"&&item.status==="new"&&<p>计划草案 · 尚未确认预约</p>}</div>
   <button onClick={()=>open(item)} disabled={busy}>{item.provider==="health"?"打开健康预约":item.provider.endsWith("_ical")?"补充备注":"编辑 / 安排"}</button></article>;}
 return <section className="agenda-page">
  <header className="agenda-heading"><div><h2>我的日程 Agenda</h2><p>布里斯班时间 · 已保存的安排与房态</p></div><button className="primary" onClick={()=>open(null)} disabled={busy}>＋ 新增日程</button></header>
  <RentalCalendarPanel sources={calendarSources} loading={loading} busy={syncing} disabled={busy||editing!==undefined} result={syncResult} error={syncError} onSync={()=>void syncCalendars()}/>
  <div className="agenda-toolbar"><button disabled={busy} onClick={()=>move(shiftMonth(month,-1))}>← 上月</button><label>月份<input type="month" disabled={busy} value={month} onChange={e=>e.target.value&&move(e.target.value)}/></label><button disabled={busy} onClick={()=>move(shiftMonth(month,1))}>下月 →</button><button onClick={()=>{move(today.slice(0,7));setDay(today);}} disabled={busy||editing!==undefined}>今天</button><button onClick={()=>void reload()} disabled={busy||loading}>刷新已保存日程</button></div>
  <div className="agenda-toolbar"><label>显示<select value={scope} onChange={e=>setScope(e.target.value)}><option value="all">全部</option><option value="plans">家庭 / 工作安排</option><option value="stays">短租入住 / 退租</option></select></label><label><input type="checkbox" checked={archive} onChange={e=>setArchive(e.target.checked)}/> 包含已完成 / 归档</label></div>
  <div className="agenda-toolbar" aria-label="日历模式"><button aria-pressed={mode==="month"} onClick={()=>setMode("month")}>月历 · 事项大格</button><button aria-pressed={mode==="day"} onClick={()=>setMode("day")}>单日 · 详细安排</button><span>GE 夜班 19:00–次日 07:30 · HW 白班 07:00–19:30</span></div>
  <p className="agenda-boundary">短租只在入住日、退租日显示，中间住宿日不占日历格；退租当天展示清洁备注。不同来源可能对应同一段住宿，不累加为订单数。封锁不等于已预订，退租日不占当晚。</p>
  {error&&<p className="ops-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{truncated&&<p role="alert">本月事务记录超过 1000 条，仅显示部分事务；健康预约另行显示。</p>}{healthTruncated&&<p role="alert">本月健康预约过多，请到健康栏查看完整记录。</p>}
  {editing!==undefined&&<section ref={editorRef} className="panel agenda-editor"><h3>{editing?"编辑日程 / 补充信息":"新增日程"}</h3>
   {platform&&<p>入住与退租日期取自平台，原始内容和日期只读；备注与处理状态可编辑，同步时保留备注。清洁安排请写在下方，退租当天会直接显示。</p>}
   {!manual&&!platform&&<p>保留原短信 / 邮件内容，你可以补充安排日期和下一步。</p>}
   <form onSubmit={save}><label>事项<input required maxLength={300} value={title} readOnly={!manual} onChange={e=>setTitle(e.target.value)}/></label>
    {manual&&<div className="agenda-toolbar"><span>班次快捷填入</span><button type="button" onClick={()=>preset("GE")}>GE 夜班</button><button type="button" onClick={()=>preset("HW")}>HW 白班</button></div>}
    <div className="agenda-form-row"><label>开始日期（可留空）<input type="date" value={date} readOnly={platform} onChange={e=>setDate(e.target.value)}/></label><label>开始时间（24 小时制）<input type="text" inputMode="text" maxLength={12} placeholder="19:00 或 7:00 pm" autoComplete="off" value={startTime} readOnly={platform} onChange={e=>setStartTime(e.target.value)}/></label><label>结束日期<input type="date" value={end} readOnly={platform} onChange={e=>setEnd(e.target.value)}/></label><label>结束时间（24 小时制）<input type="text" maxLength={12} placeholder="07:30" autoComplete="off" value={endTime} readOnly={platform} onChange={e=>setEndTime(e.target.value)}/></label></div>
    <p>不确定时间可留空。跨夜安排的结束日期应选次日；GE 按钮会自动填好。</p>
    {error&&<p role="alert" className="ops-error">{error}</p>}
    <label>说明 / 地点<textarea rows={3} maxLength={12000} value={body} readOnly={!manual} onChange={e=>setBody(e.target.value)}/></label>
    <label>{editing&&isRentalItem(editing)?"退租清洁安排 / 住宿备注":"补充信息 / 负责人 / 下一步"}<textarea rows={4} maxLength={2000} value={note} onChange={e=>setNote(e.target.value)} placeholder={editing&&isRentalItem(editing)?"例如：退租当天清洁负责人 示例负责人；完成后通知下一位客人。":"例如：Alex 负责联系，等待对方确认；清洁完成后再铺地板。"}/></label>
    <label>处理状态<select value={status} onChange={e=>setStatus(e.target.value)}>{Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <p>“已完成”表示事项处理完成，不代表房源取消。无需保留在日程中可选“归档”，之后勾选“包含已完成 / 归档”可找回。</p>
    <div className="agenda-toolbar"><button type="submit" disabled={busy}>{busy?"正在保存…":"保存日程"}</button><button type="button" disabled={busy} onClick={()=>{if(window.confirm("放弃未保存的修改？"))setEditing(undefined);}}>取消编辑</button></div>
   </form></section>}
  <section ref={dayRef} className="panel agenda-day"><header className="agenda-heading"><div><p>{day===today?"TODAY · 今天":"DAY PLAN · 单日"}</p><h3>{day} 的安排</h3></div><label>选择日期<input type="date" disabled={busy} value={day} onChange={e=>{if(e.target.value){if(e.target.value.slice(0,7)!==month)move(e.target.value.slice(0,7));setDay(e.target.value);}}}/></label></header>
   {loading?<p>正在读取…</p>:error?<p>请查看提示；原有内容不会因保存失败而删除。</p>:<><div className="agenda-day-plans">{plans.length?plans.map(record):<p>这一天还没有个人安排，可新增日程。</p>}</div>{stays.length>0&&<details className="agenda-stays" key={day} open><summary>本日短租入住 / 退租 · {stays.length} 条来源记录（可折叠）</summary>{stays.map(record)}</details>}</>}
  </section>
  {mode==="month"&&<div className="agenda-layout"><section className="panel agenda-month" aria-label="月历"><p className="agenda-month-help">短租格直接显示房源、入住或退租，以及退租清洁备注。点击短租卡片查看详情；点击日期查看当天全部安排。手机可左右滑动月历。</p><div className="agenda-month-scroll">
    <div className="agenda-grid">{["一","二","三","四","五","六","日"].map(d=><span className="agenda-weekday" key={d}>周{d}</span>)}
    {Array.from({length:offset},(_,i)=><span key={"blank"+i}/>)}
    {Array.from({length:days},(_,i)=>{const d=month+"-"+String(i+1).padStart(2,"0"),list=filtered.filter(x=>onDay(x,d)),work=list.filter(x=>!isRentalItem(x)),rentals=list.filter(isRentalItem).sort((a,b)=>rentalDaySort(a,b,d));return <div key={d} className={"agenda-cell "+(d===day?"selected ":"")+(d===today?"today":"")}><button className="agenda-day-number" onClick={()=>selectDay(d)} aria-pressed={d===day} aria-label={d+"，"+list.length+"条"}>{i+1}{d===today&&" · 今"}</button>{loading?<span>…</span>:<>{work.slice(0,4).map(item=><button key={item.id} className={"agenda-chip "+(item.provider==="health"?"health":/^GE|夜班/.test(item.title)?"night":/^HW|白班/.test(item.title)?"day-shift":"")} title={item.title} onClick={()=>open(item)}><span>{dayLabel(item,d)}</span><strong>{item.title}</strong></button>)}{work.length>4&&<button className="agenda-more" onClick={()=>selectDay(d)}>另有 {work.length-4} 项</button>}{rentals.slice(0,4).map(item=><button key={item.id} className={"agenda-rental-chip "+rentalBoundary(item,d)} onClick={()=>selectDay(d)} title={[rentalDayTitle(item,d),rentalNoteOnDay(item,d)].filter(Boolean).join(" · ")}><strong>{rentalDayTitle(item,d)}</strong><span>{platformNames[item.provider]}{item.status==="week"?" · 本周重点":""}</span>{rentalNoteOnDay(item,d)&&<span className="agenda-rental-note">{rentalNoteOnDay(item,d)}</span>}</button>)}{rentals.length>4&&<button className="agenda-more" onClick={()=>selectDay(d)}>另有 {rentals.length-4} 条短租安排</button>}</>}</div>;})}</div></div>
  </section></div>}
  <section className="panel agenda-undated"><h3>待安排日期 · {undated.length} 项</h3><p>这些事项没有明确日期，不替你猜测时间。点击“编辑 / 安排”放入日历。</p>{!loading&&!error&&undated.map(record)}</section>
 </section>;
}
