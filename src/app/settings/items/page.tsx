import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { toWareki } from "@/lib/dates";

export const dynamic = "force-dynamic";
const STATUS = { DRAFT: "下書き", ACTIVE: "有効", RETIRED: "廃止" } as const;

export default async function ItemSetsPage() {
  const u = await requireConsentedUser();
  if (!u.isHR && !u.isExec) return <p className="error">人事・経営のみ見られます。</p>;
  const sets = await prisma.itemSet.findMany({ orderBy: { effectiveFrom: "desc" }, include: { paySystem: true, _count: { select: { evaluations: true } } } });
  return (
    <>
      <h1>評価項目(版の管理)</h1>
      <p className="muted">項目を変えるときは、今の版を複製して下書きを作り、編集してから「有効にする」を押します。過去の版で作られた評価シートは、その版のまま残ります。</p>
      <table>
        <thead><tr><th>版</th><th>対象制度</th><th>適用開始</th><th>状態</th><th className="num">項目数/人</th><th>後半の方式</th><th className="num">使用シート</th></tr></thead>
        <tbody>
          {sets.map((s) => (
            <tr key={s.id}>
              <td><Link href={`/settings/items/${s.id}`}>{s.name}</Link></td>
              <td>{s.paySystem?.name ?? "全制度共通"}</td>
              <td>{toWareki(s.effectiveFrom)}</td>
              <td><span className={`badge ${s.status === "ACTIVE" ? "FINALIZED" : ""}`}>{STATUS[s.status]}</span></td>
              <td className="num">{s.compItemCount}</td>
              <td>{s.latterType === "MULTI_RATER" ? "多面評価" : "総合コメント評価"}</td>
              <td className="num">{s._count.evaluations}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
