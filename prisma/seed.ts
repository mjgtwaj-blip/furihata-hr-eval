// ダミーデータ(架空の社員15名)を投入する。実在の人物・給与とは関係ありません。
import { PrismaClient, type EvalStatus, type Role } from "@prisma/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { encrypt } from "../src/lib/crypto";
import { DEFAULT_RANK_RULES } from "../src/lib/calc";
import { DEFAULT_AUTO_RULES } from "../src/lib/employeeAuto";
import { generateEvaluations, recalc } from "../src/lib/evaluation";

const prisma = new PrismaClient();

type Cat = { code: string; name: string; items: { no: string; name: string; detail: string }[] };
const competencies: Cat[] = JSON.parse(readFileSync(path.join(__dirname, "competencies.json"), "utf8"));

// 決まった並びの疑似乱数(毎回同じダミーデータにする)
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
const between = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));

async function main() {
  // 既存データを消す(子から順に)
  await prisma.$transaction([
    prisma.auditLog.deleteMany(),
    prisma.consent.deleteMany(),
    prisma.statusEvent.deleteMany(),
    prisma.payDecision.deleteMany(),
    prisma.multiRaterScore.deleteMany(),
    prisma.latterItem.deleteMany(),
    prisma.evaluationItem.deleteMany(),
    prisma.evaluation.deleteMany(),
    prisma.periodRater.deleteMany(),
    prisma.period.deleteMany(),
    prisma.item.deleteMany(),
    prisma.itemCategory.deleteMany(),
    prisma.itemSet.deleteMany(),
    prisma.rankRule.deleteMany(),
    prisma.setting.deleteMany(),
    prisma.salaryGrade.deleteMany(),
    prisma.salaryTable.deleteMany(),
    prisma.user.deleteMany(),
    prisma.salary.deleteMany(),
    prisma.dependent.deleteMany(),
    prisma.employee.updateMany({ data: { firstEvaluatorId: null, secondEvaluatorId: null, finalEvaluatorId: null } }),
  ]);
  await prisma.employee.deleteMany();
  await prisma.grade.deleteMany();
  await prisma.paySystem.deleteMany();
  await prisma.jobType.deleteMany();
  await prisma.department.deleteMany();

  // マスタ
  const depts = await Promise.all(
    ["本社", "土木部", "建設部", "情報化施工部", "営業部", "総務部"].map((name, order) => prisma.department.create({ data: { name, order } })),
  );
  const dept = (n: string) => depts.find((d) => d.name === n)!;
  const jobs = await Promise.all(
    [
      ["経営", "会社全体の経営"],
      ["土木(現場施工管理)", "道路・河川などの土木工事の施工管理"],
      ["建設(現場作業)", "建設現場での作業・職長"],
      ["営業", "官公庁・民間への営業、見積、顧客対応"],
      ["事務", "総務・経理・人事などの事務"],
    ].map(([name, description]) => prisma.jobType.create({ data: { name, description } })),
  );
  const job = (n: string) => jobs.find((j) => j.name.startsWith(n))!;
  const ps = {
    ANNUAL: await prisma.paySystem.create({ data: { code: "ANNUAL", name: "年俸制", payUnit: "年", order: 1 } }),
    MONTHLY: await prisma.paySystem.create({ data: { code: "MONTHLY", name: "月給制", payUnit: "月", order: 2 } }),
    DAILY: await prisma.paySystem.create({ data: { code: "DAILY", name: "日当制", payUnit: "日", order: 3, active: false } }),
    TRAINEE: await prisma.paySystem.create({ data: { code: "TRAINEE", name: "技能実習生用", payUnit: "月", order: 4 } }),
  };
  await Promise.all(
    [1, 2, 3, 4, 5, 6].map((n) =>
      prisma.grade.create({ data: { code: String(n), name: `${n}等級`, order: n } }),
    ),
  );

  // 評価項目の版(現行様式2点)
  const createSet = async (data: {
    name: string;
    effectiveFrom: string;
    status: "ACTIVE" | "RETIRED";
    compItemCount: number;
    latterType: "COMMENT" | "MULTI_RATER";
    latterLabels: string[];
  }) =>
    prisma.itemSet.create({
      data: {
        ...data,
        effectiveFrom: new Date(data.effectiveFrom),
        categories: {
          create: competencies.map((c, ci) => ({
            code: c.code,
            name: c.name,
            order: ci,
            items: { create: c.items.map((it, ii) => ({ no: it.no, name: it.name, detail: it.detail, order: ii })) },
          })),
        },
      },
    });
  await createSet({
    name: "月給制シート改(旧様式)",
    effectiveFrom: "2023-10-01",
    status: "RETIRED",
    compItemCount: 7,
    latterType: "COMMENT",
    latterLabels: ["直してほしい点", "良かった点"],
  });
  await createSet({
    name: "年俸制・月給制シート改定案",
    effectiveFrom: "2025-10-01",
    status: "ACTIVE",
    compItemCount: 8,
    latterType: "MULTI_RATER",
    latterLabels: ["情報処理（技術・能力）", "会社（現場以外の動き）"],
  });

  await prisma.rankRule.createMany({ data: DEFAULT_RANK_RULES.map((r, i) => ({ ...r, order: i })) });
  await prisma.setting.create({ data: { key: "autoRules", value: DEFAULT_AUTO_RULES } });

  // 社員(架空)
  // 給料表(給与改定案から取り込んだ金額表)
  type TableJson = { name: string; scope: string; effectiveFrom: string; status: "ACTIVE" | "RETIRED"; note: string | null; noLicenseDeduction?: number | null; sheet: string; grades: { label: string; payUnit: string; steps: number[] }[] };
  const tableJson: TableJson[] = JSON.parse(readFileSync(path.join(__dirname, "salary-tables.json"), "utf8"));
  const sgrade: Record<string, { id: string; steps: number[] }> = {};
  for (const t of tableJson) {
    const created = await prisma.salaryTable.create({
      data: {
        name: t.name, scope: t.scope, effectiveFrom: new Date(t.effectiveFrom), status: t.status, note: t.note, noLicenseDeduction: t.noLicenseDeduction ?? null, sourceSheet: t.sheet,
        grades: { create: t.grades.map((g, i) => ({ label: g.label, order: i, payUnit: g.payUnit, steps: g.steps })) },
      },
      include: { grades: true },
    });
    if (t.status === "ACTIVE") for (const g of created.grades) sgrade[`${t.scope}/${g.label}`] = { id: g.id, steps: g.steps };
  }

  // 社員(架空)。給与は給料表の等級・号数どおりのダミー
  type P = { code: string; name: string; birth: string; hire: string; rehire?: string; dept: string; job: string; table?: string; gl?: string; step?: number; salary?: number; noLicense?: boolean; level?: "NEWCOMER" | "REGULAR" | "SENIOR"; ps: keyof typeof ps; roles?: Role[]; deps?: [string, string][] };
  const people: P[] = [
    { code: "0001", name: "山田 太郎", birth: "1962-05-10", hire: "1988-04-01", dept: "本社", job: "経営", salary: 9000000, ps: "ANNUAL", roles: ["EMPLOYEE", "EXEC"] },
    { code: "0002", name: "佐藤 花子", birth: "1978-11-22", hire: "2005-04-01", dept: "総務部", job: "事務", table: "事務", gl: "18等級", step: 12, ps: "MONTHLY", roles: ["EMPLOYEE", "HR"], deps: [["長女", "2010-12-20"], ["長男", "2014-03-03"]] },
    { code: "0003", name: "鈴木 一郎", birth: "1970-02-14", hire: "1995-04-01", dept: "土木部", job: "土木", table: "施工班", gl: "15等級", step: 6, ps: "ANNUAL", deps: [["配偶者", "1972-06-01"], ["長男", "2003-08-15"]] },
    { code: "0004", name: "高橋 次郎", birth: "1975-07-01", hire: "2000-04-01", dept: "建設部", job: "建設", table: "施工班", gl: "10等級", step: 15, ps: "MONTHLY", deps: [["配偶者", "1977-01-10"]] },
    { code: "0005", name: "田中 三郎", birth: "1980-09-30", hire: "2003-04-01", dept: "営業部", job: "営業", table: "営業", gl: "9等級", step: 8, ps: "ANNUAL", deps: [["配偶者", "1982-02-02"], ["次男", "2007-01-05"]] },
    { code: "0006", name: "伊藤 美咲", birth: "1990-04-12", hire: "2013-04-01", dept: "土木部", job: "土木", table: "施工班", gl: "6等級", step: 10, ps: "MONTHLY" },
    { code: "0007", name: "渡辺 健", birth: "1988-12-03", hire: "2011-04-01", dept: "情報化施工部", job: "土木", table: "情報化施工部", gl: "7等級", step: 12, ps: "MONTHLY", deps: [["配偶者", "1990-03-03"], ["長女", "2019-05-05"]] },
    { code: "0008", name: "中村 翔", birth: "1995-06-18", hire: "2018-04-01", dept: "土木部", job: "土木", table: "施工班", gl: "3等級", step: 6, ps: "MONTHLY" },
    { code: "0009", name: "小林 大輔", birth: "1985-01-25", hire: "2009-10-01", dept: "建設部", job: "建設", table: "施工班", gl: "8等級", step: 19, ps: "MONTHLY", deps: [["長男", "2008-12-28"]] },
    { code: "0010", name: "加藤 誠", birth: "1998-08-08", hire: "2021-04-01", dept: "建設部", job: "建設", table: "施工班", gl: "2等級", step: 5, ps: "MONTHLY" },
    { code: "0011", name: "吉田 彩", birth: "1993-10-10", hire: "2016-04-01", dept: "営業部", job: "営業", table: "営業", gl: "5等級", step: 6, ps: "ANNUAL" },
    { code: "0012", name: "山本 直樹", birth: "1999-03-21", hire: "2022-04-01", dept: "営業部", job: "営業", table: "営業", gl: "1等級", step: 2, ps: "ANNUAL" },
    { code: "0013", name: "松本 由美", birth: "1987-05-05", hire: "2012-04-01", rehire: "2024-04-01", dept: "総務部", job: "事務", table: "事務", gl: "6等級", step: 4, ps: "MONTHLY", deps: [["長男", "2016-07-07"]] },
    { code: "0014", name: "グエン ヴァン アン", birth: "2001-02-11", hire: "2024-07-01", dept: "建設部", job: "建設", table: "施工班", gl: "準1等級", step: 2, ps: "TRAINEE" },
    { code: "0015", name: "井上 拓海", birth: "2003-04-01", hire: "2026-10-01", dept: "土木部", job: "土木", table: "施工班", gl: "準2等級", step: 0, ps: "MONTHLY", noLicense: true },
  ];
  const sg = (p: P) => {
    if (!p.table) return null;
    const g = sgrade[`${p.table}/${p.gl}`];
    if (!g) throw new Error(`給料表に ${p.table}/${p.gl} がありません`);
    return g;
  };
  // 新人判定の段階(架空): 入社3年未満は新人、役職者(評価者)は親方・GM以上、それ以外は一人前
  const bosses = ["0001", "0002", "0003", "0004", "0005"];
  const levelFor = (p: P): "NEWCOMER" | "REGULAR" | "SENIOR" =>
    bosses.includes(p.code) ? "SENIOR" : new Date(p.hire) >= new Date("2023-10-01") ? "NEWCOMER" : "REGULAR";
  const emp: Record<string, string> = {};
  for (const p of people) {
    const e = await prisma.employee.create({
      data: {
        code: p.code,
        anonId: `E-${Math.random().toString(36).slice(2, 6).toUpperCase()}${p.code}`,
        name: p.name,
        birthDate: encrypt(p.birth),
        hireDate: new Date(p.hire),
        rehireDate: p.rehire ? new Date(p.rehire) : null,
        departmentId: dept(p.dept).id,
        jobTypeId: job(p.job).id,
        salaryGradeId: sg(p)?.id ?? null,
        paySystemId: ps[p.ps].id,
        currentStep: p.step ?? null,
        noLicense: p.noLicense ?? false,
        careerLevel: p.level ?? levelFor(p),
        careerLevelSetBy: "初期データ",
        careerLevelSetAt: new Date(),
        dependents: {
          create: (p.deps ?? []).map(([relation, birth]) => ({
            relation,
            birthDate: encrypt(birth),
            incomeOk: true,
            healthInsDependent: true,
            familyAllowance: relation !== "配偶者",
          })),
        },
        salaries: { create: { effectiveFrom: new Date("2026-04-01"), amount: encrypt(String(sg(p) ? sg(p)!.steps[p.step!] - (p.noLicense && p.table === "施工班" ? 10000 : 0) : p.salary)), step: p.step ?? null } },
      },
    });
    emp[p.code] = e.id;
    await prisma.user.create({
      data: {
        email: `user${p.code}@example.com`,
        displayName: p.name,
        roles: p.roles ?? ["EMPLOYEE"],
        employeeId: e.id,
      },
    });
  }
  await prisma.user.create({ data: { email: "admin@example.com", displayName: "システム管理(保守担当)", roles: ["ADMIN"] } });

  // 評価者の割り当て(1次・2次・最終)
  const boss: Record<string, [string, string]> = {
    "土木部": ["0003", "0001"],
    "建設部": ["0004", "0001"],
    "情報化施工部": ["0003", "0001"],
    "営業部": ["0005", "0001"],
    "総務部": ["0002", "0001"],
  };
  for (const p of people) {
    if (p.code === "0001") continue;
    let first: string, second: string;
    if (["0002", "0003", "0004", "0005"].includes(p.code)) {
      first = "0001";
      second = "0001";
    } else {
      [first, second] = boss[p.dept];
    }
    await prisma.employee.update({
      where: { id: emp[p.code] },
      data: {
        firstEvaluatorId: emp[first],
        secondEvaluatorId: second === first ? null : emp[second],
        finalEvaluatorId: emp["0001"],
      },
    });
  }

  // 評価期間: 令和8年度上期(確定済み)と下期(進行中)
  const p1 = await prisma.period.create({
    data: { fiscalYear: 2026, half: "FIRST", startDate: new Date("2026-04-01"), endDate: new Date("2026-09-30"), reviewStart: new Date("2026-10-01"), reviewEnd: new Date("2026-10-31"), closed: true },
  });
  const p2 = await prisma.period.create({
    data: { fiscalYear: 2026, half: "SECOND", startDate: new Date("2026-10-01"), endDate: new Date("2027-03-31"), reviewStart: new Date("2027-04-01"), reviewEnd: new Date("2027-04-30") },
  });
  for (const p of [p1, p2]) {
    await prisma.periodRater.createMany({ data: ["0002", "0003", "0004", "0005"].map((c) => ({ periodId: p.id, employeeId: emp[c] })) });
  }

  for (const period of [p1, p2]) {
    await generateEvaluations(period.id);
  }

  // 点数のダミー入力
  const admin = await prisma.user.findFirstOrThrow({ where: { roles: { has: "ADMIN" } } });
  const sets = await prisma.itemSet.findMany({ include: { categories: { include: { items: true } } } });
  const all = await prisma.evaluation.findMany({ include: { items: true, latterItems: true } });
  const targetStatus: EvalStatus[] = ["NOT_STARTED", "GOAL_SET", "SELF_DONE", "FIRST_DONE", "SECOND_DONE", "FINALIZED"];
  let k = 0;
  for (const ev of all) {
    const set = sets.find((s) => s.id === ev.itemSetId)!;
    const pool = set.categories.filter((c) => c.code !== "H" || ev.employeeId === emp["0003"]).flatMap((c) => c.items.map((it) => ({ it, c })));
    let status: EvalStatus = ev.periodId === p1.id ? "FINALIZED" : targetStatus[k++ % targetStatus.length];
    if (ev.periodId === p2.id && ev.employeeId === emp["0010"]) status = "NOT_STARTED"; // 動作確認の手順で使う人は未着手から
    if (status === "FIRST_DONE" && !ev.secondEvaluatorId) status = "SECOND_DONE"; // 2次評価者がいない人
    const lvl = STATUS_INDEX(status);
    const base = between(5, 8);
    const used = new Set<string>();
    for (const row of ev.items) {
      let choice = pick(pool);
      while (used.has(choice.it.id)) choice = pick(pool);
      used.add(choice.it.id);
      const s = Math.min(10, Math.max(3, base + between(-2, 2)));
      await prisma.evaluationItem.update({
        where: { id: row.id },
        data: {
          itemId: lvl >= 0 ? choice.it.id : null,
          categoryName: choice.c.name,
          itemName: choice.it.name,
          itemDetail: choice.it.detail,
          goal: `${choice.it.name}を意識し、毎月の工程会議で具体的な行動を1つ以上報告する`,
          midPoint: lvl >= 1 ? "計画どおり進行中" : null,
          midSelfComment: lvl >= 1 ? "前半は現場の繁忙で報告が遅れがちだった。後半で挽回する。" : null,
          selfText: lvl >= 2 ? "目標に沿って取り組めた。報告のタイミングは改善の余地がある。" : null,
          scoreSelf: lvl >= 2 ? Math.min(10, s + 1) : null,
          firstText: lvl >= 3 ? "行動は定着してきた。次期は後輩への展開を期待する。" : null,
          scoreFirst: lvl >= 3 ? s : null,
          scoreSecond: lvl >= 4 && ev.secondEvaluatorId ? s : null,
          scoreFinal: lvl >= 5 ? s : null,
          actionForGoal: lvl >= 2 ? "週1回、作業前の段取り確認を自分から声がけした" : null,
        },
      });
    }
    await prisma.evaluation.update({
      where: { id: ev.id },
      data: {
        status,
        latterFirst: lvl >= 3 ? between(2, 4) : null,
        latterSecond: lvl >= 4 && ev.secondEvaluatorId ? between(2, 4) : null,
        latterFinal: lvl >= 5 ? between(2, 4) : null,
        firstReview: lvl >= 3 ? "安定して業務を遂行している。周囲への発信を増やすとさらに良い。" : null,
        secondReview: lvl >= 4 && ev.secondEvaluatorId ? "1次評価に同意。" : null,
        finalReview: lvl >= 5 ? "次期も期待している。" : null,
        finalizedAt: lvl >= 5 ? new Date() : null,
        finalizedByUserId: lvl >= 5 ? admin.id : null,
      },
    });
    for (const li of ev.latterItems) {
      await prisma.latterItem.update({
        where: { id: li.id },
        data: { text: lvl >= 2 ? "現場以外でも安全大会の準備を手伝った。" : null, firstComment: lvl >= 3 ? "社内行事への協力が良かった。" : null },
      });
    }
    if (lvl >= 3) {
      for (const rc of ["0002", "0003", "0004", "0005"]) {
        if (emp[rc] === ev.employeeId) continue;
        for (const order of [1, 2]) {
          await prisma.multiRaterScore.create({ data: { evaluationId: ev.id, raterId: emp[rc], latterOrder: order, score: between(55, 95) } });
        }
      }
    }
    await recalc(ev.id);
  }

  console.log(`ダミーデータを投入しました: 社員${people.length}名、評価シート${all.length}件`);
}

function STATUS_INDEX(s: EvalStatus) {
  return ["NOT_STARTED", "GOAL_SET", "SELF_DONE", "FIRST_DONE", "SECOND_DONE", "FINALIZED"].indexOf(s);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
