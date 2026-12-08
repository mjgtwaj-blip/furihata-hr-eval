import Link from "next/link";
import { checklistFor, normalizeChecks, countChecks } from "@/lib/behavior";
import type { CareerLevel } from "@prisma/client";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireConsentedUser } from "@/lib/consent";
import { accessFor, computeTotals, editable, transitions, STATUS_LABEL, type EvalHeader } from "@/lib/evaluation";
import { raterAveragePoints, rankFor } from "@/lib/calc";
import { getRankRules } from "@/lib/settings";
import { fiscalYearLabel, halfLabel, toWareki } from "@/lib/dates";
import { saveEvaluation, changeStatus } from "./actions";

export const dynamic = "force-dynamic";

type SP = Promise<{ saved?: string; moved?: string; error?: string }>;

export default async function EvaluationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  const u = await requireConsentedUser();
  const ev = await prisma.evaluation.findUnique({
    where: { id },
    include: {
      period: true,
      itemSet: { include: { categories: { orderBy: { order: "asc" }, include: { items: { orderBy: { order: "asc" } } } } } },
      items: { orderBy: { order: "asc" } },
      latterItems: { orderBy: { order: "asc" } },
      raterScores: { include: { rater: { select: { name: true } } } },
      events: { orderBy: { at: "desc" } },
    },
  });
  if (!ev) notFound();
  const a = await accessFor(u, ev);
  if (!a.canView) return <p className="error">この評価シートを見る権限がありません。</p>;

  const h = ev.header as unknown as EvalHeader;
  const set = ev.itemSet;
  const ed = editable(a, ev.status);
  const tr = transitions(a, ev.status, !!ev.secondEvaluatorId);
  const rules = await getRankRules();
  const totals = computeTotals(ev, set);
  const isMulti = set.latterType === "MULTI_RATER";
  const raterOnly = a.isRater && !a.isSelf && !a.isFirst && !a.isSecond && !a.isFinal && !a.isHR && !a.isExec;
  const seeOthers = a.canSeeEvaluatorScores;
  const behaviorItems = checklistFor((ev.header as unknown as EvalHeader).careerLevelCode as CareerLevel | undefined);
  const bc = normalizeChecks(behaviorItems, ev.behaviorChecks);
  const bcCount = countChecks(bc);
  const anyEdit = ed.selectItems || ed.goal || ed.mid || ed.self || ed.first || ed.second || ed.final || ed.rater || ed.behavior;
  const save = saveEvaluation.bind(null, ev.id);
  const move = changeStatus.bind(null, ev.id);
  const myRater = u.employeeId ? ev.raterScores.filter((r) => r.raterId === u.employeeId) : [];
  const periodLabel = `${fiscalYearLabel(ev.period.fiscalYear)} ${halfLabel(ev.period.half)}`;

  return (
    <>
      <p className="muted">
        <Link href="/">ホーム</Link>
        {(a.isHR || a.isExec) && (
          <>
            {" "}/ <Link href={`/periods/${ev.periodId}`}>{periodLabel}の進捗</Link>
          </>
        )}
      </p>
      <h1>
        人事評価シート {periodLabel} <span className={`badge ${ev.status}`}>{STATUS_LABEL[ev.status]}</span>
      </h1>
      {sp.saved && <p className="ok">保存しました。</p>}
      {sp.moved && <p className="ok">提出・状況の変更を記録しました。</p>}
      {sp.error && <p className="error">{sp.error}</p>}

      <div className="card">
        <dl className="kv">
          <dt>氏名</dt><dd>{h.name}({h.code})</dd>
          <dt>職種</dt><dd>{h.jobType}</dd>
          <dt>所属</dt><dd>{h.department}</dd>
          {!raterOnly && (<>
            <dt>等級</dt><dd>{h.grade}({h.paySystem})</dd>
            <dt>年齢</dt><dd>{h.age}歳(評価期間末日 {toWareki(h.asOf)} 時点)</dd>
            <dt>勤続年数</dt><dd>{h.tenure}</dd>
            <dt>1次評価者</dt><dd>{h.firstEvaluator || "-"}</dd>
            <dt>2次評価者</dt><dd>{h.secondEvaluator || "-"}</dd>
            <dt>最終評価者</dt><dd>{h.finalEvaluator || "-"}</dd>
          </>)}
          <dt>評価期間</dt><dd>{toWareki(ev.period.startDate)}〜{toWareki(ev.period.endDate)}</dd>
          <dt>審査期間</dt><dd>{ev.period.reviewStart ? `${toWareki(ev.period.reviewStart)}〜${toWareki(ev.period.reviewEnd)}` : "-"}</dd>
          <dt>様式</dt><dd>{set.name}</dd>
          {h.careerLevel && <><dt>新人判定の段階</dt><dd>{h.careerLevel}</dd></>}
        </dl>
        {!raterOnly && (
          <p style={{ marginBottom: 0 }}>
            {(seeOthers || ev.status === "FINALIZED") && <>
                <a className="btn secondary" href={`/evaluations/${ev.id}/export`}>Excelで出力(現行様式)</a>{" "}
                <a className="btn secondary" href={`/evaluations/${ev.id}/export?format=pdf`}>PDFで出力</a>
              </>}{" "}
            {a.canSeePay && <Link className="btn secondary" href={`/evaluations/${ev.id}/pay`}>昇降給の決定</Link>}
          </p>
        )}
      </div>

      <form action={save}>
        {!raterOnly && (
          <>
            <h2>コンピテンシー(行動目標) {set.compMax}点満点換算</h2>
            <p className="muted">
              1項目 {set.perItemMax}点満点 × {set.compItemCount}項目。
              {ed.selectItems && " 一覧から項目を選び、目標設定項目を書いてください。"}
            </p>
            {ev.items.map((row) => (
              <div className="item-card" key={row.id}>
                <div className="head">
                  {row.order}. {row.categoryName ? `${row.categoryName} / ` : ""}{row.itemName ?? "(未選択)"}
                </div>
                {row.itemDetail && <div className="muted">{row.itemDetail}</div>}
                {ed.selectItems && (
                  <>
                    <label>評価項目</label>
                    <select name={`item_${row.id}`} defaultValue={row.itemId ?? ""}>
                      <option value="">(選択してください)</option>
                      {set.categories.map((c) => (
                        <optgroup key={c.id} label={c.name}>
                          {c.items.map((it) => (
                            <option key={it.id} value={it.id}>
                              {it.no}.{it.name} - {it.detail}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </>
                )}
                <Field label="目標設定項目" name={`goal_${row.id}`} value={row.goal} edit={ed.goal} />
                <div className="grid2">
                  <Field label="中間点" name={`midPoint_${row.id}`} value={row.midPoint} edit={ed.mid} />
                  <Field label="中間自己コメント" name={`midSelfComment_${row.id}`} value={row.midSelfComment} edit={ed.mid} />
                  <Field label="自己評価" name={`selfText_${row.id}`} value={row.selfText} edit={ed.self} />
                  {isMulti && <Field label="目標達成に対しての行動" name={`actionForGoal_${row.id}`} value={row.actionForGoal} edit={ed.self} />}
                  {seeOthers && <Field label="1次評価" name={`firstText_${row.id}`} value={row.firstText} edit={ed.first} />}
                </div>
                <div className="score-row">
                  <Score label="自己" name={`scoreSelf_${row.id}`} value={row.scoreSelf} edit={ed.self} max={set.perItemMax} show />
                  <Score label="1次" name={`scoreFirst_${row.id}`} value={row.scoreFirst} edit={ed.first} max={set.perItemMax} show={seeOthers} />
                  <Score label="2次" name={`scoreSecond_${row.id}`} value={row.scoreSecond} edit={ed.second} max={set.perItemMax} show={seeOthers} />
                  <Score label="最終" name={`scoreFinal_${row.id}`} value={row.scoreFinal} edit={ed.final} max={set.perItemMax} show={seeOthers} />
                </div>
              </div>
            ))}

            <h2>{isMulti ? "評価(多面評価+各評価者)" : "総合コメント評価"} {set.latterMax}点満点換算</h2>
            {isMulti ? (
              <p className="muted">各評価者は数値ではなく評価内容・コメント等を評価基準とします。多面評価者の評価点の平均を最大8点に換算し、1次・2次・最終評価(各1〜4点)を加えます。</p>
            ) : (
              <p className="muted">直してほしい点は、次の半期の行動目標に設定してください。</p>
            )}
            {ev.latterItems.map((li) => (
              <div className="item-card" key={li.id}>
                <div className="head">{li.label}</div>
                <div className="grid2">
                  <Field label={isMulti ? "本人の記入" : "内容"} name={`ltext_${li.id}`} value={li.text} edit={ed.self} />
                  {seeOthers && <Field label="1次評価" name={`lfirst_${li.id}`} value={li.firstComment} edit={ed.first} />}
                  {seeOthers && <Field label="2次評価" name={`lsecond_${li.id}`} value={li.secondComment} edit={ed.second} />}
                  {seeOthers && <Field label="最終評価" name={`lfinal_${li.id}`} value={li.finalComment} edit={ed.final} />}
                </div>
              </div>
            ))}
            <div className="score-row">
              {!isMulti && <Score label="自己" name="latterSelf" value={ev.latterSelf} edit={ed.self} max={set.latterMax} min={0} show />}
              <Score label="1次" name="latterFirst" value={ev.latterFirst} edit={ed.first} max={isMulti ? 4 : set.latterMax} min={isMulti ? 1 : 0} show={seeOthers} />
              <Score label="2次" name="latterSecond" value={ev.latterSecond} edit={ed.second} max={isMulti ? 4 : set.latterMax} min={isMulti ? 1 : 0} show={seeOthers} />
              <Score label="最終" name="latterFinal" value={ev.latterFinal} edit={ed.final} max={isMulti ? 4 : set.latterMax} min={isMulti ? 1 : 0} show={seeOthers} />
              {isMulti && seeOthers && (
                <div>
                  <label>多面評価の平均</label>
                  <div>
                    {totals.raterAverage ?? "-"}点 → {raterAveragePoints(ev.raterScores.map((r) => r.score)).points}点
                    <span className="muted">({new Set(ev.raterScores.map((r) => r.raterId)).size}人)</span>
                  </div>
                </div>
              )}
            </div>

            {seeOthers && (
              <>
                <h2>評価者総評</h2>
                <div className="grid2">
                  <Field label="1次評価者総評" name="firstReview" value={ev.firstReview} edit={ed.first} />
                  <Field label="2次評価者総評" name="secondReview" value={ev.secondReview} edit={ed.second} />
                  <Field label="最終評価者総評" name="finalReview" value={ev.finalReview} edit={ed.final} />
                </div>
                {ed.final && (
                  <>
                    <label>評価ランク(空欄なら合計点から自動判定:{rankFor(totals.total.final, rules)?.rank ?? "-"})</label>
                    <select name="finalRank" defaultValue={ev.finalRank ?? ""} style={{ maxWidth: 200 }}>
                      <option value="">自動判定に従う</option>
                      {rules.map((r) => (
                        <option key={r.rank} value={r.rank}>{r.rank}</option>
                      ))}
                    </select>
                  </>
                )}
              </>
            )}
          </>
        )}

        {!raterOnly && seeOthers && behaviorItems.length > 0 && (
          <div className="card" id="behavior" style={{ marginTop: 16 }}>
            <h2 style={{ marginTop: 0 }}>新人判定シート(段階: {h.careerLevel})</h2>
            <p className="muted">当てはまる行動にチェックします。給与・点数には反映しません。良い行動 {bcCount.good} 件 / 悪い行動 {bcCount.bad} 件</p>
            {ed.behavior && <input type="hidden" name="bc_present" value="1" />}
            {behaviorItems.map((it) => (
              <div key={it.no} style={{ marginBottom: 10 }}>
                <strong>№{it.no} {it.name}</strong>
                <div className="grid2">
                  <div>
                    <div className="muted">良い行動</div>
                    {it.good.map((t, i) => (
                      <label key={i} style={{ display: "flex", gap: 6, color: "inherit", alignItems: "flex-start" }}>
                        <input type="checkbox" name={`bc_${it.no}_good_${i}`} defaultChecked={bc[String(it.no)]?.good[i]} disabled={!ed.behavior} /> {t}
                      </label>
                    ))}
                  </div>
                  <div>
                    <div className="muted">悪い行動</div>
                    {it.bad.map((t, i) => (
                      <label key={i} style={{ display: "flex", gap: 6, color: "inherit", alignItems: "flex-start" }}>
                        <input type="checkbox" name={`bc_${it.no}_bad_${i}`} defaultChecked={bc[String(it.no)]?.bad[i]} disabled={!ed.behavior} /> {t}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {ed.rater && u.employeeId !== ev.employeeId && isMulti && (
          <div className="card" id="rater" style={{ marginTop: 16 }}>
            <h2 style={{ marginTop: 0 }}>多面評価(あなたの入力)</h2>
            <p className="muted">0〜100点で入力してください。他の評価者の点数は表示されません。</p>
            {ev.latterItems.map((li) => {
              const mine = myRater.find((r) => r.latterOrder === li.order);
              return (
                <div className="row" key={li.id}>
                  <div style={{ flex: "0 0 220px" }}>{li.label}</div>
                  <div style={{ flex: "0 0 120px" }}>
                    <input type="number" name={`rater_${li.order}`} min={0} max={100} defaultValue={mine?.score ?? ""} />
                  </div>
                  <div>
                    <input type="text" name={`raterComment_${li.order}`} placeholder="コメント(任意)" defaultValue={mine?.comment ?? ""} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {anyEdit && (
          <p>
            <button type="submit">保存する</button> <span className="muted">保存しても提出にはなりません。</span>
          </p>
        )}
      </form>

      {!raterOnly && (
        <div className="totals">
          <span>小計(コンピテンシー) 自己 {totals.comp.self}{seeOthers && ` / 1次 ${totals.comp.first} / 2次 ${totals.comp.second} / 最終 ${totals.comp.final}`}</span>
          {seeOthers && <span>後半 最終 {totals.latter.final}</span>}
          <span>合計 自己 {totals.total.self}{seeOthers && ` / 最終 ${totals.total.final}`}</span>
          {seeOthers && <span>評価ランク {ev.finalRank ?? ev.autoRank ?? "-"}{ev.finalRank && ev.finalRank !== ev.autoRank ? `(自動判定 ${ev.autoRank})` : ""}</span>}
        </div>
      )}

      {tr.length > 0 && (
        <div className="card" style={{ marginTop: 16 }}>
          <h2 style={{ marginTop: 0 }}>提出・差し戻し</h2>
          <p className="muted">先に「保存する」を押してから提出してください。</p>
          <form action={move}>
            <label>コメント(差し戻しの場合は必須)</label>
            <textarea name="comment" />
            <p className="row" style={{ justifyContent: "flex-start" }}>
              {tr.map((t) => (
                <button key={t.action} name="action" value={t.action} className={t.danger ? "danger" : ""} style={{ flex: "0 0 auto" }}>
                  {t.label}
                </button>
              ))}
            </p>
          </form>
        </div>
      )}

      {!raterOnly && ev.events.length > 0 && (
        <>
          <h2>経過</h2>
          <ul className="muted">
            {ev.events.map((e) => (
              <li key={e.id}>
                {e.at.toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })} {STATUS_LABEL[e.fromStatus]} → {STATUS_LABEL[e.toStatus]}
                {e.comment ? `「${e.comment}」` : ""}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function Field({ label, name, value, edit }: { label: string; name: string; value: string | null; edit: boolean }) {
  return (
    <div>
      <label>{label}</label>
      {edit ? <textarea name={name} defaultValue={value ?? ""} /> : <div style={{ whiteSpace: "pre-wrap" }}>{value || <span className="muted">-</span>}</div>}
    </div>
  );
}

function Score({ label, name, value, edit, max, min = 1, show }: { label: string; name: string; value: number | null; edit: boolean; max: number; min?: number; show: boolean }) {
  if (!show) return null;
  return (
    <div>
      <label>{label}</label>
      {edit ? (
        <input type="number" name={name} min={min} max={max} defaultValue={value ?? ""} inputMode="numeric" />
      ) : (
        <div style={{ minWidth: 48 }}>{value ?? "-"}</div>
      )}
    </div>
  );
}
