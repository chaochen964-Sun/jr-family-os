import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { ActionLabError, listActionLab, saveActionCard, saveBehaviorExperiment, saveHouseholdSnapshot, saveLifeProject, saveWeeklyReview } from "../../../lib/action-lab";

export const dynamic = "force-dynamic";
const runtime = () => env as unknown as { DB: D1Database; OPS_OWNER_EMAIL?: string };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
async function ownerFor(request: Request) {
  const owner = runtime().OPS_OWNER_EMAIL?.toLowerCase();
  if (!owner) throw new ActionLabError("Action Lab 尚未配置", 503);
  const user = await getChatGPTUser();
  if (!user || user.email.toLowerCase() !== owner) throw new ActionLabError("请使用网站所有者账号登录", 401);
  if (request.method !== "GET" && request.headers.get("origin") !== new URL(request.url).origin) throw new ActionLabError("请从 JR 页面保存 Action Lab", 403);
  return owner;
}
async function readBody(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) throw new ActionLabError("请提交 JSON 数据");
  const reader = request.body?.getReader();
  if (!reader) throw new ActionLabError("没有收到数据");
  const decoder = new TextDecoder(); let size = 0, raw = "";
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    size += value.length;
    if (size > 160000) { await reader.cancel(); throw new ActionLabError("内容太长，请分成几条记录"); }
    raw += decoder.decode(value, { stream: true });
  }
  try { return JSON.parse(raw + decoder.decode()); } catch { throw new ActionLabError("Action Lab 数据格式无效"); }
}
function failure(error: unknown) {
  return error instanceof ActionLabError ? json({ error: error.message }, error.status) : json({ error: "Action Lab 暂时无法保存或读取，请稍后重试。未保存的输入请勿关闭。" }, 503);
}
export async function GET(request: Request) {
  try { return json(await listActionLab(runtime().DB, await ownerFor(request))); }
  catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    const owner = await ownerFor(request), input = await readBody(request);
    if (input?.action === "save_card") return json({ ok: true, id: await saveActionCard(runtime().DB, owner, input.card) });
    if (input?.action === "save_experiment") return json({ ok: true, id: await saveBehaviorExperiment(runtime().DB, owner, input.experiment) });
    if (input?.action === "save_life_project") return json({ ok: true, id: await saveLifeProject(runtime().DB, owner, input.project) });
    if (input?.action === "save_snapshot") { await saveHouseholdSnapshot(runtime().DB, owner, input.snapshot); return json({ ok: true }); }
    if (input?.action === "save_weekly") return json({ ok: true, id: await saveWeeklyReview(runtime().DB, owner, input.review) });
    throw new ActionLabError("不支持的 Action Lab 操作");
  } catch (error) { return failure(error); }
}
