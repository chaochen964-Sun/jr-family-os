import {validateFeed,type Provider} from './operations.ts';
export class CalendarReadError extends Error {
  code:string;
  constructor(code:string,message:string){super(message);this.code=code;}
}
export async function readCalendar(url:string,provider:Provider,fetcher:typeof fetch=fetch):Promise<string>{
  let current=validateFeed(url,provider);
  for(let hop=0;hop<4;hop++){
    let response:Response;
    try{response=await fetcher(current,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Accept:'text/calendar, text/plain;q=0.9',...(provider==='vrbo_ical'?{'User-Agent':'JR-Family-OS/1.0 (calendar sync)'}:{})}});}catch{throw new CalendarReadError('NETWORK','服务器无法读取平台日历；可由电脑端同步，或稍后重试。');}
    if(response.status>=300&&response.status<400){
      const location=response.headers.get('location');await response.body?.cancel();
      if(!location)throw new CalendarReadError('REDIRECT','平台返回了不完整的日历跳转。');
      try{current=validateFeed(new URL(location,current).href,provider);}catch{throw new CalendarReadError('REDIRECT_BLOCKED','平台跳转到非日历地址，请重新导出链接。');}
      continue;
    }
    if(!response.ok){await response.body?.cancel();throw new CalendarReadError('HTTP_'+response.status,`平台返回 HTTP ${response.status}；保留上次记录，请重试或使用电脑端同步。`);}
    if(!response.body)throw new CalendarReadError('EMPTY','平台没有返回日历内容。');
    const reader=response.body.getReader(),decoder=new TextDecoder();let size=0,raw='';
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>750000){await reader.cancel();throw new CalendarReadError('TOO_LARGE','日历超过大小限制，请缩小导出范围。');}raw+=decoder.decode(value,{stream:true});}}catch(e){if(e instanceof CalendarReadError)throw e;throw new CalendarReadError('NETWORK','日历下载中断，请重试。');}
    raw+=decoder.decode();
    if(!raw.includes('BEGIN:VCALENDAR'))throw new CalendarReadError('NOT_CALENDAR','链接返回了网页而非日历，请使用官方导出链接。');
    return raw;
  }
  throw new CalendarReadError('REDIRECT_LIMIT','平台日历跳转次数过多，请重新导出链接。');
}
