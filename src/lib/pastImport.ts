// 過去の評価シート(現行様式の Excel、1人1ファイル)を読み取り、確定済みの評価として登録する。
import ExcelJS from "exceljs";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { detectLayout, num, text, SCORE_COLS, type SheetLayout } from "./sheetLayout";
import { encNum, decrypt } from "./crypto";
import { recalc, type EvalHeader } from "./evaluation";
import { gradeLabel } from "./employees";
import { toISODate, ageAt } from "./dates";

export type PastItem = {
  order: number;
  categoryName: string;
  itemName: string;
  itemDetail: string;
  goal: string;
  midPoint: string;
  midSelfComment: string;
  selfText: string;
  firstText: string;
  scoreSelf: number | null;
  scoreFirst: number | null;
  scoreSecond: number | null;
  scoreFinal: number | null;
};

export type PastSheet = {
  kind: SheetLayout["kind"];
  name: string;
  header: { jobType: string; tenure: string; grade: string; department: string; age: number | null; firstEvaluator: string; secondEvaluator: string; finalEvaluator: string };
  items: PastItem[];
  actions: string;
  raterScores: number[];
  latter: { self: number | null; first: number | null; second: number | null; final: number | null; bad: string; good: string };
  review: { first: string; second: string; final: string };
  total: number | null;
  rank: string;
  pay: { old: number | null; raise: number | null; step: number | null; new: number | null };
};

/** 全角英字・記号を半角にしてランク表記をそろえる(Ａ＋ → A+)。 */
export function normalizeRank(s: string): string {
  return s.replace(/[Ａ-Ｚａ-ｚ＋－]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\s/g, "").toUpperCase();
}

const clampScore = (n: number | null, max: number) => (n == null ? null : Math.max(0, Math.min(max, Math.round(n))));

export function readPastSheet(ws: ExcelJS.Worksheet): PastSheet {
  const L = detectLayout(ws);
  if (!L) throw new Error("評価シートの様式(改定案・月給制シート改)として読めません");
  const v = (a: string) => text(ws.getCell(a).value);
  const n = (a: string) => num(ws.getCell(a).value);
  const items: PastItem[] = [];
  L.itemRows.forEach((r, i) => {
    const it: PastItem = {
      order: i + 1,
      categoryName: v(`B${r}`),
      itemName: v(`C${r}`),
      itemDetail: v(`D${r}`),
      goal: v(`E${r}`),
      midPoint: v(`J${r}`),
      midSelfComment: v(`K${r}`),
      selfText: v(`O${r}`),
      firstText: v(`R${r}`),
      scoreSelf: clampScore(n(`${SCORE_COLS.self}${r}`), 10),
      scoreFirst: clampScore(n(`${SCORE_COLS.first}${r}`), 10),
      scoreSecond: clampScore(n(`${SCORE_COLS.second}${r}`), 10),
      scoreFinal: clampScore(n(`${SCORE_COLS.final}${r}`), 10),
    };
    items.push(it);
  });
  const raterScores: number[] = [];
  const latter = { self: null as number | null, first: null as number | null, second: null as number | null, final: null as number | null, bad: "", good: "" };
  if (L.kind === "MULTI_RATER") {
    for (const r of L.latterRows) for (const c of L.raterCols!) {
      const s = n(`${c}${r}`);
      if (s != null) raterScores.push(clampScore(s, 100)!);
    }
    latter.first = clampScore(n(L.latterFirst!), 4);
    latter.second = clampScore(n(L.latterSecond!), 4);
    latter.final = clampScore(n(L.latterFinal!), 4);
  } else {
    // 旧様式: 3行の点数を合計(20点満点)、文章は行をつなげる
    const sumCol = (c: string) => {
      const vals = L.latterRows.map((r) => n(`${c}${r}`)).filter((x): x is number => x != null);
      return vals.length ? clampScore(vals.reduce((a, b) => a + b, 0), 20) : null;
    };
    latter.self = sumCol(SCORE_COLS.self);
    latter.first = sumCol(SCORE_COLS.first);
    latter.second = sumCol(SCORE_COLS.second);
    latter.final = sumCol(SCORE_COLS.final);
    const [badCol, goodCol] = L.latterTextCols!;
    latter.bad = L.latterRows.map((r) => v(`${badCol}${r}`)).filter(Boolean).join("\n");
    latter.good = L.latterRows.map((r) => v(`${goodCol}${r}`)).filter(Boolean).join("\n");
  }
  const age = n("H6");
  return {
    kind: L.kind,
    name: v("F3") || v("F2"),
    header: {
      jobType: v("H2"),
      tenure: v("H3"),
      grade: v("H4"),
      department: v("H5"),
      age: age == null ? null : Math.round(age),
      firstEvaluator: v("F4"),
      secondEvaluator: v("F5"),
      finalEvaluator: v("F6"),
    },
    items,
    actions: L.kind === "MULTI_RATER" ? v("Z17") : "",
    raterScores,
    latter,
    review: { first: v(L.review.first), second: v(L.review.second), final: v(L.review.final) },
    total: n(L.total),
    rank: normalizeRank(v(L.rank)),
    pay: { old: n(L.pay.old), raise: n(L.pay.raise), step: n(L.pay.step), new: n(L.pay.new) },
  };
}

