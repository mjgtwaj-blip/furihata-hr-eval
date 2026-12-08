"use client";
import { useActionState } from "react";
import { importPast, type PastImportState } from "./actions";

export function PastImportForm({ defaultYear }: { defaultYear: number }) {
  const [state, action, pending] = useActionState<PastImportState, FormData>(importPast, {});
  return (
    <form action={action} className="card">
      <div className="row">
        <div>
          <label>年度(西暦)</label>
          <input type="number" name="fiscalYear" defaultValue={state.fiscalYear ?? defaultYear} key={`y${state.fiscalYear ?? ""}`} min={2000} max={2100} required />
        </div>
        <div>
          <label>半期</label>
          <select name="half" defaultValue={state.half ?? "FIRST"} key={`h${state.half ?? ""}`}>
            <option value="FIRST">上期</option>
            <option value="SECOND">下期</option>
          </select>
        </div>
      </div>
      <label>評価シート(.xlsx、1人1ファイル。複数選べます)</label>
      <input type="file" name="files" accept=".xlsx" multiple required />
      <p className="row" style={{ justifyContent: "flex-start" }}>
        <button name="mode" value="preview" className="secondary" disabled={pending} style={{ flex: "0 0 auto" }}>確認する</button>
        <button name="mode" value="commit" disabled={pending} style={{ flex: "0 0 auto" }}>登録する</button>
      </p>
      <p className="muted">エラーの無いファイルだけを「確定済み」の評価として登録します。同じ期間・同じ人をもう一度取り込むと上書きします。ファイルは毎回選び直してください。</p>
      {pending && <p>処理中…</p>}
      {state.error && <p className="error">{state.error}</p>}
      {state.message && <p className="ok">{state.message}</p>}
      {state.periodId && <p><a href={`/periods/${state.periodId}`}>取り込んだ期間を開く</a></p>}
      {state.rows && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>ファイル</th><th>氏名</th><th>社員番号</th><th>様式</th><th>合計</th><th>ランク</th><th>区分</th><th>エラー・注意</th></tr></thead>
            <tbody>
              {state.rows.map((r) => (
                <tr key={r.file}>
                  <td>{r.file}</td><td>{r.name}</td><td>{r.employeeCode ?? "-"}</td><td>{r.kind}</td>
                  <td>{r.total ?? "-"}</td><td>{r.rank || "-"}</td><td>{r.replace ? "上書き" : "新規"}</td>
                  <td>
                    {r.errors.length > 0 && <span style={{ color: "var(--danger)" }}>{r.errors.join(" / ")}</span>}
                    {r.warnings.length > 0 && <span className="muted"> {r.warnings.join(" / ")}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </form>
  );
}
