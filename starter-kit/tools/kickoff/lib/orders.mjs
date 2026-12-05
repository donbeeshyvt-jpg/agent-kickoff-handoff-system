// 開工單：讀寫、狀態機、證據、派工紀錄、批准紀錄。
import fs from "node:fs";
import path from "node:path";
import { P, exists, readText, writeText, readJson, writeJson, parseFrontmatter, withFrontmatter, now, nowSec, splitList, matchAny, underAny, mdTable, mdSection, isHeading, needRoot, walk, rel, sha256, hashFile, computerName, sealChainAppend, sealChainBroken, isRepo, dirtyFiles, windowName } from "./core.mjs";

export const ORDER_DIR = () => P("doc", "data", "work-orders");
export const EVIDENCE_DIR = (id) => P("doc", "data", "test-evidence", id);
export const REVIEW_DIR = (id) => P("doc", "data", "reviews", id);
export const STATUSES = ["draft", "proposed", "approved", "red", "green", "rework", "verified", "reviewed", "accepted", "done", "blocked", "cancelled"];
export const TYPES = ["feature", "fix", "chore"];
/** 允許改產品程式的狀態 / 允許改測試的狀態 / 提交時算「有工單涵蓋」的狀態 */
export const SRC_OPEN = ["red", "green", "rework"];
export const TESTS_OPEN = ["approved", "red", "green", "rework"];
export const COMMIT_OK = ["red", "green", "rework", "verified", "reviewed", "accepted", "done"];
export const TESTS_COMMIT_OK = ["approved", ...COMMIT_OK];
/** 還有改動沒進主線的狀態（這些工單的 scope_src 裡有沒 commit 的改動是正常的） */
export const IN_FLIGHT = ["red", "green", "rework", "verified", "reviewed", "accepted"];
export const AFTER_PROPOSED = ["proposed", "approved", "red", "green", "rework", "verified", "reviewed", "accepted", "done"];
export const AFTER_APPROVED = AFTER_PROPOSED.slice(1);
export const REQUIRED_KEYS = ["id", "title", "type", "feature", "spec_refs", "ui", "status", "planner", "lead", "support", "scope_src", "scope_tests", "created", "updated"];
/** 每一關的派工，是在工單進到哪個狀態之後派的（設計契約 §7.3） */
export const GATE_STATES = { "review-order": ["proposed"], red: ["approved"], green: ["red", "rework"], tests: ["rework"], verify: ["green"], "review-ui": ["verified"], "review-done": ["verified"] };
/** tests（補測試）：rework 時，完成複查或驗收發現「測試漏了」，總控派副工程師在 scope_tests 補測試；不跑關卡指令，補完回報，再由 lead 綠、副工程師驗收 */
export const GATE_NAMES = { "review-order": "工單質問", red: "先寫會失敗的測試（紅）", green: "實作到測試通過（綠）", tests: "補測試", verify: "獨立驗收", "review-ui": "美術檢查", "review-done": "完成複查" };

/** kh order set 可以做的轉換：from → to → 哪個角色欄位（或固定窗口）可以做 */
export const MANUAL = {
  "draft>proposed": ["@planner"],
  "proposed>approved": ["control"],
  "proposed>draft": ["control", "@planner"],
  "reviewed>accepted": ["control"],
  "accepted>done": ["control"],
};

