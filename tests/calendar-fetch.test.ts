import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readCalendar} from '../lib/calendar-fetch.ts';
import {validateFeed,parseCalendar} from '../lib/operations.ts';
test('accept exact Booking and Stayz feeds, reject other hosts and paths',()=>{
 assert.equal(validateFeed('https://ical.booking.com/v1/export?t=test','booking_ical'),'https://ical.booking.com/v1/export?t=test');
 assert.equal(validateFeed('https://www.vrbo.com/icalendar/abc123.ics','vrbo_ical'),'https://www.vrbo.com/icalendar/abc123.ics');
 for(const s of ['https://ical.booking.com/v1/export','https://ical.booking.com/other?t=x','https://ical.booking.com.evil.test/v1/export?t=x'])assert.throws(()=>validateFeed(s,'booking_ical'));
 assert.throws(()=>validateFeed('https://www.vrbo.com/icalendar/abc123.ics','airbnb_ical'));
});
test('network and HTTP errors are actionable and never contain tokens',async()=>{
 const url='https://ical.booking.com/v1/export?t=secret';
 await assert.rejects(readCalendar(url,'booking_ical',async()=>new Response('',{status:403})),{code:'HTTP_403'});
 await assert.rejects(readCalendar(url,'booking_ical',async()=>{throw new Error(url);}),e=>e.code==='NETWORK'&&!e.message.includes('secret'));
 await assert.rejects(readCalendar(url,'booking_ical',async()=>new Response('Login')),{code:'NOT_CALENDAR'});
 await assert.rejects(readCalendar(url,'booking_ical',async()=>new Response('',{status:302,headers:{location:'https://evil.test/'}})),{code:'REDIRECT_BLOCKED'});
});
test('safe redirects and empty calendars work',async()=>{
 let calls=0;
 const raw=await readCalendar('https://www.airbnb.com.au/calendar/ical/test','airbnb_ical',async()=>++calls===1?new Response('',{status:302,headers:{location:'https://www.airbnb.com/calendar/ical/test'}}):new Response('BEGIN:VCALENDAR\nEND:VCALENDAR'));
 assert.equal(parseCalendar(raw,'Home').length,0);
});
test('Stayz requests identify the calendar client without changing other platforms',async()=>{
 for(const [provider,url] of [['vrbo_ical','https://www.vrbo.com/icalendar/abc123.ics'],['booking_ical','https://ical.booking.com/v1/export?t=test']] as const){
  await readCalendar(url,provider,async(_url,options)=>{
   const headers=new Headers(options?.headers);
   assert.equal(headers.get('User-Agent'),provider==='vrbo_ical'?'JR-Family-OS/1.0 (calendar sync)':null);
   return new Response('BEGIN:VCALENDAR\nEND:VCALENDAR');
  });
 }
});
test('tentative stays must not become confirmed bookings',()=>{
 const raw='BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:1\nDTSTART;VALUE=DATE:20260905\nDTEND;VALUE=DATE:20260908\nSUMMARY:Reserved\nSTATUS:TENTATIVE\nEND:VEVENT\nEND:VCALENDAR';
 assert.equal(parseCalendar(raw,'Home')[0].kind,'blocked');
});
