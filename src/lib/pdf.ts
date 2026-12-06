// Excel を LibreOffice(サーバーに導入が必要)で PDF に変換する。様式の印刷設定(A3横)がそのまま使われる。
import { execFile } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const SOFFICE = process.env.SOFFICE_PATH || "soffice";

export async function xlsxToPdf(xlsx: Buffer): Promise<Buffer> {
  const dir = await mkdtemp(path.join(tmpdir(), "hr-pdf-"));
  try {
    const src = path.join(dir, "sheet.xlsx");
    await writeFile(src, xlsx);
    await new Promise<void>((resolve, reject) => {
      execFile(
        SOFFICE,
        ["--headless", "--norestore", `-env:UserInstallation=file://${dir}/profile`, "--convert-to", "pdf", "--outdir", dir, src],
        { timeout: 60_000 },
        (err) => (err ? reject(new Error("PDFに変換できませんでした(LibreOffice が必要です)")) : resolve()),
      );
    });
    return await readFile(path.join(dir, "sheet.pdf"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
