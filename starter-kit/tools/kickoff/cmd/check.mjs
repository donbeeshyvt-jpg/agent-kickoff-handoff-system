// kh check：一致性檢查（設計契約 §14 的 C01 ~ C25）。每一項沒過都印修法。--ci：跳過只跟這台電腦有關的項目。
import fs from "node:fs";
import path from "node:path";
import { P, say, exists, readText, readJson, parseArgs, loadConfig, repos, needRoot, isRepo, hooksDir, git, gitLines, walk, rel, scanSecrets, looksBinary, marker, hashFile, sealChainBroken, noComments, BASIC_WINDOWS, MARKER_FILE, CONFIG_FILE, SCHEMA, KH_SUBJECTS, runtime, writeJson, rangeCheck, GIT_HOOKS, GIT_HOOK_NAMES, clarifyMarks, CLARIFY_HINT, mdTables, mdSection, punctKey, halfPunct } from "../lib/core.mjs";
import { skillFile, personaFile, handoffInfo, memoryFile, allSkillVersions, readVersionTable, SKILLS_README, PERSONA_DIR, PERSONA_FILES, SHARED_DISCIPLINE, SKILL_PACKS, packOwner, requiredReads } from "../lib/windows.mjs";
import { listOrders, STATUSES, TYPES, REQUIRED_KEYS, AFTER_PROPOSED, AFTER_APPROVED, findApproval, evidenceProblems, realStatus, readEvidence, currentEvidence, lastOf, isUi, isManual } from "../lib/orders.mjs";
import { manualPassProblem, ATTACH_RE, ATTACH_FIX_STEPS, listPlans, planLog } from "./review.mjs";
import { readDevices, findDevice, DEVICES_FILE } from "../lib/devices.mjs";
import { shellProblems } from "../lib/agents.mjs";
import { readMethodChoices } from "../lib/records.mjs";
import { staleUnsorted, loadTodo, ordersOf, todosForOrder, todoFileProblems, ST } from "../lib/todo.mjs";
import { specGateProblems, specRevising } from "./spec.mjs";
import { loopGateProblems, listLoops, allApprovals, PORTFOLIO } from "./loop.mjs";

export const REQUIRED_DOCS = ["AGENTS.md", "docs/00_AI_CONTEXT_INDEX.md", "docs/02_SPEC_KIT_MAPPING.md", "docs/PROJECT_VISION.md", "docs/INTENT_TRACE.md", "docs/CONVERSATION_LOG.md", "docs/HANDOFF.md", "docs/TASKS.md", "docs/REQUEST_LOG.md", "docs/GOLDEN_RULES.md", "docs/CODE_INDEX.md", "docs/DEV_LOG.md", "docs/DECISION_LOG.md", "docs/ENTROPY_LOG.md", "docs/ARCHITECTURE.md", "docs/REQUIREMENTS.md", "docs/SELF_CHECK.md", "docs/TEST_REPORT.md", "docs/CONTROL_NOTES.md", "docs/DEV_METHOD.md", "docs/DESIGN_SYSTEM.md", "docs/PRODUCT_REVIEW.md", "docs/loops/LOOP_PORTFOLIO.md", "doc/skills/README.md", "doc/skills/_shared/away/SKILL.md", "doc/skills/_shared/記憶/MEMORY.md", "doc/_設備.md", "doc/data/README.md"];

// 只在簡體出現的高頻字（取樣，不是完整字表）
const SIMPLIFIED = "仓库执档贷专业实现进环时让这个们来过应该发问题简体转换质类别样线点边单语经编开级产学国务议给处标头报设计选择历继续结论号".split("");
const TEXT_EXT = /\.(md|mdx|txt|json|js|mjs|cjs|ts|tsx|jsx|py|go|rs|cs|java|rb|php|c|h|cpp|hpp|swift|kt|sh|ps1|yml|yaml|toml|html|css|vue|svelte|sql)$/i;
/**
 * 數一份檔裡還沒補完的「【待填】」記號（C08 用）。
 * 算：放在一行（或表格的一格、清單的一項、括號）最前面的，或後面直接接冒號 / 括號的（例「【待填】：…」「【待填】（主工程師：…）」）。
 * 不算：用「」或反引號包起來、只是在說明「有這種記號」的字（例：沒有「【待填】」）；HTML 註解和程式碼區塊裡的（註解另外由 <!-- 填：… --> 那一項抓）。
 */
