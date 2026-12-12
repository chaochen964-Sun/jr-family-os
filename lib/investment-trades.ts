// Stock and ETF trade log: owner-scoped accounts, trades and PDF attachments.
// Amounts are integer minor units in the trade's own currency; quantities are
// integer micro-units (1 share = 1_000_000) so fractional shares stay exact.
// This module records what happened. It does not value holdings, compute
// gains or give tax advice.

export const tradeCurrencies = ["AUD", "USD", "HKD", "CNY", "GBP", "EUR", "JPY", "SGD", "NZD", "CAD"] as const;
export type TradeCurrency = typeof tradeCurrencies[number];
export const tradeSides = ["buy", "sell"] as const;
export type TradeSide = typeof tradeSides[number];
export const assetTypes = ["stock", "etf"] as const;
export type AssetType = typeof assetTypes[number];

export type InvestmentAccount = { id: string; name: string; broker: string; currency: TradeCurrency; createdAt: string };
export type Trade = {
  id: string; accountId: string; tradeDate: string; side: TradeSide; assetType: AssetType; symbol: string;
  quantityMicro: number; priceMicro: number; amountCents: number; feeCents: number; currency: TradeCurrency; note: string;
  version: number; createdAt: string; updatedAt: string; files: TradeFile[];
};
export type TradeFile = { id: string; tradeId: string; filename: string; bytes: number; createdAt: string };
export type TradeInput = Pick<Trade, "id" | "accountId" | "tradeDate" | "side" | "assetType" | "symbol" | "quantityMicro" | "priceMicro" | "amountCents" | "feeCents" | "currency" | "note" | "version">;
export type TradeDraft = Omit<TradeInput, "quantityMicro" | "priceMicro" | "amountCents" | "feeCents"> & { quantity: string; price: string; amount: string; fee: string };

export class TradeError extends Error { status: number; constructor(message: string, status = 400) { super(message); this.status = status; } }

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isTradeId = (value: unknown): value is string => typeof value === "string" && uuid.test(value);
const maxMinor = 999_999_999_999; // under A$10bn per trade; sums of thousands of trades stay safe integers
const maxQuantityMicro = 999_999_999_999_999; // just under 1bn shares
const maxPriceMicro = 999_999_999_999_999; // just under 1bn per share
export const maxPdfBytes = 10 * 1024 * 1024;
export const maxFilesPerTrade = 10;
export const maxTradesListed = 500;

export function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^(19[7-9]\d|20\d{2}|2100)-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
export function normalizeSymbol(raw: string) { return raw.trim().toUpperCase(); }
export function validSymbol(value: unknown): value is string { return typeof value === "string" && /^[A-Z0-9][A-Z0-9.\-:]{0,19}$/.test(value); }