export async function parsePastWorkbook(buf: ArrayBuffer): Promise<PastSheet> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.getWorksheet("人事評価") ?? wb.worksheets[0];
  if (!ws) throw new Error("シートがありません");
  return readPastSheet(ws);
}

export type PastPreview = {
  file: string;
  name: string;
  kind: string;
  employeeCode: string | null;
  scored: number;
  total: number | null;
  rank: string;
  errors: string[];
  warnings: string[];
  replace: boolean;
};

const squash = (s: string) => s.replace(/[\s　]/g, "");

/** 年度・半期の開始日と末日(上期は年度の始まりの月から6か月)。 */
export function halfRange(fiscalYear: number, half: "FIRST" | "SECOND", fiscalStartMonth: number) {
  const sm = fiscalStartMonth;
  const start = half === "FIRST" ? new Date(Date.UTC(fiscalYear, sm - 1, 1)) : new Date(Date.UTC(fiscalYear, sm + 5, 1));
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 6, 0));
  return { start, end };
}

/** 取り込み先の期間(なければ締め済みとして作る)。 */
export async function ensurePeriod(fiscalYear: number, half: "FIRST" | "SECOND", fiscalStartMonth: number) {
  const found = await prisma.period.findUnique({ where: { fiscalYear_half: { fiscalYear, half } } });
  if (found) return found;
  const { start, end } = halfRange(fiscalYear, half, fiscalStartMonth);
  return prisma.period.create({ data: { fiscalYear, half, startDate: start, endDate: end, closed: true } });
}

