import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { decNum, decrypt, encNum } from "@/lib/crypto";
import { rankFor, suggestPay, formatStep, formatYen } from "@/lib/calc";
import { suggestFromTable, stepForAmount, withDeduction, licenseDeduction, licenseBlocksAnnual } from "@/lib/payTable";
import { getRankRules } from "@/lib/settings";
import { audit } from "@/lib/audit";
import { STATUS_LABEL, type EvalHeader } from "@/lib/evaluation";

export const dynamic = "force-dynamic";

async function loadBasis(evaluationId: string) {
  const ev = await prisma.evaluation.findUnique({
    where: { id: evaluationId },
    include: { employee: { include: { grade: true, paySystem: true, salaryGrade: { include: { table: true } } } }, payDecision: true, period: true },
  });
  if (!ev) return null;
  // 評価期間末日時点の給与を「旧給与」とする(決定後に給与履歴へ登録しても提案が変わらないように)
  const base = await prisma.salary.findFirst({ where: { employeeId: ev.employeeId, effectiveFrom: { lte: ev.period.endDate } }, orderBy: { effectiveFrom: "desc" } });
  const rules = await getRankRules();
  const rank = ev.finalRank ?? ev.autoRank;
  const rule = rank ? rules.find((r) => r.rank === rank) ?? null : ev.totalScore != null ? rankFor(ev.totalScore, rules) : null;
  const current = base ? Number(decrypt(base.amount)) : null;
  const g0 = ev.employee.salaryGrade;
  const deduction = licenseDeduction(ev.employee, g0?.table, g0);
  const nextGrade = g0 ? await prisma.salaryGrade.findFirst({ where: { tableId: g0.tableId, order: g0.order + 1 } }) : null;
  const licenseWarning = licenseBlocksAnnual(ev.employee, g0, nextGrade);
  const sg = ev.employee.salaryGrade ? withDeduction(ev.employee.salaryGrade, deduction) : null;
  // 号数: 給与履歴の号数 → 給料表で金額が一致する号数 → 社員マスタの号数 の順に使う
  const baseStep = base?.step ?? (sg && current != null ? stepForAmount(sg, current) : null) ?? ev.employee.currentStep;
  return { ev, rule, current, baseStep, sg, deduction, licenseWarning, nextGrade };
}

async function decide(evaluationId: string, formData: FormData) {
  "use server";
  const u = await requireConsentedUser();
  if (!u.canSeeSensitive) throw new Error("給与情報は人事・経営のみ扱えます");
  const b = await loadBasis(evaluationId);
  if (!b) throw new Error("評価が見つかりません");
  const num = (k: string) => {
    const s = String(formData.get(k) ?? "").replace(/[,円\s]/g, "");
    if (s === "") return null;
    const n = Number(s.replace("△", "-"));
    if (!Number.isFinite(n)) throw new Error("数値を入力してください");
    return Math.round(n);
  };
  const oldSalary = num("oldSalary");
  const step = num("decidedStepChange");
  const raise = num("raiseAmount");
  if (oldSalary == null || step == null || raise == null) redirect(`/evaluations/${evaluationId}/pay?error=1`);
  const reason = String(formData.get("reason") ?? "").trim() || null;
  const sgd = b.sg;
  const tbl = sgd && b.rule && b.baseStep != null ? suggestFromTable(sgd, b.baseStep, b.rule.stepChange, b.current) : null;
  const suggested = tbl?.appliedChange ?? b.rule?.stepChange ?? null;
  if (suggested != null && step !== suggested && !reason) redirect(`/evaluations/${evaluationId}/pay?error=2`);
  const newSalary = oldSalary + raise;
  const data = {
    oldSalary: encNum(oldSalary),
    suggestedStepChange: suggested,
    decidedStepChange: step,
    raiseAmount: encNum(raise),
    newSalary: encNum(newSalary),
    reason,
    decidedByUserId: u.id,
    decidedAt: new Date(),
  };
  await prisma.payDecision.upsert({ where: { evaluationId }, create: { evaluationId, ...data }, update: data });
  // 金額は履歴に残さない
  await audit(u, "PayDecision", evaluationId, "decide", undefined, { suggestedStepChange: suggested, decidedStepChange: step, reason, amounts: "***" });
  if (formData.get("apply") === "on") {
    const start = new Date(b.ev.period.endDate);
    start.setUTCDate(start.getUTCDate() + 1);
    const salaryData = { employeeId: b.ev.employeeId, effectiveFrom: start, amount: encNum(newSalary), step: Math.max(0, Math.min(20, (b.baseStep ?? 0) + step)), note: "評価に基づく昇降給" };
    const dup = await prisma.salary.findFirst({ where: { employeeId: b.ev.employeeId, effectiveFrom: start, note: salaryData.note } });
    if (dup) await prisma.salary.update({ where: { id: dup.id }, data: salaryData });
    else await prisma.salary.create({ data: salaryData });
    await prisma.employee.update({ where: { id: b.ev.employeeId }, data: { currentStep: Math.max(0, Math.min(20, (b.baseStep ?? 0) + step)) } });
    await audit(u, "Salary", b.ev.employeeId, "create", undefined, { effectiveFrom: start, amount: "***", stepChange: step });
  }
  revalidatePath(`/evaluations/${evaluationId}/pay`);
  redirect(`/evaluations/${evaluationId}/pay?saved=1`);
}

