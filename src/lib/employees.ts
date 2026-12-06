// 社員データの読み出し(暗号化列の復号と自動項目の計算)
import { prisma } from "./db";
import { decrypt } from "./crypto";
import { computeAuto, dependentAlerts, type AutoRules } from "./employeeAuto";
import { toISODate } from "./dates";

export const employeeInclude = {
  department: true,
  jobType: true,
  grade: true,
  salaryGrade: { include: { table: true } },
  paySystem: true,
  dependents: true,
  firstEvaluator: { select: { id: true, name: true } },
  secondEvaluator: { select: { id: true, name: true } },
  finalEvaluator: { select: { id: true, name: true } },
  salaries: { orderBy: { effectiveFrom: "desc" as const } },
} as const;

type Loaded = Awaited<ReturnType<typeof loadEmployeesRaw>>[number];

async function loadEmployeesRaw(where: object = {}) {
  return prisma.employee.findMany({ where, include: employeeInclude, orderBy: [{ department: { order: "asc" } }, { code: "asc" }] });
}

export function toAutoInput(e: Loaded) {
  return {
    birthDate: decrypt(e.birthDate),
    hireDate: toISODate(e.hireDate),
    rehireDate: e.rehireDate ? toISODate(e.rehireDate) : null,
    retireDate: e.retireDate ? toISODate(e.retireDate) : null,
    onLeave: e.onLeave,
    dependents: e.dependents.map((d) => ({
      relation: d.relation,
      birthDate: decrypt(d.birthDate),
      incomeOk: d.incomeOk,
      healthInsDependent: d.healthInsDependent,
      familyAllowance: d.familyAllowance,
    })),
  };
}

export async function loadEmployeesWithAuto(asOf: string, rules: AutoRules, where: object = {}) {
  const rows = await loadEmployeesRaw(where);
  return rows.map((e) => {
    const input = toAutoInput(e);
    return {
      e,
      input,
      auto: computeAuto(input, asOf, rules),
      alerts: dependentAlerts(input.dependents, asOf, rules),
      salary: salaryAt(e.salaries, asOf),
    };
  });
}

/** 基準日時点で適用されている給与(適用開始日が基準日以前で最新のもの)。 */
function salaryAt(rows: { effectiveFrom: Date; amount: string }[], asOf: string): number | null {
  const r = rows.find((x) => toISODate(x.effectiveFrom) <= asOf);
  return r ? Number(decrypt(r.amount)) : null;
}

/** 表示用の等級名(給料表の等級があればそれを優先)。 */
export function gradeLabel(e: { salaryGrade?: { label: string; table: { scope: string } } | null; grade?: { name: string } | null }): string {
  if (e.salaryGrade) return `${e.salaryGrade.label}(${e.salaryGrade.table.scope})`;
  return e.grade?.name ?? "";
}
