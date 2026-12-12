import { MilestoneError } from "./family-milestones.ts";

export type StoryFile = { kind: "media" | "reference"; name: string; sha256: string; size: number };
export type StoryPicture = { src: string; alt: string; width: number; height: number; referenceSrc?: string; label?: string; detail?: string; placement?: "wide" | "small" };
export type StoryIllustration = StoryPicture & { memoryId: string; kind: string; pose?: string; layout?: string; title?: string; caption?: string; confirmedYearOrder?: number; secondary?: StoryPicture; gallery?: StoryPicture[]; closing?: string };
export type StoryManifest = { schema: 1; illustrations: StoryIllustration[]; files: StoryFile[] };
export const storyKey = (owner: string, suffix: string) => `family-story/${encodeURIComponent(owner)}/${suffix}`;
export const validStoryFile = (kind: string, name: string) => kind === "media" ? /^[a-zA-Z0-9_-]+\.png$/.test(name) : kind === "reference" && /^photo-\d+\.jpg$/.test(name);
const fail = () => { throw new MilestoneError("故事素材清单无效"); };
const text = (value: unknown, max = 6000): string => typeof value === "string" && value.length <= max ? value : fail();
const integer = (value: unknown, min: number, max: number): number => Number.isSafeInteger(value) && Number(value) >= min && Number(value) <= max ? Number(value) : fail();
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : fail();
const enumValue = (value: unknown, options: string[]): string => typeof value === "string" && options.includes(value) ? value : fail();

export function validateStoryManifest(raw: unknown): StoryManifest {
  const data = object(raw);
  if (data.schema !== 1 || !Array.isArray(data.files) || !data.files.length || data.files.length > 200 || !Array.isArray(data.illustrations) || !data.illustrations.length || data.illustrations.length > 100) fail();
  const files = (data.files as unknown[]).map(value => {
    const f = object(value), kind = enumValue(f.kind, ["media", "reference"]) as StoryFile["kind"], name = text(f.name, 160), sha256 = text(f.sha256, 64);
    if (!validStoryFile(kind, name) || !/^[a-f0-9]{64}$/.test(sha256)) fail();
    return { kind, name, sha256, size: integer(f.size, 1, 16 * 1024 * 1024) };
  });
  const urls = new Set(files.map(f => `/api/milestone-${f.kind}/${f.name}`));
  if (urls.size !== files.length) fail();
  const used = new Set<string>();
  function picture(rawPicture: unknown): StoryPicture {
    const p = object(rawPicture), src = text(p.src, 200), alt = text(p.alt, 1000);
    if (!/^\/api\/milestone-media\/[a-zA-Z0-9_-]+\.png$/.test(src) || !urls.has(src)) fail();
    used.add(src);
    const result: StoryPicture = { src, alt, width: integer(p.width, 1, 20000), height: integer(p.height, 1, 20000) };
    if (p.referenceSrc !== undefined) {
      const ref = text(p.referenceSrc, 200);
      if (!/^\/api\/milestone-reference\/photo-\d+\.jpg$/.test(ref) || !urls.has(ref)) fail();
      result.referenceSrc = ref; used.add(ref);
    }
    for (const key of ["label", "detail"] as const) if (p[key] !== undefined) result[key] = text(p[key]);
    if (p.placement !== undefined) result.placement = enumValue(p.placement, ["wide", "small"]) as StoryPicture["placement"];
    return result;
  }
  const illustrations = (data.illustrations as unknown[]).map(value => {
    const a = object(value), memoryId = text(a.memoryId, 36);
    if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(memoryId)) fail();
    const result: StoryIllustration = { ...picture(a), memoryId, kind: enumValue(a.kind, ["origin", "portrait", "home", "landscape", "people", "still-life", "storm", "memorial", "atlas"]) };
    for (const key of ["title", "caption", "closing"] as const) if (a[key] !== undefined) result[key] = text(a[key]);
    if (a.pose !== undefined) result.pose = enumValue(a.pose, ["upright", "resting"]);
    if (a.layout !== undefined) result.layout = enumValue(a.layout, ["right", "wide", "small"]);
    if (a.confirmedYearOrder !== undefined) result.confirmedYearOrder = integer(a.confirmedYearOrder, 0, 10000);
    if (a.secondary !== undefined) result.secondary = picture(a.secondary);
    if (a.gallery !== undefined) {
      if (!Array.isArray(a.gallery) || a.gallery.length > 40) fail();
      result.gallery = (a.gallery as unknown[]).map(picture);
    }
    return result;
  });
  if (used.size !== files.length || new Set(illustrations.map(a => a.memoryId)).size !== illustrations.length) fail();
  return { schema: 1, illustrations, files };
}

export async function readStoryManifest(bucket: R2Bucket | undefined, owner: string): Promise<StoryManifest | null> {
  if (!bucket) return null;
  const stored = await bucket.get(storyKey(owner, "manifest.json"));
  return stored ? validateStoryManifest(await stored.json()) : null;
}

export async function verifyStoryFiles(bucket: R2Bucket, owner: string, files: StoryFile[]) {
  // One bounded listing keeps a complete scroll within Worker request limits.
  const prefix = storyKey(owner, ""), stored = await bucket.list({ prefix, limit: 1000, include: ["customMetadata"] });
  if (stored.truncated) throw new MilestoneError("素材目录需要核对，未启用故事", 409);
  const byKey = new Map(stored.objects.map(file => [file.key, file]));
  for (const file of files) {
    const found = byKey.get(prefix + `${file.kind}/${file.name}`);
    if (!found || found.size !== file.size || found.customMetadata?.sha256 !== file.sha256) throw new MilestoneError("素材校验未完成，未启用故事", 409);
  }
}

export async function readStoryImage(bucket: R2Bucket, owner: string, kind: string, name: string) {
  if (!validStoryFile(kind, name)) throw new MilestoneError("图片不存在", 404);
  const manifest = await readStoryManifest(bucket, owner);
  if (!manifest?.files.some(f => f.kind === kind && f.name === name)) throw new MilestoneError("图片不存在", 404);
  const image = await bucket.get(storyKey(owner, `${kind}/${name}`));
  if (!image) throw new MilestoneError("图片暂时不可用", 503);
  return new Response(image.body, { headers: { "Content-Type": kind === "media" ? "image/png" : "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" } });
}

export async function readBoundedBody(request: Request, limit: number) {
  const reader = request.body?.getReader();
  if (!reader) throw new MilestoneError("没有收到内容");
  const chunks: Uint8Array[] = []; let size = 0;
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); throw new MilestoneError("素材过大", 413); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}
export const sha256 = async (bytes: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(b => b.toString(16).padStart(2, "0")).join("");