export function listOrders() {
  const dir = ORDER_DIR();
  if (!exists(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /^WO-\d{4}.*\.md$/.test(f))
    .sort()
    .map((f) => loadOrderFile(path.join(dir, f)));
}
export function loadOrderFile(file) {
  const text = readText(file) || "";
  const { data, body, has } = parseFrontmatter(text);
  return { file, name: path.basename(file), data, body, has, id: data.id || path.basename(file).slice(0, 7) };
}
export function findOrder(id) {
  const want = String(id || "").toUpperCase();
  return listOrders().find((o) => o.id.toUpperCase() === want) || null;
}
export function nextOrderId() {
  const nums = listOrders().map((o) => +(/WO-(\d{4})/.exec(o.id) || [0, 0])[1]);
  return `WO-${String((nums.length ? Math.max(...nums) : 0) + 1).padStart(4, "0")}`;
}
export function saveOrder(o) {
  o.data.updated = now();
  writeText(o.file, withFrontmatter(o.data, o.body));
}
/** 在某一節（## 標題；標題後面可以接括號說明，半形全形都認）最後加一行；沒有那一節就加在檔尾 */
export function appendToSection(body, heading, line) {
  const lines = body.split(/\r?\n/);
  const at = lines.findIndex((l) => isHeading(l, heading, 2, { space: false }));
  if (at < 0) return `${body.replace(/\s*$/, "")}\n\n## ${heading}\n${line}\n`;
  let end = at + 1;
  while (end < lines.length && !/^## /.test(lines[end])) end++;
  let ins = end;
  while (ins > at + 1 && lines[ins - 1].trim() === "") ins--;
  lines.splice(ins, 0, line);
  return lines.join("\n");
}
/** 某一節的內容（去掉 HTML 註解和空行） */
export const sectionText = (body, heading) => mdSection(body, heading, 2);
export const scopeSrc = (o) => splitList(o.data.scope_src);
export const scopeTests = (o) => splitList(o.data.scope_tests);
export const isUi = (o) => String(o.data.ui).trim().toLowerCase() === "true";
/** 工單有人工檢查的步驟（檔頭 manual: true）。舊工單沒有這個欄位 = false（不擋；ui: true 的舊工單驗收時印一行提醒） */
export const isManual = (o) => String(o.data.manual ?? "").trim().toLowerCase() === "true";
/** 被擋住（blocked）的工單，用被擋之前的狀態來判斷 */
export const realStatus = (o) => (o.data.status === "blocked" ? o.data.blocked_from : o.data.status);
/** 美術檢查由誰做：不是 lead 的那個（平常是前端工程師；前端工程師自己是 lead 時由產品經理） */
export const uiReviewer = (o) => (o.data.lead === "frontend-engineer" ? "product-manager" : "frontend-engineer");

/** 找出涵蓋某個檔的工單（kind = 'src' 或 'tests'） */
export function ordersCovering(relPath, kind) {
  return listOrders().filter((o) => matchAny(relPath, kind === "src" ? scopeSrc(o) : scopeTests(o)));
}
/** 範圍裡每個檔的內容雜湊合起來（證明驗的是哪一版） */
export function scopeHash(globs, dirs) {
  const root = needRoot();
  const files = [];
  for (const d of dirs) for (const f of walk(path.join(root, d))) if (matchAny(rel(f), globs)) files.push(f);
  files.sort();
  return { hash: sha256(files.map((f) => `${rel(f)}:${hashFile(f)}`).join("\n")), count: files.length };
}

// ---------- 證據（doc/data/test-evidence/WO-NNNN/evidence.json；每一筆有封條，手改會對不上） ----------
export function readEvidence(id) {
  return readJson(path.join(EVIDENCE_DIR(id), "evidence.json"), []) || [];
}
export function addEvidence(id, entry) {
  const list = readEvidence(id);
  sealChainAppend(list, { computer: computerName(), at: nowSec(), ...entry });
  writeJson(path.join(EVIDENCE_DIR(id), "evidence.json"), list);
  return list;
}
export const addStatus = (id, from, to, window, note = "") => addEvidence(id, { phase: "status", window, from, to, note });
/** 只看最後一次「退回重新規劃」之後的證據（退回之前的紅 / 綠 / 驗收 / 複查不能再拿來用） */
export function currentEvidence(list) {
  const i = list.map((e) => e.phase).lastIndexOf("reopen");
  return i < 0 ? list : list.slice(i + 1);
}
export const lastOf = (list, phase, passOnly = false) => [...list].reverse().find((e) => e.phase === phase && (!passOnly || e.expected)) || null;
/** 工單最後一次「進到」這幾個狀態之一是第幾筆（解除 blocked 回來的不算重新進入）；沒有紀錄回 -1 */
export function enteredAt(ev, states) {
  for (let i = ev.length - 1; i >= 0; i--) if (ev[i].phase === "status" && states.includes(ev[i].to) && ev[i].from !== "blocked") return i;
  return -1;
}
/** 工單進到這一關的狀態之後，有沒有一筆派給這個窗口、這一關的派工 */
export function hasDispatch(o, win, gate) {
  return !!findDispatch(o, win, gate);
}
/** 同上，回最後那一筆派工紀錄（簡報印「建議層級」用）；沒有回 null */
export function findDispatch(o, win, gate) {
  const ev = currentEvidence(readEvidence(o.id));
  const from = enteredAt(ev, GATE_STATES[gate] || []);
  // 最後一筆是撤回（kh dispatch … --withdraw）就當成沒有派
  const last = [...ev.slice(from + 1)].reverse().find((e) => (e.phase === "dispatch" || e.phase === "dispatch-withdrawn") && e.to === win && e.for === gate);
  return last && last.phase === "dispatch" ? last : null;
}
/** 進到這一關的狀態之後，最後一筆這種複查的結果（沒有回 null） */
export function lastReview(o, phase) {
  const ev = currentEvidence(readEvidence(o.id));
  let from = enteredAt(ev, GATE_STATES[phase] || []);
  // 美術檢查和完成複查：只認最後一次驗收通過之後交的（重新驗收過，之前的就不算數）
  if (phase === "review-ui" || phase === "review-done") for (let i = ev.length - 1; i > from; i--) if (ev[i].phase === "verify" && ev[i].expected) (from = i), (i = -1);
  return [...ev.slice(from + 1)].reverse().find((e) => e.phase === phase) || null;
}
export const reviewPassed = (o, phase) => lastReview(o, phase)?.result === "pass";

/** 照工單現在的狀態，下一棒該派給誰、是哪一關（設計契約 §7.3 的表）；不用派工的狀態回 null */
export function dispatchPlan(cfg, o) {
  const st = o.data.status;
  if (st === "proposed") return reviewPassed(o, "review-order") ? null : { to: "product-manager", for: "review-order" };
  if (st === "approved") return { to: o.data.support, for: "red" };
  if (st === "red" || st === "rework") return { to: o.data.lead, for: "green" };
  if (st === "green") return { to: o.data.support, for: "verify" };
  if (st === "verified") {
    if (isUi(o) && cfg.rules.uiGate && !reviewPassed(o, "review-ui")) return { to: uiReviewer(o), for: "review-ui" };
    return { to: "product-manager", for: "review-done" };
  }
  return null;
}
/** 「這張工單現在在哪、下一步是誰做什麼」 */
export function nextStep(cfg, o) {
  const st = o.data.status;
  const id = o.id;
  const N = (w) => windowName(cfg, w);
  const plan = dispatchPlan(cfg, o);
  if (plan) {
    const W_ = `--window ${plan.to}`;
    const how = { "review-order": `kh review start ${id} --kind order ${W_} → 填質問紀錄 → kh review submit ${id} --kind order --result pass|changes --independence <方式> ${W_}`, red: `kh test red ${id} ${W_} -- <測試指令>`, green: `kh test green ${id} ${W_} -- <測試指令>`, verify: `kh test verify ${id} ${W_} -- <測試指令>`, "review-ui": `kh review start ${id} --kind ui ${W_} → 填美術檢查 → kh review submit ${id} --kind ui --result pass|defects --independence <方式> ${W_}`, "review-done": `kh review start ${id} --kind done ${W_} → 填三份紀錄 → kh review submit ${id} --kind done --result pass|defects --independence <方式> ${W_}` }[plan.for];
    // rework：退回的原因分兩種，下一步不一樣（只缺測試、程式不用改時，先補測試，不是直接叫 lead 做綠）
    const reworkTip = st === "rework" && o.data.support && !hasDispatch(o, o.data.support, "tests") ? `（要改程式才這樣派；只缺測試、程式不用改：先派${N(o.data.support)}補測試 kh dispatch ${id} --to ${o.data.support} --window control，補完再派${N(plan.to)}用同一條指令重跑綠）` : "";
    if (cfg.rules.dispatchGate && !hasDispatch(o, plan.to, plan.for)) return `${N("control")}派給${N(plan.to)}做「${GATE_NAMES[plan.for]}」：kh dispatch ${id} --to ${plan.to} --window control${reworkTip}`;
    return `${N(plan.to)}做「${GATE_NAMES[plan.for]}」：${how}`;
  }
  if (st === "draft") return `${N(o.data.planner)}把工單寫完：kh order set ${id} --status proposed --window ${o.data.planner}`;
  if (st === "proposed") return `${N("control")}問使用者；同意後在 docs/REQUEST_LOG.md 加一列 APPROVED-NNN，再 kh order set ${id} --status approved --approved APPROVED-NNN --said "…" --window control`;
  if (st === "reviewed") return `${N("control")}看 diff、證據、複查紀錄，給使用者看；他說可以：kh order set ${id} --status accepted --said "…" --window control`;
  if (st === "accepted") return `${N("control")}送分支（kh submit --topic <主題> --window ${[...new Set([o.data.planner, o.data.lead, o.data.support, "product-manager", "control"].filter(Boolean))].join(",")} --said "…" --what "…" --checks "…"）→ 使用者說可以 → kh receive --branch <分支> --said "…" --window control → kh order set ${id} --status done --window control`;
  if (st === "blocked") return `${N("control")}處理卡住的原因，解除：kh order set ${id} --status ${o.data.blocked_from} --window control`;
  return "沒有下一步（這張工單已經結束）";
}

// ---------- 批准（docs/REQUEST_LOG.md） ----------
/** 批准表裡有沒有「ID = approvedId 而且那一列提到這個編號（工單或迴圈）」；回那一列或 null */
export function findApproval(approvedId, mention) {
  const text = readText(P("docs", "REQUEST_LOG.md")) || "";
  const { rows } = mdTable(text, "Timestamp");
  const row = rows.find((r) => r[1] === approvedId);
  if (!row) return { row: null, mentions: false };
  return { row, mentions: row.join(" ").toUpperCase().includes(String(mention).toUpperCase()) };
}
export function nextApprovedId() {
  const text = readText(P("docs", "REQUEST_LOG.md")) || "";
  const nums = [...text.matchAll(/APPROVED-(\d{3})/g)].map((m) => +m[1]);
  return `APPROVED-${String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, "0")}`;
}

/** 工單狀態跟證據對不對得上；回問題清單（空 = 沒問題）。cfg 給了而且 rules.tddGate 是 false：不要求「紅」的證據 */
export function evidenceProblems(o, cfg = null) {
  const st = realStatus(o);
  const all = readEvidence(o.id);
  const ev = currentEvidence(all);
  const probs = [];
  const broken = sealChainBroken(all);
  if (broken >= 0) probs.push(`evidence.json 第 ${broken + 1} 筆跟指令留的封條對不上（被手改過，或有人手寫了一筆）`);
  const red = lastOf(ev, "red", true);
  const green = lastOf(ev, "green", true);
  const verify = lastOf(ev, "verify", true);
  const tdd = cfg?.rules?.tddGate !== false;
  const needRed = tdd && COMMIT_OK.includes(st);
  const needGreen = ["green", "verified", "reviewed", "accepted", "done"].includes(st);
  const needVerify = ["verified", "reviewed", "accepted", "done"].includes(st);
  if (needRed && !red) probs.push("狀態已經到 " + st + `，但沒有「紅」的證據（kh test red ${o.id} --window ${o.data.support || "<support>"} -- <測試指令>）`);
  if (needGreen && !green) probs.push("狀態已經到 " + st + `，但沒有「綠」的證據（kh test green ${o.id} --window ${o.data.lead || "<lead>"} -- <測試指令>）`);
  if (needVerify && !verify) probs.push("狀態已經到 " + st + `，但沒有獨立驗收的證據（kh test verify ${o.id} --window ${o.data.support || "<support>"} -- <測試指令>）`);
  if (needVerify && verify && green && verify.window === green.window) probs.push(`驗收的窗口（${verify.window}）跟實作的窗口一樣，不算獨立驗收`);
  // 只要求「當作證明的那三筆」的輸出檔還在；已經 accepted / done 的工單不再要求（紀錄還在就算數）
  for (const [need, e, how] of [
    [needRed, red, "副工程師"],
    [needGreen, green, "lead"],
    [needVerify, verify, "副工程師"],
  ])
    if (need && !["accepted", "done"].includes(st) && e?.log && !exists(P(e.log))) probs.push(`當作證明的輸出檔不見了：${e.log}（工單還在 verified 之前可以由${how}重跑那一關；已經 verified 就由總控退回重新規劃再走一次）`);
  return probs;
}

/** 用 git 看實際被改的檔：產品程式裡，有沒有「不在任何進行中工單範圍裡」的改動。不是 git 倉庫回 skipped。
 *  current：正在跑關卡的那張工單（rules.tddGate 關著時，綠可以從 approved 直接做，那張工單也算進行中） */
export function strayChanges(cfg, current = null) {
  const root = needRoot();
  if (!isRepo(root)) return { skipped: true, files: [] };
  const active = listOrders().filter((x) => IN_FLIGHT.includes(realStatus(x)) || (current && x.id === current.id));
  const files = dirtyFiles(root).map((f) => f.path).filter((p) => underAny(p, cfg.paths.src) && !active.some((x) => matchAny(p, scopeSrc(x))));
  return { skipped: false, files };
}
