// order new / list / show / set / note;dispatch;test red|green|verify;gate bypass
import fs from "node:fs";
import path from "node:path";
import { say, ok, warn, die, block, exists, readText, writeText, parseArgs, need, opt, needSaid, loadConfig, needSchema, needWindow, windowOf, windowName, now, nowSec, stamp, computerName, rel, underAny, gitOut, git, isRepo, needRoot, runShell, cell, maskEmail, logConsent, mdTables, globsOverlap, splitList, repoOf, curBranch, dirtyFiles, matchAny, parseFrontmatter, commitInternal, isMain, isOtherComputer, addEntropy, BYPASS_TITLE, looksBinary, hashFile } from "../lib/core.mjs";
import { ORDER_DIR, EVIDENCE_DIR, STATUSES, TYPES, MANUAL, isManual, listOrders, findOrder, nextOrderId, saveOrder, appendToSection, sectionText, scopeSrc, scopeTests, scopeHash, isUi, readEvidence, currentEvidence, addEvidence, addStatus, lastOf, findApproval, nextApprovedId, evidenceProblems, dispatchPlan, hasDispatch, findDispatch, reviewPassed, nextStep, strayChanges, GATE_NAMES, uiReviewer } from "../lib/orders.mjs";
import { actor, needClaim, footer, footerOrder, controlHandoffStale, markControlAct } from "../lib/windows.mjs";
import { loadTodo, saveTodo, findTodo, todosForOrder, closeForOrder, ST, TIERS, tierLabel, recordDispatch, replaceProblem, closeDispatches, closeRuntimeDispatches, allDispatches } from "../lib/todo.mjs";
import { specGateProblems } from "./spec.mjs";
import { loopGateProblems } from "./loop.mjs";

const TEMPLATE = () => path.join(needRoot(), "tools", "kickoff", "templates", "work-order.md");
const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
function needOrder(id) {
  const o = findOrder(id);
  if (!o) die(`找不到工單 ${id}（kh order list 看有哪些）`, 2);
  return o;
}
/** 狀態後面接說明用的冒號：說明是中文開頭用全形，英數開頭（例 APPROVED-004）用半形 */
const colonBefore = (s) => (/^[⺀-鿿＀-￯「]/.test(String(s || "")) ? "：" : ":");
/** 已開單的交辦：派工收回之後不用 kh todo done */
export const ORDERED_NO_TODO_DONE = "這筆交辦已開單，工單全部 done 會自動結案，不用 kh todo done";
const record = (o, window, text) =>(o.body = appendToSection(o.body, "紀錄", `- ${now()} ${window}：${text}`));
const touchesUi = (cfg, globs) => globs.some((g) => (cfg.paths.ui || []).some((u) => globsOverlap(g, u)));

export async function order(argv) {
  const [sub, ...rest] = argv;
  if (sub === "new") return orderNew(rest);
  if (sub === "list") return orderList(rest);
  if (sub === "show") return orderShow(rest);
  if (sub === "set") return orderSet(rest);
  if (sub === "note") return orderNote(rest);
  die("用法：kh order new | list | show | set | note（kh help 看選項）", 2);
}

