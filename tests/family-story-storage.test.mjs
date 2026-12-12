import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
import {blankMemory,listMilestones} from '../lib/family-milestones.ts';
import {readStoryImage,sha256,storyKey,validateStoryManifest} from '../lib/family-story-storage.ts';
const owner='owner@example.com',token='a'.repeat(64),png=new Uint8Array([137,80,78,71,13,10,26,10,1]);
function bucket(){const files=new Map();return{files,async get(key){const f=files.get(key);return f?{...f,body:f.bytes,json:async()=>JSON.parse(new TextDecoder().decode(f.bytes))}:null;},async list({prefix,limit}){const entries=[...files].filter(([key])=>key.startsWith(prefix));return {truncated:entries.length>limit,objects:entries.slice(0,limit).map(([key,f])=>({key,...f}))};},async head(key){return files.get(key)||null;},async put(key,body,options={}){if(options.onlyIf?.etagDoesNotMatch==='*'&&files.has(key))return null;if(options.onlyIf?.etagMatches&&files.get(key)?.etag!==options.onlyIf.etagMatches)return null;const bytes=typeof body==='string'?new TextEncoder().encode(body):body,value={bytes,size:bytes.length,etag:crypto.randomUUID(),...options};files.set(key,value);return value;}};}
function database(){const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('../drizzle/0015_family_milestones.sql',import.meta.url),'utf8'));return {sqlite,db:{prepare(sql){let values=[];return{bind(...v){values=v;return this;},async first(){return sqlite.prepare(sql).get(...values)||null;},async all(){return{results:sqlite.prepare(sql).all(...values)};}};}}};}
async function bundle(){const id=crypto.randomUUID();return{manifest:{schema:1,files:[{kind:'media',name:'test.png',size:png.length,sha256:await sha256(png)}],illustrations:[{memoryId:id,kind:'portrait',src:'/api/milestone-media/test.png',width:100,height:100,alt:'Test',caption:'Test'}]},records:[{id,mutationId:crypto.randomUUID(),content:{...blankMemory(),title:'Test memory'}}]};}
async function route(path){let source=readFileSync(new URL('../app/api/'+path+'/route.ts',import.meta.url),'utf8').replace('import { env } from "cloudflare:workers";','const env=globalThis.__storyEnv;').replace(/import \{ getChatGPTUser \} from "[^"]+";/,'const getChatGPTUser=async()=>globalThis.__storyUser;');source=source.replace(/"(?:\.\.\/)+lib\/(family-milestones|family-story-storage)"/g,(_,name)=>JSON.stringify(new URL('../lib/'+name+'.ts',import.meta.url).href));return import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText).toString('base64')+'#'+crypto.randomUUID());}
const request=(method,body,headers={},query='')=>new Request('https://test.example/api/milestone-publish'+query,{method,headers:{'x-story-publish-key':token,...headers},...(body?{body:typeof body==='string'||body instanceof Uint8Array?body:JSON.stringify(body)}:{})});
test('concurrent first writes cannot replace different image bytes or active manifests',async()=>{
 const {db,sqlite}=database(),files=bucket(),b=await bundle();globalThis.__storyEnv={DB:db,FILES:files,OPS_OWNER_EMAIL:owner,MILESTONE_PUBLISH_TOKEN:token,MILESTONE_PUBLISH_EXPIRES:new Date(Date.now()+60000).toISOString()};const api=await route('milestone-publish');
 try{
  const uploaded=await Promise.all([png,new Uint8Array([...png,2])].map(bytes=>api.PUT(request('PUT',bytes,{},'?kind=media&file=test.png'))));
  assert.deepEqual(uploaded.map(r=>r.status).sort(),[200,409]);
  const stored=await files.head(storyKey(owner,'media/test.png'));b.manifest.files[0].sha256=stored.customMetadata.sha256;b.manifest.files[0].size=stored.size;
  const changed=structuredClone(b);changed.manifest.illustrations[0].caption='Different';
  const activated=await Promise.all([b,changed].map(payload=>api.POST(request('POST',payload))));assert.deepEqual(activated.map(r=>r.status).sort(),[200,409]);
  assert.equal((await listMilestones(db,owner)).length,1);
 }finally{sqlite.close();}
});
test('manifest allows only exact private media/reference paths, bounded data and unique linked records',async()=>{
 const b=await bundle();assert.equal(validateStoryManifest(b.manifest).illustrations.length,1);
 for(const patch of [{src:'https://evil.example/test.png'},{src:'/api/milestone-media/../secret.png'},{referenceSrc:'/public/photo-1.jpg'},{memoryId:'-'.repeat(36)},{width:0},{gallery:Array(41).fill(b.manifest.illustrations[0])}])assert.throws(()=>validateStoryManifest({...b.manifest,illustrations:[{...b.manifest.illustrations[0],...patch}]}));
 assert.throws(()=>validateStoryManifest({...b.manifest,files:[...b.manifest.files,...b.manifest.files]}));
});
test('image endpoints require owner sign-in even with service/import token; whitelist and no-store',async()=>{
 const b=await bundle(),files=bucket();await files.put(storyKey(owner,'manifest.json'),JSON.stringify(b.manifest));await files.put(storyKey(owner,'media/test.png'),png);
 globalThis.__storyEnv={FILES:files,OPS_OWNER_EMAIL:owner};const api=await route('milestone-media/[file]'),get=()=>api.GET(new Request('https://test.example/api/milestone-media/test.png',{headers:{'x-story-publish-key':token}}));
 globalThis.__storyUser=null;assert.equal((await get()).status,401);globalThis.__storyUser={email:'other@example.com'};assert.equal((await get()).status,401);globalThis.__storyUser={email:owner};const ok=await get();assert.equal(ok.status,200);assert.equal(ok.headers.get('cache-control'),'private, no-store');assert.equal(ok.headers.get('x-content-type-options'),'nosniff');assert.deepEqual(new Uint8Array(await ok.arrayBuffer()),png);
 await assert.rejects(readStoryImage(files,owner,'media','unlisted.png'),e=>e.status===404);await assert.rejects(readStoryImage(files,'other@example.com','media','test.png'),e=>e.status===404);
 files.get=async()=>{throw new Error('PRIVATE R2 path');};const failure=await get();assert.equal(failure.status,503);assert.doesNotMatch(await failure.text(),/PRIVATE R2/);
});
test('original photo preview requests retain owner-only authorization and private no-store responses',async()=>{
 const b=await bundle(),files=bucket(),jpeg=new Uint8Array([255,216,255,217]);
 b.manifest.files.push({kind:'reference',name:'photo-1.jpg',size:jpeg.length,sha256:await sha256(jpeg)});
 b.manifest.illustrations[0].referenceSrc='/api/milestone-reference/photo-1.jpg';
 await files.put(storyKey(owner,'manifest.json'),JSON.stringify(b.manifest));await files.put(storyKey(owner,'reference/photo-1.jpg'),jpeg);
 assert.match(readFileSync(new URL('../app/api/milestone-reference/[file]/route.ts',import.meta.url),'utf8'),/export \{ dynamic, GET \} from "\.\.\/\.\.\/milestone-media\/\[file\]\/route"/);
 globalThis.__storyEnv={FILES:files,OPS_OWNER_EMAIL:owner};const api=await route('milestone-media/[file]'),get=(file='photo-1.jpg')=>api.GET(new Request('https://test.example/api/milestone-reference/'+file));
 globalThis.__storyUser=null;assert.equal((await get()).status,401);globalThis.__storyUser={email:'other@example.com'};assert.equal((await get()).status,401);
 globalThis.__storyUser={email:owner};const ok=await get();assert.equal(ok.status,200);assert.equal(ok.headers.get('cache-control'),'private, no-store');assert.equal(ok.headers.get('content-type'),'image/jpeg');assert.deepEqual(new Uint8Array(await ok.arrayBuffer()),jpeg);
 assert.equal((await get('photo-999.jpg')).status,404);assert.equal((await get('bad.svg')).status,404);
});
test('story provisioning is expiring and narrow, immutable and idempotent; validates assets before activation',async()=>{
 const {db,sqlite}=database(),files=bucket(),b=await bundle();globalThis.__storyEnv={DB:db,FILES:files,OPS_OWNER_EMAIL:owner,MILESTONE_PUBLISH_TOKEN:token,MILESTONE_PUBLISH_EXPIRES:new Date(Date.now()+60000).toISOString()};const api=await route('milestone-publish');
 try{
  assert.equal((await api.GET(request('GET',null,{'x-story-publish-key':'bad','x-jr-sync-key':token}))).status,401);
  assert.equal((await api.GET(request('GET',null,{origin:'https://test.example'}))).status,401);
  globalThis.__storyEnv.MILESTONE_PUBLISH_EXPIRES='2000-01-01';assert.equal((await api.GET(request('GET'))).status,401);globalThis.__storyEnv.MILESTONE_PUBLISH_EXPIRES=new Date(Date.now()+60000).toISOString();
  assert.equal((await api.POST(request('POST',b))).status,409);assert.equal((await listMilestones(db,owner)).length,0);
  const put=bytes=>api.PUT(request('PUT',bytes,{},'?kind=media&file=test.png'));
  assert.equal((await put(new Uint8Array([1]))).status,400);assert.equal((await put(png)).status,200);assert.equal((await put(png)).status,200);assert.equal((await put(new Uint8Array([...png,2]))).status,409);
  assert.equal((await api.POST(request('POST',b))).status,200);assert.equal((await api.POST(request('POST',b))).status,200);assert.equal((await listMilestones(db,owner)).length,1);assert.equal((await listMilestones(db,'other@example.com')).length,0);
  assert.equal((await put(png)).status,409);assert.equal((await api.POST(request('POST',{...b,manifest:{...b.manifest,illustrations:[{...b.manifest.illustrations[0],caption:'changed'}]}}))).status,409);
  const status=await (await api.GET(request('GET'))).json();assert.deepEqual(status,{complete:true,events:1,illustrations:1,references:0,manifestSha256:await sha256(new TextEncoder().encode(JSON.stringify(validateStoryManifest(b.manifest))))});
  assert.deepEqual(sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name),['family_milestones']);
 }finally{sqlite.close();}
});

