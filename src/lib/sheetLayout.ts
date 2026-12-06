// 評価シート(Excel)のセル位置。出力(テンプレートへの書き込み)と過去データの取り込み(読み取り)で共通に使う。
import ExcelJS from "exceljs";
import path from "node:path";

export type SheetLayout = {
  kind: "MULTI_RATER" | "COMMENT";
  template: string;
  /** コンピテンシーの行(上から順に) */
  itemRows: number[];
  sumRow: number;
  compConverted: string;
  /** 後半 */
  latterRows: number[];
  raterCols?: string[]; // 多面評価者の点数の列(改定案)
  raterAverage?: string;
  latterFirst?: string;
  latterSecond?: string;
  latterFinal?: string;
  latterTextCols?: [string, string]; // 旧様式: 直してほしい点 / 良かった点
  latterTotal: string;
  review: { first: string; second: string; final: string };
  total: string;
  rank: string;
  pay: { old: string; raise: string; step: string; new: string };
};

const T = (f: string) => path.join(process.cwd(), "templates", f);

/** 年俸制・月給制シート改定案(8項目 + 多面評価) */
export const LAYOUT_NEW: SheetLayout = {
  kind: "MULTI_RATER",
  template: T("evaluation_sheet.xlsx"),
  itemRows: [11, 12, 13, 14, 15, 16, 17, 18],
  sumRow: 19,
  compConverted: "Y19",
  latterRows: [23, 24],
  raterCols: ["E", "F", "G", "H", "I"],
  raterAverage: "J23",
  latterFirst: "L23",
  latterSecond: "P23",
  latterFinal: "T23",
  latterTotal: "Z23",
  review: { first: "E26", second: "J26", final: "B26" },
  total: "Y26",
  rank: "S27",
  pay: { old: "V27", raise: "V28", step: "S29", new: "V30" },
};

/** 月給制シート改(7項目 + 総合コメント評価) */
export const LAYOUT_OLD: SheetLayout = {
  kind: "COMMENT",
  template: T("evaluation_sheet_old.xlsx"),
  itemRows: [11, 12, 13, 14, 15, 16, 17],
  sumRow: 18,
  compConverted: "Y18",
  latterRows: [22, 23, 24],
  latterTextCols: ["B", "I"],
  latterTotal: "Y25",
  review: { first: "E27", second: "J27", final: "B27" },
  total: "Y27",
  rank: "S28",
  pay: { old: "V28", raise: "V29", step: "S30", new: "V31" },
};

export const SCORE_COLS = { self: "U", first: "V", second: "W", final: "X" } as const;

export function layoutFor(latterType: "MULTI_RATER" | "COMMENT") {
  return latterType === "COMMENT" ? LAYOUT_OLD : LAYOUT_NEW;
}

/** シートの見出しから様式を見分ける。 */
export function detectLayout(ws: ExcelJS.Worksheet): SheetLayout | null {
  if (text(ws.getCell("B20").value).includes("総合コメント")) return LAYOUT_OLD;
  if (text(ws.getCell("B22").value) === "項目" || text(ws.getCell("E22").value).includes("評価点")) return LAYOUT_NEW;
  return null;
}

/** セルの値を文字列にする(リッチテキスト・数式の結果も扱う)。 */
export function text(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as { richText?: { text: string }[]; result?: unknown; text?: string; formula?: string };
    if (o.richText) return o.richText.map((t) => t.text).join("").trim();
    if ("result" in o) return o.result == null ? "" : String(o.result).trim();
    if (o.text != null) return String(o.text).trim();
    return "";
  }
  return String(v).trim();
}

/** セルの値を数値にする(全角数字・「△」付きも扱う)。空欄は null。 */
export function num(v: ExcelJS.CellValue): number | null {
  const s = text(v)
    .replace(/[０-９．－]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[,，円点号歳名\s]/g, "")
    .replace(/^[△▲]/, "-");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
