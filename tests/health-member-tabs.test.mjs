import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const source=readFileSync(new URL('../app/family-health.tsx',import.meta.url),'utf8')
 .replace('"react"',JSON.stringify(import.meta.resolve('react')))
 .replace('"../lib/atelier-motion"',JSON.stringify(new URL('../lib/atelier-motion.ts',import.meta.url).href))
 .replace('"../lib/family-health"',JSON.stringify(new URL('../lib/family-health.ts',import.meta.url).href));
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText.replaceAll('"react/jsx-runtime"',JSON.stringify(import.meta.resolve('react/jsx-runtime')));
const {HealthMemberTabs}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const names={alex_mum:'测试新姓名',baby:'宝宝新名字'};
const render=props=>renderToStaticMarkup(createElement(HealthMemberTabs,{member:'taylor',names,busy:false,onChoose:()=>{},...props}));

test('unselected members retain saved names; loading and re-entry do not revert to defaults',()=>{
 for(const member of ['taylor','alex','baby','alex_mum']){const html=render({member});assert.match(html,/<strong>测试新姓名<\/strong>/);assert.match(html,/<strong>宝宝新名字<\/strong>/);assert.doesNotMatch(html,/<strong>Alex 妈妈<\/strong>|<strong>宝宝<\/strong>/);assert.match(html,/<small>Alex 母亲<\/small>/);}
 const html=render({member:'taylor',draftName:'Taylor 新称呼'});assert.match(html,/<strong>Taylor 新称呼<\/strong>/);assert.match(html,/<strong>测试新姓名<\/strong>/);
});
test('draft or historical names preview only on selected member and do not overwrite saved names',()=>{
 assert.match(render({member:'alex_mum',draftName:'未保存草稿'}),/<strong>未保存草稿<\/strong>/);
 assert.match(render({member:'taylor'}),/<strong>测试新姓名<\/strong>/);
 assert.match(render({member:'alex_mum',draftName:'  '}),/<strong>测试新姓名<\/strong>/);
 assert.match(render({names:{}}),/<strong>Alex 妈妈<\/strong>/);
 assert.equal((render({busy:true}).match(/disabled=""/g)||[]).length,6);
});
