import { parseFinanceAmount } from "./monthly-finance.ts";

export const taxYear = "2025-26";
export const taxPeople = ["Alex", "Taylor", "Morgan"] as const;
export type TaxPerson = typeof taxPeople[number];
export const taxCategories = ["trust", "rental_income", "rental_deduction", "other_income", "other_deduction"] as const;
export type TaxCategory = typeof taxCategories[number];
export type TaxRecord = {
  year: string; person: TaxPerson; version: number; savedAt: string | null;
  residency: "unknown" | "resident" | "other";
  medicare: "unknown" | "ordinary" | "exempt";
  grossCents: number | null; salaryCents: number | null; rfbaCents: number | null; withheldCents: number | null;
  reviewed: boolean; note: string;
  entries: { key: string; category: TaxCategory; name: string; amountCents: number | null }[];
};
export type TaxDraft = Omit<TaxRecord, "grossCents" | "salaryCents" | "rfbaCents" | "withheldCents" | "entries" | "savedAt"> & {
  gross: string; salary: string; rfba: string; withheld: string;
  entries: { key: string; category: TaxCategory; name: string; amount: string }[];
};
export class TaxError extends Error { status: number; constructor(message: string, status = 400) { super(message); this.status = status; } }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validAmount = (v: unknown) => v === null || (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= 9_999_999_999);
export function validTaxPerson(p: unknown): p is TaxPerson { return taxPeople.includes(p as TaxPerson); }
export function blankTaxRecord(person: TaxPerson): TaxRecord {
  return { year: taxYear, person, version: 0, savedAt: null, residency: "unknown", medicare: "unknown", grossCents: null, salaryCents: null, rfbaCents: null, withheldCents: null, reviewed: false, note: "", entries: [] };
}
export function validateTaxRecord(input: unknown): TaxRecord {
  if (!input || typeof input !== "object") throw new TaxError("税务记录格式无效");
  const p = input as TaxRecord;
  if (p.year !== taxYear || !validTaxPerson(p.person) || !Number.isSafeInteger(p.version) || p.version < 0 || p.version > 1_000_000) throw new TaxError("请选择 2025–26 财年和家庭成员");
  if (!["unknown", "resident", "other"].includes(p.residency) || !["unknown", "ordinary", "exempt"].includes(p.medicare) || typeof p.reviewed !== "boolean" || typeof p.note !== "string" || p.note.length > 3000) throw new TaxError("税务身份或备注无效");
  if (![p.grossCents, p.salaryCents, p.rfbaCents, p.withheldCents].every(validAmount) || !Array.isArray(p.entries) || p.entries.length > 100) throw new TaxError("金额请填非负数，每项不超过 99,999,999.99 澳元；最多 100 项");
  const keys = new Set<string>();
  const entries = p.entries.map(e => {
    if (!e || !uuid.test(e.key) || keys.has(e.key) || !taxCategories.includes(e.category) || typeof e.name !== "string" || e.name.length > 160 || !validAmount(e.amountCents)) throw new TaxError("项目名称、类别或金额无效");
    keys.add(e.key); return { key: e.key, category: e.category, name: e.name.trim(), amountCents: e.amountCents };
  });
  if (p.reviewed && (p.salaryCents === null || entries.some(e => !e.name || e.amountCents === null))) throw new TaxError("请填应税工资（没有填 0），并补齐已添加项目；也可以先保存未核对草稿");
  return { year: p.year, person: p.person, version: p.version, savedAt: null, residency: p.residency, medicare: p.medicare, grossCents: p.grossCents, salaryCents: p.salaryCents, rfbaCents: p.rfbaCents, withheldCents: p.withheldCents, reviewed: p.reviewed, note: p.note.trim(), entries };
}
const amountString = (v: number | null) => v === null ? "" : (v / 100).toFixed(2);
export function toTaxDraft(p: TaxRecord): TaxDraft {
  const { grossCents, salaryCents, rfbaCents, withheldCents, entries } = p;
  const rest = { year: p.year, person: p.person, version: p.version, residency: p.residency, medicare: p.medicare, reviewed: p.reviewed, note: p.note };
  return { ...rest, gross: amountString(grossCents), salary: amountString(salaryCents), rfba: amountString(rfbaCents), withheld: amountString(withheldCents), entries: entries.map(({ amountCents, ...e }) => ({ ...e, amount: amountString(amountCents) })) };
}
export function fromTaxDraft(d: TaxDraft): TaxRecord {
  return validateTaxRecord({ ...d, grossCents: parseFinanceAmount(d.gross), salaryCents: parseFinanceAmount(d.salary), rfbaCents: parseFinanceAmount(d.rfba), withheldCents: parseFinanceAmount(d.withheld), entries: d.entries.map(({ amount, ...e }) => ({ ...e, amountCents: parseFinanceAmount(amount) })) });
}
export function restoreTaxDraft(raw: string | null, person: TaxPerson): TaxDraft | null {
  try {
    if (!raw) return null;
    const d = JSON.parse(raw) as TaxDraft;
    if (d.person !== person || ![d.gross,d.salary,d.rfba,d.withheld].every(s => typeof s === "string" && s.length <= 40) || !Array.isArray(d.entries) || d.entries.some(e => typeof e.amount !== "string" || e.amount.length > 40)) return null;
    validateTaxRecord({ ...d, reviewed: false, grossCents: null, salaryCents: null, rfbaCents: null, withheldCents: null, entries: d.entries.map(e => ({ ...e, amountCents: null })) });
    return d;
  } catch { return null; }
}

