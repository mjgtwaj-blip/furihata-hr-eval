// 日付・和暦ユーティリティ。DB は西暦で保持し、表示時だけ和暦に変換する。

export type YMD = { y: number; m: number; d: number };

export function parseYMD(s: string | Date): YMD {
  if (s instanceof Date) {
    return { y: s.getUTCFullYear(), m: s.getUTCMonth() + 1, d: s.getUTCDate() };
  }
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s.trim());
  if (!m) throw new Error(`日付の形式が正しくありません: ${s}`);
  return { y: +m[1], m: +m[2], d: +m[3] };
}

export function toISODate(v: YMD | Date | string): string {
  const p = typeof v === "object" && "y" in v ? v : parseYMD(v as string | Date);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

export function toDate(v: string | YMD): Date {
  const p = typeof v === "string" ? parseYMD(v) : v;
  return new Date(Date.UTC(p.y, p.m - 1, p.d));
}

export function todayISO(): string {
  const now = new Date();
  // 日本時間の今日
  const jst = new Date(now.getTime() + 9 * 3600 * 1000);
  return toISODate({ y: jst.getUTCFullYear(), m: jst.getUTCMonth() + 1, d: jst.getUTCDate() });
}

function cmp(a: YMD, b: YMD) {
  return a.y - b.y || a.m - b.m || a.d - b.d;
}

/** 基準日時点の満年齢(誕生日当日に加齢)。 */
export function ageAt(birth: string | Date, asOf: string | Date): number {
  const b = parseYMD(birth);
  const t = parseYMD(asOf);
  let age = t.y - b.y;
  if (t.m < b.m || (t.m === b.m && t.d < b.d)) age--;
  return age;
}

/** 開始日から基準日までの期間(○年○ヶ月)。開始日が基準日より後なら null。 */
export function monthsBetween(start: string | Date, asOf: string | Date): number | null {
  const s = parseYMD(start);
  const t = parseYMD(asOf);
  if (cmp(t, s) < 0) return null;
  let months = (t.y - s.y) * 12 + (t.m - s.m);
  if (t.d < s.d) months--;
  return Math.max(0, months);
}

export function formatYearsMonths(months: number | null): string {
  if (months == null) return "-";
  return `${Math.floor(months / 12)}年${months % 12}ヶ月`;
}

/** 生年月日から、ある年齢に達する日。2/29生まれは平年は3/1。 */
export function dateOfAge(birth: string | Date, age: number): string {
  const b = parseYMD(birth);
  const y = b.y + age;
  if (b.m === 2 && b.d === 29) {
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    return toISODate(leap ? { y, m: 2, d: 29 } : { y, m: 3, d: 1 });
  }
  return toISODate({ y, m: b.m, d: b.d });
}

export function addDays(iso: string, days: number): string {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toISODate(d);
}

const ERAS = [
  { name: "令和", start: { y: 2019, m: 5, d: 1 } },
  { name: "平成", start: { y: 1989, m: 1, d: 8 } },
  { name: "昭和", start: { y: 1926, m: 12, d: 25 } },
];

/** 和暦表記(例: 令和8年12月6日)。 */
export function toWareki(v: string | Date | null | undefined, withDay = true): string {
  if (!v) return "";
  const p = parseYMD(v);
  for (const era of ERAS) {
    if (cmp(p, era.start) >= 0) {
      const n = p.y - era.start.y + 1;
      const ys = n === 1 ? "元" : String(n);
      return `${era.name}${ys}年${p.m}月${withDay ? `${p.d}日` : ""}`;
    }
  }
  return `${p.y}年${p.m}月${withDay ? `${p.d}日` : ""}`;
}

/** 年度の和暦表記(例: 2026 → 令和8年度)。 */
export function fiscalYearLabel(fy: number): string {
  if (fy >= 2019) return `令和${fy - 2018 === 1 ? "元" : fy - 2018}年度`;
  return `平成${fy - 1988}年度`;
}

export function halfLabel(half: "FIRST" | "SECOND"): string {
  return half === "FIRST" ? "上半期" : "下半期";
}
