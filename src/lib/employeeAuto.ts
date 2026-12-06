// 従業員リストの自動項目(年齢・在籍年数・扶養人数・評価対象判定・扶養変化の通知)
import { ageAt, dateOfAge, monthsBetween, parseYMD, toISODate, addDays } from "./dates";

export type AutoRules = {
  dependentBasis: "TAX" | "HEALTH" | "ALLOWANCE"; // 扶養人数の基準
  includeYoung: boolean; // 税法基準のとき年少扶養(16歳未満)も人数に含めるか
  minMonthsForEval: number; // 評価期間末日時点でこの月数未満は対象外
  excludeOnLeave: boolean; // 休職中は対象外
  alertAges: number[]; // 家族がこの年齢に達する日を通知
  alertDaysBefore: number; // 何日前から通知するか
  fiscalStartMonth: number; // 上期の開始月(下期は6か月後)
  familyAllowancePerDependent: number; // 家族手当(家族手当の対象1人あたり・円/月)
};

export const DEFAULT_AUTO_RULES: AutoRules = {
  dependentBasis: "TAX",
  includeYoung: true,
  minMonthsForEval: 6,
  excludeOnLeave: true,
  alertAges: [16, 19, 23],
  alertDaysBefore: 30,
  fiscalStartMonth: 4,
  familyAllowancePerDependent: 5000,
};

export type DependentInput = {
  relation: string;
  birthDate: string;
  incomeOk: boolean;
  healthInsDependent: boolean;
  familyAllowance: boolean;
};

export type EmployeeInput = {
  birthDate: string;
  hireDate: string;
  rehireDate?: string | null;
  retireDate?: string | null;
  onLeave?: boolean;
  dependents: DependentInput[];
};

export type PeriodRange = { label: string; start: string; end: string };

/** 基準日を含む(または基準日以降で最初の)評価期間を計算する。 */
export function periodFor(asOf: string, rules: AutoRules = DEFAULT_AUTO_RULES): { fiscalYear: number; half: "FIRST" | "SECOND"; start: string; end: string } {
  const t = parseYMD(asOf);
  const sm = rules.fiscalStartMonth;
  // 年度: 開始月より前なら前年度
  const fy = t.m >= sm ? t.y : t.y - 1;
  const firstStart = { y: fy, m: sm, d: 1 };
  const secondStartM = ((sm - 1 + 6) % 12) + 1;
  const secondStart = { y: sm + 6 > 12 ? fy + 1 : fy, m: secondStartM, d: 1 };
  const nextFirst = { y: fy + 1, m: sm, d: 1 };
  const inSecond = toISODate(t) >= toISODate(secondStart);
  if (!inSecond) return { fiscalYear: fy, half: "FIRST", start: toISODate(firstStart), end: addDays(toISODate(secondStart), -1) };
  return { fiscalYear: fy, half: "SECOND", start: toISODate(secondStart), end: addDays(toISODate(nextFirst), -1) };
}

export function effectiveStart(e: Pick<EmployeeInput, "hireDate" | "rehireDate">): string {
  return e.rehireDate || e.hireDate;
}

export type DependentSummary = {
  count: number; // 基準に沿った扶養人数
  taxGeneral: number; // 16歳以上(12/31時点)の税法上の扶養
  taxYoung: number; // 年少扶養(16歳未満)
  healthIns: number;
  allowance: number;
};

/** 扶養人数。税法上の年齢は基準日の属する年の12月31日時点で判定する。 */
export function dependentSummary(deps: DependentInput[], asOf: string, rules: AutoRules = DEFAULT_AUTO_RULES): DependentSummary {
  const dec31 = `${parseYMD(asOf).y}-12-31`;
  let taxGeneral = 0, taxYoung = 0, healthIns = 0, allowance = 0;
  for (const d of deps) {
    if (d.birthDate > asOf) continue; // 基準日時点で未出生
    if (d.incomeOk && d.relation !== "配偶者") {
      if (ageAt(d.birthDate, dec31) >= 16) taxGeneral++;
      else taxYoung++;
    }
    if (d.healthInsDependent) healthIns++;
    if (d.familyAllowance) allowance++;
  }
  const count =
    rules.dependentBasis === "HEALTH" ? healthIns :
    rules.dependentBasis === "ALLOWANCE" ? allowance :
    taxGeneral + (rules.includeYoung ? taxYoung : 0);
  return { count, taxGeneral, taxYoung, healthIns, allowance };
}

export type Eligibility = { eligible: boolean; reason: string };

/** 評価対象者かどうか(期間末日時点で判定)。 */
export function evalEligibility(e: EmployeeInput, periodEnd: string, rules: AutoRules = DEFAULT_AUTO_RULES): Eligibility {
  if (e.retireDate && e.retireDate <= periodEnd) return { eligible: false, reason: "期間内に退職" };
  if (rules.excludeOnLeave && e.onLeave) return { eligible: false, reason: "休職中" };
  const m = monthsBetween(effectiveStart(e), periodEnd);
  if (m == null) return { eligible: false, reason: "期間末日時点で未入社" };
  if (m < rules.minMonthsForEval) return { eligible: false, reason: `入社${rules.minMonthsForEval}か月未満` };
  return { eligible: true, reason: "" };
}

export type AutoFields = {
  age: number;
  tenureMonths: number | null;
  dependents: DependentSummary;
  nextPeriod: { fiscalYear: number; half: "FIRST" | "SECOND"; start: string; end: string };
  eligibility: Eligibility;
  familyAllowance: number; // 家族手当の見込み(円/月)
};

export function computeAuto(e: EmployeeInput, asOf: string, rules: AutoRules = DEFAULT_AUTO_RULES): AutoFields {
  const nextPeriod = periodFor(asOf, rules);
  const end = e.retireDate && e.retireDate < asOf ? e.retireDate : asOf;
  const out: AutoFields = {
    age: ageAt(e.birthDate, asOf),
    tenureMonths: monthsBetween(effectiveStart(e), end),
    dependents: dependentSummary(e.dependents, asOf, rules),
    nextPeriod,
    eligibility: evalEligibility(e, nextPeriod.end, rules),
    familyAllowance: 0,
  };
  out.familyAllowance = out.dependents.allowance * (rules.familyAllowancePerDependent ?? 0);
  return out;
}

export type DependentAlert = { relation: string; age: number; date: string; daysLeft: number };

/** 基準日から一定日数以内に、通知年齢に達する家族。 */
export function dependentAlerts(deps: DependentInput[], asOf: string, rules: AutoRules = DEFAULT_AUTO_RULES): DependentAlert[] {
  const out: DependentAlert[] = [];
  const limit = addDays(asOf, rules.alertDaysBefore);
  for (const d of deps) {
    for (const age of rules.alertAges) {
      const date = dateOfAge(d.birthDate, age);
      if (date >= asOf && date <= limit) {
        const daysLeft = Math.round((Date.parse(date) - Date.parse(asOf)) / 86400000);
        out.push({ relation: d.relation, age, date, daysLeft });
      }
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
