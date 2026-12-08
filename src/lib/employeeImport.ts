// 従業員リスト(Excel)の取り込み。入力項目だけを読み、自動項目はアプリで計算する。
import ExcelJS from "exceljs";
import { prisma } from "./db";
import { encrypt, encNum } from "./crypto";
import { toISODate } from "./dates";
import { randomBytes } from "node:crypto";

export const IMPORT_COLUMNS = [
  "社員番号", "氏名", "生年月日", "入社日", "再入社日", "退職日", "所属", "職種", "給料表", "等級", "号数", "制度区分", "現給与額", "扶養家族", "普通免許なし", "国家資格2級以上",
] as const;
const OPTIONAL = ["再入社日", "退職日", "扶養家族", "給料表", "号数", "普通免許なし", "国家資格2級以上"];

export type ImportRow = {
  line: number;
  code: string;
  name: string;
  birthDate: string;
  hireDate: string;
  rehireDate: string | null;
  retireDate: string | null;
  department: string;
  jobType: string;
  grade: string;
  salaryTable: string;
  salaryGradeId: string | null;
  step: number | null;
  noLicense: boolean;
  nationalQual2: boolean;
  paySystem: string;
  salary: number | null;
  dependents: { relation: string; birthDate: string }[];
  errors: string[];
  exists: boolean;
};

function cellDate(v: ExcelJS.CellValue): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) return toISODate(v);
  const s = String(typeof v === "object" && "text" in (v as object) ? (v as { text: string }).text : v).trim();
  const m = /^(\d{4})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  const w = /^(令和|平成|昭和)(\d+|元)年(\d{1,2})月(\d{1,2})日?/.exec(s);
  if (w) {
    const base = { 令和: 2018, 平成: 1988, 昭和: 1925 }[w[1] as "令和"];
    const y = base + (w[2] === "元" ? 1 : Number(w[2]));
    return `${y}-${w[3].padStart(2, "0")}-${w[4].padStart(2, "0")}`;
  }
  return "invalid";
}

const str = (v: ExcelJS.CellValue) => (v == null ? "" : String(typeof v === "object" && "text" in (v as object) ? (v as { text: string }).text : typeof v === "object" && "result" in (v as object) ? (v as { result: unknown }).result : v).trim());

/** 扶養家族の書き方: 「長男:2010/04/01; 配偶者:1985/01/01」 */
function parseDependents(s: string, errors: string[]) {
  if (!s) return [];
  return s.split(/[;；\n]/).map((x) => x.trim()).filter(Boolean).map((x) => {
    const [rel, d] = x.split(/[:：]/).map((y) => y.trim());
    const bd = cellDate(d ?? "");
    if (!rel || !bd || bd === "invalid") errors.push(`扶養家族「${x}」の書き方が正しくありません(例 長男:2010/04/01)`);
    return { relation: rel ?? "", birthDate: bd ?? "" };
  });
}