export function fillMarks(text) {
  const MARK = "【待填】";
  let n = 0;
  let fence = false;
  for (const raw of noComments(String(text || "")).split(/\r?\n/)) {
    if (/^\s{0,3}(```|~~~)/.test(raw)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    for (let i = raw.indexOf(MARK); i >= 0; i = raw.indexOf(MARK, i + MARK.length)) {
      const before = raw.slice(0, i);
      const prev = before.slice(-1);
      const quoted = prev === "「" || prev === "`" || (before.split("「").length > before.split("」").length) || before.split("`").length % 2 === 0;
      if (quoted) continue;
      const next = raw.charAt(i + MARK.length);
      const atStart = /^\s*(?:>\s*)*(?:[-*+]\s+|\d+\.\s+)?[(（]?\s*$/.test(before) || /\|\s*[(（]?\s*$/.test(before);
      if (atStart || /[:：(（]/.test(next)) n++;
    }
  }
  return n;
}
/**
 * C23：合併進來的改動照提交檢查的規則重跑（core.rangeCheck）。跑過的結果只把「過了」記在這台的 .kickoff/range-ok.json,
 * 下次不用再跑；--ci（乾淨的環境）每次都跑。
 */
const RANGE_OK = () => runtime("range-ok.json");
export function markRangeOk(dir, base, head) {
  const list = readJson(RANGE_OK(), []) || [];
  const key = `${base}..${head}`;
  if (!list.includes(key)) writeJson(RANGE_OK(), [...list, key].slice(-2000));
}
function rangeOkCached(dir, base, head, ci) {
  const key = `${base}..${head}`;
  if (!ci && (readJson(RANGE_OK(), []) || []).includes(key)) return { ok: true, out: "" };
  const r = rangeCheck(dir, base, head);
  if (r.ok && !ci) markRangeOk(dir, base, head);
  return r;
}
/**
 * 開工訪談紀錄（doc/data/specs/開工訪談.md）：表格裡「狀態」欄寫著「待確認」的列（總控用建議值先填、使用者還沒確認的）。
 * 欄名照 tools/kickoff/templates/開工訪談.md（題號、題目、建議值、使用者原話、實際採用、狀態（已確認 / 待確認））；表頭的標點半形全形都認。
 * 狀態寫「已確認」的列，「使用者原話」要對得到 docs/CONVERSATION_LOG.md 的一筆（saidProblem），對不到也算待確認。
 * 不去猜哪些字是佔位字：認得的只有「他的原字」加查得到的 CONV 編號。
 * 回 { exists, template（開工包有沒有範本 tools/kickoff/templates/開工訪談.md）, pending: [{ no, q }] }
 */
export const KICKOFF_INTERVIEW = "doc/data/specs/開工訪談.md";
export const KICKOFF_INTERVIEW_TEMPLATE = "tools/kickoff/templates/開工訪談.md";
/** 對話紀錄（kh log-prompt 寫的）。開工訪談「已確認」要對得到這裡的一筆 */
export const CONV_LOG = "docs/CONVERSATION_LOG.md";
/**
 * 對話紀錄的每一筆：Map(編號 → 內容)。照 core.logConversation（kh log-prompt、kh todo add）寫的格式：
 * 「### <時間> — CONV-NNN(<窗口> @ <電腦>)」一行開頭；內容是底下到下一個標題之前的每一行
 * （「> 他的原字」，帶 --question 時另外三行「- 回答的題目：…」「- 當時的選項：…」「- 怎麼問的：…」）。標題那一行不算內容。
 */
export function convEntries(text) {
  const map = new Map();
  let cur = null;
  for (const l of String(text || "").split(/\r?\n/)) {
    const h = /^###\s.*—\s*(CONV-[A-Za-z0-9_-]+?)(?=[(（\s]|$)/.exec(l);
    if (h) {
      cur = h[1];
      if (!map.has(cur)) map.set(cur, "");
      continue;
    }
    if (/^#{1,6}\s/.test(l)) {
      cur = null;
      continue;
    }
    if (cur) map.set(cur, `${map.get(cur)}${l}\n`);
  }
  return map;
}
/** 比對原話用的樣子：NFKC（全形半形標點統一）、標點換成半形、拿掉所有空白 */
const convKey = (s) => halfPunct(String(s ?? "").normalize("NFKC")).replace(/\s+/g, "");
/**
 * 一筆對話紀錄裡「使用者說的那一段」：只取「> 」開頭的那幾行（kh log-prompt 記的他的原字），
 * 不含 --question 記的「回答的題目」、--options 記的「當時的選項」、--asked-by 記的「怎麼問的」。
 */
export const convSaid = (content) => String(content || "").split(/\r?\n/).filter((l) => /^>/.test(l)).map((l) => l.replace(/^>\s?/, "")).join("\n");
/** 寫在格子裡的對話紀錄編號：只認 CONV-<數字>（範本的 CONV-NNN 不是編號） */
const convIds = (s) => [...new Set([...String(s || "").matchAll(/CONV-(\d+)(?![A-Za-z0-9_-])/g)].map((m) => `CONV-${m[1]}`))];
/**
 * 「已確認」那一列的「使用者原話」對不對得到對話紀錄。三件事都要對：
 * 1. 有 CONV-<數字>，而且 docs/CONVERSATION_LOG.md 找得到那一筆（寫了好幾個，每一個都要找得到）；
 * 2. 有一段用「」包起來的字，去掉空白之後至少一個字（好幾段的話每一段都是）；
 * 3. 每一段「」裡的字（去掉空白、全形半形標點統一）等於寫的那幾筆其中一筆「使用者說的那一段」整段（convSaid：
 *    只比對他說的字，題目、選項、怎麼問的不算；把題目原文抄進「」對不到）。要整句相等，
 *    只抄其中一部分（「好」切自「同一個倉庫就好」）不算；kh log-prompt 記的時候截斷、遮掉的，以紀錄裡記下來的字為準。
 * 整格只收「「他的原字」（CONV-<數字>）」一段或好幾段，段與段之間只能是「、」或空白；「」外面有任何別的字
 * （例「他沒回答「…」」、後面接一句說明）都不算；每一段「」要等於緊接在它後面的那一個編號那一筆。
 * conv：convEntries 的結果；對話紀錄不存在給 null。對得到回 ""，對不到回原因。
 */
export function saidProblem(said, conv) {
  if (!conv) return `找不到對話紀錄（${CONV_LOG}）：使用者的回答要先用 kh log-prompt 記，再照「他的原字」（CONV-NNN）寫`;
  const s = String(said || "");
  const ids = convIds(s);
  if (!ids.length) return "沒有對話紀錄的編號：要寫「他的原字」（CONV-NNN），編號是 kh log-prompt 記下的那一筆";
  const miss = ids.filter((id) => !conv.has(id));
  if (miss.length) return `${miss.join("、")} 在 ${CONV_LOG} 找不到`;
  if (!/「[^「」]*」/.test(s)) return "沒有用「」包起來的原話：要照抄他的原字，用「」包起來";
  // 整格只收「「他的原字」（CONV-NNN）」一段或好幾段（段與段之間只能是「、」或空白），格子裡有任何別的字就不算
  if (!SAID_CELL_RE.test(s)) return `「使用者原話」整格只能寫「他的原字」（CONV-NNN）（好幾段用「、」或空白隔開），「」和編號以外不能有別的字；現在是「${s.trim()}」`;
  for (const m of s.matchAll(new RegExp(SAID_SEG.source, "g"))) {
    const q = m[1];
    const id = `CONV-${m[2]}`;
    const k = convKey(q);
    // 只有標點、符號（例「，」「……」）也不算一個字：只有標點的話，任何一筆裡都找得到（自己試出來的寫法）
    if (!/[\p{L}\p{N}]/u.test(k)) return "「」裡面是空的（只有空白或標點不算字）：要照抄他的原字";
    // 每一段「」等於緊接在它後面的那一個編號那一筆使用者說的整段
    if (convKey(convSaid(conv.get(id))) !== k) {
      // 看不見的控制字元（例：用程式填表時 \a 被當成跳脫，變成響鈴字元）：講出來，不然只看得到「對不到」
      const ctl = [...new Set([...q].filter((ch) => { const c = ch.codePointAt(0); return c <= 8 || c === 11 || c === 12 || (c >= 14 && c <= 31) || c === 127 || (c >= 0x200b && c <= 0x200f) || c === 0x2028 || c === 0x2029 || c === 0xfeff; }).map((ch) => `U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`))];
      return `「${q}」跟 ${id} 那一筆使用者說的話不是同一句（「」裡要等於那一筆記下的他說的整段，只抄一部分不算；只比對他說的字，題目、選項不算）：照 ${CONV_LOG} 那一筆記下來的字整句抄${ctl.length ? `。這一段有看不見的字元 ${ctl.join("、")}（常見原因：用程式填表時反斜線被當成跳脫，例 \\a 變成響鈴字元），用改檔工具照紀錄的字重抄` : ""}`;
    }
  }
  return "";
}
/** 「使用者原話」一段的寫法：「他的原字」（CONV-<數字>）（括號全形半形、中間可以有空白） */
const SAID_SEG = /「([^「」]*)」\s*[（(]\s*CONV-(\d+)\s*[)）]/;
const SAID_CELL_RE = new RegExp(`^\\s*${SAID_SEG.source}(?:(?:\\s*、\\s*|\\s+)${SAID_SEG.source})*\\s*$`);
/** 狀態只能是這兩種（去掉前後空白之後完全相等） */
const IV_STATES = ["已確認", "待確認"];
/**
 * 「待確認的項目」那一節「收掉了沒」只認一種寫法：「已確認：「他的原字」（CONV-<數字>）」（冒號、括號全形半形都收）；
 * 後面那一段跟題目表「使用者原話」用同一個函式查（saidProblem：編號找得到、「」裡等於那一筆使用者說的整段）
 */
const IV_CLOSED_RE = /^已確認\s*[:：]\s*(「[^「」]*」\s*[（(]\s*CONV-\d+\s*[)）])$/;
const PENDING_SECTION = "待確認的項目";
/** 開工包範本（tools/kickoff/templates/開工訪談.md）的題號：讀不到回 null */
export function interviewTemplateNos() {
  const t = readText(P(...KICKOFF_INTERVIEW_TEMPLATE.split("/")));
  if (t == null) return null;
  const nos = [];
  for (const tb of mdTables(noComments(t))) {
    const no = tb.header.findIndex((h) => punctKey(h).replace(/`/g, "").startsWith("題號"));
    if (no < 0 || tb.header.findIndex((h) => punctKey(h).startsWith("狀態")) < 0) continue;
    for (const r of tb.rows) if ((r[no] || "").trim()) nos.push((r[no] || "").trim());
  }
  return nos.length ? nos : null;
}
/** 開工包範本有沒有「待確認的項目」那一節：範本讀不到回 null */
export function interviewTemplateHasPending() {
  const t = readText(P(...KICKOFF_INTERVIEW_TEMPLATE.split("/")));
  if (t == null) return null;
  return mdSection(noComments(t), PENDING_SECTION, 2, (x) => x) != null;
}
/** 回 { exists, template（開工包有沒有範本）, pending: [{ no, q }], notes（只提醒、不擋的話） } */
export function interviewPending() {
  const t = readText(P(...KICKOFF_INTERVIEW.split("/")));
  const template = exists(P(...KICKOFF_INTERVIEW_TEMPLATE.split("/")));
  const notes = [];
  if (t == null) return { exists: false, template, pending: [], notes };
  const pending = [];
  const seenNos = new Set();
  let qTables = 0;
  // 已確認要對得到對話紀錄；對話紀錄不存在 → 已確認的列全部算還沒確認
  const convText = readText(P(...CONV_LOG.split("/")));
  const conv = convText == null ? null : convEntries(convText);
  const body = noComments(t);
  // 「待確認的項目」那一節的標題在、卻找不到有「收掉了沒」欄的表 → 算還沒收掉（表被改名、刪掉、改寫成清單都一樣）
  const pendSec = mdSection(body, PENDING_SECTION, 2, (x) => x);
  // 範本有這一節、專案這一份整節不見了（標題被刪掉）→ 算還沒確認；範本讀不到就不查（跟題號同一條規矩）
  const tplPending = interviewTemplateHasPending();
  if (pendSec == null && tplPending) pending.push({ no: "開工訪談紀錄", q: "少了『待確認的項目』那一節：範本有這一節，沒有待確認的項目也要留著標題和表" });
  if (pendSec != null && !mdTables(pendSec).some((tb) => tb.header.some((h) => punctKey(h).replace(/`/g, "").startsWith("收掉了沒")))) pending.push({ no: PENDING_SECTION, q: "找不到待確認項目的表：表頭要有『收掉了沒』" });
  for (const tb of mdTables(body)) {
    const col = (name) => tb.header.findIndex((h) => punctKey(h).replace(/`/g, "").startsWith(name));
    const st = col("狀態");
    const no = col("題號");
    const q = col("題目");
    const said = col("使用者原話");
    const closed = col("收掉了沒");
    // 範本最後一節「待確認的項目」：任何一格有字的列都算一項（不管第一格有沒有字）；「收掉了沒」只認「已確認：「他的原字」（CONV-<數字>）」，
    // 原話跟題目表一樣要對得到那一筆（範本：這一節還有沒收掉的，不能記開工規劃的批准）
    if (st < 0 && closed >= 0) {
      tb.rows.forEach((r, i) => {
        if (!r.some((c) => (c || "").trim())) return;
        const v = (r[closed] || "").trim();
        const m = IV_CLOSED_RE.exec(v);
        const said = m ? saidProblem(m[1], conv) : "";
        const why = !m ? `「收掉了沒」只能寫「已確認：「他的原字」（CONV-NNN）」：「」裡照 ${CONV_LOG} 那一筆記下來的字整句抄，CONV-NNN 是那一筆的編號；現在是「${v}」` : said ? `「收掉了沒」的原話對不到對話紀錄：${said}` : "";
        if (why) pending.push({ no: (r[0] || "").trim() || `待確認的項目第 ${i + 1} 列`, q: `待確認的項目那一節還沒收掉（${why}）` });
      });
      continue;
    }
    if (st < 0) continue;
    // 有「狀態」欄、卻少了「題號」或「使用者原話」欄：欄名被改掉，這張表照規矩讀不了 → 算還沒確認（不能因為找不到欄就跳過）
    if (no < 0 || said < 0) {
      pending.push({ no: "訪談的題目表", q: `這張表有「狀態」欄，但表頭少了${[no < 0 ? "『題號』" : "", said < 0 ? "『使用者原話』" : ""].filter(Boolean).join("、")}：表頭要有『題號』『使用者原話』『狀態』` });
      continue;
    }
    qTables++;
    for (const r of tb.rows) {
      const s = (r[st] || "").trim();
      const num = (r[no] || "").trim();
      const qText = q >= 0 ? (r[q] || "").trim() : "";
      // 有題目（或有題號）的列才算一題；整列空的（範本留的空白列）不算
      if (!num && !qText) continue;
      if (num) seenNos.add(num);
      if (s === "待確認") pending.push({ no: num, q: qText });
      else if (s !== "已確認") pending.push({ no: num, q: `${qText ? `${qText}；` : ""}${s ? `狀態只能寫 已確認 或 待確認，現在是『${s}』` : "狀態沒填"}` });
      // 狀態寫「已確認」：「使用者原話」要對得到對話紀錄的一筆（編號找得到、「」裡的字在那一筆裡）；總控自己打一個「已確認」不算數
      else {
        const why = saidProblem(r[said], conv);
        if (why) pending.push({ no: num, q: `${qText ? `${qText}；` : ""}寫了已確認，但「使用者原話」對不到對話紀錄：${why}` });
      }
    }
  }
  if (!qTables && !pending.some((x) => x.no === "訪談的題目表")) pending.push({ no: "訪談的題目表", q: "找不到訪談的題目表：表頭要有『題號』『使用者原話』『狀態』" });
  // 題號要齊：以開工包範本的題號為準（從範本讀，不寫死）；範本讀不到就不查，印一行提醒
  const want = interviewTemplateNos();
  if (!want) notes.push(`找不到開工訪談的範本（${KICKOFF_INTERVIEW_TEMPLATE}），這一次沒有核對題號齊不齊、「待確認的項目」那一節在不在`);
  else if (qTables) for (const n of want) if (!seenNos.has(n)) pending.push({ no: n, q: "整列不見了" });
  return { exists: true, template, pending, notes };
}
/** 給人看的「第 N 題（題目）、…」 */
export const pendingText = (list) => list.map((x) => `${/^\d+$/.test(x.no) ? `第 ${x.no} 題` : x.no || "（沒有題號）"}${x.q ? `（${x.q}）` : ""}`).join("、");
/** 基底附的通用開發法第一行的標記：還在就表示規劃師還沒照這個專案逐節改過 */
export const DEV_METHOD_BASE_RE = /<!--\s*kickoff:dev-method-base\b/;
const rootFiles = (root) =>fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(root, e.name));