test('approved revision preserves existing IDs, preflights versions, backs up privately and relocks',async()=>{
 const {db,sqlite}=database(),files=bucket(),b=await bundle();
 globalThis.__storyEnv={DB:db,FILES:files,OPS_OWNER_EMAIL:owner,MILESTONE_PUBLISH_TOKEN:token,MILESTONE_PUBLISH_EXPIRES:new Date(Date.now()+60000).toISOString()};
 const api=await route('milestone-publish');
 try{
  await api.PUT(request('PUT',png,{},'?kind=media&file=test.png'));assert.equal((await api.POST(request('POST',b))).status,200);
  const snapshot=await (await api.GET(request('GET',null,{},'?snapshot=1'))).json();
  const next=structuredClone(b);next.manifest.illustrations[0].caption='Corrected';next.records[0]={...next.records[0],mutationId:crypto.randomUUID(),version:1,content:{...next.records[0].content,notes:'Corrected'}};next.expectedManifestSha256=snapshot.manifestSha256;
  assert.equal((await api.POST(request('POST',next))).status,409);
  globalThis.__storyEnv.MILESTONE_PUBLISH_BASE_SHA256='0'.repeat(64);assert.equal((await api.POST(request('POST',next))).status,409);
  globalThis.__storyEnv.MILESTONE_PUBLISH_BASE_SHA256=snapshot.manifestSha256;
  const stale=structuredClone(next);stale.records[0].version=0;assert.equal((await api.POST(request('POST',stale))).status,409);assert.equal((await listMilestones(db,owner))[0].version,1);
  const dropped=structuredClone(next);dropped.manifest.illustrations[0].memoryId=crypto.randomUUID();dropped.records[0].id=dropped.manifest.illustrations[0].memoryId;assert.equal((await api.POST(request('POST',dropped))).status,409);
  const put=files.put.bind(files);files.put=async(key,...args)=>{if(key.includes('/history/'))throw new Error('backup unavailable');return put(key,...args);};
  assert.equal((await api.POST(request('POST',next))).status,503);assert.equal((await listMilestones(db,owner))[0].version,1);files.put=put;
  assert.equal((await api.POST(request('POST',next))).status,200);assert.equal((await api.POST(request('POST',next))).status,200);
  const updated=(await listMilestones(db,owner))[0];assert.equal(updated.version,2);assert.equal(updated.createdAt,snapshot.records[0].createdAt);assert.equal(updated.notes,'Corrected');
  const backup=await (await files.get(storyKey(owner,'history/'+snapshot.manifestSha256+'.json'))).json();assert.equal(backup.records[0].version,1);assert.equal(backup.records[0].notes,'');
  assert.equal((await api.PUT(request('PUT',png,{},'?kind=media&file=second.png'))).status,409);
  assert.equal((await api.GET(request('GET',null,{'x-story-publish-key':'wrong'},'?snapshot=1'))).status,401);
  assert.equal((await api.GET(request('GET',null,{'sec-fetch-site':'same-origin'},'?snapshot=1'))).status,401);
  assert.deepEqual(sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name),['family_milestones']);
 }finally{sqlite.close();}
});

