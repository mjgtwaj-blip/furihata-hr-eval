import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { fiscalYearLabel, halfLabel, toWareki } from "@/lib/dates";
import { STATUS_LABEL, STATUS_ORDER, type EvalHeader } from "@/lib/evaluation";
import { generate, saveRaters, toggleClosed } from "../actions";

export const dynamic = "force-dynamic";

export default async function PeriodDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; dept?: string }> }) {
  const u = await requireConsentedUser();
  if (!u.isHR && !u.isExec) return <p className="error">人事・経営のみ見られます。</p>;
  const { id } = await params;
  const sp = await searchParams;
  const p = await prisma.period.findUnique({
    where: { id },
    include: {
      raters: true,
      evaluations: { include: { employee: { include: { department: true } } }, orderBy: { employee: { code: "asc" } } },
    },
  });
  if (!p) notFound();
  const noLevel = await prisma.employee.count({ where: { retireDate: null, careerLevel: null, paySystem: { active: true } } });
  const people = await prisma.employee.findMany({ where: { retireDate: null }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } });
  const depts = [...new Set(p.evaluations.map((e) => e.employee.department.name))];
  const rows = sp.dept ? p.evaluations.filter((e) => e.employee.department.name === sp.dept) : p.evaluations;
  const count = (s: string) => rows.filter((e) => e.status === s).length;
  const ids = new Set(p.evaluations.map((e) => e.firstEvaluatorId).concat(p.evaluations.map((e) => e.secondEvaluatorId), p.evaluations.map((e) => e.finalEvaluatorId)).filter(Boolean) as string[]);
  const names = Object.fromEntries((await prisma.employee.findMany({ where: { id: { in: [...ids] } }, select: { id: true, name: true } })).map((e) => [e.id, e.name]));
  const pending = (e: (typeof rows)[number]) =>
    e.status === "NOT_STARTED" || e.status === "GOAL_SET" ? "本人" :
    e.status === "SELF_DONE" ? names[e.firstEvaluatorId ?? ""] ?? "1次評価者" :
    e.status === "FIRST_DONE" ? names[e.secondEvaluatorId ?? ""] ?? "2次評価者" :
    e.status === "SECOND_DONE" ? names[e.finalEvaluatorId ?? ""] ?? "最終評価者" : "";

  return (
    <>
      <p className="muted"><Link href="/periods">評価期間・進捗</Link></p>
      <h1>{fiscalYearLabel(p.fiscalYear)}{halfLabel(p.half)} {p.closed && <span className="badge">締め済み</span>}</h1>
      {sp.msg && <p className="ok">{sp.msg}</p>}
      {noLevel > 0 && !p.closed && (
        <p className="note">
          新人判定の段階が決まっていない社員が{noLevel}名います。段階が未設定の社員の評価シートは作られません。
          評価シートを作る前に、上司が<Link href="/levels">新人判定の段階</Link>で決めてください。
        </p>
      )}
      <p className="muted">評価期間 {toWareki(p.startDate)}〜{toWareki(p.endDate)} / 審査期間 {p.reviewStart ? `${toWareki(p.reviewStart)}〜${toWareki(p.reviewEnd)}` : "-"}</p>

      <div className="card">
        <div className="row" style={{ alignItems: "center" }}>
          {STATUS_ORDER.map((s) => (
            <div key={s} style={{ flex: "1 1 100px" }}>
              <div className="muted">{STATUS_LABEL[s]}</div>
              <div style={{ fontSize: 24, fontWeight: 700 }}>{count(s)}</div>
            </div>
          ))}
        </div>
      </div>

      <form className="row" style={{ marginBottom: 8 }}>
        <div style={{ flex: "0 0 200px" }}>
          <select name="dept" defaultValue={sp.dept ?? ""}>
            <option value="">全部署</option>
            {depts.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div style={{ flex: "0 0 auto" }}><button className="secondary">絞り込む</button></div>
      </form>

      <div className="table-wrap">
        <table>
          <thead><tr><th>社員番号</th><th>氏名</th><th>所属</th><th>状況</th><th>待っている人</th><th className="num">合計</th><th>ランク</th><th></th></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id}>
                <td>{e.employee.code}</td>
                <td>{(e.header as unknown as EvalHeader).name}</td>
                <td>{e.employee.department.name}</td>
                <td><span className={`badge ${e.status}`}>{STATUS_LABEL[e.status]}</span></td>
                <td>{pending(e)}</td>
                <td className="num">{e.totalScore ?? "-"}</td>
                <td>{e.finalRank ?? e.autoRank ?? "-"}</td>
                <td><Link href={`/evaluations/${e.id}`}>開く</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {u.isHR && (
        <>
          <div className="card" style={{ marginTop: 16 }}>
            <h2 style={{ marginTop: 0 }}>評価シートの作成</h2>
            <p className="muted">期間末日時点の評価対象者(入社6か月未満・休職中などを除く)の評価シートを作ります。作成済みの人は飛ばします。</p>
            <form action={generate.bind(null, p.id)}><button>対象者のシートを作る</button></form>
          </div>
          <form action={saveRaters.bind(null, p.id)} className="card">
            <h2 style={{ marginTop: 0 }}>多面評価者(この期)</h2>
            <div className="grid2">
              {people.map((e) => (
                <label key={e.id} style={{ display: "flex", gap: 6, color: "inherit" }}>
                  <input type="checkbox" name="rater" value={e.id} defaultChecked={p.raters.some((r) => r.employeeId === e.id)} /> {e.code} {e.name}
                </label>
              ))}
            </div>
            <p><button>保存する</button></p>
          </form>
          <form action={toggleClosed.bind(null, p.id)}>
            <button className="secondary">{p.closed ? "受付を再開する" : "この期を締める"}</button>
          </form>
        </>
      )}
    </>
  );
}
