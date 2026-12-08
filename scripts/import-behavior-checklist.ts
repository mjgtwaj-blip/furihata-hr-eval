// 新人判定シート(給与改定案の「Sheet2」)から、段階ごとの行動チェック項目を JSON に取り出す。
// 使い方: npx tsx scripts/import-behavior-checklist.ts <給与改定案.xlsx> [出力先.json(既定 src/lib/behavior-checklist.json)]
// 左側(B列)が良い行動、右側(K列)が悪い行動。「№n」の行が項目名、続く3行が行動例。
import ExcelJS from "exceljs";
import { writeFileSync } from "node:fs";

const LEVELS = [
  { level: "NEWCOMER", label: "新人", from: 3, to: 31 },
  { level: "REGULAR", label: "一人前", from: 32, to: 61 },
  { level: "SENIOR", label: "親方・GM以上", from: 62, to: 91 },
];

const text = (v: ExcelJS.CellValue) => {
  if (v == null) return "";
  if (typeof v === "object" && "richText" in (v as object)) return (v as { richText: { text: string }[] }).richText.map((t) => t.text).join("").trim();
  return String(v).trim();
};

async function main() {
  const [src, out = "src/lib/behavior-checklist.json"] = process.argv.slice(2);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(src);
  const ws = wb.getWorksheet("Sheet2");
  if (!ws) throw new Error("Sheet2 がありません");
  const result = LEVELS.map(({ level, label, from, to }) => {
    const items: { no: number; name: string; good: string[]; bad: string[] }[] = [];
    for (let r = from; r <= to; r++) {
      const a = text(ws.getCell(`A${r}`).value);
      const m = /^№(\d+)/.exec(a);
      if (m) items.push({ no: Number(m[1]), name: text(ws.getCell(`B${r}`).value), good: [], bad: [] });
      else if (a === "□" && items.length) {
        items[items.length - 1].good.push(text(ws.getCell(`B${r}`).value));
        items[items.length - 1].bad.push(text(ws.getCell(`K${r}`).value));
      }
    }
    return { level, label, items };
  });
  writeFileSync(out, JSON.stringify(result, null, 1));
  console.log(result.map((l) => `${l.label}: ${l.items.length}項目 (${l.items.map((i) => i.good.length).join(",")})`).join("\n"));
}
main();
