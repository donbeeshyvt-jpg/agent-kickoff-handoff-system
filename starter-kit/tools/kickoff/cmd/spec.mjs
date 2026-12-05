// spec doctor / run / kb / status / verify / snapshot：包在規格工具（tools/spec/,Python 3.11 以上）外面的一層（設計契約 §8.1、§21.7）。
// 規格工具原樣放著；這裡只負責找 Python、帶好位置和環境、把驗證結果寫成 doc/data/specs/verify.json。
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { P, say, ok, warn, bad, die, block, exists, readText, halfPunct, readJson, writeJson, writeText, parseArgs, needSaid, loadConfig, needSchema, saveConfig, needRoot, run, walk, rel, nowSec, computerName, hashText, sealObject, sealOk, maskEmail, logConsent, addEntropy, runtime, noComments, windowName, scanSecrets, looksBinary, hasClarifyMark, clarifyDetail, stamp, today, parseFrontmatter } from "../lib/core.mjs";
import { actor, footer } from "../lib/windows.mjs";

export const SPEC_FILE = () => P("PROGRAM_SPEC.md");
export const VERIFY_FILE = () => P("doc", "data", "specs", "verify.json");
export const DRAFT_FILE = () => P("doc", "data", "specs", "PROGRAM_SPEC.draft.md");
const SNAPSHOT = () => P("doc", "data", "specs", "_spec-work-snapshot");
const WORK = () => P(".spec-work");
const STAGED = () => P(".spec-work", "release", "PROGRAM_SPEC.md");
const TOOL = (...seg) => path.join(needRoot(), "tools", "spec", ...seg);
const STATE = ".spec-work/spec-state.json";
export const CHAPTERS = ["文件使用契約", "決策摘要", "問題、目標與成功標準", "範圍、非目標、假設與限制", "利害關係人、角色與核心情境", "詞彙、領域規則與狀態模型", "功能需求與驗收範例", "非功能需求與服務目標", "研究快照與技術選型", "系統上下文與架構", "模組、邊界與目錄藍圖", "資料設計、遷移與生命週期", "介面、API、事件與錯誤契約", "使用者體驗與視覺系統", "安全、隱私與威脅模型", "可觀測性、可靠性與營運", "建置、環境、部署與供應鏈", "測試策略與證據", "實作順序與垂直切片工單", "多角色協作與續作協定", "週期性工程建議", "追溯矩陣", "風險、決策與開放項", "完成定義與最終驗收", "給實作代理的完整執行指令", "來源與查證紀錄"];
const USAGE = '用法：kh spec doctor | status\n     kh spec run [--window planner] -- <規格狀態工具的參數>（重開範圍：kh spec run --yes-reopen-all [--window planner] -- reopen-scope …；已經有走查完成的工作單元時做會改範圍指紋的登記：kh spec run --yes-stale-units [--window planner] -- user-decision|fact|assumption|decision|route|answer …）\n     kh spec kb [--window planner] -- <知識庫查詢的參數>\n     kh spec kb-build -- --check        （真的重建：kh spec kb-build --window control --said "…" -- <參數>）\n     kh spec verify [--staged] [--all] [--offline --said "…"] [--window planner]\n     kh spec verify --lite --said "…" [--window planner]\n     kh spec snapshot save|restore [--window planner]';

/** 找 Python 3.11 以上；回 { cmd, pre, version } 或 null。KICKOFF_PYTHON=none 可以假裝這台沒有（測試用） */
export function findPython() {
  const forced = process.env.KICKOFF_PYTHON;
  if (forced === "none") return null;
  const cands = forced ? [[forced]] : [["python"], ["python3"], ["py", "-3"]];
  for (const [cmd, ...pre] of cands) {
    const r = run(cmd, [...pre, "--version"]);
    const m = /Python (\d+)\.(\d+)(?:\.(\d+))?/.exec(r.out + r.err);
    if (r.ok && m && (+m[1] > 3 || (+m[1] === 3 && +m[2] >= 11))) return { cmd, pre, version: `${m[1]}.${m[2]}${m[3] ? "." + m[3] : ""}` };
  }
  return null;
}
const pyEnv = () => ({ ...process.env, SKILL_ROOT: TOOL(), PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8", PYTHONDONTWRITEBYTECODE: "1" });
/** 執行規格工具的一支腳本（python -B -X utf8，工作目錄 = 專案根目錄） */
function runTool(py, script, args, { inherit = false } = {}) {
  const r = spawnSync(py.cmd, [...py.pre, "-B", "-X", "utf8", TOOL("scripts", script), ...args], { cwd: needRoot(), env: pyEnv(), encoding: "utf8", maxBuffer: 256 * 1024 * 1024, windowsHide: true, stdio: inherit ? "inherit" : "pipe" });
  return { code: r.error ? -1 : r.status ?? -1, out: r.stdout || "", err: (r.stderr || "") + (r.error ? String(r.error.message) : "") };
}

/** 拿掉 HTML 註解和程式碼區塊（裡面的字不算規格正文） */
function normative(text) {
  const out = [];
  let fence = null;
  for (const line of noComments(text).split(/\r?\n/)) {
    const m = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length) fence = null;
      continue;
    }
    if (m) {
      fence = m[1];
      continue;
    }
    out.push(line);
  }
  return out.join("\n");
}
/** 結構檢查（完整驗證和精簡驗證都做）：二十六章、沒有範本記號、沒有待澄清標記（[NEEDS CLARIFICATION…]；只認標記，敘述不算）、有需求編號、第 20 章有寫 */
export function structureProblems(raw) {
  const p = [];
  const text = normative(raw);
  const lines = text.split("\n");
  const heads = [];
  lines.forEach((l, i) => {
    const m = /^##[ \t]+(?:第[ \t]*)?(\d{1,2})(?:[、:：.．-][ \t]*|[ \t]+)(.+?)[ \t]*$/.exec(l);
    if (m) heads.push({ n: +m[1], title: m[2], at: i });
  });
  const miss = [];
  CHAPTERS.forEach((title, n) => {
    const h = heads.find((x) => x.n === n);
    if (!h) miss.push(`第 ${n} 章「${title}」`);
    else if (!h.title.includes(title)) p.push(`第 ${n} 章的標題應該是「${title}」，現在是「${h.title}」`);
  });
  if (miss.length) p.push(`二十六章的標題要都在（## N. 標題），少了：${miss.join("、")}`);
  if (/TEMPLATE_CONTROL/.test(raw)) p.push("還有範本的控制註解（TEMPLATE_CONTROL），正式發布要拿掉");
  const left = [...new Set((text.match(/\{\{[^{}\n]+\}\}/g) || []).slice(0, 5))];
  if (left.length) p.push(`還有沒換掉的範本記號：${left.join("、")}${left.length >= 5 ? " …" : ""}`);
  if (hasClarifyMark(raw)) p.push(`還有沒解決的待澄清標記：${clarifyDetail(raw)}`);
  if (!/\b(?:FR|NFR)-\d{3,}\b/.test(text)) p.push("一條需求編號都沒有（至少一條 FR-NNN）");
  const h20 = heads.find((x) => x.n === 20);
  if (h20) {
    const next = heads.find((x) => x.at > h20.at);
    if (lines.slice(h20.at + 1, next ? next.at : lines.length).join("").replace(/[\s\-|]/g, "").length < 10) p.push("第 20 章（週期性工程建議）是空的：要做迴圈 / 排程就寫出來，不做也要寫判定和理由");
  }
  return p;
}

