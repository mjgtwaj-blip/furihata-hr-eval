"use server";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { audit } from "@/lib/audit";

async function hr() {
  const u = await requireConsentedUser();
  if (!u.isHR) throw new Error("評価項目の編集は人事のみ行えます");
  return u;
}

/** 版を複製して下書きを作る(過去の版と、その版で作られた評価シートは変わらない)。 */
export async function cloneSet(setId: string, f: FormData) {
  const u = await hr();
  const src = await prisma.itemSet.findUniqueOrThrow({ where: { id: setId }, include: { categories: { include: { items: true } } } });
  const name = String(f.get("name") || `${src.name}(複製)`);
  const from = String(f.get("effectiveFrom") || "");
  const created = await prisma.itemSet.create({
    data: {
      name,
      paySystemId: src.paySystemId,
      effectiveFrom: from ? new Date(from) : src.effectiveFrom,
      status: "DRAFT",
      compItemCount: src.compItemCount,
      perItemMax: src.perItemMax,
      compMax: src.compMax,
      latterType: src.latterType,
      latterMax: src.latterMax,
      latterLabels: src.latterLabels,
      parentId: src.id,
      categories: {
        create: src.categories.map((c) => ({ code: c.code, name: c.name, order: c.order, items: { create: c.items.map((i) => ({ no: i.no, name: i.name, detail: i.detail, order: i.order })) } })),
      },
    },
  });
  await audit(u, "ItemSet", created.id, "clone", undefined, { from: src.name, name });
  redirect(`/settings/items/${created.id}`);
}

async function draftOnly(setId: string) {
  const s = await prisma.itemSet.findUniqueOrThrow({ where: { id: setId } });
  if (s.status !== "DRAFT") throw new Error("有効・廃止済みの版は編集できません。複製して下書きを作ってください");
  return s;
}

export async function saveSet(setId: string, f: FormData) {
  const u = await hr();
  await draftOnly(setId);
  const data = {
    name: String(f.get("name")),
    effectiveFrom: new Date(String(f.get("effectiveFrom"))),
    compItemCount: Number(f.get("compItemCount")),
    perItemMax: Number(f.get("perItemMax")),
    latterLabels: String(f.get("latterLabels")).split(/[\n,、]/).map((x) => x.trim()).filter(Boolean),
  };
  await prisma.itemSet.update({ where: { id: setId }, data });
  // 項目の編集
  const items = await prisma.item.findMany({ where: { category: { itemSetId: setId } } });
  for (const it of items) {
    const name = f.get(`name_${it.id}`);
    const detail = f.get(`detail_${it.id}`);
    if (f.get(`del_${it.id}`) === "on") {
      await prisma.item.delete({ where: { id: it.id } });
      continue;
    }
    if (name != null && (String(name) !== it.name || String(detail) !== it.detail)) {
      await prisma.item.update({ where: { id: it.id }, data: { name: String(name), detail: String(detail) } });
    }
  }
  const newCat = String(f.get("newCategory") || "");
  const newName = String(f.get("newName") || "").trim();
  if (newCat && newName) {
    const n = await prisma.item.count({ where: { categoryId: newCat } });
    await prisma.item.create({ data: { categoryId: newCat, no: String(f.get("newNo") || n + 1), name: newName, detail: String(f.get("newDetail") || ""), order: n + 1 } });
  }
  await audit(u, "ItemSet", setId, "update", undefined, data);
  redirect(`/settings/items/${setId}?saved=1`);
}

export async function setStatus(setId: string, status: "ACTIVE" | "RETIRED") {
  const u = await hr();
  const s = await prisma.itemSet.update({ where: { id: setId }, data: { status } });
  await audit(u, "ItemSet", setId, `status:${status}`, undefined, { name: s.name });
  redirect(`/settings/items/${setId}?saved=1`);
}
