import { validHealthMember, type HealthMember } from "./family-health.ts";

export const milestoneCategories = { medical: "健康医疗", family: "出生与家庭", home: "搬家与居住", study_work: "学习与工作", other: "其他" } as const;
export type MemoryDate = { precision: "unknown" | "year" | "month" | "day" | "range"; start: string; end: string; approximate: boolean; relative: string };
export type MemoryContent = { title: string; members: HealthMember[]; wholeFamily: boolean; category: keyof typeof milestoneCategories; date: MemoryDate; notes: string; artwork: { kind: "memory" | "memorial" | "atlas"; subjects: string[]; referenceNote: string } };
export type Milestone = MemoryContent & { id: string; version: number; createdAt: string; updatedAt: string };
export class MilestoneError extends Error { status: number; constructor(message: string, status = 400) { super(message); this.status = status; } }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function blankMemory(): MemoryContent { return { title: "", members: [], wholeFamily: false, category: "other", date: { precision: "unknown", start: "", end: "", approximate: false, relative: "" }, notes: "", artwork: { kind: "memory", subjects: [], referenceNote: "" } }; }
function text(value: unknown, max: number) { if (typeof value !== "string" || value.length > max) throw new MilestoneError(`文字过长或格式无效（最多 ${max} 字）`); return value.trim(); }
export function datePrecision(value: string): "year" | "month" | "day" | null {
  if (!/^(1\d{3}|20\d{2}|2100)(-(0[1-9]|1[0-2])(-\d{2})?)?$/.test(value)) return null;
  if (value.length === 4) return "year";
  if (value.length === 7) return "month";
  return Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value ? "day" : null;
}
export function validateMemory(raw: unknown): MemoryContent {
  if (!raw || typeof raw !== "object") throw new MilestoneError("往事格式无效");
  const p = raw as MemoryContent, title = text(p.title, 160), notes = text(p.notes, 6000);
  if (!title) throw new MilestoneError("请写下这段往事的标题");
  if (!Object.hasOwn(milestoneCategories, p.category) || typeof p.wholeFamily !== "boolean" || !Array.isArray(p.members) || p.members.length > 6 || !p.members.every(validHealthMember) || new Set(p.members).size !== p.members.length || (p.wholeFamily && p.members.length)) throw new MilestoneError("请检查类别和相关家人");
  const d = p.date;
  if (!d || !["unknown", "year", "month", "day", "range"].includes(d.precision) || typeof d.approximate !== "boolean") throw new MilestoneError("请选择时间精度");
  const start = text(d.start, 10), end = text(d.end, 10), relative = text(d.relative, 160);
  if (d.precision === "unknown" ? Boolean(start || end) : d.precision === "range" ? !datePrecision(start) || !datePrecision(end) || start.slice(0, Math.min(start.length, end.length)) > end.slice(0, Math.min(start.length, end.length)) : datePrecision(start) !== d.precision || Boolean(end)) throw new MilestoneError("请按所选精度填写时间，结束不能早于开始；不知道年份可选时间待补");
  const art = p.artwork || blankMemory().artwork;
  if (!["memory", "memorial", "atlas"].includes(art.kind) || !Array.isArray(art.subjects) || art.subjects.length > 40) throw new MilestoneError("插画素材清单格式无效");
  return { title, notes, category: p.category, members: [...p.members], wholeFamily: p.wholeFamily, date: { precision: d.precision, start, end, approximate: d.approximate, relative }, artwork: { kind: art.kind, subjects: art.subjects.map(s => text(s, 100)).filter(Boolean), referenceNote: text(art.referenceNote, 1500) } };
}
const pointLabel = (s: string) => s.split("-").map((v, i) => `${i ? Number(v) : v}${["年", "月", "日"][i]}`).join("");
export function memoryDateLabel(date: MemoryDate) {
  let label = date.precision === "unknown" ? "时间待补" : date.precision === "range" ? (date.start.length === 4 && date.end.length === 4 ? `${date.start}–${date.end}年` : `${pointLabel(date.start)} — ${pointLabel(date.end)}`) : pointLabel(date.start);
  if (date.approximate && date.precision !== "unknown") label = `约${label}`;
  return date.relative ? `${label} · ${date.relative}` : label;
}
export function memoryGroups(items: Milestone[], order: "newest" | "oldest", person = "", query = "", confirmedYearOrder: ReadonlyMap<string, number> = new Map()) {
  const needle = query.trim().toLocaleLowerCase(), grouped = new Map<string, Milestone[]>();
  for (const item of items) {
    if ((person && (person === "all" ? !item.wholeFamily : !item.wholeFamily && !item.members.includes(person as HealthMember))) || (needle && !`${item.title}\n${item.notes}`.toLocaleLowerCase().includes(needle))) continue;
    const year = item.date.precision === "unknown" ? "unknown" : item.date.start.slice(0, 4);
    grouped.set(year, [...(grouped.get(year) || []), item]);
  }
  return [...grouped].sort(([a], [b]) => a === "unknown" ? 1 : b === "unknown" ? -1 : order === "newest" ? b.localeCompare(a) : a.localeCompare(b)).map(([year, entries]) => {
    const uncertain = entries.some(e => e.date.precision !== "day" || e.date.approximate || Boolean(e.date.relative));
    // Partial dates do not become fictitious Jan 1st dates, nor a non-transitive comparator.
    const sorted = [...entries].sort((a, b) => uncertain ? a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id) : (order === "newest" ? b.date.start.localeCompare(a.date.start) : a.date.start.localeCompare(b.date.start)) || a.id.localeCompare(b.id));
    // A confirmed relative sequence is not a precise date. Only reorder its known slots.
    if (uncertain) {
      const ranked = (item: Milestone) => Number.isSafeInteger(confirmedYearOrder.get(item.id));
      const known = sorted.filter(ranked).sort((a, b) => (order === "newest" ? -1 : 1) * (confirmedYearOrder.get(a.id)! - confirmedYearOrder.get(b.id)!));
      let index = 0;
      sorted.forEach((item, position) => { if (ranked(item)) sorted[position] = known[index++]; });
    }
    return { year, items: sorted, uncertain };
  });
}

