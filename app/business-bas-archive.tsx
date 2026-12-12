"use client";

import { useEffect, useState } from "react";
import type { Note } from "../lib/notes";

const mailLine = "签署完成邮件：";
// Only the Gmail thread links supplied for these records become clickable.
const emailLink = /^https:\/\/mail\.google\.com\/mail\/u\/\?authuser=[a-z0-9._%+@-]+#all\/[a-f0-9]+$/i;

export function BasArchiveContent({ note }: { note: Note }) {
  const [period, ...stores] = note.body.trim().split(/\r?\n\s*\r?\n/);
  return <details className="annual-detail" open>
    <summary>{note.title.replace(/^店铺 BAS 签署记录｜/, "")}</summary>
    {period.split(/\r?\n/).map((line, i) => <p key={i}>{line}</p>)}
    {stores.map((store, i) => {
      const [name, ...lines] = store.split(/\r?\n/);
      return <section className="annual-invoice" key={i}>
        <h4>{name}</h4>
        {lines.map((line, j) => {
          const href = line.slice(mailLine.length);
          return <p key={j}>{line.startsWith(mailLine) && emailLink.test(href) ? <a className="bas-email" href={href} target="_blank" rel="noopener noreferrer">查看签署邮件</a> : line}</p>;
        })}
      </section>;
    })}
  </details>;
}

export function BusinessBasArchive() {
  const [notes, setNotes] = useState<Note[] | null>(null), [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    void (async () => {
      try {
        const response = await fetch("/api/notes?kind=business_bas", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data.notes)) throw new Error();
        if (!controller.signal.aborted) setNotes(data.notes);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    })();
    return () => controller.abort();
  }, [attempt]);
  return <section className="panel annual-report" aria-labelledby="bas-archive-title">
    <header className="annual-heading"><h3 id="bas-archive-title">季度 BAS 签署记录</h3></header>
    {error ? <div className="annual-feedback"><p role="alert">暂时无法读取 BAS 记录。</p><button type="button" onClick={() => setAttempt(n => n + 1)}>重新读取 BAS 记录</button></div>
      : notes === null ? <p role="status">正在读取 BAS 记录…</p>
      : notes.length === 0 ? <p>暂无已归档的 BAS 签署记录。</p>
      : notes.map(note => <BasArchiveContent key={note.id} note={note} />)}
  </section>;
}
