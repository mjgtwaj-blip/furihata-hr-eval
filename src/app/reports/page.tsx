import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { getRankRules } from "@/lib/settings";
import { fiscalYearLabel, halfLabel } from "@/lib/dates";
import { BarChart, LineChart } from "@/components/Charts";

export const dynamic = "force-dynamic";

type SP = Promise<{ period?: string }>;

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

export default async function ReportsPage({ searchParams }: { searchParams: SP }) {
  const u = await requireConsentedUser();
  if (!u.isHR && !u.isExec) return <p className="error">人事・経営のみ見られます。</p>;
  const sp = await searchParams;
  const periods = await prisma.period.findMany({
    orderBy: [{ fiscalYear: "asc" }, { half: "asc" }],
    include: { evaluations: { where: { status: "FINALIZED" }, select: { totalScore: true, finalRank: true, autoRank: true, header: true } } },
  });
  if (!periods.length) return <p>評価期間がまだありません。</p>;
  const label = (p: (typeof periods)[number]) => `${fiscalYearLabel(p.fiscalYear)}${halfLabel(p.half)}`;
  const withData = periods.filter((p) => p.evaluations.length);
  const selected = periods.find((p) => p.id === sp.period) ?? withData[withData.length - 1] ?? periods[periods.length - 1];
  const rules = await getRankRules();
  const evs = selected.evaluations;
  const rankCounts = rules.map((r) => ({ label: r.rank, value: evs.filter((e) => (e.finalRank ?? e.autoRank) === r.rank).length }));
  const trend = periods.map((p) => ({ label: label(p), value: avg(p.evaluations.map((e) => e.totalScore ?? 0)), note: `${p.evaluations.length}名` }));
  const depts = new Map<string, number[]>();
  for (const e of evs) {
    const d = (e.header as { department?: string }).department || "(所属なし)";
    depts.set(d, [...(depts.get(d) ?? []), e.totalScore ?? 0]);
  }
  const deptAvg = [...depts.entries()].map(([d, xs]) => ({ label: d, value: avg(xs), n: xs.length }));

  return (
    <>
      <h1>グラフ</h1>
      <p className="muted">確定した評価だけを数えています。点数は100点満点の合計(最終)です。</p>
      <form className="card" method="get">
        <label>期</label>
        <div className="row" style={{ justifyContent: "flex-start" }}>
          <select name="period" defaultValue={selected.id} style={{ flex: "0 0 auto" }}>
            {[...periods].reverse().map((p) => (
              <option key={p.id} value={p.id}>{label(p)}({p.evaluations.length}名)</option>
            ))}
          </select>
          <button className="secondary" style={{ flex: "0 0 auto" }}>表示</button>
        </div>
      </form>

      <div className="card">
        <BarChart title={`評価ランクの分布(${label(selected)}、${evs.length}名)`} data={rankCounts} unit="名" integer />
        <details>
          <summary>表で見る</summary>
          <table>
            <thead><tr><th>ランク</th><th className="num">人数</th></tr></thead>
            <tbody>{rankCounts.map((r) => <tr key={r.label}><td>{r.label}</td><td className="num">{r.value}</td></tr>)}</tbody>
          </table>
        </details>
      </div>

      <div className="card">
        <BarChart title={`所属別の平均点(${label(selected)})`} data={deptAvg} unit="点" />
        <details>
          <summary>表で見る</summary>
          <table>
            <thead><tr><th>所属</th><th className="num">人数</th><th className="num">平均点</th></tr></thead>
            <tbody>{deptAvg.map((r) => <tr key={r.label}><td>{r.label}</td><td className="num">{r.n}</td><td className="num">{r.value ?? "-"}</td></tr>)}</tbody>
          </table>
        </details>
      </div>

      <div className="card">
        <LineChart title="全社の平均点の推移" data={trend} max={100} unit="点" />
        <details>
          <summary>表で見る</summary>
          <table>
            <thead><tr><th>期</th><th className="num">人数</th><th className="num">平均点</th></tr></thead>
            <tbody>{periods.map((p, i) => <tr key={p.id}><td><Link href={`/reports?period=${p.id}`}>{label(p)}</Link></td><td className="num">{p.evaluations.length}</td><td className="num">{trend[i].value ?? "-"}</td></tr>)}</tbody>
          </table>
        </details>
      </div>
      <p className="muted">一人ひとりの点数の推移は、従業員リストから各社員の詳細を開くと見られます。</p>
    </>
  );
}
