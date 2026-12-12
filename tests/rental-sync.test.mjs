import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {rentalSyncSummary} from '../lib/rental-sync.ts';

const sources=Array.from({length:10},(_,i)=>({id:'source-'+i,provider:i<4?'airbnb_ical':i<8?'booking_ical':'vrbo_ical',label:'Room '+i,status:i===8?'error':'connected',detail:i===8?'平台返回 HTTP 403':'' ,last_synced_at:'2026-09-10T00:00:00Z',enabled:i===9?0:1}));
const results=sources.filter(s=>s.enabled).map(s=>({id:s.id,label:s.label,ok:s.id!=='source-8'}));
let componentSource=readFileSync(new URL('../app/rental-calendar-panel.tsx',import.meta.url),'utf8').replace('"../lib/rental-sync"',JSON.stringify(new URL('../lib/rental-sync.ts',import.meta.url).href));
const compiled=ts.transpileModule(componentSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText.replaceAll('"react/jsx-runtime"',JSON.stringify(import.meta.resolve('react/jsx-runtime')));
const {RentalCalendarPanel}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const render=props=>renderToStaticMarkup(createElement(RentalCalendarPanel,{sources,loading:false,busy:false,result:null,onSync:()=>{},...props}));
test('ten calendars render one update button and no individual input boxes; details stay folded',()=>{
 const html=render({});assert.equal((html.match(/<button/g)||[]).length,1);assert.equal((html.match(/<li>/g)||[]).length,10);assert.match(html,/一键更新短租日历/);assert.match(html,/已保存 10 个链接 · 已启用 9 个/);assert.doesNotMatch(html,/<input|<details[^>]*open/);assert.match(html,/最近成功/);assert.match(html,/平台返回 HTTP 403/);
 const operations=readFileSync(new URL('../app/operations-panel.tsx',import.meta.url),'utf8');assert.equal((operations.match(/type="file"/g)||[]).length,1);assert.doesNotMatch(operations,/重试此日历|同步所有房态日历/);assert.match(operations,/日历设置（通常无需打开）/);
});
test('partial, empty, all-paused and all-failed updates report truthfully',()=>{
 assert.deepEqual(rentalSyncSummary(results,sources),{success:8,failed:1,paused:1,message:'本次更新：8 个成功，1 个失败。失败来源保留上次记录。 已跳过 1 个暂停链接。'});
 let html=render({result:results});assert.match(html,/8 个成功，1 个失败/);assert.match(html,/role="alert"/);assert.match(html,/跳过 1 个暂停链接/);
 html=render({result:results.map(r=>({...r,ok:false}))});assert.match(html,/0 个成功，9 个失败/);
 const paused=sources.map(s=>({...s,enabled:0}));html=render({sources:paused,result:[]});assert.match(html,/没有读取任何链接/);assert.match(html,/跳过 10 个暂停链接/);assert.match(html,/<button[^>]*disabled/);assert.doesNotMatch(html,/更新成功|本次读取成功/);
 html=render({sources:[],result:[]});assert.match(html,/尚未保存日历链接/);assert.doesNotMatch(html,/更新成功/);
 assert.match(render({busy:true}),/正在更新，请稍候/);html=render({disabled:true});assert.match(html,/<button[^>]*disabled/);assert.doesNotMatch(html,/正在更新/);
 html=render({error:'本次结果未完整返回，已保存记录仍保留。'});assert.match(html,/role="alert"/);assert.doesNotMatch(html,/本次更新：/);
});

test('inbox omits redundant source-status cards but preserves notes, tasks and rental controls',()=>{
 const source=readFileSync(new URL('../app/operations-panel.tsx',import.meta.url),'utf8');
 assert.doesNotMatch(source,/ops-source-list|短信与邮件连接状态|暂停接入|恢复接入/);
 for(const retained of ['<NotesPanel','<RentalCalendarPanel','<RecordCard','id="new-task"','id="ops-task-list"','setSources(v.sources)','暂停所选来源','尚未开启后台定时同步'])assert.ok(source.includes(retained),retained);
});

test('one request updates only the owner’s enabled sources, preserves notes and old failed records, never exposes links',async()=>{
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('../drizzle/0012_operation_deletions.sql',import.meta.url),'utf8'));for(const name of ['0005_lethal_mystique.sql','0009_safe_barracuda.sql'])sqlite.exec(readFileSync(new URL('../drizzle/'+name,import.meta.url),'utf8'));
 function prepare(sql){let values=[];return {bind(...v){values=v;return this;},async first(){return sqlite.prepare(sql).get(...values)||null;},async all(){return {results:sqlite.prepare(sql).all(...values)};},async run(){return {meta:{changes:sqlite.prepare(sql).run(...values).changes}};}};}
 const owner='owner@example.com',originalFetch=globalThis.fetch;
 globalThis.__rentalEnv={OPS_OWNER_EMAIL:owner,OPS_SYNC_TOKEN:'test-key',DB:{prepare,batch:async list=>Promise.all(list.map(s=>s.run()))}};globalThis.__rentalUser={email:owner};
 let source=readFileSync(new URL('../app/api/operations/route.ts',import.meta.url),'utf8').replace('import { env } from "cloudflare:workers";','const env=globalThis.__rentalEnv;').replace('import { getChatGPTUser } from "../../chatgpt-auth";','const getChatGPTUser=async()=>globalThis.__rentalUser;');for(const lib of ['operations','sync-rental-calendars.ts','family-health'])source=source.replace(JSON.stringify('../../../lib/'+lib),JSON.stringify(new URL('../lib/'+(lib.endsWith('.ts')?lib:lib+'.ts'),import.meta.url).href));
 const api=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText).toString('base64'));
 const post=(payload={action:'sync_calendars'},headers={})=>api.POST(new Request('https://test.example/api/operations',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://test.example',...headers},body:JSON.stringify(payload)}));
 const ics='BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:shared-uid\r\nDTSTART;VALUE=DATE:20260902\r\nDTEND;VALUE=DATE:20260909\r\nSUMMARY:Reserved\r\nEND:VEVENT\r\nEND:VCALENDAR';
 const sourceUrls=new Map();
 try{
  const insert=sqlite.prepare("INSERT INTO ops_sources (id,owner_email,provider,label,feed_url,status,detail,last_synced_at,enabled) VALUES (?,?,?,?,?,'connected','','2026-09-01T00:00:00Z',?)");
  for(const s of sources){const url=s.provider==='airbnb_ical'?`https://www.airbnb.com/calendar/ical/${s.id}.ics?s=SECRET_FEED`:s.provider==='booking_ical'?`https://ical.booking.com/v1/export?t=SECRET_FEED_${s.id}`:`https://www.vrbo.com/icalendar/${s.id==='source-8'?'aaaa':'bbbb'}.ics?s=SECRET_FEED`;sourceUrls.set(url,s.id);insert.run(s.id,owner,s.provider,s.label,url,s.enabled);sqlite.prepare("INSERT INTO ops_items (id,source_id,owner_email,external_id,title,body,occurred_at,kind,status,next_step,due_at,end_at,updated_at) VALUES (?,?,?,'shared-uid','Reserved','','2026-09-01','reservation','week','清洁负责人 Sam / 小甲','2026-09-01','2026-09-08','2026-09-01T00:00:00Z')").run('item-'+s.id,s.id,owner);}
  insert.run('other-source','other@example.com','booking_ical','Other','https://ical.booking.com/v1/export?t=OTHER_OWNER_SECRET',1);
  let fetched=[];globalThis.fetch=async url=>{fetched.push(url);return sourceUrls.get(url)==='source-8'?new Response('forbidden',{status:403}):new Response(ics);};
  let response=await post(),body=await response.json();assert.equal(response.status,200);assert.equal(body.ok,false);assert.equal(body.results.length,9);assert.equal(body.results.filter(r=>r.ok).length,8);assert.equal(body.results.find(r=>!r.ok).code,'HTTP_403');assert.equal(fetched.length,9);assert.ok(fetched.every(url=>sourceUrls.get(url)!=='source-9'));assert.doesNotMatch(JSON.stringify(body),/SECRET_FEED|OTHER_OWNER_SECRET|feed_url/);
  let rows=sqlite.prepare('SELECT * FROM ops_items').all();assert.equal(rows.length,10);for(const row of rows){assert.equal(row.next_step,'清洁负责人 Sam / 小甲');assert.equal(row.due_at,['source-8','source-9'].includes(row.source_id)?'2026-09-01':'2026-09-02');}
  assert.equal(sqlite.prepare("SELECT last_synced_at FROM ops_sources WHERE id='source-8'").get().last_synced_at,'2026-09-01T00:00:00Z');
  await post();assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_items').get().n,10);
  for(const query of ['','?month=2026-09']){response=await api.GET(new Request('https://test.example/api/operations'+query));assert.equal(response.status,200);const view=await response.json();assert.doesNotMatch(JSON.stringify(view),/SECRET_FEED|OTHER_OWNER_SECRET|feed_url/);if(query){assert.equal(view.calendarSources.length,10);assert.equal(view.calendarSources.filter(s=>s.enabled).length,9);}}
  const status=await (await post({action:'sync_status'})).json();assert.doesNotMatch(JSON.stringify(status),/SECRET_FEED|OTHER_OWNER_SECRET|feed_url/);
  const before=sqlite.prepare('SELECT * FROM ops_items ORDER BY id').all(),dates=sqlite.prepare('SELECT id,last_synced_at FROM ops_sources ORDER BY id').all();fetched=[];globalThis.fetch=async url=>{fetched.push(url);return new Response('unavailable',{status:503});};body=await (await post()).json();assert.equal(body.results.filter(r=>!r.ok).length,9);assert.deepEqual(sqlite.prepare('SELECT * FROM ops_items ORDER BY id').all(),before);assert.deepEqual(sqlite.prepare('SELECT id,last_synced_at FROM ops_sources ORDER BY id').all(),dates);
  globalThis.__rentalUser={email:'other@example.com'};assert.equal((await post()).status,401);globalThis.__rentalUser=null;assert.equal((await post()).status,401);globalThis.__rentalUser={email:owner};assert.equal((await post({action:'sync_calendars'},{Origin:'https://evil.example'})).status,401);
  sqlite.prepare('UPDATE ops_sources SET enabled=0 WHERE owner_email=?').run(owner);fetched=[];body=await (await post()).json();assert.deepEqual(body.results,[]);assert.equal(fetched.length,0);assert.deepEqual(sqlite.prepare('SELECT * FROM ops_items ORDER BY id').all(),before);
 }finally{globalThis.fetch=originalFetch;sqlite.close();delete globalThis.__rentalEnv;delete globalThis.__rentalUser;}
});
