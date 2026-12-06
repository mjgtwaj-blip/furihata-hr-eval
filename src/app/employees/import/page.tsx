import Link from "next/link";
import { requireConsentedUser } from "@/lib/consent";
import { ImportForm } from "./ImportForm";

export default async function ImportPage() {
  const u = await requireConsentedUser();
  if (!u.isHR) return <p className="error">取り込みは人事のみ行えます。</p>;
  return (
    <>
      <p className="muted"><Link href="/employees">従業員リスト</Link></p>
      <h1>従業員リストをExcelから取り込む</h1>
      <p>
        入力項目(社員番号、氏名、生年月日、入社日、再入社日、退職日、所属、職種、給料表・等級・号数、制度区分、現給与額、扶養家族)だけを書いたExcelを取り込みます。
        年齢・在籍年数・扶養人数・評価対象かどうかは自動で計算されます。
      </p>
      <p><a className="btn secondary" href="/employees/import/template">取り込み用のひな形をダウンロード</a></p>
      <ImportForm />
    </>
  );
}
