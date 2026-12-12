export type Note = {
  id: string; title: string; body: string; version: number;
  kind: NoteKind;
  task_id: string | null; created_at: string; updated_at: string;
};
export type NoteDraft = { id: string; title: string; body: string; version: number };
export type NoteKind = "note" | "weekly_report" | "business_bas";
export function noteKind(value: unknown): NoteKind {
  if (value === undefined || value === null || value === "note") return "note";
  if (value === "weekly_report" || value === "business_bas") return value;
  throw new NoteError("记录类型无效");
}
export const NOTE_BODY_LIMIT = 12000;
export const NOTE_TITLE_LIMIT = 300;
// Shortcuts hands text to the browser fragment, never a query string or an auto-save.
export function captureText(hash: string): string | null {
  const text = new URLSearchParams(hash.replace(/^#/, "")).get("text");
  if (text === null || !text.trim()) return null;
  if (text.length > NOTE_BODY_LIMIT) throw new Error("这次口述超过 12,000 字，请从剪贴板分段粘贴保存。");
  return text;
}
export function mergeCaptureDraft(previous: NoteDraft | null, incoming: string | null, id: string): NoteDraft {
  const draft = previous || { id, title: "", body: "", version: 0 };
  if (!incoming || draft.body === incoming) return draft;
  const body = draft.body.trim() ? `${draft.body}\n\n${incoming}` : incoming;
  if (body.length > NOTE_BODY_LIMIT) throw new Error("当前草稿加上新口述超过 12,000 字。请先保存草稿，再从剪贴板粘贴新口述。");
  return { ...draft, body };
}
export class NoteError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}
export function validateNoteIdentity(value: unknown): { id: string; version: number } {
  const v = value as NoteDraft | null;
  if (!v || typeof v.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.id)
    || !Number.isSafeInteger(v.version) || v.version < 0 || v.version > 1_000_000_000) throw new NoteError("备忘录标识无效，请重新打开页面");
  return { id: v.id, version: v.version };
}
export function validateNoteDraft(value: unknown): NoteDraft {
  const identity = validateNoteIdentity(value), v = value as NoteDraft;
  if (typeof v.title !== "string" || v.title.length > NOTE_TITLE_LIMIT || typeof v.body !== "string" || v.body.length > NOTE_BODY_LIMIT)
    throw new NoteError("标题最多 300 字，正文最多 12,000 字");
  if (!v.body.trim()) throw new NoteError("请先写下备忘内容");
  return { ...identity, title: v.title.trim(), body: v.body };
}
export function restoreNoteDraft(raw: string | null): NoteDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw), identity = validateNoteIdentity(value);
    if (typeof value.title !== "string" || value.title.length > NOTE_TITLE_LIMIT || typeof value.body !== "string" || value.body.length > NOTE_BODY_LIMIT) return null;
    // A local draft may contain only a title; unlike a server save, it need not be complete.
    return { ...identity, title: value.title, body: value.body };
  } catch { return null; }
}
export function noteTitle(note: Pick<Note, "title" | "body">) {
  return note.title || note.body.trim().split(/\r?\n/)[0].slice(0, NOTE_TITLE_LIMIT);
}
// Compatibility for the one confirmed report previously saved as a memo.
// Reading never rewrites its text, dates or version; the first report edit stores kind explicitly.
const legacyBasTitle = "店铺 BAS 签署记录｜2026 年 7–9 月";
// The signed BAS memo stays in the original private row; only its visible destination changes.
const reportKind = `CASE WHEN kind='business_bas' OR (kind='note' AND task_id IS NULL
  AND title='${legacyBasTitle}' AND instr(body,'期间：2026-07-01 至 2026-09-30')>0
  AND instr(body,'签署完成邮件：')>0) THEN 'business_bas'
  WHEN kind='weekly_report' OR (kind='note' AND task_id IS NULL
  AND title='AI Chief of Staff｜总管周报 2026.09.21–09.27'
  AND instr(body,'本周一句话总览')>0) THEN 'weekly_report' ELSE 'note' END`;
