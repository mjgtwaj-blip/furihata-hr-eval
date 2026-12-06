"use client";
import { useActionState } from "react";
import { importEmployees, type ImportState } from "./actions";

export function ImportForm() {
  const [state, action, pending] = useActionState<ImportState, FormData>(importEmployees, {});
  const errors = state.rows?.filter((r) => r.errors.length).length ?? 0;
  return (
    <form action={action} className="card">
      <label>Excelファイル(.xlsx)</label>
      <input type="file" name="file" accept=".xlsx" required />
      <p className="row" style={{ justifyContent: "flex-start" }}>
        <button name="mode" value="preview" className="secondary" disabled={pending} style={{ flex: "0 0 auto" }}>確認する</button>
        <button name="mode" value="commit" disabled={pending} style={{ flex: "0 0 auto" }}>登録する</button>
      </p>
      <p className="muted">「登録する」は、エラーの無い行だけを登録・更新します。ファイルは毎回選び直してください。</p>
      {pending && <p>処理中…</p>}
      {state.error && <p className="error">{state.error}</p>}
      {state.message && <p className="ok">{state.message}{errors > 0 ? `(エラー${errors}行)` : ""}</p>}
      {state.rows && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>行</th><th>社員番号</th><th>氏名</th><th>所属</th><th>制度</th><th>区分</th><th>エラー</th></tr></thead>
            <tbody>
              {state.rows.map((r) => (
                <tr key={r.line}>
                  <td>{r.line}</td><td>{r.code}</td><td>{r.name}</td><td>{r.department}</td><td>{r.paySystem}</td>
                  <td>{r.exists ? "更新" : "新規"}</td>
                  <td style={{ color: "var(--danger)" }}>{r.errors.join(" / ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </form>
  );
}
