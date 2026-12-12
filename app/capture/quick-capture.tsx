"use client";
import { useEffect, useRef, useState } from "react";
import { captureText, mergeCaptureDraft, NOTE_BODY_LIMIT, restoreNoteDraft, type NoteDraft } from "../../lib/notes";
import "./capture.css";

const DRAFT_KEY = "jr-quick-capture-draft-v1";
const fresh = (): NoteDraft => ({ id: crypto.randomUUID(), title: "", body: "", version: 0 });

export function QuickCapture() {
  const [draft, setDraft] = useState<NoteDraft | null>(null), [busy, setBusy] = useState(false);
  const [error, setError] = useState(""), [message, setMessage] = useState(""), [warning, setWarning] = useState("");
  const [needsLogin, setNeedsLogin] = useState(false);
  const pending = useRef(false), clearFragment = useRef<string | null>(null), reloadAfterSave = useRef(false), canReload = useRef(false);

  useEffect(() => {
    let previous: NoteDraft | null = null;
    try { previous = restoreNoteDraft(sessionStorage.getItem(DRAFT_KEY)); } catch { /* Saving remains available without local storage. */ }
    let next = previous || fresh();
    try {
      const incoming = captureText(window.location.hash);
      next = mergeCaptureDraft(previous, incoming, next.id);
      clearFragment.current = incoming !== null ? window.location.hash : null;
      if (previous?.body.trim() && incoming && previous.body !== incoming) setMessage("已保留上次未保存的草稿，并在末尾追加这次口述。请确认后保存。");
      else if (incoming) setMessage("口述已带入。请检查文字，再保存到 JR。");
      else if (previous?.body) setMessage("已恢复此标签页未保存的草稿。");
    } catch (e) { setError((e as Error).message); }
    setDraft(next);
  }, []);

  useEffect(() => {
    if (!draft) return;
    canReload.current = !draft.body;
    try {
      if (draft.body) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); else sessionStorage.removeItem(DRAFT_KEY);
      canReload.current = true;
      // Clear handed-off text only after a recoverable tab-local draft exists.
      if (clearFragment.current) {
        if (location.hash === clearFragment.current) history.replaceState(null, "", location.pathname + location.search);
        clearFragment.current = null;
      }
      setWarning("");
    } catch { setWarning("此浏览器不能暂存草稿，请保存成功后再离开。"); }
  }, [draft]);

  useEffect(() => {
    const receive = () => {
      if (!new URLSearchParams(location.hash.slice(1)).has("text")) return;
      // Safari may reuse an existing tab. Wait for an in-flight save before
      // reloading so the stored draft and the new fragment both survive.
      reloadAfterSave.current = true;
      if (!pending.current) {
        if (canReload.current) { reloadAfterSave.current = false; location.reload(); }
        else setError("浏览器不能暂存草稿。请先保存当前内容，保存成功后再接收新口述。");
      }
    };
    window.addEventListener("hashchange", receive);
    return () => window.removeEventListener("hashchange", receive);
  }, []);
  useEffect(() => {
    if (!busy && reloadAfterSave.current) {
      if (canReload.current) { reloadAfterSave.current = false; location.reload(); }
      else setError("浏览器不能暂存草稿。请先保存当前内容，保存成功后再接收新口述。");
    }
  }, [busy, draft]);

  useEffect(() => {
    if (!draft?.body) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [draft?.body]);

  async function save() {
    if (!draft?.body.trim() || pending.current) return;
    pending.current = true; setBusy(true); setError(""); setMessage(""); setNeedsLogin(false);
    try {
      const response = await fetch("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save", ...draft }) });
      if (response.status === 401 || response.redirected) { setNeedsLogin(true); throw new Error("请先登录 JR。当前文字仍保留，也可以复制后再登录。"); }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "保存失败，请重试。");
      if (!result.note || result.note.id !== draft.id) throw new Error("尚未确认保存结果，请保留文字并重试。");
      setDraft(fresh()); setMessage("已保存到 JR 的「待办与接入 → 备忘录」，手机和电脑都能查看。你可以继续记下一条。");
    } catch (e) { setError(e instanceof TypeError ? "网络连接失败，文字已保留，请联网后重试。" : (e as Error).message); }
    finally { pending.current = false; setBusy(false); }
  }

  return <main className="ops-page jr-capture">
    <header className="capture-heading"><img src="/jr-ring-logo.png" width="64" height="64" alt="" /><div><h1>JR 随手记</h1><p>先记下来，稍后再安排。</p></div><a href="/?view=today">查看备忘录</a></header>
    <form className="notes-editor capture-editor" onSubmit={event => { event.preventDefault(); void save(); }}>
      <fieldset disabled={busy || !draft}>
        <label htmlFor="capture-body">想记下什么？</label>
        <textarea id="capture-body" required rows={8} maxLength={NOTE_BODY_LIMIT} value={draft?.body || ""} placeholder="输入、粘贴，或点 iPhone 键盘上的麦克风说一句话……" onChange={event => { setDraft(previous => previous && { ...previous, body: event.target.value }); setMessage(""); }} />
        <div className="capture-meta"><span>{draft?.body.length || 0} / 12,000 字</span><span>{draft?.body ? "尚未保存" : "保存后同步到 JR"}</span></div>
        <button type="submit" disabled={!draft?.body.trim()}>{busy ? "正在保存…" : "保存到 JR"}</button>
      </fieldset>
    </form>
    {message && <p className="notes-notice jr-action-feedback" role="status">{message}</p>}
    {error && <div className="ops-error" role="alert"><p>{error}</p>{needsLogin && <a href="/signin-with-chatgpt?return_to=%2Fcapture" target="_top">登录后继续</a>}</div>}
    {warning && <p className="ops-warning" role="status">{warning}</p>}
    <p className="capture-hint">此入口只保存原文。需要自动分类和手机提醒？<a href="/capture/smart">使用「JR 智能随手记」</a>。</p>
    <details className="capture-install"><summary>安装手机快捷指令</summary><ol><li>先在 iPhone Safari 登录此 JR 网站。</li><li><a href="/shortcuts/JR-Quick-Note.shortcut" download="JR随手记.shortcut">下载「JR 随手记」</a>，用「快捷指令」打开并添加。</li><li>在快捷指令详情中选择「添加到主屏幕」。</li></ol><p>使用：点快捷指令 → 说话 → 点完成 → 在这里确认保存。首次使用需允许麦克风与语音识别。如果登录后文字没有带入，长按输入框粘贴即可，口述内容已复制到剪贴板。</p></details>
  </main>;
}
