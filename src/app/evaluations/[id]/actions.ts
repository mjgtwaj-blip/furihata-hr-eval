"use server";
import { checklistFor, checksFromForm, countChecks } from "@/lib/behavior";
import type { CareerLevel } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { accessFor, editable, recalc, transitions, STATUS_LABEL } from "@/lib/evaluation";
import { audit } from "@/lib/audit";
import { getRankRules } from "@/lib/settings";

function intOrNull(v: FormDataEntryValue | null, min: number, max: number, label: string): number | null {
  const s = String(v ?? "").trim();
  if (s === "") return null;
  const n = Number(s);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${label}は${min}〜${max}の整数で入力してください`);
  return n;
}
const text = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
};

export async function saveEvaluation(evaluationId: string, formData: FormData) {
  const u = await requireConsentedUser();
  const ev = await prisma.evaluation.findUniqueOrThrow({
    where: { id: evaluationId },
    include: { items: { orderBy: { order: "asc" } }, latterItems: { orderBy: { order: "asc" } }, itemSet: true },
  });
  const a = await accessFor(u, ev);
  if (!a.canView) throw new Error("この評価シートを編集する権限がありません");
  const ed = editable(a, ev.status);
  const set = ev.itemSet;
  const max = set.perItemMax;
  const changes: Record<string, unknown> = {};

  if (ed.behavior && formData.get("bc_present") === "1") {
    const h = ev.header as { careerLevelCode?: CareerLevel };
    const items = checklistFor(h.careerLevelCode);
    if (items.length) {
      const checks = checksFromForm(items, formData);
      await prisma.evaluation.update({ where: { id: evaluationId }, data: { behaviorChecks: checks } });
      changes.behaviorChecks = countChecks(checks);
    }
  }

  for (const row of ev.items) {
    const data: Record<string, unknown> = {};
    const f = (k: string) => formData.get(`${k}_${row.id}`);
    if (ed.selectItems && formData.has(`item_${row.id}`)) {
      const itemId = text(f("item"));
      if (itemId !== row.itemId) {
        if (itemId) {
          const it = await prisma.item.findFirst({ where: { id: itemId, category: { itemSetId: set.id } }, include: { category: true } });
          if (!it) throw new Error("評価項目が見つかりません");
          Object.assign(data, { itemId: it.id, itemName: it.name, itemDetail: it.detail, categoryName: it.category.name });
        } else {
          Object.assign(data, { itemId: null, itemName: null, itemDetail: null, categoryName: null });
        }
      }
    }
    if (ed.goal) data.goal = text(f("goal"));
    if (ed.mid) {
      data.midPoint = text(f("midPoint"));
      data.midSelfComment = text(f("midSelfComment"));
    }
    if (ed.self) {
      data.selfText = text(f("selfText"));
      data.actionForGoal = text(f("actionForGoal"));
      data.scoreSelf = intOrNull(f("scoreSelf"), 1, max, `${row.order}行目の自己評価点`);
    }
    if (ed.first) {
      data.firstText = text(f("firstText"));
      data.scoreFirst = intOrNull(f("scoreFirst"), 1, max, `${row.order}行目の1次評価点`);
    }
    if (ed.second) data.scoreSecond = intOrNull(f("scoreSecond"), 1, max, `${row.order}行目の2次評価点`);
    if (ed.final) data.scoreFinal = intOrNull(f("scoreFinal"), 1, max, `${row.order}行目の最終評価点`);

    const diff = Object.fromEntries(Object.entries(data).filter(([k, v]) => (row as Record<string, unknown>)[k] !== v));
    if (Object.keys(diff).length) {
      await prisma.evaluationItem.update({ where: { id: row.id }, data: diff });
      changes[`item${row.order}`] = diff;
    }
  }

  // 後半の項目(文章)
  for (const li of ev.latterItems) {
    const data: Record<string, unknown> = {};
    const f = (k: string) => formData.get(`${k}_${li.id}`);
    if (ed.self) data.text = text(f("ltext"));
    if (ed.first) data.firstComment = text(f("lfirst"));
    if (ed.second) data.secondComment = text(f("lsecond"));
    if (ed.final) data.finalComment = text(f("lfinal"));
    const diff = Object.fromEntries(Object.entries(data).filter(([k, v]) => (li as Record<string, unknown>)[k] !== v));
    if (Object.keys(diff).length) {
      await prisma.latterItem.update({ where: { id: li.id }, data: diff });
      changes[`latter${li.order}`] = diff;
    }
  }

  // 後半の点数・総評
  const lmax = set.latterType === "COMMENT" ? set.latterMax : 4;
  const lmin = set.latterType === "COMMENT" ? 0 : 1;
  const evData: Record<string, unknown> = {};
  if (ed.self && set.latterType === "COMMENT") evData.latterSelf = intOrNull(formData.get("latterSelf"), lmin, lmax, "後半の自己評価点");
  if (ed.first) {
    evData.latterFirst = intOrNull(formData.get("latterFirst"), lmin, lmax, "後半の1次評価点");
    evData.firstReview = text(formData.get("firstReview"));
  }
  if (ed.second) {
    evData.latterSecond = intOrNull(formData.get("latterSecond"), lmin, lmax, "後半の2次評価点");
    evData.secondReview = text(formData.get("secondReview"));
  }
  if (ed.final) {
    evData.latterFinal = intOrNull(formData.get("latterFinal"), lmin, lmax, "後半の最終評価点");
    evData.finalReview = text(formData.get("finalReview"));
    const fr = text(formData.get("finalRank"));
    if (fr) {
      const ranks = (await getRankRules()).map((r) => r.rank);
      if (!ranks.includes(fr)) throw new Error("評価ランクが正しくありません");
    }
    evData.finalRank = fr;
  }
  const evDiff = Object.fromEntries(Object.entries(evData).filter(([k, v]) => (ev as Record<string, unknown>)[k] !== v));
  if (Object.keys(evDiff).length) {
    await prisma.evaluation.update({ where: { id: ev.id }, data: evDiff });
    Object.assign(changes, evDiff);
  }

  // 多面評価
  if (ed.rater && u.employeeId && u.employeeId !== ev.employeeId) {
    for (const li of ev.latterItems) {
      const score = intOrNull(formData.get(`rater_${li.order}`), 0, 100, `多面評価「${li.label}」`);
      const comment = text(formData.get(`raterComment_${li.order}`));
      const key = { evaluationId_raterId_latterOrder: { evaluationId: ev.id, raterId: u.employeeId, latterOrder: li.order } };
      if (score == null) {
        await prisma.multiRaterScore.deleteMany({ where: { evaluationId: ev.id, raterId: u.employeeId, latterOrder: li.order } });
      } else {
        await prisma.multiRaterScore.upsert({
          where: key,
          create: { evaluationId: ev.id, raterId: u.employeeId, latterOrder: li.order, score, comment },
          update: { score, comment },
        });
      }
      changes[`rater${li.order}`] = { score, comment };
    }
  }

  if (Object.keys(changes).length) {
    await audit(u, "Evaluation", ev.id, "save", undefined, changes);
    await recalc(ev.id);
  }
  revalidatePath(`/evaluations/${ev.id}`);
  redirect(`/evaluations/${ev.id}?saved=1`);
}

export async function changeStatus(evaluationId: string, formData: FormData) {
  const u = await requireConsentedUser();
  const action = String(formData.get("action"));
  const comment = text(formData.get("comment"));
  const ev = await prisma.evaluation.findUniqueOrThrow({ where: { id: evaluationId }, include: { items: true, itemSet: true } });
  const a = await accessFor(u, ev);
  const t = transitions(a, ev.status, !!ev.secondEvaluatorId).find((x) => x.action === action);
  if (!t) throw new Error("この操作はいまの状況ではできません");

  const missing = (key: "scoreSelf" | "scoreFirst" | "scoreSecond" | "scoreFinal") => ev.items.filter((i) => i[key] == null).length;
  let problem = "";
  if (action === "submitGoal" && ev.items.some((i) => !i.itemId || !i.goal)) problem = "すべての行で評価項目と目標設定項目を入力してください";
  if (action === "submitSelf" && missing("scoreSelf")) problem = "自己評価の点数が未入力の項目があります";
  if (action === "submitFirst" && (missing("scoreFirst") || ev.latterFirst == null)) problem = "1次評価の点数が未入力の項目があります";
  if (action === "submitSecond" && (missing("scoreSecond") || ev.latterSecond == null)) problem = "2次評価の点数が未入力の項目があります";
  if (action === "finalize" && (missing("scoreFinal") || ev.latterFinal == null)) problem = "最終評価の点数が未入力の項目があります";
  if (t.danger && action !== "reopen" && !comment) problem = "差し戻す理由をコメントに書いてください";
  if (problem) redirect(`/evaluations/${ev.id}?error=${encodeURIComponent(problem)}`);

  if (t.to === "SECOND_DONE") {
    // 最終評価の初期値として2次(なければ1次)の点数を入れておく
    for (const i of ev.items) {
      if (i.scoreFinal == null) await prisma.evaluationItem.update({ where: { id: i.id }, data: { scoreFinal: i.scoreSecond ?? i.scoreFirst } });
    }
    if (ev.latterFinal == null && ev.itemSet.latterType === "COMMENT") {
      await prisma.evaluation.update({ where: { id: ev.id }, data: { latterFinal: ev.latterSecond ?? ev.latterFirst } });
    }
  }
  await recalc(ev.id);
  const fresh = await prisma.evaluation.findUniqueOrThrow({ where: { id: ev.id } });
  await prisma.evaluation.update({
    where: { id: ev.id },
    data: {
      status: t.to,
      ...(action === "finalize" ? { finalizedAt: new Date(), finalizedByUserId: u.id, finalRank: fresh.finalRank ?? fresh.autoRank } : {}),
      ...(action === "reopen" ? { finalizedAt: null, finalizedByUserId: null } : {}),
    },
  });
  await prisma.statusEvent.create({ data: { evaluationId: ev.id, action, fromStatus: ev.status, toStatus: t.to, actorUserId: u.id, comment } });
  await audit(u, "Evaluation", ev.id, `status:${action}`, { status: STATUS_LABEL[ev.status] }, { status: STATUS_LABEL[t.to], comment });
  revalidatePath(`/evaluations/${ev.id}`);
  redirect(`/evaluations/${ev.id}?moved=1`);
}
