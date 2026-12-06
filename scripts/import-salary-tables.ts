// 給料表の Excel(等級 × 号数の表)から、金額表だけを JSON に取り出す。
// 使い方: npx tsx scripts/import-salary-tables.ts <給与改定案.xlsx> [出力先.json]
// 各シートで A列が「等級」の行を見つけ、次の「号棒」行を0号、続く 1〜20 の行を1〜20号として読む。
// 氏名などの個人情報は読まない(等級行より上・表より下は無視する)。
import ExcelJS from "exceljs";
import { writeFileSync } from "node:fs";

// 取り込むシートと、アプリ上の表の名前・適用対象(仮置き)
const SHEETS: { sheet: string; name: string; scope: string; effectiveFrom: string; status: "ACTIVE" | "RETIRED"; note?: string; relabel?: Record<number, string> }[] = [
  { sheet: "R5.11月改定給料表（一覧）物価上昇にて（月＠ 20000）", name: "全社 改定給料表(R5.11 物価上昇+2万)", scope: "全社", effectiveFrom: "2023-11-01", status: "ACTIVE" },
  { sheet: "改定給料表 (一覧)", name: "全社 改定給料表(R5.11以前)", scope: "全社", effectiveFrom: "2023-04-01", status: "RETIRED" },
  { sheet: "R8.5月事務給料改定案", name: "事務 給料表(R8.5改定案)", scope: "事務", effectiveFrom: "2026-05-01", status: "ACTIVE" },
  { sheet: "R8.5月広報用", name: "広報 給料表(R8.5)", scope: "広報", effectiveFrom: "2026-05-01", status: "ACTIVE", note: "事務と同じ金額。広報の給料は別に考える予定" },
  // 施工班の表は 19等級の後が「18〜22等級」と書かれているため、20〜24等級と読み替えている(要確認)
  { sheet: "R8.4月施工班用", name: "施工班 給料表(R8.4)", scope: "施工班", effectiveFrom: "2026-04-01", status: "ACTIVE", relabel: { 23: "20等級", 24: "21等級", 25: "22等級", 26: "23等級", 27: "24等級" } },
  { sheet: "R6.11営業", name: "営業 給料表(R6.11)", scope: "営業", effectiveFrom: "2024-11-01", status: "ACTIVE" },
  { sheet: "R6.9情報化施工部", name: "情報化施工部 給料表(R6.9)", scope: "情報化施工部", effectiveFrom: "2024-09-01", status: "ACTIVE" },
];

const toHalf = (s: string) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).trim();
const num = (v: ExcelJS.CellValue): number | null => {
  const x = v && typeof v === "object" && "result" in v ? (v as { result: unknown }).result : v;
  return typeof x === "number" && Number.isFinite(x) ? x : null;
};

async function main() {
  const [file, out = "prisma/salary-tables.json"] = process.argv.slice(2);
  if (!file) throw new Error("Excelファイルを指定してください");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const tables = [];
  for (const def of SHEETS) {
    const ws = wb.getWorksheet(def.sheet);
    if (!ws) throw new Error(`シートがありません: ${def.sheet}`);
    let headerRow = 0;
    ws.eachRow((row, n) => {
      if (!headerRow && String(row.getCell(1).value ?? "").trim() === "等級") headerRow = n;
    });
    if (!headerRow) throw new Error(`「等級」の行がありません: ${def.sheet}`);
    const header = ws.getRow(headerRow);
    const grades: { label: string; payUnit: "月" | "年"; steps: number[] }[] = [];
    for (let c = 2; c <= ws.columnCount; c++) {
      const raw = header.getCell(c).value;
      if (raw == null || raw === "") continue;
      const label = def.relabel?.[c] ?? toHalf(String(raw));
      const steps: number[] = [];
      for (let s = 0; s <= 20; s++) {
        const r = ws.getRow(headerRow + 1 + s);
        const key = String(r.getCell(1).value ?? "").trim();
        if (s === 0 ? key !== "号棒" : key !== String(s)) throw new Error(`${def.sheet}: ${headerRow + 1 + s}行目が ${s === 0 ? "号棒" : s} ではありません`);
        const v = num(r.getCell(c).value);
        if (v == null) throw new Error(`${def.sheet}: ${label} ${s}号の金額が数値ではありません`);
        steps.push(v);
      }
      grades.push({ label, payUnit: steps[0] >= 1_000_000 ? "年" : "月", steps });
    }
    tables.push({ name: def.name, scope: def.scope, effectiveFrom: def.effectiveFrom, status: def.status, note: def.note ?? null, sheet: def.sheet, grades });
    console.log(`${def.sheet}: ${grades.length}等級 × 21号`);
  }
  writeFileSync(out, JSON.stringify(tables, null, 1));
  console.log(`書き出しました: ${out}`);
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