/** 1ファイル分を確認し、問題がなければ(commit=true のとき)登録する。 */
export async function importPastSheet(
  file: string,
  sheet: PastSheet,
  period: { id: string | null; endDate: Date },
  opts: { commit: boolean; includePay: boolean; userId: string },
): Promise<PastPreview> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const periodId = period.id;
  const all = await prisma.employee.findMany({ include: { jobType: true, department: true, paySystem: true, grade: true, salaryGrade: { include: { table: true } } } });
  const matches = all.filter((e) => squash(e.name) === squash(sheet.name));
  if (!sheet.name) errors.push("氏名の欄が空です");
  else if (matches.length === 0) errors.push(`「${sheet.name}」が従業員リストにいません`);
  else if (matches.length > 1) errors.push(`「${sheet.name}」が従業員リストに${matches.length}人います`);
  const emp = matches.length === 1 ? matches[0] : null;

  const sets = await prisma.itemSet.findMany({ where: { latterType: sheet.kind, status: { not: "DRAFT" } }, orderBy: { effectiveFrom: "desc" } });
  const set = sets.find((s) => s.effectiveFrom <= period.endDate) ?? sets[sets.length - 1];
  if (!set) errors.push("この様式に合う評価項目の版がありません");

  const scored = sheet.items.filter((i) => i.scoreFinal != null || i.scoreFirst != null).length;
  if (scored === 0) errors.push("コンピテンシーの点数が入っていません");
  if (sheet.items.some((i) => i.scoreFinal == null && i.scoreFirst != null)) warnings.push("最終の点数が空欄の項目があります");

  let replace = false;
  if (emp && periodId) {
    const existing = await prisma.evaluation.findUnique({ where: { periodId_employeeId: { periodId, employeeId: emp.id } } });
    if (existing && !existing.importedFrom) errors.push("この期間の評価シートがアプリ内に既にあります");
    replace = !!existing;
  }
  const items = set ? sheet.items.slice(0, set.compItemCount).filter((i) => i.itemName || i.scoreFinal != null || i.scoreFirst != null) : [];
  if (set && sheet.items.filter((i) => i.itemName || i.scoreFinal != null).length > set.compItemCount) warnings.push(`項目が${set.compItemCount}を超えるため、超えた分は取り込みません`);

  const preview: PastPreview = { file, name: sheet.name, kind: sheet.kind === "COMMENT" ? "旧様式" : "改定案", employeeCode: emp?.code ?? null, scored, total: sheet.total, rank: sheet.rank, errors, warnings, replace };
  if (!opts.commit || errors.length || !emp || !set || !periodId) return preview;

  const header: EvalHeader = {
    name: emp.name,
    code: emp.code,
    jobType: sheet.header.jobType || emp.jobType.name,
    department: sheet.header.department || emp.department.name,
    grade: sheet.header.grade || gradeLabel(emp),
    paySystem: emp.paySystem.name,
    age: sheet.header.age ?? ageAt(decrypt(emp.birthDate), toISODate(period.endDate)),
    tenure: sheet.header.tenure,
    firstEvaluator: sheet.header.firstEvaluator,
    secondEvaluator: sheet.header.secondEvaluator,
    finalEvaluator: sheet.header.finalEvaluator,
    asOf: toISODate(period.endDate),
  };
  const fill = (i: PastItem) => ({
    order: i.order,
    categoryName: i.categoryName || null,
    itemName: i.itemName || null,
    itemDetail: i.itemDetail || null,
    goal: i.goal || null,
    midPoint: i.midPoint || null,
    midSelfComment: i.midSelfComment || null,
    selfText: i.selfText || null,
    firstText: i.firstText || null,
    scoreSelf: i.scoreSelf,
    scoreFirst: i.scoreFirst,
    scoreSecond: i.scoreSecond,
    scoreFinal: i.scoreFinal ?? i.scoreSecond ?? i.scoreFirst,
  });
  const latterItems: Prisma.LatterItemCreateWithoutEvaluationInput[] = set!.latterLabels.map((label, i) => ({
    order: i + 1,
    label,
    text: sheet.kind === "COMMENT" ? (i === 0 ? sheet.latter.bad : i === 1 ? sheet.latter.good : null) || null : null,
  }));
  if (sheet.actions && items.length) (items[0] as PastItem & { actionForGoal?: string }).actionForGoal = sheet.actions;

  const ev = await prisma.$transaction(async (tx) => {
    await tx.evaluation.deleteMany({ where: { periodId, employeeId: emp.id, importedFrom: { not: null } } });
    const ev = await tx.evaluation.create({
      data: {
        periodId,
        employeeId: emp.id,
        itemSetId: set!.id,
        status: "FINALIZED",
        header,
        latterSelf: sheet.latter.self,
        latterFirst: sheet.latter.first,
        latterSecond: sheet.latter.second,
        latterFinal: sheet.latter.final ?? sheet.latter.second ?? sheet.latter.first,
        firstReview: sheet.review.first || null,
        secondReview: sheet.review.second || null,
        finalReview: sheet.review.final || null,
        finalRank: sheet.rank || null,
        finalizedAt: new Date(),
        finalizedByUserId: opts.userId,
        importedRaterScores: sheet.raterScores,
        importedFrom: file,
        items: { create: items.map((i) => ({ ...fill(i), actionForGoal: (i as PastItem & { actionForGoal?: string }).actionForGoal ?? null })) },
        latterItems: { create: latterItems },
      },
    });
    if (opts.includePay && sheet.pay.old != null) {
      await tx.payDecision.create({
        data: {
          evaluationId: ev.id,
          oldSalary: encNum(sheet.pay.old),
          decidedStepChange: sheet.pay.step,
          raiseAmount: sheet.pay.raise != null ? encNum(sheet.pay.raise) : null,
          newSalary: sheet.pay.new != null ? encNum(sheet.pay.new) : sheet.pay.raise != null ? encNum(sheet.pay.old + sheet.pay.raise) : null,
          reason: "過去の評価シートから取り込み",
          decidedByUserId: opts.userId,
          decidedAt: new Date(),
        },
      });
    }
    return ev;
  });
  const t = await recalc(ev.id);
  if (sheet.total != null && Math.abs(sheet.total - t.total.final) >= 1) {
    preview.warnings.push(`シートの合計 ${sheet.total}点 とアプリの計算 ${t.total.final}点 が違います`);
  }
  return preview;
}
