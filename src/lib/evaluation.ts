// 評価シートの作成・集計・権限判定
import { CAREER_LEVEL_LABEL } from "./behavior";
import type { EvalStatus, Evaluation, ItemSet, EvaluationItem, MultiRaterScore } from "@prisma/client";
import { prisma } from "./db";
import { competencySubtotal, latterSubtotal, rankFor, type Stage } from "./calc";
import { getAutoRules, getRankRules } from "./settings";
import { loadEmployeesWithAuto, gradeLabel } from "./employees";
import { formatYearsMonths, monthsBetween, ageAt, toISODate } from "./dates";
import { effectiveStart, evalEligibility } from "./employeeAuto";
import type { CurrentUser } from "./session";

export const STATUS_LABEL: Record<EvalStatus, string> = {
  NOT_STARTED: "未着手",
  GOAL_SET: "目標設定済",
  SELF_DONE: "自己評価済",
  FIRST_DONE: "1次済",
  SECOND_DONE: "2次済",
  FINALIZED: "確定",
};
export const STATUS_ORDER: EvalStatus[] = ["NOT_STARTED", "GOAL_SET", "SELF_DONE", "FIRST_DONE", "SECOND_DONE", "FINALIZED"];

export type EvalHeader = {
  name: string;
  code: string;
  jobType: string;
  department: string;
  grade: string;
  paySystem: string;
  age: number;
  tenure: string;
  firstEvaluator: string;
  secondEvaluator: string;
  finalEvaluator: string;
  asOf: string;
  careerLevel?: string; // 新人判定の段階(作成時点の表示名)
  careerLevelCode?: string; // 同じ段階のコード(NEWCOMER など)
};

/** 期間の対象者全員の評価シートを作る(既にあるものは作らない)。 */
export async function generateEvaluations(periodId: string) {
  const period = await prisma.period.findUniqueOrThrow({ where: { id: periodId } });
  const rules = await getAutoRules();
  const end = toISODate(period.endDate);
  const list = await loadEmployeesWithAuto(end, rules, { paySystem: { active: true } });
  const sets = await prisma.itemSet.findMany({ where: { status: "ACTIVE" }, orderBy: { effectiveFrom: "desc" } });
  let created = 0;
  const skipped: { name: string; reason: string }[] = [];
  for (const { e, input } of list) {
    const elig = evalEligibility(input, end, rules);
    if (!elig.eligible) {
      skipped.push({ name: e.name, reason: elig.reason });
      continue;
    }
    if (!e.firstEvaluatorId && !e.finalEvaluatorId) {
      skipped.push({ name: e.name, reason: "評価者が未設定" });
      continue;
    }
    if (!e.careerLevel) {
      skipped.push({ name: e.name, reason: "新人判定の段階が未設定(上司が「段階の設定」で決めてください)" });
      continue;
    }
    const exists = await prisma.evaluation.findUnique({ where: { periodId_employeeId: { periodId, employeeId: e.id } } });
    if (exists) continue;
    const set =
      (period.itemSetId && sets.find((s) => s.id === period.itemSetId)) ||
      sets.find((s) => s.paySystemId === e.paySystemId && s.effectiveFrom <= period.endDate) ||
      sets.find((s) => s.paySystemId == null && s.effectiveFrom <= period.endDate);
    if (!set) {
      skipped.push({ name: e.name, reason: "有効な評価項目の版がありません" });
      continue;
    }
    const header: EvalHeader = {
      name: e.name,
      code: e.code,
      jobType: e.jobType.name,
      department: e.department.name,
      grade: gradeLabel(e),
      paySystem: e.paySystem.name,
      age: ageAt(input.birthDate, end),
      tenure: formatYearsMonths(monthsBetween(effectiveStart(input), end)),
      firstEvaluator: e.firstEvaluator?.name ?? "",
      secondEvaluator: e.secondEvaluator?.name ?? "",
      finalEvaluator: e.finalEvaluator?.name ?? "",
      asOf: end,
      careerLevel: CAREER_LEVEL_LABEL[e.careerLevel],
      careerLevelCode: e.careerLevel,
    };
    await prisma.evaluation.create({
      data: {
        periodId,
        employeeId: e.id,
        itemSetId: set.id,
        header,
        firstEvaluatorId: e.firstEvaluatorId,
        secondEvaluatorId: e.secondEvaluatorId,
        finalEvaluatorId: e.finalEvaluatorId,
        items: { create: Array.from({ length: set.compItemCount }, (_, i) => ({ order: i + 1 })) },
        latterItems: { create: set.latterLabels.map((label, i) => ({ order: i + 1, label })) },
      },
    });
    created++;
  }
  return { created, skipped };
}

export type Totals = {
  comp: Record<Stage, number>;
  latter: Record<Stage, number>;
  total: Record<Stage, number>;
  raterAverage: number | null;
};

const STAGES: Stage[] = ["self", "first", "second", "final"];

export function computeTotals(ev: Evaluation & { items: EvaluationItem[]; raterScores: MultiRaterScore[] }, set: ItemSet): Totals {
  const raterScores = ev.raterScores.length ? perRaterAverages(ev.raterScores) : (ev.importedRaterScores ?? []);
  const comp = {} as Record<Stage, number>;
  const latter = {} as Record<Stage, number>;
  const total = {} as Record<Stage, number>;
  for (const s of STAGES) {
    comp[s] = competencySubtotal(ev.items, set, s).converted;
    latter[s] = latterSubtotal(set, ev, raterScores, s);
    total[s] = Math.round((comp[s] + latter[s]) * 10) / 10;
  }
  const avg = raterScores.length ? Math.round((raterScores.reduce((a, b) => a + b, 0) / raterScores.length) * 10) / 10 : null;
  return { comp, latter, total, raterAverage: avg };
}

