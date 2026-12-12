import test from 'node:test';
import assert from 'node:assert/strict';
import {localDay,shiftMonth,onDay,dayLabel,stale,normalizeTime,agendaStamp,shiftPreset,isRentalItem,rentalBoundary,rentalDayTitle,rentalNoteOnDay,rentalDaySort,type AgendaItem} from '../lib/agenda.ts';
import {validEventRange} from '../lib/operations.ts';
test('night shifts accept 12-hour input, roll over dates and save a valid interval',()=>{
 assert.equal(normalizeTime('07:00 pm'),'19:00');
 assert.equal(normalizeTime('7pm'),'19:00');
 assert.equal(normalizeTime('12:00 am'),'00:00');
 assert.equal(normalizeTime('07:30'),'07:30');
 assert.throws(()=>normalizeTime('19:70'));
 assert.throws(()=>normalizeTime('25:00'));
 assert.throws(()=>agendaStamp('','19:00'));
 const night=shiftPreset('GE','2026-09-30');
 assert.equal(night.endDate,'2026-10-01');
 const start=agendaStamp('2026-09-30',night.start),end=agendaStamp(night.endDate,night.end);
 assert.doesNotThrow(()=>validEventRange(start,end));
 assert.equal((Date.parse(end!)-Date.parse(start!))/3600000,12.5);
 assert.throws(()=>validEventRange(start,agendaStamp('2026-09-30','07:30')));
 const day=shiftPreset('HW','2026-09-13');assert.equal(day.endDate,'2026-09-13');assert.equal(day.end,'19:30');
 const continuation={...item,due_at:start,end_at:end,provider:'manual',kind:'task'};
 assert.equal(dayLabel(continuation,'2026-10-01'),'延续至 07:30');
 assert.equal(onDay(continuation,'2026-09-30'),true);
 assert.equal(onDay(continuation,'2026-10-01'),true);
 assert.equal(onDay({...continuation,end_at:'2026-10-01T00:00:00+10:00'},'2026-10-01'),false);
});
const item:AgendaItem={id:'reservation-a',title:'4 bedrooms Lakeview · Reserved',body:'Source record',next_step:'',status:'week',source_label:'4 bedrooms Lakeview',source_enabled:1,source_status:'connected',provider:'airbnb_ical',kind:'reservation',due_at:'2026-09-21',end_at:'2026-09-23',updated_at:'2026-09-05T01:00:00Z',last_synced_at:'2026-09-05T01:00:00Z'};
test('Brisbane dates, leap years and year navigation',()=>{
 assert.equal(localDay('2026-09-05T16:30:00Z'),'2026-09-06');
 assert.equal(shiftMonth('2026-12',1),'2027-01');
 assert.equal(shiftMonth('2026-01',-1),'2025-12');
});
test('stays appear only on arrival and departure, never on occupied middle days',()=>{
 assert.equal(onDay(item,'2026-09-20'),false);
 assert.equal(onDay(item,'2026-09-21'),true);
 assert.equal(dayLabel(item,'2026-09-21'),'入住');
 assert.equal(onDay(item,'2026-09-22'),false);
 assert.equal(onDay(item,'2026-09-23'),true);
 assert.equal(dayLabel(item,'2026-09-23'),'退租 · 不占当晚');
 assert.equal(onDay(item,'2026-09-24'),false);
 assert.equal(onDay({...item,due_at:null},'2026-09-22'),false);
 assert.equal(stale(item),false);
 assert.equal(stale({...item,updated_at:'2026-09-04T01:00:00Z'}),true);
});
test('Lakeview Sam, Sample’s Nest HW and 小甲 notes appear only on their checkout day',()=>{
 const examples=[
  {...item,due_at:'2026-09-01',end_at:'2026-09-08',next_step:'周二8/9退房 清洁负责人 Sam',expected:'Lakeview · 退租',person:'Sam'},
  {...item,title:'Samples nest #2 · Reserved',source_label:'Samples nest #2',due_at:'2026-09-05',end_at:'2026-09-12',next_step:'确认入住 退房日清洁负责人 HW',expected:'Sample’s Nest #2 · 退租',person:'HW'},
  {...item,title:"Sample's nest #1 · CLOSED - Not available",source_label:"Sample's nest #1",provider:'booking_ical',kind:'blocked',due_at:'2026-09-05',end_at:'2026-09-13',next_step:'房态来源Airbnb 9.13退租安排 小甲',expected:'Sample’s Nest #1 · 不可用结束（待核实）',person:'小甲'},
  {...item,title:'4 bedroom Lakeview · CLOSED - Not available',provider:'booking_ical',kind:'blocked',due_at:'2026-09-09',end_at:'2026-09-13',next_step:'房态来源 airbnb 退房人小甲',expected:'Lakeview · 不可用结束（待核实）',person:'小甲'},
 ];
 for(const row of examples){
  const before=JSON.stringify(row);
  assert.equal(rentalNoteOnDay(row,row.due_at),'');
  assert.equal(rentalNoteOnDay(row,'2026-09-10')!==''&&row.end_at!=='2026-09-10',false);
  assert.equal(rentalDayTitle(row,row.end_at),row.expected);
  assert.ok(rentalNoteOnDay(row,row.end_at).includes(row.person));
  for(let day=1;day<=30;day++)assert.equal(onDay(row,`2026-09-${String(day).padStart(2,'0')}`),[`2026-09-${String(day).padStart(2,'0')}`].some(d=>d===row.due_at||d===row.end_at));
  assert.equal(JSON.stringify(row),before,'presentation must not rewrite source notes or booking state');
 }
});
test('email stays use local arrival/checkout dates and do not appear among personal multi-day plans',()=>{
 const email={...item,provider:'airbnb_email',title:'Sample’s Nest #2 · Alex · 9月5–12日入住',source_label:'Airbnb 邮件',due_at:'2026-09-05T14:00:00+10:00',end_at:'2026-09-12T10:00:00+10:00'};
 assert.equal(isRentalItem(email),true);
 assert.equal(onDay(email,'2026-09-06'),false);
 assert.equal(onDay(email,'2026-09-12'),true);
 assert.equal(dayLabel(email,'2026-09-05'),'入住 · 14:00');
 assert.equal(dayLabel(email,'2026-09-12'),'退租 · 10:00 · 不占当晚');
 assert.equal(rentalDayTitle(email,'2026-09-12'),'Sample’s Nest #2 · 退租');
 assert.equal(isRentalItem({...email,kind:'notice'}),false);
});
test('blocked dates never become platform-confirmed bookings because of a status or cleaner note',()=>{
 const blocked={...item,provider:'booking_ical',kind:'blocked',next_step:'清洁负责人 Sam'};
 assert.equal(dayLabel(blocked,'2026-09-21'),'不可用开始（待核实）');
 assert.equal(dayLabel(blocked,'2026-09-23'),'不可用结束（待核实） · 不占当晚');
 assert.equal(blocked.kind,'blocked');
 for(const next_step of ['不是预订，无需退房清洁','退房日期待核实','是否退租？还未确认']){
  assert.equal(dayLabel({...blocked,next_step},'2026-09-23'),'不可用结束（待核实） · 不占当晚');
  assert.equal(rentalNoteOnDay({...blocked,next_step},'2026-09-23'),next_step);
 }
 assert.equal(onDay(blocked,'2026-09-22'),false);
 assert.equal(dayLabel({...blocked,kind:'cancelled'},'2026-09-23'),'平台已取消');
});
test('cross-month stays, same-day turnovers, missing end and midnight checkouts retain boundaries',()=>{
 const cross={...item,due_at:'2026-09-30',end_at:'2026-10-03'};
 assert.equal(onDay(cross,'2026-09-30'),true);
 assert.equal(onDay(cross,'2026-10-01'),false);
 assert.equal(onDay(cross,'2026-10-02'),false);
 assert.equal(onDay(cross,'2026-10-03'),true);
 const next={...item,id:'next',due_at:'2026-10-03',end_at:'2026-10-07'};
 assert.equal(rentalBoundary(cross,'2026-10-03'),'departure');
 assert.equal(rentalBoundary(next,'2026-10-03'),'arrival');
 assert.ok(rentalDaySort(cross,next,'2026-10-03')<0);
 assert.equal(rentalBoundary({...next,end_at:next.due_at},'2026-10-03'),'both');
 assert.equal(onDay({...next,end_at:null},'2026-10-04'),false);
 assert.equal(onDay({...cross,end_at:'2026-10-03T00:00:00+10:00'},'2026-10-03'),true);
 const ordinary={...cross,provider:'manual',kind:'task'};
 assert.equal(onDay(ordinary,'2026-10-01'),true);
});
