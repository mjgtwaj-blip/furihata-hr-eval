import { describe, it, expect } from "vitest";
import { suggestFromTable, stepForAmount, withDeduction, licenseDeduction, licenseBlocksAnnual, annualTransitionError } from "@/lib/payTable";

// 試験用の表 1等級(月給): 260,000円 + 250円/号
const g1 = { label: "1等級", payUnit: "月", steps: Array.from({ length: 21 }, (_, i) => 260000 + 250 * i) };
// 年俸 9等級: 4,440,000円 + 10,000円/号
const g9 = { label: "9等級", payUnit: "年", steps: Array.from({ length: 21 }, (_, i) => 4440000 + 10000 * i) };

describe("給料表による昇降給", () => {
  it("号数を増やして新しい額を引く", () => {
    const s = suggestFromTable(g1, 5, 3);
    expect(s).toMatchObject({ fromStep: 5, toStep: 8, tableOld: 261250, tableNew: 262000, raise: 750, cappedTop: false });
  });
  it("年俸の等級", () => {
    expect(suggestFromTable(g9, 10, 4).newSalary).toBe(4580000);
  });
  it("20号で止まり、昇格の検討フラグが立つ", () => {
    const s = suggestFromTable(g1, 18, 6);
    expect(s.toStep).toBe(20);
    expect(s.appliedChange).toBe(2);
    expect(s.cappedTop).toBe(true);
  });
  it("0号より下がらない", () => {
    const s = suggestFromTable(g1, 2, -4);
    expect(s).toMatchObject({ toStep: 0, appliedChange: -2, cappedBottom: true, raise: -500 });
  });
  it("実際の給与が表と違えば差額は実際の給与から計算し、印を付ける", () => {
    const s = suggestFromTable(g1, 0, 1, 259000);
    expect(s.raise).toBe(1250);
    expect(s.mismatch).toBe(true);
  });
  it("給与額から号数を探す", () => {
    expect(stepForAmount(g1, 262500)).toBe(10);
    expect(stepForAmount(g1, 262600)).toBeNull();
  });
  it("免許未取得: 施工班の表(減額の定めあり)なら各号から1万円引いて計算する", () => {
    const d = licenseDeduction({ noLicense: true }, { noLicenseDeduction: 10000 });
    expect(d).toBe(10000);
    const s = suggestFromTable(withDeduction(g1, d), 5, 3);
    expect(s).toMatchObject({ tableOld: 251250, tableNew: 252000, raise: 750 });
    expect(stepForAmount(withDeduction(g1, d), 252500)).toBe(10);
  });
  it("免許未取得でも減額の定めがない表、または免許取得済みなら減額しない", () => {
    expect(licenseDeduction({ noLicense: true }, { noLicenseDeduction: null })).toBe(0);
    expect(licenseDeduction({ noLicense: false }, { noLicenseDeduction: 10000 })).toBe(0);
    expect(withDeduction(g1, 0)).toBe(g1);
  });
  it("普通免許なしの減額は月給の等級だけ。年俸の等級には当てない", () => {
    expect(licenseDeduction({ noLicense: true }, { noLicenseDeduction: 10000 }, g1)).toBe(10000);
    expect(licenseDeduction({ noLicense: true }, { noLicenseDeduction: 10000 }, g9)).toBe(0);
  });
  it("普通免許なしの人は年俸の等級に上がれない警告", () => {
    expect(licenseBlocksAnnual({ noLicense: true }, g1, g9)).toContain("昇格できません");
    expect(licenseBlocksAnnual({ noLicense: true }, g9)).toContain("年俸になれません");
    expect(licenseBlocksAnnual({ noLicense: true }, g1, g1)).toBeNull();
    expect(licenseBlocksAnnual({ noLicense: false }, g1, g9)).toBeNull();
  });
  it("月給から年俸の等級への移行は、上役の承認か国家資格(2級以上)が必要", () => {
    expect(annualTransitionError(g1, g9, { nationalQual2: false })).toContain("上役の承認");
    expect(annualTransitionError(g1, g9, { nationalQual2: true })).toBeNull();
    expect(annualTransitionError(g1, g9, { nationalQual2: false, annualApprovedBy: "部長" })).toBeNull();
    expect(annualTransitionError(g9, g9, { nationalQual2: false })).toBeNull(); // 年俸の中での昇格
    expect(annualTransitionError(g1, g1, { nationalQual2: false })).toBeNull();
  });
});
