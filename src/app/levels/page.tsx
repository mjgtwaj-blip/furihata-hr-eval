import { requireConsentedUser } from "@/lib/consent";
import { CAREER_LEVELS, CAREER_LEVEL_LABEL, checklistFor, editableEmployees } from "@/lib/behavior";
import { saveLevels } from "./actions";

export const dynamic = "force-dynamic";

export default async function LevelsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const u = await requireConsentedUser();
  const sp = await searchParams;
  const list = await editableEmployees(u.isHR, u.employeeId);
  const missing = list.filter((e) => !e.careerLevel).length;
  return (
    <>
      <h1>新人判定の段階</h1>
      <p>
        評価シートを作る前に、上司が担当する社員の段階(新人・一人前・親方/GM以上)を決めます。段階が決まっていない社員の評価シートは作られません。
        評価シートでは、その段階の行動チェック(新人判定シート)を付けられます。給与には連動しません。
      </p>
      {sp.saved != null && <p className="ok">保存しました({sp.saved}名を変更)。</p>}
      {missing > 0 && <p className="note">段階が未設定の社員が{missing}名います。</p>}
      {list.length === 0 ? (
        <p className="muted">あなたが評価者になっている社員はいません。</p>
      ) : (
        <form action={saveLevels} className="card">
          <div className="table-wrap">
            <table>
              <thead><tr><th>社員番号</th><th>氏名</th><th>所属</th><th>段階</th><th>決めた人</th></tr></thead>
              <tbody>
                {list.map((e) => (
                  <tr key={e.id}>
                    <td>{e.code}</td>
                    <td>{e.name}</td>
                    <td>{e.department.name}</td>
                    <td>
                      <select name={`level_${e.id}`} defaultValue={e.careerLevel ?? ""} aria-label={`${e.name}の段階`}>
                        <option value="">(未設定)</option>
                        {CAREER_LEVELS.map((l) => <option key={l} value={l}>{CAREER_LEVEL_LABEL[l]}</option>)}
                      </select>
                    </td>
                    <td className="muted">{e.careerLevelSetBy ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p><button type="submit">保存する</button></p>
        </form>
      )}
      <details className="card">
        <summary>各段階のチェック項目</summary>
        {CAREER_LEVELS.map((l) => (
          <div key={l}>
            <h3>{CAREER_LEVEL_LABEL[l]}</h3>
            <ol>{checklistFor(l).map((it) => <li key={it.no}>{it.name}</li>)}</ol>
          </div>
        ))}
      </details>
    </>
  );
}
