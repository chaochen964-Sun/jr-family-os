export type AgendaItem={id:string;title:string;body:string;next_step:string;status:string;due_at:string|null;end_at:string|null;kind:string;provider:string;source_label:string;updated_at:string;last_synced_at:string|null;source_enabled:number;source_status:string;health_member?:string;health_appointment?:string;health_status?:string};
export function localDay(value:string){return value.length===10?value:new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Brisbane",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value));}
export function shiftMonth(month:string,amount:number){const d=new Date(month+"-01T00:00:00Z");d.setUTCMonth(d.getUTCMonth()+amount);return d.toISOString().slice(0,7);}
// Rental dates describe a stay, not daily work. Email reservations follow the
// same boundary-only rule as iCal, without changing ordinary multi-day events.
export function isRentalItem(item:AgendaItem){return item.provider.endsWith("_ical")||item.kind==="reservation"||(["airbnb_email","booking_email"].includes(item.provider)&&["blocked","cancelled"].includes(item.kind));}
export function rentalBoundary(item:AgendaItem,day:string):"arrival"|"departure"|"both"|null{
 if(!isRentalItem(item)||!item.due_at)return null;
 const arrival=localDay(item.due_at)===day,departure=!!item.end_at&&localDay(item.end_at)===day;
 return arrival&&departure?"both":departure?"departure":arrival?"arrival":null;
}
export function onDay(item:AgendaItem,day:string){
 if(isRentalItem(item))return rentalBoundary(item,day)!==null;
 return !!item.due_at&&localDay(item.due_at)<=day&&localDay(item.end_at||item.due_at)>=day&&!(item.end_at&&item.end_at.length>10&&localDay(item.end_at)===day&&clockTime(item.end_at)==="00:00"&&localDay(item.due_at)!==day);
}
export function rentalPropertyLabel(item:AgendaItem){
 const name=item.source_label||item.title;
 const all=`${name} ${item.title}`;
 const nest=all.match(/sample[’']?s?\s*nest\s*#?\s*([12])/i);
 if(nest)return `Sample’s Nest #${nest[1]}`;
 if(/lakeview/i.test(all))return "Lakeview";
 if(/king.?sized|king.*ensuit/i.test(all))return "Kingsized Ensuite";
 return item.title?.split(/\s*·\s*/)[0]||name||"短租房源";
}
export function rentalAction(item:AgendaItem,day:string){
 const boundary=rentalBoundary(item,day);
 if(item.kind==="cancelled")return "已取消";
 if(item.kind==="reservation")return boundary==="both"?"当日入住 / 退租":boundary==="departure"?"退租":boundary==="arrival"?"入住":"住宿记录";
 // Keep CLOSED/blocked labels neutral even when notes mention checkout; notes
 // can be tentative or negative. The complete owner note is displayed below.
 return boundary==="both"?"当日房态变更（待核实）":boundary==="departure"?"不可用结束（待核实）":"不可用开始（待核实）";
}
export function rentalDayTitle(item:AgendaItem,day:string){return `${rentalPropertyLabel(item)} · ${rentalAction(item,day)}`;}
export function rentalNoteOnDay(item:AgendaItem,day:string){const boundary=rentalBoundary(item,day);return boundary==="departure"||boundary==="both"?(item.next_step||"").trim():"";}
export function rentalDaySort(a:AgendaItem,b:AgendaItem,day:string){
 const rank=(item:AgendaItem)=>rentalBoundary(item,day)==="departure"?0:rentalBoundary(item,day)==="both"?1:2;
 return rank(a)-rank(b)||Number(b.status==="week")-Number(a.status==="week")||rentalPropertyLabel(a).localeCompare(rentalPropertyLabel(b))||a.id.localeCompare(b.id);
}
export function addDays(day:string,n:number){const d=new Date(day+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
export function normalizeTime(input:string){
 const value=input.trim().toLowerCase().replace(/：/g,":").replace(/\./g,"");
 if(!value)return "";
 const match=value.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
 if(!match)throw new Error("时间请填 19:00、07:30 或 7:00 pm");
 let hour=Number(match[1]);const minute=Number(match[2]||0),period=match[3];
 if(minute>59||hour>(period?12:23)||(period&&hour<1))throw new Error("时间无效，请使用 00:00–23:59");
 if(period)hour=hour%12+(period==="pm"?12:0);
 return String(hour).padStart(2,"0")+":"+String(minute).padStart(2,"0");
}
export function agendaStamp(day:string,input:string){const time=normalizeTime(input);if(!day&&time)throw new Error("填写时间前，请先选择日期");return day?(time?day+"T"+time+":00+10:00":day):null;}
export function shiftPreset(code:"GE"|"HW",day:string){return {start:code==="GE"?"19:00":"07:00",end:""+(code==="GE"?"07:30":"19:30"),endDate:code==="GE"?addDays(day,1):day,title:code==="GE"?"GE · 夜班":"HW · 白班"};}
export function clockTime(value:string){return new Intl.DateTimeFormat("en-GB",{timeZone:"Australia/Brisbane",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(value));}
export function stale(item:AgendaItem){return item.provider.endsWith("_ical")&&!!item.last_synced_at&&item.updated_at<item.last_synced_at;}
export function dayLabel(item:AgendaItem,day:string){
  if(item.kind==="cancelled")return "平台已取消";
  if(isRentalItem(item)){
    const boundary=rentalBoundary(item,day),at=boundary==="departure"?item.end_at:boundary==="arrival"?item.due_at:null;
    return rentalAction(item,day)+(at&&at.length>10?" · "+clockTime(at):"")+(boundary==="departure"?" · 不占当晚":"");
  }
  if(!item.due_at)return "待安排日期";
  if(item.due_at.length===10)return "全天 / 时间待补充";
  if(item.end_at&&localDay(item.due_at)<day)return "延续至 "+(localDay(item.end_at)===day?clockTime(item.end_at):"后续日期");
  if(item.end_at&&item.end_at.length>10)return clockTime(item.due_at)+"–"+(localDay(item.end_at)>localDay(item.due_at)?"次日 ":"")+clockTime(item.end_at);
  return new Intl.DateTimeFormat("zh-CN",{timeZone:"Australia/Brisbane",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(item.due_at));
}
