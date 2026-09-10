import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { cleanItem, validEventRange, parseCalendar, providers, states, validateFeed, suppressOutgoingReminder, type Provider, type IncomingItem } from "../../../lib/operations";
import {readCalendar,CalendarReadError} from "../../../lib/calendar-fetch";
import { getHealthCalendar } from "../../../lib/family-health";

export const dynamic = "force-dynamic";
const runtime = () => env as unknown as { DB: D1Database; OPS_OWNER_EMAIL?: string; OPS_SYNC_TOKEN?: string; OPS_IGNORED_OUTGOING_NUMBERS?: string };
const json = (v: unknown, status = 200) => Response.json(v,{status,headers:{"Cache-Control":"no-store"}});
async function equal(a: string,b: string) {
  const digest = (s:string) => crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));
  const [x,y] = await Promise.all([digest(a),digest(b)]); let diff=0;
  const left=new Uint8Array(x),right=new Uint8Array(y); for(let i=0;i<left.length;i++) diff |= left[i]^right[i]; return diff===0;
}
async function authorize(request: Request, allowSync=false) {
  const e=runtime(), owner=e.OPS_OWNER_EMAIL?.toLowerCase();
  if (!owner) throw new Error("接入服务尚未配置");
  if (allowSync && e.OPS_SYNC_TOKEN && await equal(request.headers.get("x-jr-sync-key") || "",e.OPS_SYNC_TOKEN)) return owner;
  const user=await getChatGPTUser();
  if (!user || user.email.toLowerCase()!==owner) return null;
  if (request.method!=="GET" && request.headers.get("origin")!==new URL(request.url).origin) return null;
  return owner;
}
async function body(request:Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) throw new Error("请提交 JSON 数据");
  const reader=request.body?.getReader(); if(!reader) throw new Error("缺少数据");
  let size=0, text=""; const decoder=new TextDecoder();
  for (;;) { const {value,done}=await reader.read(); if(done) break; size+=value.length; if(size>1_000_000){await reader.cancel();throw new Error("数据包超过 1MB");} text+=decoder.decode(value,{stream:true}); }
  return JSON.parse(text+decoder.decode());
}
async function upsert(owner:string,sourceId:string,items:IncomingItem[],provider="",now=new Date().toISOString()) {
  const db=runtime().DB;
  const keepSchedule=["apple_messages","airbnb_email","booking_email"].includes(provider);
  const dueValue=keepSchedule?"CASE WHEN excluded.due_at IS NULL THEN ops_items.due_at ELSE excluded.due_at END":"excluded.due_at";
  const endValue=keepSchedule?"CASE WHEN excluded.due_at IS NULL THEN ops_items.end_at ELSE excluded.end_at END":"excluded.end_at";
  for(let offset=0;offset<items.length;offset+=50) {
    await db.batch(items.slice(offset,offset+50).map(v=>db.prepare(`INSERT INTO ops_items
      (id,source_id,owner_email,external_id,title,body,occurred_at,kind,status,next_step,due_at,end_at,source_url,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(source_id,external_id) DO UPDATE SET
      title=excluded.title,body=excluded.body,occurred_at=excluded.occurred_at,kind=excluded.kind,
      status=CASE WHEN excluded.status='ignored' THEN CASE WHEN ops_items.status='week' OR ops_items.next_step LIKE '%下周%' OR lower(ops_items.next_step) LIKE '%next week%' THEN ops_items.status WHEN ops_items.status='done' THEN 'done' ELSE 'ignored' END WHEN ops_items.body<>excluded.body OR ops_items.title<>excluded.title OR ops_items.kind<>excluded.kind OR coalesce(ops_items.due_at,'')<>coalesce(${dueValue},'') OR coalesce(ops_items.end_at,'')<>coalesce(${endValue},'') THEN 'new' ELSE ops_items.status END,
      due_at=${dueValue},end_at=${endValue},source_url=excluded.source_url,updated_at=excluded.updated_at`).bind(crypto.randomUUID(),sourceId,owner,v.externalId,v.title,v.body,v.occurredAt,v.kind,suppressOutgoingReminder(provider,v.kind,v.title,runtime().OPS_IGNORED_OUTGOING_NUMBERS||"")?"ignored":"new",v.nextStep||"",v.dueAt||null,v.endAt||null,v.sourceUrl||null,now)));
  }
}
async function syncFeed(owner:string,source:Record<string,unknown>) {
  const db=runtime().DB;
  let phase="read";
  try {
    const raw=await readCalendar(String(source.feed_url),source.provider as Provider);
    phase="parse";
    const items=parseCalendar(raw,String(source.label)),stamp=new Date().toISOString();
    phase="save";
    await upsert(owner,String(source.id),items,"",stamp);
    // Missing entries are not proof of cancellation: feeds often prune history.
    // Their updated_at stays old, making staleness visible in the UI.
    await db.prepare("UPDATE ops_sources SET status='connected',last_synced_at=?,detail=? WHERE id=? AND owner_email=?").bind(stamp,`网站直接读取 ${items.length} 个房态时段；请以平台为最终依据`,source.id,owner).run();
    return {id:source.id,label:source.label,ok:true,count:items.length};
  } catch(e) {
    const code=e instanceof CalendarReadError?e.code:phase==="parse"?"PARSE":"SAVE";
    const detail=e instanceof CalendarReadError?e.message:phase==="parse"?"日历格式暂不支持，请由助手核对日期与重复条目。":"日历已读取，但保存失败，请联系助手检查。";
    await db.prepare("UPDATE ops_sources SET status='error',detail=? WHERE id=? AND owner_email=?").bind(`[${code}] ${detail}`,source.id,owner).run();
    return {id:source.id,label:source.label,ok:false,code,detail};
  }
}
export async function GET(request:Request) {
  try {
    const owner=await authorize(request);if(!owner)return json({error:"请使用网站所有者账号登录"},401);
    const db=runtime().DB;
    const itemId=new URL(request.url).searchParams.get("item");
    if(itemId!==null){
      if(!itemId||itemId.length>100)return json({error:"事项标识无效"},400);
      const item=await db.prepare("SELECT i.*,s.provider,s.label AS source_label,s.last_synced_at FROM ops_items i JOIN ops_sources s ON s.id=i.source_id WHERE i.id=? AND i.owner_email=?").bind(itemId,owner).first();
      return item?json({item}):json({error:"这条待办不存在或无法访问"},404);
    }
    const month=new URL(request.url).searchParams.get("month");
    if(month!==null){
      if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return json({error:"月份格式不正确"},400);
      const start=month+"-01",next=new Date(start+"T00:00:00Z");next.setUTCMonth(next.getUTCMonth()+1);
      const end=next.toISOString().slice(0,10);
      const result=await db.prepare("SELECT i.*,s.provider,s.label AS source_label,s.last_synced_at,s.enabled AS source_enabled,s.status AS source_status FROM ops_items i JOIN ops_sources s ON s.id=i.source_id WHERE i.owner_email=? AND ((i.due_at IS NOT NULL AND substr(i.due_at,1,10)<? AND substr(coalesce(i.end_at,i.due_at),1,10)>=?) OR (i.due_at IS NULL)) ORDER BY i.due_at IS NULL,i.due_at,i.occurred_at LIMIT 1001").bind(owner,end,start).all();
      const health=await getHealthCalendar(db,owner,month);
      const calendarSources=await db.prepare("SELECT id,provider,label,last_synced_at,status,detail,enabled FROM ops_sources WHERE owner_email=? AND feed_url IS NOT NULL ORDER BY label").bind(owner).all();
      return json({items:[...result.results.slice(0,1000),...health.items],truncated:result.results.length>1000,healthTruncated:health.truncated,calendarSources:calendarSources.results});
    }
    const currentMonth=new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Brisbane",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()).slice(0,7);
    const [sources,items,counts]=await Promise.all([
      db.prepare("SELECT id,provider,label,last_synced_at,status,detail,enabled FROM ops_sources WHERE owner_email=? ORDER BY label").bind(owner).all(),
      db.prepare("SELECT i.*,s.provider,s.label AS source_label,s.last_synced_at FROM ops_items i JOIN ops_sources s ON s.id=i.source_id WHERE i.owner_email=? AND (s.feed_url IS NULL OR (substr(i.due_at,1,7)<=? AND substr(coalesce(i.end_at,i.due_at),1,7)>=?)) ORDER BY i.occurred_at DESC LIMIT 400").bind(owner,currentMonth,currentMonth).all(),
      db.prepare("SELECT i.status,count(*) AS total FROM ops_items i JOIN ops_sources s ON s.id=i.source_id WHERE i.owner_email=? AND s.feed_url IS NULL GROUP BY i.status").bind(owner).all(),
    ]);
    return json({sources:sources.results,items:items.results,counts:counts.results});
  } catch {return json({error:"事务数据暂时无法读取，请稍后刷新"},503);}
}
export async function POST(request:Request) {
  try {
    const input=await body(request);
    const isSync=["ingest","sync_calendars","sync_status","review_sms","dismiss_sms","add_calendar","import_calendar","save_agenda"].includes(input?.action);
    const owner=await authorize(request,isSync);if(!owner)return json({error:"请登录或检查同步授权"},401);
    const db=runtime().DB;
    if(["save_agenda","update_item"].includes(input.action)&&typeof input.id==="string"&&input.id.startsWith("health:"))return json({error:"请在健康档案中修改预约；日历会同步更新。"},409);
    if(input.action==="review_sms") {
      const result=await db.prepare("SELECT i.id,i.title,i.status,i.next_step,i.due_at FROM ops_items i JOIN ops_sources s ON s.id=i.source_id WHERE i.owner_email=? AND s.provider='apple_messages' ORDER BY i.occurred_at DESC LIMIT 500").bind(owner).all();
      return json({ok:true,items:result.results,hasOutgoingIgnoreRule:!!runtime().OPS_IGNORED_OUTGOING_NUMBERS});
    }
    if(input.action==="dismiss_sms") {
      if(!Array.isArray(input.ids)||input.ids.length>500||input.ids.some((id:unknown)=>typeof id!=="string"||id.length>100))throw new Error("短信选择不正确");
      let changed=0;
      for(let offset=0;offset<input.ids.length;offset+=50){
        const results=await db.batch(input.ids.slice(offset,offset+50).map((id:string)=>db.prepare("UPDATE ops_items SET status='ignored' WHERE id=? AND owner_email=? AND source_id IN (SELECT id FROM ops_sources WHERE owner_email=? AND provider='apple_messages') AND status IN ('new','todo','waiting','ai') AND next_step NOT LIKE '%下周%' AND lower(next_step) NOT LIKE '%next week%'").bind(id,owner,owner)));
        changed+=results.reduce((total,r)=>total+(r.meta.changes||0),0);
      }
      return json({ok:true,changed});
    }
    if(input.action==="sync_status") {
      const sources=await db.prepare("SELECT id,label,provider,last_synced_at,status,detail,enabled FROM ops_sources WHERE owner_email=?").bind(owner).all();
      const counts=await db.prepare("SELECT status,count(*) AS total FROM ops_items WHERE owner_email=? GROUP BY status").bind(owner).all();
      return json({ok:true,sources:sources.results,counts:counts.results});
    }
    if(input.action==="create_item") {
      if(!states.includes(input.status))throw new Error("请选择事项状态");
      const item=cleanItem({externalId:crypto.randomUUID(),title:input.title,body:input.body||"",occurredAt:new Date().toISOString(),dueAt:input.dueAt,endAt:input.endAt,kind:"task",nextStep:input.nextStep});
      validEventRange(item.dueAt,item.endAt);
      const id=`${owner}:manual`;
      await db.prepare("INSERT INTO ops_sources (id,owner_email,provider,label,status) VALUES (?,?,'manual','我的安排','connected') ON CONFLICT(id) DO NOTHING").bind(id,owner).run();
      await upsert(owner,id,[item]);
      await db.prepare("UPDATE ops_items SET status=? WHERE source_id=? AND external_id=? AND owner_email=?").bind(input.status,id,item.externalId,owner).run();
      return json({ok:true});
    }
    if(input.action==="ingest") {
      if(!["manual","apple_messages","airbnb_email","booking_email"].includes(input.provider) || typeof input.label!=="string" || input.label.length>100 || !Array.isArray(input.items) || input.items.length>500) throw new Error("来源或批次数量不正确");
      const items=input.items.map(cleanItem), id=`${owner}:${input.provider}`;
      const detail=typeof input.detail==="string"?input.detail.slice(0,500):"按批次导入";
      await db.prepare("INSERT INTO ops_sources (id,owner_email,provider,label,status,detail) VALUES (?,?,?,?,'needs_setup',?) ON CONFLICT(id) DO UPDATE SET label=excluded.label").bind(id,owner,input.provider,input.label,detail).run();
      const source=await db.prepare("SELECT enabled FROM ops_sources WHERE id=? AND owner_email=?").bind(id,owner).first<{enabled:number}>();
      if(!source?.enabled)return json({error:"该来源已暂停"},409);
      await upsert(owner,id,items,input.provider);
      await db.prepare("UPDATE ops_sources SET status='connected',last_synced_at=?,detail=? WHERE id=? AND owner_email=?").bind(new Date().toISOString(),detail,id,owner).run();
      return json({ok:true,received:items.length});
    }
    if(input.action==="add_calendar") {
      if(!providers.includes(input.provider) || typeof input.url!=="string" || typeof input.label!=="string" || !input.label.trim() || input.label.length>100) throw new Error("请填写房源名称和日历链接");
      const url=validateFeed(input.url.trim(),input.provider), id=crypto.randomUUID();
      const existing=await db.prepare("SELECT id FROM ops_sources WHERE owner_email=? AND feed_url=?").bind(owner,url).first();
      if(existing)return json({ok:true,id:existing.id,alreadyExists:true});
      await db.prepare("INSERT INTO ops_sources (id,owner_email,provider,label,feed_url,status) VALUES (?,?,?,?,?,'needs_setup')").bind(id,owner,input.provider,input.label.trim(),url).run();
      return json(await syncFeed(owner,{id,provider:input.provider,label:input.label.trim(),feed_url:url}));
    }
    if(input.action==="import_calendar") {
      if(typeof input.id!=="string"||typeof input.raw!=="string"||new TextEncoder().encode(input.raw).length>750000)throw new Error("日历文件无效或过大");
      const source=await db.prepare("SELECT id,label,provider,enabled FROM ops_sources WHERE id=? AND owner_email=? AND feed_url IS NOT NULL").bind(input.id,owner).first();
      if(!source)return json({error:"日历来源不存在"},404);
      if(!source.enabled)return json({error:"该来源已暂停"},409);
      const items=parseCalendar(input.raw,String(source.label)),stamp=new Date().toISOString();
      await upsert(owner,String(source.id),items,"",stamp);
      await db.prepare("UPDATE ops_sources SET status='connected',last_synced_at=?,detail=? WHERE id=? AND owner_email=?").bind(stamp,`通过文件或电脑端读取 ${items.length} 个房态时段；尚非后台自动同步`,source.id,owner).run();
      return json({ok:true,id:source.id,count:items.length});
    }
    if(input.action==="sync_calendars") {
      if(input.id!==undefined&&typeof input.id!=="string")throw new Error("日历来源无效");
      const sources=await db.prepare("SELECT * FROM ops_sources WHERE owner_email=? AND feed_url IS NOT NULL AND enabled=1"+(input.id?" AND id=?":"")).bind(...(input.id?[owner,input.id]:[owner])).all();
      const results=await Promise.all(sources.results.map(s=>syncFeed(owner,s)));return json({ok:results.every(r=>r.ok),results});
    }
    if(input.action==="save_agenda"){
      if(typeof input.id!=="string"||!states.includes(input.status))throw new Error("日程参数不正确");
      const existing=await db.prepare("SELECT i.*,s.provider FROM ops_items i JOIN ops_sources s ON s.id=i.source_id WHERE i.id=? AND i.owner_email=?").bind(input.id,owner).first();
      if(!existing)return json({error:"日程不存在"},404);
      const platform=String(existing.provider).endsWith("_ical"),manual=existing.provider==="manual";
      const item=cleanItem({externalId:String(existing.external_id),title:manual?input.title:String(existing.title),body:manual?input.body:String(existing.body),occurredAt:String(existing.occurred_at),kind:String(existing.kind),nextStep:input.nextStep,dueAt:platform?existing.due_at:input.dueAt,endAt:platform?existing.end_at:input.endAt});
      validEventRange(item.dueAt,item.endAt);
      await db.prepare("UPDATE ops_items SET title=?,body=?,next_step=?,due_at=?,end_at=?,status=? WHERE id=? AND owner_email=?").bind(item.title,item.body,item.nextStep||"",item.dueAt,item.endAt,input.status,input.id,owner).run();
      return json({ok:true});
    }
    if(input.action==="update_item") {
      if(typeof input.id!=="string" || !states.includes(input.status) || typeof input.nextStep!=="string" || input.nextStep.length>2000)throw new Error("任务状态不正确");
      const r=await db.prepare("UPDATE ops_items SET status=?,next_step=? WHERE id=? AND owner_email=?").bind(input.status,input.nextStep,input.id,owner).run();
      if(!r.meta.changes)return json({error:"记录不存在"},404);return json({ok:true});
    }
    if(input.action==="toggle_source") {
      if(typeof input.id!=="string" || typeof input.enabled!=="boolean")throw new Error("来源参数不正确");
      await db.prepare("UPDATE ops_sources SET enabled=?,status=? WHERE id=? AND owner_email=?").bind(input.enabled?1:0,input.enabled?"needs_setup":"paused",input.id,owner).run();return json({ok:true});
    }
    throw new Error("不支持的操作");
  } catch(error) {
    const safe=error instanceof Error && !/SQL|D1|bind|fetch|https?:/i.test(error.message)?error.message:"操作未完成，请稍后重试";
    return json({error:safe.slice(0,160)},400);
  }
}
