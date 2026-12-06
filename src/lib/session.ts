// ログインセッション(署名付き Cookie)。第1段階はデモログイン、本番は Microsoft 365 連携に置き換える。
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "./db";
import type { Role } from "@prisma/client";

const COOKIE = "hr_session";
const secret = () => new TextEncoder().encode(process.env.SESSION_SECRET || "");

export async function createSession(userId: string) {
  const token = await new SignJWT({ uid: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(secret());
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: (process.env.APP_URL ?? "").startsWith("https://"), path: "/" });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

export type CurrentUser = {
  id: string;
  displayName: string;
  roles: Role[];
  employeeId: string | null;
  isHR: boolean;
  isExec: boolean;
  isAdmin: boolean;
  /** 給与・扶養などの機微情報を見られるか(人事・経営のみ) */
  canSeeSensitive: boolean;
};

export async function getUser(): Promise<CurrentUser | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const u = await prisma.user.findUnique({ where: { id: String(payload.uid) } });
    if (!u || !u.active) return null;
    const isHR = u.roles.includes("HR");
    const isExec = u.roles.includes("EXEC");
    return {
      id: u.id,
      displayName: u.displayName,
      roles: u.roles,
      employeeId: u.employeeId,
      isHR,
      isExec,
      isAdmin: u.roles.includes("ADMIN"),
      canSeeSensitive: isHR || isExec,
    };
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<CurrentUser> {
  const u = await getUser();
  if (!u) redirect("/login");
  return u;
}

export async function requireRole(check: (u: CurrentUser) => boolean): Promise<CurrentUser> {
  const u = await requireUser();
  if (!check(u)) throw new Error("この操作を行う権限がありません");
  return u;
}
