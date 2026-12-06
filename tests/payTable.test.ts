import { describe, it, expect } from "vitest";
import { suggestFromTable, stepForAmount, placementGuide } from "@/lib/payTable";

// 全社表 1等級(月給): 260,000円 + 250円/号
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
  it("初任格付けの目安", () => {
    expect(placementGuide(24, 0)).toEqual({ byAge: 1, byDependents: null });
    expect(placementGuide(31, 2)).toEqual({ byAge: 3, byDependents: 2 });
    expect(placementGuide(45, 7)).toEqual({ byAge: 5, byDependents: 5 });
  });
});
