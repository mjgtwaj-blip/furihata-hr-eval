import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { toISODate, toWareki } from "@/lib/dates";
import { cloneSet, saveSet, setStatus } from "../actions";

export const dynamic = "force-dynamic";

export default async function ItemSetPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const u = await requireConsentedUser();
  if (!u.isHR && !u.isExec) return <p className="error">人事・経営のみ見られます。</p>;
  const { id } = await params;
  const sp = await searchParams;
  const s = await prisma.itemSet.findUnique({ where: { id }, include: { categories: { orderBy: { order: "asc" }, include: { items: { orderBy: { order: "asc" } } } } } });
  if (!s) notFound();
  const parent = s.parentId ? await prisma.itemSet.findUnique({ where: { id: s.parentId } }) : null;
  const edit = u.isHR && s.status === "DRAFT";
  const total = s.categories.reduce((a, c) => a + c.items.length, 0);
  return (
    <>
      <p className="muted"><Link href="/settings/items">評価項目</Link></p>
      <h1>{s.name}</h1>
      {sp.saved && <p className="ok">保存しました。</p>}
      <p className="muted">
        状態: {{ DRAFT: "下書き", ACTIVE: "有効", RETIRED: "廃止" }[s.status]} / 適用開始 {toWareki(s.effectiveFrom)} / {s.categories.length}群・{total}項目
        {parent && <> / 複製元: <Link href={`/settings/items/${parent.id}`}>{parent.name}</Link></>}
      </p>
      {u.isHR && (
        <div className="row" style={{ justifyContent: "flex-start", marginBottom: 12 }}>
          {s.status === "DRAFT" && <form action={setStatus.bind(null, s.id, "ACTIVE")} style={{ flex: "0 0 auto" }}><button>有効にする</button></form>}
          {s.status === "ACTIVE" && <form action={setStatus.bind(null, s.id, "RETIRED")} style={{ flex: "0 0 auto" }}><button className="danger">廃止にする</button></form>}
        </div>
      )}
      {u.isHR && (
        <form action={cloneSet.bind(null, s.id)} className="card row">
          <div><label>新しい版の名前</label><input type="text" name="name" placeholder="例: R9年4月改訂案" /></div>
          <div><label>適用開始日</label><input type="date" name="effectiveFrom" /></div>
          <div style={{ flex: "0 0 auto" }}><button className="secondary">この版を複製して下書きを作る</button></div>
        </form>
      )}
      <form action={saveSet.bind(null, s.id)}>
        {edit && (
          <div className="card grid2">
            <div><label>版の名前</label><input type="text" name="name" defaultValue={s.name} /></div>
            <div><label>適用開始日</label><input type="date" name="effectiveFrom" defaultValue={toISODate(s.effectiveFrom)} /></div>
            <div><label>1人が選ぶ項目数</label><input type="number" name="compItemCount" defaultValue={s.compItemCount} /></div>
            <div><label>1項目の満点</label><input type="number" name="perItemMax" defaultValue={s.perItemMax} /></div>
            <div><label>後半の項目名(改行区切り)</label><textarea name="latterLabels" defaultValue={s.latterLabels.join("\n")} /></div>
          </div>
        )}
        {s.categories.map((c) => (
          <div key={c.id} className="card">
            <h3 style={{ marginTop: 0 }}>{c.name}</h3>
            <table>
              <thead><tr><th>番号</th><th>項目</th><th>詳細</th>{edit && <th>削除</th>}</tr></thead>
              <tbody>
                {c.items.map((it) => (
                  <tr key={it.id}>
                    <td>{it.no}</td>
                    <td>{edit ? <input type="text" name={`name_${it.id}`} defaultValue={it.name} /> : it.name}</td>
                    <td>{edit ? <input type="text" name={`detail_${it.id}`} defaultValue={it.detail} /> : it.detail}</td>
                    {edit && <td><input type="checkbox" name={`del_${it.id}`} /></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        {edit && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>項目を追加</h3>
            <div className="row">
              <div><label>群</label><select name="newCategory"><option value="">(選択)</option>{s.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              <div style={{ flex: "0 0 90px" }}><label>番号</label><input type="text" name="newNo" /></div>
              <div><label>項目</label><input type="text" name="newName" /></div>
              <div style={{ flex: "2 1 300px" }}><label>詳細</label><input type="text" name="newDetail" /></div>
            </div>
            <p><button>保存する</button></p>
          </div>
        )}
      </form>
    </>
  );
}
