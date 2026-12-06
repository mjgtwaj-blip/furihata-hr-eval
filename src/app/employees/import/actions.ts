"use server";
import { requireConsentedUser } from "@/lib/consent";
import { parseEmployeeWorkbook, commitEmployeeRows, type ImportRow } from "@/lib/employeeImport";
import { audit } from "@/lib/audit";
import { revalidatePath } from "next/cache";

export type ImportState = { rows?: Pick<ImportRow, "line" | "code" | "name" | "department" | "paySystem" | "errors" | "exists">[]; message?: string; error?: string };

export async function importEmployees(_prev: ImportState, f: FormData): Promise<ImportState> {
  const u = await requireConsentedUser();
  if (!u.isHR) return { error: "取り込みは人事のみ行えます" };
  const file = f.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Excelファイルを選んでください" };
  try {
    const rows = await parseEmployeeWorkbook(await file.arrayBuffer());
    const view = rows.map(({ line, code, name, department, paySystem, errors, exists }) => ({ line, code, name, department, paySystem, errors, exists }));
    if (f.get("mode") !== "commit") return { rows: view, message: `${rows.length}行を読み込みました。内容を確認して「登録する」を押してください。` };
    const r = await commitEmployeeRows(rows);
    await audit(u, "Employee", null, "import", undefined, { file: file.name, ...r });
    revalidatePath("/employees");
    return { rows: view, message: `登録しました: 新規${r.created}名、更新${r.updated}名、エラーで飛ばした行${r.skipped}行` };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