test('revision R2 activation failure leaves original backup and supports a deliberate retry',async()=>{
 const {db,sqlite}=database(),files=bucket(),b=await bundle();globalThis.__storyEnv={DB:db,FILES:files,OPS_OWNER_EMAIL:owner,MILESTONE_PUBLISH_TOKEN:token,MILESTONE_PUBLISH_EXPIRES:new Date(Date.now()+60000).toISOString()};const api=await route('milestone-publish');
 try{
  await api.PUT(request('PUT',png,{},'?kind=media&file=test.png'));await api.POST(request('POST',b));
  const before=await (await api.GET(request('GET',null,{},'?snapshot=1'))).json();globalThis.__storyEnv.MILESTONE_PUBLISH_BASE_SHA256=before.manifestSha256;
  const next=structuredClone(b);next.expectedManifestSha256=before.manifestSha256;next.manifest.illustrations[0].caption='Updated';next.records[0]={...next.records[0],version:1,mutationId:crypto.randomUUID(),content:{...next.records[0].content,notes:'Updated'}};
  const put=files.put.bind(files);files.put=async(key,body,options)=>options?.onlyIf?.etagMatches?null:put(key,body,options);
  assert.equal((await api.POST(request('POST',next))).status,409);assert.equal((await listMilestones(db,owner))[0].version,2);
  files.put=put;assert.equal((await api.POST(request('POST',next))).status,200);assert.equal((await listMilestones(db,owner))[0].version,2);
  const backup=await (await files.get(storyKey(owner,'history/'+before.manifestSha256+'.json'))).json();assert.equal(backup.records[0].version,1);
 }finally{sqlite.close();}
});
