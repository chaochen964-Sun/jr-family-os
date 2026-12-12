"use client";
import { useEffect, useRef, useState } from "react";
import { CAPTURE_CATEGORIES, emptyCapture, readSmartCapture, reminderShortcutURL, validateCapture, type CaptureDraft } from "../../../lib/smart-capture";
import "../capture.css";

const KEY = "jr-smart-capture-v1";
type Receipt = { draft: CaptureDraft; url: string | null };
type Session = { drafts: CaptureDraft[]; receipt: Receipt | null; reminders: Receipt[]; received: string[] };
const fresh = () => emptyCapture(crypto.randomUUID());
export function SmartCapture() {
  const [session, setSession] = useState<Session | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), [warning, setWarning] = useState("");
  const pending = useRef(false), handoff = useRef<string | null>(null);
  useEffect(() => {
    let restored: Session = { drafts: [fresh()], receipt: null, reminders: [], received: [] };
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
      if (saved && Array.isArray(saved.drafts) && saved.drafts.every((d: CaptureDraft) => typeof d.body === "string" && typeof d.id === "string")) restored = { ...saved, reminders: Array.isArray(saved.reminders) ? saved.reminders : saved.receipt?.url ? [saved.receipt] : [], received: Array.isArray(saved.received) ? saved.received : [] };
    } catch { /* A browser can refuse storage; saving still works. */ }
    setSession(restored);
    const receive = () => {
      const hash = location.hash;
      try {
        const incoming = readSmartCapture(hash, crypto.randomUUID());
        if (!incoming) return;
        setWarning(incoming.warning);
        setSession(previous => {
          if (!previous || previous.received.includes(hash)) return previous;
          return { ...previous, drafts: [...previous.drafts.filter(d => d.body.trim()), incoming.draft], received: [...previous.received, hash] };
        });
      } catch (e) { setError((e as Error).message); }
    };
    receive(); window.addEventListener("hashchange", receive);
    return () => window.removeEventListener("hashchange", receive);
  }, []);
  useEffect(() => {
    if (!session) return;
    try {
      sessionStorage.setItem(KEY, JSON.stringify(session));
      if (session.received.includes(location.hash)) history.replaceState(null, "", location.pathname + location.search);
    } catch { setWarning("浏览器不能暂存草稿，请保存成功后再离开。"); }
    if (handoff.current && session.receipt?.url === handoff.current) {
      const url = handoff.current; handoff.current = null;
      try { window.location.assign(url); } catch { setWarning("JR 已保存，请点下方按钮继续添加手机提醒。"); }
    }
  }, [session]);
  const draft = session?.drafts[0];
  useEffect(() => {
    if (!session?.drafts.some(d => d.body)) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [session?.drafts]);
  function update(patch: Partial<CaptureDraft>) {
    setSession(previous => previous && ({ ...previous, drafts: previous.drafts.map((d, index) => index ? d : { ...d, ...patch }) })); setError("");
  }
  async function save() {
    if (!draft || pending.current) return;
    let valid: CaptureDraft, url: string | null;
    try { valid = validateCapture(draft); url = reminderShortcutURL(valid, location.origin); } catch (e) { setError((e as Error).message); return; }
    pending.current = true; setBusy(true); setError("");
    try {
      const response = await fetch("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "capture", ...valid }) });
      if (response.redirected || response.status === 401) throw new Error("请先登录 JR，原文仍保留在此页面。");
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "保存失败，请重试。");
      if (result.capture?.id !== valid.id) throw new Error("尚未确认保存结果，请保留原文并重试。");
      if (url && /iPhone/i.test(navigator.userAgent)) handoff.current = url;
      setSession(previous => previous && ({ ...previous, drafts: previous.drafts.filter(d => d.id !== valid.id), receipt: { draft: valid, url }, reminders: url ? [...previous.reminders, { draft: valid, url }] : previous.reminders }));
    } catch (e) { setError(e instanceof TypeError ? "网络连接失败，内容已保留，请联网后重试。" : (e as Error).message); }
    finally { pending.current = false; setBusy(false); }
  }
  const receipt = session?.receipt;
  const savedTasks = [...new Set([...(session?.reminders || []).map(r => r.draft.id), ...(receipt && receipt.draft.kind !== "note" ? [receipt.draft.id] : [])])].join(",");
  useEffect(() => {
    if (!savedTasks) return;
    let active = true;
    const refresh = async () => {
      const removed = new Set<string>();
      await Promise.all(savedTasks.split(",").map(async id => {
        try { const response = await fetch(`/api/operations?item=${encodeURIComponent("capture:" + id)}`, { cache: "no-store" }); if (response.status === 404) removed.add(id); } catch { /* Keep receipts on network/auth failure. */ }
      }));
      if (active && removed.size) setSession(previous => previous && ({ ...previous, reminders: previous.reminders.filter(r => !removed.has(r.draft.id)), receipt: previous.receipt && removed.has(previous.receipt.draft.id) ? null : previous.receipt }));
    };
    void refresh(); window.addEventListener("focus", refresh); window.addEventListener("pageshow", refresh);
    return () => { active = false; window.removeEventListener("focus", refresh); window.removeEventListener("pageshow", refresh); };
  }, [savedTasks]);
  function dismissReminder(id: string) { setSession(previous => previous && ({ ...previous, reminders: previous.reminders.filter(r => r.draft.id !== id) })); }
  return <main className="ops-page jr-capture">
    <header className="capture-heading"><img src="/jr-ring-logo.png" width="64" height="64" alt="" /><div><h1>JR 智能随手记</h1><p>说一句，安排好。</p></div><a href="/?view=today">返回 JR</a></header>
    {receipt && <section className="capture-receipt" aria-live="polite"><h2>已保存到 JR</h2><p>{receipt.draft.kind === "note" ? "备忘录" : "待办与日程"} · {receipt.draft.title}</p></section>}
    {session?.reminders.map(r => <section className="capture-receipt" key={r.draft.id}><h2>手机提醒尚未确认</h2><p>{r.draft.title} · {r.draft.date} {r.draft.time}</p><a className="capture-primary" href={r.url!}>添加到 iPhone 提醒事项</a><p>JR 保存不等于提醒已设置。若没有自动打开，请点上方按钮；在快捷指令中确认，看到「已添加到提醒事项」后再点下面的确认按钮。请勿重复添加。</p><div className="capture-receipt-actions"><button type="button" onClick={() => dismissReminder(r.draft.id)}>已在手机添加</button><button type="button" onClick={() => dismissReminder(r.draft.id)}>暂不添加</button></div><p className="capture-hint">JR 记录已经保存。日期或完成状态需要在两处分别更新。</p></section>)}
    {draft && <form className="notes-editor capture-editor capture-smart" onSubmit={e => { e.preventDefault(); void save(); }}><fieldset disabled={busy}>
      <p className="capture-intro">核对识别结果，然后保存。时间均为布里斯班时间。</p>
      <label htmlFor="smart-title">事项标题</label><input id="smart-title" required maxLength={240} value={draft.title} onChange={e => update({ title: e.target.value })} />
      <div className="capture-columns"><div><label htmlFor="smart-kind">保存为</label><select id="smart-kind" value={draft.kind} onChange={e => update({ kind: e.target.value as CaptureDraft["kind"], remind: false })}><option value="task">待办</option><option value="event">日程</option><option value="note">备忘录</option></select></div><div><label htmlFor="smart-category">分类</label><select id="smart-category" value={draft.category} onChange={e => update({ category: e.target.value })}>{CAPTURE_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></div></div>
      {draft.kind !== "note" && <><div className="capture-columns"><div><label htmlFor="smart-date">日期</label><input id="smart-date" type="date" value={draft.date} onChange={e => update({ date: e.target.value, ...(!e.target.value ? { time: "", remind: false } : {}) })} /></div><div><label htmlFor="smart-time">时间</label><input id="smart-time" type="time" disabled={!draft.date} value={draft.time} onChange={e => update({ time: e.target.value, ...(!e.target.value ? { remind: false } : {}) })} /></div></div><label className="capture-check"><input type="checkbox" checked={draft.remind} disabled={!draft.date || !draft.time} onChange={e => update({ remind: e.target.checked })} />保存后继续添加 iPhone 提醒</label>{(!draft.date || !draft.time) && <p className="capture-hint">补全日期和时间后，可以设置手机提醒。</p>}</>}
      <label htmlFor="smart-body">口述原文</label><textarea id="smart-body" required rows={3} maxLength={12000} value={draft.body} onChange={e => update({ body: e.target.value })} />
      <button type="submit" disabled={!draft.body.trim()}>{busy ? "正在保存…" : draft.remind ? "保存到 JR 并继续设置提醒" : "保存到 JR"}</button>
      {(session?.drafts.length || 0) > 1 && <p>还有 {session!.drafts.length - 1} 条口述等待确认，保存后继续。</p>}
    </fieldset></form>}
    {error && <div className="ops-error" role="alert">{error}{error.includes("登录") && <p><a href="/signin-with-chatgpt?return_to=%2Fcapture%2Fsmart" target="_top">登录 JR</a></p>}</div>}
    {warning && <p className="ops-warning" role="status">{warning}</p>}
    {!draft && session && <button className="capture-next" onClick={() => setSession(previous => previous && ({ ...previous, drafts: [fresh()] }))}>再记一条</button>}
    <details className="capture-install" open={!draft?.body && !receipt}><summary>安装「JR智能随手记」</summary><ol><li>iPhone 已开启 Apple 智能，并在 Safari 登录 JR。</li><li><a href="/shortcuts/JR-Smart-Capture.shortcut" download="JR智能随手记.shortcut">下载快捷指令</a>，用「快捷指令」打开并添加。保留名称「JR智能随手记」。</li><li>运行后允许听写和使用模型。手机提醒会写入默认提醒事项列表，首次需授权。</li></ol><p>使用：说话 → 核对分类和时间 → 保存到 JR → 有需要时添加手机提醒。识别由 Apple 智能完成，结果需核对。提醒通知受手机通知和专注模式设置影响。</p><p><a href="/capture">只记原文</a></p></details>
  </main>;
}
