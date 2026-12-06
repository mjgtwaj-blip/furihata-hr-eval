import { prisma } from "@/lib/db";
import { createSession } from "@/lib/session";
import { redirect } from "next/navigation";

async function login(formData: FormData) {
  "use server";
  if (process.env.DEMO_LOGIN !== "true") throw new Error("デモログインは無効です");
  const id = String(formData.get("userId") || "");
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u) throw new Error("ユーザーが見つかりません");
  await createSession(u.id);
  redirect("/");
}

export default async function LoginPage() {
  const demo = process.env.DEMO_LOGIN === "true";
  const users = demo
    ? await prisma.user.findMany({ where: { active: true }, include: { employee: { include: { department: true } } }, orderBy: { email: "asc" } })
    : [];
  return (
    <div className="card" style={{ maxWidth: 520, margin: "40px auto" }}>
      <h1>ログイン</h1>
      {demo ? (
        <>
          <p className="note">デモ用のログインです。架空の社員を選んでログインし、立場ごとの見え方を確認できます。本番では Microsoft 365 のアカウントでログインする方式に置き換えます。</p>
          <form action={login}>
            <label htmlFor="userId">ログインする人</label>
            <select name="userId" id="userId" required>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.displayName}
                  {u.employee ? `(${u.employee.department.name})` : ""} [{u.roles.map((r) => ({ EMPLOYEE: "本人", HR: "人事", EXEC: "経営", ADMIN: "システム管理" })[r]).join("・")}]
                </option>
              ))}
            </select>
            <p>
              <button type="submit">ログイン</button>
            </p>
          </form>
        </>
      ) : (
        <p>Microsoft 365 ログインは第1段階の後に接続します。</p>
      )}
    </div>
  );
}