export async function parseEmployeeWorkbook(buf: ArrayBuffer): Promise<ImportRow[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  const header = (ws.getRow(1).values as ExcelJS.CellValue[]).map((v) => str(v));
  const col = (name: string) => header.indexOf(name);
  const missing = IMPORT_COLUMNS.filter((c) => !OPTIONAL.includes(c) && col(c) < 0);
  if (missing.length) throw new Error(`1行目に次の列がありません: ${missing.join("、")}`);
  const [depts, jobs, grades, systems, existing, tables] = await Promise.all([
    prisma.department.findMany(), prisma.jobType.findMany(), prisma.grade.findMany(), prisma.paySystem.findMany(),
    prisma.employee.findMany({ select: { code: true } }),
    prisma.salaryTable.findMany({ where: { status: "ACTIVE" }, include: { grades: true }, orderBy: { effectiveFrom: "desc" } }),
  ]);
  const rows: ImportRow[] = [];
  ws.eachRow((row, line) => {
    if (line === 1) return;
    const get = (name: string) => (col(name) >= 0 ? row.getCell(col(name)).value : null);
    const code = str(get("社員番号"));
    if (!code && !str(get("氏名"))) return;
    const errors: string[] = [];
    const birthDate = cellDate(get("生年月日"));
    const hireDate = cellDate(get("入社日"));
    const rehireDate = cellDate(get("再入社日"));
    const retireDate = cellDate(get("退職日"));
    if (!code) errors.push("社員番号がありません");
    if (!str(get("氏名"))) errors.push("氏名がありません");
    if (!birthDate || birthDate === "invalid") errors.push("生年月日が日付ではありません");
    if (!hireDate || hireDate === "invalid") errors.push("入社日が日付ではありません");
    if (rehireDate === "invalid") errors.push("再入社日が日付ではありません");
    if (retireDate === "invalid") errors.push("退職日が日付ではありません");
    const department = str(get("所属")), jobType = str(get("職種")), grade = str(get("等級")), paySystem = str(get("制度区分"));
    if (!depts.some((d) => d.name === department)) errors.push(`所属「${department}」がマスタにありません`);
    if (!jobs.some((d) => d.name === jobType)) errors.push(`職種「${jobType}」がマスタにありません`);
    const salaryTable = str(get("給料表"));
    let salaryGradeId: string | null = null;
    if (salaryTable) {
      const t = tables.find((x) => x.scope === salaryTable || x.name === salaryTable);
      const g = t?.grades.find((x) => x.label === grade || x.label === `${grade}等級`);
      if (!t) errors.push(`給料表「${salaryTable}」がありません(事務・広報・施工班・営業・情報化施工部)`);
      else if (!g) errors.push(`給料表「${salaryTable}」に等級「${grade}」がありません`);
      else salaryGradeId = g.id;
    } else if (!grades.some((d) => d.name === grade || d.code === grade)) errors.push(`等級「${grade}」がマスタにありません(給料表の列を入れると給料表の等級で照合します)`);
    const stepRaw = str(get("号数"));
    const step = stepRaw === "" ? null : Number(stepRaw);
    if (step != null && !(Number.isInteger(step) && step >= 0 && step <= 20)) errors.push("号数は0〜20で入力してください");
    if (!systems.some((d) => d.name === paySystem)) errors.push(`制度区分「${paySystem}」がマスタにありません`);
    const sal = str(get("現給与額")).replace(/[,円\s]/g, "");
    const salary = sal ? Number(sal) : null;
    if (sal && !Number.isFinite(salary)) errors.push("現給与額が数値ではありません");
    const noLicense = /^(○|〇|はい|有|あり|1|true|未取得)$/i.test(str(get("普通免許なし") ?? get("免許未取得")));
    if (noLicense && salaryGradeId && tables.some((t) => t.grades.some((g) => g.id === salaryGradeId && g.payUnit === "年"))) errors.push("普通免許がない人は年俸の等級にできません");
    rows.push({
      line, code, name: str(get("氏名")),
      birthDate: birthDate ?? "", hireDate: hireDate ?? "",
      rehireDate: rehireDate && rehireDate !== "invalid" ? rehireDate : null,
      retireDate: retireDate && retireDate !== "invalid" ? retireDate : null,
      department, jobType, grade, salaryTable, salaryGradeId, step, paySystem, salary,
      noLicense,
      nationalQual2: /^(○|〇|はい|有|あり|1|true)$/i.test(str(get("国家資格2級以上"))),
      dependents: parseDependents(str(get("扶養家族")), errors),
      errors,
      exists: existing.some((e) => e.code === code),
    });
  });
  const seen = new Set<string>();
  for (const r of rows) {
    if (seen.has(r.code)) r.errors.push("社員番号が重複しています");
    seen.add(r.code);
  }
  return rows;
}

