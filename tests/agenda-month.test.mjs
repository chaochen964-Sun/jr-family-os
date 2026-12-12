import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {calendarIcons} from '../lib/calendar-icons.ts';
const activityVase=JSON.stringify(new URL('../lib/activity-vase.ts',import.meta.url).href);
const compile=source=>'data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replaceAll('"react/jsx-runtime"',JSON.stringify(import.meta.resolve('react/jsx-runtime')))).toString('base64');
const vaseModule=compile(readFileSync(new URL('../app/activity-vase.tsx',import.meta.url),'utf8').replace("'../lib/activity-vase'",activityVase));
const source=readFileSync(new URL('../app/agenda-month.tsx',import.meta.url),'utf8').replace('"../lib/agenda"',JSON.stringify(new URL('../lib/agenda.ts',import.meta.url).href)).replace('"../lib/calendar-icons"',JSON.stringify(new URL('../lib/calendar-icons.ts',import.meta.url).href)).replace('"../lib/activity-vase"',activityVase).replace('"./activity-vase"',JSON.stringify(vaseModule));
const {AgendaMonth}=await import(compile(source));
const {ActivityVasePanel}=await import(vaseModule);
const item={id:'demo',title:'Long fictional appointment',body:'',next_step:'',due_at:'2026-09-11',end_at:null,status:'todo',provider:'manual',kind:'task',source_enabled:1,source_status:'connected'};
const render=(props={})=>renderToStaticMarkup(createElement(AgendaMonth,{month:'2026-09',day:'2026-09-11',today:'2026-09-11',items:[],loading:false,onSelect:()=>{},...props}));
test('compact month has one selectable button per date, correct leap month and today',()=>{
 const html=render();assert.equal((html.match(/<button/g)||[]).length,30);assert.equal((html.match(/aria-pressed="true"/g)||[]).length,1);assert.match(html,/aria-current="date"/);
 assert.equal((render({month:'2028-02'}).match(/<button/g)||[]).length,29);
});
test('busy date caps previews at two but counts all records',()=>{
 const html=render({items:Array.from({length:8},(_,i)=>({...item,id:String(i)}))});
 assert.equal((html.match(/class="agenda-preview plan"/g)||[]).length,2);assert.match(html,/还有 6 项/);assert.match(html,/8 项安排，0 条短租来源记录/);
});
test('rental boundaries are preserved in monthly counts',()=>{
 const html=render({items:[{...item,provider:'airbnb_ical',kind:'reservation',due_at:'2026-09-10',end_at:'2026-09-12',source_label:'Demo stay'}]});
 assert.match(html,/2026-09-11，今天，0 项安排，0 条短租来源记录/);
 assert.match(html,/2026-09-12，0 项安排，1 条短租来源记录/);
});
test('symbols are date-scoped, accessible and separate from event counts',()=>{
 const meanings=calendarIcons.map(icon=>({...icon,version:0}));
 const placements=calendarIcons.map(icon=>({day:'2026-09-17',iconKey:icon.key}));
 const html=render({iconMeanings:meanings,iconDays:placements});
 assert.equal((html.match(/<button/g)||[]).length,30);
 assert.equal((html.match(/<img /g)||[]).length,11);
 assert.match(html,/2026-09-17，0 项安排，0 条短租来源记录，图标：家庭纪念日、推红盖垃圾桶、向日葵、土豆、麦穗、星夜漩涡、白梅花枝、白班、夜班、IPH 班、培训/);
 assert.match(html,/src="\/calendar-icons\/plum-branch.png"/);
 assert.doesNotMatch(html,/src="\/calendar-icons\/cypress.png"/);
 assert.match(html,/src="\/calendar-icons\/starry-swirl.png"/);
 assert.doesNotMatch(html,/src="\/calendar-icons\/iris.png"/);
 assert.match(html,/src="\/jr-ring-logo.png"/);
 assert.match(html,/src="\/calendar-icons\/day-shift-full.svg"/);
 assert.match(html,/src="\/calendar-icons\/night-shift-full.svg"/);
 assert.match(html,/src="\/calendar-icons\/iph-shift-single.svg"/);
 assert.match(html,/src="\/calendar-icons\/training-full.svg"/);
 assert.match(html,/class="agenda-symbol-more">\+9/);
 assert.doesNotMatch(html,/class="agenda-count"/);
 const renamed=render({iconMeanings:meanings.map(icon=>({...icon,label:icon.key==='jr-ring'?'周年纪念':icon.label})),iconDays:placements});
 assert.match(renamed,/图标：周年纪念/);
 assert.doesNotMatch(render({month:'2026-10',iconMeanings:meanings,iconDays:placements}),/<img /);
});
test('vases are shown only on manually selected dates, without raising event counts',()=>{
 const months=['2026-12','2027-01','2027-02'];
 for(const month of months) assert.doesNotMatch(render({month}),/agenda-activity-vase/);
 const vaseMarks=[
   {day:'2026-12-09',iconKey:'activity-vase'},
   {day:'2026-12-09',iconKey:'activity-reading'},
   {day:'2026-12-09',iconKey:'activity-family'},
   {day:'2026-12-11',iconKey:'activity-vase'},
 ];
 const december=render({month:'2026-12',vaseMarks});
 assert.equal(december.match(/class="agenda-activity-vase"/g)?.length,2);
 assert.match(december,/2026-12-09，0 项安排，0 条短租来源记录，花瓶打卡：阅读、亲子活动/);
 assert.match(december,/2026-12-10，0 项安排，0 条短租来源记录，查看当天详情/);
 assert.match(december,/2026-12-11，0 项安排，0 条短租来源记录，花瓶打卡：空花瓶/);
 assert.doesNotMatch(december,/class="agenda-count"/);
 assert.equal(december.match(/<button/g)?.length,31);
 const icons={vaseMarks,ready:true};
 const panel=day=>renderToStaticMarkup(createElement(ActivityVasePanel,{day,icons}));
 const filled=panel('2026-12-09');
 assert.match(filled,/已放 2 \/ 4 朵/);
 for (const label of ['遛狗（棕花）','运动（绿花）','阅读（蓝花）','亲子活动（黄花）']) assert.ok(filled.includes(label));
 assert.equal(filled.match(/aria-pressed="true"/g)?.length,2);
 assert.doesNotMatch(filled,/收起空花瓶/);
 assert.match(panel('2026-12-11'),/收起空花瓶/);
 assert.match(panel('2026-12-10'),/放花瓶/);
 assert.doesNotMatch(panel('2026-12-10'),/activity-vase-choices/);
 assert.match(panel('2027-03-04'),/放花瓶/);
});
