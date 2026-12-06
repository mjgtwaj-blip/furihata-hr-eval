import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { getAutoRules, getRankRules } from "@/lib/settings";
import { audit } from "@/lib/audit";
import { formatStep } from "@/lib/calc";
import type { AutoRules } from "@/lib/employeeAuto";

export const dynamic = "force-dynamic";

async function saveRules(f: FormData) {
  "use server";
  const u = await requireConsentedUser();
  if (!u.isHR) throw new Error("制度ルールの変更は人事のみ行えます");
  const before = { auto: await getAutoRules(), rank: await getRankRules() };
  const auto: AutoRules = {
    dependentBasis: (String(f.get("dependentBasis")) as AutoRules["dependentBasis"]) || "TAX",
    includeYoung: f.get("includeYoung") === "on",
    minMonthsForEval: Number(f.get("minMonthsForEval")),
    excludeOnLeave: f.get("excludeOnLeave") === "on",
    alertAges: String(f.get("alertAges")).split(/[,、\s]+/).map(Number).filter((n) => n > 0),
    alertDaysBefore: Number(f.get("alertDaysBefore")),
    fiscalStartMonth: Number(f.get("fiscalStartMonth")),
    familyAllowancePerDependent: Number(f.get("familyAllowancePerDependent") || 0),
  };
  await prisma.setting.upsert({ where: { key: "autoRules" }, create: { key: "autoRules", value: auto }, update: { value: auto } });
  const rules = await prisma.rankRule.findMany({ orderBy: { minScore: "asc" } });
  for (const r of rules) {
    const minScore = Number(f.get(`min_${r.id}`));
    const maxRaw = String(f.get(`max_${r.id}`) ?? "").trim();
    await prisma.rankRule.update({
      where: { id: r.id },
      data: { rank: String(f.get(`rank_${r.id}`)), minScore, maxScore: maxRaw === "" ? null : Number(maxRaw), stepChange: Number(f.get(`step_${r.id}`)) },
    });
  }
  const grades = await prisma.grade.findMany();
  for (const g of grades) {
    const v = String(f.get(`yen_${g.id}`) ?? "").trim();
    await prisma.grade.update({ where: { id: g.id }, data: { yenPerStep: v === "" ? null : Number(v) } });
  }
  await audit(u, "Setting", "rules", "update", before, { auto, rank: await getRankRules() });
  redirect("/settings/rules?saved=1");
}

export default async function RulesPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const u = await requireConsentedUser();
  if (!u.isHR && !u.isExec) return <p className="error">人事・経営のみ見られます。</p>;
  const sp = await searchParams;
  const auto = await getAutoRules();
  const rank = await prisma.rankRule.findMany({ orderBy: { minScore: "asc" } });
  const grades = await prisma.grade.findMany({ orderBy: { order: "asc" } });
  const ro = !u.isHR;
  return (
    <>
      <h1>制度ルール</h1>
      {sp.saved && <p className="ok">保存しました。</p>}
      <form action={saveRules}>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>評価ランクと号棒増減</h2>
          <p className="muted">初期値は現行様式の表です。「以上」〜「未満」で判定します。上限が空欄なら上限なし。</p>
          <table>
            <thead><tr><th>ランク</th><th>以上</th><th>未満</th><th>号棒増減</th></tr></thead>
            <tbody>
              {rank.map((r) => (
                <tr key={r.id}>
                  <td><input type="text" name={`rank_${r.id}`} defaultValue={r.rank} readOnly={ro} style={{ maxWidth: 80 }} /></td>
                  <td><input type="number" step="0.1" name={`min_${r.id}`} defaultValue={r.minScore} readOnly={ro} /></td>
                  <td><input type="number" step="0.1" name={`max_${r.id}`} defaultValue={r.maxScore ?? ""} readOnly={ro} /></td>
                  <td><input type="number" name={`step_${r.id}`} defaultValue={r.stepChange} readOnly={ro} /> <span className="muted">{formatStep(r.stepChange)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>1号棒あたりの金額(給料表の等級が未設定の社員のみ)</h2>
          <p className="muted">昇降給は<a href="/settings/salary-tables">給料表</a>の号数で計算します。給料表の等級が設定されていない社員にだけ、この金額で提案します。空欄なら手入力です。</p>
          <table>
            <thead><tr><th>等級</th><th>1号棒あたり(円)</th></tr></thead>
            <tbody>
              {grades.map((g) => (
                <tr key={g.id}><td>{g.name}</td><td><input type="number" name={`yen_${g.id}`} defaultValue={g.yenPerStep ?? ""} readOnly={ro} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>従業員リストの自動項目</h2>
          <div className="grid2">
            <div>
              <label>扶養人数の基準</label>
              <select name="dependentBasis" defaultValue={auto.dependentBasis} disabled={ro}>
                <option value="TAX">税法上の扶養(12月31日時点の年齢で判定)</option>
                <option value="HEALTH">健康保険の被扶養者</option>
                <option value="ALLOWANCE">家族手当の対象</option>
              </select>
            </div>
            <div>
              <label>&nbsp;</label>
              <label style={{ display: "flex", gap: 6, color: "inherit" }}><input type="checkbox" name="includeYoung" defaultChecked={auto.includeYoung} disabled={ro} /> 税法基準で年少扶養(16歳未満)も数える</label>
            </div>
            <div><label>評価対象外: 期間末日時点で入社◯か月未満</label><input type="number" name="minMonthsForEval" defaultValue={auto.minMonthsForEval} readOnly={ro} /></div>
            <div>
              <label>&nbsp;</label>
              <label style={{ display: "flex", gap: 6, color: "inherit" }}><input type="checkbox" name="excludeOnLeave" defaultChecked={auto.excludeOnLeave} disabled={ro} /> 休職中は評価対象外</label>
            </div>
            <div><label>通知する家族の年齢(カンマ区切り)</label><input type="text" name="alertAges" defaultValue={auto.alertAges.join(",")} readOnly={ro} /></div>
            <div><label>何日前から通知するか</label><input type="number" name="alertDaysBefore" defaultValue={auto.alertDaysBefore} readOnly={ro} /></div>
            <div><label>家族手当(対象1人あたり・円/月)</label><input type="number" name="familyAllowancePerDependent" defaultValue={auto.familyAllowancePerDependent} readOnly={ro} /></div>
            <div><label>上期の開始月(下期は6か月後)</label><input type="number" name="fiscalStartMonth" min={1} max={12} defaultValue={auto.fiscalStartMonth} readOnly={ro} /></div>
          </div>
        </div>
        {!ro && <p><button>保存する</button></p>}
      </form>
    </>
  );
}
