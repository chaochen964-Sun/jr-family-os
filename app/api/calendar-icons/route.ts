import {env} from 'cloudflare:workers';
import {getChatGPTUser} from '../../chatgpt-auth';
import {CalendarIconError, readCalendarIcons, renameCalendarIcon, setCalendarIconDay, setVaseMark} from '../../../lib/calendar-icons';

export const dynamic = 'force-dynamic';
const runtime = () => env as unknown as {DB: D1Database; OPS_OWNER_EMAIL?: string};
const json = (value: unknown, status = 200) => Response.json(value, {status, headers: {'Cache-Control': 'no-store'}});
async function ownerFor(request: Request) {
  const owner = runtime().OPS_OWNER_EMAIL?.toLowerCase();
  if (!owner) throw new CalendarIconError('图标服务暂时不可用', 503);
  const user = await getChatGPTUser();
  if (!user || user.email.toLowerCase() !== owner) throw new CalendarIconError('请使用网站所有者账号登录', 401);
  if (request.method !== 'GET' && request.headers.get('origin') !== new URL(request.url).origin) throw new CalendarIconError('请从 JR 日历页面修改图标', 403);
  return owner;
}
function failure(error: unknown) {
  if (!(error instanceof CalendarIconError)) console.error('Calendar icon storage operation failed');
  return error instanceof CalendarIconError ? json({error: error.message}, error.status) : json({error: '图标操作未确认，请刷新核对后重试；原有日程不受影响。'}, 503);
}
export async function GET(request: Request) {
  try {return json(await readCalendarIcons(runtime().DB, await ownerFor(request), new URL(request.url).searchParams.get('month')));}
  catch (error) {return failure(error);}
}
export async function POST(request: Request) {
  try {
    const owner = await ownerFor(request);
    if (!request.headers.get('content-type')?.includes('application/json')) throw new CalendarIconError('请从图标栏提交修改');
    const reader = request.body?.getReader();
    if (!reader) throw new CalendarIconError('没有收到修改内容');
    const decoder = new TextDecoder(); let size = 0, raw = '';
    for (;;) {
      const {value, done} = await reader.read(); if (done) break;
      size += value.length;
      if (size > 4096) {await reader.cancel(); throw new CalendarIconError('内容过长');}
      raw += decoder.decode(value, {stream: true});
    }
    let input;
    try {input = JSON.parse(raw + decoder.decode());} catch {throw new CalendarIconError('修改内容格式无效');}
    if (input?.action === 'set_day') return json(await setCalendarIconDay(runtime().DB, owner, input));
    if (input?.action === 'set_vase_mark') return json(await setVaseMark(runtime().DB, owner, input));
    if (input?.action === 'rename') return json(await renameCalendarIcon(runtime().DB, owner, input));
    throw new CalendarIconError('不支持的图标操作');
  } catch (error) {return failure(error);}
}
