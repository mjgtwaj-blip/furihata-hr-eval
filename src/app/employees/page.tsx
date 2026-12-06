import Link from "next/link";
import { requireConsentedUser } from "@/lib/consent";
import { getAutoRules } from "@/lib/settings";
import { loadEmployeesWithAuto, gradeLabel } from "@/lib/employees";
import { fiscalYearLabel, formatYearsMonths, halfLabel, toWareki, todayISO } from "@/lib/dates";
import { formatYen } from "@/lib/calc";

export const dynamic = "force-dynamic";

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<{ asOf?: string; retired?: string }> }) {
  const u = await requireConsentedUser();
  if (!u.isHR && !u.isExec) return <p className="error">従業員リストは人事・経営のみ見られます。</p>;
  const sp = await searchParams;
  const asOf = sp.asOf && /^\d{4}-\d{2}-\d{2}$/.test(sp.asOf) ? sp.asOf : todayISO();
  const rules = await getAutoRules();
  const list = (await loadEmployeesWithAuto(asOf, rules)).filter((r) => sp.retired || !r.input.retireDate || r.input.retireDate > asOf);
  const alerts = list.flatMap((r) => r.alerts.map((a) => ({ ...a, name: r.e.name, id: r.e.id })));
  const basis = { TAX: "税法上の扶養", HEALTH: "健康保険の被扶養者", ALLOWANCE: "家族手当の対象" }[rules.dependentBasis];

  return (
    <>
      <h1>従業員リスト</h1>
      <form className="row card" style={{ alignItems: "flex-end" }}>
        <div style={{ flex: "0 0 200px" }}>
          <label>基準日</label>
          <input type="date" name="asOf" defaultValue={asOf} />
        </div>
        <div style={{ flex: "0 0 auto" }}>
          <label style={{ display: "flex", gap: 6, color: "inherit" }}>
            <input type="checkbox" name="retired" defaultChecked={!!sp.retired} /> 退職者も表示
          </label>
        </div>
        <div style={{ flex: "0 0 auto" }}>
          <button type="submit">表示</button>
        </div>
        <div className="muted" style={{ flex: "1 1 300px" }}>
          {toWareki(asOf)} 時点。扶養人数の基準: {basis}
          {rules.dependentBasis === "TAX" && (rules.includeYoung ? "(年少扶養を含む)" : "(年少扶養を除く)")}。
          ルールは<Link href="/settings/rules">制度ルール</Link>で変更できます。
        </div>
      </form>
      {u.isHR && (
        <p>
          <Link className="btn" href="/employees/new">社員を追加</Link> <Link className="btn secondary" href="/employees/import">Excelから取り込む</Link>
        </p>
      )}
      {alerts.length > 0 && (
        <div className="note" style={{ marginBottom: 16 }}>
          <strong>扶養の変化のお知らせ({rules.alertDaysBefore}日以内)</strong>
          <ul style={{ margin: "4px 0" }}>
            {alerts.map((a, i) => (
              <li key={i}>
                <Link href={`/employees/${a.id}`}>{a.name}</Link>さんの{a.relation}が {toWareki(a.date)} に{a.age}歳になります(あと{a.daysLeft}日)
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="sensitive">扶養人数・給与は機微情報です。人事・経営のみ表示されます。</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>社員番号</th>
              <th>氏名</th>
              <th>所属</th>
              <th className="hide-sm">職種</th>
              <th>等級</th>
              <th className="hide-sm">制度</th>
              <th className="num">年齢</th>
              <th>在籍年数</th>
              <th className="num">扶養人数</th>
              <th className="num">現給与</th>
              <th className="num">家族手当(見込)</th>
              <th>次回の評価対象期間</th>
              <th>評価対象</th>
            </tr>
          </thead>
          <tbody>
            {list.map(({ e, auto, salary, input }) => (
              <tr key={e.id}>
                <td>{e.code}</td>
                <td>
                  <Link href={`/employees/${e.id}`}>{e.name}</Link>
                  {input.retireDate && <span className="badge">退職</span>}
                </td>
                <td>{e.department.name}</td>
                <td className="hide-sm">{e.jobType.name}</td>
                <td>{gradeLabel(e)}{e.currentStep != null ? ` ${e.currentStep}号` : ""}</td>
                <td className="hide-sm">{e.paySystem.name}</td>
                <td className="num">{auto.age}</td>
                <td>{formatYearsMonths(auto.tenureMonths)}</td>
                <td className="num" title={`一般${auto.dependents.taxGeneral} 年少${auto.dependents.taxYoung} 健保${auto.dependents.healthIns} 手当${auto.dependents.allowance}`}>
                  {auto.dependents.count}
                </td>
                <td className="num">{formatYen(salary)}{e.salaryGrade?.payUnit === "年" ? "/年" : ""}</td>
                <td className="num">{auto.familyAllowance ? formatYen(auto.familyAllowance) : ""}</td>
                <td>
                  {fiscalYearLabel(auto.nextPeriod.fiscalYear)}
                  {halfLabel(auto.nextPeriod.half)}
                </td>
                <td>{auto.eligibility.eligible ? "対象" : <span className="badge warn">対象外({auto.eligibility.reason})</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
