import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mountAtelierMotion, motionEnabled, agendaScrollBehavior, calendarTransition} from '../lib/atelier-motion.ts';

function environment(t, {preference=null, reduced=false, storageFails=false}={}) {
  const media=Object.assign(new EventTarget(),{matches:reduced}), root={dataset:{}}, painting={dataset:{}};
  const doc=Object.assign(new EventTarget(),{documentElement:root,hidden:false,querySelectorAll:()=>[]});
  const win=Object.assign(new EventTarget(),{matchMedia:()=>media});
  const values=new Map([['jr-atelier-motion',preference]]);
  let observer, state; const restore=[];
  for(const [name,value] of Object.entries({document:doc,window:win,localStorage:{getItem:key=>{if(storageFails)throw Error('denied');return values.get(key);},setItem:(key,value)=>{if(storageFails)throw Error('denied');values.set(key,value);}},IntersectionObserver:class { constructor(callback){this.callback=callback;observer=this;} observe(){} disconnect(){this.disconnected=true;} }})) {
    const previous=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
    restore.push(()=>previous?Object.defineProperty(globalThis,name,previous):delete globalThis[name]);
  }
  const control=mountAtelierMotion(painting,next=>{state=next;});t.after(()=>{control.dispose();restore.forEach(fn=>fn());});
  return {media,root,painting,doc,win,values,control,get state(){return state;},get observer(){return observer;}};
}
test('painting runs only while visible and preference permits; settings persist, clean up',t=>{
  const e=environment(t);assert.equal(e.root.dataset.jrMotion,'on');assert.equal(e.painting.dataset.moving,'false');
  e.observer.callback([{isIntersecting:true}]);assert.equal(e.painting.dataset.moving,'true');
  e.doc.hidden=true;e.doc.dispatchEvent(new Event('visibilitychange'));assert.equal(e.painting.dataset.moving,'false');
  e.doc.hidden=false;e.doc.dispatchEvent(new Event('visibilitychange'));assert.equal(e.painting.dataset.moving,'true');
  e.observer.callback([{isIntersecting:false}]);assert.equal(e.painting.dataset.moving,'false');
  e.control.toggle();assert.equal(e.values.get('jr-atelier-motion'),'off');assert.equal(motionEnabled(),false);assert.equal(agendaScrollBehavior(),'instant');
  e.control.toggle();assert.equal(e.values.get('jr-atelier-motion'),'on');assert.equal(agendaScrollBehavior(),'smooth');
  e.control.dispose();assert.equal(e.observer.disconnected,true);assert.equal(e.root.dataset.jrMotion,undefined);
  e.media.dispatchEvent(new Event('change'));assert.equal(e.root.dataset.jrMotion,undefined);
});
test('system reduced motion overrides user preference and reacts immediately',t=>{
  const e=environment(t,{reduced:true});e.observer.callback([{isIntersecting:true}]);e.control.toggle();
  assert.equal(e.state.enabled,false);assert.equal(e.painting.dataset.moving,'false');assert.equal(e.values.get('jr-atelier-motion'),null);
  e.media.matches=false;e.media.dispatchEvent(new Event('change'));assert.equal(e.painting.dataset.moving,'true');
  e.media.matches=true;assert.equal(motionEnabled(),false);e.media.dispatchEvent(new Event('change'));assert.equal(e.root.dataset.jrMotion,'off');
});
test('saved off preference, cross-tab setting, unavailable storage are safe',t=>{
  const e=environment(t,{preference:'off'});assert.equal(e.state.enabled,false);
  e.win.dispatchEvent(Object.assign(new Event('storage'),{key:'jr-atelier-motion',newValue:'on'}));assert.equal(e.state.enabled,true);
  e.win.dispatchEvent(Object.assign(new Event('storage'),{key:'unrelated',newValue:'off'}));assert.equal(e.state.enabled,true);
});
test('storage failure leaves a usable non-persistent control',t=>{
  const e=environment(t,{storageFails:true});e.control.toggle();assert.deepEqual(e.state,{enabled:false,reduced:false,saved:false});
});
test('calendar transitions cancel on interruption and never block content',t=>{
  const e=environment(t);let calls=0,cancelled=0;
  const element={animate:(frames,options)=>{calls++;assert.equal(frames.at(-1).opacity,1);assert.ok(options.duration<=200);return {cancel:()=>cancelled++};}};
  const stop=calendarTransition(element);assert.equal(calls,1);stop();assert.equal(cancelled,1);
  e.doc.querySelectorAll=()=>[{getAnimations:()=>[{cancel:()=>cancelled++}]}];
  e.control.toggle();assert.equal(cancelled,2);assert.equal(calendarTransition(element),undefined);assert.equal(calls,1);
  assert.equal(calendarTransition(null),undefined);
});
test('CSS and markup preserve static feedback, stable editors and a reduced-motion path',()=>{
  const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
  const css=read('app/atelier-motion.css'),agenda=read('app/agenda.tsx'),operations=read('app/operations-panel.tsx');
  assert.match(css,/animation-play-state: paused/);assert.match(css,/prefers-reduced-motion: reduce/);
  assert.match(css,/animation: atelier-drift 10s linear infinite alternate/);
  assert.match(css,/from \{ transform: scale\(1\.1\) translateX\(-3%\)/);
  assert.match(css,/to \{ transform: scale\(1\.2\) translateX\(3%\)/);
  assert.match(css,/mask: url\("\/jr-ring-logo.png"\)/);assert.doesNotMatch(css,/will-change|filter:|animation-delay/);
  assert.match(css,/html:not\(\[data-jr-motion="on"\]\) .content button:active/);
  assert.match(agenda,/<section ref=\{dayRef\} data-calendar-motion className="panel agenda-day">/);
  assert.match(operations,/await mutate\([\s\S]*?await onUpdate\(status\)/);
  for(const file of ['agenda','operations-panel','notes-panel','family-health'])assert.doesNotMatch(read(`app/${file}.tsx`),/behavior:\s*"smooth"/);
  for(const file of ['agenda','operations-panel','notes-panel','family-health','monthly-finance'])assert.match(read(`app/${file}.tsx`),/jr-action-feedback[^>]*role="status"/);
});
