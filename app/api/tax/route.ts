import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { TaxError, getTaxRecord, saveTaxRecord, taxHistory, taxYear, validTaxPerson } from "../../../lib/annual-tax";

export const dynamic = "force-dynamic";
const runtime = () => env as unknown as { DB: D1Database; OPS_OWNER_EMAIL?: string };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
async function ownerFor(request: Request) {
  const owner = runtime().OPS_OWNER_EMAIL?.toLowerCase();
  if (!owner) throw new TaxError("税务记录暂时不可用，请稍后重试",503);
  const user = await getChatGPTUser();
  if (!user || user.email.toLowerCase() !== owner) throw new TaxError("请使用网站所有者账号登录",401);
  if (request.method !== "GET" && request.headers.get("origin") !== new URL(request.url).origin) throw new TaxError("请从 JR 税务栏保存",403);
  return owner;
}
function failure(e: unknown) { return e instanceof TaxError ? json({ error: e.message },e.status) : json({ error: "税务记录暂时无法读取或保存。输入仍保留，请稍后重试。" },503); }
export async function GET(request: Request) {
  try {
    const owner = await ownerFor(request), params = new URL(request.url).searchParams, person = params.get("person");
    if (params.get("year") !== taxYear || !validTaxPerson(person)) throw new TaxError("请选择 2025–26 财年和成员");
    if (params.has("version")) {
      const data = await getTaxRecord(runtime().DB,owner,person,Number(params.get("version")));
      if (!data) throw new TaxError("没有找到这个保存版本",404);
      return json({ data });
    }
    const [data,history] = await Promise.all([getTaxRecord(runtime().DB,owner,person),taxHistory(runtime().DB,owner,person)]);
    return json({ data,history });
  } catch (e) { return failure(e); }
}
export async function POST(request: Request) {
  try {
    const owner = await ownerFor(request);
    if (!request.headers.get("content-type")?.includes("application/json")) throw new TaxError("请从税务表单提交");
    const reader = request.body?.getReader(); if (!reader) throw new TaxError("没有收到税务记录");
    const decoder = new TextDecoder(); let raw = "", size = 0;
    for (;;) { const { value,done } = await reader.read(); if (done) break; size += value.length; if (size > 128000) { await reader.cancel(); throw new TaxError("内容过长，请减少项目或备注"); } raw += decoder.decode(value,{ stream: true }); }
    let input; try { input = JSON.parse(raw + decoder.decode()); } catch { throw new TaxError("税务记录格式无效"); }
    return json({ data: await saveTaxRecord(runtime().DB,owner,input) });
  } catch (e) { return failure(e); }
}