/** Parses a non-negative decimal with up to `places` decimals into an integer of 10^places units. */
function parseDecimal(raw: string, places: number, label: string, max: number) {
  const value = raw.trim().replaceAll(",", "");
  if (!value) throw new TradeError(`请填写${label}`);
  const pattern = new RegExp(`^\\d+(?:\\.\\d{1,${places}})?$`);
  if (!pattern.test(value)) throw new TradeError(`${label}请填写非负数字，最多 ${places} 位小数`);
  const [whole, fraction = ""] = value.split(".");
  const units = Number(whole) * 10 ** places + Number(fraction.padEnd(places, "0"));
  if (!Number.isSafeInteger(units) || units > max) throw new TradeError(`${label}过大，请核对`);
  return units;
}
export const parseQuantity = (raw: string) => parseDecimal(raw, 6, "数量", maxQuantityMicro);
export const parsePrice = (raw: string) => parseDecimal(raw, 6, "成交价", maxPriceMicro);
export const parseMoney = (raw: string, label = "金额") => parseDecimal(raw, 2, label, maxMinor);
export function formatQuantity(micro: number) { return formatMicro(micro); }
export function formatPrice(micro: number, currency: string) { return `${formatMicro(micro, 2)} ${currency}`; }
function formatMicro(micro: number, minDecimals = 0) {
  const whole = Math.floor(micro / 1_000_000), trimmed = String(micro % 1_000_000).padStart(6, "0").replace(/0+$/, ""), fraction = trimmed.padEnd(minDecimals, "0");
  return new Intl.NumberFormat("en-AU").format(whole) + (fraction ? "." + fraction : "");
}
export function formatMoney(minor: number, currency: string) {
  return new Intl.NumberFormat("en-AU", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100);
}
/** Average price per share, rounded to 4 decimals for display only. */
export function unitPrice(amountCents: number, quantityMicro: number) {
  if (quantityMicro <= 0) return null;
  return Math.round((amountCents / 100) / (quantityMicro / 1_000_000) * 10_000) / 10_000;
}
/** quantity × price in cents, rounded half up. BigInt keeps huge values exact. */
export function expectedAmountCents(quantityMicro: number, priceMicro: number) {
  const product = BigInt(quantityMicro) * BigInt(priceMicro); // units of 1e-12 currency
  return Number((product + 5_000_000_000n) / 10_000_000_000n);
}
/** True when the recorded amount differs from quantity × price by more than 0.5% and more than one cent. */
export function priceMismatch(t: Pick<Trade, "quantityMicro" | "priceMicro" | "amountCents">) {
  const expected = expectedAmountCents(t.quantityMicro, t.priceMicro), diff = Math.abs(expected - t.amountCents);
  return diff > 1 && diff > Math.max(expected, t.amountCents) * 0.005;
}
/** Cash effect in trade currency: a buy costs amount + fee, a sell returns amount − fee. */
export function cashEffect(t: Pick<Trade, "side" | "amountCents" | "feeCents">) {
  return t.side === "buy" ? -(t.amountCents + t.feeCents) : t.amountCents - t.feeCents;
}

export function validateTrade(input: unknown): TradeInput {
  if (!input || typeof input !== "object") throw new TradeError("交易格式无效");
  const p = input as TradeInput;
  if (!isTradeId(p.id) || !isTradeId(p.accountId)) throw new TradeError("交易或账户标识无效，请重新打开页面");
  if (!Number.isSafeInteger(p.version) || p.version < 0 || p.version > 1_000_000) throw new TradeError("保存版本无效");
  if (!validDate(p.tradeDate)) throw new TradeError("请选择有效的交易日期");
  if (!tradeSides.includes(p.side)) throw new TradeError("请选择买入或卖出");
  if (!assetTypes.includes(p.assetType)) throw new TradeError("请选择股票或 ETF");
  const symbol = typeof p.symbol === "string" ? normalizeSymbol(p.symbol) : "";
  if (!validSymbol(symbol)) throw new TradeError("代码请填写字母、数字，可含 . - :，最多 20 位，例如 VAS 或 VAS.AX");
  if (!Number.isSafeInteger(p.quantityMicro) || p.quantityMicro <= 0 || p.quantityMicro > maxQuantityMicro) throw new TradeError("数量必须大于 0");
  if (!Number.isSafeInteger(p.priceMicro) || p.priceMicro <= 0 || p.priceMicro > maxPriceMicro) throw new TradeError("成交价必须大于 0");
  if (!Number.isSafeInteger(p.amountCents) || p.amountCents < 0 || p.amountCents > maxMinor) throw new TradeError("成交金额无效");
  if (!Number.isSafeInteger(p.feeCents) || p.feeCents < 0 || p.feeCents > maxMinor) throw new TradeError("费用无效");
  if (!tradeCurrencies.includes(p.currency)) throw new TradeError("请选择币种");
  if (typeof p.note !== "string" || p.note.length > 1000) throw new TradeError("备注最多 1000 字");
  return { id: p.id, accountId: p.accountId, tradeDate: p.tradeDate, side: p.side, assetType: p.assetType, symbol, quantityMicro: p.quantityMicro, priceMicro: p.priceMicro, amountCents: p.amountCents, feeCents: p.feeCents, currency: p.currency, note: p.note.trim(), version: p.version };
}
export function fromTradeDraft(d: TradeDraft): TradeInput {
  return validateTrade({ ...d, quantityMicro: parseQuantity(d.quantity), priceMicro: parsePrice(d.price), amountCents: parseMoney(d.amount, "成交金额"), feeCents: d.fee.trim() ? parseMoney(d.fee, "费用") : 0 });
}
export function toTradeDraft(t: TradeInput): TradeDraft {
  const { quantityMicro, priceMicro, amountCents, feeCents, ...rest } = t;
  return { ...rest, quantity: formatQuantity(quantityMicro).replaceAll(",", ""), price: formatMicro(priceMicro).replaceAll(",", ""), amount: (amountCents / 100).toFixed(2), fee: (feeCents / 100).toFixed(2) };
}
export function blankTradeDraft(account: InvestmentAccount, today: string): TradeDraft {
  return { id: crypto.randomUUID(), accountId: account.id, tradeDate: today, side: "buy", assetType: "etf", symbol: "", quantity: "", price: "", amount: "", fee: "", currency: account.currency, note: "", version: 0 };
}

