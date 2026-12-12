"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { agendaScrollBehavior } from "../lib/atelier-motion";
import { NOTE_BODY_LIMIT, NOTE_TITLE_LIMIT, noteTitle, restoreNoteDraft, type Note, type NoteDraft } from "../lib/notes";

const DRAFT_KEY = "jr-notes-unsaved-draft-v1";
const fresh = (): NoteDraft => ({ id: crypto.randomUUID(), title: "", body: "", version: 0 });
const stamp = (value: string) => new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Australia/Brisbane" }).format(new Date(value));
async function send(payload: unknown) {
  const response = await fetch("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const value = await response.json();
  if (!response.ok) throw Object.assign(new Error(value.error || "保存未完成，请重试"), { status: response.status });
  return value as { note: Note; alreadyConverted?: boolean };
}
export function NotesPanel({ onTaskOpen, refreshKey = 0 }: { onTaskOpen: (id: string) => Promise<void>; refreshKey?: number }) {
  const [notes, setNotes] = useState<Note[]>([]), [draft, setDraft] = useState<NoteDraft | null>(null);
  const [dirty, setDirty] = useState(false), [loading, setLoading] = useState(true), [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState(""), [conflict, setConflict] = useState(false), [draftWarning, setDraftWarning] = useState("");
  const pending = useRef(false), requestNumber = useRef(0), editorRef = useRef<HTMLTextAreaElement>(null);
  const load = useCallback(async (offset = 0) => {
    const request = ++requestNumber.current;
    setLoading(true);
    try {
      const response = await fetch(`/api/notes?offset=${offset}`, { cache: "no-store" });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || "备忘录读取失败");
      if (request !== requestNumber.current) return;
      setNotes(previous => offset ? [...previous, ...value.notes.filter((n: Note) => !previous.some(p => p.id === n.id))] : value.notes);
      setHasMore(value.hasMore); setLoadError("");
    } catch (e) { if (request === requestNumber.current) setLoadError((e as Error).message); }
    finally { if (request === requestNumber.current) setLoading(false); }
  }, []);
  /* Browser-only draft hydration must follow SSR; storage write failures and
     an explicit parent refresh synchronize with storage and server records. */
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    let restored: NoteDraft | null = null;
    try { restored = restoreNoteDraft(sessionStorage.getItem(DRAFT_KEY)); } catch { /* Storage may be unavailable in private mode. */ }
    setDraft(restored || fresh());
    if (restored) { setDirty(true); setMessage("已恢复这台设备未保存的草稿，请点保存同步到 JR。"); }
    void load();
  }, [load]);
  useEffect(() => {
    if (!draft) return;
    try {
      if (dirty) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); else sessionStorage.removeItem(DRAFT_KEY);
      setDraftWarning("");
    } catch { setDraftWarning(dirty ? "此浏览器不能暂存草稿，请保存成功后再离开。" : ""); }
  }, [draft, dirty]);
  useEffect(() => { if (refreshKey) void load(); }, [refreshKey, load]);
  /* eslint-enable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible" && !pending.current) void load(); };
    window.addEventListener("focus", refresh); document.addEventListener("visibilitychange", refresh);
    return () => { window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [load]);
  function change(field: "title" | "body", value: string) {
    setDraft(previous => previous && ({ ...previous, [field]: value })); setDirty(true); setMessage("");
  }
  function startEdit(note?: Note) {
    if (dirty && !window.confirm("当前还有未保存的输入。放弃这些修改吗？")) return;
    setDraft(note ? { id: note.id, title: note.title, body: note.body, version: note.version } : fresh());
    setDirty(false); setError(""); setMessage(""); setConflict(false);
    editorRef.current?.focus(); editorRef.current?.scrollIntoView({ block: "center", behavior: agendaScrollBehavior() });
  }
  async function save() {
    if (!draft || pending.current) return;
    pending.current = true; setBusy(true); setError(""); setMessage(""); setConflict(false);
    try {
      const value = await send({ action: "save", ...draft });
      setNotes(previous => [value.note, ...previous.filter(n => n.id !== value.note.id)]);
      setDraft(fresh()); setDirty(false); setMessage("已保存到 JR，手机和电脑均可查看。尚未添加待办。");
      void load();
    } catch (e) { setError((e as Error).message); setConflict((e as { status?: number }).status === 409); }
    finally { pending.current = false; setBusy(false); }
  }
  async function convert(note: Note) {
    if (pending.current) return;
    if (draft?.id === note.id && dirty) { setError("这条备忘录还有未保存的修改，请先保存后再转为待办。"); return; }
    if (!window.confirm(`把“${noteTitle(note).slice(0, 60)}”添加为待办？\n原文会保留；默认待确认、不设日期，不会发送提醒。`)) return;
    pending.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const value = await send({ action: "convert", id: note.id, version: note.version });
      setNotes(previous => previous.map(n => n.id === value.note.id ? value.note : n));
      if (draft?.id === note.id) { setDraft(fresh()); setDirty(false); }
      setMessage("已添加为待办，分类为「待确认」。可在日历的「待安排日期」里安排时间。");
      await onTaskOpen(value.note.task_id!);
    } catch (e) { setError((e as Error).message); void load(); }
    finally { pending.current = false; setBusy(false); }
  }
  return <section className="notes-panel" aria-labelledby="notes-title">
    <div className="notes-heading"><div><h2 id="notes-title">备忘录 <span>Notes</span></h2><p>先记下来，需要做时再转为待办。备忘本身不进入日历或提醒。</p></div><button type="button" className="notes-secondary" disabled={busy || loading} onClick={() => void load()}>刷新备忘录</button></div>
    <form className="notes-editor" onSubmit={event => { event.preventDefault(); void save(); }}>
      <fieldset disabled={busy || !draft}>
        <label>标题（可不填）<input value={draft?.title || ""} onChange={event => change("title", event.target.value)} maxLength={NOTE_TITLE_LIMIT} placeholder="例如：下次采购时顺便看看" /></label>
        <label>备忘内容<textarea ref={editorRef} required rows={5} value={draft?.body || ""} onChange={event => change("body", event.target.value)} maxLength={NOTE_BODY_LIMIT} placeholder="想到什么先写在这里，不必现在安排时间……" /></label>
        <div className="notes-editor-footer"><span>{draft?.body.length || 0} / {NOTE_BODY_LIMIT.toLocaleString()} 字{dirty ? " · 尚未保存到 JR" : ""}</span><div className="notes-actions">{draft && draft.version > 0 && <button type="button" className="notes-secondary" onClick={() => startEdit()}>取消编辑</button>}<button type="submit" disabled={!draft?.body.trim()}>{busy ? "处理中…" : draft && draft.version > 0 ? "保存修改" : "保存备忘录"}</button></div></div>
      </fieldset>
    </form>
    {draftWarning && <p className="ops-warning">{draftWarning}</p>}
    {error && <div className="ops-error" role="alert"><p>{error}</p>{conflict && <button disabled={busy} onClick={() => { setDraft(previous => previous && ({ ...previous, id: crypto.randomUUID(), version: 0 })); setDirty(true); setConflict(false); setError(""); setMessage("当前输入已保留为新草稿，请点保存备忘录。"); }}>保留输入，另存为新备忘</button>}</div>}
    {message && <p className="notes-notice jr-action-feedback" key={message} role="status">{message}</p>}
    {loadError && <p className="ops-error" role="alert">{loadError} <button type="button" disabled={loading} onClick={() => void load()}>重试读取</button></p>}
    {loading && !notes.length ? <p>正在读取备忘录…</p> : !notes.length && !loadError ? <p className="notes-empty">还没有备忘录。上面写好后点「保存备忘录」。</p> : null}
    <div className="notes-list">{notes.map(note => <article className="note-card" key={note.id}>
      <div className="note-meta"><span>{note.task_id ? "已转为待办 · 原文留存" : "仅备忘"}</span><time dateTime={note.updated_at}>{stamp(note.updated_at)}</time></div>
      <h3>{noteTitle(note)}</h3><p className="note-content">{note.body}</p>
      <div className="notes-actions">{note.task_id ? <button type="button" disabled={busy} onClick={() => void onTaskOpen(note.task_id!)}>查看对应待办 →</button> : <><button type="button" className="notes-secondary" disabled={busy} onClick={() => startEdit(note)}>编辑</button><button type="button" disabled={busy} onClick={() => void convert(note)}>转为待办 →</button></>}</div>
    </article>)}</div>
    {hasMore && <button className="notes-more notes-secondary" disabled={loading || busy} onClick={() => void load(notes.length)}>{loading ? "正在读取…" : "查看更多备忘录"}</button>}
  </section>;
}
