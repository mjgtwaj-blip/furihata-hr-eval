import { prisma } from "./db";
import type { CurrentUser } from "./session";

/** 変更履歴を残す。機微情報は呼び出し側で伏せてから渡す。 */
export async function audit(
  actor: CurrentUser | null,
  entity: string,
  entityId: string | null,
  action: string,
  before?: unknown,
  after?: unknown,
) {
  await prisma.auditLog.create({
    data: {
      actorUserId: actor?.id ?? null,
      actorName: actor?.displayName ?? "system",
      entity,
      entityId,
      action,
      before: before === undefined ? undefined : JSON.parse(JSON.stringify(before)),
      after: after === undefined ? undefined : JSON.parse(JSON.stringify(after)),
    },
  });
}

/** 暗号化列や金額を履歴に残さないためのマスク。 */
export function mask<T extends Record<string, unknown>>(obj: T, keys: string[]): T {
  const o: Record<string, unknown> = { ...obj };
  for (const k of keys) if (k in o && o[k] != null) o[k] = "***";
  return o as T;
}
