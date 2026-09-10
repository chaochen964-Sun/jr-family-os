const SITE=process.env.FAMILY_OS_SITE_URL;
if(!SITE)throw new Error('Set FAMILY_OS_SITE_URL to your own site');
/** User-authorized calendar bridge. Links and keys live only in ignored work files. */
import {readFileSync} from 'node:fs';
import {readCalendar} from '../lib/calendar-fetch.ts';
import {parseCalendar} from '../lib/operations.ts';
const root=new URL('../',import.meta.url);
const config=JSON.parse(readFileSync(new URL('work/sync-config.json',root),'utf8'));
const path=process.argv[2];if(!path)throw new Error('Supply a local calendar source file');
const sources=JSON.parse(readFileSync(path,'utf8'));
async function post(payload){
 const r=await fetch(new URL('/api/operations',SITE),{method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),headers:{'Content-Type':'application/json','OAI-Sites-Authorization':'Bearer '+config.gatewayToken,'x-jr-sync-key':config.syncKey},body:JSON.stringify(payload)});
 if(!r.ok)throw new Error('Site request failed: '+r.status);return r.json();
}
for(const source of sources){
 try{
  const saved=source.id?{id:source.id}:await post({action:'add_calendar',provider:source.provider,label:source.label,url:source.url});
  if(!saved.id)throw new Error('Source was not saved');
  if(saved.ok&&!saved.alreadyExists&&!source.id){console.log(JSON.stringify({label:source.label,provider:source.provider,via:'website',count:saved.count}));continue;}
  const raw=await readCalendar(source.url,source.provider);parseCalendar(raw,source.label);
  const result=await post({action:'import_calendar',id:saved.id,raw});
  console.log(JSON.stringify({label:source.label,provider:source.provider,via:'computer',cloudCode:saved.code||null,...result}));
 }catch(e){console.log(JSON.stringify({label:source.label,provider:source.provider,ok:false,error:e.code||'SYNC_FAILED'}));process.exitCode=1;}
}
