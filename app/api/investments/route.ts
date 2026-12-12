import { deleteTrade, listAccounts, listTrades, saveAccount, saveTrade, TradeError } from "../../../lib/investment-trades";
import { investmentEnv, investmentFailure, investmentOwner, json } from "./owner";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const owner = await investmentOwner(request), accountId = new URL(request.url).searchParams.get("account");
    const [accounts, list] = await Promise.all([listAccounts(investmentEnv().DB, owner), listTrades(investmentEnv().DB, owner, accountId || null)]);
    return json({ accounts, ...list });
  } catch (error) { return investmentFailure(error); }
}
export async function POST(request: Request) {
  try {
    const owner = await investmentOwner(request);
    if (!request.headers.get("content-type")?.includes("application/json")) throw new TradeError("请从交易表单提交内容");
    const reader = request.body?.getReader(); if (!reader) throw new TradeError("没有收到交易内容");
    const decoder = new TextDecoder(); let size = 0, raw = "";
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      size += value.length; if (size > 16000) { await reader.cancel(); throw new TradeError("内容过长，请缩短备注"); }
      raw += decoder.decode(value, { stream: true });
    }
    let input; try { input = JSON.parse(raw + decoder.decode()); } catch { throw new TradeError("交易格式无效"); }
    const db = investmentEnv().DB;
    if (input?.action === "save_account") return json({ account: await saveAccount(db, owner, input.account) });
    if (input?.action === "save_trade") return json({ trade: await saveTrade(db, owner, input.trade) });
    if (input?.action === "delete_trade") return json(await deleteTrade(db, owner, input));
    throw new TradeError("不支持的交易操作");
  } catch (error) { return investmentFailure(error); }
}
