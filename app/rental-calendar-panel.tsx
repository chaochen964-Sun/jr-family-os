"use client";
import {rentalPlatforms,rentalSources,rentalSyncSummary,type RentalCalendarSource,type RentalSyncResult} from "../lib/rental-sync";
const date=(s:string|null)=>!s?"尚未成功读取":new Intl.DateTimeFormat("zh-CN",{timeZone:"Australia/Brisbane",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}).format(new Date(s));
export function RentalCalendarPanel({sources,loading,busy,disabled=false,result,error,onSync}:{sources:RentalCalendarSource[];loading:boolean;busy:boolean;disabled?:boolean;result:RentalSyncResult[]|null;error?:string;onSync:()=>void}){
 const calendars=rentalSources(sources),active=calendars.filter(s=>s.enabled),failed=active.filter(s=>s.status==="error"),summary=result?rentalSyncSummary(result,sources):null;
 return <section className="rental-sync-panel" aria-label="短租日历一键更新"><div className="rental-sync-heading"><div><h3>短租日历</h3><p>{loading?"正在读取已保存的链接…":`已保存 ${calendars.length} 个链接 · 已启用 ${active.length} 个`}<span>Airbnb / Booking.com / Stayz</span></p></div><button type="button" disabled={disabled||busy||loading||!active.length} onClick={onSync}>{busy?"正在更新，请稍候…":"一键更新短租日历"}</button></div>
  {error&&<p className="ops-error" role="alert">{error}</p>}
  {summary?<p className={summary.failed?"ops-warning":"rental-sync-result"} role={summary.failed?"alert":"status"}>{summary.message}</p>:!loading&&failed.length>0?<p className="ops-warning">{failed.length} 个链接上次读取失败，可一键重试；旧记录仍保留。</p>:null}
  {!loading&&!calendars.length&&<p>尚未保存日历链接，请在“待办与接入”的日历设置中添加。</p>}
  {!loading&&calendars.length>0&&!active.length&&<p>所有链接已暂停，请在“待办与接入”的日历设置中恢复需要更新的来源。</p>}
  <details><summary>查看 {calendars.length} 个链接的状态与更新时间</summary><ul className="rental-sync-sources">{calendars.map(s=>{const outcome=result?.find(r=>r.id===s.id);return <li key={s.id}><div><strong>{s.label}</strong><span>{rentalPlatforms[s.provider]} · {!s.enabled?"已暂停 · 本次跳过":outcome?outcome.ok?"本次读取成功":"本次读取失败":s.status==="connected"?"已有读取记录":s.status==="error"?"上次读取失败":"等待首次读取"}</span></div><div><time>最近成功：{date(s.last_synced_at)}</time>{s.enabled&&(outcome?.detail||s.detail)&&<p>{outcome?.detail||s.detail}</p>}</div></li>;})}</ul></details>
  <p className="rental-sync-note">使用已保存的链接读取平台房态；不会改动平台订单。房源详情与异常可展开查看。</p>
 </section>;
}
