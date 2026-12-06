import Link from "next/link";
import { requireConsentedUser } from "@/lib/consent";
import { EmployeeForm } from "../EmployeeForm";

export default async function NewEmployee({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const u = await requireConsentedUser();
  if (!u.isHR) return <p className="error">社員の追加は人事のみ行えます。</p>;
  const sp = await searchParams;
  return (
    <>
      <p className="muted"><Link href="/employees">従業員リスト</Link></p>
      <h1>社員を追加</h1>
      {sp.error && <p className="error">{sp.error}</p>}
      <EmployeeForm id={null} init={{}} readOnly={false} />
    </>
  );
}
