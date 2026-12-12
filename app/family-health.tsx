"use client";
import { useEffect,useRef,useState } from "react";
import { agendaScrollBehavior } from "../lib/atelier-motion";
import { blankFamilyHealth,fromHealthDraft,healthHighlights,healthMembers,healthToday,toHealthDraft,type FamilyHealth,type HealthDraft,type HealthMember,type HealthMemberNames } from "../lib/family-health";

export type HealthTarget={member:HealthMember;appointment?:string};
export const appointmentStatuses={planned:"待预约 / 待确认",booked:"已确认",completed:"已完成",cancelled:"已取消"};
const savedTime=(s:string)=>new Intl.DateTimeFormat("zh-CN",{timeZone:"Australia/Brisbane",dateStyle:"short",timeStyle:"short"}).format(new Date(s));
export function HealthMemberTabs({member,names,draftName,busy,onChoose}:{member:HealthMember;names:HealthMemberNames;draftName?:string;busy:boolean;onChoose:(member:HealthMember)=>void}){
 return <nav className="fh-members" aria-label="选择健康档案成员">{healthMembers.map(m=><button key={m.key} disabled={busy} onClick={()=>onChoose(m.key)} aria-pressed={member===m.key}><strong>{(member===m.key?draftName?.trim():"")||names[m.key]||m.name}</strong><small>{m.relation}</small></button>)}</nav>;
}
export function HealthSummary({data,onCalendar}:{data:FamilyHealth;onCalendar?:(day:string)=>void}){
 const h=healthHighlights(data);
 return <section className="fh-summary" aria-label="已保存健康概览"><article><small>最近身高</small><strong>{h.height?`${h.height.heightMm!/10} cm`:"未记录"}</strong><span>{h.heightDate||"新增测量后显示"}</span></article><article><small>最近体重</small><strong>{h.weight?`${h.weight.weightGrams!/1000} kg`:"未记录"}</strong><span>{h.weightDate||"新增测量后显示"}</span></article><article><small>下一次预约 · 已保存</small><strong>{h.next?.title||"尚未安排"}</strong><span>{h.next?`${h.next.startsAt!.slice(0,10)} ${h.next.startsAt!.length>10?h.next.startsAt!.slice(11,16):"时间待补充"} · ${appointmentStatuses[h.next.status]}`:"填写日期后会进入日历"}</span>{h.next&&onCalendar&&<button type="button" onClick={()=>onCalendar(h.next!.startsAt!.slice(0,10))}>在日历查看 →</button>}</article></section>;
}
export function FamilyHealthWorkspace({target,onDirty,onBusy,onCalendar}:{target?:HealthTarget;onDirty:(dirty:boolean)=>void;onBusy:(busy:boolean)=>void;onCalendar:(day:string)=>void}){
 const [member,setMember]=useState<HealthMember>(target?.member||"taylor"),[saved,setSaved]=useState<FamilyHealth|null>(null),[draft,setDraft]=useState<HealthDraft|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[history,setHistory]=useState<{version:number;created_at:string}[]>([]);
 const lock=useRef(false),request=useRef<{payload:string;id:string}|null>(null),pendingFocus=useRef(target?.appointment),[reload,setReload]=useState(0);
 const [memberNames,setMemberNames]=useState<HealthMemberNames>({});
 const dirty=!!draft&&!!saved&&JSON.stringify(draft)!==JSON.stringify(toHealthDraft(saved));
 useEffect(()=>{onDirty(dirty);},[dirty,onDirty]);
 useEffect(()=>{if(!dirty&&!busy)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[dirty,busy]);
 useEffect(()=>{
  const controller=new AbortController();
  void (async()=>{try{const r=await fetch(`/api/health?member=${member}`,{cache:"no-store",signal:controller.signal});const v=await r.json();if(!r.ok)throw new Error(v.error);if(controller.signal.aborted)return;const data=v.data||blankFamilyHealth(member);setSaved(data);setDraft(toHealthDraft(data));setHistory(v.history||[]);setMemberNames(v.members||{});}catch(e){if(!controller.signal.aborted)setError((e as Error).message);}finally{if(!controller.signal.aborted)setLoading(false);}})();return()=>controller.abort();
 },[member,reload]);
 useEffect(()=>{if(!loading&&draft&&pendingFocus.current){const el=document.getElementById(`health-appointment-${pendingFocus.current}`);el?.scrollIntoView({behavior:agendaScrollBehavior(),block:"center"});el?.querySelector<HTMLInputElement>("input")?.focus({preventScroll:true});pendingFocus.current=undefined;}},[loading,draft]);
 function update(fn:(d:HealthDraft)=>HealthDraft){setDraft(d=>d?fn(d):d);setNotice("");}
 function resetRead(){setLoading(true);setError("");setNotice("");setDraft(null);setSaved(null);setHistory([]);request.current=null;}
 function choose(m:HealthMember){if(lock.current||m===member)return;if(dirty&&!window.confirm("尚有未保存的健康资料。放弃这些修改并切换成员？"))return;resetRead();setMember(m);}
 function calendar(day:string){if(lock.current)return;if(dirty&&!window.confirm("还有未保存的健康资料，放弃修改并查看已保存的预约？"))return;onDirty(false);onCalendar(day);}
 async function save(e:React.FormEvent){e.preventDefault();if(lock.current||!draft)return;lock.current=true;onBusy(true);setBusy(true);setError("");setNotice("");
  try{const data=fromHealthDraft(draft),payload=JSON.stringify(data);if(request.current?.payload!==payload)request.current={payload,id:crypto.randomUUID()};const r=await fetch("/api/health",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...data,requestId:request.current!.id})});const v=await r.json();if(!r.ok)throw new Error(v.error);setSaved(v.data);setDraft(toHealthDraft(v.data));setMemberNames(names=>({...names,[v.data.member]:v.data.displayName}));setHistory(h=>[{version:v.data.version,created_at:v.data.savedAt},...h.filter(x=>x.version!==v.data.version)].slice(0,12));request.current=null;setNotice("已保存。预约已接入 JR 日历，改期或取消不会留下旧安排；没有向诊所发送预约或通知。");
  }catch(e){setError((e as Error).message);}finally{lock.current=false;onBusy(false);setBusy(false);}}
 async function loadVersion(version?:number){if(lock.current)return;if(dirty&&!window.confirm("用所选保存记录替换当前未保存的输入？"))return;lock.current=true;onBusy(true);setBusy(true);setError("");
  try{const r=await fetch(`/api/health?member=${member}${version?`&version=${version}`:""}`,{cache:"no-store"});const v=await r.json();if(!r.ok)throw new Error(v.error);if(version){const current=await fetch(`/api/health?member=${member}`,{cache:"no-store"});const latest=await current.json();if(!current.ok)throw new Error(latest.error);const head=latest.data||blankFamilyHealth(member);setSaved(head);setHistory(latest.history||[]);setMemberNames(latest.members||{});setDraft({...toHealthDraft(v.data),version:head.version});setNotice("旧版本已载入表单，尚未覆盖当前档案或日历。核对后点击保存。");}else{const data=v.data||blankFamilyHealth(member);setSaved(data);setDraft(toHealthDraft(data));setHistory(v.history||[]);setMemberNames(v.members||{});setNotice("已读取最新保存记录。");}request.current=null;
  }catch(e){setError((e as Error).message);}finally{lock.current=false;onBusy(false);setBusy(false);}}
 return <section className="fh-page"><header className="fh-heading"><p>FAMILY HEALTH · 私密档案</p><h2>照顾全家，从记得开始。</h2><p>选择成员 → 填写资料和预约 → 点击保存。手机、电脑登录同一个 JR 即可查看已保存内容。</p></header>
  <HealthMemberTabs member={member} names={memberNames} draftName={draft?.displayName} busy={busy} onChoose={choose}/>
  <p className="fh-privacy">病史、生日、测量及私人备注只留在健康档案；JR 日历显示姓名、预约标题、时间、医生 / 机构和地点。请不要在预约标题里写敏感病史。成年家人需同意，宝宝由监护人管理。</p>
  {loading?<p role="status">正在读取此人的健康档案…</p>:!draft?<div role="alert"><p>{error||"暂时无法读取档案"}</p><button onClick={()=>{resetRead();setReload(n=>n+1);}}>重试读取</button></div>:<>
  {saved&&<HealthSummary data={saved} onCalendar={calendar}/>}
  <form className="fh-form" onSubmit={save}>
   <fieldset disabled={busy}><legend>{draft.displayName||"成员"}的健康档案</legend>
    <section className="panel fh-section"><h3>1 · 基本资料与病史</h3><div className="fh-grid"><label>姓名 / 称呼<input required maxLength={80} value={draft.displayName} onChange={e=>update(d=>({...d,displayName:e.target.value}))}/></label><label>生日（可留空）<input type="date" min="1900-01-01" max={healthToday()} value={draft.birthday} onChange={e=>update(d=>({...d,birthday:e.target.value}))}/></label></div>
     <label>资料管理确认<select value={draft.consent} onChange={e=>update(d=>({...d,consent:e.target.value as HealthDraft["consent"]}))}><option value="pending">请确认后保存</option>{member==="taylor"?<option value="self">这是我本人的资料</option>:member==="baby"?<option value="guardian">由宝宝监护人管理</option>:<option value="granted">已获得这位成年家人的同意</option>}</select></label>
     <label>病史 / 过敏 / 用药注意<textarea rows={5} maxLength={12000} value={draft.medicalHistory} onChange={e=>update(d=>({...d,medicalHistory:e.target.value}))} placeholder="按实际情况填写；不确定可写待确认。这里不会自动出现在日历。"/></label>
    </section>
    <section className="panel fh-section"><div className="fh-section-head"><h3>2 · 身高与体重记录</h3><button type="button" disabled={draft.measurements.length>=120} onClick={()=>update(d=>({...d,measurements:[...d.measurements,{key:crypto.randomUUID(),date:healthToday(),height:"",weight:""}]}))}>＋ 添加测量</button></div><p>每次测量新增一行，保留成长和变化记录。可只填身高或体重；填错可直接修改。身高 cm，体重 kg。</p>
     {!draft.measurements.length&&<p className="fh-empty">还没有测量记录。点击“添加测量”开始。</p>}
     {draft.measurements.map((m,i)=><div className="fh-measurement" key={m.key}><label>测量日期<input required type="date" min={draft.birthday||"1900-01-01"} max={healthToday()} value={m.date} onChange={e=>update(d=>({...d,measurements:d.measurements.map(x=>x.key===m.key?{...x,date:e.target.value}:x)}))}/></label><label>身高 / 身长（cm）<input type="text" inputMode="decimal" maxLength={12} value={m.height} placeholder="例如 165 或 76.5" onChange={e=>update(d=>({...d,measurements:d.measurements.map(x=>x.key===m.key?{...x,height:e.target.value}:x)}))}/></label><label>体重（kg）<input type="text" inputMode="decimal" maxLength={12} value={m.weight} placeholder="例如 65.2 或 8.35" onChange={e=>update(d=>({...d,measurements:d.measurements.map(x=>x.key===m.key?{...x,weight:e.target.value}:x)}))}/></label><button type="button" aria-label={`移除第 ${i+1} 条测量`} onClick={()=>{if(window.confirm("从当前档案移除这条测量？保存前不会生效，已保存的历史版本仍保留。"))update(d=>({...d,measurements:d.measurements.filter(x=>x.key!==m.key)}));}}>移除</button></div>)}
    </section>
    <section id="health-appointments" className="panel fh-section"><div className="fh-section-head"><h3>3 · 预约与下次随访</h3><button type="button" disabled={draft.appointments.length>=80} onClick={()=>update(d=>({...d,appointments:[...d.appointments,{key:crypto.randomUUID(),title:"",date:"",time:"",endDate:"",endTime:"",status:"planned",practitioner:"",location:"",privateNote:""}]}))}>＋ 添加预约</button></div><p>保存后自动显示在 JR 日历。没有日期的事项进入日历的“待安排日期”；只有日期、没有时间则标为时间待补充。所有时间采用布里斯班时间。</p><p>日历里已有的旧预约不会自动匹配合并，请避免重复添加同一次预约。</p>
     {!draft.appointments.length&&<p className="fh-empty">可记录体检、复诊、牙科、疫苗等预约。</p>}
     {draft.appointments.map((a,i)=>{const edit=(patch:Partial<typeof a>)=>update(d=>({...d,appointments:d.appointments.map(x=>x.key===a.key?{...x,...patch}:x)}));return <article id={`health-appointment-${a.key}`} className="fh-appointment" key={a.key}><div className="fh-section-head"><h4>预约 {i+1}</h4><button type="button" onClick={()=>{if(window.confirm("移除此预约并在保存后从当前日历移除？旧保存版本仍保留；如需保留记录可改为已取消。"))update(d=>({...d,appointments:d.appointments.filter(x=>x.key!==a.key)}));}}>移除预约</button></div>
      <div className="fh-grid"><label>预约事项<input required maxLength={120} value={a.title} onChange={e=>edit({title:e.target.value})} placeholder="例如 GP 复诊 / 牙科检查"/></label><label>预约状态<select value={a.status} onChange={e=>edit({status:e.target.value as typeof a.status})}>{Object.entries(appointmentStatuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label>开始日期<input type="date" value={a.date} onChange={e=>edit({date:e.target.value})}/></label><label>开始时间（可留空）<input type="text" maxLength={12} value={a.time} placeholder="09:30 或 9:30 am" onChange={e=>edit({time:e.target.value})}/></label><label>结束日期（可留空）<input type="date" value={a.endDate} onChange={e=>edit({endDate:e.target.value})}/></label><label>结束时间（可留空）<input type="text" maxLength={12} value={a.endTime} placeholder="10:00" onChange={e=>edit({endTime:e.target.value})}/></label><label>医生 / 机构<input maxLength={160} value={a.practitioner} onChange={e=>edit({practitioner:e.target.value})}/></label><label>地点<input maxLength={300} value={a.location} onChange={e=>edit({location:e.target.value})}/></label></div>
      <label>私人备注 / 准备问题（不显示在日历）<textarea rows={3} maxLength={2000} value={a.privateNote} onChange={e=>edit({privateNote:e.target.value})}/></label>
     </article>;})}
    </section>
   </fieldset>
   <div className="fh-save"><div><strong>{dirty?"有未保存的修改":saved?.savedAt?"已保存":"新档案 · 尚未保存"}</strong><small>{saved?.savedAt?`最近保存 ${savedTime(saved.savedAt)}`:"内容不会自动保存，请点击保存。"}</small></div><button type="submit" disabled={busy}>{busy?"正在处理…":"保存档案与预约"}</button></div>
   {error&&<p className="ops-error" role="alert">{error}</p>}{notice&&<p className="fh-notice jr-action-feedback" key={notice} role="status">{notice}</p>}
  </form>
  <details className="panel fh-history"><summary>保存记录 · 找回旧资料 / 读取最新版本</summary><p>保留最近 12 次保存的入口。载入旧版本后需要再次保存才会更新档案及日历；移除条目不等于永久删除历史。</p><button disabled={busy} onClick={()=>void loadVersion()}>读取最新保存记录</button>{history.map(h=><button disabled={busy} key={h.version} onClick={()=>void loadVersion(h.version)}>载入第 {h.version} 版 · {savedTime(h.created_at)}</button>)}</details>
  </>}
  <p className="fh-footnote">这是记录与日程工具，不会自动诊断、联系医生、发送手机提醒或同步到 Apple / Google 日历。请以诊所确认的预约为准。未保存的输入在离开页面后不保留。</p>
 </section>;
}
