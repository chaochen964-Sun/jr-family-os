"use client";
import { useEffect, useRef, useState } from "react";
import { memoryDateLabel, memoryGroups, type Milestone } from "../lib/family-milestones";

type StoryPicture = {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  referenceSrc?: string;
  label?: string;
  detail?: string;
  placement?: "wide" | "small";
};
type StoryIllustration = StoryPicture & {
  memoryId: string;
  kind: "origin" | "portrait" | "home" | "landscape" | "people" | "still-life" | "storm" | "memorial" | "atlas";
  pose?: "upright" | "resting";
  layout?: "right" | "wide" | "small";
  title?: string;
  caption?: string;
  confirmedYearOrder?: number;
  secondary?: StoryPicture;
  gallery?: StoryPicture[];
  closing?: string;
};
type StoryResponse = { items: Milestone[]; illustrations?: StoryIllustration[] };
type OriginalPhoto = { src: string; alt: string; opener: HTMLButtonElement };

function PhotoPreview({ photo, onClose }: { photo: OriginalPhoto; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    const dialog = dialogRef.current!;
    const opener = photo.opener;
    const { scrollX, scrollY } = window;
    const body = document.body;
    const previous = { position: body.style.position, top: body.style.top, left: body.style.left, width: body.style.width };
    // Fixed positioning also prevents background scrolling in mobile Safari.
    Object.assign(body.style, { position: "fixed", top: `-${scrollY}px`, left: `-${scrollX}px`, width: "100%" });
    dialog.showModal();
    return () => {
      dialog.close();
      Object.assign(body.style, previous);
      window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
      opener?.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={dialogRef} className="story-photo-dialog" aria-labelledby="story-photo-title" onClose={event => { if (!event.currentTarget.open) onClose(); }} onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
    <div className="story-photo-header">
      <h3 id="story-photo-title">原照片</h3>
      <button type="button" autoFocus onClick={() => dialogRef.current?.close()} aria-label="关闭照片">关闭</button>
    </div>
    <div className="story-photo-body" aria-busy={status === "loading"}>
      {status !== "error" && <img src={photo.src} alt={photo.alt} data-loading={status === "loading"} onLoad={() => setStatus("ready")} onError={() => setStatus("error")} />}
      {status === "loading" && <p role="status">正在打开照片…</p>}
      {status === "error" && <p role="alert">照片暂时没能打开。<br />请关闭后重试，故事仍在原处。</p>}
    </div>
  </dialog>;
}

// Artwork URLs come from the owner-only response, never a public personal-story bundle.
function safeArtwork(src: string) {
  return typeof src === "string" && /^\/api\/milestone-media\/[a-zA-Z0-9_-]+\.png$/.test(src);
}
function Painting({ picture, onPreview, className = "", priority = false }: { picture: StoryPicture; onPreview: (photo: OriginalPhoto) => void; className?: string; priority?: boolean }) {
  if (!safeArtwork(picture.src)) return null;
  const illustration = <img src={picture.src} alt={picture.alt} width={picture.width || 1448} height={picture.height || 1086} loading={priority ? "eager" : "lazy"} decoding="async" />;
  const reference = picture.referenceSrc && /^\/api\/milestone-reference\/photo-\d+\.jpg$/.test(picture.referenceSrc) ? picture.referenceSrc : null;
  return <figure className={`${className}${picture.placement ? ` story-piece-${picture.placement}` : ""}`}>
    {reference ? <button className="story-photo-trigger" type="button" aria-haspopup="dialog" onClick={event => onPreview({ src: reference, alt: picture.label || picture.alt, opener: event.currentTarget })} aria-label={`查看原照片：${picture.label || picture.alt}`}>{illustration}</button> : illustration}
    {(picture.label || picture.detail) && <figcaption>{picture.label && <span className="story-painting-name">{picture.label}</span>}{picture.detail && <span className="story-painting-detail">{picture.detail}</span>}</figcaption>}
  </figure>;
}
function GrowingLine() {
  return <svg className="story-growing-line" viewBox="0 0 100 1000" preserveAspectRatio="none" aria-hidden="true" fill="none"><path d="M52 0C35 110 71 180 50 285S33 430 53 530S69 700 48 810S44 940 51 1000" /><path className="story-side-line" d="M50 300q-15-16-27-12M51 540q18-22 30-18M48 815q-14-17-23-15" /></svg>;
}
export function FamilyMilestones() {
  const [story, setStory] = useState<StoryResponse | null>(null);
  const [error, setError] = useState(false);
  const [photo, setPhoto] = useState<OriginalPhoto | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/milestones", { cache: "no-store", signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error("unavailable"); return response.json(); })
      .then(data => setStory(data))
      .catch(e => { if (e.name !== "AbortError") setError(true); });
    return () => controller.abort();
  }, []);
  const confirmedYearOrder = new Map((story?.illustrations || []).filter(art => Number.isSafeInteger(art.confirmedYearOrder)).map(art => [art.memoryId, art.confirmedYearOrder!]));
  const groups = memoryGroups(story?.items || [], "newest", "", "", confirmedYearOrder);
  const oldest = [...groups].reverse().find(group => group.year !== "unknown")?.year;
  const artById = new Map((story?.illustrations || []).filter(art => safeArtwork(art.src)).map(art => [art.memoryId, art]));
  return <section className="family-story" aria-labelledby="family-story-title" id="family-life-tree">
    <header className="story-opening">
      <h2 id="family-story-title">我们的<span>家庭故事</span></h2>
      {oldest && <a className="story-start-link" href={`#story-year-${oldest}`}>从起点阅读 <span aria-hidden="true">↓</span></a>}
    </header>
    {error ? <p className="story-status" role="alert">这次没能翻开故事。请刷新页面重试，已保存的往事没有改变。</p> : !story ? <p className="story-status" role="status">正在翻开故事…</p> : !groups.length ? <p className="story-status">这里还没有已保存的家庭故事。</p> : <div className="story-canvas">
      <GrowingLine />
      {groups.map((group, groupIndex) => <section className="story-year" id={`story-year-${group.year}`} key={group.year} aria-label={group.year === "unknown" ? "时间待补的往事" : `${group.year}年的故事`}>
        <h3 className="story-year-mark">{group.year === "unknown" ? "时间待补" : group.year}</h3>
        {group.items.map((item, itemIndex) => {
          const art = artById.get(item.id);
          return <article key={item.id} className={`story-vignette story-${art?.kind || "words"}${art?.pose ? ` story-${art.pose}` : ""}${art?.layout ? ` story-layout-${art.layout}` : ""}${item.category === "medical" ? " story-medical" : ""}`}>
            <div className="story-words">
              <p className="story-date">{memoryDateLabel(item.date)}</p>
              <h4>{art?.title || item.title}</h4>
              <p className="story-sentence">{art?.caption || item.notes}</p>
            </div>
            {art?.kind === "atlas" ? <div className="story-atlas-paintings">{[art, ...(art.gallery || [])].map(picture => <Painting key={picture.src} picture={picture} onPreview={setPhoto} className="story-atlas-piece" />)}</div> : art && <Painting picture={art} onPreview={setPhoto} className="story-picture" priority={groupIndex === 0 && itemIndex === 0} />}
            {art?.secondary && <Painting picture={art.secondary} onPreview={setPhoto} className="story-secondary" />}
            {art?.closing && <p className="story-afterword">{art.closing}</p>}
          </article>;
        })}
      </section>)}
      <p className="story-colophon">故事，从这里生长。</p>
    </div>}
    {photo && <PhotoPreview photo={photo} onClose={() => setPhoto(null)} />}
  </section>;
}
