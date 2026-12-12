import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../../chatgpt-auth";
import { businessMonthlyReports } from "../../../../data/business-monthly-reports.server";

export const dynamic = "force-dynamic";
const json = (value: unknown, status = 200) => Response.json(value, {
  status, headers: { "Cache-Control": "no-store" },
});

// Versioned bookkeeping summaries only; never create duplicate transactions or asset snapshots.
export async function GET() {
  try {
    const owner = (env as unknown as { OPS_OWNER_EMAIL?: string }).OPS_OWNER_EMAIL?.trim().toLowerCase();
    if (!owner) return json({ error: "月度汇总暂时无法读取，请稍后重试。" }, 503);
    const user = await getChatGPTUser();
    if (!user || user.email.toLowerCase() !== owner) return json({ error: "请使用网站所有者账号登录后查看月度汇总。" }, 401);
    return json({ records: businessMonthlyReports });
  } catch {
    return json({ error: "月度汇总暂时无法读取，请稍后重试。" }, 503);
  }
}
