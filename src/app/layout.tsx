import "./globals.css";
import Link from "next/link";
import { getUser } from "@/lib/session";
import { prisma } from "@/lib/db";

export const metadata = { title: "人事評価 | 降旗興業" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const u = await getUser();
  const me = u?.employeeId ?? "-";
  const isBoss = !!u && (u.isHR || (await prisma.employee.count({ where: { OR: [{ firstEvaluatorId: me }, { secondEvaluatorId: me }, { finalEvaluatorId: me }] } })) > 0);
  return (
    <html lang="ja">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>
      <body>
        <header className="top">
          <span className="brand">降旗興業 人事評価</span>
          {u && (
            <>
              <Link href="/">ホーム</Link>
              {(u.isHR || u.isExec) && <Link href="/employees">従業員リスト</Link>}
              {(u.isHR || u.isExec) && <Link href="/periods">評価期間・進捗</Link>}
              {isBoss && <Link href="/levels">新人判定の段階</Link>}
              {(u.isHR || u.isExec) && <Link href="/reports">グラフ</Link>}
              {(u.isHR || u.isExec) && <Link href="/settings/items">評価項目</Link>}
              {(u.isHR || u.isExec) && <Link href="/settings/salary-tables">給料表</Link>}
              {(u.isHR || u.isExec) && <Link href="/settings/rules">制度ルール</Link>}
              {(u.isHR || u.isExec || u.isAdmin) && <Link href="/audit">変更履歴</Link>}
              <span className="me">
                {u.displayName}({u.roles.map(roleLabel).join("・")}) <a href="/logout">ログアウト</a>
              </span>
            </>
          )}
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}

function roleLabel(r: string) {
  return ({ EMPLOYEE: "本人", HR: "人事", EXEC: "経営", ADMIN: "システム管理" } as Record<string, string>)[r] ?? r;
}