export function validateAccount(input: unknown) {
  if (!input || typeof input !== "object") throw new TradeError("账户格式无效");
  const p = input as { id?: unknown; name?: unknown; broker?: unknown; currency?: unknown };
  const name = typeof p.name === "string" ? p.name.trim() : "", broker = typeof p.broker === "string" ? p.broker.trim() : "";
  if (!isTradeId(p.id)) throw new TradeError("账户标识无效，请重新打开页面");
  if (!name || name.length > 80) throw new TradeError("请填写账户名称，最多 80 字");
  if (broker.length > 80) throw new TradeError("券商名称最多 80 字");
  if (!tradeCurrencies.includes(p.currency as TradeCurrency)) throw new TradeError("请选择账户币种");
  return { id: p.id, name, broker, currency: p.currency as TradeCurrency };
}

export type HoldingSummary = { accountId: string; symbol: string; assetType: AssetType; currency: TradeCurrency; netQuantityMicro: number; boughtQuantityMicro: number; soldQuantityMicro: number; boughtCents: number; soldCents: number; feeCents: number; trades: number; oversold: boolean };
/** Per account, symbol and currency. Quantities bought, sold and still held, plus cash in and out.
 *  No valuation or gain figures: sale proceeds are money received, not profit. */
export function summarizeTrades(trades: Pick<Trade, "accountId" | "symbol" | "assetType" | "currency" | "side" | "quantityMicro" | "amountCents" | "feeCents" | "tradeDate">[]): HoldingSummary[] {
  const map = new Map<string, HoldingSummary & { running: number }>();
  for (const t of [...trades].sort((a, b) => a.tradeDate.localeCompare(b.tradeDate))) {
    const key = `${t.accountId}|${t.symbol}|${t.currency}`;
    let s = map.get(key);
    if (!s) { s = { accountId: t.accountId, symbol: t.symbol, assetType: t.assetType, currency: t.currency, netQuantityMicro: 0, boughtQuantityMicro: 0, soldQuantityMicro: 0, boughtCents: 0, soldCents: 0, feeCents: 0, trades: 0, oversold: false, running: 0 }; map.set(key, s); }
    s.trades++; s.feeCents += t.feeCents;
    if (t.side === "buy") { s.running += t.quantityMicro; s.boughtQuantityMicro += t.quantityMicro; s.boughtCents += t.amountCents; }
    else { s.running -= t.quantityMicro; s.soldQuantityMicro += t.quantityMicro; s.soldCents += t.amountCents; }
    if (s.running < 0) s.oversold = true;
    s.netQuantityMicro = s.running;
  }
  return [...map.values()].map(s => { const { running, ...rest } = s; void running; return rest; }).sort((a, b) => a.symbol.localeCompare(b.symbol) || a.currency.localeCompare(b.currency));
}

// ---------- persistence (D1-compatible) ----------

