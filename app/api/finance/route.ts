import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { FinanceError, financeHistory, getFinanceCarrySource, getFinanceMonth, getFinanceTrends, saveFinanceMonth, shiftFinanceMonth, validMonth } from "../../../lib/monthly-finance";

export const dynamic = "force-dynamic";
const runtime = () => env as unknown as { DB: D1Database; OPS_OWNER_EMAIL?: string };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
async function ownerFor(request: Request) {
  const owner = runtime().OPS_OWNER_EMAIL?.toLowerCase();
  if (!owner) throw new FinanceError("月账暂时无法读取，请稍后重试", 503);
  const user = await getChatGPTUser();
  if (!user || user.email.toLowerCase() !== owner) throw new FinanceError("请使用网站所有者账号登录", 401);
  if (request.method !== "GET" && request.headers.get("origin") !== new URL(request.url).origin) throw new FinanceError("请从 JR 页面保存月账", 403);
  return owner;
}
function failure(error: unknown) {
  return error instanceof FinanceError ? json({ error: error.message }, error.status) : json({ error: "月账暂时无法读取或保存。未保存输入仍在本页，请稍后重试。" }, 503);
}
export async function GET(request: Request) {
  try {
    const owner = await ownerFor(request), params = new URL(request.url).searchParams, month = params.get("month");
    if (!validMonth(month)) throw new FinanceError("请选择有效月份");
    if (params.has("version")) {
      const data = await getFinanceMonth(runtime().DB, owner, month, Number(params.get("version")));
      if (!data) throw new FinanceError("没有找到这个保存版本", 404);
      return json({ data });
    }
    const prior = shiftFinanceMonth(month, -1);
    const [data, previous, history, trends, carrySource] = await Promise.all([getFinanceMonth(runtime().DB, owner, month), validMonth(prior) ? getFinanceMonth(runtime().DB, owner, prior) : null, financeHistory(runtime().DB, owner, month), getFinanceTrends(runtime().DB, owner, month), getFinanceCarrySource(runtime().DB, owner, month)]);
    return json({ data, previous, history, trends, carrySource });
  } catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    const owner = await ownerFor(request);
    if (!request.headers.get("content-type")?.includes("application/json")) throw new FinanceError("请从月账表单提交内容");
    const reader = request.body?.getReader(); if (!reader) throw new FinanceError("没有收到月账内容");
    const decoder = new TextDecoder(); let size = 0, raw = "";
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      size += value.length; if (size > 256000) { await reader.cancel(); throw new FinanceError("月账内容过长，请减少项目或备注"); }
      raw += decoder.decode(value, { stream: true });
    }
    let input; try { input = JSON.parse(raw + decoder.decode()); } catch { throw new FinanceError("月账格式无效"); }
    return json({ data: await saveFinanceMonth(runtime().DB, owner, input) });
  } catch (error) { return failure(error); }
}
