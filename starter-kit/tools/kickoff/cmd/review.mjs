// review start / dispatch / submit：產品經理的三道關（開工前質問、工單質問、完成複查）和美術檢查（設計契約 §9.6、§9.7）。
import fs from "node:fs";
import path from "node:path";
import { P, say, ok, warn, die, block, exists, readText, writeText, readJson, writeJson, parseArgs, need, loadConfig, needSchema, needRoot, windowName, now, nowSec, computerName, rel, hashFile, hashText, sealChainAppend, sealChainBroken, splitList, parseTime, noComments, mdTables, punctKey } from "../lib/core.mjs";
import { allDispatches } from "../lib/todo.mjs";
import { listOrders, realStatus, AFTER_PROPOSED, findApproval, findOrder, saveOrder, appendToSection, isUi, isManual, uiReviewer, REVIEW_DIR, readEvidence, currentEvidence, addEvidence, addStatus, lastOf, hasDispatch, reviewPassed, nextStep, scopeHash, scopeSrc, scopeTests, strayChanges, GATE_NAMES } from "../lib/orders.mjs";
import { checkQuestioning, projectPlaceExists, checkFunctional, checkCoverage, checkDoneReview, checkUiReview, readMethodChoices, methodCards, METHODS } from "../lib/records.mjs";
import { actor, footer, footerOrder, packDir } from "../lib/windows.mjs";
import { SPEC_FILE } from "./spec.mjs";

const TPL = (name) => path.join(needRoot(), "tools", "kickoff", "templates", name);
const PLAN_ROOT = () => P("doc", "data", "reviews", "plan");
const FILES = { plan: ["質問紀錄.md"], order: ["質問紀錄.md"], ui: ["美術檢查.md"], done: ["功能驗證紀錄.md", "方法涵蓋表.md", "完成複查.md"] };
const PHASE = { plan: "review-plan", order: "review-order", ui: "review-ui", done: "review-done" };
const RESULTS = { plan: ["pass", "changes"], order: ["pass", "changes"], ui: ["pass", "defects"], done: ["pass", "defects"] };
const USAGE = '用法：kh review start <plan|WO-NNNN> --kind plan|order|ui|done --window <id>\n     kh review start plan --kind plan --new --reason "<為什麼要另開一份>" --window product-manager\n     kh review dispatch <plan|WO-NNNN> --methods <編號，編號…> --window product-manager\n     kh review submit <plan|WO-NNNN> --kind plan|order|ui|done --result pass|changes|defects --independence subagent|window|self [--spec-file <這一輪審的檔>（只有 plan）] [--release-candidate（只有 plan，跟 --spec-file 一起用：這一輪審的是發布候選）] --window <id>';

export function listPlans() {
  if (!exists(PLAN_ROOT())) return [];
  return fs.readdirSync(PLAN_ROOT()).filter((d) => /^PLAN-\d{3}$/.test(d)).sort();
}
export const planDir = (id) => path.join(PLAN_ROOT(), id);
export const planLog = (id) => readJson(path.join(planDir(id), "review.json"), []) || [];
const lastPlanReview = (id) => [...planLog(id)].reverse().find((e) => e.phase === "review-plan") || null;
const planRounds = (id) => planLog(id).filter((e) => e.phase === "review-plan").length;
/** 根目錄 PROGRAM_SPEC.md 的內容雜湊；還沒有規格回 ""（不是「空字串的雜湊」） */
const publishedHash = () => (exists(SPEC_FILE()) ? hashText(readText(SPEC_FILE()) || "") : "");
/** 某一輪審的是不是根目錄發布的那一份：新紀錄看 matchesPublished；舊紀錄沒有這個欄位，用當時記的規格雜湊判斷 */
/** 印「再交一輪確認發布版」的地方都接這一句 */
export const CONFIRM_ROUND_NOTE = "這一輪除了確認發布版跟審過的那一份一樣，前幾輪沒審過的（迴圈判定、通用開發法、feature 文件、第一批工單、完成路線）要照十個面向審完";
/**
 * 兩種正式做法的附件（產品經理驗證包 10-開工前質問.md §18；工單質問照 11-工單質問.md §4 最後）。
 * 開工前質問放 doc/data/reviews/plan/PLAN-NNN/、工單質問放 doc/data/reviews/WO-NNNN/；N 是第幾輪（阿拉伯數字）。
 */
/** 提前做的確認發布版那一輪（--release-candidate：審的是發布候選）：附件照確認發布版那一輪查；交 pass 之後印這一句 */
export const CANDIDATE_WHY = "這一輪審的是發布候選（提前做的確認發布版那一輪）";
export const CANDIDATE_NEXT = "這一輪審的是發布候選：規劃師照這一份發布、kh spec verify 通過之後，發布的那一份跟這一輪審的一字不差（雜湊一樣），就不用再交一輪確認發布版，總控可以給使用者確認、做版本定位；差一個字也照舊在同一份 PLAN 再交一輪確認發布版";
export const ATTACH_NAMES = (n) => [`規則對照-第${n}輪.md`, `人工檢查走查-第${n}輪.md`];
export const ATTACH_RE = /(?:^|\/)(?:規則對照|人工檢查走查)-第\d+輪\.md$/;
/**
 * 附件看結構，不猜空不空。
 * 規則對照：要有一張表，表頭完全等於 §18.1 的五欄（驗證包 §18.1 第 4 步和例子表是同一行；只收這一種），至少一列每一格都有字。
 * 人工檢查走查：要有一張表，表頭完全等於 §18.2 的五欄，至少一列每一格都有字；開工前質問審規格草稿那一輪（審的不是根目錄發布的那一份），
 * 自己一行一字不差寫 ATTACH_DRAFT_ONLY 那一句也收。
 * 表頭比對時中文標點半形全形、反引號不算差別；「有字」= 至少一個文字或數字（只有「—」「-」、空白不算）。
 * HTML 註解裡的表、程式碼區塊（三個反引號或 ~~~ 包起來的）裡的表都不算。
 */
