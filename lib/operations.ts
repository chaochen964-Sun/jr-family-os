export const providers = ["manual", "apple_messages", "airbnb_email", "booking_email", "airbnb_ical", "booking_ical", "vrbo_ical"] as const;
export type Provider = typeof providers[number];
export type IncomingItem = { externalId: string; title: string; body: string; occurredAt: string; kind: string; nextStep?: string; dueAt?: string | null; endAt?: string | null; sourceUrl?: string | null };
export const states = ["new", "todo", "waiting", "ai", "week", "done", "ignored"];
export function suppressOutgoingReminder(provider:string,kind:string,title:string,configured:string) {
  if(provider!=="apple_messages" || kind!=="outgoing" || !title.startsWith("我 → "))return false;
  const normalize=(s:string)=>{const n=s.replace(/[\s()+-]/g,"");return /^04\d{8}$/.test(n)?"61"+n.slice(1):/^614\d{8}$/.test(n)?n:"";};
  const number=normalize(title.slice(4));
  return !!number && configured.split(",").some(v=>normalize(v)===number);
}
const kinds = ["task", "event", "message", "outgoing", "reservation", "blocked", "notice", "cancelled"];
export function validEventRange(start:string|null|undefined,end:string|null|undefined){
 if(!end)return;
 if(!start||(start.length===10)!==(end.length===10)||Date.parse(end)<Date.parse(start))throw new Error("结束时间必须不早于开始时间；夜班请把结束日期选为次日");
}
export function cleanItem(value: unknown): IncomingItem {
  const v = value as IncomingItem;
  if (!v || typeof v.externalId !== "string" || !v.externalId || v.externalId.length > 300 || typeof v.title !== "string" || !v.title || v.title.length > 300 || typeof v.body !== "string" || v.body.length > 12000 || !kinds.includes(v.kind) || !validDate(v.occurredAt)) throw new Error("记录格式不正确");
  for (const date of [v.dueAt, v.endAt]) if (date && !validDate(date)) throw new Error("日期格式不正确");
  if (v.nextStep != null && (typeof v.nextStep !== "string" || v.nextStep.length > 2000)) throw new Error("下一步过长");
  let sourceUrl: string | null = null;
  if (v.sourceUrl) {
    const u = new URL(v.sourceUrl);
    if (u.protocol !== "https:" || u.username || u.password || !["mail.google.com", "www.airbnb.com", "www.airbnb.com.au", "admin.booking.com"].includes(u.hostname)) throw new Error("来源网址不受支持");
    sourceUrl = u.href;
  }
  return {externalId:v.externalId,title:v.title,body:v.body,occurredAt:v.occurredAt,kind:v.kind,nextStep:v.nextStep || "",dueAt:v.dueAt || null,endAt:v.endAt || null,sourceUrl};
}
function validDate(s: unknown) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2}))?$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s.slice(0,10)).toISOString().slice(0,10)===s.slice(0,10); }
export function validateFeed(input: string, provider: Provider) {
  const u = new URL(input);
  const hosts = provider === "airbnb_ical" ? ["www.airbnb.com", "www.airbnb.com.au", "airbnb.com", "airbnb.com.au"] : provider === "booking_ical" ? ["admin.booking.com","ical.booking.com"] : provider === "vrbo_ical" ? ["www.vrbo.com"] : [];
  const pathOK=u.hostname==="ical.booking.com"?u.pathname==="/v1/export"&&!!u.searchParams.get("t"):provider==="vrbo_ical"?/^\/icalendar\/[a-f0-9]+\.ics$/i.test(u.pathname):/ical|calendar/i.test(u.pathname);
  if (input.length > 2048 || u.protocol !== "https:" || !hosts.includes(u.hostname) || u.port || u.username || u.password || u.hash || !pathOK) throw new Error("请粘贴所选平台官方导出的 HTTPS iCal 链接");
  return u.href;
}
function dateOnly(v: string) {
  if (!/^\d{8}$/.test(v)) throw new Error("目前仅支持平台的全天房态日历");
  const iso = `${v.slice(0,4)}-${v.slice(4,6)}-${v.slice(6,8)}`;
  if (new Date(iso).toISOString().slice(0,10) !== iso) throw new Error("日历日期无效");
  return iso;
}
export function parseCalendar(raw: string, property: string): IncomingItem[] {
  if (raw.length > 1_000_000 || !raw.includes("BEGIN:VCALENDAR") || !raw.includes("END:VCALENDAR")) throw new Error("链接没有返回有效日历");
  const unfolded = raw.replace(/\r\n/g,"\n").replace(/\n[ \t]/g,"");
  const records = [...unfolded.matchAll(/BEGIN:VEVENT\n([\s\S]*?)END:VEVENT/g)];
  if (records.length > 1000) throw new Error("日历条目过多");
  const items: IncomingItem[] = [], seen = new Set<string>();
  for (const [, block] of records) {
    const fields: Record<string,string> = {};
    for (const line of block.split("\n")) {
      const n = line.indexOf(":"); if (n < 0) continue;
      fields[line.slice(0,n).split(";")[0]] = line.slice(n+1).replace(/\\n/gi,"\n").replace(/\\([,;\\])/g,"$1");
    }
    if (fields.RRULE || fields["RECURRENCE-ID"]) throw new Error("重复日历暂不支持，请使用房源导出日历");
    if (!fields.UID || !fields.DTSTART || !fields.DTEND || seen.has(fields.UID)) throw new Error("日历条目缺少标识、日期或存在重复");
    seen.add(fields.UID);
    const start = dateOnly(fields.DTSTART), end = dateOnly(fields.DTEND);
    if (end <= start) throw new Error("退房日期必须晚于入住日期");
    const summary = fields.SUMMARY || "房态记录";
    const tentative=fields.STATUS==="TENTATIVE"||/tentative|pending|暂定|待确认/i.test(summary);
    const kind = fields.STATUS === "CANCELLED" ? "cancelled" : !tentative&&/^(reserved|reservation|booked|预订|已预订)$/i.test(summary.trim()) ? "reservation" : "blocked";
    items.push(cleanItem({externalId:fields.UID,title:`${property} · ${summary}`,body:kind === "reservation" ? "日历显示已预订；结束日期为退房日，不代表该晚占用。姓名、金额和准确入住时间需核对预订邮件。" : "平台导出的不可用时段；可能是手动封锁或其他平台占用，不自动生成清洁任务。",occurredAt:start,dueAt:start,endAt:end,kind,nextStep:kind === "reservation" ? "核对入住安排，并确认退房日的清洁负责人" : "核对房态来源"}));
  }
  return items;
}