type AccountRow = { id: string; name: string; broker: string; currency: TradeCurrency; created_at: string };
type TradeRow = { id: string; account_id: string; trade_date: string; side: TradeSide; asset_type: AssetType; symbol: string; quantity_micro: number; price_micro: number; amount_cents: number; fee_cents: number; currency: TradeCurrency; note: string; version: number; payload_hash: string; created_at: string; updated_at: string };
type FileRow = { id: string; trade_id: string; filename: string; bytes: number; created_at: string; object_key: string };
const account = (r: AccountRow): InvestmentAccount => ({ id: r.id, name: r.name, broker: r.broker, currency: r.currency, createdAt: r.created_at });
const tradeFrom = (r: TradeRow, files: TradeFile[] = []): Trade => ({ id: r.id, accountId: r.account_id, tradeDate: r.trade_date, side: r.side, assetType: r.asset_type, symbol: r.symbol, quantityMicro: r.quantity_micro, priceMicro: r.price_micro, amountCents: r.amount_cents, feeCents: r.fee_cents, currency: r.currency, note: r.note, version: r.version, createdAt: r.created_at, updatedAt: r.updated_at, files });
const fileFrom = (r: FileRow): TradeFile => ({ id: r.id, tradeId: r.trade_id, filename: r.filename, bytes: r.bytes, createdAt: r.created_at });

async function sha256Hex(data: Uint8Array | string) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>));
  return Array.from(digest, n => n.toString(16).padStart(2, "0")).join("");
}
const tradeHash = (t: TradeInput) => { const { version, ...fields } = t; void version; return sha256Hex(JSON.stringify(fields)); };

export async function listAccounts(db: D1Database, owner: string) {
  const r = await db.prepare("SELECT id,name,broker,currency,created_at FROM investment_accounts WHERE owner_email=? AND archived_at IS NULL ORDER BY name").bind(owner).all<AccountRow>();
  return r.results.map(account);
}
export async function saveAccount(db: D1Database, owner: string, input: unknown) {
  const a = validateAccount(input), now = new Date().toISOString();
  const existing = await db.prepare("SELECT owner_email FROM investment_accounts WHERE id=?").bind(a.id).first<{ owner_email: string }>();
  if (existing && existing.owner_email !== owner) throw new TradeError("没有找到这个账户", 404);
  const clash = await db.prepare("SELECT id FROM investment_accounts WHERE owner_email=? AND name=? AND id<>? AND archived_at IS NULL").bind(owner, a.name, a.id).first();
  if (clash) throw new TradeError("已有同名账户，请换个名称");
  if (existing) await db.prepare("UPDATE investment_accounts SET name=?,broker=?,currency=? WHERE id=? AND owner_email=?").bind(a.name, a.broker, a.currency, a.id, owner).run();
  else await db.prepare("INSERT INTO investment_accounts (id,owner_email,name,broker,currency,created_at) VALUES (?,?,?,?,?,?)").bind(a.id, owner, a.name, a.broker, a.currency, now).run();
  const row = await db.prepare("SELECT id,name,broker,currency,created_at FROM investment_accounts WHERE id=? AND owner_email=?").bind(a.id, owner).first<AccountRow>();
  return account(row!);
}

export async function listTrades(db: D1Database, owner: string, accountId?: string | null) {
  if (accountId != null && !isTradeId(accountId)) throw new TradeError("账户标识无效");
  const filter = accountId ? " AND account_id=?" : "";
  const r = await db.prepare(`SELECT * FROM investment_trades WHERE owner_email=? AND deleted_at IS NULL${filter} ORDER BY trade_date DESC, created_at DESC LIMIT ${maxTradesListed + 1}`).bind(...(accountId ? [owner, accountId] : [owner])).all<TradeRow>();
  const rows = r.results.slice(0, maxTradesListed);
  const files = rows.length ? await db.prepare(`SELECT f.id,f.trade_id,f.filename,f.bytes,f.created_at,f.object_key FROM investment_trade_files f JOIN investment_trades t ON t.id=f.trade_id WHERE f.owner_email=? AND f.deleted_at IS NULL AND t.owner_email=? AND t.deleted_at IS NULL${accountId ? " AND t.account_id=?" : ""} ORDER BY f.created_at`).bind(...(accountId ? [owner, owner, accountId] : [owner, owner])).all<FileRow>() : { results: [] as FileRow[] };
  const byTrade = new Map<string, TradeFile[]>();
  for (const f of files.results) { const list = byTrade.get(f.trade_id) ?? []; list.push(fileFrom(f)); byTrade.set(f.trade_id, list); }
  return { trades: rows.map((t: TradeRow) => tradeFrom(t, byTrade.get(t.id))), truncated: r.results.length > maxTradesListed };
}
async function getTradeRow(db: D1Database, owner: string, id: string) {
  return db.prepare("SELECT * FROM investment_trades WHERE id=? AND owner_email=? AND deleted_at IS NULL").bind(id, owner).first<TradeRow>();
}
export async function getTrade(db: D1Database, owner: string, id: string) {
  if (!isTradeId(id)) throw new TradeError("交易标识无效");
  const row = await getTradeRow(db, owner, id);
  if (!row) return null;
  const files = await db.prepare("SELECT id,trade_id,filename,bytes,created_at,object_key FROM investment_trade_files WHERE trade_id=? AND owner_email=? AND deleted_at IS NULL ORDER BY created_at").bind(id, owner).all<FileRow>();
  return tradeFrom(row, files.results.map(fileFrom));
}