function orderNew(argv) {
  const { flags } = parseArgs(argv);
  const cfg = loadConfig();
  needSchema(cfg);
  const win = actor(cfg, flags, { roles: ["planner"], what: "開工單（kh order new）" });
  const title = need(flags, "title", "一句話說這張工單要做什麼");
  const feature = need(flags, "feature", "這張工單屬於哪個 feature，例 001-notes（docs/features/ 底下的資料夾名）");
  const type = opt(flags, "type", "feature");
  if (!TYPES.includes(type)) die(`--type 只能是 ${TYPES.join(" / ")}`, 2);
  const src = opt(flags, "src");
  let ui = flags.ui === undefined ? null : flags.ui === true || String(flags.ui).toLowerCase() === "true";
  const hitsUi = touchesUi(cfg, splitList(src));
  if (ui === false && hitsUi) block(`--src（${src}）碰到介面路徑（paths.ui：${cfg.paths.ui.join("、")}），這張一定是介面工單。`, "把 --ui 拿掉或改成 --ui true", 2);
  if (ui === null) ui = hitsUi;
  // 有沒有人工檢查的步驟：--manual / --no-manual；沒帶就跟著 ui（介面工單預設 true）
  if (flags.manual !== undefined && flags["no-manual"] !== undefined) die("--manual 和 --no-manual 只能給一個", 2);
  if (flags.manual !== undefined && flags.manual !== true && !["true", "false"].includes(String(flags.manual).toLowerCase())) die("--manual 後面不接值（或只接 true / false）；沒有人工檢查的步驟用 --no-manual", 2);
  const manualOn = flags["no-manual"] !== undefined ? false : flags.manual !== undefined ? flags.manual === true || String(flags.manual).toLowerCase() === "true" : ui;
  const lead = opt(flags, "lead", ui ? "frontend-engineer" : "engineer-lead");
  const support = opt(flags, "support", "engineer-support");
  needWindow(cfg, lead);
  needWindow(cfg, support);
  if (lead === support) die("lead 和 support 不能是同一個窗口（寫的人和驗的人要分開）", 2);
  const id = nextOrderId();
  const slug = slugify(opt(flags, "slug") || feature || title) || "work";
  const file = path.join(ORDER_DIR(), `${id}-${slug}.md`);
  let t = readText(TEMPLATE());
  if (t == null) block("找不到工單範本 tools/kickoff/templates/work-order.md。", "從開工包把它複製回來", 1);
  const map = { "{{ID}}": id, "{{TITLE}}": title.replace(/\r?\n/g, " "), "{{TYPE}}": type, "{{FEATURE}}": feature, "{{SPEC_REFS}}": opt(flags, "spec-refs"), "{{UI}}": String(ui), "{{PLANNER}}": win, "{{LEAD}}": lead, "{{SUPPORT}}": support, "{{SCOPE_SRC}}": src, "{{SCOPE_TESTS}}": opt(flags, "tests"), "{{NOW}}": now() };
  for (const [k, v] of Object.entries(map)) t = t.split(k).join(v);
  // 檔頭的 manual 欄位：範本有這一行就換成這次的值；舊範本沒有就接在 ui 那一行後面
  t = /^manual:.*$/m.test(t) ? t.replace(/^manual:.*$/m, `manual: ${manualOn}`) : t.replace(/^(ui:.*)$/m, `$1\nmanual: ${manualOn}`);
  t = t.replace(/(## 紀錄\n(?:<!--[\s\S]*?-->\n)?)/, `$1- ${now()} ${win}：開單（draft）\n`);
  writeText(file, t);
  addStatus(id, "", "draft", win, "開單");
  ok(`開了 ${id}：${rel(file)}（type ${type}，feature ${feature}，ui ${ui}，manual ${manualOn}，lead ${lead}，support ${support}）`);
  if (manualOn) say("  manual: true：這張工單有人工檢查的步驟。驗收時副工程師要把人工檢查的紀錄放進 doc/data/test-evidence/" + id + "/，帶 --manual-pass <檔>（沒過帶 --manual-fail）；完成複查會查這份紀錄。沒有人工檢查的步驟，開單時加 --no-manual。");
  say("  把每一節寫完：使用者原話、目標、不做的事、驗收條件、測試計畫、驗證方法、實作步驟、完成定義、風險與回復方式；spec_refs、scope_src、scope_tests 填準。");
  footerOrder(cfg, win, findOrder(id));
  return 0;
}

function orderList(argv) {
  const { flags } = parseArgs(argv);
  const cfg = loadConfig();
  let list = listOrders();
  if (flags.status && flags.status !== true) list = list.filter((o) => o.data.status === flags.status);
  if (flags.json) {
    say(JSON.stringify(list.map((o) => ({ ...o.data, file: rel(o.file), next: nextStep(cfg, o) })), null, 2));
    return 0;
  }
  if (!list.length) {
    say("還沒有工單。");
    return 0;
  }
  for (const o of list) {
    say(`${o.id}  [${o.data.status}]  ${o.data.title}${o.data.approved ? `(${o.data.approved})` : ""}  lead ${o.data.lead} / support ${o.data.support}${isUi(o) ? " / 介面" : ""}${readEvidence(o.id).some((e) => /^review-/.test(e.phase) && e.independence === "self") ? " / 有複查是自己做的（獨立性較低）" : ""}`);
    if (!["done", "cancelled"].includes(o.data.status)) say(`    下一步：${nextStep(cfg, o)}`);
  }
  return 0;
}

function orderShow(argv) {
  const { pos } = parseArgs(argv);
  const cfg = loadConfig();
  const o = needOrder(pos[0]);
  say(readText(o.file));
  say(`\n下一步：${nextStep(cfg, o)}`);
  const probs = evidenceProblems(o, cfg);
  if (probs.length) {
    say("\n證據有問題：");
    probs.forEach((p) => say(`  ✖ ${p}`));
  }
  return 0;
}

/** draft → proposed 的全部前提；回缺什麼 */
function proposeProblems(cfg, o) {
  const miss = [];
  const has = (h) => (sectionText(o.body, h) || "").replace(/\s/g, "");
  for (const h of ["使用者原話", "目標", "不做的事", "完成定義", "風險與回復方式"]) if (has(h).length < 2) miss.push(`「${h}」還沒寫`);
  const ac = sectionText(o.body, "驗收條件") || "";
  const acIds = [...ac.matchAll(/^\s*-\s*(AC-\d+)\s*[:：]\s*(\S.*)?$/gm)];
  if (!acIds.length || acIds.some((m) => !m[2])) miss.push("「驗收條件」至少一條，而且每條 AC-N 後面都要有內容");
  const steps = sectionText(o.body, "實作步驟") || "";
  if (!/^\s*\d+\.\s*\S/m.test(steps)) miss.push("「實作步驟」還沒寫（至少一步）");
  for (const h of ["測試計畫", "驗證方法"]) {
    const tb = mdTables(sectionText(o.body, h) || "")[0];
    if (!tb || !tb.rows.some((r) => r.join("").replace(/\s/g, "").length >= 2)) miss.push(`「${h}」的表至少一列`);
  }
  for (const k of ["scope_src", "scope_tests", "feature", "spec_refs"]) if (!o.data[k]) miss.push(`frontmatter 的 ${k} 沒填`);
  if (!TYPES.includes(o.data.type)) miss.push(`frontmatter 的 type 只能是 ${TYPES.join(" / ")}`);
  if (!["true", "false"].includes(String(o.data.ui))) miss.push("frontmatter 的 ui 只能是 true / false");
  else if (!isUi(o) && touchesUi(cfg, scopeSrc(o))) miss.push(`scope_src 碰到介面路徑（paths.ui:${cfg.paths.ui.join("、")}），ui 一定要是 true`);
  if (o.data.lead && o.data.lead === o.data.support) miss.push("lead 和 support 不能是同一個窗口");
  for (const k of ["lead", "support"]) if (o.data[k] && !windowOf(cfg, o.data[k])) miss.push(`${k} = ${o.data[k]} 不是存在的窗口`);
  if (cfg.rules.specGate) miss.push(...specGateProblems(cfg, o).map((p) => `規格門檻：${p}`));
  if (cfg.rules.loopGate && o.data.feature) miss.push(...loopGateProblems(cfg, o.data.feature).map((p) => `迴圈門檻：${p}`));
  return miss;
}
/** accepted → done 的前提：這張工單的改動已經在主線上 */
function onMainProblems(cfg, o) {
  const probs = [];
  const at = repoOf(cfg, rel(o.file));
  if (!isRepo(at.repo.dir)) return [`${at.repo.label}不是 git 倉庫，沒辦法確認改動在不在主線上`];
  for (const r of new Set([at.repo, repoOf(cfg, cfg.paths.src[0] || "src").repo])) if (isRepo(r.dir) && curBranch(r.dir) !== cfg.mainBranch) probs.push(`${r.label}現在不在主線 ${cfg.mainBranch}（在 ${curBranch(r.dir) || "?"}）`);
  const onMain = git(at.repo.dir, "show", `${cfg.mainBranch}:${at.path}`);
  const st = onMain.ok ? parseFrontmatter(onMain.out).data.status : null;
  if (st !== "accepted") probs.push(`主線上的這張工單是「${st || "還沒有這個檔"}」，不是 accepted：帶著它的分支還沒合併進主線`);
  const root = needRoot();
  if (isRepo(root)) {
    const left = dirtyFiles(root).map((f) => f.path).filter((p) => matchAny(p, [...scopeSrc(o), ...scopeTests(o)]));
    if (left.length) probs.push(`這張工單的範圍裡還有沒進主線的改動：${left.slice(0, 8).join("、")}`);
  }
  return probs;
}

/** 把這張工單帶進主線的那個合併 commit（kh receive 做的）說明裡記的使用者原話；找不到回 "" */
function mergeSaid(cfg, o) {
  const at = repoOf(cfg, rel(o.file));
  if (!isRepo(at.repo.dir)) return "";
  const body = git(at.repo.dir, "log", "-1", "--merges", "--first-parent", "--format=%B", cfg.mainBranch, "--", at.path).out;
  const m = /使用者原話[:：]「(.*)」\s*$/m.exec(body || "");
  return m ? m[1].trim() : "";
}

function orderSet(argv) {
  const { flags, pos } = parseArgs(argv);
  const cfg = loadConfig();
  needSchema(cfg);
  const o = needOrder(pos[0]);
  const to = need(flags, "status", STATUSES.join(" / "));
  const win = need(flags, "window", "做這個動作的窗口");
  needWindow(cfg, win);
  const from = o.data.status;
  if (!STATUSES.includes(to)) die(`沒有這個狀態：${to}。可以用的：${STATUSES.join("、")}`, 2);
  const unblock = from === "blocked" && o.data.blocked_from === to;
  // 驗收通過（verified）之後才發現測試有缺口、程式是對的：總控寫明缺什麼，直接退回 rework 補測試（不用繞完成複查）
  if (to === "rework" && from === "verified") {
    if (win !== "control") block(`把驗收通過的工單退回補測試只有${windowName(cfg, "control")}可以做；你用的是 ${win}。`, "回報總控：寫清楚缺哪些測試、怎麼證明它抓得到（例：哪一個寫錯法測試抓不到）");
    needClaim(cfg, win);
    const why = opt(flags, "note");
    if (!why) die('退回補測試要寫缺什麼：--note "<缺哪些測試、哪一個寫錯法抓不到>"', 2);
    addEvidence(o.id, { phase: "reopen-tests", window: win, note: why, from });
    o.data.status = to;
    record(o, win, `verified → rework（驗收後退回補測試）：${why}`);
    saveOrder(o);
    addStatus(o.id, from, to, win, why);
    ok(`${o.id}:verified → rework（驗收後退回補測試）`);
    say(`  下一步：派${windowName(cfg, o.data.support)}補測試（kh dispatch ${o.id} --to ${o.data.support} --window control），補完派${windowName(cfg, o.data.lead)}用同一條指令重跑綠，再派驗收、完成複查（驗收和複查都要重來）。`);
    footerOrder(cfg, win, o);
    return 0;
  }
  if (["red", "green", "rework", "verified"].includes(to) && !unblock) block(`${to} 只能由 kh test 產生（要有實際執行的證據），不能手動設定${to === "rework" ? "（例外：驗收通過之後發現測試有缺口，總控可以 kh order set <工單> --status rework --note \"<缺什麼>\" --window control 退回補測試）" : ""}。`, nextStep(cfg, o));
  if (to === "reviewed" && !unblock) block("reviewed 只能由 kh review submit 產生（要有完成複查的紀錄），不能手動設定。", nextStep(cfg, o));
  if (from === to) die(`已經是 ${to}`, 2);
  const note = opt(flags, "note");
  const onlyControl = (what) => {
    if (win !== "control") block(`${what}只有${windowName(cfg, "control")}可以做；你用的是 ${win}。`, "回報總控，由總控決定");
  };
  // statusNote：寫進 evidence.json 那一筆 status 的 note（批准、accepted、done 要帶使用者原話，設計契約 §21.4）
  let statusNote = note;
  const finish = (text) => {
    o.data.status = to;
    record(o, win, text);
    saveOrder(o);
    addStatus(o.id, from, to, win, statusNote);
    ok(`${o.id}:${from} → ${to}`);
  };

  if (to === "blocked" || to === "cancelled") {
    // 已經 done 的工單：改動已經在主線上，取消它不會讓改動消失；要撤回就另開一張工單
    if (to === "cancelled" && from === "done") block("已經完成的工單不能取消；要撤回這個改動，另開一張 `type: fix` 或 `chore` 的工單", `kh order new --title "<撤回什麼>" --feature ${o.data.feature || "<NNN-slug>"} --type fix --window planner`);
    onlyControl(`把工單設成 ${to}`);
    needClaim(cfg, win);
    if (!note) die(`設成 ${to} 要寫原因：--note "<為什麼>"`, 2);
    if (to === "blocked") o.data.blocked_from = from;
    finish(`${from} → ${to}${colonBefore(note)}${note}`);
    footerOrder(cfg, win, o);
    return 0;
  }
  if (from === "blocked") {
    onlyControl("解除 blocked");
    needClaim(cfg, win);
    if (to !== o.data.blocked_from) block(`這張是從 ${o.data.blocked_from} 被擋下的，解除只能回到 ${o.data.blocked_from}。`, `kh order set ${o.id} --status ${o.data.blocked_from} --window control`);
    delete o.data.blocked_from;
    finish(`解除 blocked，回到 ${to}${note ? ":" + note : ""}`);
    footerOrder(cfg, win, o);
    return 0;
  }
  // 退回重新規劃：批准之後才發現驗收條件或範圍要改。舊的批准、質問、紅 / 綠 / 驗收 / 複查全部作廢。
  if (to === "proposed" && ["approved", "red", "green", "rework", "verified", "reviewed"].includes(from)) {
    onlyControl("把已批准的工單退回重新規劃");
    needClaim(cfg, win);
    if (!note) die('退回重新規劃要寫原因：--note "<為什麼要改驗收條件 / 範圍>"', 2);
    addEvidence(o.id, { phase: "reopen", window: win, note, from, approved: o.data.approved || "" });
    const oldApproved = o.data.approved;
    o.data.approved = "";
    finish(`${from} → proposed（退回重新規劃；原本的 ${oldApproved || "批准"}、質問通過、紅 / 綠 / 驗收 / 複查的證據全部作廢）：${note}`);
    say("  要從頭再走一次：規劃師改工單 → 產品經理重新質問 → 使用者重新同意（REQUEST_LOG 加「新的」一列）→ 重新紅。");
    footerOrder(cfg, win, o);
    return 0;
  }
  const rule = MANUAL[`${from}>${to}`];
  if (!rule) block(`不能從 ${from} 直接變成 ${to}。順序：draft → proposed → approved → red → green → verified → reviewed → accepted → done（red / green / verified 由 kh test 產生，reviewed 由 kh review submit 產生）。`, nextStep(cfg, o));
  const allowed = rule.map((r) => (r.startsWith("@") ? o.data[r.slice(1)] : r));
  if (!allowed.includes(win)) block(`${from} → ${to} 只有 ${allowed.map((a) => windowName(cfg, a)).join(" / ")} 可以做；你用的是 ${win}。`, "照回報單寫給總控，不要替別的窗口下它的指令");
  needClaim(cfg, win);

  let extra = note;
  if (from === "draft" && to === "proposed") {
    const miss = proposeProblems(cfg, o);
    if (miss.length) block(`這張工單還不能送出（${miss.length} 項）：\n  - ${miss.join("\n  - ")}`, `補完再跑一次：kh order set ${o.id} --status proposed --window ${win}`);
  }
  if (from === "proposed" && to === "approved") {
    const approved = need(flags, "approved", "docs/REQUEST_LOG.md 批准表的編號，例 APPROVED-003");
    const said = needSaid(flags, "批准工單");
    if (!/^APPROVED-\d{3}$/.test(approved)) die("批准編號格式：APPROVED-NNN", 2);
    if (cfg.rules.pmGate && !reviewPassed(o, "review-order")) block(`${o.id} 這次進 proposed 之後，還沒有產品經理的工單質問通過。`, nextStep(cfg, o));
    // 交辦門檻只在主電腦檢查：別台電腦不記交辦（使用者在那台交代的事寫進 kh submit --todo，由主電腦的總控合併時登記）
    if (cfg.rules.todoGate && !isOtherComputer() && !todosForOrder(o.id).some((t) => t.status === ST.order)) block(`${o.id} 對不上任何一筆「已開單」的交辦：沒有人交代的事不開工。`, `先確認是使用者交代的哪一件事：kh todo list --open → kh todo set T-NNNN --as order --order ${o.id} --window control（還沒記就先 kh todo add --text "<他的原話>" --window control）`);
    if (readEvidence(o.id).some((e) => e.phase === "reopen" && e.approved === approved)) block(`${approved} 是這張工單退回重新規劃之前的批准，已經作廢。`, "工單改過之後要使用者重新同意，在 REQUEST_LOG 加「新的」一列");
    const { row, mentions } = findApproval(approved, o.id);
    if (!row || !mentions) {
      const sug = row ? approved : nextApprovedId();
      block(
        `docs/REQUEST_LOG.md 的批准表${row ? `有 ${approved}，但那一列沒有提到 ${o.id}` : `找不到 ${approved}`}。`,
        `先在「Approvals」表加這一列（使用者原話照他說的字），再重跑：\n| ${nowSec()} | ${sug} | ${o.id} docs/features/${o.data.feature} ${cell(o.data.title)} | user 「${cell(maskEmail(said))}」 | （解決了哪些問題） | （沿用哪些約束） | active |`,
      );
    }
    o.data.approved = approved;
    extra = `${approved}；使用者：「${maskEmail(said)}」${note ? "；" + note : ""}`;
    statusNote = extra;
    if (cfg.rules.todoGate && isOtherComputer()) warn("這台是別台電腦：交辦門檻不在這裡檢查（別台不記交辦）。主電腦合併之後，總控要確認這張工單對得上一筆「已開單」的交辦。");
    logConsent(`批准工單 ${o.id}（${approved}）`, said);
  }
  if (from === "reviewed" && to === "accepted") {
    const said = needSaid(flags, "收下工單");
    if (cfg.rules.pmGate && !reviewPassed(o, "review-done")) block(`${o.id} 沒有完成複查通過的紀錄。`, nextStep(cfg, o));
    const stale = controlHandoffStale(cfg, win);
    if (stale) block(`${stale}。總控是唯一做批准、收下、合併的窗口，交接沒跟上，對話壓縮後接手的 AI 會照舊的「下一步」做。`, `先更新總控的交接：doc/skills/${win}/交接.md（做到哪、下一步、手上的工單；「最後更新」那一行要改），再跑一次`);
    const probs = evidenceProblems(o, cfg);
    if (probs.length) block(`證據不齊，不能收下：\n  - ${probs.join("\n  - ")}`, "缺哪一段就由該做的窗口補跑；補不回來就退回重新規劃");
    extra = `使用者：「${maskEmail(said)}」${note ? "；" + note : ""}`;
    statusNote = extra;
    logConsent(`收下工單 ${o.id}`, said);
  }
  if (from === "accepted" && to === "done") {
    if (!isMain()) block(`done 的意思是「改動已經由 kh receive 合併進主線」，要在主電腦上做；這台（${computerName()}）不是主電腦。`, "由主電腦的總控在合併之後做");
    const probs = onMainProblems(cfg, o);
    if (probs.length) block(`${o.id} 的改動還沒在主線上：\n  - ${probs.join("\n  - ")}`, `先送分支、合併：kh submit --topic <主題> --window <做事的窗口們，逗號分開> --said "…" --what "…" --checks "…" → 使用者說可以 → kh receive --branch <分支> --said "…" --window control，再跑一次`);
    // 使用者同意合併的原話：kh receive 把它寫在合併 commit 的說明裡；找不到（例：不是 kh receive 合併的）就要 --said
    const merged = mergeSaid(cfg, o);
    const said = flags.said !== undefined && flags.said !== true ? needSaid(flags, "把工單設成 done") : merged;
    if (!said) die(`找不到合併這張工單時使用者同意的原話（帶著 ${o.id} 的合併 commit 說明裡沒有「使用者原話：「…」」）。加上 --said "<使用者同意合併時說的字>" 再跑一次`, 2);
    extra = `合併時使用者：「${maskEmail(said)}」${note ? "；" + note : ""}`;
    statusNote = extra;
  }
  finish(`${from} → ${to}${extra ? colonBefore(extra) + extra : ""}`);
  if (from === "reviewed" && to === "accepted") markControlAct(win);
  // 開單（批准）之後：先問使用者這張工單的分支名（設計契約 §12.6）。不擋，沒問就用預設的名字
  if (from === "proposed" && to === "approved" && !String(o.data.branch || "").trim()) say(`  下一步之前：先問使用者這張工單之後的分支要叫什麼（kh branch name ${o.id} --window control 印建議和要問的那一題；他沒意見就用建議的名字記下來）`);
  if (to === "done") {
    const { closed, open } = closeForOrder(o.id, `${o.id} 已經合併進主線（done）`);
    if (closed.length) ok(`對應的交辦自動結案：${closed.join("、")}`);
    else if (todosForOrder(o.id).some((t) => t.status === ST.order)) say("  對應的交辦還對到別張沒做完的工單，先不結案。");
    // 還開著的派工紀錄不關，印出來；照舊留在對方的簡報和總控的【派出去還沒核對的】，等總控核對後記已收到
    for (const tid of closed) {
      const left = open.filter((x) => x.todoId === tid);
      if (left.length) warn(`${tid} 自動結案；還有派工沒記已收到：${left.map((x) => `${x.rec.id} → ${windowName(cfg, x.rec.to)}`).join("、")}（核對那個窗口的回報後：${left.map((x) => `kh dispatch --received ${x.rec.id} --from ${x.rec.to} --window control`).join("；")}）`);
    }
    commitInternal(cfg, `紀錄:${o.id} 完成（done）`, [rel(o.file), `doc/data/test-evidence/${o.id}/evidence.json`]);
    say("  記得在 docs/TASKS.md 把這張工單登記成完成（那個檔由總控維護，下一批文件一起送分支）。");
  }
  footerOrder(cfg, win, o);
  return 0;
}

function orderNote(argv) {
  const { flags, pos } = parseArgs(argv);
  const cfg = loadConfig();
  needSchema(cfg);
  const o = needOrder(pos[0]);
  // 會把「是誰寫的」記進工單：任何階段都要 --window；正式運作時還要有效的認領
  const win = actor(cfg, flags, { what: "在工單記一行（kh order note）" });
  const text = need(flags, "text", "內容");
  record(o, win, maskEmail(text).replace(/\r?\n/g, " / "));
  saveOrder(o);
  ok(`${o.id} 記了一行`);
  return 0;
}

// ---------- dispatch ----------
export async function dispatch(argv) {
  const { flags, pos } = parseArgs(argv);
  const cfg = loadConfig();
  needSchema(cfg);
  const win = actor(cfg, flags, { roles: ["control"], what: "派工（kh dispatch）" });
  // --- 核對完回報、但沒有下一棒要派：把那一筆派工紀錄關掉 ---
  if (flags.received !== undefined) return dispatchReceived(cfg, win, flags, pos);
  const to = need(flags, "to", "派給哪個窗口");
  const w = needWindow(cfg, to);
  // 建議的模型層級：只是建議誰來跑，不放行也不擋任何門檻；只有「不能用輕量」的那幾棒會擋 --tier light
  const tier = flags.tier === undefined ? "" : String(flags.tier === true ? "" : flags.tier).trim();
  if (flags.tier !== undefined && !TIERS[tier]) die("--tier 只能是 strong（最強）/ mid（中階）/ light（輕量）", 2);
  const tierLine = tier ? `建議層級：${tierLabel(tier)}（${tier}）` : "";
  // --- 撤回工單的派工（例：使用者把這一棒改到別台電腦做）---
  if (flags.withdraw !== undefined) return dispatchWithdraw(cfg, win, w, to, flags, pos);
  // --- 不需要工單的派工 ---
  if (flags.task !== undefined) {
    const task = need(flags, "task", "要做的事，一句話");
    if (pos[0]) die("--task 是不需要工單的派工，前面不要再寫工單編號", 2);
    // 要讓新的這一次取代同一筆交辦、同一個窗口還開著的那一筆，總控要明講 --replaces D-NNNN
    const replaces = flags.replaces === undefined ? "" : need(flags, "replaces", "這一次取代哪一筆派工紀錄（D-NNNN；要是同一筆交辦、同一個窗口、還開著的）").toUpperCase();
    if (tier === "light" && to === "product-manager") block(`--tier light 不能派給${windowName(cfg, "product-manager")}：它做的每一棒都是質問或複查（開工前質問、工單質問、完成複查、美術檢查），要判斷嚴重度、找漏洞，派給輕量的做不準。`, `改用 --tier mid 或 --tier strong 再派一次：kh dispatch --task "…" --to product-manager --tier mid${flags.todo !== undefined && flags.todo !== true ? ` --todo ${flags.todo}` : ""} --window control`);
    const db = loadTodo();
    let t = null;
    const other = isOtherComputer();
    if (other) {
      // 別台電腦不記交辦：不要求 --todo、不改交辦清單；給了 --todo 就只拿來帶使用者原話
      if (flags.todo !== undefined && flags.todo !== true) t = findTodo(db, String(flags.todo));
      warn("這台是別台電腦：不記交辦（交辦清單沒有改）。使用者在這台交代的事，送分支時寫進 kh submit 的 --todo，由主電腦的總控合併時登記。派工紀錄記在這台的 .kickoff/dispatches.json，對方在這台的開工簡報看得到。");
    } else if (cfg.rules.todoGate || flags.todo !== undefined) {
      const tid = need(flags, "todo", "這件事對應交辦清單的哪一筆，例 T-0003（kh todo list --open 看有哪些）；rules.todoGate 開著時必填");
      t = findTodo(db, tid);
      if (!t) block(`交辦清單沒有 ${tid}。`, `kh todo list --open 看有哪些；還沒記就先 kh todo add --text "<使用者原話>" --window control`, 2);
      if (t.status === ST.done) block(`${t.id} 已經結案了。`, '這是新的事就另外 kh todo add --text "<使用者原話>" --window control');
    }
    if (replaces) {
      const why = replaceProblem(t, to, replaces);
      if (why) block(`--replaces ${replaces} 不能用：${why}。`, `kh todo list 看這一筆交辦開著的派工派給誰；不是要取代就不要帶 --replaces（舊的照舊開著，核對後各自記已收到）`);
    }
    // 跟工單的派工單同一個骨架（設計契約 §8、總控技能 §4.1）
    const sheet = [
      `【派工】${maskEmail(task)}（不需要工單；派給 ${w.name}（${to}））`,
      `使用者原話：${t ? `「${t.text}」（${t.id}）` : "（沒有對應的交辦）"}`,
      ...(tierLine ? [tierLine] : []),
      `要做：\n1. ${maskEmail(task)}\n2. 做的過程有要使用者決定的事，寫進回報單交給總控去問，不要自己猜。`,
      `範圍：照你的可改範圍（kh window claim ${to} --window ${to} 的簡報有列）；這件事不改產品程式和正式測試（要改就得開工單）。暫存放 doc/data/scratch/${to}/，用完清掉。`,
      `完成標準：回報單交回總控；輸出放 doc/data/outputs/${to}/`,
      `跟誰有關：派工 ${windowName(cfg, "control")}${t ? `；對應的交辦 ${t.id}` : ""}；沒有工單`,
      "做完：更新自己的 交接.md，照回報單回報總控（不要 commit、不要推送）",
    ].join("\n");
    // 派工紀錄：每一次派工都記一筆（對方的開工簡報【派給你還沒回報的】看得到全文）；舊的不會自動關掉，只有 --replaces 指的那一筆記「被取代」
    const { rec, closed, sameOpen, stillOpen } = recordDispatch(db, t, { to, task: maskEmail(task), text: sheet, by: win, tier, replaces });
    if (t && !other) {
      if (t.status === ST.order) {
        // 已經開單的交辦（例：開工前質問派給產品經理）：分類不改回「已派工」，只在歷程記一筆（不然批准工單時會對不上「已開單」）
        (t.history ||= []).push({ at: nowSec(), from: t.status, to: t.status, note: `另外派了 ${to} 做 ${maskEmail(task)}（${rec.id}）` });
        say(`  ${t.id} 已經是「${ST.order}」（對到 ${t.order || "工單"}）：分類不改，只在歷程記一筆「另外派了 ${to} 做這件事」。`);
      } else {
        (t.history ||= []).push({ at: nowSec(), from: t.status, to: ST.task, note: `派給 ${to}:${task}（${rec.id}）` });
        t.status = ST.task;
        t.to = to;
        t.note = maskEmail(task);
      }
      t.controlAt = nowSec();
    }
    if (!other) saveTodo(db);
    say(sheet);
    say(`\n（派工紀錄 ${rec.id}${t ? `，交辦 ${t.id}` : "，沒有對應的交辦"}${closed.length ? `；這一筆取代 ${closed.join("、")}（${closed.join("、")} 記成「被 ${rec.id} 取代」，對方的簡報不再列）` : ""}。指令不會幫忙傳話：把上面這段傳給那個窗口；它重跑 kh window claim ${to} --window ${to} 也會在簡報的【派給你還沒回報的】看到全文。）`);
    // 同一筆交辦之前派給同一個窗口、還開著的：照舊開著，每一筆都要核對
    const same = (sameOpen || []).filter((d) => d.id !== rec.id);
    if (same.length) say(`  同一筆交辦之前派給 ${to}、還開著的派工（照舊開著，這一次沒有取代它）：${same.map((d) => d.id).join("、")}。每一筆都要核對後各自記已收到（kh dispatch --received D-NNNN --from ${to} --window control）；要讓新的取代舊的，派的時候帶 --replaces D-NNNN`);
    // 同一筆交辦派給別的窗口、還開著的：照舊開著（那個窗口還沒回報），提醒總控核對完再關
    if (stillOpen && stillOpen.length) say(`  同一筆交辦派給別的窗口、還開著的派工（照舊開著，不會因為這一次而關掉）：${stillOpen.map((d) => `${d.to}（${d.id}）`).join("、")}。核對完那個窗口的回報再關：kh dispatch --received ${t.id} --from <那個窗口 id> --window control`);
    // 下一步一律是「核對後記已收到」（用這一筆派工紀錄的編號），不直接叫人 kh todo done
    const recvCmd = `kh dispatch --received ${rec.id} --from ${to} --window control`;
    const nextTxt = `${windowName(cfg, to)}做這件事並回報；核對後記已收到：${recvCmd}${other ? "，再回報主電腦的總控（別台不記交辦）" : t && t.status === ST.order ? `（${ORDERED_NO_TODO_DONE}）` : ""}`;
    footer(cfg, win, t ? `${t.id} 現在是 ${t.status}` : "派了一件不需要工單的事", nextTxt);
    return 0;
  }
  // --- 工單的派工 ---
  if (flags.replaces !== undefined) die("--replaces 只用在不需要工單的派工（kh dispatch --task \"…\" --to <窗口> --todo T-NNNN --replaces D-NNNN --window control）", 2);
  const o = needOrder(pos[0]);
  const st = o.data.status;
  let plan = dispatchPlan(cfg, o);
  // rules.tddGate 關著：approved 的工單也可以直接派給 lead 做綠（不先紅；證據會記「沒有先紅」）
  if (!cfg.rules.tddGate && st === "approved" && to === o.data.lead) plan = { to: o.data.lead, for: "green" };
  // rework：完成複查或驗收發現「測試漏了」時，也可以先派副工程師補測試（這一棒不跑關卡指令；補完再派 lead 做綠）
  if (st === "rework" && to === o.data.support) plan = { to: o.data.support, for: "tests" };
  if (!plan) block(`${o.id} 現在是 ${st}，這個狀態沒有要派的關卡。`, st === "accepted" ? `${nextStep(cfg, o)}。這張工單現在沒有下一棒可以派；要請某個窗口單獨跑測試或查東西，用 kh dispatch --task "…" --to <窗口> --todo T-NNNN --window control` : nextStep(cfg, o));
  if (plan.to !== to) block(`${o.id} 現在是 ${st}，這一棒是「${GATE_NAMES[plan.for]}」，該派給 ${windowName(cfg, plan.to)}，不是 ${windowName(cfg, to)}。`, `kh dispatch ${o.id} --to ${plan.to} --window control`);
  if (tier === "light") {
    // 不能用輕量的：任何質問和複查、獨立驗收（要判斷、要找反例）
    if (["review-order", "review-ui", "review-done", "verify"].includes(plan.for) || to === "product-manager") block(`--tier light 不能用在「${GATE_NAMES[plan.for]}」這一棒：質問、複查、美術檢查、獨立驗收要判斷和取捨、要找漏洞和反例，派給輕量的做不準。驗的那一方用的層級不能低於寫的那一方。`, `改用 --tier mid 或 --tier strong 再派一次：kh dispatch ${o.id} --to ${to} --tier mid --window control`);
    // 寫紅、實作、補測試可以用輕量，但工單要已經被質問過（單寫得夠清楚，輕量的才能照單做）
    if (!reviewPassed(o, "review-order")) block(`--tier light 只能用在工單質問已經通過的工單：${o.id} 這次還沒有工單質問通過的紀錄，單還沒被質問過，輕量的照著做會猜。`, `改用 --tier mid 或 --tier strong：kh dispatch ${o.id} --to ${to} --tier mid --window control`);
  }
  const sec = (h) => sectionText(o.body, h) || "（工單沒寫）";
  const id = o.id;
  const T = {
    "review-order": { todo: `1. kh review start ${id} --kind order --window ${to}（產生質問紀錄）。\n2. 照驗證包的「工單質問」逐面向質問：只提問題和證據，不動手改工單。\n3. 填完：kh review submit ${id} --kind order --result pass|changes --independence subagent|window|self --window ${to}。`, scope: `只改 doc/data/reviews/${id}/；不改工單、規格、程式、測試`, done: "質問紀錄完整；結論是「通過」或「要修改」（要修改會把工單退回 draft）" },
    red: { todo: `1. 照工單的「測試計畫」寫測試（每條驗收條件至少一個；含邊界和失敗路徑）。寫之前先跑一次全套測試，記下原本就紅的。\n2. kh test red ${id} --window ${to} -- <只跑這張工單測試的指令>：要看到它失敗，而且是因為功能還沒做而失敗。`, scope: `只改 ${o.data.scope_tests}；不要動 ${o.data.scope_src}`, done: `工單狀態變成 red，證據在 doc/data/test-evidence/${id}/` },
    green: { todo: `1. 照工單的「實作步驟」做，最小變更。\n2. kh test green ${id} --window ${to} -- <跟紅同一條指令>：要全部通過。\n3. 更新 docs/CODE_INDEX.md、docs/DEV_LOG.md。`, scope: `只改 ${o.data.scope_src}（和 docs/CODE_INDEX.md、docs/DEV_LOG.md）；不要動 ${o.data.scope_tests}`, done: "工單狀態變成 green" },
    verify: { todo: `1. 乾淨地重跑全套：kh test verify ${id} --window ${to} -- <checks.test 的全套指令>。\n2. 對照驗收條件逐條看；找反例和邊界（可以在測試範圍裡補測試）。人工檢查的步驟照測試計畫做，沒過用 --manual-fail "<哪一步、看到什麼>"。${isManual(o) ? `\n   這張工單有人工檢查的步驟（manual: true）：做完把人工檢查的紀錄（照哪幾步做、看到什麼、截圖檔名）寫成一個檔放進 doc/data/test-evidence/${id}/，跟全套測試一起下：kh test verify ${id} --window ${to} --manual-pass <人工檢查紀錄檔> -- <checks.test 的全套指令>（兩個都沒帶會被擋；完成複查會查這份紀錄）。` : ""}\n3. 更新 docs/TEST_REPORT.md、docs/SELF_CHECK.md。`, scope: `只改 ${o.data.scope_tests}、docs/TEST_REPORT.md、docs/SELF_CHECK.md（人工檢查的截圖和紀錄放 doc/data/test-evidence/${id}/）；不要動 ${o.data.scope_src}`, done: "工單狀態變成 verified（沒過會變 rework，寫清楚哪一條沒過、怎麼重現）" },
    tests: { todo: `1. 照完成複查（或驗收）寫的缺陷，在 ${o.data.scope_tests} 補測試（漏掉的驗收條件、邊界、失敗路徑）。\n2. 補的測試要先看到它失敗（功能還沒修好時）：自己跑一次，把指令和結果寫進回報單。這一棒不用跑關卡指令（kh test）。\n3. 補完回報總控；總控再派 lead 做綠（kh test green），之後派你獨立驗收（kh test verify）。`, scope: `只改 ${o.data.scope_tests}；不要動 ${o.data.scope_src}`, done: "補的測試在測試範圍裡、回報單寫了補了哪些、跑出來的結果；工單狀態留在 rework（下一棒是 lead 做綠）" },
    "review-ui": { todo: `1. kh review start ${id} --kind ui --window ${to}（產生美術檢查紀錄）。\n2. 照美術包十四個面向逐一檢查，每個面向都要有結論和證據；截圖、量到的數字等證據放 doc/data/design/reviews/${id}/。\n3. kh review submit ${id} --kind ui --result pass|defects --independence subagent|window|self --window ${to}。`, scope: `只改 doc/data/reviews/${id}/美術檢查.md（紀錄本身）和 doc/data/design/reviews/${id}/（截圖、量到的數字等證據）；不改程式`, done: "美術檢查通過；有缺陷會把工單退回 rework" },
    "review-done": { todo: `1. kh review start ${id} --kind done --window ${to}（產生功能驗證紀錄、方法涵蓋表、完成複查三份）。\n2. 要派子代理做哪幾項方法：kh review dispatch ${id} --methods <編號，編號> --window ${to}。\n3. 三份都填完：kh review submit ${id} --kind done --result pass|defects --independence subagent|window|self --window ${to}。`, scope: `只改 doc/data/reviews/${id}/ 和 docs/PRODUCT_REVIEW.md；不改程式、不改測試`, done: "三份紀錄完整；結果 pass → reviewed,defects → rework" },
  }[plan.for];
  // 同一棒已經派過、那之後還沒有關卡指令跑過：照樣記，但提醒（重複派會讓對方以為有兩件事）
  const again = hasDispatch(o, to, plan.for) ? findDispatch(o, to, plan.for) : null;
  addEvidence(o.id, { phase: "dispatch", window: win, to, for: plan.for, ...(tier ? { tier } : {}) });
  record(o, win, `派工給 ${w.name}（${to}）：${GATE_NAMES[plan.for]}，當時狀態 ${st}${tier ? `，建議層級：${tierLabel(tier)}` : ""}`);
  saveOrder(o);
  say(
    [
      `【派工】${id} ${o.data.title}（這一棒：${GATE_NAMES[plan.for]}）`,
      `使用者原話：${sec("使用者原話")}`,
      ...(tierLine ? [tierLine] : []),
      `要做：\n${T.todo}`,
      `範圍：${T.scope}`,
      `完成標準：${T.done}`,
      `跟誰有關：lead ${o.data.lead}、support ${o.data.support}、規劃 ${o.data.planner}${isUi(o) ? `、美術檢查 ${uiReviewer(o)}` : ""}；工單全文 ${rel(o.file)}（目前狀態 ${st}${o.data.approved ? "," + o.data.approved : ""}）`,
      "做完：更新自己的 交接.md，照回報單回報總控（不要 commit、不要推送）",
    ].join("\n"),
  );
  say("\n（指令不會幫忙傳話：把上面這段傳給那個窗口；它重跑 kh window claim <它的 id> --window <它的 id> 也會在簡報看到「已經派給你還沒做」。工單的派工記在工單的證據裡，沒有 D 編號、不用 kh dispatch --received：那個窗口跑完這一棒的關卡指令就算收到。）");
  if (again) say(`  ? 這一棒（${GATE_NAMES[plan.for]}）之前已經派給 ${windowName(cfg, to)} 了（${again.at || "時間沒記"}），那之後還沒有關卡指令跑過；這次照樣記了一筆。不是要重派就不用再派，告訴那個窗口以哪一次為準。`);
  footerOrder(cfg, win, findOrder(o.id));
  return 0;
}

/** kh dispatch WO-NNNN --withdraw --to <窗口 id> --note "<原因>" --window control：撤回派給那個窗口、還沒做的這一棒（簡報不再列「已經派給你還沒做」） */
function dispatchWithdraw(cfg, win, w, to, flags, pos) {
  const USE = 'kh dispatch WO-NNNN --withdraw --to <窗口 id> --note "<為什麼撤回，例：使用者改到別台電腦做>" --window control';
  if (flags.task !== undefined) die(`--withdraw 只用在工單的派工。不需要工單的派工要換人做，派新的時候帶 --replaces D-NNNN；不做了：核對後 kh dispatch --received D-NNNN --from <窗口> --window control。用法：${USE}`, 2);
  const note = flags.note === undefined || flags.note === true ? "" : String(flags.note).trim();
  if (!note) die(`撤回要寫原因（--note）。用法：${USE}`, 2);
  if (!pos[0]) die(`少了工單編號。用法：${USE}`, 2);
  const o = needOrder(pos[0]);
  // 跟派工同一套：tddGate 關著時 approved 直接派 lead 做綠；rework 時派 support 補測試
  let plan = dispatchPlan(cfg, o);
  if (!cfg.rules.tddGate && o.data.status === "approved" && to === o.data.lead) plan = { to: o.data.lead, for: "green" };
  if (o.data.status === "rework" && to === o.data.support) plan = { to: o.data.support, for: "tests" };
  const last = plan ? findDispatch(o, to, plan.for) : null;
  if (!last) block(`${o.id} 現在是 ${o.data.status}，沒有派給 ${windowName(cfg, to)}、還沒做的這一棒可以撤回。`, `kh order show ${o.id} 看派工紀錄；${nextStep(cfg, o)}`);
  addEvidence(o.id, { phase: "dispatch-withdrawn", window: win, to, for: plan.for, note: maskEmail(note) });
  record(o, win, `撤回派給 ${w.name}（${to}）的派工：${GATE_NAMES[plan.for]}（${maskEmail(note)}）`);
  saveOrder(o);
  say(`撤回了：${o.id} 這一棒（${GATE_NAMES[plan.for]}，${last.at || "時間沒記"} 派的）不再算派給 ${windowName(cfg, to)}。它的開工簡報不再列「已經派給你還沒做」；這一棒要做，得重新派過。原因記在工單的證據裡。`);
  footer(cfg, win, `${o.id} 現在是 ${o.data.status}`, `告訴 ${windowName(cfg, to)} 這一棒不用做了；之後要在這台做，重新派：kh dispatch ${o.id} --to ${plan.to} --window control`);
  return 0;
}

/** kh dispatch --received T-NNNN|D-NNNN --from <窗口 id> --window control：總控核對完那個窗口的回報、沒有下一棒要派時，關掉那一筆派工紀錄 */
function dispatchReceived(cfg, win, flags, pos) {
  const USE = "用法：kh dispatch --received T-NNNN --from <窗口 id> --window control（沒有對應交辦的派工用派工紀錄的編號：--received D-NNNN）";
  if (flags.task !== undefined || flags.to !== undefined || pos[0]) die(`--received 是「核對完回報」，不是派工：不要同時給 --task、--to 或工單編號。${USE}`, 2);
  const id = need(flags, "received", "交辦編號 T-NNNN，或沒有對應交辦時派工紀錄的編號 D-NNNN").toUpperCase();
  const from = need(flags, "from", "核對的是哪個窗口交回來的回報（當初派給誰）");
  needWindow(cfg, from);
  if (!/^(T|D)-\d{4}$/.test(id)) die(`--received 只收 T-NNNN 或 D-NNNN。${USE}`, 2);
  const db = loadTodo();
  const other = isOtherComputer();
  const note = `總控核對完 ${from} 的回報（kh dispatch --received）`;
  const hit = allDispatches(db).filter((x) => (id.startsWith("D-") ? x.rec.id === id : x.todoId.toUpperCase() === id) && x.rec.to === from);
  const open = hit.filter((x) => x.rec.status === "open");
  if (!open.length) block(`${id} 沒有派給 ${windowName(cfg, from)}、還開著的派工紀錄${hit.length ? "（找到的都已經關了）" : ""}。`, "kh todo list 看每筆交辦開著的派工派給誰；派給誰就用 --from <那個窗口 id>");
  // 用交辦編號收，那個窗口在這筆交辦上開著的派工不只一筆 → 擋（每一筆的回報要各自核對，不能一次全關）
  if (id.startsWith("T-") && open.length > 1) block(`${id} 派給 ${windowName(cfg, from)}、還開著的派工紀錄有 ${open.length} 筆：${open.map((x) => x.rec.id).join("、")}。每一筆的回報要各自核對，不能用交辦編號一次全關。`, `逐筆記已收到：${open.map((x) => `kh dispatch --received ${x.rec.id} --from ${from} --window control`).join("；")}`);
  const closed = [];
  for (const x of open) {
    if (x.where === "runtime") closed.push(...closeRuntimeDispatches((d) => d.id === x.rec.id, note, win));
    else closed.push(...closeDispatches([x.rec], note, win));
  }
  if (!other && open.some((x) => x.where !== "runtime")) {
    const t = id.startsWith("T-") ? findTodo(db, id) : null;
    if (t) {
      (t.history ||= []).push({ at: nowSec(), from: t.status, to: t.status, note: `${note}：關掉派工紀錄 ${closed.join("、")}` });
      t.controlAt = nowSec();
    }
    saveTodo(db);
  }
  ok(`關掉派工紀錄 ${closed.join("、")}（${id}，派給 ${from}）；${windowName(cfg, from)}的開工簡報不再列這一筆`);
  // 這筆交辦（給 D-NNNN 時，看那一筆派工紀錄屬於哪一筆交辦）
  const tid = id.startsWith("T-") ? id : open.find((x) => x.todoId)?.todoId || "";
  const t = tid ? findTodo(db, tid) : null;
  // 同一筆交辦還有別的開著的派工紀錄：列出來，等那幾筆回報、核對後一樣記已收到；這時不印 kh todo done
  const left = tid ? allDispatches(loadTodo()).filter((x) => x.todoId.toUpperCase() === tid.toUpperCase() && x.rec.status === "open") : [];
  if (left.length) {
    say(`  ${tid} 還有別的開著的派工紀錄：${left.map((x) => `${x.rec.id} → ${windowName(cfg, x.rec.to)}`).join("、")}`);
    footer(cfg, win, `${tid}${t ? ` 現在是 ${t.status}` : ""}，還有 ${left.length} 筆派工沒收回`, `等那幾筆回報、核對後一樣記已收到：${left.map((x) => `kh dispatch --received ${x.rec.id} --from ${x.rec.to} --window control`).join("；")}`);
    return 0;
  }
  footer(cfg, win, t ? `${t.id} 現在是 ${t.status}` : `${id} 已核對`, t && t.status === ST.task ? `確認做完就結案：kh todo done ${t.id} --note "<怎麼確認做完的>" --window control` : t && t.status === ST.order ? ORDERED_NO_TODO_DONE : "還沒結案的交辦：kh todo list --open");
  return 0;
}

// ---------- test ----------
const quote = (a) => (/[\s"&|<>^]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
const CMD_MISSING = /is not recognized as an internal or external command|command not found|: not found\b|無法辨識|不是內部或外部命令/i;
/** 紅的時候看起來是「環境壞了」而不是「功能還沒做」嗎？找不到的模組如果是產品程式範圍裡還沒寫的檔，那正是合理的紅 */
function envBroken(code, out, cfg, root) {
  if (code === 127 || code === 9009 || CMD_MISSING.test(out)) return true;
  const missing = [...out.matchAll(/Cannot find (?:module|package) ['"]([^'"]+)['"]/g)].map((m) => m[1]);
  // CommonJS 的 require 報的是相對路徑，要從「是誰 require 的」那個檔算起（錯誤訊息的 Require stack 第一行）
  const requirer = (/Require stack:\s*\r?\n\s*-\s*(.+)/.exec(out) || [])[1]?.trim();
  return missing.some((m) => {
    if (m.startsWith(".")) {
      if (!requirer) return false; // 不知道從哪裡算：相對路徑多半是專案自己的檔，不當成環境壞
      const r = rel(path.resolve(path.dirname(requirer), m), root);
      return r == null || !underAny(r, cfg.paths.src);
    }
    if (!/[\\/]/.test(m) || (!path.isAbsolute(m) && !/^file:/.test(m) && !/^[A-Za-z]:/.test(m))) return true; // 套件名（含 @scope/name）：沒安裝
    const r = rel(path.resolve(root, m.replace(/^file:\/\/\/?/, "")), root);
    return r == null || !underAny(r, cfg.paths.src); // 找不到的不是產品程式 → 測試自己或環境的問題
  });
}

/**
 * --manual-pass 給的人工檢查紀錄檔：要在這張工單的證據資料夾（doc/data/test-evidence/WO-NNNN/）裡、是檔案、不是空的；
 * 不能拿指令自己寫的檔（evidence.json、紅 / 綠 / 驗收的輸出檔）充數。路徑可以寫專案相對路徑，或只寫證據資料夾裡的檔名。回 { path, hash }
 */
function manualPassFile(o, arg) {
  const root = needRoot();
  const dir = EVIDENCE_DIR(o.id);
  const want = `doc/data/test-evidence/${o.id}/`;
  const cands = [path.resolve(root, arg), path.resolve(dir, arg)];
  const abs = cands.find((f) => exists(f)) || cands[0];
  const r = rel(abs);
  const how = `把人工檢查的紀錄（照哪幾步做、看到什麼、截圖檔名）寫成一個檔放進 ${want}，再帶 --manual-pass ${want}<檔名>`;
  if (r == null || !r.startsWith(want)) block(`--manual-pass 的檔要在這張工單的證據資料夾（${want}）裡；給的是 ${arg}。`, how);
  if (!exists(abs)) block(`找不到 --manual-pass 給的檔：${r}。`, how);
  if (!fs.statSync(abs).isFile()) block(`--manual-pass 給的不是檔案：${r}。`, how);
  const base = path.basename(abs);
  if (base === "evidence.json" || /^(red|green|verify)-\d{8}-\d{6}\.log$/.test(base)) block(`${r} 是指令自己寫的檔，不能當成人工檢查的紀錄。`, how);
  const buf = fs.readFileSync(abs);
  if (!buf.length || (!looksBinary(buf) && !(readText(abs) || "").trim())) block(`${r} 是空的：人工檢查的紀錄要寫照哪幾步做、看到什麼。`, how);
  return { path: r, hash: hashFile(abs) };
}

export async function test(argv) {
  const { flags, pos, rest } = parseArgs(argv);
  const cfg = loadConfig();
  needSchema(cfg);
  const [phase, id] = pos;
  const manual = flags["manual-fail"] !== undefined;
  // 人工檢查通過：紀錄檔放在這張工單的證據資料夾，指令記檔名和雜湊；一定要跟自動測試的驗收一起下（不能只交人工檢查就算驗收過）
  const manualPass = flags["manual-pass"] !== undefined;
  const USAGE = '用法：kh test red|green|verify WO-NNNN --window <id> -- <測試指令>；人工檢查通過：kh test verify WO-NNNN --window <support> --manual-pass <證據資料夾裡的人工檢查紀錄檔> -- <測試指令>；人工檢查沒過：kh test verify WO-NNNN --window <support> --manual-fail "<哪一步沒過、看到什麼>"';
  if (!["red", "green", "verify"].includes(phase) || !id || (!rest.length && !manual)) die(USAGE, 2);
  if (manual && (phase !== "verify" || rest.length)) die("--manual-fail 只能用在 kh test verify，而且後面不接測試指令", 2);
  if (manualPass && phase !== "verify") die("--manual-pass 只能用在 kh test verify", 2);
  if (manualPass && manual) die("--manual-pass 和 --manual-fail 不能一起下：人工檢查通過就帶 --manual-pass <紀錄檔>，沒過就帶 --manual-fail \"<哪一步沒過、看到什麼>\"", 2);
  if (manualPass && (flags["manual-pass"] === true || !String(flags["manual-pass"]).trim())) die("--manual-pass 後面要接人工檢查紀錄檔（放在 doc/data/test-evidence/WO-NNNN/ 裡）", 2);
  const o = needOrder(id);
  const win = need(flags, "window", "做這個動作的窗口");
  needWindow(cfg, win);
  const st = o.data.status;
  const ev = currentEvidence(readEvidence(o.id));
  const who = phase === "green" ? o.data.lead : o.data.support;
  const what = { red: "「紅」", green: "「綠」", verify: "獨立驗收" }[phase];
  if (win !== who) block(`${what}由這張工單的 ${phase === "green" ? "lead" : "support"}（${windowName(cfg, who)}）做；你用的是 ${win}。`, "不要替別的窗口下它的關卡指令；這不是你的關，照回報單告訴總控");
  needClaim(cfg, win);
  let noRed = false;
  if (phase === "red") {
    if (!["approved", "red"].includes(st)) block(`工單現在是 ${st}。要先 approved（質問通過 + 使用者同意 + APPROVED-NNN）才能寫測試。`, nextStep(cfg, o));
  } else if (phase === "green") {
    const tdd = cfg.rules.tddGate !== false;
    if (!["red", "rework", "green", ...(tdd ? [] : ["approved"])].includes(st)) block(`工單現在是 ${st}。要先有「紅」（副工程師 kh test red）才能做「綠」。`, nextStep(cfg, o));
    if (!lastOf(ev, "red", true)) {
      if (tdd) block("找不到「紅」的證據：規矩是先紅再綠。", `先由 ${windowName(cfg, o.data.support)} 跑 kh test red ${o.id} --window ${o.data.support} -- <測試指令>`);
      noRed = true;
      warn("rules.tddGate 是 false：這次不檢查「紅」。證據會記「沒有先紅」，總控核對和完成複查時會看到。");
    }
  } else {
    if (!["green", "verified"].includes(st)) block(`工單現在是 ${st}。要先 green（lead 跑 kh test green）才能驗收。`, nextStep(cfg, o));
    const g = lastOf(ev, "green", true);
    if (!g) block("找不到「綠」的證據。", `先由 ${windowName(cfg, o.data.lead)} 跑 kh test green ${o.id} --window ${o.data.lead} -- <測試指令>`);
    if (g.window === win) block("驗收的窗口不能是做「綠」的那個窗口（寫的人和驗的人要分開）。", "由另一個窗口驗收");
  }
  if (cfg.rules.dispatchGate && !hasDispatch(o, win, phase)) block(`${o.id} 進到這一關之後，沒有一筆派給 ${windowName(cfg, win)} 做「${GATE_NAMES[phase]}」的派工紀錄。`, `等總控派工（總控：kh dispatch ${o.id} --to ${win} --window control）；派工單沒收到的話，重跑 kh window claim ${win} --window ${win} 看簡報`);
  // 人工檢查：manual: true 的工單，驗收要嘛帶 --manual-pass <紀錄檔>、要嘛帶 --manual-fail；舊工單沒有這個欄位當成 false
  let manualRec = null;
  if (phase === "verify") {
    if (isManual(o) && !manualPass && !manual) block("這張工單有人工檢查的步驟：做完把紀錄放進證據資料夾，帶 --manual-pass <檔>；沒過帶 --manual-fail", `kh test verify ${o.id} --window ${win} --manual-pass doc/data/test-evidence/${o.id}/<人工檢查紀錄檔> -- <測試指令>（人工檢查沒過：kh test verify ${o.id} --window ${win} --manual-fail "<哪一步沒過、看到什麼>"）`);
    if (o.data.manual === undefined && isUi(o)) warn(`${o.id} 是介面工單（ui: true），但工單檔頭沒有 manual 欄位（舊工單）：當成 manual: false，不要求人工檢查通過的紀錄。有人工檢查的步驟就請規劃師在檔頭加 manual: true，並帶 --manual-pass <檔>。`);
    if (manualPass) manualRec = manualPassFile(o, String(flags["manual-pass"]).trim());
  }
  // 改了不該改的檔（用 git 看實際被改的檔）：綠會擋，驗收只標注意
  const notes = [];
  if (noRed) notes.push("沒有先紅（rules.tddGate 是 false）");
  if (cfg.phase === "running") {
    const stray = strayChanges(cfg, o);
    if (stray.skipped) say("（這個資料夾不是 git 倉庫：略過「有沒有改到工單範圍以外的產品程式」的檢查）");
    else if (stray.files.length) {
      const msg = `有產品程式被改了，但不在任何進行中工單的範圍裡：${stray.files.slice(0, 8).join("、")}${stray.files.length > 8 ? " …" : ""}`;
      if (phase === "green") block(`${msg}。`, "把範圍以外的改動還原（或回報總控：請規劃師把範圍補進工單、重新批准），再跑一次");
      if (phase === "verify") notes.push("有工單範圍以外的產品程式被改了");
    }
  }
  const root = needRoot();
  const dir = EVIDENCE_DIR(o.id);
  const logAbs = path.join(dir, `${phase}-${stamp()}.log`);
  const src = scopeHash(scopeSrc(o), cfg.paths.src);
  const tests = scopeHash(scopeTests(o), cfg.paths.tests);
  const head = isRepo(root) ? gitOut(root, "rev-parse", "--short", "HEAD") : "";
  const line = manual ? "（人工檢查）" : rest.map(quote).join(" ");
  let r;
  if (manual) {
    const why = need(flags, "manual-fail", "哪一步沒過、看到什麼");
    r = { code: 1, out: `人工檢查沒過：${maskEmail(why)}\n` };
  } else {
    say(`執行：${line}`);
    r = runShell(line, root);
  }
  writeText(logAbs, `# ${o.id} ${phase}${manual ? "（人工檢查）" : ""}\n# 時間：${nowSec()}\n# 窗口：${win}  電腦：${computerName()}\n# 指令：${line}\n# 結束代碼：${r.code}\n# commit:${head || "（沒有）"}  程式範圍 ${src.count} 個檔  測試範圍 ${tests.count} 個檔\n\n${r.out}`);
  let expected = phase === "red" ? r.code !== 0 : r.code === 0;
  let why = "";
  if (phase === "red") {
    if (r.code === 0) why = "測試沒有失敗。紅的意思是「功能還沒做，所以測試一定要失敗」：確認測試真的有測到驗收條件。";
    else if (tests.count === 0) (expected = false), (why = `scope_tests（${o.data.scope_tests}）裡一個測試檔都沒有。先把測試寫進去。`);
    else if (envBroken(r.code, r.out, cfg, root)) (expected = false), (why = "看起來是指令或環境壞了（找不到指令、套件沒裝、或找不到的檔不在產品程式範圍裡），不是功能還沒做而失敗。先修好，讓測試是因為「功能還沒做」才失敗。");
  } else if (r.code !== 0) why = phase === "green" ? "測試沒有全部通過。" : manual ? "人工檢查沒過。" : "獨立驗收沒過。";
  const prev = phase === "green" ? lastOf(ev, "red", true) : phase === "verify" ? lastOf(ev, "green", true) : null;
  if (phase === "green" && prev && prev.testsHash !== tests.hash) notes.push("測試在「紅」之後改過");
  if (phase === "verify" && prev && prev.srcHash !== src.hash) notes.push("程式在「綠」之後改過");
  if (phase === "verify" && prev && prev.testsHash !== tests.hash) notes.push("測試在「綠」之後改過");
  addEvidence(o.id, { phase, window: win, command: line, code: r.code, expected, log: rel(logAbs), head, srcHash: src.hash, testsHash: tests.hash, flags: notes, ...(manual ? { manual: true } : {}), ...(manualRec ? { manualPass: manualRec } : {}) });
  if (manualRec) ok(`人工檢查通過的紀錄記進證據：${manualRec.path}（雜湊 ${manualRec.hash.slice(0, 12)}…；之後改了這個檔，完成複查會擋）`);
  let to = st;
  if (phase === "red" && expected) to = "red";
  if (phase === "green" && expected) to = "green";
  if (phase === "verify") to = expected ? "verified" : "rework";
  o.body = appendToSection(o.body, "證據", `- ${nowSec()} ${phase}${manual ? "（人工檢查）" : ""}（${win} @ ${computerName()}）：結束代碼 ${r.code}，${expected ? "符合預期" : "不符合預期"}；${rel(logAbs)}${manualRec ? `；人工檢查通過：${manualRec.path}` : ""}${notes.length ? "；注意：" + notes.join("、") : ""}`);
  if (to !== st) {
    o.data.status = to;
    record(o, win, `${st} → ${to}(kh test ${phase})`);
  }
  saveOrder(o);
  if (to !== st) addStatus(o.id, st, to, win, `kh test ${phase}`);
  say(`結束代碼 ${r.code}；輸出存在 ${rel(logAbs)}`);
  notes.forEach((f) => warn(`注意：${f}（已記進證據；總控核對和完成複查時會看）`));
  if (!expected) {
    say(`✖ ${why}`);
    if (phase === "verify") say("  工單退回 rework。回報總控：哪一條沒過、怎麼重現（附上面那個輸出檔）。");
    say(`  下一步：${nextStep(cfg, o)}`);
    return 1;
  }
  ok(`${o.id}:${phase} 通過${to !== st ? `，狀態 ${st} → ${to}` : ""}`);
  if (phase === "green") say("  記得更新 docs/CODE_INDEX.md、docs/DEV_LOG.md 和自己的 交接.md，再回報總控。");
  if (phase === "verify") say("  記得更新 docs/TEST_REPORT.md 和自己的 交接.md，再回報總控。");
  footerOrder(cfg, win, o);
  return 0;
}

// ---------- gate bypass ----------
export async function gate(argv) {
  const [sub, ...rest] = argv;
  const USAGE = '用法：kh gate bypass --window control --for <窗口 id> --reason "…" --said "…"';
  if (sub !== "bypass") die(USAGE, 2);
  const { flags } = parseArgs(rest);
  // 沒有「限時」：放行的只有「帶著這一筆 ENTROPY 的那一個 commit」，所以不收 --minutes
  if (flags.minutes !== undefined) die(`沒有 --minutes 這個選項：逃生口不是限時的，放行的只有「帶著這一筆 ENTROPY 的那一個 commit」。${USAGE}`, 2);
  const cfg = loadConfig();
  needSchema(cfg);
  const win = actor(cfg, flags, { roles: ["control"], what: "提交檢查的逃生口（kh gate bypass）" });
  const target = need(flags, "for", "要放行的窗口 id");
  needWindow(cfg, target);
  const reason = need(flags, "reason", "為什麼一定要繞過");
  const said = needSaid(flags, "提交檢查的逃生口");
  const eid = addEntropy(`${BYPASS_TITLE} ${target}`, [
    `時間：${nowSec()}，電腦 ${computerName()}`,
    `放行的窗口：${target}（${windowOf(cfg, target).name}）`,
    `原因：${maskEmail(reason)}`,
    `使用者原話：「${maskEmail(said)}」`,
    "放行的範圍：只有提交檢查第 ③ 項（改了產品程式但找不到工單），而且只有「帶著這一筆 ENTROPY 的那一個 commit」。金鑰、推送、主線保護、派工、複查、規格、迴圈的門檻都不放行",
    "收尾：（由總控補：改了什麼、有沒有補工單和測試）",
  ]);
  logConsent(`提交檢查的逃生口：放行 ${target}（${eid}）`, said, reason);
  ok(`記在 docs/ENTROPY_LOG.md(${eid})。這一筆要跟沒有工單的那些程式放在同一個 commit（同一次 kh submit），提交檢查第 ③ 項才會放行那一個 commit；之後的 commit 不放行。`);
  footer(cfg, win, `${eid} 已記錄`, `${windowName(cfg, target)}改完回報；總控送分支時把 docs/ENTROPY_LOG.md 跟那些程式一起送，事後補工單和測試，並把「收尾」那一行補完`);
  return 0;
}
