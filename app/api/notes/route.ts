import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { convertNote, listNotes, noteKind, NoteError, saveNote } from "../../../lib/notes";
import { saveCapture } from "../../../lib/smart-capture.ts";

export const dynamic = "force-dynamic";
const runtime = () => env as unknown as { DB: D1Database; OPS_OWNER_EMAIL?: string };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
async function ownerFor(request: Request) {
  const owner = runtime().OPS_OWNER_EMAIL?.toLowerCase();
  if (!owner) throw new NoteError("备忘录暂时无法读取，请稍后重试", 503);
  const user = await getChatGPTUser();
  if (!user || user.email.toLowerCase() !== owner) throw new NoteError("请使用网站所有者账号登录", 401);
  if (request.method !== "GET" && request.headers.get("origin") !== new URL(request.url).origin) throw new NoteError("请从 JR 页面保存备忘录", 403);
  return owner;
}
function failure(error: unknown) {
  return error instanceof NoteError ? json({ error: error.message }, error.status) : json({ error: "备忘录暂时无法保存或读取，请稍后重试。未保存的输入请勿关闭。" }, 503);
}
export async function GET(request: Request) {
  try {
    const owner = await ownerFor(request), offset = Number(new URL(request.url).searchParams.get("offset") || 0);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) throw new NoteError("页码无效");
    return json(await listNotes(runtime().DB, owner, offset, noteKind(new URL(request.url).searchParams.get("kind"))));
  } catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    const owner = await ownerFor(request);
    if (!request.headers.get("content-type")?.includes("application/json")) throw new NoteError("请从备忘录表单提交内容");
    const reader = request.body?.getReader();
    if (!reader) throw new NoteError("没有收到备忘内容");
    const decoder = new TextDecoder(); let size = 0, raw = "";
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      size += value.length;
      if (size > 64000) { await reader.cancel(); throw new NoteError("内容太长，请分成几条备忘录"); }
      raw += decoder.decode(value, { stream: true });
    }
    let input;
    try { input = JSON.parse(raw + decoder.decode()); } catch { throw new NoteError("备忘录格式无效"); }
    if (input?.action === "capture") return json({ capture: await saveCapture(runtime().DB, owner, input) });
    if (input?.action === "save") return json({ note: await saveNote(runtime().DB, owner, input, noteKind(input.kind)) });
    if (input?.action === "convert") return json(await convertNote(runtime().DB, owner, input));
    throw new NoteError("不支持的备忘录操作");
  } catch (error) { return failure(error); }
}