/** Create (version 0) or update (version n → n+1). Repeating an identical save is a no-op; a stale version is a 409. */
export async function saveTrade(db: D1Database, owner: string, input: unknown) {
  const t = validateTrade(input), hash = await tradeHash(t), now = new Date().toISOString();
  const acct = await db.prepare("SELECT id FROM investment_accounts WHERE id=? AND owner_email=? AND archived_at IS NULL").bind(t.accountId, owner).first();
  if (!acct) throw new TradeError("没有找到这个账户", 404);
  const existing = await db.prepare("SELECT owner_email,version,payload_hash,deleted_at FROM investment_trades WHERE id=?").bind(t.id).first<{ owner_email: string; version: number; payload_hash: string; deleted_at: string | null }>();
  if (existing && (existing.owner_email !== owner || existing.deleted_at)) throw new TradeError("没有找到这条交易", 404);
  if (t.version === 0) {
    if (existing) {
      if (existing.payload_hash === hash) return (await getTrade(db, owner, t.id))!;
      throw new TradeError("这条交易已在另一处保存。输入仍保留，请重新读取后核对。", 409);
    }
    await db.prepare("INSERT INTO investment_trades (id,owner_email,account_id,trade_date,side,asset_type,symbol,quantity_micro,price_micro,amount_cents,fee_cents,currency,note,version,payload_hash,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?) ON CONFLICT(id) DO NOTHING")
      .bind(t.id, owner, t.accountId, t.tradeDate, t.side, t.assetType, t.symbol, t.quantityMicro, t.priceMicro, t.amountCents, t.feeCents, t.currency, t.note, hash, now, now).run();
  } else {
    if (!existing) throw new TradeError("没有找到这条交易", 404);
    if (existing.version === t.version + 1 && existing.payload_hash === hash) return (await getTrade(db, owner, t.id))!;
    const r = await db.prepare("UPDATE investment_trades SET account_id=?,trade_date=?,side=?,asset_type=?,symbol=?,quantity_micro=?,price_micro=?,amount_cents=?,fee_cents=?,currency=?,note=?,version=version+1,payload_hash=?,updated_at=? WHERE id=? AND owner_email=? AND version=? AND deleted_at IS NULL")
      .bind(t.accountId, t.tradeDate, t.side, t.assetType, t.symbol, t.quantityMicro, t.priceMicro, t.amountCents, t.feeCents, t.currency, t.note, hash, now, t.id, owner, t.version).run();
    if (!r.meta.changes) throw new TradeError("这条交易已在另一处修改。没有覆盖对方的内容；请重新读取后核对。", 409);
  }
  const saved = await getTrade(db, owner, t.id);
  if (!saved || (await getTradeRow(db, owner, t.id))?.payload_hash !== hash) throw new TradeError("这条交易已在另一处修改，请重新读取后核对。", 409);
  return saved;
}

export async function deleteTrade(db: D1Database, owner: string, input: unknown) {
  const p = input as { id?: unknown; version?: unknown };
  if (!isTradeId(p?.id) || !Number.isSafeInteger(p.version)) throw new TradeError("交易标识无效");
  const r = await db.prepare("UPDATE investment_trades SET deleted_at=?,updated_at=? WHERE id=? AND owner_email=? AND version=? AND deleted_at IS NULL").bind(new Date().toISOString(), new Date().toISOString(), p.id, owner, p.version).run();
  if (!r.meta.changes) throw new TradeError("这条交易已被修改或删除，请重新读取。", 409);
  return { id: p.id };
}