const fields = `id,title,body,version,task_id,created_at,updated_at,${reportKind} AS kind`;
export async function getNote(db: D1Database, owner: string, id: string, kind: NoteKind = "note") {
  return db.prepare(`SELECT ${fields} FROM ops_notes WHERE id=? AND owner_email=? AND (${reportKind})=?`).bind(id, owner, kind).first<Note>();
}
export async function listNotes(db: D1Database, owner: string, offset: number, kind: NoteKind = "note") {
  const order = kind === "weekly_report" ? "created_at" : "updated_at";
  const result = await db.prepare(`SELECT ${fields} FROM ops_notes WHERE owner_email=? AND (${reportKind})=? ORDER BY ${order} DESC,id DESC LIMIT 21 OFFSET ?`).bind(owner, kind, offset).all<Note>();
  return { notes: result.results.slice(0, 20), hasMore: result.results.length > 20 };
}
export async function saveNote(db: D1Database, owner: string, input: unknown, kind: NoteKind = "note") {
  const draft = validateNoteDraft(input), now = new Date().toISOString();
  if (kind === "business_bas" || (kind === "note" && draft.title === legacyBasTitle))
    throw new NoteError("这份 BAS 已归入「经营 → 店铺税务」。未写入备忘录。", 409);
  if (kind === "note" && draft.title === "AI Chief of Staff｜总管周报 2026.09.21–09.27" && draft.body.includes("本周一句话总览"))
    throw new NoteError("这份周报已归入「总管周报」，请到该栏目编辑。当前输入仍保留。", 409);
  if (draft.version === 0) {
    // A stable client ID makes retries safe when a save response is lost.
    await db.prepare("INSERT INTO ops_notes (id,owner_email,title,body,kind,version,created_at,updated_at) SELECT ?,?,?,?,?,1,?,? WHERE NOT EXISTS (SELECT 1 FROM ops_deleted_items WHERE id IN (?,?) AND owner_email=?) ON CONFLICT(id) DO NOTHING")
      .bind(draft.id, owner, draft.title, draft.body, kind, now, now,`note:${draft.id}`,`capture:${draft.id}`,owner).run();
  }
  let current = await getNote(db, owner, draft.id, kind);
  if (!current) throw new NoteError("这条备忘录不存在或无法访问", 404);
  if (current.task_id) throw new NoteError("这条备忘录已转为待办，请在待办里继续修改；当前输入可以另存为新备忘", 409);
  if (current.title === draft.title && current.body === draft.body) return current;
  const result = await db.prepare(`UPDATE ops_notes SET title=?,body=?,kind=?,version=version+1,updated_at=? WHERE id=? AND owner_email=? AND version=? AND task_id IS NULL AND (${reportKind})=?`)
    .bind(draft.title, draft.body, kind, now, draft.id, owner, draft.version, kind).run();
  if (!result.meta.changes) throw new NoteError("另一处已更新这条备忘录。你的输入仍保留，请刷新列表核对，或另存为新备忘", 409);
  current = await getNote(db, owner, draft.id, kind);
  return current!;
}
export async function convertNote(db: D1Database, owner: string, input: unknown) {
  const { id, version } = validateNoteIdentity(input);
  const current = await getNote(db, owner, id);
  if (!current) throw new NoteError("这条备忘录不存在或无法访问", 404);
  if (current.task_id) return { note: current, alreadyConverted: true };
  if (current.version !== version) throw new NoteError("备忘录已有新内容，请刷新列表后再转为待办", 409);
  const sourceId = `${owner}:manual`, taskId = `note:${id}`, now = new Date().toISOString();
  // D1 batch is transactional. The version check and deterministic task ID protect
  // against simultaneous edits, double taps and ambiguous network retries.
  await db.batch([
    db.prepare("INSERT INTO ops_sources (id,owner_email,provider,label,status) VALUES (?,?,'manual','我的安排','connected') ON CONFLICT(id) DO NOTHING").bind(sourceId, owner),
    db.prepare(`INSERT INTO ops_items (id,source_id,owner_email,external_id,title,body,occurred_at,kind,status,next_step,due_at,end_at,updated_at)
      SELECT ?,?,owner_email,?,?,body,?,'task','new','',NULL,NULL,? FROM ops_notes
      WHERE id=? AND owner_email=? AND version=? AND task_id IS NULL AND (${reportKind})='note' ON CONFLICT(id) DO NOTHING`)
      .bind(taskId, sourceId, taskId, noteTitle(current), now, now, id, owner, version),
    db.prepare(`UPDATE ops_notes SET task_id=?,version=version+1,updated_at=? WHERE id=? AND owner_email=? AND version=? AND task_id IS NULL AND (${reportKind})='note'
      AND EXISTS (SELECT 1 FROM ops_items WHERE id=? AND source_id=? AND owner_email=?)`)
      .bind(taskId, now, id, owner, version, taskId, sourceId, owner),
  ]);
  const saved = await getNote(db, owner, id);
  if (!saved?.task_id) throw new NoteError("备忘录已在另一处更新，未转换。请刷新列表核对后重试", 409);
  return { note: saved, alreadyConverted: false };
}
