// 新人判定シート(行動チェック)。段階は評価シートを作る前に上司が決める。給与には連動しない。
import checklist from "./behavior-checklist.json";
import type { CareerLevel } from "@prisma/client";
import { prisma } from "./db";

export const CAREER_LEVELS: CareerLevel[] = ["NEWCOMER", "REGULAR", "SENIOR"];
export const CAREER_LEVEL_LABEL: Record<CareerLevel, string> = { NEWCOMER: "新人", REGULAR: "一人前", SENIOR: "親方・GM以上" };

export type BehaviorItem = { no: number; name: string; good: string[]; bad: string[] };
export type BehaviorChecks = Record<string, { good: boolean[]; bad: boolean[] }>;

export function checklistFor(level: CareerLevel | null | undefined): BehaviorItem[] {
  if (!level) return [];
  return (checklist as { level: string; items: BehaviorItem[] }[]).find((l) => l.level === level)?.items ?? [];
}

/** 保存されたチェックを項目に合わせて整える(足りない分は未チェック)。 */
export function normalizeChecks(items: BehaviorItem[], raw: unknown): BehaviorChecks {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, { good?: unknown[]; bad?: unknown[] }>;
  const out: BehaviorChecks = {};
  for (const it of items) {
    const r = src[String(it.no)] ?? {};
    out[String(it.no)] = {
      good: it.good.map((_, i) => r.good?.[i] === true),
      bad: it.bad.map((_, i) => r.bad?.[i] === true),
    };
  }
  return out;
}

/** フォームの bc_<項目番号>_<good|bad>_<0..2> からチェックを読む。 */
export function checksFromForm(items: BehaviorItem[], f: FormData): BehaviorChecks {
  const out: BehaviorChecks = {};
  for (const it of items) {
    out[String(it.no)] = {
      good: it.good.map((_, i) => f.get(`bc_${it.no}_good_${i}`) === "on"),
      bad: it.bad.map((_, i) => f.get(`bc_${it.no}_bad_${i}`) === "on"),
    };
  }
  return out;
}

export function countChecks(c: BehaviorChecks) {
  let good = 0, bad = 0;
  for (const v of Object.values(c)) {
    good += v.good.filter(Boolean).length;
    bad += v.bad.filter(Boolean).length;
  }
  return { good, bad };
}

/** 段階を決められる社員: 人事は在籍者全員、それ以外は自分が評価者(1次・2次・最終)の社員。 */
export async function editableEmployees(isHR: boolean, employeeId: string | null) {
  return prisma.employee.findMany({
    where: {
      retireDate: null,
      ...(isHR ? {} : { OR: [{ firstEvaluatorId: employeeId ?? "-" }, { secondEvaluatorId: employeeId ?? "-" }, { finalEvaluatorId: employeeId ?? "-" }] }),
    },
    include: { department: true },
    orderBy: { code: "asc" },
  });
}
