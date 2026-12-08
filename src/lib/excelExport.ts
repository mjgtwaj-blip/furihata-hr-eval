// 現行様式(改定案・旧様式)をテンプレートに、評価シートを Excel で出力する。
import ExcelJS from "exceljs";
import { layoutFor, SCORE_COLS } from "./sheetLayout";
import { prisma } from "./db";
import { computeTotals, type EvalHeader } from "./evaluation";
import { formatStep } from "./calc";
import { toWareki } from "./dates";
import { decNum } from "./crypto";

export async function buildEvaluationWorkbook(evaluationId: string, opts: { includePay: boolean; mainSheetOnly?: boolean }) {
  const ev = await prisma.evaluation.findUniqueOrThrow({
    where: { id: evaluationId },
    include: { period: true, itemSet: true, items: { orderBy: { order: "asc" } }, latterItems: { orderBy: { order: "asc" } }, raterScores: true, payDecision: true },
  });
  const L = layoutFor(ev.itemSet.latterType);
  if (ev.items.length > L.itemRows.length) throw new Error("項目数が様式の行数を超えています");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(L.template);
  const ws = wb.getWorksheet("人事評価");
  if (!ws) throw new Error("テンプレートに「人事評価」シートがありません");
  const h = ev.header as unknown as EvalHeader;
  const t = computeTotals(ev, ev.itemSet);
  const set = (addr: string, v: ExcelJS.CellValue) => {
    ws.getCell(addr).value = v;
  };

  // ヘッダー
  set("F3", h.name);
  set("H2", h.jobType);
  set("H3", h.tenure);
  set("H4", h.grade);
  set("H5", h.department);
  set("H6", `${h.age}歳`);
  set("F4", h.firstEvaluator);
  set("F5", h.secondEvaluator);
  set("F6", h.finalEvaluator);
  set("F7", `${toWareki(ev.period.startDate)}〜${toWareki(ev.period.endDate)}`);
  set("H7", ev.period.reviewStart ? `${toWareki(ev.period.reviewStart)}〜${toWareki(ev.period.reviewEnd)}` : "");

  // コンピテンシー
  ev.items.forEach((it, i) => {
    const r = L.itemRows[i];
    set(`B${r}`, it.categoryName ?? "");
    set(`C${r}`, it.itemName ? it.itemName : "");
    set(`D${r}`, it.itemDetail ?? "");
    set(`E${r}`, it.goal ?? "");
    set(`J${r}`, it.midPoint ?? "");
    set(`K${r}`, it.midSelfComment ?? "");
    set(`O${r}`, it.selfText ?? "");
    set(`R${r}`, it.firstText ?? "");
    set(`${SCORE_COLS.self}${r}`, it.scoreSelf);
    set(`${SCORE_COLS.first}${r}`, it.scoreFirst);
    set(`${SCORE_COLS.second}${r}`, it.scoreSecond);
    set(`${SCORE_COLS.final}${r}`, it.scoreFinal);
  });
  const first = L.itemRows[0];
  const last = L.itemRows[L.itemRows.length - 1];
  const sum = (k: "scoreSelf" | "scoreFirst" | "scoreSecond" | "scoreFinal") => ev.items.reduce((a, b) => a + (b[k] ?? 0), 0);
  set(`U${L.sumRow}`, { formula: `SUM(U${first}:U${last})`, result: sum("scoreSelf") });
  set(`V${L.sumRow}`, { formula: `SUM(V${first}:V${last})`, result: sum("scoreFirst") });
  set(`W${L.sumRow}`, { formula: `SUM(W${first}:W${last})`, result: sum("scoreSecond") });
  set(`X${L.sumRow}`, { formula: `SUM(X${first}:X${last})`, result: sum("scoreFinal") });
  set(L.compConverted, t.comp.final);

  const comments = (k: "firstComment" | "secondComment" | "finalComment") =>
    ev.latterItems.filter((l) => l[k]).map((l) => `【${l.label}】${l[k]}`).join("\n");

  if (L.kind === "MULTI_RATER") {
    const actions = ev.items.filter((i) => i.actionForGoal).map((i) => `${i.order}. ${i.actionForGoal}`);
    if (actions.length) set("Z17", actions.join("\n"));
    // 多面評価者の点数(最大5人)。過去の取り込み分は評価者不明のため順に並べる
    const raterIds = [...new Set(ev.raterScores.map((r) => r.raterId))].slice(0, L.raterCols!.length);
    ev.latterItems.slice(0, L.latterRows.length).forEach((li, i) => {
      const r = L.latterRows[i];
      raterIds.forEach((rid, j) => {
        const s = ev.raterScores.find((x) => x.raterId === rid && x.latterOrder === li.order);
        set(`${L.raterCols![j]}${r}`, s?.score ?? null);
      });
    });
    if (!raterIds.length) ev.importedRaterScores.slice(0, L.raterCols!.length).forEach((v, j) => set(`${L.raterCols![j]}${L.latterRows[0]}`, v));
    set(L.raterAverage!, { formula: `AVERAGE(E${L.latterRows[0]}:I${L.latterRows[L.latterRows.length - 1]})`, result: t.raterAverage ?? 0 });
    set(L.latterFirst!, ev.latterFirst);
    set(L.latterSecond!, ev.latterSecond);
    set(L.latterFinal!, ev.latterFinal);
  } else {
    // 総合コメント評価: 直してほしい点 / 良かった点 と、自己・1次・2次・最終の点数(20点満点)
    const [badCol, goodCol] = L.latterTextCols!;
    const r0 = L.latterRows[0];
    set(`${badCol}${r0}`, ev.latterItems.find((l) => l.order === 1)?.text ?? "");
    set(`${goodCol}${r0}`, ev.latterItems.find((l) => l.order === 2)?.text ?? "");
    set(`U${r0}`, ev.latterSelf);
    set(`V${r0}`, ev.latterFirst);
    set(`W${r0}`, ev.latterSecond);
    set(`X${r0}`, ev.latterFinal);
    const sumRow = L.latterRows[L.latterRows.length - 1] + 1;
    for (const [c, v] of [["U", ev.latterSelf], ["V", ev.latterFirst], ["W", ev.latterSecond], ["X", ev.latterFinal]] as const) {
      set(`${c}${sumRow}`, { formula: `SUM(${c}${r0}:${c}${sumRow - 1})`, result: v ?? 0 });
    }
  }
  set(L.latterTotal, t.latter.final);
  set(L.review.first, [ev.firstReview, comments("firstComment")].filter(Boolean).join("\n"));
  set(L.review.second, [ev.secondReview, comments("secondComment")].filter(Boolean).join("\n"));
  set(L.review.final, [ev.finalReview, comments("finalComment")].filter(Boolean).join("\n"));

  // 合計・ランク・昇降給
  set(L.total, t.total.final);
  set(L.rank, ev.finalRank ?? ev.autoRank ?? "");
  if (opts.includePay && ev.payDecision) {
    const p = ev.payDecision;
    set(L.pay.old, decNum(p.oldSalary));
    set(L.pay.raise, decNum(p.raiseAmount));
    set(L.pay.step, formatStep(p.decidedStepChange ?? p.suggestedStepChange));
    set(L.pay.new, decNum(p.newSalary));
  }

  if (opts.mainSheetOnly) {
    // PDF用: 評価シート本体だけにする(コンピテンシー一覧のシートは印刷しない)
    for (const other of wb.worksheets.filter((w) => w.id !== ws.id)) wb.removeWorksheet(other.id);
  }
  wb.calcProperties.fullCalcOnLoad = true;
  const buf = await wb.xlsx.writeBuffer();
  const fileName = `人事評価_${ev.period.fiscalYear}${ev.period.half === "FIRST" ? "上期" : "下期"}_${h.code}_${h.name.replace(/\s/g, "")}.xlsx`;
  return { buffer: Buffer.from(buf as ArrayBuffer), fileName };
}
