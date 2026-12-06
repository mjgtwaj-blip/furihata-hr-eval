// 点数・ランク・昇降給の計算。AI は使わず、すべてここで計算する。

export type RankRuleLike = { minScore: number; maxScore: number | null; rank: string; stepChange: number };

export type ItemSetLike = {
  compItemCount: number;
  perItemMax: number;
  compMax: number;
  latterType: "COMMENT" | "MULTI_RATER";
  latterMax: number;
};

export type Stage = "self" | "first" | "second" | "final";

export type ItemScores = {
  scoreSelf: number | null;
  scoreFirst: number | null;
  scoreSecond: number | null;
  scoreFinal: number | null;
};

const stageKey = { self: "scoreSelf", first: "scoreFirst", second: "scoreSecond", final: "scoreFinal" } as const;

export function round1(n: number) {
  return Math.round(n * 10) / 10;
}

/** コンピテンシー小計(compMax 点満点に換算)。未入力は 0 点として扱う。 */
export function competencySubtotal(items: ItemScores[], set: ItemSetLike, stage: Stage): { raw: number; converted: number; filled: number } {
  const key = stageKey[stage];
  let raw = 0;
  let filled = 0;
  for (const it of items) {
    const v = it[key];
    if (v != null) {
      raw += v;
      filled++;
    }
  }
  const max = set.compItemCount * set.perItemMax;
  const converted = max > 0 ? round1((raw / max) * set.compMax) : 0;
  return { raw, converted, filled };
}

/** 多面評価者の平均点(0〜100)→ 最大8点への換算(改定案の帯)。 */
export const DEFAULT_RATER_BANDS: { min: number; points: number }[] = [
  { min: 90, points: 8 },
  { min: 80, points: 7 },
  { min: 70, points: 6 },
  { min: 60, points: 4 },
  { min: 50, points: 2 },
];

export function raterAveragePoints(scores: number[], bands = DEFAULT_RATER_BANDS): { average: number | null; points: number } {
  if (scores.length === 0) return { average: null, points: 0 };
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
  for (const b of bands) if (avg >= b.min) return { average: round1(avg), points: b.points };
  return { average: round1(avg), points: 0 };
}

/** 後半(latterMax 点満点)の小計。 */
export function latterSubtotal(
  set: ItemSetLike,
  ev: { latterSelf: number | null; latterFirst: number | null; latterSecond: number | null; latterFinal: number | null },
  raterScores: number[],
  stage: Stage,
): number {
  if (set.latterType === "COMMENT") {
    const v = { self: ev.latterSelf, first: ev.latterFirst, second: ev.latterSecond, final: ev.latterFinal }[stage];
    return Math.min(set.latterMax, v ?? 0);
  }
  // MULTI_RATER: 多面評価(最大8点)+ 1次・2次・最終(各1〜4点)
  const rp = raterAveragePoints(raterScores).points;
  const sum = rp + (ev.latterFirst ?? 0) + (ev.latterSecond ?? 0) + (ev.latterFinal ?? 0);
  return Math.min(set.latterMax, sum);
}

export function rankFor(total: number, rules: RankRuleLike[]): RankRuleLike | null {
  for (const r of rules) {
    if (total >= r.minScore && (r.maxScore == null || total < r.maxScore)) return r;
  }
  return null;
}

/** 様式に記載の初期ランク表。 */
export const DEFAULT_RANK_RULES: RankRuleLike[] = [
  { minScore: 0, maxScore: 36, rank: "D-", stepChange: -4 },
  { minScore: 36, maxScore: 46, rank: "D", stepChange: -2 },
  { minScore: 46, maxScore: 51, rank: "C-", stepChange: -1 },
  { minScore: 51, maxScore: 56, rank: "C", stepChange: 0 },
  { minScore: 56, maxScore: 61, rank: "B", stepChange: 1 },
  { minScore: 61, maxScore: 66, rank: "B+", stepChange: 2 },
  { minScore: 66, maxScore: 71, rank: "A", stepChange: 3 },
  { minScore: 71, maxScore: 76, rank: "A+", stepChange: 4 },
  { minScore: 76, maxScore: 86, rank: "S", stepChange: 6 },
  { minScore: 86, maxScore: null, rank: "S+", stepChange: 8 },
];

/** 昇降給の提案。号棒表が無い間は 1号棒あたりの金額 × 増減 を提案額とする。 */
export function suggestPay(oldSalary: number, stepChange: number, yenPerStep: number | null): { raise: number | null; newSalary: number | null } {
  if (yenPerStep == null) return { raise: null, newSalary: null };
  const raise = stepChange * yenPerStep;
  return { raise, newSalary: oldSalary + raise };
}

export function formatStep(n: number | null | undefined): string {
  if (n == null) return "";
  if (n < 0) return `△${-n}`;
  return n === 0 ? "0" : `+${n}`;
}

export function formatYen(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "";
  return `${n < 0 ? "△" : ""}${Math.abs(n).toLocaleString("ja-JP")}円`;
}
