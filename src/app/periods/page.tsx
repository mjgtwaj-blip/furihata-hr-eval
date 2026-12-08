import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { fiscalYearLabel, halfLabel, toWareki } from "@/lib/dates";
import { createPeriod } from "./actions";

export const dynamic = "force-dynamic";

export default async function PeriodsPage() {
  const u = await requireConsentedUser();
  if (!u.isHR && !u.isExec) return <p className="error">人事・経営のみ見られます。</p>;
  const periods = await prisma.period.findMany({ orderBy: [{ fiscalYear: "desc" }, { half: "desc" }], include: { evaluations: { select: { status: true } } } });
  const thisYear = new Date().getFullYear();
  return (
    <>
      <h1>評価期間・進捗</h1>
      <p>
        <Link className="btn secondary" href="/reports">グラフで見る</Link>{" "}
        {u.isHR && <Link className="btn secondary" href="/periods/import">過去の評価シートを取り込む</Link>}
      </p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>期</th><th>評価期間</th><th className="num">シート数</th><th className="num">確定</th><th>状態</th></tr></thead>
          <tbody>
            {periods.map((p) => (
              <tr key={p.id}>
                <td><Link href={`/periods/${p.id}`}>{fiscalYearLabel(p.fiscalYear)}{halfLabel(p.half)}</Link></td>
                <td>{toWareki(p.startDate)}〜{toWareki(p.endDate)}</td>
                <td className="num">{p.evaluations.length}</td>
                <td className="num">{p.evaluations.filter((e) => e.status === "FINALIZED").length}</td>
                <td>{p.closed ? "締め済み" : "受付中"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {u.isHR && (
        <form action={createPeriod} className="card" style={{ marginTop: 16 }}>
          <h2 style={{ marginTop: 0 }}>評価期間を作る</h2>
          <div className="row">
            <div>
              <label>年度</label>
              <select name="fiscalYear" defaultValue={thisYear}>
                {[thisYear - 1, thisYear, thisYear + 1].map((y) => (
                  <option key={y} value={y}>{fiscalYearLabel(y)}({y})</option>
                ))}
              </select>
            </div>
            <div>
              <label>半期</label>
              <select name="half"><option value="FIRST">上半期</option><option value="SECOND">下半期</option></select>
            </div>
            <div><label>審査期間 開始</label><input type="date" name="reviewStart" /></div>
            <div><label>審査期間 終了</label><input type="date" name="reviewEnd" /></div>
          </div>
          <p className="muted">評価期間の開始日・末日は、制度ルールの「上期の開始月」から自動で決まります。</p>
          <button>作成する</button>
        </form>
      )}
    </>
  );
}
