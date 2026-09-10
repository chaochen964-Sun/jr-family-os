import { normalizeTime } from "./agenda.ts";

export const healthMembers = [
  { key: "taylor", name: "Taylor", relation: "我", child: false },
  { key: "alex", name: "Alex", relation: "伴侣", child: false },
  { key: "morgan", name: "Morgan", relation: "Taylor 妈妈", child: false },
  { key: "baby", name: "宝宝", relation: "孩子", child: true },
  { key: "alex_mum", name: "Alex 妈妈", relation: "Alex 母亲", child: false },
  { key: "alex_dad", name: "Alex 爸爸", relation: "Alex 父亲", child: false },
] as const;
export type HealthMember = typeof healthMembers[number]["key"];
export type HealthMemberNames = Partial<Record<HealthMember,string>>;
export type HealthConsent = "pending" | "self" | "granted" | "guardian";
export type HealthMeasurement = { key: string; date: string; heightMm: number | null; weightGrams: number | null };
export type HealthAppointment = { key: string; title: string; startsAt: string | null; endsAt: string | null; status: "planned" | "booked" | "completed" | "cancelled"; practitioner: string; location: string; privateNote: string };
export type FamilyHealth = { member: HealthMember; version: number; displayName: string; birthday: string | null; consent: HealthConsent; medicalHistory: string; measurements: HealthMeasurement[]; appointments: HealthAppointment[]; savedAt: string | null };
export type HealthDraft = Omit<FamilyHealth,"savedAt"|"birthday"|"measurements"|"appointments"> & { birthday: string; measurements: { key: string; date: string; height: string; weight: string }[]; appointments: (Omit<HealthAppointment,"startsAt"|"endsAt"> & { date: string; time: string; endDate: string; endTime: string })[] };
export class HealthError extends Error { status: number; constructor(message: string,status=400) { super(message); this.status=status; } }
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const healthToday=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Brisbane",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
export function validHealthMember(v: unknown): v is HealthMember { return healthMembers.some(m=>m.key===v); }
export function healthDate(v: unknown): v is string { return typeof v==="string" && /^(19\d{2}|20\d{2}|2100)-(0[1-9]|1[0-2])-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v; }
function healthTimestamp(v: unknown): v is string | null {
  return v===null || healthDate(v) || (typeof v==="string" && /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:00\+10:00$/.test(v) && healthDate(v.slice(0,10)));
}
export function blankFamilyHealth(member: HealthMember): FamilyHealth { return { member,version:0,displayName:healthMembers.find(m=>m.key===member)!.name,birthday:null,consent:"pending",medicalHistory:"",measurements:[],appointments:[],savedAt:null }; }
export function validateFamilyHealth(input: unknown, requireConsent=true): FamilyHealth {
  if(!input||typeof input!=="object")throw new HealthError("健康档案格式无效");
  const p=input as FamilyHealth;
  if(!validHealthMember(p.member)||!Number.isSafeInteger(p.version)||p.version<0||p.version>1_000_000)throw new HealthError("成员或版本无效");
  if(typeof p.displayName!=="string"||!p.displayName.trim()||p.displayName.length>80||!(p.birthday===null||healthDate(p.birthday))||(p.birthday!==null&&p.birthday>healthToday())||typeof p.medicalHistory!=="string"||p.medicalHistory.length>12000)throw new HealthError("请核对姓名、生日或病史长度（最多 12000 字），生日不能在未来");
  if(!["pending","self","granted","guardian"].includes(p.consent))throw new HealthError("授权确认无效");
  if(requireConsent && (p.consent==="pending" || (p.member==="baby"&&p.consent!=="guardian") || (p.member!=="baby"&&p.consent==="guardian") || (p.member!=="taylor"&&p.consent==="self")))throw new HealthError("请确认：本人资料、已获成年家人同意，或由宝宝监护人管理");
  if(!Array.isArray(p.measurements)||p.measurements.length>120||!Array.isArray(p.appointments)||p.appointments.length>80)throw new HealthError("每位成员最多 120 条测量和 80 条预约");
  const keys=new Set<string>();
  const measurements=p.measurements.map(m=>{
    if(!m||typeof m.key!=="string"||!uuid.test(m.key)||keys.has(m.key)||!healthDate(m.date)||m.date>healthToday()||(p.birthday!==null&&m.date<p.birthday))throw new HealthError("测量日期必须有效，不在未来或出生之前");
    keys.add(m.key);
    if(!(m.heightMm===null||(Number.isInteger(m.heightMm)&&m.heightMm>0&&m.heightMm<=3000))||!(m.weightGrams===null||(Number.isInteger(m.weightGrams)&&m.weightGrams>0&&m.weightGrams<=700000))||(m.heightMm===null&&m.weightGrams===null))throw new HealthError("每条测量至少填写身高或体重；身高用 cm，体重用 kg，请核对单位");
    return {key:m.key,date:m.date,heightMm:m.heightMm,weightGrams:m.weightGrams};
  });
  keys.clear();
  const appointments=p.appointments.map(a=>{
    if(!a||typeof a.key!=="string"||!uuid.test(a.key)||keys.has(a.key)||typeof a.title!=="string"||!a.title.trim()||a.title.length>120||!["planned","booked","completed","cancelled"].includes(a.status)||typeof a.practitioner!=="string"||a.practitioner.length>160||typeof a.location!=="string"||a.location.length>300||typeof a.privateNote!=="string"||a.privateNote.length>2000)throw new HealthError("请补齐预约标题；标题最多 120 字，私人备注最多 2000 字");
    keys.add(a.key);
    if(!healthTimestamp(a.startsAt)||!healthTimestamp(a.endsAt)||(a.status==="booked"&&!a.startsAt)||(a.endsAt&&(!a.startsAt||(a.startsAt.length===10)!==(a.endsAt.length===10)||a.endsAt<a.startsAt)))throw new HealthError("请核对预约日期：已确认预约需要日期，结束不能早于开始；时间不确定可留空");
    return {key:a.key,title:a.title.trim(),startsAt:a.startsAt,endsAt:a.endsAt,status:a.status,practitioner:a.practitioner.trim(),location:a.location.trim(),privateNote:a.privateNote.trim()};
  });
  return {member:p.member,version:p.version,displayName:p.displayName.trim(),birthday:p.birthday,consent:p.consent,medicalHistory:p.medicalHistory.trim(),measurements,appointments,savedAt:null};
}
export function toHealthDraft(p: FamilyHealth): HealthDraft { return {member:p.member,version:p.version,displayName:p.displayName,birthday:p.birthday||"",consent:p.consent,medicalHistory:p.medicalHistory,measurements:p.measurements.map(m=>({key:m.key,date:m.date,height:m.heightMm===null?"":(m.heightMm/10).toString(),weight:m.weightGrams===null?"":(m.weightGrams/1000).toString()})),appointments:p.appointments.map(({startsAt,endsAt,...a})=>({...a,date:startsAt?.slice(0,10)||"",time:startsAt&&startsAt.length>10?startsAt.slice(11,16):"",endDate:endsAt?.slice(0,10)||"",endTime:endsAt&&endsAt.length>10?endsAt.slice(11,16):""}))}; }
function measurementAmount(value: string, factor: number) { const s=value.trim(); if(!s)return null; if(!/^\d+(\.\d{1,2})?$/.test(s))throw new HealthError("身高、体重请填正数，最多两位小数");const n=Number(s)*factor;if(!Number.isSafeInteger(Math.round(n))||Math.abs(n-Math.round(n))>0.000001)throw new HealthError("身高最多一位小数，体重最多两位小数");return Math.round(n); }
function stamp(day: string, time: string) { const t=normalizeTime(time);if(t&&!day)throw new HealthError("填写预约时间前请先选日期");return day?(t?`${day}T${t}:00+10:00`:day):null; }
export function fromHealthDraft(d: HealthDraft): FamilyHealth { return validateFamilyHealth({...d,birthday:d.birthday||null,measurements:d.measurements.map(m=>({key:m.key,date:m.date,heightMm:measurementAmount(m.height,10),weightGrams:measurementAmount(m.weight,1000)})),appointments:d.appointments.map(({date,time,endDate,endTime,...a})=>({...a,startsAt:stamp(date,time),endsAt:stamp(endDate||((endTime&&date)?date:""),endTime)}))}); }
export function healthHighlights(data: FamilyHealth,today=healthToday()) {
  // Reverse first so same-day measurements prefer the most recently added row.
  const sorted=[...data.measurements].reverse().sort((a,b)=>b.date.localeCompare(a.date));
  const height=sorted.find(m=>m.heightMm!==null),weight=sorted.find(m=>m.weightGrams!==null);
  const next=[...data.appointments].filter(a=>["planned","booked"].includes(a.status)&&a.startsAt&&a.startsAt.slice(0,10)>=today).sort((a,b)=>a.startsAt!.localeCompare(b.startsAt!))[0]||null;
  return {height,heightDate:height?.date||null,weight,weightDate:weight?.date||null,next};
}
type Revision={id:string;record_id:string;version:number;display_name:string;birthday:string|null;consent:HealthConsent;medical_history:string;created_at:string;payload_hash:string};
async function revisionData(db:D1Database,member:HealthMember,r:Revision):Promise<FamilyHealth>{
  const [measurements,appointments]=await Promise.all([
    db.prepare("SELECT item_key,date,height_mm,weight_grams FROM family_health_measurements WHERE revision_id=? ORDER BY position").bind(r.id).all<{item_key:string;date:string;height_mm:number|null;weight_grams:number|null}>(),
    db.prepare("SELECT item_key,title,starts_at,ends_at,status,practitioner,location,private_note FROM family_health_appointments WHERE revision_id=? ORDER BY position").bind(r.id).all<{item_key:string;title:string;starts_at:string|null;ends_at:string|null;status:HealthAppointment["status"];practitioner:string;location:string;private_note:string}>(),
  ]);
  return {member,version:r.version,displayName:r.display_name,birthday:r.birthday,consent:r.consent,medicalHistory:r.medical_history,savedAt:r.created_at,measurements:measurements.results.map(m=>({key:m.item_key,date:m.date,heightMm:m.height_mm,weightGrams:m.weight_grams})),appointments:appointments.results.map(a=>({key:a.item_key,title:a.title,startsAt:a.starts_at,endsAt:a.ends_at,status:a.status,practitioner:a.practitioner,location:a.location,privateNote:a.private_note}))};
}
export async function getFamilyHealth(db:D1Database,owner:string,member:HealthMember,version?:number){
  if(!validHealthMember(member)||(version!==undefined&&(!Number.isSafeInteger(version)||version<1||version>1_000_000)))throw new HealthError("成员或保存版本无效");
  const join=version===undefined?"r.id=h.revision_id":"r.record_id=h.id AND r.version=?";
  const r=await db.prepare(`SELECT r.* FROM family_health_records h JOIN family_health_revisions r ON ${join} WHERE h.owner_email=? AND h.member=?`).bind(...(version===undefined?[owner,member]:[version,owner,member])).first<Revision>();
  return r?revisionData(db,member,r):null;
}
export async function familyHealthHistory(db:D1Database,owner:string,member:HealthMember){
  const r=await db.prepare("SELECT r.version,r.created_at FROM family_health_records h JOIN family_health_revisions r ON r.record_id=h.id WHERE h.owner_email=? AND h.member=? ORDER BY r.version DESC LIMIT 12").bind(owner,member).all<{version:number;created_at:string}>();return r.results;
}
// Member navigation needs current names only, never the other members' health records.
export async function getHealthMemberNames(db:D1Database,owner:string):Promise<HealthMemberNames>{
  const rows=await db.prepare("SELECT h.member,r.display_name FROM family_health_records h JOIN family_health_revisions r ON r.id=h.revision_id AND r.record_id=h.id WHERE h.owner_email=?").bind(owner).all<{member:string;display_name:string}>();
  const names:HealthMemberNames={};
  for(const r of rows.results)if(validHealthMember(r.member))names[r.member]=r.display_name;
  return names;
}
export async function saveFamilyHealth(db:D1Database,owner:string,input:unknown):Promise<FamilyHealth>{
  const data=validateFamilyHealth(input),requestId=(input as {requestId?:unknown}).requestId;
  if(typeof requestId!=="string"||!uuid.test(requestId))throw new HealthError("保存标识无效");
  const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(data))));const hash=Array.from(bytes,n=>n.toString(16).padStart(2,"0")).join("");
  const revisionId=`${owner}:${requestId}`,recordId=`${owner}:${data.member}`;
  const old=await db.prepare("SELECT * FROM family_health_revisions WHERE id=?").bind(revisionId).first<Revision>();
  if(old){const current=await getFamilyHealth(db,owner,data.member);if(current&&old.record_id===recordId&&old.payload_hash===hash&&old.version===current.version)return current;throw new HealthError("此内容已保存或已有新版本，输入仍保留，请对照保存记录。",409);}
  const now=new Date().toISOString(),version=data.version+1,guard="id=? AND owner_email=? AND version=? AND revision_id=?";
  await db.batch([
    db.prepare("INSERT INTO family_health_records (id,owner_email,member,version,updated_at) VALUES (?,?,?,0,?) ON CONFLICT(id) DO NOTHING").bind(recordId,owner,data.member,now),
    db.prepare("UPDATE family_health_records SET version=?,revision_id=?,updated_at=? WHERE id=? AND owner_email=? AND version=? AND NOT EXISTS (SELECT 1 FROM family_health_revisions WHERE id=?)").bind(version,revisionId,now,recordId,owner,data.version,revisionId),
    db.prepare(`INSERT INTO family_health_revisions (id,record_id,version,display_name,birthday,consent,medical_history,payload_hash,created_at) SELECT ?,id,version,?,?,?,?,?,? FROM family_health_records WHERE ${guard} ON CONFLICT(id) DO NOTHING`).bind(revisionId,data.displayName,data.birthday,data.consent,data.medicalHistory,hash,now,recordId,owner,version,revisionId),
    db.prepare(`INSERT INTO family_health_measurements (id,revision_id,item_key,date,height_mm,weight_grams,position) SELECT ? || ':' || json_extract(value,'$.key'),?,json_extract(value,'$.key'),json_extract(value,'$.date'),json_extract(value,'$.heightMm'),json_extract(value,'$.weightGrams'),CAST(key AS INTEGER) FROM json_each(?) WHERE EXISTS (SELECT 1 FROM family_health_records WHERE ${guard}) AND EXISTS (SELECT 1 FROM family_health_revisions WHERE id=? AND record_id=? AND payload_hash=?) ON CONFLICT(id) DO NOTHING`).bind(revisionId,revisionId,JSON.stringify(data.measurements),recordId,owner,version,revisionId,revisionId,recordId,hash),
    db.prepare(`INSERT INTO family_health_appointments (id,revision_id,item_key,title,starts_at,ends_at,status,practitioner,location,private_note,position) SELECT ? || ':' || json_extract(value,'$.key'),?,json_extract(value,'$.key'),json_extract(value,'$.title'),json_extract(value,'$.startsAt'),json_extract(value,'$.endsAt'),json_extract(value,'$.status'),json_extract(value,'$.practitioner'),json_extract(value,'$.location'),json_extract(value,'$.privateNote'),CAST(key AS INTEGER) FROM json_each(?) WHERE EXISTS (SELECT 1 FROM family_health_records WHERE ${guard}) AND EXISTS (SELECT 1 FROM family_health_revisions WHERE id=? AND record_id=? AND payload_hash=?) ON CONFLICT(id) DO NOTHING`).bind(revisionId,revisionId,JSON.stringify(data.appointments),recordId,owner,version,revisionId,revisionId,recordId,hash),
  ]);
  const saved=await db.prepare("SELECT * FROM family_health_revisions WHERE id=?").bind(revisionId).first<Revision>();
  if(!saved||saved.payload_hash!==hash)throw new HealthError("另一台设备已更新此人的档案，没有覆盖。请保留输入并对照最新保存记录。",409);
  return revisionData(db,data.member,saved);
}
// Only this minimal projection crosses into the owner-authenticated JR calendar.
// No medical history, birthday, measurements or private notes leave Health.
export async function getHealthCalendar(db:D1Database,owner:string,month:string){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw new HealthError("月份无效");
  const start=month+"-01",endDate=new Date(start+"T00:00:00Z");endDate.setUTCMonth(endDate.getUTCMonth()+1);const end=endDate.toISOString().slice(0,10);
  const rows=await db.prepare(`SELECT h.member,r.display_name,r.created_at,a.item_key,a.title,a.starts_at,a.ends_at,a.status,a.practitioner,a.location FROM family_health_records h JOIN family_health_revisions r ON r.id=h.revision_id JOIN family_health_appointments a ON a.revision_id=r.id WHERE h.owner_email=? AND r.consent IN ('self','granted','guardian') AND (a.starts_at IS NULL OR (substr(a.starts_at,1,10)<? AND substr(coalesce(a.ends_at,a.starts_at),1,10)>=?)) ORDER BY a.starts_at,h.member,a.item_key LIMIT 501`).bind(owner,end,start).all<{member:HealthMember;display_name:string;created_at:string;item_key:string;title:string;starts_at:string|null;ends_at:string|null;status:HealthAppointment["status"];practitioner:string;location:string}>();
  const statuses={planned:"new",booked:"todo",completed:"done",cancelled:"ignored"};
  return {truncated:rows.results.length>500,items:rows.results.slice(0,500).map(a=>({id:`health:${a.member}:${a.item_key}`,title:`${a.display_name} · ${a.title}`,body:"",next_step:[a.practitioner&&`医生 / 机构：${a.practitioner}`,a.location&&`地点：${a.location}`].filter(Boolean).join("\n"),due_at:a.starts_at,end_at:a.ends_at,status:statuses[a.status],kind:"appointment",provider:"health",source_label:"健康预约",updated_at:a.created_at,last_synced_at:null,source_enabled:1,source_status:"connected",health_member:a.member,health_appointment:a.item_key,health_status:a.status}))};
}
