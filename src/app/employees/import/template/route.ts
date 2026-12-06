import { getUser } from "@/lib/session";
import { buildImportTemplate } from "@/lib/employeeImport";

export async function GET() {
  const u = await getUser();
  if (!u?.isHR) return new Response("人事のみ利用できます", { status: 403 });
  const buf = await buildImportTemplate();
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent("従業員リスト_取り込み用.xlsx")}`,
    },
  });
}