/** 拿掉程式碼區塊（三個反引號或 ~~~ 開頭的那一行到下一個同樣開頭的那一行）；沒有收尾的，後面全部當成程式碼區塊 */
export function noFences(text) {
  const out = [];
  let inFence = false;
  for (const l of String(text ?? "").split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(l)) {
      inFence = !inFence;
      continue;
    }
    if (!inFence) out.push(l);
  }
  return out.join("\n");
}
export const ATTACH_RULE_HEADERS = [["規則", "檔", "行號", "那一行的原文", "跟來源一樣嗎"]];
export const ATTACH_WALK_HEADER = ["步驟", "做完之後該是什麼", "規格怎麼說（行號）", "feature `spec.md` 怎麼說（行號）", "結果"];
export const ATTACH_DRAFT_ONLY = "這一輪只審規格草稿；第一批工單還沒做，人工檢查走查留到確認發布版那一輪做";
const headKey = (s) => punctKey(String(s ?? "").replace(/`/g, ""));
const sameHead = (h, want) => h.length === want.length && want.every((w, i) => headKey(h[i]) === headKey(w));
const hasWords = (c) => /[\p{L}\p{N}]/u.test(String(c ?? ""));
const headText = (want) => `| ${want.join(" | ")} |`;
/**
 * 人工檢查走查有沒有自己一行的 ATTACH_DRAFT_ONLY：先拿掉程式碼區塊，再看每一行（去掉前後空白和開頭的清單符號
 * 「- 」「* 」「+ 」「1. 」之後）是不是完全等於那一句；夾在別的句子裡、後面多一個句號、寫在程式碼區塊裡都不算。
 */
export const hasDraftOnlyLine = (body) => noFences(body).split(/\r?\n/).some((l) => l.trim().replace(/^(?:[-*+]|\d+[.)])\s+/, "").trim() === ATTACH_DRAFT_ONLY);
/**
 * 一個附件的內容合不合格式：合格回 ""，不合格回缺的是哪一樣（kind：plan / order；which：rule / walk）。
 * draftOk：這一輪審的不是根目錄發布的那一份（開工前質問審規格草稿那一輪，matchesPublished 是 false）才是 true；
 * 只有 draftOk 的開工前質問收 ATTACH_DRAFT_ONLY 那一句。確認發布版那一輪、工單質問一定要有合格的表。
 */
export function attachmentProblem(text, which, kind, { draftOk = false, noDraftWhy = "" } = {}) {
  const body = noComments(String(text ?? ""));
  const wants = which === "rule" ? ATTACH_RULE_HEADERS : [ATTACH_WALK_HEADER];
  const where = which === "rule" ? "§18.1" : "§18.2";
  const tables = mdTables(noFences(body)).filter((tb) => wants.some((w) => sameHead(tb.header, w)));
  if (tables.some((tb) => tb.rows.some((r) => tb.header.every((_, i) => hasWords(r[i]))))) return "";
  const walkPlan = which === "walk" && kind === "plan";
  if (walkPlan && draftOk && hasDraftOnlyLine(body)) return "";
  if (walkPlan && !draftOk && hasDraftOnlyLine(body)) return `${noDraftWhy || "這一輪審的就是根目錄發布的那一份（確認發布版那一輪）"}，不收「${ATTACH_DRAFT_ONLY}」那一句：要寫一張表頭是「${headText(ATTACH_WALK_HEADER)}」的表，照每一張工單的人工檢查步驟走一遍（驗證包 10-開工前質問.md §18.2、§18.3）`;
  const draft = walkPlan && draftOk ? `；這一輪審的是規格草稿（不是根目錄發布的那一份），還沒有工單可以走時，改寫這一句（一字不差、自己一行，前後不加別的字）：「${ATTACH_DRAFT_ONLY}」` : "";
  if (!tables.length) return `沒有表頭是「${headText(wants[0])}」的表（欄名、欄數要跟驗證包 10-開工前質問.md ${where} 一樣；寫在程式碼區塊、HTML 註解裡的表不算）${draft}`;
  return `表頭對了，但沒有一列每一格都有字（有一格空著、或只有「—」「-」，那一列就不算；格式在驗證包 10-開工前質問.md ${where}）${draft}`;
}
/**
 * 這一輪的兩個附件：合格的回 files（路徑和雜湊，記進那一輪的紀錄），不見了、格式不對、跟交過的一模一樣的回 problems。
 * before：整個專案交過的附件 [{ path, hash, round, where（PLAN-NNN 或 WO-NNNN） }]（projectAttachments）；
 * self：這一份紀錄是哪一份（PLAN-NNN 或 WO-NNNN），用來分「同一份前幾輪的」和「別份的」兩種訊息。
 */
export function reviewAttachments(dirRel, n, kind = "plan", before = [], { draftOk = false, noDraftWhy = "", self = "" } = {}) {
  const files = [];
  const problems = [];
  ATTACH_NAMES(n).forEach((f, i) => {
    const r = `${dirRel}/${f}`;
    const abs = P(...r.split("/"));
    const t = exists(abs) && !fs.statSync(abs).isDirectory() ? readText(abs) : null;
    if (t == null) return problems.push(`${r}（不見了）`);
    const bad = attachmentProblem(t, i === 0 ? "rule" : "walk", kind, { draftOk, noDraftWhy });
    if (bad) return problems.push(`${r}（${bad}）`);
    const hash = hashFile(abs);
    const same = before.find((b) => b.hash === hash && (!b.where || b.where === self)) || before.find((b) => b.hash === hash);
    if (same && (!same.where || same.where === self)) return problems.push(`${r}（跟第 ${same.round || "?"} 輪交過的 ${same.path} 一模一樣：每一輪要重做，不能拿前幾輪的附件）`);
    if (same) return problems.push(`${r}（跟 ${same.where} 第 ${same.round || "?"} 輪交過的 ${same.path} 一模一樣：每一輪要重做，作廢重審、別的質問也一樣，不能拿整個專案交過的附件）`);
    files.push({ path: r, hash });
  });
  return { files, problems };
}
/** 一份紀錄交過的附件：開工前質問看 review.json 的每一輪，工單質問看 evidence.json 的每一次工單質問（where：這一份是哪一份） */
export const attachmentsBefore = (entries, where = "") => entries.flatMap((e, i) => (e.files || []).filter((x) => ATTACH_RE.test(x.path || "")).map((x) => ({ ...x, round: e.round || i + 1, where })));
/**
 * 整個專案交過的附件：所有 PLAN 的每一輪（doc/data/reviews/plan/PLAN-NNN/review.json），
 * 加上所有工單的每一次工單質問（doc/data/test-evidence/WO-NNNN/evidence.json，退回之前的也算）。
 */
export function projectAttachments() {
  const out = [];
  for (const id of listPlans()) out.push(...attachmentsBefore(planLog(id).filter((e) => e.phase === "review-plan"), id));
  const ev = P("doc", "data", "test-evidence");
  if (exists(ev))
    for (const d of fs.readdirSync(ev).sort()) {
      if (!fs.statSync(path.join(ev, d)).isDirectory()) continue;
      out.push(...attachmentsBefore(readEvidence(d).filter((e) => e.phase === "review-order"), d));
    }
  return out;
}
/**
 * 整個專案交過的質問紀錄（所有 PLAN 的每一輪、所有工單的每一次工單質問記下的「質問紀錄.md」的雜湊）。
 * 這一輪交的質問紀錄跟其中任何一份一樣 → 擋（跟附件同一條規矩）。
 */
export function projectRecords() {
  const out = [];
  const pick = (entries, where) => entries.forEach((e, i) => (e.files || []).filter((x) => /(?:^|\/)質問紀錄\.md$/.test(x.path || "")).forEach((x) => out.push({ ...x, round: e.round || i + 1, where })));
  for (const id of listPlans()) pick(planLog(id).filter((e) => e.phase === "review-plan"), id);
  const ev = P("doc", "data", "test-evidence");
  if (exists(ev))
    for (const d of fs.readdirSync(ev).sort()) {
      if (!fs.statSync(path.join(ev, d)).isDirectory()) continue;
      pick(readEvidence(d).filter((e) => e.phase === "review-order"), d);
    }
  return out;
}
/** 這一輪的質問紀錄跟交過的一模一樣：回訊息；沒有回 "" */
export function recordCopyProblem(absFile, relFile) {
  const h = hashFile(absFile);
  const same = projectRecords().find((x) => x.hash === h);
  return same ? `${relFile} 跟 ${same.where} 第 ${same.round || "?"} 輪交過的 ${same.path} 一模一樣：每一輪的質問紀錄要照這一輪重寫（至少加這一輪的「### 第 N 輪」），作廢重審也要從頭寫，不能拿交過的質問紀錄` : "";
}
const ATTACH_HOW = "做法在產品經理驗證包 10-開工前質問.md §18（doc/skills/product-manager/驗證包/10-開工前質問.md）";
function needAttachments(dirRel, n, kind, before, { draftOk = false, noDraftWhy = "", self = "" } = {}) {
  const a = reviewAttachments(dirRel, n, kind, before, { draftOk, noDraftWhy, self });
  if (a.problems.length)
    block(
      `第 ${n} 輪的兩個附件還沒齊、或格式不對（兩種正式做法：同一條規則逐處對照、照人工檢查步驟走一遍）：\n  - ${a.problems.join("\n  - ")}`,
      kind === "plan"
        ? `照做法把兩份寫好、存成上面的檔名，再交一次（不管結論是通過還是要修改都要交；每一輪都要重做，不能拿整個專案交過的附件）。${draftOk ? `這一輪審的是規格草稿（不是根目錄發布的那一份），人工檢查走查那一份也要交；還沒有工單可以走時，自己一行寫明「${ATTACH_DRAFT_ONLY}」（一字不差）。` : `${noDraftWhy || "這一輪審的就是根目錄發布的那一份（確認發布版那一輪）"}：人工檢查走查要照 §18.2 寫表、照每一張工單走一遍（§18.3），不收「只審規格草稿」那一句。`}${ATTACH_HOW}`
        : `照做法把兩份寫好、存成上面的檔名，再交一次（不管結論是通過還是要修改都要交；每一輪都要重做，不能拿整個專案交過的附件）。工單質問的範圍是這一張工單，寫在 11-工單質問.md §4 最後；工單沒有人工檢查的步驟時，人工檢查走查照 §18.2 第 1 步寫那一列（五格都要有字，例子在那一步）。${ATTACH_HOW}`,
    );
  return a.files;
}
/**
 * 交了之後被改過、不見了的附件怎麼修（兩步；kh check C19 和版本定位前提 7 共用這一個常數）
 */
export const ATTACH_FIX_STEPS = [
  "① 把附件還原成交出去時的內容（例：git checkout <當時的提交> -- <路徑>）；要補充或更正的，寫進下一輪的新附件",
  "② 還原不了：這一份質問紀錄不能再當依據，照下面作廢重審——開工前質問：kh review start plan --kind plan --new --reason \"<哪一輪的附件還原不了>\" --window product-manager，開新的一份從頭審；工單質問：工單退回 draft（kh order set WO-NNNN --status draft --window control）、重新送 proposed、重新交工單質問",
];
const roundMatchesPublished = (e) => (typeof e.matchesPublished === "boolean" ? e.matchesPublished : !!e.specHash && e.specHash !== hashText(""));
/** 版本定位的第 7 個前提：最新那一份 PLAN 的最後一輪通過、審的是根目錄發布的那一份、通過之後規格和質問紀錄都沒再變 */
export function planReviewProblems() {
  const plans = listPlans();
  if (!plans.length) return ["還沒有開工前質問（doc/data/reviews/plan/ 是空的）：產品經理 kh review start plan --kind plan --window product-manager"];
  const id = plans[plans.length - 1];
  if (sealChainBroken(planLog(id)) >= 0) return [`doc/data/reviews/plan/${id}/review.json 跟指令留的封條對不上（被手改過）`];
  const last = lastPlanReview(id);
  if (!last) return [`${id} 的質問紀錄還沒交（kh review submit ${id} --kind plan --result pass|changes --independence subagent|window|self --window product-manager）`];
  if (last.result !== "pass") return [`${id} 最後一輪（第 ${last.round || "?"} 輪）的結論是「要修改」：規劃師改好之後，產品經理再質問一次，直到通過`];
  const p = [];
  // 最新那一輪的附件或質問紀錄被改過 → 修法跟 C19 一樣是兩步（ATTACH_FIX_STEPS；質問紀錄照附件一樣修）
  const changed = (last.files || []).filter((f) => hashFile(P(f.path)) !== f.hash);
  for (const f of changed) p.push(`${f.path} 在質問通過之後被改過（質問紀錄和附件交了之後不改）`);
  if (changed.length) p.push(`交了之後被改過的質問紀錄和附件，照這兩步修：${ATTACH_FIX_STEPS.join(" ")}`);
  // 提前做的確認發布版那一輪：那一輪帶了 --release-candidate（紀錄有封條，事後加不上去），而且它審的那一份跟現在根目錄發布的一字不差 → 算數
  const pub = publishedHash();
  const candidate = last.releaseCandidate === true;
  if (candidate && !!last.reviewedHash && !!pub && last.reviewedHash === pub) return p;
  if (candidate && !roundMatchesPublished(last)) {
    p.push(pub ? `${id} 最後一輪（第 ${last.round || "?"} 輪）審的發布候選（${last.reviewedFile || "?"}）跟根目錄發布的那一份不一樣（差一個字也算）：照舊在同一份 PLAN 再交一輪確認發布版（kh review submit ${id} --kind plan …），那一輪通過才能版本定位。${CONFIRM_ROUND_NOTE}` : `${id} 最後一輪（第 ${last.round || "?"} 輪）審的是發布候選（${last.reviewedFile || "?"}），根目錄還沒有 PROGRAM_SPEC.md：規劃師照那一份發布（內容一字不差）、kh spec verify 通過之後再版本定位`);
    return p;
  }
  if (!roundMatchesPublished(last)) p.push(`${id} 最後一輪（第 ${last.round || "?"} 輪）審的不是根目錄發布的那一份（${last.specHash ? `審的是 ${last.reviewedFile || "別的檔"}，雜湊跟當時根目錄的不一樣` : "交的時候根目錄還沒有 PROGRAM_SPEC.md"}）：規劃師發布之後，要在同一份 PLAN 再交一輪確認發布版（kh review submit ${id} --kind plan …），那一輪通過才能版本定位。${CONFIRM_ROUND_NOTE}`);
  else if (last.specHash !== publishedHash()) p.push(`${id} 通過的是舊版的規格：PROGRAM_SPEC.md 之後改過了（或不見了），要再質問一輪`);
  return p;
}
/** 開工前質問正式運作時要有的派工紀錄：派給產品經理、派的時間在這一份質問上一輪交出之後（第一輪：在全部 PLAN 最後一輪之後），開著或已經關了都算 */
function planDispatchFound(id) {
  const rounds = listPlans().flatMap((p) => planLog(p).filter((e) => e.phase === "review-plan").map((e) => ({ plan: p, ms: e.atMs || parseTime(e.at) || 0 })));
  const mine = rounds.filter((r) => r.plan === id);
  const since = (mine.length ? mine : rounds).reduce((a, r) => Math.max(a, r.ms), 0);
  return allDispatches().filter((x) => x.rec.to === "product-manager" && (x.rec.atMs || parseTime(x.rec.at) || 0) > since);
}
/** 批准表（docs/REQUEST_LOG.md）有沒有這一列：質問紀錄「接受風險」引用的 APPROVED-NNN 要找得到 */
const approvalExists = (id) => !!findApproval(id, "").row;
/** manual: true 的工單：最後一次驗收通過那一筆有沒有人工檢查通過的紀錄、紀錄檔還在而且沒被改過；沒問題回 ""（kh review submit --kind done、kh check C19 用） */
export function manualPassProblem(o) {
  const v = lastOf(currentEvidence(readEvidence(o.id)), "verify", true);
  if (!v) return "還沒有驗收通過的紀錄";
  if (!v.manualPass?.path) return `最後一次驗收通過（${v.at}）沒有人工檢查通過的紀錄（驗收時沒有帶 --manual-pass）`;
  if (!exists(P(...v.manualPass.path.split("/")))) return `人工檢查的紀錄檔不見了：${v.manualPass.path}`;
  if (hashFile(P(...v.manualPass.path.split("/"))) !== v.manualPass.hash) return `人工檢查的紀錄檔 ${v.manualPass.path} 在驗收記下之後被改過`;
  return "";
}
/** 一張工單某一關的紀錄現在還完不完整（kh check C19 用）；回問題清單 */
export function recordProblems(cfg, o, kind, { result = "pass", independence = null } = {}) {
  const dir = REVIEW_DIR(o.id);
  const read = (f) => readText(path.join(dir, f));
  const p = [];
  for (const f of FILES[kind]) if (read(f) == null) p.push(`少了 doc/data/reviews/${o.id}/${f}`);
  if (p.length) return p;
  const tag = (f, list) => list.map((m) => `${f}:${m}`);
  if (kind === "order") p.push(...tag("質問紀錄", checkQuestioning(read("質問紀錄.md"), { result, independence, approvalExists, placeExists: projectPlaceExists(needRoot()) })));
  if (kind === "ui") p.push(...tag("美術檢查", checkUiReview(read("美術檢查.md"), { result, independence })));
  if (kind === "done") {
    const must = readMethodChoices(readText(P("docs", "DEV_METHOD.md")) || "").mustDo;
    p.push(...tag("功能驗證紀錄", checkFunctional(read("功能驗證紀錄.md"), { result })));
    p.push(...tag("方法涵蓋表", checkCoverage(read("方法涵蓋表.md"), { result, mustDo: must, approvalExists: (id) => !!findApproval(id, "").row }).problems));
    p.push(...tag("完成複查", checkDoneReview(read("完成複查.md"), { ui: isUi(o), result, independence })));
  }
  return p;
}

function target(cfg, name, kind) {
  if (!kind || !FILES[kind]) die("--kind 只能是 plan / order / ui / done", 2);
  const isPlan = /^plan$/i.test(name || "") || /^PLAN-\d{3}$/i.test(name || "");
  if (isPlan !== (kind === "plan")) die("開工前質問：kh review … plan --kind plan；工單的三種：kh review … WO-NNNN --kind order|ui|done", 2);
  if (isPlan) return { plan: true, name: /^plan$/i.test(name) ? null : name.toUpperCase() };
  const o = findOrder(name);
  if (!o) die(`找不到工單 ${name || "（沒給編號）"}（kh order list 看有哪些）`, 2);
  return { plan: false, o };
}
/** 這一關該由誰做 */
const reviewerOf = (t, kind) => (kind === "ui" ? uiReviewer(t.o) : "product-manager");
function needState(cfg, o, kind) {
  const st = o.data.status;
  if (kind === "order" && st !== "proposed") block(`工單質問是在 proposed 的時候做；${o.id} 現在是 ${st}。`, nextStep(cfg, o));
  if (kind !== "order" && st !== "verified") block(`${kind === "ui" ? "美術檢查" : "完成複查"}是在 verified 的時候做；${o.id} 現在是 ${st}。`, nextStep(cfg, o));
  if (kind === "ui" && !isUi(o)) block(`${o.id} 不是介面工單（ui: false），不用美術檢查。`, nextStep(cfg, o));
}

export async function review(argv) {
  const [sub, ...rest] = argv;
  const { flags, pos } = parseArgs(rest);
  const cfg = loadConfig();
  needSchema(cfg);
  if (sub === "start") return start(cfg, flags, pos);
  if (sub === "dispatch") return dispatchMethods(cfg, flags, pos);
  if (sub === "submit") return submit(cfg, flags, pos);
  die(USAGE, 2);
}

function start(cfg, flags, pos) {
  const kind = need(flags, "kind", "plan / order / ui / done");
  if (flags["release-candidate"] !== undefined) die("--release-candidate 只用在交開工前質問的時候（kh review submit plan --kind plan … --spec-file <發布候選> --release-candidate），start 不用帶", 2);
  const t = target(cfg, pos[0], kind);
  // 會把「是誰做的」寫進紀錄：任何階段都要 --window（開工前質問也一樣）
  const win = actor(cfg, flags, { roles: [reviewerOf(t, kind)], what: `${kind === "ui" ? "美術檢查（檢查的人不能是這張工單的 lead）" : "質問和複查"}` });
  let dir;
  let map;
  if (t.plan) {
    const plans = listPlans();
    const latest = plans[plans.length - 1] || null;
    const fresh = () => `PLAN-${String(plans.map((p) => +p.slice(5)).reduce((a, b) => Math.max(a, b), 0) + 1).padStart(3, "0")}`;
    let id;
    if (flags.new !== undefined) {
      // 另開一份要明講為什麼（例：版本定位之後重新規劃）；理由記進新那一份的 review.json
      if (flags.new !== true) die(`--new 後面不接值；理由寫在 --reason，例：kh review start plan --kind plan --new --reason "<為什麼要另開一份>" --window ${win}`, 2);
      const reason = need(flags, "reason", "為什麼要另開一份新的開工前質問（例：版本定位之後重新規劃）");
      if (t.name) die("--new 是另開一份新的，不要再寫 PLAN-NNN（用 kh review start plan --kind plan --new --reason \"…\"）", 2);
      id = fresh();
      const list = planLog(id);
      sealChainAppend(list, { computer: computerName(), at: nowSec(), atMs: Date.now(), phase: "plan-new", window: win, reason, after: latest || "" });
      writeJson(path.join(planDir(id), "review.json"), list);
      ok(`另開一份 ${id}${latest ? `（上一份是 ${latest}）` : ""}，理由：${reason}`);
    } else if (flags.reason !== undefined) die("--reason 只跟 --new 一起用（另開一份新的開工前質問時寫理由）", 2);
    else if (t.name) {
      // 寫了編號：只能接著最新那一份（版本定位只認最新那一份）；還沒有的要用 --new 另開
      if (!plans.includes(t.name)) block(`還沒有 ${t.name}。`, latest ? `接著最新那一份：kh review start plan --kind plan --window ${win}（會接 ${latest}）；真的要另開一份：kh review start plan --kind plan --new --reason "<為什麼>" --window ${win}` : `kh review start plan --kind plan --window ${win}（會開 PLAN-001）`);
      if (t.name !== latest) block(`${t.name} 不是最新的那一份（最新的是 ${latest}）：版本定位只認最新那一份，舊的不能再接著交。`, `kh review start plan --kind plan --window ${win}（接著 ${latest}）`);
      id = t.name;
    } else id = latest || "PLAN-001";
    if (latest && id === latest && flags.new === undefined) say(`接著 ${id}，下一輪是第 ${planRounds(id) + 1} 輪（同一份 PLAN 一直接著交，不管上一輪是不是通過；要另開一份才用 --new --reason "…"）`);
    dir = planDir(id);
    map = { "{{ID}}": id, "{{TITLE}}": "開工前質問", "{{TARGET}}": `${id}（開工前質問）` };
    t.name = id;
  } else {
    if (flags.new !== undefined || flags.reason !== undefined) die("--new / --reason 只用在開工前質問（kh review start plan --kind plan --new --reason \"…\"）", 2);
    needState(cfg, t.o, kind);
    dir = REVIEW_DIR(t.o.id);
    map = { "{{ID}}": t.o.id, "{{TITLE}}": t.o.data.title, "{{TARGET}}": `${t.o.id} ${t.o.data.title}` };
  }
  for (const f of FILES[kind]) {
    const dst = path.join(dir, f);
    if (exists(dst)) {
      say(`  ${rel(dst)} 已經有了，沒有覆蓋（上一輪的紀錄接著改：把處理掉的問題改狀態${f === "質問紀錄.md" ? "；「規劃師的回覆和改了哪裡」每題填「處理」；「還沒解決的」「結論」兩節各加一段「### 第 N 輪」寫這一輪的，舊輪的留著不要覆蓋" : "、把結論改成這一輪的"}）`);
      continue;
    }
    const tpl = readText(TPL(f));
    if (tpl == null) block(`找不到範本 tools/kickoff/templates/${f}。`, "從開工包把 tools/kickoff/templates/ 複製回來", 1);
    writeText(dst, Object.entries(map).reduce((s, [k, v]) => s.split(k).join(v), tpl));
    ok(`產生 ${rel(dst)}`);
  }
  const what = {
    plan: "質問清單（至少一列；真的沒有題就只寫一列、編號寫「沒有題」，並寫明看過哪些地方）、涵蓋的面向（十列都要寫）、結論（通過 / 要修改）、質問的方式。要問哪些面向看驗證包的「開工前質問」。",
    order: "質問清單（至少一列；真的沒有題就只寫一列、編號寫「沒有題」，並寫明看過哪些地方）、涵蓋的面向（十列都要寫）、結論、質問的方式。要問什麼看驗證包的「工單質問」。",
    ui: "檢查的範圍四欄、十四個面向每一列的結論和看了什麼、缺陷表、結果（pass / defects）、檢查的方式。每個面向怎麼看在美術包。",
    done: "功能驗證紀錄七節每個欄位；方法涵蓋表四十二列每列的狀態；完成複查的內部缺陷、美術缺陷、優化建議、結論。不適用的寫「不適用：原因」。",
  }[kind];
  say(`要填：${what}`);
  say("節的名稱和欄位名稱不要改（指令照它們檢查）。只提問題和證據，不動手改別人的東西。");
  const name = t.plan ? "plan" : t.o.id;
  const attachNote = kind === "plan" || kind === "order" ? `；這一輪的兩個附件（規則對照-第N輪.md、人工檢查走查-第N輪.md）放在紀錄旁邊、跟紀錄一起交，做法在產品經理驗證包 10-開工前質問.md §18${kind === "order" ? "（工單質問的範圍寫在 11-工單質問.md §4 最後）" : ""}` : "";
  const next = `${windowName(cfg, reviewerOf(t, kind))}填完之後：kh review submit ${name} --kind ${kind} --result ${RESULTS[kind].join("|")} --independence subagent|window|self --window ${reviewerOf(t, kind)}${attachNote}`;
  if (win) footer(cfg, win, t.plan ? `${t.name} 的質問紀錄已經產生` : `${t.o.id} 現在是 ${t.o.data.status}`, next);
  else say(`下一步：${next}`);
  return 0;
}

function dispatchMethods(cfg, flags, pos) {
  const win = actor(cfg, flags, { roles: ["product-manager"], what: "派子代理複查（kh review dispatch）" });
  const nums = splitList(need(flags, "methods", "驗證方法的編號，逗號分開，例 1,13,17")).map((n) => +n);
  if (!nums.length || nums.some((n) => !Number.isInteger(n) || n < 1 || n > 42)) die("--methods 只能是 1 ~ 42 的編號，逗號分開", 2);
  const isPlan = /^plan$/i.test(pos[0] || "") || /^PLAN-\d{3}$/i.test(pos[0] || "");
  let o = null;
  let pid = null;
  if (isPlan) {
    const plans = listPlans();
    pid = /^plan$/i.test(pos[0]) ? plans[plans.length - 1] : pos[0].toUpperCase();
    if (!pid || !exists(planDir(pid))) block("還沒有開工前質問的紀錄。", "先 kh review start plan --kind plan --window product-manager");
  } else {
    o = findOrder(pos[0]);
    if (!o) die(`找不到工單 ${pos[0] || "（沒給編號）"}`, 2);
  }
  const cards = methodCards(P(...packDir(cfg, "驗證包").split("/")));
  const about = o ? `${o.id} ${o.data.title}（工單 ${rel(o.file)}；紀錄放 doc/data/reviews/${o.id}/）` : `${pid} 開工前質問（紀錄放 doc/data/reviews/plan/${pid}/）`;
  say(`複查的對象：${about}`);
  say("下面每一項是一個「複查角色」的派工文字。AI 工具有子代理功能就一項派一個子代理；沒有就開新的對話，或自己依序做（--independence 要照實填）。\n");
  for (const n of nums) {
    const c = cards[n];
    say(`── 第 ${n} 項：${c ? c.title : METHODS[n - 1]} ──`);
    if (c && c.dispatch) say(c.dispatch.split("{{工單編號}}").join(o ? o.id : pid).split("{{範圍}}").join(o ? `程式 ${o.data.scope_src || "（沒寫）"}；測試 ${o.data.scope_tests || "（沒寫）"}；工單 ${rel(o.file)}` : "規格（PROGRAM_SPEC.md）、迴圈判定、通用開發法、第一批工單、完成路線").split("{{證據資料夾}}").join(o ? `doc/data/reviews/${o.id}/` : `doc/data/reviews/plan/${pid}/`));
    else say(`（方法卡還沒有${c ? "「子代理派工文字」那一節" : ":doc/skills/product-manager/驗證包/ 裡找不到這一項的卡"}。先照方法名稱做，並回報總控補方法卡。）`);
    say("");
  }
  const entry = { phase: "review-dispatch", window: win || "product-manager", methods: nums };
  if (o) addEvidence(o.id, entry);
  else {
    const list = planLog(pid);
    sealChainAppend(list, { computer: computerName(), at: nowSec(), ...entry });
    writeJson(path.join(planDir(pid), "review.json"), list);
  }
  ok(`記下這次選了 ${nums.length} 項方法：${nums.join("、")}`);
  if (win) footer(cfg, win, o ? `${o.id} 現在是 ${o.data.status}` : `${pid} 質問中`, `把子代理交回來的結果核對過（看證據，不是聽它說），填進紀錄，再 kh review submit ${o ? o.id : "plan"} --kind ${o ? "done" : "plan"} --result … --independence subagent --window ${win}`);
  return 0;
}

function submit(cfg, flags, pos) {
  const kind = need(flags, "kind", "plan / order / ui / done");
  const t = target(cfg, pos[0], kind);
  const result = need(flags, "result", RESULTS[kind]?.join(" / "));
  if (!RESULTS[kind].includes(result)) die(`--kind ${kind} 的 --result 只能是 ${RESULTS[kind].join(" / ")}`, 2);
  const independence = need(flags, "independence", "subagent（子代理）/ window（另一個窗口）/ self（自己做）；照實填");
  if (!["subagent", "window", "self"].includes(independence)) die("--independence 只能是 subagent / window / self", 2);
  const who = reviewerOf(t, kind);
  const win = actor(cfg, flags, { roles: [who], what: kind === "ui" ? "美術檢查（檢查的人不能是這張工單的 lead）" : "質問和複查" });

  // ---------- 開工前質問 ----------
  if (t.plan) {
    const plans = listPlans();
    const id = t.name || plans[plans.length - 1];
    const file = id ? path.join(planDir(id), "質問紀錄.md") : null;
    if (!file || !exists(file)) block("還沒有開工前質問的紀錄。", "先 kh review start plan --kind plan --window product-manager");
    if (id !== plans[plans.length - 1]) block(`${id} 不是最新的那一份（最新的是 ${plans[plans.length - 1]}）：版本定位只認最新那一份。`, `kh review submit plan --kind plan … --window ${win}（交到 ${plans[plans.length - 1]}）`);
    const list = planLog(id);
    const round = list.filter((e) => e.phase === "review-plan").length + 1;
    // 這一輪審的是哪一個檔：沒帶 --spec-file 就當成審的是根目錄的 PROGRAM_SPEC.md
    let reviewedFile = "PROGRAM_SPEC.md";
    if (flags["spec-file"] !== undefined) {
      const sf = need(flags, "spec-file", "這一輪審的是哪一個檔（例：還沒發布的候選 doc/data/specs/PROGRAM_SPEC.draft.md）");
      const r = rel(path.resolve(needRoot(), sf));
      if (r == null || r === "") block(`--spec-file ${sf} 不在專案裡。`, "給專案裡的路徑（相對專案根目錄），例 --spec-file doc/data/specs/PROGRAM_SPEC.draft.md");
      if (!exists(P(r)) || fs.statSync(P(r)).isDirectory()) block(`找不到 --spec-file 給的檔：${r}。`, "確認這一輪審的那一份在哪裡，路徑寫對再交一次");
      reviewedFile = r;
    }
    // 提前做的確認發布版那一輪：--release-candidate 要跟 --spec-file 一起用、後面不接值
    const releaseCandidate = flags["release-candidate"] !== undefined;
    if (releaseCandidate && flags["release-candidate"] !== true) die("--release-candidate 後面不接值（它只是說「這一輪審的是發布候選」；審的是哪一個檔寫在 --spec-file）", 2);
    if (releaseCandidate && flags["spec-file"] === undefined) die("--release-candidate 要跟 --spec-file 一起用（指出發布候選是哪一個檔，例：--spec-file .spec-work/release/PROGRAM_SPEC.md --release-candidate）", 2);
    // 沒帶 --spec-file、根目錄也沒有規格：這一輪沒有審任何檔，不能記一輪通過（交 changes 不擋：要修改的結論本來就不會放行）
    if (result === "pass" && flags["spec-file"] === undefined && !exists(P("PROGRAM_SPEC.md"))) block("這一輪沒有可以審的規格：根目錄沒有 PROGRAM_SPEC.md，也沒有用 --spec-file 指出審的是哪一個檔。", `審的是還沒發布的草稿就指出來：kh review submit ${id} --kind plan --result pass --independence ${independence} --spec-file doc/data/specs/PROGRAM_SPEC.draft.md --window ${win}`);
    // 這一輪審的那一份內容是空的（或只有空白）：沒有東西可以審，任何結論都擋
    if (exists(P(reviewedFile)) && !(readText(P(reviewedFile)) || "").trim()) block(`這一輪審的 ${reviewedFile} 是空的（沒有內容，或只有空白）：沒有東西可以審，不管結論是什麼都不能記這一輪。`, `確認這一輪審的是哪一份、內容在不在；${flags["spec-file"] === undefined ? "審的是還沒發布的草稿就用 --spec-file 指出來" : "--spec-file 指到有內容的那一份"}，再交一次`);
    const specHash = publishedHash();
    const reviewedHash = exists(P(reviewedFile)) ? hashText(readText(P(reviewedFile)) || "") : "";
    const matchesPublished = !!specHash && reviewedHash === specHash;
    // 正式運作：要有總控派給產品經理的派工紀錄（這一輪之前派的：上一輪交出之後）；開工階段不檢查
    if (cfg.phase === "running" && cfg.rules.dispatchGate && !planDispatchFound(id).length) block(`正式運作之後交開工前質問，要有總控派給${windowName(cfg, "product-manager")}的派工紀錄（${round > 1 ? `${id} 第 ${round - 1} 輪交出之後派的` : "上一份質問最後一輪之後派的"}）；找不到。`, `等總控派工（總控：kh dispatch --task "開工前質問 ${id} 第 ${round} 輪：<審哪一份>" --to product-manager --todo T-NNNN --window control）；派工單沒收到的話，重跑 kh window claim product-manager --window product-manager 看簡報的【派給你還沒回報的】`);
    const probs = checkQuestioning(readText(file), { result, independence, round, approvalExists, placeExists: projectPlaceExists(needRoot()) });
    if (probs.length) block(`質問紀錄還不完整（${probs.length} 項）：\n  - ${probs.join("\n  - ")}`, `改 ${rel(file)}，再交一次`);
    const copied = recordCopyProblem(file, rel(file));
    if (copied) block(copied, `照這一輪的質問重寫 ${rel(file)}，再交一次`);
    // 這一輪的兩個附件要在、照格式寫（不管結論）；檔名和雜湊跟質問紀錄一起記進這一輪
    // 只審規格草稿那一句，只有這一輪審的不是根目錄發布的那一份才收；不能跟整個專案交過的任何一個附件一樣
    // 專案裡已經有 proposed 以後的工單時，「第一批工單還沒做」那一句一定不是真的：不管有沒有帶 --spec-file 都不收
    const laterOrders = listOrders().filter((o) => AFTER_PROPOSED.includes(realStatus(o))).map((o) => o.id);
    const noDraftWhy = laterOrders.length ? `專案裡已經有 proposed 以後的工單（${laterOrders.slice(0, 5).join("、")}${laterOrders.length > 5 ? "…" : ""}）` : releaseCandidate && !matchesPublished ? CANDIDATE_WHY : "";
    const attached = needAttachments(`doc/data/reviews/plan/${id}`, round, "plan", projectAttachments(), { draftOk: !matchesPublished && !laterOrders.length && !releaseCandidate, noDraftWhy, self: id });
    const methods = [...list].reverse().find((e) => e.phase === "review-dispatch")?.methods || [];
    sealChainAppend(list, { computer: computerName(), at: nowSec(), atMs: Date.now(), phase: "review-plan", round, window: win, result, independence, files: [{ path: rel(file), hash: hashFile(file) }, ...attached], methods, specHash, reviewedFile, reviewedHash, matchesPublished, ...(releaseCandidate ? { releaseCandidate: true } : {}) });
    writeJson(path.join(planDir(id), "review.json"), list);
    ok(`${id}：第 ${round} 輪開工前質問 ${result === "pass" ? "通過" : "要修改"}${independence === "self" ? "（自己做的，獨立性較低）" : ""}；審的是 ${reviewedFile}（${matchesPublished ? "就是根目錄發布的那一份" : releaseCandidate ? "發布候選：之後發布的那一份要跟它一字不差" : specHash ? "跟根目錄發布的那一份不一樣" : "根目錄還沒有發布的規格"}）`);
    if (cfg.phase !== "running") say("  開工階段不檢查派工紀錄；正式運作後沒有總控的派工不能交。");
    const nextPass = matchesPublished
      ? `${windowName(cfg, "control")}把規劃給使用者確認（記 APPROVED-001），再做設備綁定和版本定位（kh baseline --tag baseline-v1 --said "…" --window control）`
      : releaseCandidate
      ? `${CANDIDATE_NEXT}。發布之後 kh baseline --tag baseline-v1 --dry-run --window control 的前提 7 會說一不一樣`
      : `這一輪審的不是根目錄發布的那一份：規劃師發布之後，要在同一份 PLAN 再交一輪確認發布版（kh review submit ${id} --kind plan --result pass|changes --independence subagent|window|self --window product-manager），那一輪通過才能給使用者確認和版本定位。${CONFIRM_ROUND_NOTE}`;
    footer(cfg, win, `${id} 第 ${round} 輪的結論是「${result === "pass" ? "通過" : "要修改"}」`, result === "pass" ? nextPass : `${windowName(cfg, "planner")}照質問改規劃、把回覆寫進紀錄；改好之後產品經理再質問一次（同一份 ${id}，第 ${round + 1} 輪），直到通過`);
    return 0;
  }

  // ---------- 工單的三種 ----------
  if (flags["release-candidate"] !== undefined) die("--release-candidate 只用在開工前質問（kh review submit plan --kind plan … --spec-file <發布候選> --release-candidate）", 2);
  if (flags["spec-file"] !== undefined) die("--spec-file 只用在開工前質問（kh review submit plan --kind plan … --spec-file <這一輪審的檔>）", 2);
  const o = t.o;
  const phase = PHASE[kind];
  needState(cfg, o, kind);
  if (kind === "done" && isUi(o) && cfg.rules.uiGate && !reviewPassed(o, "review-ui")) block(`${o.id} 是介面工單，完成複查之前要先有美術檢查通過。`, nextStep(cfg, o));
  // 人工檢查：manual: true 的工單，最後一次驗收通過那一筆要有人工檢查通過的紀錄（kh test verify … --manual-pass <檔>），檔還在、記下之後沒被改過
  if (kind === "done" && isManual(o)) {
    const mp = manualPassProblem(o);
    if (mp) block(`${o.id} 有人工檢查的步驟（manual: true）：${mp}。`, `由${windowName(cfg, o.data.support)}把人工檢查的紀錄放進 doc/data/test-evidence/${o.id}/，重新驗收：kh test verify ${o.id} --window ${o.data.support} --manual-pass doc/data/test-evidence/${o.id}/<紀錄檔> -- <測試指令>（要總控先派這一棒），再回來交完成複查`);
  }
  if (cfg.rules.dispatchGate && !hasDispatch(o, win, phase)) block(`${o.id} 進到 ${o.data.status} 之後，沒有一筆派給 ${windowName(cfg, win)} 做「${GATE_NAMES[phase]}」的派工紀錄。`, `等總控派工（總控：kh dispatch ${o.id} --to ${win} --window control）`);
  const flagsOut = [];
  if (kind !== "order") {
    // 改了不該改的檔：驗收那一筆之後程式或測試又變了 → 要重新驗收；工單範圍以外的產品程式被改了 → 擋
    const v = lastOf(currentEvidence(readEvidence(o.id)), "verify", true);
    const src = scopeHash(scopeSrc(o), cfg.paths.src).hash;
    const tests = scopeHash(scopeTests(o), cfg.paths.tests).hash;
    const moved = [v && v.srcHash !== src ? "程式範圍" : "", v && v.testsHash !== tests ? "測試範圍" : ""].filter(Boolean);
    if (moved.length) block(`${o.id} 驗收（${v.at}）之後，${moved.join("和")}的內容又變了：現在的東西不是驗收過的那一版。`, `重新驗收：${windowName(cfg, o.data.support)} 跑 kh test verify ${o.id} --window ${o.data.support} -- <測試指令>（同一筆派工可以沿用），再回來交複查`);
    if (cfg.phase === "running") {
      const stray = strayChanges(cfg);
      if (stray.skipped) say("（這個資料夾不是 git 倉庫：略過「有沒有改到工單範圍以外的產品程式」的檢查）");
      else if (stray.files.length) block(`有產品程式被改了，但不在任何進行中工單的範圍裡：${stray.files.slice(0, 8).join("、")}。`, "回報總控：把範圍以外的改動還原，或請規劃師開工單涵蓋它");
    }
  }
  const probs = recordProblems(cfg, o, kind, { result, independence });
  // 工單質問的質問紀錄也不能跟整個專案交過的一樣
  const orderCopy = kind === "order" && exists(path.join(REVIEW_DIR(o.id), "質問紀錄.md")) ? recordCopyProblem(path.join(REVIEW_DIR(o.id), "質問紀錄.md"), `doc/data/reviews/${o.id}/質問紀錄.md`) : "";
  if (orderCopy) probs.push(orderCopy);
  if (probs.length) block(`紀錄還不完整（${probs.length} 項）：\n  - ${probs.join("\n  - ")}`, `改 doc/data/reviews/${o.id}/ 裡的紀錄，再交一次${FILES[kind].some((f) => !exists(path.join(REVIEW_DIR(o.id), f))) ? `（還沒產生就先 kh review start ${o.id} --kind ${kind} --window ${win}）` : ""}`);
  // 工單質問的兩個附件（N 是這張工單第幾次交工單質問），不管結論；檔名和雜湊跟質問紀錄一起記
  const orderRounds = readEvidence(o.id).filter((e) => e.phase === "review-order");
  const attached = kind === "order" ? needAttachments(`doc/data/reviews/${o.id}`, orderRounds.length + 1, "order", projectAttachments(), { self: o.id }) : [];
  const files = [...FILES[kind].map((f) => ({ path: `doc/data/reviews/${o.id}/${f}`, hash: hashFile(path.join(REVIEW_DIR(o.id), f)) })), ...attached];
  let methods = [...currentEvidence(readEvidence(o.id))].reverse().find((e) => e.phase === "review-dispatch")?.methods || [];
  if (kind === "done") methods = checkCoverage(readText(path.join(REVIEW_DIR(o.id), "方法涵蓋表.md")), {}).executed;
  if (independence === "self") flagsOut.push("獨立性較低（自己做的）");
  addEvidence(o.id, { phase, window: win, result, independence, files, methods, flags: flagsOut });
  const from = o.data.status;
  const to = kind === "order" ? (result === "changes" ? "draft" : from) : kind === "ui" ? (result === "defects" ? "rework" : from) : result === "pass" ? "reviewed" : "rework";
  const label = `${GATE_NAMES[phase]}：${result}`;
  o.body = appendToSection(o.body, "證據", `- ${nowSec()} ${phase}（${win} @ ${computerName()}）：${result}，${{ subagent: "子代理", window: "另一個窗口", self: "自己做（獨立性較低）" }[independence]}；doc/data/reviews/${o.id}/`);
  if (to !== from) {
    o.data.status = to;
    o.body = appendToSection(o.body, "紀錄", `- ${now()} ${win}：${from} → ${to}（${label}）`);
  } else o.body = appendToSection(o.body, "紀錄", `- ${now()} ${win}：${label}（狀態留在 ${from}）`);
  saveOrder(o);
  if (to !== from) addStatus(o.id, from, to, win, label);
  ok(`${o.id}：${label}${to !== from ? `，狀態 ${from} → ${to}` : `，狀態留在 ${from}`}`);
  flagsOut.forEach((f) => warn(`注意：${f}（已記進證據）`));
  if (kind === "done" && result === "pass") say("  優化建議記得加進 docs/PRODUCT_REVIEW.md（總控會把它變成交辦）。");
  if (result !== "pass") say("  問題和怎麼重現都寫在紀錄裡；改是別人的事：回報總控，由總控派回去。");
  footerOrder(cfg, win, o);
  return 0;
}
