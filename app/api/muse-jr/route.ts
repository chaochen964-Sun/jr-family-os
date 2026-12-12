import { env } from "cloudflare:workers";
import { handleMuseJr } from "../../../lib/muse-jr.ts";

export const dynamic = "force-dynamic";
const handle = (request: Request) => handleMuseJr(request, env as unknown as Parameters<typeof handleMuseJr>[1]);
export const GET = handle;
export const POST = handle;
export const PATCH = handle;
