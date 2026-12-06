// 現行様式(年俸制・月給制シート改定案)をテンプレートに、評価シートを Excel で出力する。
import ExcelJS from "exceljs";
import path from "node:path";
import { prisma } from "./db";
import { computeTotals, type EvalHeader } from "./evaluation";
import { formatStep } from "./calc";
import { toWareki } from "./dates";
import { decNum } from "./crypto";

const TEMPLATE = path.join(process.cwd(), "templates", "evaluation_sheet.xlsx");

export async function buildEvaluationWorkbook(evaluationId: string, opts: { includePay: boolean }) {
  const ev = await prisma.evaluation.findUniqueOrThrow({
    where: { id: evaluationId },
    include: { period: true, itemSet: true, items: { orderBy: { order: "asc" } }, latterItems: { orderBy: { order: "asc" } }, raterScores: true, payDecision: true },
  });
  if (ev.itemSet.latterType !== "MULTI_RATER" || ev.itemSet.compItemCount > 8) {
    throw new Error("この様式(旧様式)の Excel 出力は第2段階で対応します");
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(TEMPLATE);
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

  // コンピテンシー(11〜18行)
  ev.items.forEach((it, i) => {
    const r = 11 + i;
    set(`B${r}`, it.categoryName ?? "");
    set(`C${r}`, it.itemName ? it.itemName : "");
    set(`D${r}`, it.itemDetail ?? "");
    set(`E${r}`, it.goal ?? "");
    set(`J${r}`, it.midPoint ?? "");
    set(`K${r}`, it.midSelfComment ?? "");
    set(`O${r}`, it.selfText ?? "");
    set(`R${r}`, it.firstText ?? "");
    set(`U${r}`, it.scoreSelf);
    set(`V${r}`, it.scoreFirst);
    set(`W${r}`, it.scoreSecond);
    set(`X${r}`, it.scoreFinal);
  });
  const actions = ev.items.filter((i) => i.actionForGoal).map((i) => `${i.order}. ${i.actionForGoal}`);
  if (actions.length) set("Z17", actions.join("\n"));
  const sum = (k: "scoreSelf" | "scoreFirst" | "scoreSecond" | "scoreFinal") => ev.items.reduce((a, b) => a + (b[k] ?? 0), 0);
  set("U19", { formula: "SUM(U11:U18)", result: sum("scoreSelf") });
  set("V19", { formula: "SUM(V11:V18)", result: sum("scoreFirst") });
  set("W19", { formula: "SUM(W11:W18)", result: sum("scoreSecond") });
  set("X19", { formula: "SUM(X11:X18)", result: sum("scoreFinal") });
  set("Y19", t.comp.final);

  // 後半(23〜24行): 多面評価者の点数は E〜I 列(最大5人)
  const raterIds = [...new Set(ev.raterScores.map((r) => r.raterId))].slice(0, 5);
  ev.latterItems.slice(0, 2).forEach((li, i) => {
    const r = 23 + i;
    raterIds.forEach((rid, j) => {
      const s = ev.raterScores.find((x) => x.raterId === rid && x.latterOrder === li.order);
      set(`${"EFGHI"[j]}${r}`, s?.score ?? null);
    });
  });
  set("J23", { formula: "AVERAGE(E23:I24)", result: t.raterAverage ?? 0 });
  set("L23", ev.latterFirst);
  set("P23", ev.latterSecond);
  set("T23", ev.latterFinal);
  set("Z23", t.latter.final);
  const comments = (k: "firstComment" | "secondComment" | "finalComment") =>
    ev.latterItems.filter((l) => l[k]).map((l) => `【${l.label}】${l[k]}`).join("\n");
  set("E26", [ev.firstReview, comments("firstComment")].filter(Boolean).join("\n"));
  set("J26", [ev.secondReview, comments("secondComment")].filter(Boolean).join("\n"));
  set("B26", [ev.finalReview, comments("finalComment")].filter(Boolean).join("\n"));

  // 合計・ランク・昇降給
  set("Y26", t.total.final);
  set("S27", ev.finalRank ?? ev.autoRank ?? "");
  if (opts.includePay && ev.payDecision) {
    const p = ev.payDecision;
    set("V27", decNum(p.oldSalary));
    set("V28", decNum(p.raiseAmount));
    set("S29", formatStep(p.decidedStepChange ?? p.suggestedStepChange));
    set("V30", decNum(p.newSalary));
  }

  wb.calcProperties.fullCalcOnLoad = true;
  const buf = await wb.xlsx.writeBuffer();
  const fileName = `人事評価_${ev.period.fiscalYear}${ev.period.half === "FIRST" ? "上期" : "下期"}_${h.code}_${h.name.replace(/\s/g, "")}.xlsx`;
  return { buffer: Buffer.from(buf as ArrayBuffer), fileName };
}
