import { chromium } from "playwright-core";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";
const OUT = process.env.SHOTS_DIR ?? "e2e-shots";
await import("node:fs").then((fs) => fs.mkdirSync(OUT, { recursive: true }));
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
const log = (...a) => console.log("•", ...a);
let fails = 0;
const check = (cond, msg) => { if (!cond) { fails++; console.log("✗ FAIL:", msg); } else log("OK", msg); };

async function as(name, { mobile = false } = {}) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true } : { viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { fails++; console.log("✗ pageerror", e.message); });
  await page.goto(BASE + "/login");
  const val = await page.$$eval("option", (os, n) => os.find((o) => o.textContent.includes(n))?.value, name);
  await page.selectOption("select[name=userId]", val);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button[type=submit]")]);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  if (page.url().includes("/consent")) {
    await page.check("input[name=agree]");
    await Promise.all([page.waitForURL(BASE + "/"), page.click("button[type=submit]")]);
    await page.waitForLoadState("networkidle");
  }
  return { ctx, page };
}

async function openSheetOf(page, empName) {
  const link = page.locator("tr", { hasText: empName }).locator("a", { hasText: /開く|入力する/ }).first();
  await Promise.all([page.waitForURL(/\/evaluations\//), link.click()]);
}

async function submit(page, label) {
  await Promise.all([page.waitForURL(/moved=1|error=/), page.click(`button:has-text("${label}")`)]);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
  const err = await page.locator(".error").count();
  return err === 0 ? "ok" : await page.locator(".error").innerText();
}

// 1. 本人(加藤 誠): 目標設定 → 自己評価
{
  const { ctx, page } = await as("加藤 誠", { mobile: true });
  await page.screenshot({ path: OUT + "/01_home_mobile.png", fullPage: true });
  const r = await page.goto(BASE + "/employees"); 
  check((await page.content()).includes("人事・経営のみ"), "本人は従業員リストを見られない");
  await page.goto(BASE + "/");
  await openSheetOf(page, "下半期");
  const sheetUrl = page.url();
  const selects = page.locator("select[name^=item_]");
  const n = await selects.count();
  check(n === 8, `コンピテンシー8行(${n})`);
  for (let i = 0; i < n; i++) {
    const opts = await selects.nth(i).locator("option").evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
    await selects.nth(i).selectOption(opts[i * 3]);
    await page.locator("textarea[name^=goal_]").nth(i).fill(`目標${i + 1}: 毎週の朝礼で安全確認の結果を共有する`);
  }
  await Promise.all([page.waitForURL(/saved=1/), page.click("button:has-text('保存する')")]);
  await page.waitForLoadState("networkidle");
  check(await submit(page, "目標を提出する") === "ok", "目標を提出");
  for (let i = 0; i < n; i++) {
    await page.locator("textarea[name^=midSelfComment_]").nth(i).fill("中間: 順調");
    await page.locator("textarea[name^=selfText_]").nth(i).fill("できた");
    await page.locator("input[name^=scoreSelf_]").nth(i).fill(String(6 + (i % 3)));
  }
  await page.locator("textarea[name^=ltext_]").first().fill("社内の安全大会の準備を担当した");
  await Promise.all([page.waitForURL(/saved=1/), page.click("button:has-text('保存する')")]);
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: OUT + "/02_sheet_self_mobile.png", fullPage: true });
  check(await submit(page, "自己評価を提出する") === "ok", "自己評価を提出");
  check(!(await page.content()).includes("昇降給の決定"), "本人には昇降給リンクが出ない");
  const pay = await page.goto(sheetUrl + "/pay");
  check((await page.content()).includes("人事・経営のみ"), "本人は昇降給ページを見られない");
  const exp = await page.request.get(sheetUrl + "/export");
  check(exp.status() === 403, `本人は確定前にExcel出力できない(${exp.status()})`);
  globalThis.sheetUrl = sheetUrl;
  await ctx.close();
}
const sheetUrl = globalThis.sheetUrl;

// 2. 別の社員は加藤さんのシートを見られない
{
  const { ctx, page } = await as("山本 直樹");
  await page.goto(sheetUrl);
  check((await page.content()).includes("見る権限がありません"), "担当外の社員はシートを見られない");
  await ctx.close();
}

// 3. 1次評価者(高橋 次郎)
{
  const { ctx, page } = await as("高橋 次郎");
  await page.goto(sheetUrl);
  const n = await page.locator("input[name^=scoreFirst_]").count();
  check(n === 8, "1次評価の入力欄が出る");
  for (let i = 0; i < n; i++) {
    await page.locator("input[name^=scoreFirst_]").nth(i).fill(String(5 + (i % 4)));
    await page.locator("textarea[name^=firstText_]").nth(i).fill("良い取り組み");
  }
  await page.fill("input[name=latterFirst]", "3");
  await page.fill("textarea[name=firstReview]", "着実に成長している");
  check((await page.locator("#behavior").innerText()).includes("新人判定シート(段階: 一人前)"), "評価シートに段階の行動チェックが出る");
  await page.check("input[name=bc_1_good_0]");
  await page.check("input[name=bc_2_bad_1]");
  // 範囲外の点数はエラー
  await Promise.all([page.waitForURL(/saved=1/), page.click("button:has-text('保存する')")]);
  await page.waitForLoadState("networkidle");
  check((await page.locator("#behavior").innerText()).includes("良い行動 1 件 / 悪い行動 1 件"), "行動チェックを保存できる");
  check(await submit(page, "1次評価を提出する") === "ok", "1次評価を提出");
  // 上司が担当の社員の段階を決める
  await page.goto(BASE + "/levels");
  const lv = await page.locator("main").innerText();
  check(lv.includes("加藤 誠") && !lv.includes("山本 直樹"), "段階の設定画面に担当の社員だけが出る");
  await page.selectOption("select[aria-label='加藤 誠の段階']", "SENIOR");
  await Promise.all([page.waitForURL(/saved=/), page.click("button:has-text('保存する')")]);
  check(await page.waitForSelector("text=1名を変更", { timeout: 10000 }).then(() => true, () => false), "段階を保存できる");
  const r = await page.goto(sheetUrl + "/pay");
  check((await page.content()).includes("人事・経営のみ"), "評価者(人事でない)は給与を見られない");
  await ctx.close();
}

// 4. 多面評価者(佐藤 花子・人事)
{
  const { ctx, page } = await as("佐藤 花子");
  await page.goto(sheetUrl + "#rater");
  await page.fill("input[name=rater_1]", "82");
  await page.fill("input[name=rater_2]", "76");
  await Promise.all([page.waitForURL(/saved=1/), page.click("button:has-text('保存する')")]);
  await page.waitForLoadState("networkidle");
  check((await page.locator("input[name=rater_1]").inputValue()) === "82", "多面評価を保存");
  await ctx.close();
}

// 5. 2次評価者・最終評価者(山田 太郎・経営)
{
  const { ctx, page } = await as("山田 太郎");
  await page.goto(sheetUrl);
  for (let i = 0; i < 8; i++) await page.locator("input[name^=scoreSecond_]").nth(i).fill(String(6 + (i % 3)));
  await page.fill("input[name=latterSecond]", "3");
  await Promise.all([page.waitForURL(/saved=1/), page.click("button:has-text('保存する')")]);
  await page.waitForLoadState("networkidle");
  check(await submit(page, "2次評価を提出する") === "ok", "2次評価を提出");
  const pre = await page.locator("input[name^=scoreFinal_]").first().inputValue();
  check(pre !== "", `最終評価に2次評価が初期値で入る(${pre})`);
  // 未入力のまま確定はできない
  const r0 = await submit(page, "最終評価を確定する");
  log("未入力時の応答:", r0);
  check(r0.includes("未入力"), "後半の最終点が未入力なら確定できない");
  await page.fill("input[name=latterFinal]", "4");
  await page.fill("textarea[name=finalReview]", "次期も期待");
  await Promise.all([page.waitForURL(/saved=1/), page.click("button:has-text('保存する')")]);
  await page.waitForLoadState("networkidle");
  const totalsText = await page.locator(".totals").innerText();
  log("合計表示:", totalsText.replace(/\n/g, " "));
  check(await submit(page, "最終評価を確定する") === "ok", "最終評価を確定");
  await page.screenshot({ path: OUT + "/03_sheet_finalized.png", fullPage: true });
  await ctx.close();
}

// 6. 人事: 昇降給・Excel出力・従業員リスト・進捗
{
  const { ctx, page } = await as("佐藤 花子");
  await page.goto(sheetUrl + "/pay");
  await page.check("input[name=apply]");
  await Promise.all([page.waitForURL(/pay\?/), page.click("button:has-text('決定を保存する')")]);
  await page.waitForLoadState("networkidle");
  const payText = await page.locator("main").innerText();
  log("pay:", payText.slice(0, 400).replace(/\n/g, " "));
  check(payText.includes("保存しました") , "昇降給を保存");
  await page.screenshot({ path: OUT + "/04_pay.png", fullPage: true });
  const exp = await page.request.get(sheetUrl + "/export");
  check(exp.status() === 200, "人事はExcelを出力できる");
  const fs = await import("node:fs");
  fs.writeFileSync(OUT + "/export.xlsx", await exp.body());
  await page.goto(BASE + "/employees?asOf=2026-12-06");
  check((await page.content()).includes("扶養の変化のお知らせ"), "扶養の変化の通知が出る");
  check((await page.locator("main").innerText()).includes("対象外(入社6か月未満)"), "入社6か月未満を対象外と判定");
  await page.screenshot({ path: OUT + "/05_employees.png", fullPage: true });
  await page.goto(BASE + "/periods");
  await page.click("text=令和8年度下半期");
  await page.screenshot({ path: OUT + "/06_period.png", fullPage: true });
  await page.goto(BASE + "/audit");
  check((await page.content()).includes("status:finalize"), "変更履歴に確定が残る");
  check(!(await page.content()).match(/"oldSalary":\s*"?\d/), "変更履歴に金額が残らない");
  const tpl = await page.request.get(BASE + "/employees/import/template");
  check(tpl.status() === 200, "取り込みひな形をダウンロードできる");

  // PDF 出力
  const pdf = await page.request.get(sheetUrl + "/export?format=pdf");
  const pdfBody = await pdf.body();
  check(pdf.status() === 200 && pdfBody.subarray(0, 4).toString() === "%PDF", "人事はPDFを出力できる");
  fs.writeFileSync(OUT + "/export.pdf", pdfBody);

  // 過去の評価シートの取り込み(改定案 = 今出力したExcel、旧様式 = テンプレートに記入したもの)
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile("templates/evaluation_sheet_old.xlsx");
  const ws = wb.getWorksheet("人事評価");
  ws.getCell("F3").value = "高橋 次郎";
  for (let r = 11; r <= 17; r++) { ws.getCell(`C${r}`).value = `項目${r - 10}`; ws.getCell(`V${r}`).value = 7; ws.getCell(`X${r}`).value = 8; }
  ws.getCell("B22").value = "報告を早めに";
  ws.getCell("I22").value = "後輩の指導が丁寧";
  ws.getCell("X22").value = 15;
  ws.getCell("S28").value = "Ａ+";
  await wb.xlsx.writeFile(OUT + "/old_sheet.xlsx");
  const files = [OUT + "/export.xlsx", OUT + "/old_sheet.xlsx"];
  await page.goto(BASE + "/periods/import");
  await page.fill("input[name=fiscalYear]", "2023");
  await page.setInputFiles("input[name=files]", files);
  await page.click("button:has-text('確認する')");
  await page.waitForSelector("text=ファイルを読み込みました");
  check((await page.locator("main").innerText()).includes("登録できるもの2件"), "過去シート2件(改定案・旧様式)を確認できる");
  await page.setInputFiles("input[name=files]", files);
  await page.click("button:has-text('登録する')");
  await page.waitForSelector("text=登録しました");
  const imp = await page.locator("main").innerText();
  log("import:", imp.slice(0, 300).replace(/\n/g, " "));
  check(imp.includes("登録しました: 2件"), "過去シートを登録できる");
  check(await page.inputValue("input[name=fiscalYear]") === "2023", "登録後も年度の入力が残る");
  await page.screenshot({ path: OUT + "/07_past_import.png", fullPage: true });
  await page.click("text=取り込んだ期間を開く");
  await page.waitForLoadState("networkidle");
  check((await page.locator("main").innerText()).includes("令和5年度上半期"), "指定した年度(令和5年度上期)に登録される");
  const oldLink = page.locator("tr", { hasText: "高橋 次郎" }).locator("a").first();
  await Promise.all([page.waitForURL(/\/evaluations\//), oldLink.click()]);
  const oldExp = await page.request.get(page.url() + "/export");
  check(oldExp.status() === 200, "旧様式のシートもExcelで出力できる");
  fs.writeFileSync(OUT + "/old_export.xlsx", await oldExp.body());

  // グラフ
  await page.goto(BASE + "/reports");
  const rep = await page.locator("main").innerText();
  check(rep.includes("評価ランクの分布") && rep.includes("全社の平均点の推移"), "グラフ画面が出る");
  await page.screenshot({ path: OUT + "/08_reports.png", fullPage: true });
  await page.goto(BASE + "/employees");
  await Promise.all([page.waitForURL(/\/employees\/.+/), page.locator("a", { hasText: "加藤 誠" }).first().click()]);
  await page.waitForLoadState("networkidle");
  check((await page.locator("main").innerText()).includes("合計点(最終)の推移"), "社員ごとの点数の推移が出る");
  await page.locator("figure.chart").last().screenshot({ path: OUT + "/09_employee_trend.png" });
  await page.goto(BASE + "/employees");
  await Promise.all([page.waitForURL(/\/employees\/.+/), page.locator("a", { hasText: "井上 拓海" }).first().click()]);
  await page.waitForLoadState("networkidle");
  const lic = await page.locator("main").innerText();
  check(lic.includes("普通免許なしのため表の額から10,000円減額") && !lic.includes("現給与と一致しません"), "普通免許なしの人は給料表の額から1万円減額して表示");
  await page.goto(BASE + "/employees");
  await Promise.all([page.waitForURL(/\/employees\/.+/), page.locator("a", { hasText: "鈴木 一郎" }).first().click()]);
  await page.waitForLoadState("networkidle");
  await page.check("input[name=noLicense]");
  await Promise.all([page.waitForURL(/error=/), page.click("button:has-text('保存する')")]);
  const blocked = await page.waitForSelector("text=普通免許がない人は年俸の等級", { timeout: 10000 }).then(() => true, () => false);
  check(blocked, "普通免許なしの人を年俸の等級にはできない");
  // 月給 → 年俸の等級への移行(上役の承認 または 国家資格2級以上)
  await page.goto(BASE + "/employees");
  await Promise.all([page.waitForURL(/\/employees\/.+/), page.locator("a", { hasText: "小林 大輔" }).first().click()]);
  await page.waitForLoadState("networkidle");
  const annualVal = await page.$$eval("select[name=salaryGradeId] optgroup", (gs) => {
    const g = gs.find((x) => x.label.startsWith("施工班"));
    return [...g.querySelectorAll("option")].find((o) => o.textContent.startsWith("施工班 11等級"))?.value;
  });
  await page.selectOption("select[name=salaryGradeId]", annualVal);
  await Promise.all([page.waitForURL(/error=/), page.click("button:has-text('保存する')")]);
  const needBasis = await page.waitForSelector("text=上役の承認(承認者の名前)か国家資格", { timeout: 10000 }).then(() => true, () => false);
  check(needBasis, "承認も国家資格もなければ年俸の等級へ移行できない");
  await page.waitForLoadState("networkidle");
  await page.selectOption("select[name=salaryGradeId]", annualVal);
  await page.check("input[name=nationalQual2]");
  await page.fill("input[name=currentStep]", "0");
  await Promise.all([page.waitForURL(/saved=1/), page.click("button:has-text('保存する')")]);
  check(page.url().includes("saved=1"), "国家資格(2級以上)があれば年俸の等級へ移行できる");
  await ctx.close();
}
await browser.close();
console.log(fails ? `\n${fails}件の失敗` : "\nすべて成功");
process.exit(fails ? 1 : 0);