export default async function PayPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const u = await requireConsentedUser();
  if (!u.canSeeSensitive) return <p className="error">給与情報は人事・経営のみ見られます。</p>;
  const b = await loadBasis(id);
  if (!b) notFound();
  const { ev, rule, current, baseStep, sg, deduction, licenseWarning, nextGrade } = b;
  const h = ev.header as unknown as EvalHeader;
  const p = ev.payDecision;
  const yenPerStep = ev.employee.grade?.yenPerStep ?? null;
  const table = sg && rule && baseStep != null ? suggestFromTable(sg, baseStep, rule.stepChange, current) : null;
  const toAnnual = !!table?.cappedTop && sg?.payUnit === "月" && nextGrade?.payUnit === "年" && !licenseWarning;
  const emp = ev.employee;
  const sug = table ? { raise: table.raise, newSalary: table.newSalary } : rule && current != null ? suggestPay(current, rule.stepChange, yenPerStep) : null;
  const unit = sg?.payUnit ?? ev.employee.paySystem.payUnit;
  const action = decide.bind(null, id);

  return (
    <>
      <p className="muted">
        <Link href={`/evaluations/${id}`}>評価シートに戻る</Link>
      </p>
      <h1>昇降給の決定 {h.name}</h1>
      <p className="sensitive">給与情報です。人事・経営のみ表示されます。</p>
      {sp.saved && <p className="ok">保存しました。</p>}
      {sp.error === "1" && <p className="error">旧給与額・号棒増減・昇降給額を入力してください。</p>}
      {sp.error === "2" && <p className="error">提案と違う号棒増減にする場合は、理由を書いてください。</p>}
      {ev.status !== "FINALIZED" && <p className="note">評価はまだ確定していません(現在: {STATUS_LABEL[ev.status]})。提案値は暫定です。</p>}

      <div className="card">
        <dl className="kv">
          <dt>合計点(最終)</dt><dd>{ev.totalScore ?? "-"}点</dd>
          <dt>評価ランク</dt><dd>{ev.finalRank ?? ev.autoRank ?? "-"}</dd>
          <dt>号棒増減の提案</dt><dd>{rule ? formatStep(rule.stepChange) : "-"}(ランク表より)</dd>
          <dt>給料表</dt><dd>{sg ? `${sg.table.name} ${sg.label}(${sg.payUnit}額)` : "未設定"}</dd>
          {deduction > 0 && <><dt>普通免許なし</dt><dd>各号の額から {formatYen(deduction)} 差し引いて計算しています</dd></>}
          <dt>期間末日の号数</dt><dd>{baseStep != null ? `${baseStep}号` : "-"}</dd>
          <dt>期間末日の給与</dt><dd>{formatYen(current)}({unit}額)</dd>
          {table ? (
            <>
              <dt>給料表での移動</dt>
              <dd>
                {table.fromStep}号 {formatYen(table.tableOld)} → {table.toStep}号 {formatYen(table.tableNew)}
                {table.appliedChange !== rule?.stepChange && `(号数の範囲内に収めて ${formatStep(table.appliedChange)})`}
              </dd>
            </>
          ) : (
            <><dt>1号棒あたり</dt><dd>{yenPerStep ? formatYen(yenPerStep) : "未設定(昇降給額は手入力)"} <span className="muted">※給料表の等級が未設定のため</span></dd></>
          )}
          <dt>昇降給額の提案</dt><dd>{sug?.raise != null ? `${formatYen(sug.raise)} → 新給与 ${formatYen(sug.newSalary)}` : "-"}</dd>
        </dl>
      </div>

      {licenseWarning && (licenseWarning.includes("設定されています") || table?.cappedTop) && <p className="error">{licenseWarning}</p>}
      {table?.cappedTop && <p className="note">20号を超えるため、20号で止めています。昇格(等級の変更)を検討してください。</p>}
      {toAnnual && (
        <p className="note">
          次の等級({nextGrade!.label})は年俸です。年俸への移行は、上役の承認または国家資格(2級以上)で行います。
          {emp.nationalQual2 ? " この人は国家資格(2級以上)があるため移行できます。" : emp.annualApprovedBy ? ` 承認済み(${emp.annualApprovedBy})。` : " まだ承認も国家資格の登録もありません。社員情報で承認者か国家資格を入れてから等級を変えてください。"}
        </p>
      )}
      {table?.cappedBottom && <p className="note">0号を下回るため、0号で止めています。降格を検討する場合は等級を変更してください。</p>}
      {table?.mismatch && <p className="note">期間末日の給与({formatYen(current)})が給料表の{table.fromStep}号の額({formatYen(table.tableOld)})と一致しません。昇降給額は実際の給与との差で計算しています。</p>}
      <form action={action} className="card">
        <h2 style={{ marginTop: 0 }}>決定(最終決定は人が行います)</h2>
        <div className="row">
          <div>
            <label>旧給与額(円)</label>
            <input type="text" inputMode="numeric" name="oldSalary" defaultValue={decNum(p?.oldSalary) ?? current ?? ""} />
          </div>
          <div>
            <label>号棒増減(マイナスは -2 のように入力)</label>
            <input type="number" name="decidedStepChange" defaultValue={p?.decidedStepChange ?? table?.appliedChange ?? rule?.stepChange ?? ""} />
          </div>
          <div>
            <label>昇降給額(円)</label>
            <input type="text" inputMode="numeric" name="raiseAmount" defaultValue={decNum(p?.raiseAmount) ?? sug?.raise ?? ""} />
          </div>
        </div>
        <label>理由・メモ(提案と違う場合は必須)</label>
        <textarea name="reason" defaultValue={p?.reason ?? ""} />
        <label style={{ display: "flex", gap: 8, color: "inherit" }}>
          <input type="checkbox" name="apply" /> 新給与額を給与履歴に登録する(評価期間の翌日から適用)
        </label>
        <p>
          <button type="submit">決定を保存する</button>
        </p>
        {p?.newSalary && (
          <p>
            保存済み: 新給与額 <strong>{formatYen(decNum(p.newSalary))}</strong>(号棒 {formatStep(p.decidedStepChange)})
          </p>
        )}
      </form>
    </>
  );
}
