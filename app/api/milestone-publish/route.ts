import { env } from "cloudflare:workers";
import { MilestoneError, listMilestones, validateMemory, writeMilestone } from "../../../lib/family-milestones";
import { readBoundedBody, readStoryManifest, sha256, storyKey, validStoryFile, validateStoryManifest, verifyStoryFiles } from "../../../lib/family-story-storage";

export const dynamic = "force-dynamic";
type Runtime = { DB: D1Database; FILES: R2Bucket; OPS_OWNER_EMAIL?: string; MILESTONE_PUBLISH_TOKEN?: string; MILESTONE_PUBLISH_EXPIRES?: string; MILESTONE_PUBLISH_BASE_SHA256?: string };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
async function authorized(request: Request) {
  const runtime = env as unknown as Runtime, token = runtime.MILESTONE_PUBLISH_TOKEN, supplied = request.headers.get("x-story-publish-key");
  const expires = Date.parse(runtime.MILESTONE_PUBLISH_EXPIRES || "");
  // Separate, expiring, story-only provisioning credential. Never accepts OPS_SYNC_TOKEN.
  if (!runtime.OPS_OWNER_EMAIL || !token || token.length < 40 || !supplied || supplied.length > 200 || !Number.isFinite(expires) || expires <= Date.now() || request.headers.has("origin") || request.headers.has("sec-fetch-site")) throw new MilestoneError("导入未授权或已关闭", 401);
  const encoder = new TextEncoder(), expected = await sha256(encoder.encode(token)), actual = await sha256(encoder.encode(supplied));
  let difference = 0; for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ actual.charCodeAt(i);
  if (difference) throw new MilestoneError("导入未授权或已关闭", 401);
  return { ...runtime, owner: runtime.OPS_OWNER_EMAIL.toLowerCase() };
}
const failure = (error: unknown) => json({ error: error instanceof MilestoneError ? error.message : "故事更新尚未确认完成，请核对后重试；上一版备份仍保留" }, error instanceof MilestoneError ? error.status : 503);
const manifestHash = (manifest: unknown) => sha256(new TextEncoder().encode(JSON.stringify(manifest)));
async function allowRevision(runtime: Runtime, manifest: unknown, expected?: string) {
  const base = runtime.MILESTONE_PUBLISH_BASE_SHA256;
  if (!base || !/^[a-f0-9]{64}$/.test(base) || (expected !== undefined && expected !== base) || await manifestHash(manifest) !== base) throw new MilestoneError("这次导入已完成，或故事版本已改变，未开启更新", 409);
}
export async function PUT(request: Request) {
  try {
    const runtime = await authorized(request);
    const active = await readStoryManifest(runtime.FILES, runtime.owner);
    if (active) await allowRevision(runtime, active);
    const url = new URL(request.url), kind = url.searchParams.get("kind") || "", name = url.searchParams.get("file") || "";
    if (name.length > 160 || !validStoryFile(kind, name)) throw new MilestoneError("素材名称无效");
    const bytes = await readBoundedBody(request, 16 * 1024 * 1024);
    const signature = kind === "media" ? [137, 80, 78, 71, 13, 10, 26, 10] : [255, 216, 255];
    if (!signature.every((b, i) => bytes[i] === b)) throw new MilestoneError("素材类型无效");
    const hash = await sha256(bytes), key = storyKey(runtime.owner, `${kind}/${name}`), previous = await runtime.FILES.head(key);
    if (previous) {
      if (previous.customMetadata?.sha256 !== hash || previous.size !== bytes.length) throw new MilestoneError("同名素材已存在，未覆盖", 409);
    } else {
      const saved = await runtime.FILES.put(key, bytes, { onlyIf: { etagDoesNotMatch: "*" }, httpMetadata: { contentType: kind === "media" ? "image/png" : "image/jpeg", cacheControl: "private, no-store" }, customMetadata: { sha256: hash } });
      if (!saved) {
        const concurrent = await runtime.FILES.head(key);
        if (concurrent?.customMetadata?.sha256 !== hash || concurrent.size !== bytes.length) throw new MilestoneError("同名素材已存在，未覆盖", 409);
      }
    }
    return json({ sha256: hash, size: bytes.length });
  } catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    const runtime = await authorized(request);
    let input; try { input = JSON.parse(new TextDecoder().decode(await readBoundedBody(request, 512 * 1024))); } catch (error) { if (error instanceof MilestoneError) throw error; throw new MilestoneError("故事内容无效"); }
    const manifest = validateStoryManifest(input.manifest), canonical = JSON.stringify(manifest);
    const stored = await runtime.FILES.get(storyKey(runtime.owner, "manifest.json"));
    const previous = stored ? validateStoryManifest(await stored.json()) : null;
    if (previous) {
      if (JSON.stringify(previous) === canonical) return json({ complete: true, events: previous.illustrations.length, files: previous.files.length });
      await allowRevision(runtime, previous, input.expectedManifestSha256 || "");
    }
    if (!Array.isArray(input.records) || input.records.length !== manifest.illustrations.length) throw new MilestoneError("故事记录无效");
    const ids = new Set(manifest.illustrations.map(a => a.memoryId));
    const current = previous ? await listMilestones(runtime.DB, runtime.owner) : [];
    const oldIds = new Set(previous?.illustrations.map(a => a.memoryId) || []);
    if ([...oldIds].some(id => !ids.has(id))) throw new MilestoneError("已有故事不能在本次更新中遗漏", 409);
    const records = input.records.map((r: { id: string; mutationId: string; version?: number; content: unknown }) => {
      if (!ids.delete(r.id) || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(r.mutationId)) throw new MilestoneError("故事记录无效");
      const content = validateMemory(r.content), existing = current.find(item => item.id === r.id);
      if (previous && (!Number.isSafeInteger(r.version) || r.version! < 0 || r.version! > 1000000)) throw new MilestoneError("故事版本无效");
      if (existing && !oldIds.has(r.id)) throw new MilestoneError("不能覆盖故事以外的记录", 409);
      const unchanged = existing && JSON.stringify(validateMemory(existing)) === JSON.stringify(content);
      if (previous && !unchanged && (existing?.version || 0) !== r.version) throw new MilestoneError("故事记录已改变，请核对后重试", 409);
      return { action: "save", id: r.id, mutationId: r.mutationId, version: previous ? r.version! : 0, content, unchanged };
    });
    await verifyStoryFiles(runtime.FILES, runtime.owner, manifest.files);
    if (previous) {
      // Immutable, story-only recovery snapshot. Never includes health or unrelated records.
      const backupKey = storyKey(runtime.owner, `history/${await manifestHash(previous)}.json`);
      await runtime.FILES.put(backupKey, JSON.stringify({ manifest: previous, records: current.filter(item => oldIds.has(item.id)) }), { onlyIf: { etagDoesNotMatch: "*" }, httpMetadata: { contentType: "application/json", cacheControl: "private, no-store" } });
      if (!await runtime.FILES.head(backupKey)) throw new MilestoneError("上一版备份未完成，未开始更新", 503);
    }
    // All versions are preflighted above. Stable mutations and unchanged skips permit safe retry.
    // D1 and R2 are separate stores; retain the backup and report unconfirmed partial work on failure.
    for (const record of records) if (!record.unchanged) await writeMilestone(runtime.DB, runtime.owner, record);
    const saved = await runtime.FILES.put(storyKey(runtime.owner, "manifest.json"), canonical, { onlyIf: stored ? { etagMatches: stored.etag } : { etagDoesNotMatch: "*" }, httpMetadata: { contentType: "application/json", cacheControl: "private, no-store" } });
    if (!saved && JSON.stringify(await readStoryManifest(runtime.FILES, runtime.owner)) !== canonical) throw new MilestoneError("故事画面版本已改变，更新尚未确认完成；请核对记录并保留上一版备份", 409);
    return json({ complete: true, events: records.length, files: manifest.files.length });
  } catch (error) { return failure(error); }
}
export async function GET(request: Request) {
  try {
    const runtime = await authorized(request), manifest = await readStoryManifest(runtime.FILES, runtime.owner);
    if (!manifest) return json({ complete: false });
    const records = await listMilestones(runtime.DB, runtime.owner), ids = new Set(records.map(r => r.id));
    await verifyStoryFiles(runtime.FILES, runtime.owner, manifest.files);
    if (new URL(request.url).searchParams.get("snapshot") === "1") return json({ manifest, records: records.filter(item => manifest.illustrations.some(art => art.memoryId === item.id)), manifestSha256: await manifestHash(manifest) });
    return json({ complete: manifest.illustrations.every(a => ids.has(a.memoryId)), events: manifest.illustrations.length, illustrations: manifest.files.filter(f => f.kind === "media").length, references: manifest.files.filter(f => f.kind === "reference").length, manifestSha256: await sha256(new TextEncoder().encode(JSON.stringify(manifest))) });
  } catch (error) { return failure(error); }
}
