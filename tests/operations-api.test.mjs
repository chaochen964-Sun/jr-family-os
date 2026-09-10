import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';

test('operations: authorization, persistence, deduplication and pause', async () => {
  const sqlite=new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../drizzle/0005_lethal_mystique.sql',import.meta.url),'utf8'));
  sqlite.exec(readFileSync(new URL('../drizzle/0009_safe_barracuda.sql',import.meta.url),'utf8'));
  function prepare(sql){let values=[];return {
    bind(...args){values=args;return this;},
    async run(){const r=sqlite.prepare(sql).run(...values);return {meta:{changes:r.changes}};},
    async first(){return sqlite.prepare(sql).get(...values)||null;},
    async all(){return {results:sqlite.prepare(sql).all(...values)};},
  };}
  globalThis.__opsTestEnv={OPS_OWNER_EMAIL:'owner@example.com',OPS_SYNC_TOKEN:'test-key',DB:{prepare,batch:async statements=>Promise.all(statements.map(s=>s.run()))}};
  globalThis.__opsTestUser=null;
  let source=readFileSync(new URL('../app/api/operations/route.ts',import.meta.url),'utf8');
  source=source.replace('import { env } from "cloudflare:workers";','const env = globalThis.__opsTestEnv;')
    .replace('import { getChatGPTUser } from "../../chatgpt-auth";','const getChatGPTUser=async()=>globalThis.__opsTestUser;')
    .replace('"../../../lib/operations"',JSON.stringify(new URL('../lib/operations.ts',import.meta.url).href))
    .replace('"../../../lib/calendar-fetch"',JSON.stringify(new URL('../lib/calendar-fetch.ts',import.meta.url).href))
    .replace('"../../../lib/family-health"',JSON.stringify(new URL('../lib/family-health.ts',import.meta.url).href));
  const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
  const api=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
  const request=(payload,headers={})=>new Request('https://test.example/api/operations',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(payload)});
  const get=()=>api.GET(new Request('https://test.example/api/operations'));
  assert.equal((await get()).status,401);
  globalThis.__opsTestUser={email:'other@example.com'};
  assert.equal((await get()).status,401);
  globalThis.__opsTestUser={email:'owner@example.com'};
  const task={action:'create_item',title:'Call cleaner',nextStep:'Confirm date',status:'todo',dueAt:'2026-09-21'};
  assert.equal((await api.POST(request(task))).status,401);
  assert.equal((await api.POST(request(task,{Origin:'https://evil.example'}))).status,401);
  assert.equal((await api.POST(request(task,{Origin:'https://test.example'}))).status,200);
  let data=await (await get()).json();
  const manualId=data.items[0].id;
  const single=await api.GET(new Request('https://test.example/api/operations?item='+encodeURIComponent(manualId)));
  assert.equal(single.status,200);assert.equal((await single.json()).item.id,manualId);
  assert.equal((await api.GET(new Request('https://test.example/api/operations?item=missing'))).status,404);
  const agendaPayload={action:'save_agenda',id:manualId,title:'Arrange cleaner',body:'示例门店, proposed',nextStep:'Alex to confirm',dueAt:'2026-09-21T09:00:00+10:00',endAt:'2026-09-21T10:00:00+10:00',status:'new'};
  assert.equal((await api.POST(request(agendaPayload))).status,401);
  assert.equal((await api.POST(request(agendaPayload,{Origin:'https://test.example'}))).status,200);
  assert.equal((await api.POST(request({...agendaPayload,endAt:'2026-09-20T10:00:00+10:00'},{Origin:'https://test.example'}))).status,400);
  const monthData=await (await api.GET(new Request('https://test.example/api/operations?month=2026-09'))).json();
  assert.equal(monthData.items[0].next_step,'Alex to confirm');
  assert.equal((await api.GET(new Request('https://test.example/api/operations?month=2026-99'))).status,400);
  await api.POST(request({...agendaPayload,title:'Call cleaner',status:'todo',dueAt:'2026-09-21',endAt:null},{Origin:'https://test.example'}));
  assert.equal(data.items[0].status,'todo');
  assert.equal(data.items[0].due_at,'2026-09-21');
  assert.equal(Object.hasOwn(data.sources[0],'feed_url'),false);
  globalThis.__opsTestUser=null;
  const ingest={action:'ingest',provider:'apple_messages',label:'Test messages',items:[{externalId:'message-1',title:'Plumber',body:'Please confirm',occurredAt:'2026-09-05T03:00:00Z',kind:'message'}]};
  assert.equal((await api.POST(request(ingest,{'x-jr-sync-key':'wrong'}))).status,401);
  assert.equal((await api.POST(request(ingest,{'x-jr-sync-key':'test-key'}))).status,200);
  assert.equal((await api.POST(request(task,{'x-jr-sync-key':'test-key'}))).status,401);
  globalThis.__opsTestUser={email:'owner@example.com'};
  data=await (await get()).json();
  const item=data.items.find(i=>i.external_id==='message-1');
  const update={action:'update_item',id:item.id,status:'waiting',nextStep:'Ask Alex'};
  assert.equal((await api.POST(request(update,{Origin:'https://test.example'}))).status,200);
  await api.POST(request(ingest,{'x-jr-sync-key':'test-key'}));
  data=await (await get()).json();
  assert.equal(data.items.length,2);
  assert.equal(data.items.find(i=>i.id===item.id).status,'waiting');
  assert.equal(data.items.find(i=>i.id===item.id).next_step,'Ask Alex');
  await api.POST(request({...agendaPayload,id:item.id,status:'waiting',dueAt:'2026-09-09',endAt:null,nextStep:'Morning, time not set'},{Origin:'https://test.example'}));
  await api.POST(request(ingest,{'x-jr-sync-key':'test-key'}));
  data=await (await get()).json();
  assert.equal(data.items.find(i=>i.id===item.id).due_at,'2026-09-09');
  assert.equal(data.items.find(i=>i.id===item.id).status,'waiting');
  assert.equal(data.items.find(i=>i.id===item.id).next_step,'Morning, time not set');
  ingest.items[0].body='Time changed';
  await api.POST(request(ingest,{'x-jr-sync-key':'test-key'}));
  data=await (await get()).json();
  assert.equal(data.items.find(i=>i.id===item.id).status,'new');
  const sms=data.sources.find(s=>s.provider==='apple_messages');
  globalThis.__opsTestEnv.OPS_IGNORED_OUTGOING_NUMBERS='+61400000001';
  const outgoing={action:'ingest',provider:'apple_messages',label:'Test messages',items:[{externalId:'daily-1',title:'我 → 0400000001',body:'Day 12',occurredAt:'2026-09-05T03:00:00Z',kind:'outgoing'}]};
  await api.POST(request(outgoing,{'x-jr-sync-key':'test-key'}));
  data=await (await get()).json();
  const daily=data.items.find(i=>i.external_id==='daily-1');
  assert.equal(daily.status,'ignored');
  await api.POST(request({...update,status:'week'},{Origin:'https://test.example'}));
  const dismissal=()=>api.POST(request({action:'dismiss_sms',ids:[item.id,daily.id,data.items.find(i=>i.kind==='task').id]},{'x-jr-sync-key':'test-key'}));
  assert.equal((await (await dismissal()).json()).changed,0);
  await api.POST(request({...update,status:'todo',nextStep:'下周做'},{Origin:'https://test.example'}));
  assert.equal((await (await dismissal()).json()).changed,0);
  await api.POST(request({...update,status:'todo',nextStep:'Nothing pending'},{Origin:'https://test.example'}));
  assert.equal((await (await dismissal()).json()).changed,1);
  await api.POST(request(ingest,{'x-jr-sync-key':'test-key'}));
  data=await (await get()).json();
  assert.equal(data.items.find(i=>i.id===item.id).status,'ignored');
  assert.equal(data.items.find(i=>i.kind==='task').status,'todo');
  outgoing.items[0].externalId='daily-2';
  outgoing.items[0].body='Day 13';
  await api.POST(request(outgoing,{'x-jr-sync-key':'test-key'}));
  const review=await api.POST(request({action:'review_sms'},{'x-jr-sync-key':'test-key'}));
  const reviewed=await review.json();
  assert.equal(reviewed.hasOutgoingIgnoreRule,true);
  assert.equal(reviewed.items.find(i=>i.id===daily.id).status,'ignored');
  assert.equal(reviewed.items.filter(i=>i.status==='ignored').length,3);
  await api.POST(request({action:'toggle_source',id:sms.id,enabled:false},{Origin:'https://test.example'}));
  assert.equal((await api.POST(request(ingest,{'x-jr-sync-key':'test-key'}))).status,409);
  assert.equal((await api.POST(request({...update,id:'missing'},{Origin:'https://test.example'}))).status,404);
  assert.equal((await api.POST(request({...task,dueAt:'2026-02-30'},{Origin:'https://test.example'}))).status,400);
  const originalFetch=globalThis.fetch;
  const ics='BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:booking-1\r\nDTSTART;VALUE=DATE:20260921\r\nDTEND;VALUE=DATE:20260923\r\nSUMMARY:Reserved\r\nEND:VEVENT\r\nEND:VCALENDAR';
  try {
    globalThis.fetch=async()=>new Response(ics);
    const calendar={action:'add_calendar',provider:'booking_ical',label:'Test property',url:'https://ical.booking.com/v1/export?t=test-only'};
    const syncHeaders={'x-jr-sync-key':'test-key'};
    const saved=await (await api.POST(request(calendar,syncHeaders))).json();
    assert.equal(saved.ok,true);assert.equal(saved.count,1);
    const duplicate=await (await api.POST(request(calendar,syncHeaders))).json();
    assert.equal(duplicate.id,saved.id);assert.equal(duplicate.alreadyExists,true);
    data=await (await get()).json();
    const calendarSource=data.sources.find(s=>s.id===saved.id);
    const calendarItem=data.items.find(i=>i.source_id===saved.id);
    assert.equal(Object.hasOwn(calendarSource,'feed_url'),false);
    assert.equal(calendarItem.updated_at,calendarSource.last_synced_at);
    assert.equal((await api.POST(request({...agendaPayload,id:saved.id},{Origin:'https://test.example'}))).status,404);
    await api.POST(request({...agendaPayload,id:calendarItem.id,nextStep:'Cleaner: Alex'},{Origin:'https://test.example'}));
    data=await (await get()).json();
    const annotated=data.items.find(i=>i.id===calendarItem.id);
    assert.equal(annotated.title,calendarItem.title);
    assert.equal(annotated.due_at,calendarItem.due_at);
    assert.equal(annotated.updated_at,calendarItem.updated_at);
    assert.equal(annotated.next_step,'Cleaner: Alex');
    const imported=await api.POST(request({action:'import_calendar',id:saved.id,raw:ics},syncHeaders));
    assert.equal(imported.status,200);
    data=await (await get()).json();
    assert.equal(data.items.find(i=>i.id===calendarItem.id).next_step,'Cleaner: Alex');
    assert.equal((await api.POST(request({action:'import_calendar',id:saved.id,raw:'invalid'},syncHeaders))).status,400);
    globalThis.fetch=async()=>new Response('Forbidden',{status:403});
    const failed=await (await api.POST(request({action:'sync_calendars',id:saved.id},syncHeaders))).json();
    assert.equal(failed.ok,false);assert.equal(failed.results[0].code,'HTTP_403');
    assert.equal(JSON.stringify(failed).includes('test-only'),false);
    await api.POST(request({action:'toggle_source',id:saved.id,enabled:false},{Origin:'https://test.example'}));
    assert.equal((await api.POST(request({action:'import_calendar',id:saved.id,raw:ics},syncHeaders))).status,409);
  } finally {globalThis.fetch=originalFetch;}
  sqlite.close();
  delete globalThis.__opsTestEnv;delete globalThis.__opsTestUser;
});
