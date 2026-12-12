import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
import {blankMemory,validateMemory,memoryDateLabel,memoryGroups,listMilestones,writeMilestone} from '../lib/family-milestones.ts';
import {getHealthMemberNames} from '../lib/family-health.ts';
const owner='owner@example.com', point=(precision,start='',end='',extra={})=>({precision,start,end,approximate:false,relative:'',...extra});
const content=(patch={})=>({...blankMemory(),title:'测试往事',...patch});
const input=(patch={})=>({action:'save',id:crypto.randomUUID(),mutationId:crypto.randomUUID(),version:0,content:content(),...patch});
function database(){const sqlite=new DatabaseSync(':memory:');for(const file of ['0005_lethal_mystique.sql','0009_safe_barracuda.sql','0015_family_milestones.sql'])sqlite.exec(readFileSync(new URL('../drizzle/'+file,import.meta.url),'utf8'));const db={prepare(sql){let values=[];return {bind(...v){values=v;return this;},async first(){return sqlite.prepare(sql).get(...values)||null;},async all(){return {results:sqlite.prepare(sql).all(...values)};}};}};return {db,sqlite};}
const record=(id,date,extra={})=>({...content(),id,version:1,createdAt:id,updatedAt:id,date,...extra});
test('only title is required; all precise and imprecise dates retain original precision',()=>{
 assert.equal(validateMemory(content()).date.precision,'unknown');
 for(const date of [point('unknown'),point('year','2018'),point('month','2018-05'),point('day','2024-02-29'),point('range','2018','2020'),point('range','2018-05','2020-09-23'),point('year','2023','',{approximate:true,relative:'搬家前一周'})]){
  assert.deepEqual(validateMemory(content({date})).date,date);
 }
 assert.equal(memoryDateLabel(point('year','2018','','')), '2018年');
 assert.equal(memoryDateLabel(point('year','2018','',{approximate:true})),'约2018年');
 assert.equal(memoryDateLabel(point('range','2018','2020')),'2018–2020年');
 assert.equal(memoryDateLabel(point('unknown','','',{relative:'搬家前一周'})),'时间待补 · 搬家前一周');
});
test('invalid dates, reverse ranges, invalid people, category and oversized fields rejected',()=>{
 for(const date of [point('year','2018-01-01'),point('month','2018-13'),point('day','2023-02-29'),point('day','2024-04-31'),point('range','2020','2018'),point('unknown','2018'),point('range','2018')])assert.throws(()=>validateMemory(content({date})));
 for(const patch of [{title:''},{title:'x'.repeat(161)},{notes:'x'.repeat(6001)},{members:['fake']},{members:['taylor','taylor']},{wholeFamily:true,members:['taylor']},{category:'fake'},{artwork:{kind:'memory',subjects:Array(41).fill('x'),referenceNote:''}}])assert.throws(()=>validateMemory(content(patch)));
});
test('years order in both directions; partial same-year dates stay in entry order; unknown always last',()=>{
 const items=[record('1',point('year','2023')),record('2',point('day','2023-12-31')),record('3',point('month','2023-02')),record('4',point('unknown')),record('5',point('range','2018','2020'))];
 const groups=memoryGroups(items,'newest');assert.deepEqual(groups.map(g=>g.year),['2023','2018','unknown']);assert.equal(groups[0].uncertain,true);assert.deepEqual(groups[0].items.map(i=>i.id),['1','2','3']);
 assert.deepEqual(memoryGroups(items,'oldest').map(g=>g.year),['2018','2023','unknown']);
 const precise=[record('b',point('day','2023-01-31')),record('a',point('day','2023-12-31'))];assert.equal(memoryGroups(precise,'newest')[0].items[0].id,'a');
});
test('person, all-family and case-insensitive title/notes search preserve chronology',()=>{
 const items=[record('1',point('year','2023'),{members:['taylor','alex'],title:'Town A'}),record('2',point('year','2022'),{wholeFamily:true,notes:'桃树'}),record('3',point('unknown'),{members:['morgan'],title:'桃树'})];
 assert.deepEqual(memoryGroups(items,'newest','taylor').flatMap(g=>g.items.map(i=>i.id)),['1','2']);
 assert.deepEqual(memoryGroups(items,'newest','all').flatMap(g=>g.items.map(i=>i.id)),['2']);
 assert.equal(memoryGroups(items,'newest','','town A')[0].items[0].id,'1');
 assert.equal(memoryGroups(items,'newest','','桃树').length,2);
 assert.equal(memoryGroups(items,'newest','alex','桃树').length,1);
});
test('confirmed same-year sequence reverses for newest first without inventing dates or moving unranked memories',()=>{
 const items=[record('first',point('year','2017'),{createdAt:'1'}),record('unknown',point('year','2017'),{createdAt:'2'}),record('later',point('year','2017'),{createdAt:'3'})];
 const original=JSON.stringify(items), ranks=new Map([['first',1],['later',2]]);
 assert.deepEqual(memoryGroups(items,'newest','','',ranks)[0].items.map(i=>i.id),['later','unknown','first']);
 assert.deepEqual(memoryGroups(items,'oldest','','',ranks)[0].items.map(i=>i.id),['first','unknown','later']);
 assert.deepEqual(memoryGroups(items,'newest','','',new Map([['first',NaN],['later',2]]))[0].items.map(i=>i.id),['first','unknown','later']);
 assert.equal(JSON.stringify(items),original);
 assert.ok(memoryGroups(items,'newest','','',ranks)[0].items.every(i=>i.date.precision==='year'&&i.date.start==='2017'));
});
test('empty start, persistence, owner separation, edit and soft delete do not affect health',async()=>{
 const {db,sqlite}=database();try{
  assert.deepEqual(await listMilestones(db,owner),[]);const request=input({content:content({date:point('year','2018')})}),one=(await writeMilestone(db,owner,request)).data;
  assert.equal(one.version,1);assert.equal((await listMilestones(db,owner))[0].date.start,'2018');assert.deepEqual(await listMilestones(db,'other@example.com'),[]);
  await assert.rejects(writeMilestone(db,'other@example.com',{...request,version:1,mutationId:crypto.randomUUID()}),e=>e.status===409);
  const two=(await writeMilestone(db,owner,{...request,version:1,mutationId:crypto.randomUUID(),content:content({notes:'已修改'})})).data;assert.equal(two.version,2);assert.equal((await listMilestones(db,owner))[0].notes,'已修改');
  await writeMilestone(db,owner,{action:'delete',id:one.id,version:2,mutationId:crypto.randomUUID()});assert.deepEqual(await listMilestones(db,owner),[]);assert.ok(sqlite.prepare('SELECT deleted_at FROM family_milestones').get().deleted_at);
  await assert.rejects(writeMilestone(db,owner,{...request,version:3,mutationId:crypto.randomUUID()}),e=>e.status===409);
  assert.deepEqual(await getHealthMemberNames(db,owner),{});assert.equal(sqlite.prepare('SELECT count(*) n FROM family_health_revisions').get().n,0);
 }finally{sqlite.close();}
});
test('same mutation retries including concurrent saves/deletes are idempotent; conflicts never overwrite',async()=>{
 const {db,sqlite}=database();try{
  const request=input();let results=await Promise.all([writeMilestone(db,owner,request),writeMilestone(db,owner,request)]);assert.deepEqual(results.map(r=>r.data.version),[1,1]);assert.equal((await listMilestones(db,owner)).length,1);
  results=await Promise.allSettled(['A','B'].map(title=>writeMilestone(db,owner,{...request,version:1,mutationId:crypto.randomUUID(),content:content({title})})));assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal((await listMilestones(db,owner))[0].version,2);
  const deletion={action:'delete',id:request.id,version:2,mutationId:crypto.randomUUID()};assert.deepEqual(await Promise.all([writeMilestone(db,owner,deletion),writeMilestone(db,owner,deletion)]),[{deleted:true},{deleted:true}]);assert.deepEqual(await writeMilestone(db,owner,deletion),{deleted:true});
 }finally{sqlite.close();}
});
async function apiModule(){let source=readFileSync(new URL('../app/api/milestones/route.ts',import.meta.url),'utf8').replace('import { env } from "cloudflare:workers";','const env=globalThis.__milestoneEnv;').replace('import { getChatGPTUser } from "../../chatgpt-auth";','const getChatGPTUser=async()=>globalThis.__milestoneUser;');for(const name of ['family-health','family-milestones','family-story-storage'])source=source.replace(JSON.stringify('../../../lib/'+name),JSON.stringify(new URL('../lib/'+name+'.ts',import.meta.url).href));return import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText).toString('base64')+'#'+crypto.randomUUID());}
test('API uses owner sign-in, same-origin writes, bounded payloads and redacted errors',async()=>{
 const {db,sqlite}=database();try{globalThis.__milestoneEnv={DB:db,OPS_OWNER_EMAIL:owner};globalThis.__milestoneUser=null;const api=await apiModule(),get=()=>api.GET(new Request('https://test.example/api/milestones')),post=(body,headers={})=>api.POST(new Request('https://test.example/api/milestones',{method:'POST',headers:{Origin:'https://test.example','Content-Type':'application/json',...headers},body:JSON.stringify(body)}));
 assert.equal((await get()).status,401);globalThis.__milestoneUser={email:'other@example.com'};assert.equal((await get()).status,401);globalThis.__milestoneUser={email:owner};
 assert.equal((await post(input(),{Origin:'https://evil.example'})).status,403);assert.equal((await post(input(),{'Content-Type':'text/plain'})).status,400);assert.equal((await post({notes:'x'.repeat(64001)})).status,400);assert.equal((await post(input())).status,200);
 const r=await get();assert.equal(r.headers.get('cache-control'),'no-store');assert.equal((await r.json()).items.length,1);
 globalThis.__milestoneEnv.DB={prepare(){throw new Error('PRIVATE SQL');}};const bad=await get();assert.equal(bad.status,503);assert.doesNotMatch(JSON.stringify(await bad.json()),/PRIVATE SQL/);
 }finally{sqlite.close();}
});
test('production has no personal story seeds, runtime DDL or public image storage; reduced motion supported',()=>{
 const api=readFileSync(new URL('../app/api/milestones/route.ts',import.meta.url),'utf8'),lib=readFileSync(new URL('../lib/family-milestones.ts',import.meta.url),'utf8'),ui=readFileSync(new URL('../app/family-milestones.tsx',import.meta.url),'utf8'),css=readFileSync(new URL('../app/family-milestones.css',import.meta.url),'utf8');
 assert.doesNotMatch(api+lib+ui,/Town A|Town B|PetA|PetB|CREATE TABLE|localStorage|publicBucket/);assert.doesNotMatch(ui,/<form|<input|<select|<textarea|<details|journal-tools|memory-art-space|添加往事|往事详情/);assert.match(ui,/从起点阅读/);assert.match(ui,/memoryGroups\(story\?\.items \|\| \[\], "newest", "", "", confirmedYearOrder\)/);assert.match(css,/prefers-reduced-motion:no-preference/);assert.match(css,/max-width:1100px/);assert.match(css,/max-width:720px/);
});
test('original photos stay in a closeable private in-page dialog, not a new image tab',()=>{
 const ui=readFileSync(new URL('../app/family-milestones.tsx',import.meta.url),'utf8');
 assert.doesNotMatch(ui,/target="_blank"|window\.open|history\.pushState/);
 assert.match(ui,/dialog\.showModal\(\)/);assert.match(ui,/if \(!event.currentTarget.open\) onClose\(\)/);
 assert.match(ui,/aria-label="关闭照片"/);assert.match(ui,/preventScroll: true/);
 assert.match(ui,/onError=\{\(\) => setStatus\("error"\)\}/);
 assert.equal((ui.match(/onPreview=\{setPhoto\}/g)||[]).length,3);
});
