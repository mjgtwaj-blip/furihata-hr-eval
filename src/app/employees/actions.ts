"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { encrypt, encNum } from "@/lib/crypto";
import { audit, mask } from "@/lib/audit";
import { annualTransitionError } from "@/lib/payTable";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const dateOrNull = (v: string) => (v ? new Date(v) : null);
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

async function hr() {
  const u = await requireConsentedUser();
  if (!u.isHR) throw new Error("社員情報の編集は人事のみ行えます");
  return u;
}

export async function newAnonId() {
  return "E-" + randomBytes(4).toString("hex").toUpperCase();
}

export async function saveEmployee(id: string | null, f: FormData) {
  const u = await hr();
  const birth = s(f, "birthDate");
  const hire = s(f, "hireDate");
  const errors: string[] = [];
  if (!s(f, "code")) errors.push("社員番号");
  if (!s(f, "name")) errors.push("氏名");
  if (!isDate(birth)) errors.push("生年月日");
  if (!isDate(hire)) errors.push("入社日");
  const labels: Record<string, string> = { departmentId: "所属", jobTypeId: "職種", salaryGradeId: "給料表の等級", paySystemId: "制度区分" };
  for (const k of Object.keys(labels)) if (!s(f, k)) errors.push(labels[k]);
  const stepRaw = s(f, "currentStep");
  if (stepRaw && !(Number.isInteger(Number(stepRaw)) && Number(stepRaw) >= 0 && Number(stepRaw) <= 20)) errors.push("号数(0〜20)");
  if (errors.length) redirect(`/employees/${id ?? "new"}?error=${encodeURIComponent("未入力: " + errors.join("、"))}`);
  if (f.get("noLicense") === "on") {
    const g = await prisma.salaryGrade.findUnique({ where: { id: s(f, "salaryGradeId") } });
    if (g?.payUnit === "年") redirect(`/employees/${id ?? "new"}?error=${encodeURIComponent(`普通免許がない人は年俸の等級(${g.label})にできません`)}`);
  }
  if (id) {
    const before = await prisma.employee.findUnique({ where: { id }, include: { salaryGrade: true } });
    const to = await prisma.salaryGrade.findUnique({ where: { id: s(f, "salaryGradeId") } });
    const err = annualTransitionError(before?.salaryGrade, to, { nationalQual2: f.get("nationalQual2") === "on", annualApprovedBy: s(f, "annualApprovedBy") });
    if (err) redirect(`/employees/${id}?error=${encodeURIComponent(err)}`);
  }
  const step = s(f, "currentStep");
  const approver = s(f, "annualApprovedBy") || null;
  const data = {
    code: s(f, "code"),
    name: s(f, "name"),
    birthDate: encrypt(birth),
    hireDate: new Date(hire),
    rehireDate: dateOrNull(s(f, "rehireDate")),
    retireDate: dateOrNull(s(f, "retireDate")),
    onLeave: f.get("onLeave") === "on",
    noLicense: f.get("noLicense") === "on",
    nationalQual2: f.get("nationalQual2") === "on",
    annualApprovedBy: approver,
    annualApprovedAt: approver ? dateOrNull(s(f, "annualApprovedAt")) ?? new Date(new Date().toISOString().slice(0, 10)) : null,
    departmentId: s(f, "departmentId"),
    jobTypeId: s(f, "jobTypeId"),
    salaryGradeId: s(f, "salaryGradeId"),
    paySystemId: s(f, "paySystemId"),
    currentStep: step ? Number(step) : null,
    firstEvaluatorId: s(f, "firstEvaluatorId") || null,
    secondEvaluatorId: s(f, "secondEvaluatorId") || null,
    finalEvaluatorId: s(f, "finalEvaluatorId") || null,
  };
  let empId = id;
  if (id) {
    const before = await prisma.employee.findUniqueOrThrow({ where: { id } });
    await prisma.employee.update({ where: { id }, data });
    await audit(u, "Employee", id, "update", mask(before, ["birthDate"]), mask(data, ["birthDate"]));
  } else {
    const e = await prisma.employee.create({ data: { ...data, anonId: await newAnonId() } });
    empId = e.id;
    await audit(u, "Employee", e.id, "create", undefined, mask(data, ["birthDate"]));
  }
  const salary = s(f, "salary").replace(/[,円]/g, "");
  if (salary) {
    const from = s(f, "salaryFrom");
    await prisma.salary.create({ data: { employeeId: empId!, effectiveFrom: new Date(isDate(from) ? from : new Date().toISOString().slice(0, 10)), amount: encNum(Number(salary)), step: data.currentStep } });
    await audit(u, "Salary", empId, "create", undefined, { amount: "***", effectiveFrom: from });
  }
  revalidatePath("/employees");
  redirect(`/employees/${empId}?saved=1`);
}

export async function addDependent(employeeId: string, f: FormData) {
  const u = await hr();
  const birth = s(f, "depBirth");
  if (!s(f, "relation") || !isDate(birth)) redirect(`/employees/${employeeId}?error=${encodeURIComponent("続柄と生年月日を入力してください")}`);
  const d = await prisma.dependent.create({
    data: {
      employeeId,
      relation: s(f, "relation"),
      birthDate: encrypt(birth),
      cohabiting: f.get("cohabiting") === "on",
      incomeOk: f.get("incomeOk") === "on",
      healthInsDependent: f.get("healthIns") === "on",
      familyAllowance: f.get("allowance") === "on",
    },
  });
  await audit(u, "Dependent", d.id, "create", undefined, { employeeId, relation: d.relation, birthDate: "***" });
  redirect(`/employees/${employeeId}?saved=1`);
}

export async function removeDependent(employeeId: string, dependentId: string) {
  const u = await hr();
  const d = await prisma.dependent.delete({ where: { id: dependentId } });
  await audit(u, "Dependent", dependentId, "delete", { employeeId, relation: d.relation, birthDate: "***" });
  redirect(`/employees/${employeeId}?saved=1`);
}
