"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { CareerLevel } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { audit } from "@/lib/audit";
import { CAREER_LEVELS, editableEmployees } from "@/lib/behavior";

/** 上司(担当の評価者)または人事が、社員の新人判定の段階を決める。 */
export async function saveLevels(f: FormData) {
  const u = await requireConsentedUser();
  const mine = await editableEmployees(u.isHR, u.employeeId);
  let n = 0;
  for (const e of mine) {
    const v = String(f.get(`level_${e.id}`) ?? "");
    const next = (CAREER_LEVELS as string[]).includes(v) ? (v as CareerLevel) : null;
    if (next === e.careerLevel) continue;
    await prisma.employee.update({ where: { id: e.id }, data: { careerLevel: next, careerLevelSetBy: next ? u.displayName : null, careerLevelSetAt: next ? new Date() : null } });
    await audit(u, "Employee", e.id, "careerLevel", { careerLevel: e.careerLevel }, { careerLevel: next });
    n++;
  }
  revalidatePath("/levels");
  redirect(`/levels?saved=${n}`);
}
