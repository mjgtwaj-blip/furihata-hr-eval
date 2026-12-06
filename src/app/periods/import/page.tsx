import Link from "next/link";
import { requireConsentedUser } from "@/lib/consent";
import { PastImportForm } from "./PastImportForm";

export default async function PastImportPage() {
  const u = await requireConsentedUser();
  if (!u.isHR) return <p className="error">取り込みは人事のみ行えます。</p>;
  return (
    <>
      <p className="muted"><Link href="/periods">評価期間・進捗</Link></p>
      <h1>過去の評価シートを取り込む</h1>
      <p>
        これまで Excel で作った評価シート(改定案・月給制シート改のどちらの様式も可)を読み取り、確定済みの評価として登録します。
        氏名の欄で従業員リストの人と照らし合わせます。先に従業員リストを登録してください。
      </p>
      <p className="muted">
        多面評価の点数は、誰が付けたかは取り込まず点数だけを持ちます。昇降給の欄は人事・経営が取り込んだときだけ登録します(暗号化して保存)。
      </p>
      <PastImportForm defaultYear={new Date().getFullYear() - 1} />
    </>
  );
}
