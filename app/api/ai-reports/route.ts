import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { AI_INSTRUCTIONS, AI_MAX_INPUT_BYTES, AI_MODEL, AIReportError, aiUsage, callAIReport, finishAIRequest, reserveAIRequest, saveFinanceAnalysis, savedFinanceAnalysis, textHash } from "../../../lib/ai-reports.ts";
import { AIReportSourceError, buildAIReportSource } from "../../../lib/ai-report-sources.ts";
import type { AIReportScope } from "../../../lib/ai-report-types.ts";

export const dynamic = "force-dynamic";
const runtime = () => env as unknown as { DB: D1Database; OPS_OWNER_EMAIL?: string; OPENAI_API_KEY?: string };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
export async function POST(request: Request) {
  try {
    const e = runtime(), owner = e.OPS_OWNER_EMAIL?.toLowerCase(), user = await getChatGPTUser();
    if (!owner || !user || user.email.toLowerCase() !== owner) throw new AIReportError("请使用网站所有者账号登录", 401);
    if (request.headers.get("origin") !== new URL(request.url).origin) throw new AIReportError("请从 JR 页面发起分析", 403);
    if (!request.headers.get("content-type")?.includes("application/json")) throw new AIReportError("请求格式无效");
    const reader = request.body?.getReader(); if (!reader) throw new AIReportError("没有收到请求内容");
    let size = 0, raw = ""; const decoder = new TextDecoder();
    for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > 64000) { await reader.cancel(); throw new AIReportError("请求内容过长"); } raw += decoder.decode(value, { stream: true }); }
    let input; try { input = JSON.parse(raw + decoder.decode()); } catch { throw new AIReportError("请求格式无效"); }
    if (input?.action === "usage") {
      const usage = await aiUsage(e.DB, owner);
      const rows = await e.DB.prepare("SELECT kind,status,charge_micros AS chargeMicros,created_at AS createdAt FROM ai_report_runs WHERE owner_email=? AND budget_month=? ORDER BY created_at DESC, id DESC LIMIT 100").bind(owner, usage.month).all<{ kind: string; status: string; chargeMicros: number; createdAt: string }>();
      return json({ usage, records: rows.results });
    }
    if (input?.action === "save_finance") return json({ savedAnalysis: await saveFinanceAnalysis(e.DB, owner, input.id, input.text) });
    if (input?.action !== "preview" && input?.action !== "generate") throw new AIReportError("不支持的分析操作");
    const scope = input.scope as AIReportScope;
    const source = await buildAIReportSource(e.DB, owner, scope);
    const sourceHash = await textHash(JSON.stringify({ scope, title: source.title, text: source.sourceText, version: source.sourceVersion, reports: source.existingReports }));
    if (new TextEncoder().encode(AI_INSTRUCTIONS + source.sourceText).length > AI_MAX_INPUT_BYTES) throw new AIReportError("资料超过单次分析范围，请缩小日期范围");
    if (input.action === "preview") return json({ ...source, sourceHash, configured: Boolean(e.OPENAI_API_KEY?.trim()), usage: await aiUsage(e.DB, owner), savedAnalysis: scope.kind === "finance" ? await savedFinanceAnalysis(e.DB, owner, scope.month) : null });
    if (!e.OPENAI_API_KEY?.trim()) throw new AIReportError("OpenAI API 尚未配置，暂未产生调用费用。请完成后台授权后再试。", 503);
    if (input.sourceHash !== sourceHash) throw new AIReportError("资料已更新，请重新准备并查看将发送的内容；本次未调用 AI。", 409);
    await reserveAIRequest(e.DB, owner, { id: input.requestId, scope, sourceHash, sourceVersion: source.sourceVersion });
    try {
      const result = await callAIReport(e.OPENAI_API_KEY, source.sourceText);
      await finishAIRequest(e.DB, owner, input.requestId, result);
      return json({ id: input.requestId, text: result.text, model: AI_MODEL, sourceVersion: source.sourceVersion, generatedAt: new Date().toISOString(), estimatedCostUsd: result.chargeMicros / 1e6, usage: await aiUsage(e.DB, owner) });
    } catch (error) { await finishAIRequest(e.DB, owner, input.requestId, null); throw error; }
  } catch (error) {
    return error instanceof AIReportError || error instanceof AIReportSourceError ? json({ error: error.message }, error.status) : json({ error: "AI 分析暂时不可用。没有修改原始账目或周报；若刚才已点击生成，请先核对用量，不要连续重试。" }, 503);
  }
}