/** asRunning：把「phase = running 才檢查」的項目也照正式運作的標準檢查（kh baseline 用） */
export function runChecks(cfg, { quiet = false, skip = [], ci = false, asRunning = false } = {}) {
  const root = needRoot();
  const fails = [];
  const warns = [];
  let oks = 0;
  const out = (s) => !quiet && say(s);
  const skipped = (id) => skip.includes(id);
  const OK = (id, msg) => (oks++, out(`  ✓ ${id} ${msg}`));
  const FAIL = (id, msg, fix) => (fails.push({ id, msg, fix }), out(`  ✖ ${id} ${msg}\n      修法：${fix}`));
  const WARN = (id, msg) => (warns.push({ id, msg }), out(`  ? ${id} ${msg}`));
  const LIST = (id, title, probs, fix, okMsg) => (probs.length ? FAIL(id, `${title}:\n      - ${probs.join("\n      - ")}`, fix) : OK(id, okMsg));
  const running = cfg.phase === "running" || asRunning;
  const orders = listOrders();
  const ids = cfg.windows.map((w) => w.id);

  // C01
  {
    const miss = REQUIRED_DOCS.filter((f) => !exists(path.join(root, f)));
    miss.length ? FAIL("C01", `少了必要的檔：${miss.join("、")}`, "從開工包（starter-kit）把缺的檔複製回來，再跑 kh init --window control") : OK("C01", `必要的 ${REQUIRED_DOCS.length} 個檔都在`);
    const agents = readText(path.join(root, "AGENTS.md")) || "";
    if (agents && !/唯一入口/.test(agents)) WARN("C01", "AGENTS.md 沒有寫明自己是「唯一入口」");
  }
  // C02
  {
    // 查 feature 的 spec.md、plan.md、tasks.md 三個檔（跟送 proposed 時的規格門檻一樣）
    const specs = walk(path.join(root, "docs", "features")).filter((f) => ["spec.md", "plan.md", "tasks.md"].includes(path.basename(f)));
    // 出現就擋，沒有例外（規格門檻用同一個判斷，core.clarifyMarks）
    const hit = specs.map((f) => ({ f, ms: clarifyMarks(readText(f) || "") })).filter((x) => x.ms.length);
    const where = hit.flatMap((x) => x.ms.slice(0, 5).map((m) => `${rel(x.f)} 第 ${m.line} 行：${m.text.length > 80 ? m.text.slice(0, 77) + "..." : m.text}`));
    hit.length ? FAIL("C02", `規格還有沒解決的待澄清標記：${hit.map((x) => rel(x.f)).join("、")}\n      - ${where.join("\n      - ")}\n      ${CLARIFY_HINT}`, "規劃師把問題問清楚（一次一題），答案寫進 spec 的 Clarifications 節，再拿掉標記（plan.md、tasks.md 裡的照 spec.md 的答案改）") : OK("C02", `feature 規格沒有沒解決的澄清標記（spec.md、plan.md、tasks.md 共 ${specs.length} 份）`);
  }
  // C03
  {
    const t = readText(P("docs", "GOLDEN_RULES.md")) || "";
    /^\|\s*GR-\d+/m.test(t) ? OK("C03", "GOLDEN_RULES 有規則列") : FAIL("C03", "docs/GOLDEN_RULES.md 沒有任何 GR- 規則列", "加一列：| GR-001 | 規矩 | 好例子 | 壞例子 | 由誰擋 |");
  }
  // C04
  {
    const ci_ = P("docs", "CODE_INDEX.md");
    const t = readText(ci_);
    if (t != null) {
      /職責/.test(t) ? OK("C04", "CODE_INDEX 有「職責」欄") : FAIL("C04", "docs/CODE_INDEX.md 沒有「職責（繁中）」欄", "表頭加一欄 | 職責（繁中） |");
      const ciTime = fs.statSync(ci_).mtimeMs;
      const srcFiles = cfg.paths.src.flatMap((d) => walk(path.join(root, d)));
      // 已經 commit 的程式不用再比（提交檢查擋過了；重新 clone 之後檔案時間不可靠），只看還沒 commit 的改動
      let pool = srcFiles;
      if (isRepo(root)) {
        const dirty = git(root, "status", "--porcelain").out.split(/\r?\n/).filter(Boolean).map((l) => l.slice(3).split(" -> ").pop().replace(/^"|"$/g, ""));
        const under = (f, p) => rel(f) === p || (p.endsWith("/") && rel(f).startsWith(p));
        pool = srcFiles.filter((f) => dirty.some((p) => under(f, p)));
      }
      const stale = pool.filter((f) => fs.statSync(f).mtimeMs > ciTime + 2000);
      stale.length ? FAIL("C04", `有 ${stale.length} 個還沒 commit 的程式檔比 docs/CODE_INDEX.md 還新（例：${rel(stale[0])}）`, "lead 更新 docs/CODE_INDEX.md（這些檔的職責、對外介面、測試在哪）") : OK("C04", `CODE_INDEX 沒有落後（${srcFiles.length} 個程式檔）`);
    }
  }
  // C05
  {
    const t = readText(P("docs", "CONVERSATION_LOG.md")) || "";
    /^## Active Summary/m.test(t) ? OK("C05", "CONVERSATION_LOG 有 Active Summary") : FAIL("C05", "docs/CONVERSATION_LOG.md 沒有 ## Active Summary", "加回 Active Summary 區塊（最新方向 / 最近修正 / 未決問題 / 最近批准）");
  }
  // C06
  if (cfg.rules.noSimplifiedChinese && !skipped("C06")) {
    const scan = [...rootFiles(root), ...walk(path.join(root, "docs")), ...walk(path.join(root, "doc", "skills")), ...walk(path.join(root, "doc", "data", "work-orders")), ...cfg.paths.src.flatMap((d) => walk(path.join(root, d))), ...cfg.paths.tests.flatMap((d) => walk(path.join(root, d)))].filter((f) => exists(f) && TEXT_EXT.test(f));
    const badFiles = [];
    for (const f of scan) {
      const t = readText(f) || "";
      const ch = SIMPLIFIED.find((c) => t.includes(c));
      if (ch) badFiles.push(`${rel(f)}（「${ch}」）`);
    }
    badFiles.length ? FAIL("C06", `有簡體字：${badFiles.slice(0, 8).join("、")}${badFiles.length > 8 ? ` …共 ${badFiles.length} 個檔` : ""}`, "改成繁體；貼進來的文字先轉換") : OK("C06", `沒有簡體字（掃了 ${scan.length} 個檔，取樣 ${SIMPLIFIED.length} 個字）`);
  }
  // C07
  {
    const probs = [];
    if (cfg.schema !== SCHEMA) probs.push(`設定檔是舊版（schema ${cfg.schema}）：跑 kh init --window control 升級`);
    for (const b of BASIC_WINDOWS) if (!ids.includes(b)) probs.push(`少了基本角色 ${b}`);
    const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
    if (dup.length) probs.push(`窗口 id 重複：${[...new Set(dup)].join("、")}`);
    for (const id of ids) if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) probs.push(`窗口 id 不合法：${id}`);
    for (const g of [...cfg.rules.gitWindows, ...cfg.rules.receiveWindows]) if (!ids.includes(g)) probs.push(`rules 裡的 ${g} 不是存在的窗口`);
    if (!cfg.rules.gitWindows.length) probs.push("rules.gitWindows 是空的（沒有窗口可以做 git）");
    for (const w of cfg.windows) if ((w.personas || []).some((n) => !Number.isInteger(n) || n < 1 || n > 12)) probs.push(`${w.id} 的 personas 只能是 1 ~ 12 的數字`);
    if (!(Number(cfg.rules.claimHours) > 0)) probs.push("rules.claimHours 要是大於 0 的數字");
    if (!["same-repo", "nested-repo"].includes(cfg.docMode)) probs.push(`docMode 不合法：${cfg.docMode}`);
    if (!["kickoff", "running"].includes(cfg.phase)) probs.push(`phase 不合法：${cfg.phase}`);
    if (cfg.optional.discord && !cfg.optional.age) probs.push("optional.discord 開了，但 optional.age 沒開（通知需要金鑰加密）");
    probs.length ? FAIL("C07", `${CONFIG_FILE}:${probs.join(";")}`, `舊版先 kh init --window control 升級；其他的改 ${CONFIG_FILE}`) : OK("C07", `設定檔合法（${ids.length} 個窗口，${cfg.docMode},phase ${cfg.phase}）`);
  }
  // C08
  {
    const probs = [];
    for (const s of allSkillVersions(cfg)) {
      const i = s.info;
      if (!i) {
        probs.push(`${s.id}：沒有 SKILL.md`);
        continue;
      }
      if (!i.version) probs.push(`${s.id}:SKILL.md 第一個 # 標題結尾沒有版本號 vX.Y`);
      else if (!i.changelog.includes(i.version)) probs.push(`${s.id}：改版紀錄表沒有 ${i.version} 這一列`);
      if (/\{\{(PROJECT_NAME|PROJECT_SLUG|DATE|ROLE_ID|ROLE_NAME|AGENT_OS_ROLES|PERSONAS|CAN_EDIT)\}\}/.test(i.text)) probs.push(`${s.id}:SKILL.md 還有沒替換的佔位字（先跑 kh init）`);
      if (/<!--\s*填[:：]/.test(i.text)) probs.push(`${s.id}:SKILL.md 還有 <!-- 填：… --> 沒補完`);
      if (s.id.startsWith("_shared")) continue;
      const blanks = (file, t) => {
        const n = fillMarks(t);
        if (n) probs.push(`${s.id}:${file} 還有 ${n} 個「【待填】」沒補完`);
      };
      blanks("SKILL.md", i.text);
      const pt = readText(personaFile(s.id));
      if (pt == null) probs.push(`${s.id}：沒有 人格.md`);
      else {
        if (/<!--\s*填[:：]/.test(pt)) probs.push(`${s.id}：人格.md 還有 <!-- 填：… --> 沒補完`);
        blanks("人格.md", pt);
      }
      const h = handoffInfo(s.id);
      if (!h) probs.push(`${s.id}：沒有 交接.md`);
      else {
        if (!h.updated) probs.push(`${s.id}：交接.md 沒有「> 最後更新：」那一行`);
        if (/<!--\s*填[:：]/.test(h.text)) probs.push(`${s.id}：交接.md 還有 <!-- 填：… --> 沒補完`);
        blanks("交接.md", h.text);
      }
      const mt = readText(memoryFile(s.id));
      if (mt == null) probs.push(`${s.id}：沒有 記憶.md`);
      else {
        if (/<!--\s*填[:：]/.test(mt)) probs.push(`${s.id}：記憶.md 還有 <!-- 填：… --> 沒補完`);
        blanks("記憶.md", mt);
      }
    }
    LIST("C08", "窗口檔案不齊", probs, "照設計契約 §6 補齊四個檔（SKILL.md、人格.md、交接.md、記憶.md）；升版用 kh skill bump <id> --to vX.Y --note \"…\" --window <id>（_shared/… 由 control-assistant 升）", "每個窗口的 SKILL.md（有版本和改版紀錄）、人格.md、交接.md、記憶.md 都在");
  }
  // C09
  {
    const table = readVersionTable(SKILLS_README());
    const probs = [];
    for (const s of allSkillVersions(cfg)) if (s.info?.version && table[s.id] !== s.info.version) probs.push(`${s.id}:SKILL.md 是 ${s.info.version}，版本表寫 ${table[s.id] || "（沒有這一列）"}`);
    probs.length ? FAIL("C09", `技能版本表對不上：${probs.join(";")}`, "kh init --window control 會把版本表對齊；之後升版一律用 kh skill bump <id> --to vX.Y --note \"…\" --window <id>") : OK("C09", "doc/skills/README.md 版本表跟每個 SKILL.md 一樣");
  }
  // C10 + C11
  {
    const p10 = [];
    const p11 = [];
    for (const o of orders) {
      if (!o.has) {
        p10.push(`${o.name}：沒有 frontmatter`);
        continue;
      }
      const miss = REQUIRED_KEYS.filter((k) => !(k in o.data) || (["id", "title", "type", "feature", "ui", "status", "planner", "lead", "support"].includes(k) && !o.data[k]));
      if (miss.length) p10.push(`${o.id}：frontmatter 少了 ${miss.join("、")}`);
      if (!o.name.startsWith(o.data.id || "?")) p10.push(`${o.name}：檔名和 id（${o.data.id}）對不上`);
      if (!STATUSES.includes(o.data.status)) p10.push(`${o.id}：狀態不合法（${o.data.status}）`);
      if (o.data.type && !TYPES.includes(o.data.type)) p10.push(`${o.id}:type 不合法（${o.data.type}）`);
      if (o.data.ui && !["true", "false"].includes(String(o.data.ui))) p10.push(`${o.id}:ui 只能是 true / false`);
      // manual（有沒有人工檢查的步驟）：舊工單沒有這個欄位不算錯（當成 false）；有寫就只能是 true / false
      if (o.data.manual !== undefined && !["true", "false"].includes(String(o.data.manual).trim().toLowerCase())) p10.push(`${o.id}:manual 只能是 true / false（現在是「${o.data.manual}」）`);
      for (const k of ["planner", "lead", "support"]) if (o.data[k] && !ids.includes(o.data[k])) p10.push(`${o.id}:${k} = ${o.data[k]} 不是存在的窗口`);
      if (o.data.lead && o.data.lead === o.data.support) p10.push(`${o.id}:lead 和 support 是同一個窗口`);
      const st = realStatus(o);
      if (AFTER_APPROVED.includes(st)) {
        if (!o.data.approved) p10.push(`${o.id}：已經 ${st}，但 approved 欄是空的`);
        else {
          const { row, mentions } = findApproval(o.data.approved, o.id);
          if (!row) p10.push(`${o.id}:docs/REQUEST_LOG.md 找不到 ${o.data.approved}`);
          else if (!mentions) p10.push(`${o.id}:${o.data.approved} 那一列沒有提到 ${o.id}`);
          else if (!/「.+」/.test(row[3] || "")) p10.push(`${o.id}:${o.data.approved} 的 Source 欄沒有使用者原話（要用「」包起來）`);
        }
        if (!o.data.scope_src || !o.data.scope_tests) p10.push(`${o.id}:scope_src / scope_tests 沒填`);
      }
      for (const m of evidenceProblems(o, cfg)) p11.push(`${o.id}:${m}`);
    }
    LIST("C10", "工單有問題", p10, "照設計契約 §7 修；批准要先在 docs/REQUEST_LOG.md 的 Approvals 表加一列（Source 欄寫使用者原話）", `工單格式和批准紀錄都對（${orders.length} 張）`);
    LIST("C11", "工單狀態跟證據對不上", p11, "證據只認 kh test 寫的紀錄（不能手改 evidence.json）；缺哪一段就由該做的窗口補跑（紅 = support、綠 = lead、驗收 = support）", "工單狀態跟證據對得上");
  }
  // C12
  if (!skipped("C12")) {
    const devs = exists(DEVICES_FILE()) ? readDevices() : [];
    const mains = devs.filter((d) => d.main && !d.retired);
    if (cfg.phase === "running") {
      mains.length === 1 ? OK("C12", `設備表有一台主電腦（${mains[0].name}）`) : FAIL("C12", `設備表的主電腦有 ${mains.length} 台（要剛好一台）`, "總控問使用者後修 doc/_設備.md");
      const b = readJson(P("doc", "_基準.json"));
      b?.tag ? OK("C12", `版本定位 ${b.tag}（${b.at}）`) : FAIL("C12", "phase 是 running，但沒有 doc/_基準.json", "在主電腦跑 kh baseline --tag baseline-v1 --said \"…\" --window control");
      if (!ci) {
        const mk = marker();
        const dev = mk ? findDevice(mk.name) : null;
        if (!mk) WARN("C12", `這台還沒有 ${MARKER_FILE}（當成別台電腦）：kh computer setup --name <名字>`);
        else if (dev && dev.main !== !!mk.main) FAIL("C12", "這台的標記檔和設備表對不上（一邊說主電腦、一邊說別台）", "問使用者哪個對；不要自己改標記檔");
      }
    } else {
      mains.length > 1 ? FAIL("C12", `設備表的主電腦有 ${mains.length} 台`, "只能一台") : WARN("C12", "還在 kickoff 階段：設備綁定和版本定位還沒做（開工流程最後兩步）");
    }
  }
  // C12（開工階段的提醒，不擋）：開工訪談還有待確認的項目，版本定位的前提 7 會擋
  if (cfg.phase === "kickoff" && !asRunning) {
    const iv = interviewPending();
    if (iv.pending.length) WARN("C12", `開工訪談還有待確認的項目：${pendingText(iv.pending)}。給使用者確認；他的回答先用 kh log-prompt 記下來，「使用者原話」寫「他的原字」（CONV-NNN），「」裡照那一筆記下來的字整句抄、狀態改成已確認，之後才能做版本定位（${KICKOFF_INTERVIEW}）`);
    else if (!iv.exists && iv.template) WARN("C12", `找不到開工訪談紀錄：照 ${KICKOFF_INTERVIEW_TEMPLATE} 建 ${KICKOFF_INTERVIEW}，每一題給使用者確認過再做（沒有它版本定位的前提 7 不會過）`);
    for (const n of iv.notes || []) WARN("C12", n);
  }
  // C13
  {
    const gi = readText(path.join(root, ".gitignore")) || "";
    const want = [".kickoff/", MARKER_FILE, ".spec-work/", cfg.docMode === "nested-repo" ? "doc/" : "doc/data/scratch/"];
    const miss = want.filter((w) => !gi.split(/\r?\n/).some((l) => l.trim() === w));
    if (cfg.docMode === "nested-repo" && !(readText(P("doc", ".gitignore")) || "").includes("data/scratch/")) miss.push("doc/.gitignore 的 data/scratch/");
    miss.length ? FAIL("C13", `.gitignore 沒有擋：${miss.join("、")}`, "kh init --window control 會補") : OK("C13", ".gitignore 有擋執行期狀態、電腦標記、規格工作狀態、暫存");
  }
  // C14
  if (!skipped("C14")) {
    const sp = shellProblems(cfg);
    sp.length ? FAIL("C14", `薄殼入口檔有問題：${sp.join(";")}`, "kh agent add <工具> --window control 會產生薄殼；不用那一家了就 kh agent remove <工具> --window control") : OK("C14", cfg.agentTools.length ? `薄殼入口檔都在、都指向 AGENTS.md(${cfg.agentTools.join("、")})` : "沒有登記任何 AI 工具的薄殼（只靠 AGENTS.md 也能用）");
    if (!ci)
      for (const r of repos(cfg)) {
        if (!isRepo(r.dir)) {
          WARN("C14", `${r.label} 還不是 git 倉庫，提交檢查還沒辦法裝`);
          continue;
        }
        const missH = GIT_HOOKS.filter((h) => !(readText(path.join(hooksDir(r.dir), h)) || "").includes("kickoff-hook"));
        missH.length ? FAIL("C14", `${r.label} 沒有裝：${missH.map((h) => `${GIT_HOOK_NAMES[h]}（${h}）`).join("、")}`, "kh hooks install --window control") : OK("C14", `${r.label} 的 git 檢查四個都有裝（提交檢查、推送檢查、合併前檢查、合併後檢查）`);
      }
  }
  // C15
  {
    const sdir = P("doc", "secrets");
    const probs = [];
    if (exists(sdir)) for (const f of fs.readdirSync(sdir)) if (!/\.age$/.test(f) && !["README.md", "age-recipient.txt"].includes(f)) probs.push(`doc/secrets/${f}（這裡只能放 *.age、age-recipient.txt、README.md）`);
    const scan = [...rootFiles(root), ...walk(path.join(root, "docs")), ...walk(path.join(root, "doc"))].filter((f) => exists(f) && !/\.age$/.test(f) && !rel(f).startsWith("doc/data/scratch/"));
    for (const f of scan) {
      let buf;
      try {
        if (fs.statSync(f).size > 2 * 1024 * 1024) continue;
        buf = fs.readFileSync(f);
      } catch {
        continue;
      }
      if (looksBinary(buf)) continue;
      const hits = scanSecrets(buf.toString("utf8"));
      if (hits.length) probs.push(`${rel(f)}：像金鑰的字（${hits.join("、")}）`);
    }
    LIST("C15", "金鑰可能外洩", probs, "把值拿掉（金鑰只能加密成 doc/secrets/*.age）；已經 commit 過的要請使用者換新金鑰", `沒有掃到像金鑰的字（${scan.length} 個檔）`);
  }
  // C16
  {
    const probs = [];
    const has = (f) => exists(P(...f.split("/")));
    const all = [...SHARED_DISCIPLINE, ...Object.values(PERSONA_FILES)].filter((f) => !has(`${PERSONA_DIR}/${f}`));
    if (all.length) probs.push(`${PERSONA_DIR}/ 少了：${all.join("、")}`);
    for (const w of cfg.windows) for (const f of w.requiredReads || []) if (!has(f)) probs.push(`${w.id} 的 requiredReads 指到的 ${f} 不在`);
    LIST("C16", "人格檔 / 必讀檔不齊", probs, "從開工包把缺的檔複製回來（十二個人格 + 五份共用紀律 + 各技能包的索引）；requiredReads 寫錯就改設定檔", "十二個人格檔和五份共用紀律都在；每個窗口的必讀檔都在");
  }
  // C17
  {
    const live = orders.filter((o) => AFTER_PROPOSED.includes(realStatus(o)));
    if (live.length || running) {
      // 「正在改版」不在這裡擋（已經送出的工單照已發布的那一版走）；新的工單送 proposed、版本定位才擋，這裡只提醒
      const global = specGateProblems(cfg, null, { revising: false });
      const probs = [...global];
      for (const o of live.filter((x) => realStatus(x) !== "done")) for (const m of specGateProblems(cfg, o, { revising: false })) if (!global.includes(m)) probs.push(`${o.id}:${m}`);
      LIST("C17", "規格門檻沒過", probs, "規格改過就重跑 kh spec verify --window planner；feature 的 spec.md / plan.md / tasks.md 要齊；spec_refs 要在 PROGRAM_SPEC.md 裡找得到", "規格通過驗證，而且跟現在的 PROGRAM_SPEC.md 對得上");
    } else WARN("C17", "還沒有送出的工單，也還在 kickoff：規格門檻要到送工單和版本定位時才檢查");
    const rv = specRevising();
    if (rv) WARN("C17", `規格重開中：根目錄還是上一版（雜湊前 8 碼 ${rv.hash8}），新版還在「${rv.stage}」這一段；新的工單送 proposed、版本定位都會被擋，等新版發布、kh spec verify 通過`);
  }
  // C18
  {
    const probs = [];
    if (running) probs.push(...loopGateProblems(cfg, "project"));
    for (const f of new Set(orders.filter((o) => AFTER_PROPOSED.includes(realStatus(o)) && o.data.feature).map((o) => o.data.feature))) for (const m of loopGateProblems(cfg, f)) if (!probs.includes(m)) probs.push(m);
    const portfolio = readText(PORTFOLIO()) || "";
    for (const l of listLoops()) {
      if (!l.hasState) probs.push(`${l.id} 沒有同號的 STATE 檔`);
      if (!portfolio.includes(l.id)) probs.push(`${l.id} 不在 LOOP_PORTFOLIO.md 的總表上`);
      const used = allApprovals(l);
      const need = l.data.status === "approved" || l.data.status === "paused" ? ["L1", "L2", "L3"].indexOf(l.data.level) + 1 : 0;
      if (need > 0 && used.length < need) probs.push(`${l.id} 是 ${l.data.status} / ${l.data.level}，要有 ${need} 筆批准（上線一筆、每升一級一筆），檔頭只記了 ${used.length} 筆`);
      for (const a of used) if (!findApproval(a, l.id).mentions) probs.push(`${l.id} 的 ${a} 在 docs/REQUEST_LOG.md 找不到（或那一列沒有提到 ${l.id}）`);
    }
    LIST("C18", "迴圈有問題", probs, "判定用 kh loop decide … --window planner；迴圈文件用 kh loop new … --window planner；上線和升級用 kh loop set / level … --window control（都要 REQUEST_LOG 的批准）", "迴圈判定和迴圈文件都對得上");
  }
  // C19 + C20
  {
    const p19 = [];
    const p20 = [];
    // 開工前質問、工單質問交出去的兩個附件（規則對照、人工檢查走查），交了之後不能再改（每一輪都查；之前沒有記附件的舊輪不回頭查）
    // 已經作廢重審的（舊的 PLAN 被帶 --reason 另開的新 PLAN 取代；工單退回 draft、重新送 proposed、重新交了工單質問之前的那幾輪）只提醒、不算沒過
    let attachBad = 0;
    const attachChanged = (who, e, what, gone = "") => {
      for (const f of (e.files || []).filter((x) => ATTACH_RE.test(x.path || ""))) {
        const m = !exists(P(...f.path.split("/"))) ? `${who}：${what}第 ${e.round || "?"} 輪的附件不見了：${f.path}` : hashFile(P(...f.path.split("/"))) !== f.hash ? `${who}：${f.path} 在${what}第 ${e.round || "?"} 輪交了之後被改過（附件交了之後不改）` : "";
        if (!m) continue;
        if (gone) WARN("C19", `${m}；${gone}，這一項只留紀錄`);
        else (p19.push(m), attachBad++);
      }
    };
    const plans = listPlans();
    plans.forEach((pid, i) => {
      // 取代它的：排在它後面、帶理由另開的 PLAN（review.json 第一筆是 plan-new、有理由、封條對得上）
      const by = plans.slice(i + 1).map((q) => ({ q, log: planLog(q) })).find((x) => sealChainBroken(x.log) < 0 && x.log.some((e) => e.phase === "plan-new" && String(e.reason || "").trim()));
      const gone = by ? `${pid} 已經被 ${by.q} 取代（理由：${by.log.find((e) => e.phase === "plan-new").reason}）` : "";
      for (const e of planLog(pid).filter((x) => x.phase === "review-plan")) attachChanged(pid, e, "開工前質問", gone);
    });
    for (const o of orders) {
      const ev = readEvidence(o.id);
      let n = 0;
      ev.forEach((e, i) => {
        if (e.phase !== "review-order") return;
        n++;
        // 這一輪之後：工單退回 draft → 重新送 proposed → 又交了一次工單質問，這一輪的附件才算作廢
        const j = ev.findIndex((x, k) => k > i && x.phase === "status" && x.to === "draft");
        const k2 = j < 0 ? -1 : ev.findIndex((x, k) => k > j && x.phase === "status" && x.to === "proposed");
        const m = k2 < 0 ? -1 : ev.findIndex((x, k) => k > k2 && x.phase === "review-order");
        attachChanged(o.id, { ...e, round: e.round || n }, "工單質問", m < 0 ? "" : `${o.id} 之後退回 draft、重新送出，又交了工單質問（${ev[m].at || "?"}），這一輪已經作廢重審`);
      });
    }
    for (const o of orders) {
      const st = realStatus(o);
      if (!AFTER_APPROVED.includes(st)) continue;
      const ev = currentEvidence(readEvidence(o.id));
      const last = (ph) => [...ev].reverse().find((e) => e.phase === ph) || null;
      const proofs = [];
      const ro = last("review-order");
      if (cfg.rules.pmGate) (ro?.result === "pass" ? proofs.push(ro) : p19.push(`${o.id}：已經 ${st}，但沒有工單質問通過的紀錄`));
      const after = (list) => list.includes(st);
      if (after(["reviewed", "accepted", "done"]) && cfg.rules.pmGate) {
        const rd = last("review-done");
        if (rd?.result !== "pass") p19.push(`${o.id}：已經 ${st}，但沒有完成複查通過的紀錄`);
        else {
          proofs.push(rd);
          for (const f of rd.files || []) {
            if (!exists(P(...f.path.split("/")))) p19.push(`${o.id}：完成複查的紀錄檔不見了：${f.path}`);
            else if (hashFile(P(...f.path.split("/"))) !== f.hash) p19.push(`${o.id}:${f.path} 在完成複查通過之後被改過`);
          }
          if ((rd.files || []).length < 3) p19.push(`${o.id}：完成複查要三份紀錄（功能驗證紀錄、方法涵蓋表、完成複查）`);
        }
        if (isManual(o)) {
          const mp = manualPassProblem(o);
          if (mp) p19.push(`${o.id}：有人工檢查的步驟（manual: true），已經 ${st}，但${mp}`);
        }
        if (isUi(o) && cfg.rules.uiGate) {
          const ru = last("review-ui");
          ru?.result === "pass" ? proofs.push(ru) : p19.push(`${o.id}：介面工單已經 ${st}，但沒有美術檢查通過的紀錄`);
        }
      }
      if (after(["red", "green", "rework", "verified", "reviewed", "accepted", "done"])) proofs.push(lastOf(ev, "red", true));
      if (after(["green", "verified", "reviewed", "accepted", "done"])) proofs.push(lastOf(ev, "green", true));
      if (after(["verified", "reviewed", "accepted", "done"])) proofs.push(lastOf(ev, "verify", true));
      if (cfg.rules.dispatchGate && after(["red", "green", "rework", "verified", "reviewed", "accepted", "done"]))
        for (const e of proofs.filter(Boolean)) {
          const at = ev.indexOf(e);
          if (!ev.slice(0, at).some((d) => d.phase === "dispatch" && d.for === e.phase && d.to === e.window)) p20.push(`${o.id}:${e.phase}（${e.window},${e.at}）之前找不到對應的派工紀錄`);
        }
    }
    LIST("C19", "複查紀錄有問題", p19, `工單質問、美術檢查、完成複查都用 kh review start <WO-NNNN> --kind order|ui|done --window <做的窗口> → 填紀錄 → kh review submit <WO-NNNN> --kind … --result … --independence … --window <做的窗口>；紀錄交了之後不要再改${attachBad ? `。\n      開工前質問、工單質問的附件被改過或不見了，照這兩步修：\n      ${ATTACH_FIX_STEPS.join("\n      ")}` : ""}`, "該有的質問、美術檢查、完成複查都有通過的紀錄");
    LIST("C20", "有關卡找不到派工紀錄", p20, "每一關都要先由總控 kh dispatch WO-NNNN --to <窗口> --window control；沒有派工就做的關卡，由總控決定要不要退回重做", cfg.rules.dispatchGate ? "每一關都找得到對應的派工紀錄" : "rules.dispatchGate 關著，不檢查派工紀錄");
  }
  // C21
  {
    const probs = [...todoFileProblems()];
    for (const t of staleUnsorted()) probs.push(`${t.id} 超過一天還沒分類：「${t.text}」`);
    const have = new Set(orders.map((o) => o.id.toUpperCase()));
    for (const t of loadTodo().items) if (t.status === ST.order) for (const id of ordersOf(t)) if (!have.has(id)) probs.push(`${t.id} 對到的 ${id} 找不到這張工單`);
    if (cfg.rules.todoGate) for (const o of orders) if (AFTER_APPROVED.includes(realStatus(o)) && !todosForOrder(o.id).length) probs.push(`${o.id} 已經 ${realStatus(o)}，但對不上任何一筆交辦`);
    LIST("C21", "交辦清單有問題", probs, "交辦只用 kh todo 改（不要手改兩個檔）；還沒分類的由總控 kh todo set；工單要對得上交辦：kh todo set T-NNNN --as order --order WO-NNNN --window control", "交辦清單一致，沒有擱著沒分類的");
  }
  // C22
  {
    const t = readText(P("docs", "DEV_METHOD.md"));
    const probs = [];
    if (t == null) probs.push("沒有 docs/DEV_METHOD.md");
    else {
      // 基底附的那一份是填好的預設（第一行有 kickoff:dev-method-base 的標記）：標記還在 = 還沒照這個專案改過，不算填完
      if (DEV_METHOD_BASE_RE.test(t)) probs.push("通用開發法還是基底附的預設：規劃師逐節對過、改好之後刪掉第一行的標記（<!-- kickoff:dev-method-base … -->）");
      // 檔案開頭的引言說明（第一個 ## 之前，例「每一個【待填】換成這個專案的內容」）只是在講怎麼填，不算
      const at = t.search(/^## /m);
      const bodyT = at < 0 ? t : t.slice(at);
      if (bodyT.includes("【待填】")) probs.push(`docs/DEV_METHOD.md 還有 ${bodyT.split("【待填】").length - 1} 個「【待填】」`);
      probs.push(...readMethodChoices(t).problems);
    }
    if (!cfg.checks.test) probs.push(`${CONFIG_FILE} 的 checks.test 還沒填`);
    if (running) LIST("C22", "通用開發法還沒填完", probs, "規劃師起草、主工程師和前端工程師補技術細節：有基底時逐節對過、改成這個專案的做法，刪掉第一行的 kickoff:dev-method-base 標記；把「【待填】」都填掉、§5 的驗證方法選用表四十二列都選好、設定檔 checks.test 填上測試指令", "通用開發法填完了，checks.test 有填");
    else probs.length ? WARN("C22", `通用開發法還沒填完（版本定位前要填完）：${probs.slice(0, 3).join(";")}${probs.length > 3 ? " …" : ""}`) : OK("C22", "通用開發法填完了，checks.test 有填");
  }
  // C23
  if (cfg.phase === "running" && cfg.rules.mainProtected) {
    const b = readJson(P("doc", "_基準.json"));
    const probs = [];
    const bad23 = [];
    for (const r of repos(cfg)) {
      if (!isRepo(r.dir) || !b?.tag) continue;
      const base = git(r.dir, "rev-parse", "-q", "--verify", `refs/tags/${b.tag}^{commit}`).out.trim() || b.basedOn?.[r.key];
      const main = git(r.dir, "rev-parse", "-q", "--verify", `refs/heads/${cfg.mainBranch}`).out.trim();
      if (!base || !main || !git(r.dir, "cat-file", "-e", `${base}^{commit}`).ok) {
        WARN("C23", `${r.label}：找不到基準或主線的 commit（可能是只抓了一部分歷史），這一項沒辦法檢查`);
        continue;
      }
      for (const l of gitLines(r.dir, "log", "--first-parent", "--format=%H%x09%P%x09%s", `${base}..${main}`)) {
        const [H, parents, subject] = l.split("\t");
        const h = H.slice(0, 7);
        const ps = (parents || "").trim().split(" ").filter(Boolean);
        if (ps.length >= 2) {
          // 合併進來的改動（第一個父 → 合併後）也要過提交檢查的規則：分支上用 --no-verify 夾帶的東西，合進主線之後在這裡抓
          const rc = rangeOkCached(r.dir, ps[0], H, ci);
          if (!rc.ok) bad23.push(`${r.label} ${h}（${subject}）：\n${rc.out.split("\n").filter((x) => /^\s*●/.test(x) || /^ {6}\S/.test(x)).slice(0, 12).map((x) => `          ${x.trim()}`).join("\n")}`);
          continue;
        }
        if (KH_SUBJECTS.some((s) => (subject || "").startsWith(s))) continue;
        probs.push(`${r.label} ${h}:${subject}`);
      }
    }
    probs.push(...bad23.map((x) => `合併進來的改動沒過提交檢查的規則：${x}`));
    LIST("C23", "版本定位之後，主線上有不是合併、也不是 kh 登記的 commit，或合併進來的改動沒過提交檢查的規則", probs, "正式運作後每次更新都走分支 + kh receive（它會先對整段改動重跑提交檢查）。把這幾個 commit 和沒過的項目列給使用者，由他決定怎麼補（補工單、補測試、還原）；不要改寫歷史", "主線上的 commit 都是合併或 kh 自己的登記，合併進來的改動都過提交檢查的規則");
  }
  // C24：專案的現況檔跟得上階段（接手的人先讀這幾份；開工包出廠的樣子留到正式運作，接手的人就讀到錯的現況）
  {
    const probs = [];
    const notes = [];
    if (/開工訪談之後由總控把這一段換成/.test(readText(P("AGENTS.md")) || "")) probs.push("AGENTS.md §1「這個專案是什麼」還是開工包的佔位文字（總控照開工訪談第 2 題寫兩三句：做什麼、給誰用、現在在哪個階段）");
    for (const f of ["docs/HANDOFF.md", "docs/CONTROL_NOTES.md"]) if (/開工包剛建立/.test(readText(P(f)) || "")) probs.push(`${f} 還是開工包出廠的樣子（「開工包剛建立」那一句還在）：總控把「現在到哪」改成現況`);
    const live = orders.filter((o) => o.data.status !== "cancelled");
    if (live.length && !/WO-\d{4}/i.test(readText(P("docs", "TASKS.md")) || "")) notes.push(`docs/TASKS.md 一張工單都沒提（現在有 ${live.length} 張）：總控登記任務對到哪張工單`);
    const ex = cfg.windows.filter((w) => (readText(P("doc", "skills", w.id, "記憶.md")) || "").split(/\r?\n/).some((l) => /^## /.test(l) && halfPunct(l).replace(/\s+/g, "").includes("(範例,開工後刪掉)"))).map((w) => w.id);
    const oldHead = cfg.windows.filter((w) => !ex.includes(w.id) && /最後更新[:：][^\n]*開工包建立/.test(readText(P("doc", "skills", w.id, "記憶.md")) || "")).map((w) => w.id);
    if (running && oldHead.length) notes.push(`這幾個窗口的 記憶.md 檔頭「最後更新」還寫著開工包建立：${oldHead.join("、")}（那個窗口開工時改成今天，改完重新認領）`);
    if (running && ex.length) notes.push(`這幾個窗口的 記憶.md 還留著開工包的範例條目：${ex.join("、")}（正式運作後開工時還留著就刪，刪完重新認領）`);
    if (running) {
      const left = [];
      for (const f of [...walk(P("docs", "features")).filter((x) => x.endsWith(".md")), ...live.map((o) => o.file)]) if ((readText(f) || "").includes("建議值，待使用者確認")) left.push(rel(f));
      if (left.length) notes.push(`還寫著「建議值，待使用者確認」：${left.slice(0, 5).join("、")}${left.length > 5 ? " …" : ""}（使用者答了就改成已確認、引用 CONV 編號）`);
    }
    const fix = "總控每個階段做完、每張工單往前一步，更新 docs/HANDOFF.md、docs/CONTROL_NOTES.md 的「現在到哪」、docs/TASKS.md、docs/CONVERSATION_LOG.md 的 Active Summary 和 AGENTS.md §1";
    // 別台電腦（標記檔明寫 main 不是 true）：現況檔是主電腦的總控改的（兩台都改，合併會撞），這台只提醒
    const awayHere = !!marker() && marker().main !== true;
    if (running && awayHere && probs.length) WARN("C24", `現況檔還是開工包出廠的樣子（這台是別台電腦：由主電腦的總控改，這台不改，合併會撞）：${probs.join("；")}`);
    else if (running) LIST("C24", "專案的現況檔還是開工包出廠的樣子", probs, fix, "專案的現況檔跟得上階段");
    else if (probs.length) WARN("C24", `現況檔還沒寫（版本定位前要寫好）：${probs.join("；")}`);
    else OK("C24", "專案的現況檔跟得上階段");
    for (const n of notes) WARN("C24", n);
  }
  // C25：技能包和必讀清單跟得上角色（角色換了 id，開工包的技能包不會跟過去；必讀清單指到不存在的檔也沒有人發現）
  {
    const probs = [];
    for (const [pack, home] of Object.entries(SKILL_PACKS)) {
      const o = packOwner(cfg, pack);
      if (!o) probs.push(`${pack} 不在任何窗口的資料夾（開工包放在 doc/skills/${home}/${pack}/）${ids.includes(home) ? "" : `；設定檔也沒有 ${home} 這個窗口`}`);
      else if (!o.configured) probs.push(`${pack} 在 doc/skills/${o.id}/${pack}/，但設定檔沒有 ${o.id} 這個窗口：用得到它的角色讀不到`);
    }
    for (const w of cfg.windows) {
      const miss = requiredReads(cfg, w).filter((f) => !exists(P(...f.split("/"))));
      if (miss.length) probs.push(`${w.id} 的必讀清單有 ${miss.length} 份不存在：${miss.slice(0, 4).join("、")}${miss.length > 4 ? " …" : ""}`);
    }
    const fix = "角色要改名字，改 kickoff.config.json 那個窗口的 name（顯示名稱），不要換 id。已經換了 id：把開工包的 doc/skills/<原本的 id>/<技能包>/ 整包複製到 doc/skills/<新的 id>/<技能包>/，那個角色的 SKILL.md §2、必讀清單和其他角色技能裡寫的路徑一起改；必讀清單缺的檔從開工包補回來";
    if (running) LIST("C25", "技能包或必讀清單對不上角色", probs, fix, "技能包和必讀清單都在");
    else if (probs.length) for (const p of probs) WARN("C25", `${p}（版本定位前要補好）`);
    else OK("C25", "技能包和必讀清單都在");
  }
  return { fails, warns, oks };
}

export async function check(argv) {
  const { flags } = parseArgs(argv);
  const cfg = loadConfig();
  const ci = !!flags.ci;
  if (flags.json) {
    const r = runChecks(cfg, { quiet: true, ci });
    say(JSON.stringify(r, null, 2));
    return r.fails.length ? 1 : 0;
  }
  say(`一致性檢查（${cfg.project.name}；phase ${cfg.phase}${ci ? "；--ci：跳過只跟這台電腦有關的項目" : ""}）`);
  const r = runChecks(cfg, { ci });
  say("");
  if (r.fails.length) say(`✖ ${r.fails.length} 項沒過（每一項上面都有修法）；${r.warns.length} 項提醒；${r.oks} 項通過`);
  else say(`✓ 檢查全部通過（${r.oks} 項${r.warns.length ? `；${r.warns.length} 項提醒` : ""}）。新的窗口只靠 AGENTS.md、docs/、doc/skills/ 就能接手。`);
  return r.fails.length ? 1 : 0;
}
