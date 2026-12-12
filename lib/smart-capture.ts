import { NoteError, validateNoteDraft } from "./notes.ts";

export const CAPTURE_CATEGORIES = ["房屋维护", "阅读", "家庭", "工作", "财务", "其他"] as const;
export type CaptureDraft = { id: string; title: string; body: string; kind: "note" | "task" | "event"; category: string; date: string; time: string; remind: boolean };
export const emptyCapture = (id: string): CaptureDraft => ({ id, title: "", body: "", kind: "note", category: "其他", date: "", time: "", remind: false });
export function validCaptureDate(date: string, time = "") {
  return (!date || (/^20\d{2}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date))
    && (!time || (!!date && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)));
}
export function captureDue(draft: CaptureDraft) {
  return draft.kind === "note" || !draft.date ? null : draft.date + (draft.time ? `T${draft.time}:00+10:00` : "");
}
export function validateCapture(value: unknown): CaptureDraft {
  const v = value as CaptureDraft;
  const note = validateNoteDraft({ ...v, version: 0 });
  if (!note.title || note.title.length > 240) throw new NoteError("请填写标题，最多 240 字");
  if (!["note", "task", "event"].includes(v.kind) || !CAPTURE_CATEGORIES.includes(v.category as typeof CAPTURE_CATEGORIES[number])) throw new NoteError("请选择保存方式和分类");
  if (typeof v.date !== "string" || typeof v.time !== "string" || !validCaptureDate(v.date, v.time)) throw new NoteError("日期或时间无效，请重新选择");
  if (typeof v.remind !== "boolean" || (v.remind && (v.kind === "note" || !v.date || !v.time))) throw new NoteError("手机提醒需要完整的日期和时间");
  if (v.remind && Date.parse(captureDue(v)!) <= Date.now()) throw new NoteError("提醒时间已经过去，请选择未来的时间");
  return { id: note.id, title: note.title, body: note.body, kind: v.kind, category: v.category, date: v.date, time: v.time, remind: v.remind };
}
// Model output is a suggestion. Preserve dictation separately and leave uncertain dates blank.
export function readSmartCapture(hash: string, id: string): { draft: CaptureDraft; warning: string } | null {
  const params = new URLSearchParams(hash.replace(/^#/, "")), body = params.get("text");
  if (!body?.trim()) return null;
  if (body.length > 12000) throw new NoteError("口述超过 12,000 字，请从剪贴板分段粘贴");
  const draft = { ...emptyCapture(id), body, title: body.trim().split(/\r?\n/)[0].slice(0, 80) };
  let warning = "";
  try {
    const response = (params.get("model") || "{}").trim();
    const model = JSON.parse(response.match(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i)?.[1] ?? response);
    if (!model || typeof model !== "object" || Array.isArray(model)) throw new Error();
    if (["task", "event", "note"].includes(model.kind)) draft.kind = model.kind;
    if (CAPTURE_CATEGORIES.includes(model.category)) draft.category = model.category;
    if (typeof model.title === "string" && model.title.trim()) draft.title = model.title.trim().slice(0, 240);
    const date = typeof model.date === "string" ? model.date : "", time = typeof model.time === "string" ? model.time : "";
    if (draft.kind !== "note" && validCaptureDate(date, time)) { draft.date = date; draft.time = time; }
    else if (date || time) warning = "识别出的时间不完整或无效，请手动确认。";
    draft.remind = !!draft.date && !!draft.time && model.remind !== false && model.remind !== "false";
    if (draft.remind && Date.parse(captureDue(draft)!) <= Date.now()) { draft.remind = false; warning = "识别出的时间已经过去，请核对日期后再开启提醒。"; }
  } catch { warning = "自动分类结果未能读取，口述原文已保留，请选择分类和时间。"; }
  return { draft, warning };
}
export function reminderShortcutURL(draft: CaptureDraft, siteOrigin: string) {
  validateCapture(draft);
  if (!draft.remind) return null;
  const payload = { title: `[${draft.category}] ${draft.title}`, due: captureDue(draft), body: `${draft.body}\n\nJR记录：${draft.id}\n${siteOrigin}/?view=today` };
  return `shortcuts://run-shortcut?name=${encodeURIComponent("JR智能随手记")}&input=text&text=${encodeURIComponent(JSON.stringify(payload))}`;
}

export async function saveCapture(db: D1Database, owner: string, input: unknown) {
  const d = validateCapture(input), title = `[${d.category}] ${d.title}`, now = new Date().toISOString(), source = `${owner}:manual`, task = `capture:${d.id}`;
  const due = captureDue(d), isNote = d.kind === "note";
  // One receipt note, and optionally one real agenda item, committed together.
  // Stable IDs let retries return the existing result without duplicating tasks.
  const statements = isNote ? [] : [
    db.prepare("INSERT INTO ops_sources (id,owner_email,provider,label,status) VALUES (?,?,'manual','我的安排','connected') ON CONFLICT(id) DO NOTHING").bind(source, owner),
    db.prepare(`INSERT INTO ops_items (id,source_id,owner_email,external_id,title,body,occurred_at,kind,status,next_step,due_at,end_at,updated_at)
      SELECT ?,?,?,?,?,?,?,?,'todo','',?,NULL,? WHERE NOT EXISTS (SELECT 1 FROM ops_notes WHERE id=?) AND NOT EXISTS (SELECT 1 FROM ops_deleted_items WHERE id=? AND owner_email=?) ON CONFLICT(id) DO NOTHING`)
      .bind(task, source, owner, task, title, d.body, now, d.kind, due, now, d.id,task,owner),
  ];
  statements.push(db.prepare("INSERT INTO ops_notes (id,owner_email,title,body,version,task_id,created_at,updated_at) SELECT ?,?,?,?,1,?,?,? WHERE NOT EXISTS (SELECT 1 FROM ops_deleted_items WHERE id=? AND owner_email=?) ON CONFLICT(id) DO NOTHING").bind(d.id, owner, title, d.body, isNote ? null : task, now, now,task,owner));
  await db.batch(statements);
  const saved = await db.prepare("SELECT id,title,body,task_id FROM ops_notes WHERE id=? AND owner_email=? AND kind='note'").bind(d.id, owner).first<{ id: string; title: string; body: string; task_id: string | null }>();
  if (!saved) throw new NoteError("此记录无法访问", 404);
  let matches = saved.title === title && saved.body === d.body && saved.task_id === (isNote ? null : task);
  if (!isNote) {
    const item = await db.prepare("SELECT due_at,kind FROM ops_items WHERE id=? AND owner_email=?").bind(task, owner).first<{ due_at: string | null; kind: string }>();
    matches = matches && !!item && item.due_at === due && item.kind === d.kind;
  }
  if (!matches) throw new NoteError("这条记录已经保存过，内容与当前输入不同。请到 JR 核对后修改，避免重复创建。", 409);
  return { id: saved.id, kind: d.kind, dueAt: due };
}
