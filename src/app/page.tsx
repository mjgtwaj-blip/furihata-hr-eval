import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { STATUS_LABEL } from "@/lib/evaluation";
import { fiscalYearLabel, halfLabel } from "@/lib/dates";
import type { EvalStatus } from "@prisma/client";

export const dynamic = "force-dynamic";

export default async function Home() {
  const u = await requireConsentedUser();
  const me = u.employeeId;
  const include = { period: true, employee: { include: { department: true } } } as const;
  const mine = me ? await prisma.evaluation.findMany({ where: { employeeId: me }, include, orderBy: { period: { startDate: "desc" } } }) : [];
  const waiting = me
    ? await prisma.evaluation.findMany({
        where: {
          OR: [
            { firstEvaluatorId: me, status: "SELF_DONE" },
            { secondEvaluatorId: me, status: "FIRST_DONE" },
            { finalEvaluatorId: me, status: "SECOND_DONE" },
          ],
        },
        include,
        orderBy: { employee: { code: "asc" } },
      })
    : [];
  const assigned = me
    ? await prisma.evaluation.findMany({
        where: { OR: [{ firstEvaluatorId: me }, { secondEvaluatorId: me }, { finalEvaluatorId: me }], period: { closed: false } },
        include,
        orderBy: { employee: { code: "asc" } },
      })
    : [];
  const raterPeriods = me ? await prisma.periodRater.findMany({ where: { employeeId: me, period: { closed: false } }, include: { period: true } }) : [];

  const myTodo = mine.filter((e) => e.status === "NOT_STARTED" || e.status === "GOAL_SET");

  return (
    <>
      <h1>ホーム</h1>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>やること</h2>
        {myTodo.length === 0 && waiting.length === 0 ? (
          <p className="muted">いま対応が必要な評価はありません。</p>
        ) : (
          <ul>
            {myTodo.map((e) => (
              <li key={e.id}>
                <Link href={`/evaluations/${e.id}`}>
                  {label(e.period)} 自分の{e.status === "NOT_STARTED" ? "目標設定" : "自己評価"}
                </Link>
              </li>
            ))}
            {waiting.map((e) => (
              <li key={e.id}>
                <Link href={`/evaluations/${e.id}`}>
                  {label(e.period)} {e.employee.name}さんの{e.status === "SELF_DONE" ? "1次評価" : e.status === "FIRST_DONE" ? "2次評価" : "最終評価"}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {raterPeriods.length > 0 && (
          <p className="muted">
            多面評価者に指定されています。各社員の評価シートの「多面評価」欄から入力できます。
            {(u.isHR || u.isExec) ? "" : "(担当者一覧は下の表から開けます)"}
          </p>
        )}
      </div>

      <h2>自分の評価</h2>
      {mine.length === 0 ? (
        <p className="muted">評価シートはまだありません。</p>
      ) : (
        <EvalTable rows={mine} showName={false} />
      )}

      {assigned.length > 0 && (
        <>
          <h2>担当している社員(評価中の期)</h2>
          <EvalTable rows={assigned} showName />
        </>
      )}
      {raterPeriods.length > 0 && <RaterList periodIds={raterPeriods.map((r) => r.periodId)} me={me!} />}
    </>
  );
}

function label(p: { fiscalYear: number; half: "FIRST" | "SECOND" }) {
  return `${fiscalYearLabel(p.fiscalYear)}${halfLabel(p.half)}`;
}

type Row = {
  id: string;
  status: EvalStatus;
  period: { fiscalYear: number; half: "FIRST" | "SECOND" };
  employee: { name: string; department: { name: string } };
};

function EvalTable({ rows, showName }: { rows: Row[]; showName: boolean }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>期</th>
            {showName && <th>氏名</th>}
            {showName && <th className="hide-sm">所属</th>}
            <th>状況</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.id}>
              <td>{label(e.period)}</td>
              {showName && <td>{e.employee.name}</td>}
              {showName && <td className="hide-sm">{e.employee.department.name}</td>}
              <td>
                <span className={`badge ${e.status}`}>{STATUS_LABEL[e.status]}</span>
              </td>
              <td>
                <Link href={`/evaluations/${e.id}`}>開く</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function RaterList({ periodIds, me }: { periodIds: string[]; me: string }) {
  const rows = await prisma.evaluation.findMany({
    where: { periodId: { in: periodIds }, employeeId: { not: me }, status: { not: "FINALIZED" } },
    include: { period: true, employee: { include: { department: true } }, raterScores: { where: { raterId: me } } },
    orderBy: { employee: { code: "asc" } },
  });
  return (
    <>
      <h2>多面評価の入力</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>期</th>
              <th>氏名</th>
              <th>入力</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id}>
                <td>{label(e.period)}</td>
                <td>{e.employee.name}</td>
                <td>{e.raterScores.length > 0 ? <span className="badge FINALIZED">入力済</span> : <span className="badge">未入力</span>}</td>
                <td>
                  <Link href={`/evaluations/${e.id}#rater`}>入力する</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
