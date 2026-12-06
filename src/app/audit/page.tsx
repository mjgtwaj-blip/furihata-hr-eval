import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";

export const dynamic = "force-dynamic";

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const u = await requireConsentedUser();
  if (!u.isHR && !u.isExec && !u.isAdmin) return <p className="error">権限がありません。</p>;
  const page = Math.max(1, Number((await searchParams).page ?? 1));
  const logs = await prisma.auditLog.findMany({ orderBy: { at: "desc" }, take: 100, skip: (page - 1) * 100 });
  const hide = u.isAdmin && !u.isHR && !u.isExec; // システム管理は内容を見られない
  return (
    <>
      <h1>変更履歴</h1>
      <p className="muted">誰が・いつ・何を変更したかの記録です。金額・生年月日は記録上も伏せています。{hide && "システム管理の権限では変更内容は伏せて表示します。"}</p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>日時</th><th>操作した人</th><th>対象</th><th>操作</th><th>内容</th></tr></thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id}>
                <td style={{ whiteSpace: "nowrap" }}>{l.at.toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })}</td>
                <td>{l.actorName}</td>
                <td>{l.entity}</td>
                <td>{l.action}</td>
                <td><code style={{ fontSize: 12, wordBreak: "break-all" }}>{hide ? "***" : JSON.stringify(l.after ?? l.before ?? "").slice(0, 300)}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        {page > 1 && <a href={`?page=${page - 1}`}>新しい方へ</a>} {logs.length === 100 && <a href={`?page=${page + 1}`}>古い方へ</a>}
      </p>
    </>
  );
}
