import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { TradeError } from "../../../lib/investment-trades";

export const investmentEnv = () => env as unknown as { DB: D1Database; FILES?: R2Bucket; OPS_OWNER_EMAIL?: string };
export const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
export async function investmentOwner(request: Request) {
  const owner = investmentEnv().OPS_OWNER_EMAIL?.toLowerCase();
  if (!owner) throw new TradeError("交易记录暂时无法读取，请稍后重试", 503);
  const user = await getChatGPTUser();
  if (!user || user.email.toLowerCase() !== owner) throw new TradeError("请使用网站所有者账号登录", 401);
  if (request.method !== "GET" && request.headers.get("origin") !== new URL(request.url).origin) throw new TradeError("请从 JR 页面保存交易", 403);
  return owner;
}
export function investmentFailure(error: unknown) {
  return error instanceof TradeError ? json({ error: error.message }, error.status) : json({ error: "交易记录暂时无法读取或保存。未保存输入仍在本页，请稍后重试。" }, 503);
}
