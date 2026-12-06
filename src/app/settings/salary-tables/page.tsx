import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { toWareki } from "@/lib/dates";
import { formatYen } from "@/lib/calc";

export const dynamic = "force-dynamic";

export default async function SalaryTablesPage() {
  const u = await requireConsentedUser();
  if (!u.canSeeSensitive) return <p className="error">給料表は人事・経営のみ見られます。</p>;
  const tables = await prisma.salaryTable.findMany({
    orderBy: [{ status: "asc" }, { scope: "asc" }, { effectiveFrom: "desc" }],
    include: { grades: { orderBy: { order: "asc" } }, _count: { select: { grades: true } } },
  });
  const counts = await prisma.employee.groupBy({ by: ["salaryGradeId"], _count: true, where: { retireDate: null } });
  const used = (t: (typeof tables)[number]) => t.grades.reduce((a, g) => a + (counts.find((c) => c.salaryGradeId === g.id)?._count ?? 0), 0);
  return (
    <>
      <h1>給料表</h1>
      <p className="muted">
        等級 × 号数(0〜20号)の金額表です。昇降給は、評価ランクの号棒増減だけ号数を動かして、この表から新しい額を提案します。
        給与改定案(Excel)から金額だけを取り込んでいます。
      </p>
      <table>
        <thead><tr><th>給料表</th><th>対象</th><th>適用開始</th><th>状態</th><th className="num">等級数</th><th>最低〜最高(0号)</th><th className="num">適用中の社員</th></tr></thead>
        <tbody>
          {tables.map((t) => (
            <tr key={t.id}>
              <td><Link href={`/settings/salary-tables/${t.id}`}>{t.name}</Link></td>
              <td>{t.scope}</td>
              <td>{toWareki(t.effectiveFrom)}</td>
              <td><span className={`badge ${t.status === "ACTIVE" ? "FINALIZED" : ""}`}>{t.status === "ACTIVE" ? "有効" : t.status === "DRAFT" ? "下書き" : "旧版"}</span></td>
              <td className="num">{t._count.grades}</td>
              <td>{formatYen(t.grades[0]?.steps[0])}〜{formatYen(t.grades.at(-1)?.steps[0])}</td>
              <td className="num">{used(t)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
