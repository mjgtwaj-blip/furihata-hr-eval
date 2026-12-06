import { prisma } from "@/lib/db";
import { getUser } from "@/lib/session";
import { accessFor } from "@/lib/evaluation";
import { buildEvaluationWorkbook } from "@/lib/excelExport";
import { audit } from "@/lib/audit";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await getUser();
  if (!u) return new Response("ログインしてください", { status: 401 });
  const ev = await prisma.evaluation.findUnique({ where: { id } });
  if (!ev) return new Response("見つかりません", { status: 404 });
  const a = await accessFor(u, ev);
  const allowed = a.isFirst || a.isSecond || a.isFinal || a.isHR || a.isExec || (a.isSelf && ev.status === "FINALIZED");
  if (!allowed) return new Response("出力する権限がありません", { status: 403 });
  try {
    const { buffer, fileName } = await buildEvaluationWorkbook(id, { includePay: u.canSeeSensitive });
    await audit(u, "Evaluation", id, "export:xlsx", undefined, { includePay: u.canSeeSensitive });
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      },
    });
  } catch (e) {
    return new Response((e as Error).message, { status: 400 });
  }
}
