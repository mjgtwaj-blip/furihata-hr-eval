import { prisma } from "./db";
import { redirect } from "next/navigation";
import { requireUser, type CurrentUser } from "./session";

export const CONSENT_VERSION = "2026-12-v1";

/** ログイン済みで、評価データの利用目的に同意済みであることを確認する。 */
export async function requireConsentedUser(): Promise<CurrentUser> {
  const u = await requireUser();
  const c = await prisma.consent.findFirst({
    where: { userId: u.id, kind: "EVALUATION", version: CONSENT_VERSION, agreed: true, revokedAt: null },
  });
  if (!c) redirect("/consent");
  return u;
}
