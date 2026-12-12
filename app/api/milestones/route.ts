import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { getHealthMemberNames } from "../../../lib/family-health";
import { MilestoneError, listMilestones, writeMilestone } from "../../../lib/family-milestones";
import { readStoryManifest } from "../../../lib/family-story-storage";

export const dynamic = "force-dynamic";
const runtime = () => env as unknown as { DB: D1Database; FILES?: R2Bucket; OPS_OWNER_EMAIL?: string };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
async function ownerFor(request: Request) {
  const owner = runtime().OPS_OWNER_EMAIL?.toLowerCase();
  if (!owner) throw new MilestoneError("家庭记事暂时不可用", 503);
  const user = await getChatGPTUser();
  if (!user || user.email.toLowerCase() !== owner) throw new MilestoneError("请使用网站所有者账号登录", 401);
  if (request.method !== "GET" && request.headers.get("origin") !== new URL(request.url).origin) throw new MilestoneError("请从 JR 家庭记事保存", 403);
  return owner;
}
const failure = (e: unknown) => e instanceof MilestoneError ? json({ error: e.message }, e.status) : json({ error: "暂时无法读取或保存家庭记事，输入仍保留，请稍后重试。" }, 503);
export async function GET(request: Request) {
  try {
    const owner = await ownerFor(request);
    const [items, members, manifest] = await Promise.all([listMilestones(runtime().DB, owner), getHealthMemberNames(runtime().DB, owner), readStoryManifest(runtime().FILES, owner)]);
    const ids = new Set(items.map(item => item.id));
    return json({ items, members, illustrations: manifest?.illustrations.filter(art => ids.has(art.memoryId)) || [] });
  } catch (e) { return failure(e); }
}
export async function POST(request: Request) {
  try {
    const owner = await ownerFor(request);
    if (!request.headers.get("content-type")?.includes("application/json")) throw new MilestoneError("请从家庭记事表单提交");
    const reader = request.body?.getReader(); if (!reader) throw new MilestoneError("没有收到内容");
    const decoder = new TextDecoder(); let raw = "", size = 0;
    for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > 64000) { await reader.cancel(); throw new MilestoneError("内容过长，请缩短备注"); } raw += decoder.decode(value, { stream: true }); }
    let input; try { input = JSON.parse(raw + decoder.decode()); } catch { throw new MilestoneError("内容格式无效"); }
    return json(await writeMilestone(runtime().DB, owner, input));
  } catch (e) { return failure(e); }
}
