import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { toWareki } from "@/lib/dates";

export const dynamic = "force-dynamic";

export default async function SalaryTablePage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireConsentedUser();
  if (!u.canSeeSensitive) return <p className="error">給料表は人事・経営のみ見られます。</p>;
  const { id } = await params;
  const t = await prisma.salaryTable.findUnique({ where: { id }, include: { grades: { orderBy: { order: "asc" } } } });
  if (!t) notFound();
  const steps = Array.from({ length: 21 }, (_, i) => i);
  return (
    <>
      <p className="muted"><Link href="/settings/salary-tables">給料表</Link></p>
      <h1>{t.name}</h1>
      <p className="muted">対象: {t.scope} / 適用開始 {toWareki(t.effectiveFrom)}{t.sourceSheet ? ` / 取り込み元シート「${t.sourceSheet}」` : ""}{t.note ? ` / ${t.note}` : ""}</p>
      {t.noLicenseDeduction ? <p className="note">普通自動車免許を取得していない人は、該当する号数の額から {t.noLicenseDeduction.toLocaleString("ja-JP")}円 を差し引きます(社員情報の「普通免許なし」に印がある人)。</p> : null}
      <p className="muted">単位: 月額の等級は円/月、年額の等級は円/年。1号上がるごとの増額は等級ごとに異なります。</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>号</th>
              {t.grades.map((g) => (
                <th key={g.id} className="num">{g.label}<br /><span className="muted">{g.payUnit}額</span></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {steps.map((s) => (
              <tr key={s}>
                <th>{s}号</th>
                {t.grades.map((g) => (
                  <td key={g.id} className="num">{g.steps[s]?.toLocaleString("ja-JP")}</td>
                ))}
              </tr>
            ))}
            <tr>
              <th>1号あたり</th>
              {t.grades.map((g) => (
                <td key={g.id} className="num muted">+{(g.steps[1] - g.steps[0]).toLocaleString("ja-JP")}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
