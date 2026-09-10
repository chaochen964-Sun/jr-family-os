/** Local read-only Messages bridge. No message sending, no credentials in source. */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const SITE=process.env.FAMILY_OS_SITE_URL;
if(!SITE)throw new Error('Set FAMILY_OS_SITE_URL to your own site');
async function post(data){
  const credentials=JSON.parse(readFileSync(resolve(root,'work/sync-config.json'),'utf8'));
  if(!credentials.gatewayToken||!credentials.syncKey)throw new Error('Missing local sync credentials');
  const r=await fetch(SITE+'/api/operations',{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),headers:{'Content-Type':'application/json','OAI-Sites-Authorization':'Bearer '+credentials.gatewayToken,'x-jr-sync-key':credentials.syncKey},body:JSON.stringify(data)});
  if(!r.ok)throw new Error('Sync failed with HTTP '+r.status);
  return r.json();
}
if(process.argv.includes('--file')){
  const path=process.argv[process.argv.indexOf('--file')+1];
  const payload=JSON.parse(readFileSync(path,'utf8'));console.log(JSON.stringify(await post(payload)));process.exit(0);
}
if(process.argv.includes('--calendars')){console.log(JSON.stringify(await post({action:'sync_calendars'})));process.exit(0);}
if(process.argv.includes('--status')){console.log(JSON.stringify(await post({action:'sync_status'})));process.exit(0);}
const messagesPath=process.env.FAMILY_OS_MESSAGES_DB;
if(!messagesPath)throw new Error('Set FAMILY_OS_MESSAGES_DB only when explicitly importing your own messages');
const db=new DatabaseSync(messagesPath,{readOnly:true});
const since=(Date.now()/1000-978307200-30*86400)*1e9;
const rows=db.prepare(`SELECT m.guid,m.text,m.is_from_me,CAST(m.date AS REAL) AS date,m.cache_has_attachments,h.id AS address
  FROM message m LEFT JOIN handle h ON h.ROWID=m.handle_id
  WHERE m.date>? AND m.is_system_message=0 AND m.is_spam=0 AND m.associated_message_type=0 AND coalesce(m.date_retracted,0)=0 ORDER BY m.date DESC LIMIT 500`).all(since);
db.close();
let unreadable=0,filtered=0;
const items=[];
for(const r of rows){
  const content=r.text?.trim();
  if(!content){unreadable++;continue;}
  if(/(?:verification|one.time|security|authentication|sign.in|login|验证码|动态密码|校验码|一次性密码).*?\d{4,8}|\d{4,8}.*?(?:verification|one.time|security code|验证码)/is.test(content)){filtered++;continue;}
  const occurredAt=new Date(Number(r.date)/1e6+978307200000).toISOString();
  items.push({externalId:r.guid,title:(r.is_from_me?'我 → ':'收到 · ')+(r.address||'未知联系人'),body:content.slice(0,11000)+(r.cache_has_attachments?'\n[原消息含附件，未导入附件]':''),occurredAt,kind:r.is_from_me?'outgoing':'message',nextStep:''});
}
const detail=`最近30天最多500条；本次读取${rows.length}条，导入文本${items.length}条，${unreadable}条无可读取文本，过滤验证码${filtered}条。无文本和附件请回“信息”查看。`;
if(process.argv.includes('--check')){console.log(JSON.stringify({read:rows.length,importable:items.length,unreadable,filtered}));process.exit(0);}
console.log(JSON.stringify(await post({action:'ingest',provider:'apple_messages',label:'Mac 短信 / iMessage',detail,items})));
