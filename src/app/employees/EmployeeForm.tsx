import { prisma } from "@/lib/db";
import { saveEmployee } from "./actions";

type Init = {
  code?: string; name?: string; birthDate?: string; hireDate?: string; rehireDate?: string | null; retireDate?: string | null; onLeave?: boolean; noLicense?: boolean; nationalQual2?: boolean; annualApprovedBy?: string | null; annualApprovedAt?: Date | string | null;
  departmentId?: string; jobTypeId?: string; salaryGradeId?: string | null; paySystemId?: string; currentStep?: number | null;
  firstEvaluatorId?: string | null; secondEvaluatorId?: string | null; finalEvaluatorId?: string | null;
};

export async function EmployeeForm({ id, init, readOnly }: { id: string | null; init: Init; readOnly: boolean }) {
  const [depts, jobs, tables, systems, people] = await Promise.all([
    prisma.department.findMany({ orderBy: { order: "asc" } }),
    prisma.jobType.findMany({ orderBy: { name: "asc" } }),
    prisma.salaryTable.findMany({
      where: { OR: [{ status: "ACTIVE" }, ...(init.salaryGradeId ? [{ grades: { some: { id: init.salaryGradeId } } }] : [])] },
      orderBy: [{ scope: "asc" }, { effectiveFrom: "desc" }],
      include: { grades: { orderBy: { order: "asc" } } },
    }),
    prisma.paySystem.findMany({ orderBy: { order: "asc" } }),
    prisma.employee.findMany({ where: { retireDate: null }, orderBy: { code: "asc" }, select: { id: true, name: true, code: true } }),
  ]);
  const action = saveEmployee.bind(null, id);
  const sel = (name: keyof Init, opts: { id: string; name: string }[], empty = false) => (
    <select name={name} defaultValue={(init[name] as string) ?? ""} disabled={readOnly}>
      {empty && <option value="">(なし)</option>}
      {!empty && <option value="">(選択)</option>}
      {opts.map((o) => (
        <option key={o.id} value={o.id}>{o.name}</option>
      ))}
    </select>
  );
  return (
    <form action={action} className="card">
      <h2 style={{ marginTop: 0 }}>入力項目</h2>
      <div className="grid2">
        <div><label>社員番号</label><input type="text" name="code" defaultValue={init.code} readOnly={readOnly} /></div>
        <div><label>氏名</label><input type="text" name="name" defaultValue={init.name} readOnly={readOnly} /></div>
        <div><label>生年月日 <span className="sensitive">機微</span></label><input type="date" name="birthDate" defaultValue={init.birthDate} readOnly={readOnly} /></div>
        <div><label>入社日</label><input type="date" name="hireDate" defaultValue={init.hireDate} readOnly={readOnly} /></div>
        <div><label>再入社日</label><input type="date" name="rehireDate" defaultValue={init.rehireDate ?? ""} readOnly={readOnly} /></div>
        <div><label>退職日</label><input type="date" name="retireDate" defaultValue={init.retireDate ?? ""} readOnly={readOnly} /></div>
        <div><label>所属</label>{sel("departmentId", depts)}</div>
        <div><label>職種</label>{sel("jobTypeId", jobs)}</div>
        <div>
          <label>給料表の等級</label>
          <select name="salaryGradeId" defaultValue={init.salaryGradeId ?? ""} disabled={readOnly}>
            <option value="">(選択)</option>
            {tables.map((t) => (
              <optgroup key={t.id} label={t.name}>
                {t.grades.map((g) => (
                  <option key={g.id} value={g.id}>{t.scope} {g.label}({g.payUnit}額)</option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div>
          <label>制度区分</label>
          {sel("paySystemId", systems.map((p) => ({ id: p.id, name: p.active ? p.name : `${p.name}(廃止・過去データ用)` })))}
        </div>
        <div><label>現在の号数(0〜20)</label><input type="number" name="currentStep" defaultValue={init.currentStep ?? ""} readOnly={readOnly} /></div>
        <div>
          <label>&nbsp;</label>
          <label style={{ display: "flex", gap: 6, color: "inherit" }}>
            <input type="checkbox" name="onLeave" defaultChecked={init.onLeave} disabled={readOnly} /> 休職中
          </label>
          <label style={{ display: "flex", gap: 6, color: "inherit" }}>
            <input type="checkbox" name="noLicense" defaultChecked={init.noLicense} disabled={readOnly} /> 普通免許なし(施工班は号数の額から1万円減額)
          </label>
          <label style={{ display: "flex", gap: 6, color: "inherit" }}>
            <input type="checkbox" name="nationalQual2" defaultChecked={init.nationalQual2} disabled={readOnly} /> 国家資格(2級以上)あり
          </label>
        </div>
        <div>
          <label>年俸への移行を承認した上役(国家資格がない場合)</label>
          <input name="annualApprovedBy" defaultValue={init.annualApprovedBy ?? ""} readOnly={readOnly} placeholder="例: 代表取締役" />
        </div>
        <div>
          <label>承認日</label>
          <input type="date" name="annualApprovedAt" defaultValue={init.annualApprovedAt ? new Date(init.annualApprovedAt).toISOString().slice(0, 10) : ""} readOnly={readOnly} />
        </div>
        <div><label>1次評価者</label>{sel("firstEvaluatorId", people.map((p) => ({ id: p.id, name: `${p.code} ${p.name}` })), true)}</div>
        <div><label>2次評価者</label>{sel("secondEvaluatorId", people.map((p) => ({ id: p.id, name: `${p.code} ${p.name}` })), true)}</div>
        <div><label>最終評価者</label>{sel("finalEvaluatorId", people.map((p) => ({ id: p.id, name: `${p.code} ${p.name}` })), true)}</div>
      </div>
      {!readOnly && (
        <>
          <h3>給与の登録(変更があるときだけ入力) <span className="sensitive">機微</span></h3>
          <div className="row">
            <div><label>現給与額(円)</label><input type="text" inputMode="numeric" name="salary" /></div>
            <div><label>適用開始日</label><input type="date" name="salaryFrom" /></div>
          </div>
          <p><button type="submit">保存する</button></p>
        </>
      )}
    </form>
  );
}
