"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { generateEvaluations } from "@/lib/evaluation";
import { audit } from "@/lib/audit";
import { periodFor } from "@/lib/employeeAuto";
import { getAutoRules } from "@/lib/settings";

async function hr() {
  const u = await requireConsentedUser();
  if (!u.isHR) throw new Error("評価期間の管理は人事のみ行えます");
  return u;
}

export async function createPeriod(f: FormData) {
  const u = await hr();
  const fy = Number(f.get("fiscalYear"));
  const half = f.get("half") === "SECOND" ? "SECOND" : "FIRST";
  const rules = await getAutoRules();
  const sm = String(rules.fiscalStartMonth).padStart(2, "0");
  const p1 = periodFor(`${fy}-${sm}-01`, rules);
  const p = half === "FIRST" ? p1 : periodFor(nextDay(p1.end), rules);
  const exists = await prisma.period.findUnique({ where: { fiscalYear_half: { fiscalYear: fy, half } } });
  if (exists) redirect(`/periods/${exists.id}`);
  const created = await prisma.period.create({
    data: {
      fiscalYear: fy,
      half,
      startDate: new Date(p.start),
      endDate: new Date(p.end),
      reviewStart: f.get("reviewStart") ? new Date(String(f.get("reviewStart"))) : null,
      reviewEnd: f.get("reviewEnd") ? new Date(String(f.get("reviewEnd"))) : null,
    },
  });
  await audit(u, "Period", created.id, "create", undefined, { fiscalYear: fy, half, start: p.start, end: p.end });
  redirect(`/periods/${created.id}`);
}

function nextDay(iso: string) {
  const d = new Date(iso);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export async function generate(periodId: string) {
  const u = await hr();
  const r = await generateEvaluations(periodId);
  await audit(u, "Period", periodId, "generate", undefined, r);
  revalidatePath(`/periods/${periodId}`);
  const msg = `${r.created}件作成。対象外: ${r.skipped.map((s) => `${s.name}(${s.reason})`).join("、") || "なし"}`;
  redirect(`/periods/${periodId}?msg=${encodeURIComponent(msg)}`);
}

export async function saveRaters(periodId: string, f: FormData) {
  const u = await hr();
  const ids = f.getAll("rater").map(String);
  await prisma.periodRater.deleteMany({ where: { periodId } });
  await prisma.periodRater.createMany({ data: ids.map((employeeId) => ({ periodId, employeeId })) });
  await audit(u, "Period", periodId, "raters", undefined, { count: ids.length });
  redirect(`/periods/${periodId}?msg=${encodeURIComponent("多面評価者を保存しました")}`);
}

export async function toggleClosed(periodId: string) {
  const u = await hr();
  const p = await prisma.period.findUniqueOrThrow({ where: { id: periodId } });
  await prisma.period.update({ where: { id: periodId }, data: { closed: !p.closed } });
  await audit(u, "Period", periodId, p.closed ? "reopen" : "close");
  redirect(`/periods/${periodId}`);
}
