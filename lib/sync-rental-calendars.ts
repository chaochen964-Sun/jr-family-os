import {parseCalendar,suppressOutgoingReminder,type IncomingItem,type Provider} from "./operations.ts";
import {readCalendar,CalendarReadError} from "./calendar-fetch.ts";

export async function upsertOpsItems(db:D1Database,owner:string,sourceId:string,items:IncomingItem[],provider="",now=new Date().toISOString(),ignoredOutgoingNumbers="") {
  let updated=0;
  const keepSchedule=["apple_messages","airbnb_email","booking_email"].includes(provider);
  const dueValue=keepSchedule?"CASE WHEN excluded.due_at IS NULL THEN ops_items.due_at ELSE excluded.due_at END":"excluded.due_at";
  const endValue=keepSchedule?"CASE WHEN excluded.due_at IS NULL THEN ops_items.end_at ELSE excluded.end_at END":"excluded.end_at";
  for(let offset=0;offset<items.length;offset+=50) {
    const writes=await db.batch(items.slice(offset,offset+50).map(v=>db.prepare(`INSERT INTO ops_items
      (id,source_id,owner_email,external_id,title,body,occurred_at,kind,status,next_step,due_at,end_at,source_url,updated_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM ops_deleted_items WHERE source_id=? AND external_id=? AND owner_email=?) ON CONFLICT(source_id,external_id) DO UPDATE SET
      title=excluded.title,body=excluded.body,occurred_at=excluded.occurred_at,kind=excluded.kind,
      status=CASE WHEN excluded.status='ignored' THEN CASE WHEN ops_items.status='week' OR ops_items.next_step LIKE '%下周%' OR lower(ops_items.next_step) LIKE '%next week%' THEN ops_items.status WHEN ops_items.status='done' THEN 'done' ELSE 'ignored' END WHEN ops_items.body<>excluded.body OR ops_items.title<>excluded.title OR ops_items.kind<>excluded.kind OR coalesce(ops_items.due_at,'')<>coalesce(${dueValue},'') OR coalesce(ops_items.end_at,'')<>coalesce(${endValue},'') THEN 'new' ELSE ops_items.status END,
      due_at=${dueValue},end_at=${endValue},source_url=excluded.source_url,updated_at=excluded.updated_at`).bind(crypto.randomUUID(),sourceId,owner,v.externalId,v.title,v.body,v.occurredAt,v.kind,suppressOutgoingReminder(provider,v.kind,v.title,ignoredOutgoingNumbers)?"ignored":"new",v.nextStep||"",v.dueAt||null,v.endAt||null,v.sourceUrl||null,now,sourceId,v.externalId,owner)));
    updated+=writes.reduce((total,r)=>total+(r.meta.changes||0),0);
  }
  return updated;
}

export async function syncRentalFeed(db:D1Database,owner:string,source:Record<string,unknown>) {
  let phase="read";
  try {
    const raw=await readCalendar(String(source.feed_url),source.provider as Provider);
    phase="parse";
    const items=parseCalendar(raw,String(source.label)),stamp=new Date().toISOString();
    phase="save";
    const updated=await upsertOpsItems(db,owner,String(source.id),items,"",stamp);
    // Missing entries are not proof of cancellation: feeds often prune history.
    // Their updated_at stays old, making staleness visible in the UI.
    await db.prepare("UPDATE ops_sources SET status='connected',last_synced_at=?,detail=? WHERE id=? AND owner_email=?").bind(stamp,`网站直接读取 ${items.length} 个房态时段；请以平台为最终依据`,source.id,owner).run();
    return {id:source.id,label:source.label,ok:true,count:items.length,updated};
  } catch(e) {
    const code=e instanceof CalendarReadError?e.code:phase==="parse"?"PARSE":"SAVE";
    const detail=e instanceof CalendarReadError?e.message:phase==="parse"?"日历格式暂不支持，请由助手核对日期与重复条目。":"日历已读取，但保存失败，请联系助手检查。";
    await db.prepare("UPDATE ops_sources SET status='error',detail=? WHERE id=? AND owner_email=?").bind(`[${code}] ${detail}`,source.id,owner).run();
    return {id:source.id,label:source.label,ok:false,code,detail};
  }
}

export async function syncRentalCalendars(db:D1Database,owner:string,id?:string) {
  const sources=await db.prepare(`SELECT id,label,provider,feed_url FROM ops_sources
    WHERE owner_email=? AND enabled=1 AND feed_url IS NOT NULL
    AND provider IN ('airbnb_ical','booking_ical','vrbo_ical')`+(id?" AND id=?":"")).bind(...(id?[owner,id]:[owner])).all();
  return Promise.all(sources.results.map(source=>syncRentalFeed(db,owner,source)));
}