/** 多面評価: 評価者ごとに後半の全項目を平均したもの(様式は2項目×全評価者の平均)。 */
export function perRaterAverages(scores: MultiRaterScore[]): number[] {
  return scores.map((s) => s.score);
}

/** 点数を保存した後に合計・自動ランクを更新する。 */
export async function recalc(evaluationId: string) {
  const ev = await prisma.evaluation.findUniqueOrThrow({ where: { id: evaluationId }, include: { items: true, raterScores: true, itemSet: true } });
  const t = computeTotals(ev, ev.itemSet);
  const rules = await getRankRules();
  const r = rankFor(t.total.final, rules);
  await prisma.evaluation.update({ where: { id: evaluationId }, data: { totalScore: t.total.final, autoRank: r?.rank ?? null } });
  return t;
}

export type Access = {
  canView: boolean;
  isSelf: boolean;
  isFirst: boolean;
  isSecond: boolean;
  isFinal: boolean;
  isHR: boolean;
  isExec: boolean;
  isRater: boolean;
  /** 本人は確定するまで評価者の点数を見られない */
  canSeeEvaluatorScores: boolean;
  canSeePay: boolean;
};

export async function accessFor(user: CurrentUser, ev: Evaluation): Promise<Access> {
  const me = user.employeeId;
  const isSelf = !!me && ev.employeeId === me;
  const isFirst = !!me && ev.firstEvaluatorId === me;
  const isSecond = !!me && ev.secondEvaluatorId === me;
  const isFinal = (!!me && ev.finalEvaluatorId === me) || (user.isExec && !ev.finalEvaluatorId);
  const isRater = !!me && !!(await prisma.periodRater.findUnique({ where: { periodId_employeeId: { periodId: ev.periodId, employeeId: me } } }));
  const isHR = user.isHR;
  const isExec = user.isExec;
  const evaluatorish = isFirst || isSecond || isFinal || isHR || isExec;
  return {
    canView: isSelf || evaluatorish || isRater,
    isSelf,
    isFirst,
    isSecond,
    isFinal,
    isHR,
    isExec,
    isRater,
    canSeeEvaluatorScores: evaluatorish || (isSelf && ev.status === "FINALIZED"),
    canSeePay: user.canSeeSensitive,
  };
}

/** 状態ごとに誰がどの欄を編集できるか。 */
export function editable(a: Access, status: EvalStatus) {
  const open = status !== "FINALIZED";
  return {
    selectItems: (a.isSelf && (status === "NOT_STARTED" || status === "GOAL_SET")) || (a.isHR && open),
    goal: a.isSelf && (status === "NOT_STARTED" || status === "GOAL_SET"),
    mid: a.isSelf && status === "GOAL_SET",
    self: a.isSelf && status === "GOAL_SET",
    first: a.isFirst && status === "SELF_DONE",
    second: a.isSecond && status === "FIRST_DONE",
    final: a.isFinal && status === "SECOND_DONE",
    rater: a.isRater && open,
    // 新人判定の行動チェック: 評価者が自分の番のとき、人事は確定まで
    behavior: (a.isFirst && status === "SELF_DONE") || (a.isSecond && status === "FIRST_DONE") || (a.isFinal && status === "SECOND_DONE") || (a.isHR && open),
  };
}

export type Transition = { action: string; label: string; to: EvalStatus; danger?: boolean };

export function transitions(a: Access, status: EvalStatus, hasSecond = true): Transition[] {
  const t: Transition[] = [];
  if (a.isSelf && status === "NOT_STARTED") t.push({ action: "submitGoal", label: "目標を提出する", to: "GOAL_SET" });
  if (a.isSelf && status === "GOAL_SET") t.push({ action: "submitSelf", label: "自己評価を提出する", to: "SELF_DONE" });
  if (a.isFirst && status === "SELF_DONE") {
    t.push({ action: "submitFirst", label: hasSecond ? "1次評価を提出する" : "1次評価を提出する(2次評価なし)", to: hasSecond ? "FIRST_DONE" : "SECOND_DONE" });
    t.push({ action: "returnToSelf", label: "本人に差し戻す", to: "GOAL_SET", danger: true });
  }
  if (a.isSecond && status === "FIRST_DONE") {
    t.push({ action: "submitSecond", label: "2次評価を提出する", to: "SECOND_DONE" });
    t.push({ action: "returnToFirst", label: "1次評価者に差し戻す", to: "SELF_DONE", danger: true });
  }
  if (a.isFinal && status === "SECOND_DONE") {
    t.push({ action: "finalize", label: "最終評価を確定する", to: "FINALIZED" });
    t.push(hasSecond
      ? { action: "returnToSecond", label: "2次評価者に差し戻す", to: "FIRST_DONE", danger: true }
      : { action: "returnToFirst2", label: "1次評価者に差し戻す", to: "SELF_DONE", danger: true });
  }
  if (a.isHR && status === "FINALIZED") t.push({ action: "reopen", label: "確定を取り消す(人事)", to: "SECOND_DONE", danger: true });
  return t;
}