// ---------- PDF attachments (R2-compatible) ----------

type Bucket = Pick<R2Bucket, "put" | "get" | "delete">;
export function safePdfName(raw: string) {
  const base = raw.split(/[\\/]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>|*?]/g, "").trim().slice(0, 120);
  const name = cleaned || "交易单据";
  return /\.pdf$/i.test(name) ? name : name + ".pdf";
}
export function looksLikePdf(bytes: Uint8Array) {
  // "%PDF-" may be preceded by a little junk per the spec; accept it within the first 1 KB.
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  return head.includes("%PDF-");
}
export async function attachPdf(db: D1Database, bucket: Bucket, owner: string, tradeId: string, filename: string, data: Uint8Array) {
  if (!isTradeId(tradeId)) throw new TradeError("交易标识无效");
  if (!data.byteLength) throw new TradeError("文件是空的");
  if (data.byteLength > maxPdfBytes) throw new TradeError("PDF 最大 10 MB，请压缩后再上传", 413);
  if (!looksLikePdf(data)) throw new TradeError("只能上传 PDF 文件");
  const trade = await getTradeRow(db, owner, tradeId);
  if (!trade) throw new TradeError("没有找到这条交易，请先保存交易再上传 PDF", 404);
  const count = await db.prepare("SELECT count(*) n FROM investment_trade_files WHERE trade_id=? AND owner_email=? AND deleted_at IS NULL").bind(tradeId, owner).first<{ n: number }>();
  if ((count?.n ?? 0) >= maxFilesPerTrade) throw new TradeError(`每条交易最多 ${maxFilesPerTrade} 个 PDF`);
  const id = crypto.randomUUID(), name = safePdfName(filename), sha = await sha256Hex(data), now = new Date().toISOString();
  // Keys never contain owner email, symbol or filename.
  const objectKey = `investment-trades/${tradeId}/${id}.pdf`;
  await bucket.put(objectKey, data, { httpMetadata: { contentType: "application/pdf" }, customMetadata: { tradeId, fileId: id } });
  try {
    await db.prepare("INSERT INTO investment_trade_files (id,owner_email,trade_id,object_key,filename,bytes,sha256,created_at) VALUES (?,?,?,?,?,?,?,?)").bind(id, owner, tradeId, objectKey, name, data.byteLength, sha, now).run();
  } catch (error) { await bucket.delete(objectKey); throw error; }
  return { id, tradeId, filename: name, bytes: data.byteLength, createdAt: now } satisfies TradeFile;
}
export async function readPdf(db: D1Database, bucket: Bucket, owner: string, fileId: string) {
  if (!isTradeId(fileId)) throw new TradeError("文件标识无效");
  const row = await db.prepare("SELECT f.id,f.trade_id,f.filename,f.bytes,f.created_at,f.object_key FROM investment_trade_files f JOIN investment_trades t ON t.id=f.trade_id WHERE f.id=? AND f.owner_email=? AND t.owner_email=? AND f.deleted_at IS NULL AND t.deleted_at IS NULL").bind(fileId, owner, owner).first<FileRow>();
  if (!row) throw new TradeError("没有找到这个文件", 404);
  const object = await bucket.get(row.object_key);
  if (!object) throw new TradeError("文件暂时无法读取，请稍后重试", 404);
  return { file: fileFrom(row), body: object.body };
}
export async function removePdf(db: D1Database, bucket: Bucket, owner: string, fileId: string) {
  if (!isTradeId(fileId)) throw new TradeError("文件标识无效");
  const row = await db.prepare("SELECT object_key FROM investment_trade_files WHERE id=? AND owner_email=? AND deleted_at IS NULL").bind(fileId, owner).first<{ object_key: string }>();
  if (!row) throw new TradeError("没有找到这个文件", 404);
  await db.prepare("UPDATE investment_trade_files SET deleted_at=? WHERE id=? AND owner_email=?").bind(new Date().toISOString(), fileId, owner).run();
  await bucket.delete(row.object_key);
  return { id: fileId };
}
/** RFC 6266 / 5987 header so Chinese filenames survive on iOS Safari and Android Chrome. */
export function contentDisposition(kind: "inline" | "attachment", filename: string) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\;]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