/**
 * 精簡驗證另外加的內容檢查：只有標題的草稿不能過。
 * 每一章扣掉標題、範本原本就有的字（引言、註解、跟範本一樣的句子和小標）之後要有實際內容；不能有「【待填】」；
 * 至少三條需求編號，每一條都在第 21 章（追溯矩陣）出現；第 20 章要有明確的判定；第 17、23 章不能是空的。
 */
export function liteProblems(raw, templateText = "") {
  const p = [];
  const text = normative(raw);
  const lines = text.split("\n");
  // 跟範本比的時候，中文標點半形全形當成一樣（其中一邊轉過全形，也認得出是範本原本的字）
  const norm = (l) => halfPunct(l).replace(/\s+/g, "");
  const tpl = new Set(normative(templateText || "").split("\n").map(norm).filter((l) => l.length >= 4));
  const heads = [];
  lines.forEach((l, i) => {
    const m = /^##[ \t]+(?:第[ \t]*)?(\d{1,2})(?:[、:：.．-][ \t]*|[ \t]+)(.+?)[ \t]*$/.exec(l);
    if (m) heads.push({ n: +m[1], at: i });
  });
  const body = (n) => {
    const h = heads.find((x) => x.n === n);
    if (!h) return null;
    const next = heads.find((x) => x.at > h.at);
    return lines.slice(h.at + 1, next ? next.at : lines.length);
  };
  // 實際內容：不算引言（>）、小標（###）、表格的分隔線、跟範本一樣的那一行；字數只算看得到的字（不算空白和表格的直線）
  const content = (ls) => ls.filter((l) => !/^\s*>/.test(l) && !/^\s*#{3,}\s/.test(l) && !/^\s*\|?\s*:?-{3,}/.test(l) && !tpl.has(norm(l))).join("").replace(/[\s|`*_\-—–]/g, "");
  const MIN = 40;
  const thin = [];
  CHAPTERS.forEach((title, n) => {
    const b = body(n);
    if (!b) return; // 少章由結構檢查報
    const c = content(b);
    if (c.length < MIN) thin.push(`第 ${n} 章「${title}」（現在 ${c.length} 個字）`);
  });
  if (thin.length) p.push(`這幾章扣掉標題和範本說明之後，實際內容不到 ${MIN} 個字（每一章都要寫；真的不適用就寫「不適用：原因、證據、什麼情況要重新打開」）：${thin.join("、")}`);
  const todo = (raw.match(/【待填[^】]*】/g) || []).length;
  if (todo) p.push(`還有 ${todo} 個「【待填】」：每一個都換成這個專案的內容`);
  const ids = [...new Set(text.match(/\b(?:FR|NFR)-\d{3,}\b/g) || [])];
  if (ids.length < 3) p.push(`需求編號至少要三條（FR-NNN / NFR-NNN），現在只有 ${ids.length} 條${ids.length ? `（${ids.join("、")}）` : ""}`);
  const ch21 = (body(21) || []).join("\n");
  const lost = ids.filter((id) => !new RegExp(`\\b${id}\\b`).test(ch21));
  if (body(21) && lost.length) p.push(`第 21 章（追溯矩陣）沒有列到這幾條需求：${lost.join("、")}（每一條需求都要追到驗收和測試）`);
  const ch20 = (body(20) || []).join("\n");
  if (body(20) && !/(判定|結論)[^\n]*(loop|schedule|none|迴圈|排程|不做|不需要|不用)/i.test(ch20)) p.push("第 20 章（週期性工程建議）沒有明確的判定：寫一行「判定：要不要做成迴圈 / 排程（loop / schedule / none）」和理由");
  for (const n of [17, 23]) {
    const b = body(n);
    if (b && !content(b).length) p.push(`第 ${n} 章（${CHAPTERS[n]}）是空的`);
  }
  return p;
}

// ---------- 規格工具的狀態檔（只讀；欄位照 tools/spec/scripts/state_manager.py）----------
const SNAP_STATE_REL = "doc/data/specs/_spec-work-snapshot/spec-state.json";
/**
 * 讀規格工具的狀態檔（不用 Python，直接讀 JSON）：這台的 .spec-work/spec-state.json 優先，這台沒有就看快照裡的那一份。
 * 回 { state, from }；讀不到回 { state: null, from, why }（沒有檔 / 讀不懂）
 */
export function readSpecState() {
  for (const r of [STATE, SNAP_STATE_REL]) {
    const f = P(...r.split("/"));
    if (!exists(f)) continue;
    const s = readJson(f);
    if (!s || typeof s !== "object" || typeof s.stage !== "string" || !Array.isArray(s.work_units)) return { state: null, from: r, why: `${r} 讀不懂` };
    return { state: s, from: r };
  }
  return { state: null, from: "", why: `沒有 ${STATE}（快照裡也沒有）` };
}
export const NO_STATE_LINE = "讀不到規格狀態，這一項沒檢查";
/** 已經標完成、但輸入是舊範圍的工作單元（範圍指紋或範圍版本跟現在的不一樣）：發布（ready）會擋它們 */
const staleInput = (u, s) => u.input_fingerprint !== s.scope_fingerprint || (u.input_revision !== undefined && s.scope_revision !== undefined && u.input_revision !== s.scope_revision);
export function staleCompletedUnits(s) {
  if (!s || !Array.isArray(s.work_units)) return [];
  return s.work_units.filter((u) => u && u.status === "completed" && staleInput(u, s)).map((u) => u.work_unit_id || "?");
}
export const STALE_FIX = "要先 --refresh-input，再由不同角色重新驗過、記一筆通過的驗證紀錄，才能再標完成";
/** 規格狀態工具裡會改範圍指紋的登記（子指令的名字；只認這六個，認不得的不先停、只有跑完的警告） */
export const FP_SUBS = ["user-decision", "fact", "assumption", "decision", "route", "answer"];
/** 不需要狀態檔的子指令：讀不到狀態檔時不印「這一項沒檢查」 */
const NO_STATE_SUBS = ["init", "schema", "self-test"];
/** 已經標完成、輸入還是現在這個範圍的工作單元：現在做會改範圍指紋的登記，它們就會變成舊輸入 */
export function freshCompletedUnits(s) {
  if (!s || !Array.isArray(s.work_units)) return [];
  return s.work_units.filter((u) => u && u.status === "completed" && !staleInput(u, s)).map((u) => u.work_unit_id || "?");
}
/**
 * 規格狀態工具這一次用哪一個狀態檔：--state <路徑> 和 --state=<路徑> 都認，寫了好幾次取最後一個（跟工具自己的讀法一樣）；沒寫就是預設那一份。
 * 工具的選項可以只寫前面幾個字（不跟別的選項混淆就收），所以 --s、--st、--sta、--stat 也當成 --state 看（寧可多看一份狀態檔）。
 */
const isStateOpt = (a) => typeof a === "string" && /^--s(?:t(?:a(?:t(?:e)?)?)?)?$/.test(a);
export function stateArg(args) {
  let v = null;
  args.forEach((a, i) => {
    if (isStateOpt(a) && args[i + 1] !== undefined) v = args[i + 1];
    else if (typeof a === "string" && /^--s(?:t(?:a(?:t(?:e)?)?)?)?=/.test(a)) v = a.slice(a.indexOf("=") + 1);
  });
  return v || STATE;
}
/** 規格工具只收重開範圍、不收一般登記的兩種情況：規格已經發布（status 是 ready）；有任何一道閘門通過之後改路由旗標或需求回答 */
export function needsReopen(s, sub) {
  if (!s || typeof s !== "object") return "";
  if (s.status === "ready") return "規格已經發布（狀態是 ready）：規格工具這時不收任何會改範圍的登記，要先重開範圍";
  const gates = s.stage_gate_status && typeof s.stage_gate_status === "object" ? Object.values(s.stage_gate_status) : [];
  if (["route", "answer"].includes(sub) && gates.some((g) => g === "passed" || g?.status === "passed")) return `已經有閘門通過了：規格工具這時不收${sub === "route" ? "路由旗標" : "需求回答"}的變更，要先重開範圍`;
  return "";
}
/** 狀態檔記的專案根目錄（規格工具把它算進範圍指紋）跟這個專案現在的位置一不一樣；不一樣回那個路徑 */
export function stateRootMoved(s, root = needRoot()) {
  const r = s?.project?.root;
  if (typeof r !== "string" || !r) return "";
  const norm = (p) => path.resolve(p).replace(/[\\/]+$/, "").toLowerCase();
  return norm(r) === norm(root) ? "" : r;
}
export const MOVED_HOW = "規格工具的狀態檔記了專案的絕對路徑，而且把它算進範圍指紋：專案換了位置，這一份狀態工具就不收。做法只有三種：①把專案放回原本的路徑（換電腦就放在一樣的路徑）再接著做；②回原本那台、原本的路徑做完、發布，把根目錄的 PROGRAM_SPEC.md 送分支；③在這裡從 init 重新做規格（之前的工作單元、證據、閘門全部重來）。不要手改狀態檔裡的路徑";
/**
 * 「再跑一次」怎麼講：不把 -- 後面的參數重新組起來印（各家終端機的引號規則不一樣，使用者原話裡的引號、反引號、錢字號照貼會被改掉）；
 * 只印 -- 前面的部分和子指令的名字，-- 後面叫人照原本那一條。
 */
export const rerunHint = (opt, flags, sub, tail = "-- 後面照原本那一條，一個字都不用改") => `kh spec run ${opt}${flags.window && flags.window !== true ? ` --window ${flags.window}` : ""} -- ${sub} …（${tail}）`;
/** 範圍的三個需求面向（規格工具自己的旗標名）：做什麼、不做什麼、成功標準 */
export const SCOPE_DIMS = { PROBLEM_AND_OUTCOME: "問題與成果", SCOPE_AND_NON_GOALS: "範圍與非目標", ACCEPTANCE_AND_SUCCESS: "驗收與成功" };
/**
 * 規格草稿已經在了，而範圍的三個面向還有沒登記使用者回答的 → 回那幾個面向的名字（只給 kh spec status 提醒用，不擋）。
 * 只認這三個旗標名、只看旗標是不是 true；狀態檔沒有這一塊（讀不到、格式認不得）回 []。
 */
export function scopeUnanswered(s) {
  const flags = s?.scope_model?.requirement_answer_flags;
  if (!flags || typeof flags !== "object" || Array.isArray(flags)) return [];
  return Object.keys(SCOPE_DIMS).filter((k) => k in flags && flags[k] !== true);
}
/**
 * 有效的研究證據（evidence_records 裡 status 是 active 的）有幾筆查證日（checked_at）不是今天。
 * 狀態檔沒有 evidence_records、或它不是陣列（讀不到、格式認不得）回 -1（呼叫的人不印）。
 * 查證日認不得（不是 YYYY-MM-DD 開頭）的那一筆算「不是今天」（拿不準就提醒）。
 */
export function evidenceNotToday(s, day = today()) {
  if (!s || !Array.isArray(s.evidence_records)) return -1;
  return s.evidence_records.filter((e) => e && typeof e === "object" && e.status === "active" && String(e.checked_at || "").slice(0, 10) !== day).length;
}
/**
 * 等待發布的那一份檔頭的 scope_fingerprint 跟規格狀態檔現在的範圍指紋一不一樣。
 * 檔頭沒有這個欄位、或狀態檔讀不到範圍指紋 → 不查（回 ""）；不一樣回問題字串。
 */
export function stagedFingerprintProblem(raw, s) {
  const fp = String(parseFrontmatter(raw || "").data.scope_fingerprint ?? "").trim().replace(/^["']|["']$/g, "");
  if (!fp || !s || typeof s.scope_fingerprint !== "string" || !s.scope_fingerprint) return "";
  if (fp === s.scope_fingerprint) return "";
  return `發布前的狀態：等待發布的規格檔頭的 scope_fingerprint（${fp.slice(0, 12)}…）跟規格狀態現在的範圍指紋（${s.scope_fingerprint.slice(0, 12)}…）不一樣：這一份是照舊的範圍寫的。${STALE_FIX}，再照新範圍重新產生等待發布的那一份`;
}
/**
 * 規格已經發布、但正在改版：根目錄有 PROGRAM_SPEC.md，而規格狀態還沒到可以發布的那一段（stage 不是 ready）。
 * 回 { stage, from, hash8 } 或 null（沒有在改版，或兩邊的狀態都讀不到：照舊只看根目錄和 verify.json）
 */
export function specRevising() {
  const spec = readText(SPEC_FILE());
  if (spec == null) return null;
  const { state, from } = readSpecState();
  if (!state || state.stage === "ready") return null;
  return { stage: state.stage, from, hash8: hashText(spec).slice(0, 8) };
}
export const revisingText = (r) => `規格正在改版，等新版發布、kh spec verify 通過之後再送（根目錄還是上一版 ${r.hash8}…，新版還在「${r.stage}」這一段${r.from === SNAP_STATE_REL ? "；看的是快照裡的狀態：新版在別台發布過了，就在那台重存快照 kh spec snapshot save" : ""}）`;

/** 規格門檻（設計契約 §8.1）：回缺什麼。給工單 draft → proposed、kh baseline、kh check 用。revising = false：不看「正在改版」（kh check C17 另外提醒） */
export function specGateProblems(cfg, order = null, { revising = true } = {}) {
  const p = [];
  const spec = readText(SPEC_FILE());
  if (spec == null) return ["專案根目錄還沒有 PROGRAM_SPEC.md（規劃師用規格包做出來；有 Python 由規格工具發布，沒有 Python 由 kh spec verify --lite 發布）"];
  const v = readJson(VERIFY_FILE());
  if (!v) p.push("規格還沒驗證過（沒有 doc/data/specs/verify.json）：kh spec verify --window planner");
  else if (!sealOk(v)) p.push("doc/data/specs/verify.json 跟指令留的封條對不上（被手改過）：重跑 kh spec verify --window planner");
  else if (v.specHash !== hashText(spec)) p.push("PROGRAM_SPEC.md 在上次驗證之後改過了：重跑 kh spec verify --window planner");
  else if (v.result !== "pass") p.push(`上次規格驗證沒過（${(v.problems || []).length} 個問題）：修好再 kh spec verify --window planner`);
  else if (v.mode === "lite" && !cfg.rules.allowLiteSpec) p.push("規格只通過精簡驗證，而且 rules.allowLiteSpec 不是 true：找一台有 Python 3.11 的電腦跑完整驗證，或由使用者當下同意精簡驗證（kh spec verify --lite --said \"…\" --window planner）");
  // 已經發布、但正在改版：工單照新版寫、送出去會跟已發布的舊版對不上
  const rv = revising ? specRevising() : null;
  if (rv) p.push(revisingText(rv));
  if (order) {
    const f = order.data.feature;
    const dir = P("docs", "features", f || "?");
    if (!f) p.push("工單的 feature 沒填");
    else {
      const missing = ["spec.md", "plan.md", "tasks.md"].filter((x) => !exists(path.join(dir, x)));
      if (missing.length) p.push(`docs/features/${f}/ 少了 ${missing.join("、")}`);
      for (const x of ["spec.md", "plan.md", "tasks.md"]) {
        const ft = readText(path.join(dir, x)) || "";
        if (hasClarifyMark(ft)) p.push(`docs/features/${f}/${x} 還有沒解決的待澄清標記：${clarifyDetail(ft)}`);
      }
      const fspec = readText(path.join(dir, "spec.md")) || "";
      const acs = [...new Set(String(order.body).match(/\bAC-\d+\b/g) || [])];
      const lost = acs.filter((a) => !new RegExp(`\\b${a}\\b`).test(fspec));
      if (fspec && lost.length) p.push(`工單的驗收條件 ${lost.join("、")} 在 docs/features/${f}/spec.md 裡找不到（編號要一樣）`);
    }
    const refs = String(order.data.spec_refs || "").split(",").map((s) => s.trim()).filter(Boolean);
    const gone = refs.filter((r) => !new RegExp(`(^|[^A-Za-z0-9-])${r.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9-])`).test(spec));
    if (gone.length) p.push(`spec_refs 的 ${gone.join("、")} 在 PROGRAM_SPEC.md 裡找不到`);
  }
  return p;
}

export async function spec(argv) {
  const [sub, ...rest] = argv;
  const cfg = loadConfig();
  needSchema(cfg);
  if (sub === "doctor") return doctor();
  if (sub === "status") return status(cfg);
  if (sub === "run") return passThrough(cfg, rest, "state_manager.py", "規格狀態工具（kh spec run）", "kh spec run -- show --compact");
  if (sub === "kb") return passThrough(cfg, rest, "query_knowledge.py", "知識庫查詢（kh spec kb）", "kh spec kb -- --list-domains");
  if (sub === "kb-build") return kbBuild(cfg, rest);
  if (sub === "verify") return verify(cfg, rest);
  if (sub === "snapshot") return snapshot(cfg, rest);
  die(USAGE, 2);
}

/** 有 Python 的電腦上，想走精簡驗證怎麼做 */
export const LITE_HOW = '想走精簡驗證（不跑驗證腳本，只做結構和內容檢查；有 Python 時建議走完整驗證）：草稿放 doc/data/specs/PROGRAM_SPEC.draft.md，使用者當下同意後，讓指令把這台當成沒有 Python 再跑：KICKOFF_PYTHON=none node tools/kickoff/kh.mjs spec verify --lite --said "<他說的字>" --window planner（PowerShell：$env:KICKOFF_PYTHON="none"; node tools/kickoff/kh.mjs spec verify --lite …；跑完 Remove-Item Env:KICKOFF_PYTHON）';
function doctor() {
  let fails = 0;
  const py = findPython();
  if (py) ok(`Python ${py.version}（${[py.cmd, ...py.pre].join(" ")}）`);
  else (bad("這台找不到 Python 3.11 以上（試過 python、python3、py -3）", "裝 Python 3.11 以上；真的沒辦法裝，走沒有 Python 的路：草稿寫在 doc/data/specs/PROGRAM_SPEC.draft.md，使用者當下同意後 kh spec verify --lite --said \"…\" --window planner"), fails++);
  for (const f of ["scripts/state_manager.py", "scripts/validate_spec.py", "scripts/query_knowledge.py", "assets/program-spec-template.md", "assets/spec-state.schema.json", "assets/knowledge.db"]) {
    if (exists(TOOL(...f.split("/")))) ok(`tools/spec/${f}`);
    else (bad(`少了 tools/spec/${f}`, "從開工包把 tools/spec/ 整個複製回來"), fails++);
  }
  if (py && !fails)
    for (const s of ["state_manager.py", "validate_spec.py", "query_knowledge.py"]) {
      const r = runTool(py, s, ["--help"]);
      if (r.code === 0) ok(`${s} 跑得起來`);
      else (bad(`${s} 跑不起來（結束代碼 ${r.code}）`, (r.err || r.out).split("\n").filter(Boolean).slice(-1)[0] || "看上面的錯誤"), fails++);
    }
  say(fails ? `\n✖ ${fails} 項要處理` : "\n✓ 規格工具可以用。每個子指令怎麼下，看規劃師的 規格包/11-狀態工具操作手冊.md（用 kh spec run --window planner -- … 執行）。");
  if (py) say(`  ${LITE_HOW}`);
  return fails ? 1 : 0;
}

function status(cfg) {
  const py = findPython();
  say(`規格工具：${py ? `Python ${py.version}` : "這台沒有 Python 3.11 以上（只報檔案在不在；規格走精簡驗證那條路）"}`);
  const statePath = P(...STATE.split("/"));
  const v0 = readJson(VERIFY_FILE());
  // 精簡驗證那條路：沒有 Python（或 KICKOFF_PYTHON=none），或上次發布就是精簡驗證、規格工具也沒初始化過 → 不教人跑規格工具的 init，講精簡路線的下一步
  const litePublished = v0?.mode === "lite" && v0?.result === "pass";
  const liteNext = litePublished
    ? '規格已經用精簡驗證發布。要改規格：改 doc/data/specs/PROGRAM_SPEC.draft.md，使用者當下同意後再跑 kh spec verify --lite --said "<他說的字>" --window planner；收尾：找一台有 Python 3.11 以上的電腦跑完整驗證（docs/ENTROPY_LOG.md 那一筆寫了怎麼收）'
    : '草稿照規格包的二十六章寫在 doc/data/specs/PROGRAM_SPEC.draft.md，使用者當下同意只做精簡驗證後：kh spec verify --lite --said "<他說的字>" --window planner';
  if (!py) {
    for (const [f, what] of [[STATE, "狀態檔"], [".spec-work/draft/PROGRAM_SPEC.md", "工具的草稿"], [".spec-work/release/PROGRAM_SPEC.md", "等待發布的規格"], ["doc/data/specs/PROGRAM_SPEC.draft.md", "沒有 Python 時的草稿"], ["doc/data/specs/_spec-work-snapshot", "工作狀態的快照"]]) say(`  ${exists(P(...f.split("/"))) ? "✓" : "—"} ${f}（${what}）`);
    say(`精簡驗證那條路的下一步：${liteNext}`);
  } else if (!exists(statePath) && litePublished) say(`狀態：走的是精簡驗證那條路（規格工具沒有初始化，這條路不用）。下一步：${liteNext}`);
  else if (!exists(statePath)) say(`狀態：還沒初始化（沒有 ${STATE}）。開始：kh spec run --window planner -- init --project "${cfg.project.name}" --output PROGRAM_SPEC.md${exists(SNAPSHOT()) ? "；別台電腦做到一半的：kh spec snapshot restore --window planner" : ""}`);
  else {
    let s = null;
    const r = runTool(py, "state_manager.py", ["show", "--state", STATE, "--compact"]);
    try {
      s = JSON.parse(r.out);
    } catch {}
    if (!s) warn(`${STATE} 讀不出來：${(r.err || r.out).split("\n").filter(Boolean).slice(-1)[0] || ""}`);
    else {
      const gates = s.stage_gate_status || {};
      const gs = (g) => (typeof gates[g] === "string" ? gates[g] : gates[g]?.status || "pending");
      say(`狀態：第 ${s.revision ?? "?"} 版；目前在「${s.stage || "?"}」這一段；${s.status || ""}`);
      say(`閘門：${["G0", "G1", "G2", "G3", "G4", "G5", "G6"].map((g) => `${g} ${gs(g) === "passed" ? "✓" : gs(g) === "failed" ? "✖" : "…"}`).join("  ")}`);
      const gaps = (s.blocking_gaps || []).filter((g) => (g.status || "open") === "open");
      if (gaps.length) say(`還擋著的缺口 ${gaps.length} 個：${gaps.slice(0, 5).map((g) => g.summary || g.gap_id || "").join(";")}`);
      const un = s.unanswered_requirement_flags || [];
      if (un.length) say(`還沒回答的需求面向：${un.join("、")}`);
      if (s.next_action) say(`下一步（規格工具記的）：${s.next_action}`);
    }
  }
  const spec = readText(SPEC_FILE());
  say(`\n根目錄的 PROGRAM_SPEC.md：${spec == null ? "還沒有" : `有（${spec.split("\n").length} 行）`}`);
  // 規格工具的兩個坑：直接讀狀態檔（不用 Python）。讀不到不擋，照實說這一項沒檢查
  const ss = readSpecState();
  if (!ss.state) say(`  ? ${NO_STATE_LINE}（${ss.why}）`);
  else {
    const stale = staleCompletedUnits(ss.state);
    if (stale.length) say(`  ✖ 這幾個已經完成的工作單元現在是舊輸入（範圍指紋變了），發布（ready）會被擋：${stale.join("、")}。${STALE_FIX}`);
    const rv = specRevising();
    if (rv) say(`  ✖ 規格重開中：根目錄還是上一版（雜湊前 8 碼 ${rv.hash8}），新版還在「${rv.stage}」這一段${rv.from === SNAP_STATE_REL ? "（看的是快照裡的狀態）" : ""}`);
    // 還開著的審查發現（只提醒，不改結束代碼）：閘門顯示通過，發布（ready）照樣會因為它們被擋
    const openF = Array.isArray(ss.state.review_findings) ? ss.state.review_findings.filter((f) => f && f.status === "open").map((f) => f.finding_id || "?") : [];
    if (openF.length) say(`  ? 還有 ${openF.length} 筆審查發現開著（${openF.slice(0, 8).join("、")}${openF.length > 8 ? "…" : ""}）：閘門照樣顯示通過，但發布（ready）會因為它們被擋；修好、驗過、標 resolve 才能發布`);
    const moved = stateRootMoved(ss.state);
    if (moved) say(`  ✖ 這一份規格狀態是在 ${moved} 做的，這個專案現在在 ${needRoot()}。${MOVED_HOW}`);
    // 研究證據的查證日（只提醒，不改結束代碼）：讀不到、格式認不得就不印
    const old = evidenceNotToday(ss.state);
    if (old > 0) say(`  ? 有 ${old} 筆證據的查證日不是今天；線上模式發布當天要重查`);
    // 範圍題先問完才寫草稿（只提醒，不改結束代碼）：草稿已經在了，而範圍的三個面向還有沒登記使用者回答的
    const drafts = [".spec-work/draft/PROGRAM_SPEC.md", "doc/data/specs/PROGRAM_SPEC.draft.md"].filter((f) => exists(P(...f.split("/"))));
    const open = drafts.length && ss.state.stage !== "ready" ? scopeUnanswered(ss.state) : [];
    if (open.length) say(`  ? 規格草稿已經在了（${drafts.join("、")}），但這幾個範圍的面向還沒有登記使用者的回答：${open.map((k) => `${k}（${SCOPE_DIMS[k]}）`).join("、")}。範圍題要使用者答完、登記完才寫規格草稿；他還沒答，規劃停在研究和列題`);
  }
  const probs = specGateProblems(cfg);
  const v = readJson(VERIFY_FILE());
  if (v) say(`上次驗證：${v.at}（${String(v.computer || "還沒設定").replace(/^（(.*)）$/, "$1")}），${v.mode === "lite" ? "精簡驗證" : "完整驗證"}，結果 ${v.result === "pass" ? "通過" : "沒過"}`);
  if (probs.length) {
    say("規格門檻還沒過：");
    probs.forEach((x) => say(`  ✖ ${x}`));
    say("（結束代碼 1：規格門檻還沒過；用 && 串指令時後面的不會跑）");
    return 1;
  }
  say("✓ 規格門檻過了（工單可以送出、版本定位的第 4 個前提成立）。");
  return 0;
}

/** 重開範圍會讓什麼失效（照 state_manager.py 的 reopen-scope：全部，不是只有下游） */
export const REOPEN_ALL = "重開範圍會讓全部的工作單元失效、全部的審查發現重開、全部的研究證據要重驗、全部的閘門重來（不是只有下游）";
function passThrough(cfg, argv, script, what, example) {
  const { flags, rest, pos } = parseArgs(argv);
  actor(cfg, flags, { roles: ["planner"], what, optional: true });
  const args = rest.length ? rest : pos;
  if (!args.length) die(`用法：${example.replace(" -- ", " [--window planner] -- ")}`, 2);
  const isState = script === "state_manager.py";
  const help = args.includes("--help") || args.includes("-h");
  // kh 自己的選項誤寫在 -- 後面：會原樣轉給工具（工具不認得）。只提醒，不擋
  if (args.includes("--window")) process.stderr.write("？ --window 是 kh 自己的選項，要寫在 -- 前面（寫在 -- 後面會原樣轉給工具）。\n");
  for (const k of ["yes-reopen-all", "yes-stale-units"]) if (flags[k] !== undefined && flags[k] !== true) die(`--${k} 後面不接值（帶了就是確定要做；寫在 -- 前面）`, 2);
  // 重開範圍：跑之前先講清楚會失效什麼，要明講 --yes-reopen-all（kh spec run 自己的選項，寫在 -- 前面）。標準輸出只留給工具，提醒寫到標準錯誤
  const reopen = isState && ["reopen-scope", "revision"].includes(args[0]);
  if (flags["yes-reopen-all"] !== undefined && !reopen) die("--yes-reopen-all 只跟重開範圍一起用：kh spec run --yes-reopen-all [--window planner] -- reopen-scope …", 2);
  if (reopen && !help) {
    process.stderr.write(`！ ${REOPEN_ALL}。之後每個工作單元要照新範圍重做、重驗，證據要當天重查，閘門要一道一道重新過，最後再發布一次。\n`);
    if (flags["yes-reopen-all"] === undefined) {
      process.stderr.write(`✖ 這一次沒有跑（重開範圍要明講）。\n  下一步：確定要全部重來：拿原本那一條指令，在 -- 前面加 --yes-reopen-all 再跑一次：${rerunHint("--yes-reopen-all", flags, args[0])}\n`);
      return 1;
    }
  }
  const statePath = isState ? path.resolve(needRoot(), stateArg(args)) : null;
  const before = statePath ? readJson(statePath) : null;
  // 讀不到狀態檔（不存在、讀不懂）：下面兩項檢查（登記之前先停、跑完比對範圍指紋）做不了，照實說，照樣往下跑
  if (isState && !help && !NO_STATE_SUBS.includes(args[0]) && (!before || typeof before !== "object" || Array.isArray(before))) process.stderr.write(`？ ${NO_STATE_LINE}（${exists(statePath) ? "讀不懂" : "沒有"} ${rel(statePath) || stateArg(args)}）\n`);
  // 會改範圍指紋的登記（先登記、再走查）：已經有「完成、輸入還是現在範圍」的工作單元時，先講清楚哪幾個會變成舊輸入，要明講 --yes-stale-units（kh spec run 自己的選項，寫在 -- 前面）才跑
  const fpSub = isState && FP_SUBS.includes(args[0]);
  if (isState && !help && before && typeof before === "object" && !NO_STATE_SUBS.includes(args[0])) {
    const moved = stateRootMoved(before);
    if (moved) process.stderr.write(`✖ 這一份規格狀態是在 ${moved} 做的，這個專案現在在 ${needRoot()}。${MOVED_HOW}。\n`);
  }
  if (fpSub && !help) {
    const why = needsReopen(before, args[0]);
    if (why) {
      process.stderr.write(`✖ 這一次沒有跑：${why}。加 --yes-stale-units 也不會收。\n  下一步：這個改動真的要做，就是範圍改了：照規格包 11 的重開範圍那一節，kh spec run --yes-reopen-all [--window planner] -- reopen-scope …（${REOPEN_ALL}）；不是範圍改了，就不要登記這一筆。\n`);
      return 1;
    }
  }
  if (flags["yes-stale-units"] !== undefined && !fpSub) die(`--yes-stale-units 只跟會改範圍指紋的登記一起用（${FP_SUBS.join("、")}）：kh spec run --yes-stale-units [--window planner] -- <子指令> …`, 2);
  if (fpSub && !help) {
    const fresh = freshCompletedUnits(before);
    if (fresh.length) {
      process.stderr.write(`！ 這一筆登記（${args[0]}）會改範圍指紋（${FP_SUBS.join("、")} 都先停，不分內容）：下面這幾個已經完成的工作單元會變成舊輸入，發布（ready）會被擋，每一個都${STALE_FIX}：${fresh.join("、")}\n`);
      if (flags["yes-stale-units"] === undefined) {
        // 選項誤寫在 -- 後面：會原樣轉給工具（工具不認得），所以這裡當成沒帶，講清楚位置；提示也改成「只拿掉那一個」
        const misplaced = args.includes("--yes-stale-units");
        process.stderr.write(`✖ 這一次沒有跑（已經有走查完成的工作單元，登記要明講）。同一批要登記的（使用者的回答、事實、假設、架構決策、路由旗標、需求回答）先備齊、一次登記完，再重驗一次；使用者的回答等這一批到齊。${misplaced ? "\n  --yes-stale-units 是 kh spec run 自己的選項，要寫在 -- 前面（寫在 -- 後面會原樣轉給規格工具，不算有帶）：把 -- 後面那一個拿掉。" : ""}\n  下一步：這一批都備齊了、確定現在登記：拿原本那一條指令，在 -- 前面加 --yes-stale-units 再跑一次：${misplaced ? rerunHint("--yes-stale-units", flags, args[0], "-- 後面照原本那一條，只拿掉那一個 --yes-stale-units，其他一個字都不用改") : rerunHint("--yes-stale-units", flags, args[0])}；還沒備齊就等備齊再一起登記。\n`);
        return 1;
      }
    }
  }
  const py = findPython();
  if (!py) block("這台找不到 Python 3.11 以上，規格工具跑不起來。", "kh spec doctor 看缺什麼；裝好 Python 再試。沒辦法裝的電腦走另一條路：草稿寫在 doc/data/specs/PROGRAM_SPEC.draft.md，kh spec verify --lite --said \"…\" --window planner");
  // 跑之前和跑之後比對狀態檔：範圍指紋變了、而且有已經完成的工作單元變成舊輸入 → 當場提醒
  const r = runTool(py, script, args, { inherit: true });
  if (statePath && before && typeof before === "object") {
    const after = readJson(statePath);
    if (after && typeof after === "object" && after.scope_fingerprint !== before.scope_fingerprint) {
      const stale = staleCompletedUnits(after);
      if (stale.length) process.stderr.write(`！ 範圍指紋變了：下面這幾個已經完成的工作單元現在是舊輸入，發布（ready）會被擋。${STALE_FIX}：${stale.join("、")}\n`);
    }
  }
  return r.code === 0 ? 0 : r.code === 2 ? 2 : 1;
}

/** 重建或檢查內建知識庫（tools/spec/scripts/build_knowledge_db.py）。只做 --check 任何窗口都可以；真的重建會改 tools/spec/assets/，只有總控，而且要使用者當下同意 */
function kbBuild(cfg, argv) {
  const { flags, rest, pos } = parseArgs(argv);
  const args = rest.length ? rest : pos;
  const checkOnly = args.includes("--check");
  if (!checkOnly) {
    actor(cfg, flags, { roles: ["control"], what: "重建內建知識庫（會改 tools/spec/assets/，那是門檻本身，歸總控）", gate: false, optional: true });
    const said = needSaid(flags, "重建內建知識庫");
    logConsent("重建規格工具的內建知識庫（kh spec kb-build）", said);
  }
  const py = findPython();
  if (!py) block("這台找不到 Python 3.11 以上，知識庫工具跑不起來。", "kh spec doctor 看缺什麼");
  const r = runTool(py, "build_knowledge_db.py", args, { inherit: true });
  return r.code === 0 ? 0 : r.code === 2 ? 2 : 1;
}

/** 用驗證腳本驗一份規格（file 要叫 PROGRAM_SPEC.md,dir 裡只能有它一個檔）；回問題清單和摘要 */
function validate(py, file, dir, offline) {
  const problems = [];
  // 預設是線上模式：帶驗證腳本的嚴格新鮮度檢查（--strict-current）；--offline 才不帶
  const r = runTool(py, "validate_spec.py", [file, "--public-dir", dir, "--json", ...(offline ? [] : ["--strict-current"])]);
  let rep = null;
  try {
    rep = JSON.parse(r.out);
  } catch {}
  if (!rep) return { problems: [`驗證腳本沒有交出看得懂的結果（結束代碼 ${r.code}）：${(r.err || r.out).split("\n").filter(Boolean).slice(-1)[0] || ""}`], validator: null };
  for (const e of rep.errors || []) problems.push(`驗證腳本 ${e.code}:${e.message}${e.line ? `（第 ${e.line} 行）` : ""}${e.section !== undefined ? `（第 ${e.section} 章）` : ""}`);
  return { problems, validator: { valid: !!rep.valid, errors: (rep.errors || []).length, warnings: (rep.warnings || []).length } };
}
/** 印驗證結果。沒過時：畫面只印前 40 項（--all 全部印），完整清單一律另外寫進 doc/data/scratch/planner/verify-problems-<時間>.txt */
function report(title, problems, { all = false } = {}) {
  say(`${title}：${problems.length ? `沒過，${problems.length} 個問題` : "通過"}`);
  if (!problems.length) return;
  (all ? problems : problems.slice(0, 40)).forEach((m) => say(`  ✖ ${m}`));
  if (!all && problems.length > 40) say(`  …還有 ${problems.length - 40} 個（加 --all 全部印在畫面上）`);
  const f = P("doc", "data", "scratch", "planner", `verify-problems-${stamp()}.txt`);
  try {
    writeText(f, `# ${title}\n# 時間：${nowSec()}（${computerName()}）\n# 共 ${problems.length} 項\n\n${problems.map((m, i) => `${i + 1}. ${m}`).join("\n")}\n`);
    say(`  共 ${problems.length} 項，完整清單在 ${rel(f)}`);
  } catch (e) {
    say(`  共 ${problems.length} 項（完整清單沒寫成：${e?.message || e}；加 --all 全部印在畫面上）`);
  }
}

function verify(cfg, argv) {
  const { flags } = parseArgs(argv);
  const win = actor(cfg, flags, { roles: ["planner"], what: "規格驗證（kh spec verify）", optional: true });
  const py = findPython();
  const offline = !!flags.offline;
  // 離線（不帶嚴格新鮮度檢查）要使用者當下同意的原話：先檢查有沒有給（沒有就是用法錯誤），真的要跑驗證腳本時才記進 docs/ENTROPY_LOG.md
  const offlineSaid = offline ? needSaid(flags, "離線驗證規格（--offline，不帶嚴格新鮮度檢查）") : "";
  const logOffline = () => {
    if (!offline) return;
    const said = offlineSaid;
    const eid = addEntropy(`規格離線驗證（--offline${flags.staged ? " --staged" : ""}）`, [`時間：${nowSec()}，電腦 ${computerName()}`, `使用者原話：「${maskEmail(said)}」`, "做了什麼：這次規格驗證沒有帶驗證腳本的嚴格新鮮度檢查（研究資料可能不是最新的）", "怎麼收尾：能上網的時候重跑一次 kh spec verify（線上模式）；規格檔頭 research_mode 寫 offline_accepted 並引用這一筆；總控另外在 docs/REQUEST_LOG.md 記一列 APPROVED-NNN", "Status:open"]);
    logConsent(`規格離線驗證（${eid}）`, said);
    process.stderr.write(`（--offline：不帶嚴格新鮮度檢查；使用者的同意記在 docs/ENTROPY_LOG.md(${eid})。規格檔頭 research_mode 要是 offline_accepted、引用這一筆，總控另外在 docs/REQUEST_LOG.md 記一列。）\n`);
  };
  // --- 發布之前，驗等待發布的那一份（不寫 verify.json）---
  if (flags.staged) {
    if (!py) block("這台找不到 Python 3.11 以上；--staged 是規格工具那條路用的。", "沒有 Python 的路：kh spec verify --lite --said \"…\" --window planner（它檢查 doc/data/specs/PROGRAM_SPEC.draft.md）");
    if (!exists(STAGED())) block("還沒有等待發布的規格（.spec-work/release/PROGRAM_SPEC.md）。", "照規格包走到驗證那一段，把唯一的草稿放進 .spec-work/release/ 再驗");
    const raw = readText(STAGED());
    logOffline();
    const problems = [...structureProblems(raw).map((m) => `結構：${m}`), ...validate(py, STAGED(), path.dirname(STAGED()), offline).problems];
    // 規格工具的坑：已經完成的工作單元是舊輸入時，格式檢查過了、發布（ready）還是會被擋。當成一項沒過
    const ss = readSpecState();
    if (!ss.state) say(`  ? ${NO_STATE_LINE}（${ss.why}）`);
    else {
      const stale = staleCompletedUnits(ss.state);
      if (stale.length) problems.push(`發布前的狀態：這幾個已經完成的工作單元現在是舊輸入（範圍指紋變了）：${stale.join("、")}。格式檢查過了，但發布（ready）會被擋：${STALE_FIX}`);
      const fpp = stagedFingerprintProblem(raw, ss.state);
      if (fpp) problems.push(fpp);
    }
    report(`等待發布的規格（.spec-work/release/PROGRAM_SPEC.md；Python ${py.version}：驗證腳本 + 結構檢查）`, problems, { all: !!flags.all });
    say(problems.length ? "  下一步：照上面每一項修草稿，再驗一次；全部過了才發布。" : "  下一步：確認發布版那一輪提前做的話，先不要發布：這一份就是發布候選，請總控派產品經理審它（kh review submit plan … --spec-file .spec-work/release/PROGRAM_SPEC.md --release-candidate），通過之後內容不再動、才發布。發布後才交的話：用規格工具發布（kh spec run --window planner -- ready …），發布之後 kh spec verify --window planner 驗根目錄那一份並寫紀錄。這一次沒有寫 verify.json。");
    return problems.length ? 1 : 0;
  }
  // --- 沒有 Python 的路：檢查草稿，通過就發布成根目錄的 PROGRAM_SPEC.md ---
  if (flags.lite) {
    const said = needSaid(flags, "精簡驗證");
    if (py) block(`這台有 Python ${py.version}，可以跑完整驗證；精簡驗證只給沒有 Python 的電腦用。`, `kh spec verify --window planner（不加 --lite）。${LITE_HOW}`);
    const draft = readText(DRAFT_FILE());
    if (draft == null) block("找不到 doc/data/specs/PROGRAM_SPEC.draft.md。", "沒有 Python 時，規格的草稿寫在這個檔（照範本 tools/kickoff/templates/PROGRAM_SPEC.template.md 的二十六章）；寫完再跑一次");
    const tplText = readText(path.join(needRoot(), "tools", "kickoff", "templates", "PROGRAM_SPEC.template.md")) || "";
    const problems = [...structureProblems(draft).map((m) => `結構：${m}`), ...liteProblems(draft, tplText).map((m) => `內容：${m}`)];
    report("精簡驗證（結構和內容檢查，不跑驗證腳本：doc/data/specs/PROGRAM_SPEC.draft.md）", problems, { all: !!flags.all });
    if (problems.length) {
      say("  下一步：照上面每一項修草稿，再跑一次。根目錄的 PROGRAM_SPEC.md 沒有動。");
      return 1;
    }
    fs.copyFileSync(DRAFT_FILE(), SPEC_FILE());
    writeJson(VERIFY_FILE(), sealObject({ at: nowSec(), computer: computerName(), window: win || "", specHash: hashText(draft), mode: "lite", result: "pass", python: "", validator: null, problems: [], said: maskEmail(said) }));
    if (!cfg.rules.allowLiteSpec) {
      cfg.rules.allowLiteSpec = true;
      saveConfig(cfg);
    }
    const eid = addEntropy("規格只做精簡驗證（這台沒有 Python 3.11）", [`時間：${nowSec()}，電腦 ${computerName()}`, `使用者原話：「${maskEmail(said)}」`, "做了什麼：rules.allowLiteSpec 改成 true；規格只檢查了結構，沒有跑驗證腳本；草稿複製成根目錄的 PROGRAM_SPEC.md", "怎麼收尾：找一台有 Python 3.11 以上的電腦跑 kh spec verify（完整驗證），通過後把 rules.allowLiteSpec 改回 false", "Status:open"]);
    logConsent(`規格精簡驗證（${eid}）`, said);
    ok("草稿複製成根目錄的 PROGRAM_SPEC.md，寫了 doc/data/specs/verify.json（標「只通過精簡驗證」）");
    warn(`rules.allowLiteSpec = true；記在 docs/ENTROPY_LOG.md(${eid})。使用者的這次接受，總控另外在 docs/REQUEST_LOG.md 記一列 APPROVED-NNN。`);
    if (win) footer(cfg, win, "規格通過精簡驗證", `${windowName(cfg, "planner")}接著做迴圈判定（kh loop decide --scope project … --window planner）和通用開發法（docs/DEV_METHOD.md）`);
    return 0;
  }
  // --- 完整驗證：根目錄的 PROGRAM_SPEC.md ---
  const raw = readText(SPEC_FILE());
  if (py && raw == null) block("專案根目錄還沒有 PROGRAM_SPEC.md。", "規劃師照規格包走完 G0 ~ G6，由規格工具發布（kh spec run --window planner -- ready …）之後再驗證；發布之前想先驗：kh spec verify --staged --window planner");
  if (!py) block("這台找不到 Python 3.11 以上，沒辦法跑完整驗證。", "裝 Python 3.11 以上（kh spec doctor）；真的不能裝：問使用者同不同意只做精簡驗證，同意就把草稿放在 doc/data/specs/PROGRAM_SPEC.draft.md，再 kh spec verify --lite --said \"<他說的字>\" --window planner");
  // 驗證腳本要求發布資料夾裡只有 PROGRAM_SPEC.md 一個檔，所以複製一份到暫存資料夾去驗（內容一樣）
  const tmp = runtime("tmp", `spec-verify-${process.pid}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  fs.copyFileSync(SPEC_FILE(), path.join(tmp, "PROGRAM_SPEC.md"));
  logOffline();
  const v = validate(py, path.join(tmp, "PROGRAM_SPEC.md"), tmp, offline);
  fs.rmSync(tmp, { recursive: true, force: true });
  const problems = [...structureProblems(raw).map((m) => `結構：${m}`), ...v.problems];
  const result = problems.length ? "fail" : "pass";
  writeJson(VERIFY_FILE(), sealObject({ at: nowSec(), computer: computerName(), window: win || "", specHash: hashText(raw), mode: "full", offline, result, python: py.version, validator: v.validator, problems, said: "" }));
  report(`完整驗證（Python ${py.version}：驗證腳本 + 結構檢查）`, problems, { all: !!flags.all });
  say("  結果寫在 doc/data/specs/verify.json（規格之後改了要重新驗證，不然新的工單送不出去）。");
  say(`  ${LITE_HOW}`);
  if (result !== "pass") {
    say("  下一步：照上面每一項修規格（用規格工具改、重新發布），再跑一次 kh spec verify --window planner。");
    return 1;
  }
  if (win) footer(cfg, win, "規格驗證通過", `${windowName(cfg, "planner")}接著做迴圈判定（kh loop decide --scope project … --window planner）和通用開發法（docs/DEV_METHOD.md）`);
  return 0;
}

/** 換電腦接著做規格：.spec-work/ 不進版控，所以存一份快照到 doc/data/specs/_spec-work-snapshot/（會進版控） */
function snapshot(cfg, argv) {
  const [sub, ...rest] = argv;
  const { flags } = parseArgs(rest);
  if (sub !== "save" && sub !== "restore") die("用法：kh spec snapshot save|restore [--window planner]", 2);
  const win = actor(cfg, flags, { roles: ["planner"], what: "規格工作狀態的快照（kh spec snapshot）", optional: true });
  const copy = (from, to) => {
    let n = 0;
    for (const f of walk(from, { skip: [".git", "__pycache__"] })) {
      const r = path.relative(from, f);
      if (path.basename(f) === ".gitignore" || /\.lock$/.test(f)) continue; // .spec-work/.gitignore 是「全部忽略」，帶過去快照就進不了版控
      fs.mkdirSync(path.dirname(path.join(to, r)), { recursive: true });
      fs.copyFileSync(f, path.join(to, r));
      n++;
    }
    return n;
  };
  if (sub === "save") {
    if (!exists(WORK())) block("這台沒有 .spec-work/（規格工具還沒初始化）。", "沒有東西可以存；從別台接著做的話用 kh spec snapshot restore --window planner");
    const leaks = [];
    for (const f of walk(WORK(), { skip: [".git", "__pycache__"] })) {
      const buf = fs.readFileSync(f);
      if (buf.length > 2 * 1024 * 1024 || looksBinary(buf)) continue;
      const hits = scanSecrets(buf.toString("utf8"));
      if (hits.length) leaks.push(`${rel(f)}：${hits.join("、")}`);
    }
    if (leaks.length) block(`.spec-work/ 裡有像金鑰的字，快照會進版控，所以不存：\n  - ${leaks.join("\n  - ")}`, "把值從規格的工作檔拿掉（規格和工作區都不能放金鑰、權杖、沒遮的正式資料），再存一次");
    fs.rmSync(SNAPSHOT(), { recursive: true, force: true });
    const n = copy(WORK(), SNAPSHOT());
    writeText(path.join(SNAPSHOT(), "README.md"), `# 規格工作狀態的快照\n\n> 這個資料夾是做什麼的：.spec-work/ 的複本，給換電腦接著做規格用。\n> 誰維護：只由 \`kh spec snapshot save\` 寫，不要手改。\n> 什麼時候更新：規劃師做到一個段落、要換電腦之前。\n\n- 存的時間：${nowSec()}（${computerName()}）\n- 還原：在另一台電腦（那台沒有 .spec-work/ 時）跑 \`kh spec snapshot restore\`\n`);
    ok(`存了 ${n} 個檔到 doc/data/specs/_spec-work-snapshot/（這個資料夾會進版控：告訴總控一起送分支）`);
    say(`  注意：規格工具的狀態檔記了這個專案的位置（${needRoot()}）。另一台電腦要把專案放在一樣的路徑才還原得了、接著做得了`);
    if (win) footer(cfg, win, "規格工作狀態已經存成快照", "告訴總控把 doc/data/specs/_spec-work-snapshot/ 送分支；另一台電腦 kh catchup --window control 之後 kh spec snapshot restore --window planner");
    return 0;
  }
  if (exists(WORK())) block("這台已經有 .spec-work/，不會覆蓋（怕蓋掉這台做到一半的）。", "確定要用快照的版本：先確認這台的 .spec-work/ 不要了，自己把它移走，再跑一次");
  if (!exists(SNAPSHOT())) block("找不到快照（doc/data/specs/_spec-work-snapshot/）。", "在原本做規格的那台跑 kh spec snapshot save --window planner 並送分支；這台 kh catchup --window control 之後再還原");
  const snapState = readJson(path.join(SNAPSHOT(), "spec-state.json"));
  const movedFrom = stateRootMoved(snapState);
  if (movedFrom) block(`快照裡的規格狀態是在 ${movedFrom} 做的，這個專案現在在 ${needRoot()}：還原了規格工具也不收。`, MOVED_HOW);
  const n = copy(SNAPSHOT(), WORK());
  fs.rmSync(path.join(WORK(), "README.md"), { force: true });
  writeText(path.join(WORK(), ".gitignore"), "*\n!.gitignore\n");
  ok(`從快照還原了 ${n - 1} 個檔到 .spec-work/`);
  if (win) footer(cfg, win, "規格工作狀態已經還原", "kh spec status 看做到哪一段，再照規格包接著做");
  else say("  下一步：kh spec status 看做到哪一段。");
  return 0;
}