/** エラーの無い行だけを登録・更新する。扶養家族はファイルの内容で置き換える。 */
export async function commitEmployeeRows(rows: ImportRow[]) {
  const [depts, jobs, grades, systems] = await Promise.all([prisma.department.findMany(), prisma.jobType.findMany(), prisma.grade.findMany(), prisma.paySystem.findMany()]);
  let created = 0, updated = 0;
  for (const r of rows.filter((x) => x.errors.length === 0)) {
    const data = {
      name: r.name,
      birthDate: encrypt(r.birthDate),
      hireDate: new Date(r.hireDate),
      rehireDate: r.rehireDate ? new Date(r.rehireDate) : null,
      retireDate: r.retireDate ? new Date(r.retireDate) : null,
      departmentId: depts.find((d) => d.name === r.department)!.id,
      jobTypeId: jobs.find((d) => d.name === r.jobType)!.id,
      gradeId: r.salaryGradeId ? null : grades.find((d) => d.name === r.grade || d.code === r.grade)?.id ?? null,
      salaryGradeId: r.salaryGradeId,
      currentStep: r.step,
      noLicense: r.noLicense,
      nationalQual2: r.nationalQual2,
      paySystemId: systems.find((d) => d.name === r.paySystem)!.id,
    };
    const e = await prisma.employee.upsert({
      where: { code: r.code },
      create: { code: r.code, anonId: "E-" + randomBytes(4).toString("hex").toUpperCase(), ...data },
      update: data,
    });
    if (r.exists) updated++; else created++;
    await prisma.dependent.deleteMany({ where: { employeeId: e.id } });
    for (const d of r.dependents) {
      await prisma.dependent.create({ data: { employeeId: e.id, relation: d.relation, birthDate: encrypt(d.birthDate) } });
    }
    if (r.salary != null) {
      const last = await prisma.salary.findFirst({ where: { employeeId: e.id }, orderBy: { effectiveFrom: "desc" } });
      const { decrypt } = await import("./crypto");
      if (!last || Number(decrypt(last.amount)) !== r.salary) {
        await prisma.salary.create({ data: { employeeId: e.id, effectiveFrom: new Date(), amount: encNum(r.salary), note: "Excel取り込み" } });
      }
    }
  }
  return { created, updated, skipped: rows.filter((x) => x.errors.length).length };
}

export async function buildImportTemplate() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("従業員リスト");
  ws.addRow([...IMPORT_COLUMNS]);
  ws.addRow(["9001", "見本 太郎", "1990/04/01", "2015/04/01", "", "", "土木部", "土木(現場施工管理)", "施工班", "3等級", 4, "月給制", 281000, "配偶者:1991/05/05; 長男:2018/06/06"]);
  ws.getRow(1).font = { bold: true };
  ws.columns.forEach((c) => (c.width = 16));
  ws.getColumn(14).width = 40;
  const note = wb.addWorksheet("書き方");
  [
    ["列", "書き方"],
    ["日付", "2026/04/01 または 令和8年4月1日"],
    ["所属・職種・制度区分", "アプリのマスタと同じ名前で書いてください"],
    ["給料表・等級・号数", "給料表は 事務/広報/施工班/営業/情報化施工部 のどれか。等級は「準1等級」「9等級」など表の見出しどおり。号数は0〜20"],
    ["普通免許なし", "普通自動車免許を持っていない人は ○ を入れる(施工班の給料表では号数の額から1万円減額)。空欄は取得済み"],
    ["国家資格2級以上", "国家資格(2級以上)を持っている人は ○(月給から年俸の等級へ移行できる)"],
    ["扶養家族", "続柄:生年月日 を ; で区切る(例 長男:2010/04/01; 配偶者:1985/01/01)"],
    ["自動項目", "年齢・在籍年数・扶養人数・評価対象かどうかはアプリが計算します。書かなくて構いません"],
  ].forEach((r) => note.addRow(r));
  note.getColumn(1).width = 26;
  note.getColumn(2).width = 80;
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}
