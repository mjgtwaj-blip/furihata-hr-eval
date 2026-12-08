"use server";
import { requireConsentedUser } from "@/lib/consent";
import { parsePastWorkbook, importPastSheet, ensurePeriod, halfRange, type PastPreview } from "@/lib/pastImport";
import { getAutoRules } from "@/lib/settings";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { revalidatePath } from "next/cache";

export type PastImportState = { rows?: PastPreview[]; message?: string; error?: string; periodId?: string; fiscalYear?: number; half?: string };

export async function importPast(_prev: PastImportState, f: FormData): Promise<PastImportState> {
  const u = await requireConsentedUser();
  if (!u.isHR) return { error: "取り込みは人事のみ行えます" };
  const fy = Number(f.get("fiscalYear"));
  const half = f.get("half") === "SECOND" ? "SECOND" : "FIRST";
  if (!Number.isInteger(fy) || fy < 2000 || fy > 2100) return { error: "年度を西暦で入れてください(例: 2024)" };
  const files = f.getAll("files").filter((x): x is File => x instanceof File && x.size > 0);
  if (!files.length) return { error: "評価シートのExcelファイルを選んでください" };
  if (files.length > 100) return { error: "一度に取り込めるのは100ファイルまでです" };
  const commit = f.get("mode") === "commit";
  const rules = await getAutoRules();
  // 確認だけのときは期間を作らない。登録するときに無ければ締め済みとして作る
  const existing = await prisma.period.findUnique({ where: { fiscalYear_half: { fiscalYear: fy, half } } });
  const period = commit ? await ensurePeriod(fy, half, rules.fiscalStartMonth) : existing ?? { id: null, endDate: halfRange(fy, half, rules.fiscalStartMonth).end };
  const rows: PastPreview[] = [];
  for (const file of files) {
    try {
      const sheet = await parsePastWorkbook(await file.arrayBuffer());
      rows.push(await importPastSheet(file.name, sheet, period, { commit, includePay: u.canSeeSensitive, userId: u.id }));
    } catch (e) {
      rows.push({ file: file.name, name: "", kind: "-", employeeCode: null, scored: 0, total: null, rank: "", errors: [(e as Error).message], warnings: [], replace: false });
    }
  }
  const keep = { fiscalYear: fy, half };
  const ok = rows.filter((r) => !r.errors.length).length;
  if (!commit) return { ...keep, rows, message: `${files.length}ファイルを読み込みました(登録できるもの${ok}件)。内容を確認して「登録する」を押してください。` };
  await audit(u, "Period", period.id!, "import:past", undefined, { files: files.length, imported: ok });
  revalidatePath("/periods");
  return { ...keep, rows, periodId: period.id!, message: `登録しました: ${ok}件(エラーで飛ばしたファイル${files.length - ok}件)` };
}

