import { prisma } from "./db";
import { DEFAULT_AUTO_RULES, type AutoRules } from "./employeeAuto";
import { DEFAULT_RANK_RULES, type RankRuleLike } from "./calc";

export async function getAutoRules(): Promise<AutoRules> {
  const s = await prisma.setting.findUnique({ where: { key: "autoRules" } });
  return { ...DEFAULT_AUTO_RULES, ...((s?.value as Partial<AutoRules>) ?? {}) };
}

export async function getRankRules(): Promise<RankRuleLike[]> {
  const rows = await prisma.rankRule.findMany({ orderBy: { minScore: "asc" } });
  return rows.length ? rows : DEFAULT_RANK_RULES;
}
