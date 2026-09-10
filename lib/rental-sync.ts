export type RentalCalendarSource={id:string;provider:string;label:string;status:string;detail:string;last_synced_at:string|null;enabled:number};
export type RentalSyncResult={id:string;label:string;ok:boolean;count?:number;code?:string;detail?:string};
export const rentalPlatforms:Record<string,string>={airbnb_ical:"Airbnb",booking_ical:"Booking.com",vrbo_ical:"Stayz"};
export function rentalSources(sources:RentalCalendarSource[]){return sources.filter(s=>Object.hasOwn(rentalPlatforms,s.provider));}
export function rentalSyncSummary(results:RentalSyncResult[],sources:RentalCalendarSource[]){
 const calendars=rentalSources(sources),paused=calendars.filter(s=>!s.enabled).length,success=results.filter(r=>r.ok).length,failed=results.length-success;
 const message=results.length?`本次更新：${success} 个成功，${failed} 个失败。${failed?"失败来源保留上次记录。":""}`:"本次没有读取任何链接，请检查是否已启用。";
 return {success,failed,paused,message:message+(paused?` 已跳过 ${paused} 个暂停链接。`:"")};
}
