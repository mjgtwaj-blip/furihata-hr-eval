import { describe, it, expect } from "vitest";
import { ageAt, monthsBetween, toWareki, fiscalYearLabel, dateOfAge, formatYearsMonths } from "@/lib/dates";
import { competencySubtotal, latterSubtotal, rankFor, raterAveragePoints, DEFAULT_RANK_RULES, suggestPay, formatStep } from "@/lib/calc";
import { computeAuto, dependentAlerts, dependentSummary, evalEligibility, periodFor, DEFAULT_AUTO_RULES } from "@/lib/employeeAuto";

describe("dates", () => {
  it("満年齢は誕生日当日に加齢", () => {
    expect(ageAt("1990-04-10", "2026-04-09")).toBe(35);
    expect(ageAt("1990-04-10", "2026-04-10")).toBe(36);
  });
  it("在籍月数", () => {
    expect(monthsBetween("2020-04-01", "2026-09-30")).toBe(77);
    expect(formatYearsMonths(77)).toBe("6年5ヶ月");
    expect(monthsBetween("2027-01-01", "2026-09-30")).toBeNull();
  });
  it("和暦", () => {
    expect(toWareki("2026-12-06")).toBe("令和8年12月6日");
    expect(toWareki("2019-05-01")).toBe("令和元年5月1日");
    expect(toWareki("2019-04-30")).toBe("平成31年4月30日");
    expect(fiscalYearLabel(2025)).toBe("令和7年度");
  });
  it("うるう日生まれ", () => {
    expect(dateOfAge("2008-02-29", 16)).toBe("2024-02-29");
    expect(dateOfAge("2008-02-29", 19)).toBe("2027-03-01");
  });
});

const set8 = { compItemCount: 8, perItemMax: 10, compMax: 80, latterType: "MULTI_RATER" as const, latterMax: 20 };
const set7 = { ...set8, compItemCount: 7, latterType: "COMMENT" as const };

describe("calc", () => {
  it("改定案: 8項目×10点 → 80点満点", () => {
    const items = Array.from({ length: 8 }, () => ({ scoreSelf: 7, scoreFirst: 6, scoreSecond: 6, scoreFinal: 6 }));
    expect(competencySubtotal(items, set8, "final").converted).toBe(48);
  });
  it("旧様式: 7項目×10点を80点に換算", () => {
    const items = Array.from({ length: 7 }, () => ({ scoreSelf: null, scoreFirst: null, scoreSecond: null, scoreFinal: 7 }));
    expect(competencySubtotal(items, set7, "final").converted).toBe(56);
  });
  it("多面評価の帯換算", () => {
    expect(raterAveragePoints([85, 75]).points).toBe(7);
    expect(raterAveragePoints([49]).points).toBe(0);
    expect(raterAveragePoints([90, 100]).points).toBe(8);
    expect(raterAveragePoints([]).points).toBe(0);
  });
  it("後半20点(改定案)", () => {
    const ev = { latterSelf: null, latterFirst: 3, latterSecond: 3, latterFinal: 4 };
    expect(latterSubtotal(set8, ev, [80, 80], "final")).toBe(17);
  });
  it("ランク判定は様式の境界どおり", () => {
    expect(rankFor(35.9, DEFAULT_RANK_RULES)?.rank).toBe("D-");
    expect(rankFor(36, DEFAULT_RANK_RULES)?.rank).toBe("D");
    expect(rankFor(56, DEFAULT_RANK_RULES)?.rank).toBe("B");
    expect(rankFor(85.9, DEFAULT_RANK_RULES)?.rank).toBe("S");
    expect(rankFor(100, DEFAULT_RANK_RULES)?.stepChange).toBe(8);
  });
  it("昇降給の提案", () => {
    expect(suggestPay(250000, 2, 1500)).toEqual({ raise: 3000, newSalary: 253000 });
    expect(suggestPay(250000, 2, null).newSalary).toBeNull();
    expect(formatStep(-4)).toBe("△4");
  });
});

describe("employee auto", () => {
  it("評価期間(4月始まり)", () => {
    expect(periodFor("2026-12-06")).toMatchObject({ fiscalYear: 2026, half: "SECOND", start: "2026-10-01", end: "2027-03-31" });
    expect(periodFor("2027-02-01")).toMatchObject({ fiscalYear: 2026, half: "SECOND" });
    expect(periodFor("2026-05-01")).toMatchObject({ half: "FIRST", end: "2026-09-30" });
  });
  it("入社6か月未満は対象外、再入社日から数える", () => {
    const e = { birthDate: "1990-01-01", hireDate: "2010-04-01", rehireDate: "2026-11-01", dependents: [] };
    expect(evalEligibility(e, "2027-03-31")).toEqual({ eligible: false, reason: "入社6か月未満" });
    expect(evalEligibility({ ...e, rehireDate: null }, "2027-03-31").eligible).toBe(true);
    expect(evalEligibility({ ...e, rehireDate: null, onLeave: true }, "2027-03-31").reason).toBe("休職中");
  });
  it("扶養人数(税法: 12/31時点で16歳以上/未満)", () => {
    const deps = [
      { relation: "配偶者", birthDate: "1988-01-01", incomeOk: true, healthInsDependent: true, familyAllowance: true },
      { relation: "長男", birthDate: "2010-12-31", incomeOk: true, healthInsDependent: true, familyAllowance: true },
      { relation: "長女", birthDate: "2015-06-01", incomeOk: true, healthInsDependent: true, familyAllowance: false },
    ];
    const s = dependentSummary(deps, "2026-06-01");
    expect(s).toMatchObject({ taxGeneral: 1, taxYoung: 1, count: 2, healthIns: 3, allowance: 2 });
    expect(dependentSummary(deps, "2026-06-01", { ...DEFAULT_AUTO_RULES, includeYoung: false }).count).toBe(1);
    expect(dependentSummary(deps, "2026-06-01", { ...DEFAULT_AUTO_RULES, dependentBasis: "HEALTH" }).count).toBe(3);
  });
  it("扶養の変化通知", () => {
    const deps = [{ relation: "長男", birthDate: "2010-12-20", incomeOk: true, healthInsDependent: true, familyAllowance: true }];
    expect(dependentAlerts(deps, "2026-12-06")).toEqual([{ relation: "長男", age: 16, date: "2026-12-20", daysLeft: 14 }]);
  });
  it("自動項目まとめ", () => {
    const a = computeAuto({ birthDate: "1985-07-15", hireDate: "2015-04-01", dependents: [] }, "2026-12-06");
    expect(a.age).toBe(41);
    expect(a.tenureMonths).toBe(140);
    expect(a.eligibility.eligible).toBe(true);
  });
});
