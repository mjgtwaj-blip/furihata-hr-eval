import Link from "next/link";
import { LineChart } from "@/components/Charts";
import { licenseDeduction, licenseBlocksAnnual } from "@/lib/payTable";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { decrypt } from "@/lib/crypto";
import { toISODate, toWareki, todayISO, formatYearsMonths, fiscalYearLabel, halfLabel, ageAt } from "@/lib/dates";
import { computeAuto, dependentAlerts } from "@/lib/employeeAuto";
import { getAutoRules } from "@/lib/settings";
import { formatYen } from "@/lib/calc";
import { STATUS_LABEL } from "@/lib/evaluation";
import { EmployeeForm } from "../EmployeeForm";
import { addDependent, removeDependent } from "../actions";

export const dynamic = "force-dynamic";

export default async function EmployeeDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string; asOf?: string }> }) {
  const u = await requireConsentedUser();
  if (!u.isHR && !u.isExec) return <p className="error">社員情報は人事・経営のみ見られます。</p>;
  const { id } = await params;
  const sp = await searchParams;
  const e = await prisma.employee.findUnique({
    where: { id },
    include: { dependents: true, salaryGrade: { include: { table: true } }, salaries: { orderBy: { effectiveFrom: "desc" } }, evaluations: { include: { period: true }, orderBy: { period: { startDate: "desc" } } } },
  });
  if (!e) notFound();
  const asOf = sp.asOf && /^\d{4}-\d{2}-\d{2}$/.test(sp.asOf) ? sp.asOf : todayISO();
  const rules = await getAutoRules();
  const deps = e.dependents.map((d) => ({ ...d, birth: decrypt(d.birthDate) }));
  const input = {
    birthDate: decrypt(e.birthDate),
    hireDate: toISODate(e.hireDate),
    rehireDate: e.rehireDate ? toISODate(e.rehireDate) : null,
    retireDate: e.retireDate ? toISODate(e.retireDate) : null,
    onLeave: e.onLeave,
    dependents: deps.map((d) => ({ relation: d.relation, birthDate: d.birth, incomeOk: d.incomeOk, healthInsDependent: d.healthInsDependent, familyAllowance: d.familyAllowance })),
  };
  const auto = computeAuto(input, asOf, rules);
  const alerts = dependentAlerts(input.dependents, asOf, { ...rules, alertDaysBefore: 365 });
  const readOnly = !u.isHR;
  const currentSalaryRow = e.salaries.find((x) => toISODate(x.effectiveFrom) <= asOf);
  const currentSalary = currentSalaryRow ? Number(decrypt(currentSalaryRow.amount)) : null;
  const addDep = addDependent.bind(null, e.id);
  const deduction = licenseDeduction(e, e.salaryGrade?.table, e.salaryGrade);
  const licenseWarning = licenseBlocksAnnual(e, e.salaryGrade);
  const trend = [...e.evaluations]
    .filter((ev) => ev.status === "FINALIZED")
    .reverse()
    .map((ev) => ({ label: `${fiscalYearLabel(ev.period.fiscalYear)}${halfLabel(ev.period.half)}`, value: ev.totalScore, note: ev.finalRank ?? ev.autoRank ?? undefined }));

  return (
    <>
      <p className="muted"><Link href="/employees">従業員リスト</Link></p>
      <h1>{e.name}({e.code})</h1>
      {sp.saved && <p className="ok">保存しました。</p>}
      {sp.error && <p className="error">{sp.error}</p>}
      {licenseWarning && <p className="error">{licenseWarning}</p>}

      <div className="card">
        <h2 style={{ marginTop: 0 }}>自動項目({toWareki(asOf)} 時点)</h2>
        <form className="row" style={{ marginBottom: 8 }}>
          <div style={{ flex: "0 0 200px" }}><input type="date" name="asOf" defaultValue={asOf} /></div>
          <div style={{ flex: "0 0 auto" }}><button className="secondary">基準日を変える</button></div>
        </form>
        <dl className="kv">
          <dt>年齢</dt><dd>{auto.age}歳</dd>
          <dt>在籍年数</dt><dd>{formatYearsMonths(auto.tenureMonths)}{e.rehireDate ? "(再入社日から)" : ""}</dd>
          <dt>扶養人数</dt><dd>{auto.dependents.count}人(税法上 一般{auto.dependents.taxGeneral}・年少{auto.dependents.taxYoung} / 健保{auto.dependents.healthIns} / 家族手当{auto.dependents.allowance})</dd>
          <dt>次回の評価対象期間</dt><dd>{fiscalYearLabel(auto.nextPeriod.fiscalYear)}{halfLabel(auto.nextPeriod.half)}({toWareki(auto.nextPeriod.start)}〜{toWareki(auto.nextPeriod.end)})</dd>
          <dt>評価対象</dt><dd>{auto.eligibility.eligible ? "対象" : `対象外(${auto.eligibility.reason})`}</dd>
          <dt>家族手当(見込)</dt><dd>{formatYen(auto.familyAllowance) || "0円"}/月 <span className="muted">(家族手当の対象{auto.dependents.allowance}人)</span></dd>
          <dt>給料表の位置</dt>
          <dd>
            {e.salaryGrade ? (
              <>
                {e.salaryGrade.table.name} {e.salaryGrade.label} {e.currentStep ?? "-"}号
                {e.currentStep != null && <> = {formatYen(e.salaryGrade.steps[e.currentStep] - deduction)}/{e.salaryGrade.payUnit}</>}
                {deduction > 0 && <span className="muted">(普通免許なしのため表の額から{formatYen(deduction)}減額)</span>}
                {e.currentStep != null && currentSalary != null && currentSalary !== e.salaryGrade.steps[e.currentStep] - deduction && (
                  <span className="badge warn">現給与と一致しません</span>
                )}
              </>
            ) : (
              "未設定"
            )}
          </dd>
        </dl>
      </div>

      <EmployeeForm
        id={e.id}
        readOnly={readOnly}
        init={{
          ...e,
          birthDate: input.birthDate,
          hireDate: input.hireDate,
          rehireDate: input.rehireDate,
          retireDate: input.retireDate,
        }}
      />

      <div className="card">
        <h2 style={{ marginTop: 0 }}>扶養家族 <span className="sensitive">機微</span></h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>続柄</th><th>生年月日</th><th className="num">年齢</th><th>同居</th><th>収入要件</th><th>健保</th><th>家族手当</th>{!readOnly && <th></th>}</tr>
            </thead>
            <tbody>
              {deps.map((d) => (
                <tr key={d.id}>
                  <td>{d.relation}</td>
                  <td>{toWareki(d.birth)}</td>
                  <td className="num">{ageAt(d.birth, asOf)}</td>
                  <td>{d.cohabiting ? "○" : ""}</td>
                  <td>{d.incomeOk ? "該当" : "非該当"}</td>
                  <td>{d.healthInsDependent ? "○" : ""}</td>
                  <td>{d.familyAllowance ? "○" : ""}</td>
                  {!readOnly && (
                    <td>
                      <form action={removeDependent.bind(null, e.id, d.id)}>
                        <button className="danger" style={{ padding: "2px 8px" }}>削除</button>
                      </form>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {alerts.length > 0 && (
          <ul className="muted">
            {alerts.map((a, i) => (
              <li key={i}>{a.relation}が {toWareki(a.date)} に{a.age}歳になります(あと{a.daysLeft}日)</li>
            ))}
          </ul>
        )}
        {!readOnly && (
          <form action={addDep} className="row" style={{ marginTop: 8 }}>
            <div><label>続柄</label><input type="text" name="relation" placeholder="長男・配偶者など" /></div>
            <div><label>生年月日</label><input type="date" name="depBirth" /></div>
            <div style={{ flex: "2 1 360px" }}>
              <label>区分</label>
              <span className="row" style={{ gap: 12 }}>
                <label style={{ display: "flex", gap: 4, color: "inherit", flex: "0 0 auto" }}><input type="checkbox" name="cohabiting" defaultChecked />同居</label>
                <label style={{ display: "flex", gap: 4, color: "inherit", flex: "0 0 auto" }}><input type="checkbox" name="incomeOk" defaultChecked />収入要件該当</label>
                <label style={{ display: "flex", gap: 4, color: "inherit", flex: "0 0 auto" }}><input type="checkbox" name="healthIns" />健保</label>
                <label style={{ display: "flex", gap: 4, color: "inherit", flex: "0 0 auto" }}><input type="checkbox" name="allowance" />家族手当</label>
              </span>
            </div>
            <div style={{ flex: "0 0 auto" }}><button>追加</button></div>
          </form>
        )}
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>給与履歴 <span className="sensitive">機微</span></h2>
        <table>
          <thead><tr><th>適用開始</th><th className="num">金額</th><th className="num">号棒</th><th>メモ</th></tr></thead>
          <tbody>
            {e.salaries.map((s) => (
              <tr key={s.id}><td>{toWareki(s.effectiveFrom)}</td><td className="num">{formatYen(Number(decrypt(s.amount)))}</td><td className="num">{s.step ?? ""}</td><td>{s.note ?? ""}</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>評価の履歴</h2>
        <table>
          <thead><tr><th>期</th><th>状況</th><th className="num">合計</th><th>ランク</th><th></th></tr></thead>
          <tbody>
            {e.evaluations.map((ev) => (
              <tr key={ev.id}>
                <td>{fiscalYearLabel(ev.period.fiscalYear)}{halfLabel(ev.period.half)}</td>
                <td><span className={`badge ${ev.status}`}>{STATUS_LABEL[ev.status]}</span></td>
                <td className="num">{ev.totalScore ?? "-"}</td>
                <td>{ev.finalRank ?? ev.autoRank ?? "-"}</td>
                <td><a href={`/evaluations/${ev.id}`}>開く</a></td>
              </tr>
            ))}
          </tbody>
        </table>
        {trend.length > 0 && <LineChart title="合計点(最終)の推移(確定分)" data={trend} max={100} unit="点" />}
      </div>
    </>
  );
}
