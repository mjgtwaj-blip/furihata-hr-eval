// 給料表(等級 × 号数)にもとづく昇降給の計算。最終決定は人が行う。

export type GradeLike = { label: string; payUnit: string; steps: number[] };

export const MAX_STEP = 20;

export type TableSuggestion = {
  fromStep: number;
  toStep: number;
  appliedChange: number; // 上限・下限で丸めた後の増減
  tableOld: number; // 給料表上の現在額
  tableNew: number; // 給料表上の新しい額
  raise: number; // 新しい額 − 旧給与(実際の給与があればそれとの差)
  newSalary: number;
  cappedTop: boolean; // 20号を超えた(昇格の検討が必要)
  cappedBottom: boolean; // 0号を下回った
  mismatch: boolean; // 実際の旧給与が給料表の額と違う
};

/** 号数を増減した結果を給料表から引く。上限20号・下限0号で止める。 */
export function suggestFromTable(grade: GradeLike, currentStep: number, change: number, actualOld?: number | null): TableSuggestion {
  const max = Math.min(MAX_STEP, grade.steps.length - 1);
  const from = Math.max(0, Math.min(max, currentStep));
  const raw = from + change;
  const to = Math.max(0, Math.min(max, raw));
  const tableOld = grade.steps[from];
  const tableNew = grade.steps[to];
  const old = actualOld ?? tableOld;
  return {
    fromStep: from,
    toStep: to,
    appliedChange: to - from,
    tableOld,
    tableNew,
    raise: tableNew - old,
    newSalary: tableNew,
    cappedTop: raw > max,
    cappedBottom: raw < 0,
    mismatch: actualOld != null && actualOld !== tableOld,
  };
}

/** 普通免許なしなどで、表の各号の額から一律に差し引いた表にする。 */
export function withDeduction<G extends GradeLike>(grade: G, deduction: number): G {
  return deduction ? { ...grade, steps: grade.steps.map((s) => s - deduction) } : grade;
}

/** 社員に当てはまる減額(普通免許なしで、その給料表に減額の定めがあるとき)。 */
export function licenseDeduction(emp: { noLicense: boolean }, table: { noLicenseDeduction: number | null } | null | undefined): number {
  return emp.noLicense && table?.noLicenseDeduction ? table.noLicenseDeduction : 0;
}

/** 給与額から、給料表のどの号数に当たるかを探す(見つからなければ null)。 */
export function stepForAmount(grade: GradeLike, amount: number): number | null {
  const i = grade.steps.indexOf(amount);
  return i >= 0 ? i : null;
}

