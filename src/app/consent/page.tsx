import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { CONSENT_VERSION } from "@/lib/consent";
import { audit } from "@/lib/audit";
import { redirect } from "next/navigation";

async function agree(formData: FormData) {
  "use server";
  const u = await requireUser();
  if (formData.get("agree") !== "on") redirect("/consent?need=1");
  await prisma.consent.create({ data: { userId: u.id, kind: "EVALUATION", version: CONSENT_VERSION, agreed: true } });
  await audit(u, "Consent", u.id, "agree", undefined, { kind: "EVALUATION", version: CONSENT_VERSION });
  redirect("/");
}

export default async function ConsentPage({ searchParams }: { searchParams: Promise<{ need?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  return (
    <div className="card" style={{ maxWidth: 720, margin: "24px auto" }}>
      <h1>評価データの利用目的について</h1>
      <p>降旗興業では、人事評価に関する次の情報を、以下の目的のためにのみ利用します。</p>
      <h3>利用する情報</h3>
      <ul>
        <li>評価シートの内容(目標、コメント、点数、ランク)</li>
        <li>所属、職種、等級、評価者などの社員情報</li>
        <li>給与・扶養家族の情報(人事・経営のみが扱います)</li>
      </ul>
      <h3>利用目的</h3>
      <ul>
        <li>人事評価の実施と記録、昇降給の検討</li>
        <li>本人の育成と、次期の目標設定の支援</li>
      </ul>
      <h3>見られる人</h3>
      <ul>
        <li>本人は自分の評価のみ見られます。</li>
        <li>評価者は担当する社員の評価のみ見られます。</li>
        <li>給与・扶養の情報は人事と経営のみ見られます。</li>
        <li>誰がいつ何を変更したかは記録されます。</li>
      </ul>
      <p className="muted">性格診断とAIによる分析は第3段階で導入予定です。導入時に、それぞれ別に同意をお願いします。(文面の版: {CONSENT_VERSION})</p>
      {sp.need && <p className="error">内容を確認し、同意のチェックを入れてください。</p>}
      <form action={agree}>
        <label style={{ display: "flex", gap: 8, alignItems: "center", color: "inherit", fontSize: 15 }}>
          <input type="checkbox" name="agree" /> 上記の内容を確認し、同意します
        </label>
        <p>
          <button type="submit">同意して進む</button>
        </p>
      </form>
    </div>
  );
}
