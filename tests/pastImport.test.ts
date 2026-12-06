import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { readPastSheet, normalizeRank } from "@/lib/pastImport";
import { LAYOUT_NEW, LAYOUT_OLD, detectLayout, num } from "@/lib/sheetLayout";

async function load(file: string) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  return wb.getWorksheet("人事評価")!;
}

describe("過去の評価シートの読み取り", () => {
  it("改定案の様式を見分けて読む", async () => {
    const ws = await load(LAYOUT_NEW.template);
    expect(detectLayout(ws)?.kind).toBe("MULTI_RATER");
    ws.getCell("F3").value = "試験 太郎";
    ws.getCell("H6").value = "35歳";
    LAYOUT_NEW.itemRows.forEach((r, i) => {
      ws.getCell(`C${r}`).value = `項目${i + 1}`;
      ws.getCell(`V${r}`).value = 6;
      ws.getCell(`X${r}`).value = 7;
    });
    ws.getCell("E23").value = 80;
    ws.getCell("F23").value = 70;
    ws.getCell("G24").value = 90;
    ws.getCell("L23").value = 3;
    ws.getCell("T23").value = "４";
    ws.getCell("S27").value = "Ａ＋";
    ws.getCell("S29").value = "△2";
    ws.getCell("V27").value = 250000;
    const s = readPastSheet(ws);
    expect(s.name).toBe("試験 太郎");
    expect(s.header.age).toBe(35);
    expect(s.items).toHaveLength(8);
    expect(s.items[0]).toMatchObject({ itemName: "項目1", scoreFirst: 6, scoreFinal: 7 });
    expect(s.raterScores).toEqual([80, 70, 90]);
    expect(s.latter).toMatchObject({ first: 3, final: 4 });
    expect(s.rank).toBe("A+");
    expect(s.pay).toMatchObject({ old: 250000, step: -2 });
  });

  it("月給制シート改(旧様式)を見分けて読む", async () => {
    const ws = await load(LAYOUT_OLD.template);
    expect(detectLayout(ws)?.kind).toBe("COMMENT");
    ws.getCell("F3").value = "試験 花子";
    LAYOUT_OLD.itemRows.forEach((r) => ws.getCell(`X${r}`).value = 8);
    ws.getCell("B22").value = "報告を早く";
    ws.getCell("I23").value = "段取りが良い";
    ws.getCell("X22").value = 10;
    ws.getCell("X23").value = 6;
    const s = readPastSheet(ws);
    expect(s.kind).toBe("COMMENT");
    expect(s.items).toHaveLength(7);
    expect(s.items[6].scoreFinal).toBe(8);
    expect(s.latter).toMatchObject({ final: 16, bad: "報告を早く", good: "段取りが良い" });
  });

  it("様式でないシートはエラー", () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("人事評価");
    expect(() => readPastSheet(ws)).toThrow();
  });

  it("数値と表記の正規化", () => {
    expect(num("１２,０００円")).toBe(12000);
    expect(num("▲4")).toBe(-4);
    expect(num("")).toBeNull();
    expect(normalizeRank("ｓ＋")).toBe("S+");
  });
});