type Row = { id: string; version: number; content_json: string; mutation_id: string; created_at: string; updated_at: string; deleted_at: string | null };
const record = (row: Row): Milestone => ({ ...JSON.parse(row.content_json), id: row.id, version: row.version, createdAt: row.created_at, updatedAt: row.updated_at });
export async function listMilestones(db: D1Database, owner: string): Promise<Milestone[]> {
  const result = await db.prepare("SELECT * FROM family_milestones WHERE owner_email=? AND deleted_at IS NULL ORDER BY created_at,id").bind(owner).all<Row>();
  return result.results.map(record);
}
export async function writeMilestone(db: D1Database, owner: string, input: unknown) {
  if (!input || typeof input !== "object") throw new MilestoneError("记录格式无效");
  const p = input as { action: string; id: string; version: number; mutationId: string; content?: MemoryContent };
  if (!["save", "delete"].includes(p.action) || !uuid.test(p.id) || !uuid.test(p.mutationId) || !Number.isSafeInteger(p.version) || p.version < 0 || p.version > 1_000_000) throw new MilestoneError("记录或保存版本无效");
  const content = p.action === "save" ? JSON.stringify(validateMemory(p.content)) : null;
  const existing = await db.prepare("SELECT * FROM family_milestones WHERE owner_email=? AND id=?").bind(owner, p.id).first<Row>();
  if (existing?.mutation_id === p.mutationId && (p.action === "delete" ? Boolean(existing.deleted_at) : !existing.deleted_at && existing.content_json === content)) return p.action === "delete" ? { deleted: true } : { data: record(existing) };
  const now = new Date().toISOString();
  let saved: Row | null;
  if (p.action === "save" && p.version === 0) {
    saved = await db.prepare("INSERT INTO family_milestones (owner_email,id,version,content_json,mutation_id,created_at,updated_at) VALUES (?,?,1,?,?,?,?) ON CONFLICT(owner_email,id) DO NOTHING RETURNING *").bind(owner, p.id, content, p.mutationId, now, now).first<Row>();
  } else if (p.action === "save") {
    saved = await db.prepare("UPDATE family_milestones SET content_json=?,version=version+1,mutation_id=?,updated_at=? WHERE owner_email=? AND id=? AND version=? AND deleted_at IS NULL RETURNING *").bind(content, p.mutationId, now, owner, p.id, p.version).first<Row>();
  } else {
    saved = await db.prepare("UPDATE family_milestones SET deleted_at=?,version=version+1,mutation_id=?,updated_at=? WHERE owner_email=? AND id=? AND version=? AND deleted_at IS NULL RETURNING *").bind(now, p.mutationId, now, owner, p.id, p.version).first<Row>();
  }
  if (!saved) {
    const retried = await db.prepare("SELECT * FROM family_milestones WHERE owner_email=? AND id=?").bind(owner, p.id).first<Row>();
    if (retried?.mutation_id === p.mutationId && (p.action === "delete" ? Boolean(retried.deleted_at) : !retried.deleted_at && retried.content_json === content)) return p.action === "delete" ? { deleted: true } : { data: record(retried) };
    throw new MilestoneError("另一台设备已更改这段往事，未覆盖。请保留输入，取消编辑后刷新查看最新记录。", 409);
  }
  return p.action === "delete" ? { deleted: true } : { data: record(saved) };
}
