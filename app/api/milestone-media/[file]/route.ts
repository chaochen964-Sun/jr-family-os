import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../../chatgpt-auth";
import { MilestoneError } from "../../../../lib/family-milestones";
import { readStoryImage } from "../../../../lib/family-story-storage";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const runtime = env as unknown as { OPS_OWNER_EMAIL?: string; FILES: R2Bucket };
    const owner = runtime.OPS_OWNER_EMAIL?.toLowerCase(), user = await getChatGPTUser();
    if (!owner) throw new MilestoneError("图片暂时不可用", 503);
    if (!user || user.email.toLowerCase() !== owner) throw new MilestoneError("请使用网站所有者账号登录", 401);
    const match = new URL(request.url).pathname.match(/^\/api\/milestone-(media|reference)\/([^/]+)$/);
    if (!match) throw new MilestoneError("图片不存在", 404);
    return await readStoryImage(runtime.FILES, owner, match[1], match[2]);
  } catch (error) {
    return Response.json({ error: error instanceof MilestoneError ? error.message : "图片暂时不可用" }, { status: error instanceof MilestoneError ? error.status : 503, headers: { "Cache-Control": "no-store" } });
  }
}