// Locked to FY 2025–26. RFBA and gross are information only, not taxable income.
// This is a deliberately bounded ordinary-resident estimator, not a tax return.
export function estimateAnnualTax(p: TaxRecord) {
  const sums = Object.fromEntries(taxCategories.map(c => [c, 0])) as Record<TaxCategory, number>;
  for (const e of p.entries) sums[e.category] += e.amountCents ?? 0;
  const income = (p.salaryCents ?? 0) + sums.trust + sums.rental_income + sums.other_income;
  const deductions = sums.rental_deduction + sums.other_deduction;
  const taxableCents = Math.max(0, income - deductions);
  const missing = p.salaryCents === null || p.entries.some(e => !e.name || e.amountCents === null);
  const supported = p.year === taxYear && p.residency === "resident";
  if (missing || !supported) return { ready: false as const, income, deductions, taxableCents, sums, missing, supported };
  const { taxable, marginalRate, baseCents, litoCents, incomeTaxCents, medicareCents, subtotalCents } = calculateResidentTax2025(taxableCents,p.medicare);
  return { ready: true as const, income, deductions, taxableCents: taxable * 100, sums, missing, supported, marginalRate, baseCents, litoCents, incomeTaxCents, medicareCents, subtotalCents, afterWithheldCents: p.withheldCents === null ? null : subtotalCents - p.withheldCents };
}

// One formula source for stored annual records and temporary what-if inputs.
// These are hypothetical full-year ordinary adult-resident calculations only.
export const residentTaxBands2025 = [
  { lower: 0, upper: 18200, rate: 0 },
  { lower: 18200, upper: 45000, rate: 16 },
  { lower: 45000, upper: 135000, rate: 30 },
  { lower: 135000, upper: 190000, rate: 37 },
  { lower: 190000, upper: null, rate: 45 },
] as const;
export function calculateResidentTax2025(taxableCents: number, medicare: TaxRecord["medicare"]) {
  if (!Number.isSafeInteger(taxableCents) || taxableCents < 0 || !["unknown", "ordinary", "exempt"].includes(medicare)) throw new TaxError("试算金额或 Medicare 口径无效");
  // Individual taxable income is assessed in whole dollars, ignoring cents.
  const taxable = Math.floor(taxableCents / 100);
  const bands = residentTaxBands2025.map(b => {
    const dollars = Math.max(0,Math.min(taxable,b.upper ?? taxable) - b.lower);
    return { ...b, amountCents: dollars * 100, taxCents: dollars * b.rate };
  });
  const marginalRate = bands.findLast(b => b.amountCents > 0)?.rate ?? 0;
  const baseCents = bands.reduce((sum,b) => sum + b.taxCents,0);
  const availableLito = taxable <= 37500 ? 700 : taxable <= 45000 ? 700 - (taxable - 37500) * .05 : Math.max(0, 325 - (taxable - 45000) * .015);
  const availableLitoCents = Math.round(availableLito * 100), litoCents = Math.min(baseCents, availableLitoCents);
  const incomeTaxCents = baseCents - litoCents;
  // 2025–26 ordinary individual threshold, as amended by Act 58 of 2026.
  // Family reductions and SAPTO thresholds are NOT applied to this baseline.
  const medicareCents = medicare === "unknown" ? null : medicare === "exempt" ? 0 : Math.round(Math.min(taxable * .02, Math.max(0, taxable - 28011) * .1) * 100);
  const subtotalCents = incomeTaxCents + (medicareCents ?? 0);
  return { taxable, bands, marginalRate, baseCents, availableLitoCents, litoCents, incomeTaxCents, medicareCents, subtotalCents };
}

