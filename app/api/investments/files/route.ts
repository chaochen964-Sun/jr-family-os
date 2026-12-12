import { attachPdf, contentDisposition, maxPdfBytes, readPdf, removePdf, TradeError } from "../../../../lib/investment-trades";
import { investmentEnv, investmentFailure, investmentOwner } from "../owner";

export const dynamic = "force-dynamic";
function bucket() { const b = investmentEnv().FILES; if (!b) throw new TradeError("文件存储尚未配置", 503); return b; }

// GET ?id=<file>            → inline preview (phone browsers open their PDF viewer)
// GET ?id=<file>&download=1 → attachment download
export async function GET(request: Request) {
  try {
    const owner = await investmentOwner(request), params = new URL(request.url).searchParams;
    const { file, body } = await readPdf(investmentEnv().DB, bucket(), owner, params.get("id") || "");
    return new Response(body, { headers: {
      "Content-Type": "application/pdf", "Content-Length": String(file.bytes),
      "Content-Disposition": contentDisposition(params.get("download") === "1" ? "attachment" : "inline", file.filename),
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
    } });
  } catch (error) { return investmentFailure(error); }
}
export async function POST(request: Request) {
  try {
    const owner = await investmentOwner(request);
    const declared = Number(request.headers.get("content-length") || 0);
    if (declared > maxPdfBytes + 64_000) throw new TradeError("PDF 最大 10 MB，请压缩后再上传", 413);
    if (!request.headers.get("content-type")?.includes("multipart/form-data")) throw new TradeError("请从交易页面上传 PDF");
    let form: FormData; try { form = await request.formData(); } catch { throw new TradeError("没有收到文件"); }
    const tradeId = form.get("tradeId"), file = form.get("file");
    if (typeof tradeId !== "string" || !(file instanceof File)) throw new TradeError("没有收到文件");
    const data = new Uint8Array(await file.arrayBuffer());
    return Response.json({ file: await attachPdf(investmentEnv().DB, bucket(), owner, tradeId, file.name, data) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return investmentFailure(error); }
}
export async function DELETE(request: Request) {
  try {
    const owner = await investmentOwner(request);
    return Response.json(await removePdf(investmentEnv().DB, bucket(), owner, new URL(request.url).searchParams.get("id") || ""), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return investmentFailure(error); }
}
