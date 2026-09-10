import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cleanItem,parseCalendar,validateFeed,suppressOutgoingReminder} from '../lib/operations.ts';
test('outgoing reminder rule matches one AU number, not incoming or another source',()=>{
 const rule='+61400000001';
 assert.equal(suppressOutgoingReminder('apple_messages','outgoing','我 → 0400 000 001',rule),true);
 assert.equal(suppressOutgoingReminder('apple_messages','outgoing','我 → +61 400 000 001',rule),true);
 assert.equal(suppressOutgoingReminder('apple_messages','message','收到 · 0400000001',rule),false);
 assert.equal(suppressOutgoingReminder('airbnb_email','outgoing','我 → 0400000001',rule),false);
 assert.equal(suppressOutgoingReminder('apple_messages','outgoing','我 → 0400000002',rule),false);
 assert.equal(suppressOutgoingReminder('apple_messages','outgoing','我 → abc0400000001',rule),false);
});
const feed=(summary='Reserved',extra='')=>`BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\nDTSTART;VALUE=DATE:20260905\r\nDTEND;VALUE=DATE:20260912\r\nSUMMARY:${summary}\r\n${extra}END:VEVENT\r\nEND:VCALENDAR`;
test('calendar checkout is exclusive and blocked dates are not bookings',()=>{
 const item=parseCalendar(feed(),'Home')[0];assert.equal(item.dueAt,'2026-09-05');assert.equal(item.endAt,'2026-09-12');assert.equal(item.kind,'reservation');
 assert.equal(parseCalendar(feed('Not available'),'Home')[0].kind,'blocked');
 assert.equal(parseCalendar(feed('Reserved','STATUS:CANCELLED\r\n'),'Home')[0].kind,'cancelled');
});
test('unsupported and malformed feeds fail without erasing existing records',()=>{
 for(const input of ['<html>login</html>',feed().replace('20260912','20260901'),feed().replace('20260905','20260230'),feed('Reserved','RRULE:FREQ=WEEKLY\r\n')])assert.throws(()=>parseCalendar(input,'Home'));
});
test('calendar URLs cannot fetch arbitrary hosts or credentials',()=>{
 assert.equal(validateFeed('https://www.airbnb.com/calendar/ical/123.ics?s=x','airbnb_ical'),'https://www.airbnb.com/calendar/ical/123.ics?s=x');
 for(const input of ['http://www.airbnb.com/calendar/ical/x','https://127.0.0.1/ical','https://www.airbnb.com.evil.com/calendar/ical/x','https://u:p@www.airbnb.com/calendar/ical/x','https://www.airbnb.com:444/calendar/ical/x','https://www.airbnb.com/rooms/123'])assert.throws(()=>validateFeed(input,'airbnb_ical'));
});
test('record validation rejects script URLs, invalid dates and unknown kinds',()=>{
 const v={externalId:'1',title:'Test',body:'Hello',occurredAt:'2026-09-05T05:00:00Z',kind:'message'};
 assert.equal(cleanItem(v).title,'Test');
 assert.throws(()=>cleanItem({...v,sourceUrl:'javascript:alert(1)'}));
 assert.throws(()=>cleanItem({...v,occurredAt:'bad'}));
 assert.throws(()=>cleanItem({...v,kind:'instruction'}));
});