type Revision = { id: string; record_id: string; version: number; residency: TaxRecord["residency"]; medicare: TaxRecord["medicare"]; gross_cents: number | null; salary_cents: number | null; rfba_cents: number | null; withheld_cents: number | null; reviewed: number; note: string; created_at: string; payload_hash: string };
async function revisionData(db: D1Database, person: TaxPerson, revision: Revision): Promise<TaxRecord> {
  const rows = await db.prepare("SELECT item_key,category,name,amount_cents FROM tax_entries WHERE revision_id=? ORDER BY position").bind(revision.id).all<{ item_key: string; category: TaxCategory; name: string; amount_cents: number | null }>();
  return { year: taxYear, person, version: revision.version, savedAt: revision.created_at, residency: revision.residency, medicare: revision.medicare, grossCents: revision.gross_cents, salaryCents: revision.salary_cents, rfbaCents: revision.rfba_cents, withheldCents: revision.withheld_cents, reviewed: Boolean(revision.reviewed), note: revision.note, entries: rows.results.map(e => ({ key: e.item_key, category: e.category, name: e.name, amountCents: e.amount_cents })) };
}
export async function getTaxRecord(db: D1Database, owner: string, person: TaxPerson, version?: number): Promise<TaxRecord | null> {
  if (!validTaxPerson(person) || (version !== undefined && (!Number.isSafeInteger(version) || version < 1 || version > 1_000_000))) throw new TaxError("成员或保存版本无效");
  const join = version === undefined ? "r.id=t.revision_id" : "r.record_id=t.id AND r.version=?";
  const revision = await db.prepare(`SELECT r.* FROM tax_records t JOIN tax_revisions r ON ${join} WHERE t.owner_email=? AND t.year=? AND t.person=?`).bind(...(version === undefined ? [owner,taxYear,person] : [version,owner,taxYear,person])).first<Revision>();
  return revision ? revisionData(db, person, revision) : null;
}
export async function taxHistory(db: D1Database, owner: string, person: TaxPerson) {
  const rows = await db.prepare("SELECT r.version,r.created_at,r.reviewed FROM tax_revisions r JOIN tax_records t ON t.id=r.record_id WHERE t.owner_email=? AND t.year=? AND t.person=? ORDER BY r.version DESC LIMIT 12").bind(owner,taxYear,person).all<{ version: number; created_at: string; reviewed: number }>();
  return rows.results;
}
export async function saveTaxRecord(db: D1Database, owner: string, input: unknown): Promise<TaxRecord> {
  const data = validateTaxRecord(input), requestId = (input as { requestId?: unknown }).requestId;
  if (typeof requestId !== "string" || !uuid.test(requestId)) throw new TaxError("保存标识无效，请重新打开税务栏");
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(data))));
  const hash = Array.from(digest, n => n.toString(16).padStart(2,"0")).join("");
  const revisionId = `${owner}:${requestId}`, recordId = `${owner}:${taxYear}:${data.person}`;
  const previous = await db.prepare("SELECT * FROM tax_revisions WHERE id=?").bind(revisionId).first<Revision>();
  if (previous) {
    const current = await getTaxRecord(db, owner, data.person);
    if (current && previous.record_id === recordId && previous.payload_hash === hash && current.version === previous.version) return current;
    throw new TaxError("这份记录已保存或有新版本。输入仍保留，请对照保存记录核对。",409);
  }
  const now = new Date().toISOString(), version = data.version + 1;
  const guard = "id=? AND owner_email=? AND version=? AND revision_id=?";
  await db.batch([
    db.prepare("INSERT INTO tax_records (id,owner_email,year,person,version,updated_at) VALUES (?,?,?,?,0,?) ON CONFLICT(id) DO NOTHING").bind(recordId,owner,taxYear,data.person,now),
    db.prepare("UPDATE tax_records SET version=?,revision_id=?,updated_at=? WHERE id=? AND owner_email=? AND version=? AND NOT EXISTS (SELECT 1 FROM tax_revisions WHERE id=?)").bind(version,revisionId,now,recordId,owner,data.version,revisionId),
    db.prepare(`INSERT INTO tax_revisions (id,record_id,version,residency,medicare,gross_cents,salary_cents,rfba_cents,withheld_cents,reviewed,note,payload_hash,created_at) SELECT ?,id,version,?,?,?,?,?,?,?,?,?,? FROM tax_records WHERE ${guard} ON CONFLICT(id) DO NOTHING`).bind(revisionId,data.residency,data.medicare,data.grossCents,data.salaryCents,data.rfbaCents,data.withheldCents,data.reviewed ? 1 : 0,data.note,hash,now,recordId,owner,version,revisionId),
    db.prepare(`INSERT INTO tax_entries (id,revision_id,item_key,category,name,amount_cents,position)
      SELECT ? || ':' || json_extract(value,'$.key'),?,json_extract(value,'$.key'),json_extract(value,'$.category'),json_extract(value,'$.name'),json_extract(value,'$.amountCents'),CAST(key AS INTEGER)
      FROM json_each(?) WHERE EXISTS (SELECT 1 FROM tax_records WHERE ${guard}) AND EXISTS (SELECT 1 FROM tax_revisions WHERE id=? AND payload_hash=? AND record_id=?) ON CONFLICT(id) DO NOTHING`).bind(revisionId,revisionId,JSON.stringify(data.entries),recordId,owner,version,revisionId,revisionId,hash,recordId),
  ]);
  const saved = await db.prepare("SELECT * FROM tax_revisions WHERE id=?").bind(revisionId).first<Revision>();
  if (!saved || saved.payload_hash !== hash) throw new TaxError("另一台设备已更新这位成员的税务记录，未覆盖对方内容。请先对照云端保存记录。",409);
  return revisionData(db,data.person,saved);
}
