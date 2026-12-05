// log-prompt（把使用者的話記進對話紀錄）、selftest（在系統暫存資料夾把整套流程跑一遍）、selftest --kit（開工包齊不齊）
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { say, ok, die, exists, parseArgs, loadConfig, needSchema, windowOf, run, logConversation, isOtherComputer, appendText, P, safeQuote, maskEmail, scanSecrets, defaultWindows, DEFAULT_RULES, SCHEMA, hashFile, halfPunct, punctKey, samePunct, isHeading, mdSection, mdTable, mdTableAppend, punctPattern, splitRow } from "../lib/core.mjs";
import { PERSONA_FILES, SHARED_DISCIPLINE, versionTableOf, handoffFactory, skillInfoText } from "../lib/windows.mjs";
import { listAgents } from "../lib/agents.mjs";
import { METHODS, UI_ASPECTS, QUESTION_ASPECTS, LOOP_HEADER, checkFunctional, checkUiReview, checkQuestioning, readLoopDecisions, sameHeader } from "../lib/records.mjs";
import { appendToSection } from "../lib/orders.mjs";
import { addFromPrompt } from "../lib/todo.mjs";
import { findPython, CHAPTERS } from "./spec.mjs";
import { gitSelftest, batch2Selftest, align1Selftest, reviewFixSelftest, round4Selftest, round4FinishSelftest, lastFixSelftest, round5Selftest, closingSelftest, round6Selftest, round6bSelftest } from "./selftest-git.mjs";
import { gaBlock } from "./setup.mjs";

export async function logPrompt(argv) {
  const { flags, pos } = parseArgs(argv);
  const cfg = loadConfig();
  needSchema(cfg);
  const USE = '用法：kh log-prompt "<使用者的話>" | --text-file <檔>  [--window <id>] [--question "<問他的題目原文>" [--options "<選項一> / <選項二> / …"] [--asked-by "<誰問的、怎麼問的>"]]';
  // 長的、有路徑或引號的原話：從檔案讀（UTF-8，去掉結尾的換行），不用在命令列重打（重打容易打錯、終端機的引號規則會改字）
  if (flags["text-file"] !== undefined) {
    if (flags["text-file"] === true || !String(flags["text-file"]).trim()) die(`--text-file 後面要接檔名。${USE}`, 2);
    if (pos.length) die(`原話只能一個來源：命令列寫了字，又給了 --text-file。${USE}`, 2);
  }
  let text = pos.join(" ").trim();
  if (flags["text-file"] !== undefined) {
    const f = path.resolve(String(flags["text-file"]));
    if (!exists(f)) die(`找不到 --text-file 的檔：${f}`, 2);
    text = fs.readFileSync(f, "utf8");
    if (text.codePointAt(0) === 0xfeff) text = text.slice(1);
    text = text.replace(/[\r\n]+$/, "").trim();
  }
  if (!text) die(USE, 2);
  const win = flags.window && flags.window !== true ? String(flags.window) : "未認領";
  if (win !== "未認領" && !windowOf(cfg, win)) die(`沒有這個窗口：${win}`, 2);
  // 使用者在回答一題（尤其是點選項回答，只記得到「可以」兩個字）：題目、選項、怎麼問的一起記，分得出回答的是哪一題
  const val = (k) => (flags[k] === undefined ? "" : flags[k] === true ? true : String(flags[k]).trim());
  const question = val("question");
  const options = val("options");
  const askedBy = val("asked-by");
  for (const [k, v] of [["question", question], ["options", options], ["asked-by", askedBy]]) if (v === true || (flags[k] !== undefined && !v)) die(`--${k} 後面要接內容。${USE}`, 2);
  if (!question && (options || askedBy)) die(`--options / --asked-by 要跟 --question 一起用（記的是他在回答哪一題）。${USE}`, 2);
  const conv = logConversation(text, win);
  if (!conv) die("找不到 docs/CONVERSATION_LOG.md", 1);
  // 使用者原話那一行（logConversation 寫的「> …」）照舊只放他的原字；題目、選項、怎麼問的另外三行
  if (question) appendText(P("docs", "CONVERSATION_LOG.md"), `- 回答的題目：${safeQuote(question)}\n- 當時的選項：${options ? safeQuote(options) : "（沒有給選項）"}\n- 怎麼問的：${askedBy ? safeQuote(askedBy) : "（沒寫）"}\n`);
  // 太長被截短的：對話紀錄那一行（「> …」，開工訪談引用的是它）照舊，底下多記一行完整的原話（Email 照樣遮；有像金鑰的字那一種整句不記，這裡也不記）
  {
    const full = maskEmail(text.replace(/\s+/g, " ").trim());
    if (full.length > 240 && !scanSecrets(full).length) appendText(P("docs", "CONVERSATION_LOG.md"), `- 完整的原話（上面那一行只記了前 237 個字）：${full}\n`);
  }
  ok(`記了 ${conv}（docs/CONVERSATION_LOG.md）${question ? "，連同回答的題目、當時的選項、怎麼問的" : ""}。`);
  // 記下的字印回來：跟使用者的話逐字對一次（打錯一個字就不是他的原話；錯了就照原字再記一筆，舊的那一筆在題目欄註明作廢）
  say(`  記下的原話：「${safeQuote(text)}」：跟他說的話逐字對一次。`);
  // 記下來的字跟他說的不一樣（太長截斷、Email 遮掉、像金鑰整句換掉）→ 多印一行：之後引用要從紀錄那一筆照抄
  {
    const said = text.replace(/\s+/g, " ").trim();
    const rec = safeQuote(text);
    if (rec !== said) {
      const why = [rec.startsWith("（這一句有像金鑰") ? "有像金鑰的字，整句沒有記內容" : "", rec.endsWith("...") && said.length > 240 ? "超過 240 個字，那一行記的是前 237 個字加「...」，完整的原話記在它底下那一行" : "", /•••@•••/.test(rec) && !/•••@•••/.test(said) ? "裡面的 Email 遮成「•••@•••」" : ""].filter(Boolean);
      say(`  ? 這一句記下來的跟他說的不一樣（${why.join("；") || "記的時候改過"}）：之後要引用這一句（例：開工訪談的「使用者原話」），從 docs/CONVERSATION_LOG.md 的 ${conv} 那一筆照抄，不要照你記得的打。`);
    }
  }
  // 別台電腦不記交辦：對話紀錄照記（每一則都帶電腦名），交代的事寫進 kh submit --todo，由主電腦的總控合併時登記
  if (isOtherComputer()) {
    say("  這台是別台電腦：不記交辦。這句話如果是交代工作，送分支時寫進 kh submit 的 --todo，由主電腦的總控合併時登記。");
    return 0;
  }
  const t = addFromPrompt(conv, text, win, question ? { question, options, askedBy } : null);
  if (t && question) say(`  這是總控收到的回答，也加了一筆交辦 ${t.id}（已回答；${t.note}），不用再 kh todo set。`);
  else if (t) say(`  這是總控收到的話，也加了一筆交辦 ${t.id}（未分類）；下一步：kh todo set ${t.id} --as … --window control（他在回答你問的題目時，下次帶 --question "<題目原文>"，就直接記成已回答）`);
  else if (win !== "control") say("  這句話如果是交代工作，請回報總控，由總控 kh todo add 記成交辦。");
  return 0;
}

// ======================================================================
// selftest --kit：開工包本身齊不齊（設計契約 §2.1、§6.2、§21.1）
// ======================================================================
const PACKS = {
  "planner/規格包": ["00-索引與總流程.md", "01-訪談協定.md", "02-研究協定.md", "03-架構與領域.md", "04-介面資料安全.md", "05-產出契約.md", "06-品質交付營運.md", "07-介面與體驗系統.md", "08-週期性工作.md", "09-續作與協作.md", "10-知識庫.md", "11-狀態工具操作手冊.md"],
  "planner/迴圈包": ["00-索引與判定.md", "01-迴圈模式庫.md", "02-文件契約.md", "03-角色與觸發.md", "04-自治階梯與降級.md"],
  "product-manager/驗證包": ["00-索引.md", "01-方法卡_程式需求設計層_1-20.md", "02-方法卡_整合流量持續運作_21-26.md", "03-方法卡_發布與流量控制_27-32.md", "04-方法卡_觀測實驗維運_33-42.md", "05-完整測試流程與放行條件.md", "06-範例_購買並扣庫存.md", "07-範例專案與導入優先順序.md", "10-開工前質問.md", "11-工單質問.md", "12-完成複查_內部缺陷.md", "13-完成複查_美術缺陷.md", "14-優化建議.md", "15-子代理複查怎麼派.md", "16-功能驗證紀錄怎麼填.md"],
  "frontend-engineer/美術包": ["00-索引與流程.md", "01-觀眾視角.md", "02-容易閱讀.md", "03-版面間距.md", "04-設計風格.md", "05-導讀結構.md", "06-容易操作.md", "07-無障礙.md", "08-響應式.md", "09-狀態與回饋.md", "10-動效.md", "11-表單.md", "12-色彩與深色模式.md", "13-效能.md", "14-圖表.md", "15-設計系統怎麼建.md", "16-各技術棧注意事項.md", "17-常見錯誤.md", "18-交付前檢查清單.md", "19-美術檢查怎麼做.md", "20-來源對照.md", "21-配色資料.md", "22-字體配對資料.md", "23-風格資料.md"],
};
const DOCS = ["00_AI_CONTEXT_INDEX.md", "02_SPEC_KIT_MAPPING.md", "PROJECT_VISION.md", "INTENT_TRACE.md", "CONVERSATION_LOG.md", "HANDOFF.md", "TASKS.md", "REQUEST_LOG.md", "GOLDEN_RULES.md", "CODE_INDEX.md", "DEV_LOG.md", "DECISION_LOG.md", "ENTROPY_LOG.md", "ARCHITECTURE.md", "REQUIREMENTS.md", "SELF_CHECK.md", "TEST_REPORT.md", "CONTROL_NOTES.md", "DEV_METHOD.md", "DESIGN_SYSTEM.md", "PRODUCT_REVIEW.md", "loops/LOOP_PORTFOLIO.md"];
const TEMPLATES = ["work-order.md", "PROGRAM_SPEC.template.md", "功能驗證紀錄.md", "方法涵蓋表.md", "質問紀錄.md", "完成複查.md", "美術檢查.md", "LOOP.template.md", "STATE.template.md"];
const ROLE_IDS = defaultWindows().map((w) => w.id);
const EXAMPLE_ORDER = ["工單.md", "流程對照.md", "質問紀錄.md", "功能驗證紀錄.md", "方法涵蓋表.md", "完成複查.md", "美術檢查.md"];

function kitCheck(kitRoot) {
  const miss = [];
  const bad_ = [];
  const need = (rel, why = "") => !exists(path.join(kitRoot, ...rel.split("/"))) && miss.push(rel + (why ? `(${why})` : ""));
  const text = (rel) => {
    try {
      return fs.readFileSync(path.join(kitRoot, ...rel.split("/")), "utf8");
    } catch {
      return null;
    }
  };
  for (const f of ["AGENTS.md", "kickoff.config.json", "gitignore.txt", "gitattributes.txt"]) need(f);
  for (const f of DOCS) need(`docs/${f}`);
  for (const f of ["README.md", "_shared/away/SKILL.md", "_shared/記憶/MEMORY.md"]) need(`doc/skills/${f}`);
  for (const f of [...SHARED_DISCIPLINE, ...Object.values(PERSONA_FILES)]) need(`doc/skills/_shared/人格/${f}`);
  for (const id of [...ROLE_IDS, "_template-role"]) for (const f of ["SKILL.md", "人格.md", "交接.md", "記憶.md"]) need(`doc/skills/${id}/${f}`);
  for (const [dir, files] of Object.entries(PACKS)) for (const f of files) need(`doc/skills/${dir}/${f}`);
  for (const f of ["doc/data/README.md", "doc/data/todo/README.md", "doc/_設備.md", "doc/secrets/README.md", "doc/data/examples/README.md"]) need(f);
  // 走完整流程的範例工單：資料夾名是「WO-範例-<功能>」（功能名改過也認得）
  const exDir = path.join(kitRoot, "doc", "data", "examples");
  const exOrder = exists(exDir) ? fs.readdirSync(exDir).filter((d) => /^WO-範例-/.test(d) && fs.statSync(path.join(exDir, d)).isDirectory()) : [];
  if (exOrder.length !== 1) miss.push(`doc/data/examples/WO-範例-<功能>/（要剛好一個走完整流程的範例工單資料夾，現在有 ${exOrder.length} 個）`);
  else for (const f of EXAMPLE_ORDER) need(`doc/data/examples/${exOrder[0]}/${f}`);
  for (const id of ROLE_IDS) {
    const d = path.join(kitRoot, "doc", "data", "examples", id);
    if (!exists(d) || !fs.readdirSync(d).length) miss.push(`doc/data/examples/${id}/（至少一個範例）`);
  }
  for (const f of ["kh.mjs", "agents.json", "git-hooks/run.mjs", ...["core", "orders", "windows", "devices", "secrets", "memory", "records", "todo", "agents"].map((x) => `lib/${x}.mjs`), ...["setup", "window", "agent", "order", "review", "spec", "loop", "todo", "check", "sync", "optional", "misc"].map((x) => `cmd/${x}.mjs`), ...TEMPLATES.map((x) => `templates/${x}`)]) need(`tools/kickoff/${f}`);
  for (const f of ["scripts/state_manager.py", "scripts/validate_spec.py", "scripts/query_knowledge.py", "scripts/build_knowledge_db.py", "assets/program-spec-template.md", "assets/spec-state.schema.json", "assets/knowledge.db", "assets/knowledge-manifest.json"]) need(`tools/spec/${f}`);
  for (const b of ["node", "web"]) need(`base/${b}`, "基底範例程式");
  // 基底附的通用開發法是填好的預設：第一行要有 kickoff:dev-method-base 的標記，規劃師照專案改過才刪
  for (const b of ["node", "web", "node+web"]) {
    const t = text(`base/${b}/docs/DEV_METHOD.md`);
    const first = t == null ? "" : t.split(/\r?\n/)[0];
    if (t != null && !/^<!--\s*kickoff:dev-method-base\b.*-->\s*$/.test(first.charCodeAt(0) === 0xfeff ? first.slice(1) : first)) bad_.push(`base/${b}/docs/DEV_METHOD.md：第一行要是 <!-- kickoff:dev-method-base … --> 的標記（基底附的預設內容，規劃師照專案改過才刪）`);
  }
  // 開工包的 gitattributes.txt 要跟 kh init 寫進程式倉庫的那一段一樣（開工包管理的文字檔固定 LF）
  {
    const ga = text("gitattributes.txt");
    if (ga != null && ga.replace(/\r\n/g, "\n").trim() !== gaBlock("code").trim()) bad_.push("gitattributes.txt：要跟 tools/kickoff/cmd/setup.mjs 的 gaBlock(\"code\") 一樣（kh init 寫進 .gitattributes 的那一段）");
  }
  // 不該在開工包裡的
  for (const a of listAgents().filter((x) => x.shell)) if (exists(path.join(kitRoot, a.shell))) bad_.push(`${a.shell}：開工包不預先放任何一家 AI 工具的薄殼入口檔（由 kh agent add 產生）`);
  for (const d of [".claude", "tools/kickoff/hooks", ".kickoff", ".spec-work", ".kickoff-computer.json", "PROGRAM_SPEC.md"]) if (exists(path.join(kitRoot, ...d.split("/")))) bad_.push(`${d}：這個不該在開工包裡`);
  const pyc = [];
  const walkDirs = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) e.name === "__pycache__" ? pyc.push(path.relative(kitRoot, path.join(d, e.name))) : e.name !== ".git" && walkDirs(path.join(d, e.name));
  };
  walkDirs(kitRoot);
  for (const p of pyc) bad_.push(`${p}：執行期產生的檔，不該在開工包裡`);
  // 幾個指令會照著解析的地方
  const want = (rel, re, what) => {
    const t = text(rel);
    if (t != null && !re.test(t)) bad_.push(`${rel}:${what}`);
  };
  want("docs/REQUEST_LOG.md", /^\|\s*Timestamp\s*\|\s*ID\s*\|/m, "少了批准表的表頭（| Timestamp | ID | …）");
  want("docs/CONVERSATION_LOG.md", /^## Active Summary/m, "少了 ## Active Summary");
  want("docs/CODE_INDEX.md", /職責/, "少了「職責」欄");
  want("docs/GOLDEN_RULES.md", /^\|\s*GR-\d+/m, "至少要有一列 GR- 規則");
  want("doc/_設備.md", /^\|\s*名字\s*\|/m, "少了設備表的表頭（| 名字 | …）");
  want("docs/loops/LOOP_PORTFOLIO.md", new RegExp(`^## 迴圈判定紀錄[\\s\\S]*\\|\\s*${LOOP_HEADER[0]}\\s*\\|\\s*${LOOP_HEADER[1]}\\s*\\|`, "m"), "少了「## 迴圈判定紀錄」和它的表頭");
  {
    // 迴圈判定紀錄的表頭要跟指令的 LOOP_HEADER 一樣（中文標點半形全形都認）
    const t = text("docs/loops/LOOP_PORTFOLIO.md");
    const head = t == null ? null : (mdSection(t, "迴圈判定紀錄") || "").split(/\r?\n/).map(splitRow).find((c) => c && samePunct(c[0], LOOP_HEADER[0]));
    if (t != null && !sameHeader(head, LOOP_HEADER)) bad_.push(`docs/loops/LOOP_PORTFOLIO.md：「迴圈判定紀錄」的表頭跟指令的不一樣（要是 | ${LOOP_HEADER.join(" | ")} |）`);
  }
  want("docs/DEV_METHOD.md", /^## 5\. 驗證方法選用表/m, "少了「## 5. 驗證方法選用表」");
  want("doc/skills/README.md", /^\|\s*技能\s*\|\s*版本\s*\|/m, "少了技能版本表（| 技能 | 版本 | 最後改版 |）");
  const cfg = (() => {
    try {
      return JSON.parse(text("kickoff.config.json"));
    } catch {
      return null;
    }
  })();
  if (cfg && (cfg.schema !== SCHEMA || (cfg.windows || []).length !== 7)) bad_.push("kickoff.config.json：要是 schema 2、七個窗口");
  // 開工包的設定檔要跟指令內建的預設一樣（可改範圍、人格、必讀；設計契約 §5、§21.2）
  if (cfg && Array.isArray(cfg.windows))
    for (const d of defaultWindows(cfg)) {
      const w = cfg.windows.find((x) => x.id === d.id);
      if (!w) continue;
      for (const k of ["canEdit", "personas", "requiredReads"]) if (JSON.stringify(w[k] || []) !== JSON.stringify(d[k])) bad_.push(`kickoff.config.json:${d.id} 的 ${k} 跟 tools/kickoff/lib/core.mjs 的預設不一樣（兩邊要一起改）`);
      if (w.tier !== d.tier) bad_.push(`kickoff.config.json:${d.id} 的 tier（建議層級）是「${w.tier ?? "（沒有）"}」，tools/kickoff/lib/core.mjs 的預設是「${d.tier}」（兩邊要一起改）`);
    }
  // 模型層級：最上層要有 modelTiers 三個鍵，開工包裡的值是空字串（使用者在開工訪談填）
  if (cfg && JSON.stringify(cfg.modelTiers) !== JSON.stringify({ strong: "", mid: "", light: "" })) bad_.push('kickoff.config.json：最上層要有 "modelTiers": { "strong": "", "mid": "", "light": "" }（開工包裡三個都是空字串）');
  say(`開工包：${kitRoot}`);
  if (miss.length) (say(`\n還缺 ${miss.length} 個檔 / 資料夾：`), miss.forEach((m) => say(`  ✖ ${m}`)));
  if (bad_.length) (say(`\n有 ${bad_.length} 個地方不對：`), bad_.forEach((m) => say(`  ✖ ${m}`)));
  say(miss.length || bad_.length ? `\n✖ 開工包還沒齊（缺 ${miss.length}、不對 ${bad_.length}）。` : "\n✓ 開工包齊了。");
  return miss.length || bad_.length ? 1 : 0;
}

// ======================================================================
// selftest：在系統暫存資料夾建假專案，把整套流程跑一遍
// ======================================================================
const TABLE5 = METHODS.map((m, i) => `| ${i + 1} | ${m} | ${[1, 13].includes(i + 1) ? "必做" : "不採用"} | ${[1, 13].includes(i + 1) ? "每張工單都要" : "自我測試的小專案用不到"} | ${[1, 13].includes(i + 1) ? "node 內建的測試" : "—"} |`).join("\n");
const DEV_METHOD = `# 通用開發法\n\n> 這個檔是做什麼的:這個專案怎麼開發。\n> 誰維護:規劃師。\n> 什麼時候更新:技術棧或流程改的時候。\n\n怎麼填:每一個【待填】換成這個專案的內容(檔案開頭的這種說明句不算沒填完)。\n\n## 1. 技術棧和版本(查證日期)\nNode,零依賴。\n\n## 2. 目錄慣例(程式、測試、介面各放哪)\nsrc/、tests/、src/web/。\n\n## 3. 指令(測試 / 建置 / 檢查;跟設定檔 checks 一致)\nnode --version\n\n## 4. 一張工單怎麼做\n紅 → 綠 → 驗收 → 複查。\n\n## 5. 驗證方法選用表\n\n| 編號 | 方法 | 選用 | 原因 | 用什麼工具 |\n|---|---|---|---|---|\n${TABLE5}\n\n## 6. 導入優先順序\nP1。\n\n## 7. 分支、提交、合併的慣例\n每次更新都走分支。\n\n## 8. 發布與回復\n不發布。\n\n## 9. 還沒決定的事\n沒有。\n`;
// 精簡驗證會檢查每一章的實際內容（至少 40 個字）、三條以上需求而且每條都在第 21 章、第 20 章的明確判定：這份要真的合格
const CH_TEXT = (n, t) => `第 ${n} 章「${t}」:自我測試專案只有一個把兩個數字相加的小功能,這一章照這個範圍寫,內容很短但每一句都是這個專案自己的。`;
const GOOD_DRAFT = `# 自我測試專案 完整程式規格書\n\n${CHAPTERS.map((t, n) => `## ${n}. ${t}\n\n${CH_TEXT(n, t)}\n${n === 6 ? "\n| 編號 | 名稱 | 驗收 |\n|---|---|---|\n| FR-001 | 新增筆記 | 呼叫 add 會相加 |\n| FR-002 | 列出筆記 | 呼叫 list 會回全部 |\n| FR-003 | 刪除筆記 | 呼叫 remove 之後找不到 |\n" : n === 20 ? "\n判定:這個專案沒有要做成迴圈或排程的工作(none);理由是只有一次性的小功能。\n" : n === 21 ? "\n| 需求 | 驗收 | 測試 |\n|---|---|---|\n| FR-001 | AC-1 | tests/notes/add.test.js |\n| FR-002 | AC-2 | tests/notes/list.test.js |\n| FR-003 | AC-3 | tests/notes/remove.test.js |\n" : ""}`).join("\n")}`;
/** 只有二十六個標題、一條需求、第 20 章十個字的空殼 */
const SHELL_DRAFT = `# 空殼規格\n\n${CHAPTERS.map((t, n) => `## ${n}. ${t}\n\n${n === 6 ? "FR-001\n" : n === 20 ? "之後再說要不要做排程\n" : ""}`).join("\n")}`;
const stubSkill = (name, id) => `# 自我測試專案${name}技能(${id})v1.0\n\n> 測試替身。\n\n## 0. 開工先做\nkh window claim ${id} --window ${id}\n\n## 1. 身分和範圍\n| 可以 | 不可以 |\n|---|---|\n| 做自己的事 | 做別人的事 |\n\n## 2. 人格與技能包\n- 用到那一步才讀那一份技能包(測試替身)。\n\n## 3. 工作流程\n照工單。\n\n## 4. 交付格式\n回報單。\n\n## 5. 紅線\n不繞檢查。\n\n## 6. 記憶與交接怎麼維護\n做完就更新。\n\n## 7. 改版紀錄\n| 版本 | 日期 | 改了什麼 |\n|---|---|---|\n| v1.0 | 2026-01-01 | 第一版 |\n`;
const stubHandoff = (name) => `# ${name}交接\n\n> 最後更新:2026-01-01 00:00(測試)\n\n## 做到哪\n- 剛開工。\n\n## 下一步\n- 等總控派工。\n\n## 手上的工單\n- 沒有。\n\n## 要注意的\n- 測試替身。\n\n## 常用的地方\n- doc/skills/\n`;

/**
 * 「兩種標點都認」的測試：同一份紀錄 / 交接 / 工單 / 總表，半形版和全形版都要讀得一樣。
 * 全形版用 toFull 從半形版轉出來（標點換全形、標點後面的一個空白拿掉），跟開工包文件轉全形的做法一樣。
 */
function punctSelftest(T) {
  const FULL = { ",": "，", ":": "：", ";": "；", "(": "（", ")": "）", "?": "？", "!": "！" };
  const toFull = (s) => s.replace(/[,:;()?!] ?/g, (m) => FULL[m[0]]).replace(/ （/g, "（");
  const both = (half) => [half, toFull(half)];
  // 工單：帶括號的節名、指令往「證據」「紀錄」那一節追加（節名後面有括號說明也要認得）
  const order = "# WO-0001 測試\n\n## 測試計畫(副工程師照這個先寫測試)\n| 驗收條件 | 測試檔 | 測試名稱 | 預期 |\n|---|---|---|---|\n| AC-1 | tests/a.test.js | 加法 | 通過 |\n\n## 實作步驟(主工程師 / 前端工程師照這個做)\n1. 改 src/a.js\n\n## 證據(kh 自動寫)\n\n## 紀錄\n";
  const orderOk = both(order).every((t) => {
    const plan = mdSection(t, "測試計畫");
    const steps = mdSection(t, "實作步驟");
    const out = appendToSection(appendToSection(t, "證據", "- 證據一行"), "紀錄", "- 紀錄一行");
    return plan && /AC-1/.test(plan) && /src\/a\.js/.test(steps) && mdSection(out, "證據") === "- 證據一行" && mdSection(out, "紀錄") === "- 紀錄一行" && out.split("## 證據").length === 2;
  });
  T("工單：帶括號的節名（測試計畫、實作步驟）和指令追加的「證據」「紀錄」，半形全形都讀得到、加得進去", orderOk, both(order).map((t) => mdSection(t, "測試計畫")).join(" | "));
  // 迴圈總表：「(a) 會重複發生」這種表頭轉成「（a）會重複發生」之後，判定紀錄照樣讀得到
  const portfolio = `# 迴圈總表\n\n## 迴圈判定紀錄(kh loop decide 寫)\n\n| ${LOOP_HEADER.join(" | ")} |\n|${LOOP_HEADER.map(() => "---").join("|")}|\n| 2026-01-01 | project | no | no | no | none | 只有一次性的小功能 | planner |\n`;
  const loops = both(portfolio).map((t) => readLoopDecisions(t));
  const headers = both(portfolio).map((t) => splitRow(t.split("\n").find((l) => l.startsWith("| 日期"))));
  T("迴圈總表：表頭「(a) 會重複發生」和「（a）會重複發生」都認得是同一個表頭，判定紀錄兩種都讀得到", loops.every((d) => d.found && d.rows.length === 1 && d.rows[0].result === "none" && !d.problems.length) && headers.every((h) => sameHeader(h, LOOP_HEADER)) && headers[1][2] === "（a）會重複發生", JSON.stringify(headers));
  // 交接：「> 最後更新:」那一行、三節的內容
  const handoff = "# 總控交接\n\n> 最後更新:2026-01-01(開工包建立)\n\n## 做到哪(最新的在上面)\n- 開工包剛建立:還沒開工。\n\n## 下一步\n- 等使用者。\n\n## 要注意的\n- 沒有。\n";
  T("交接：「最後更新」那一行和「做到哪」那一節，半形全形都認得是開工包出廠的樣子", both(handoff).every((t) => /最後更新/.test(handoffFactory(t)) && mdSection(t, "做到哪") && mdSection(t, "下一步") === "- 等使用者。"), both(handoff).map(handoffFactory).join(" | "));
  // 技能：標題的版本號、改版紀錄表、版本表
  const skill = "# 測試專案總控技能(control)v1.2\n\n## 7. 改版紀錄\n| 版本 | 日期 | 改了什麼 |\n|---|---|---|\n| v1.0 | 2026-01-01 | 第一版 |\n| v1.2 | 2026-01-02 | 第二版(加了一節) |\n";
  T("技能：標題「總控技能(control)v1.2」轉成全形括號之後，版本號和改版紀錄照樣讀得到；改版紀錄表加得進去", both(skill).every((t) => { const i = skillInfoText(t); return i.version === "v1.2" && i.changelog.includes("v1.2") && /v1\.3/.test(mdTableAppend(t, "版本", ["v1.3", "2026-01-03", "x"]) || ""); }), JSON.stringify(both(skill).map((t) => skillInfoText(t).version)));
  // 美術檢查：欄位名後面有括號說明（「看了哪些狀態(載入 / 空 …):」）、結論、檢查的方式
  const ui = `# 美術檢查\n\n## 檢查的範圍\n\n看了哪些畫面:首頁\n看了哪些狀態(載入 / 空 / 錯誤):載入和空的\n看了哪些寬度:375、1280\n用什麼看(瀏覽器、裝置):Chrome\n\n## 各面向\n\n| 面向 | 結論 | 看了什麼 |\n|---|---|---|\n${UI_ASPECTS.map((a) => `| ${a} | 通過 | 看了首頁(兩種寬度) |`).join("\n")}\n\n## 缺陷\n\n| 編號 | 嚴重度 | 描述 |\n|---|---|---|\n| — | — | 沒有發現 |\n\n## 結論\n\n結果:pass\n\n檢查的方式:另一個窗口\n`;
  const uiP = both(ui).map((t) => checkUiReview(t, { result: "pass", independence: "window" }));
  T("美術檢查：欄位名帶括號說明的那幾行、結果、檢查的方式，半形全形都讀得到（兩種都沒有問題）", uiP.every((p) => !p.length), uiP.map((p) => p.join(";") || "（沒有）").join("\n"));
  // 質問紀錄：結論、質問的方式；拿掉「結論」就兩種都抓得到
  const q = `# 質問紀錄\n\n## 質問清單\n\n| 編號 | 針對哪一段 | 問題 | 為什麼問 | 嚴重度 | 狀態 |\n|---|---|---|---|---|---|\n| Q-1 | 驗收條件 | AC-1 怎麼證明? | 只寫了一條 | 低 | 已解決 |\n\n## 涵蓋的面向\n\n| 面向 | 問了哪幾題 |\n|---|---|\n${QUESTION_ASPECTS.map((a) => `| ${a} | Q-1;其他這次不用問:範圍很小 |`).join("\n")}\n\n## 規劃師的回覆和改了哪裡\n\n改了 AC-1。\n\n## 還沒解決的\n\n沒有。\n\n## 結論\n\n結論:通過\n\n質問的方式:子代理\n`;
  const qP = both(q).map((t) => checkQuestioning(t, { result: "pass", independence: "subagent" }));
  const qBad = both(q.replace("結論:通過", "結論:")).map((t) => checkQuestioning(t, { result: "pass" }));
  T("質問紀錄：半形全形都通過；結論沒填時兩種都抓得到", qP.every((p) => !p.length) && qBad.every((p) => p.some((x) => /結論只能填/.test(x))), [...qP, ...qBad].map((p) => p.join(";") || "（沒有）").join("\n"));
  // 狀態格後面帶說明（原本這一項用「已解決(改了)」驗半形全形）不再收，半形全形都擋
  const qNote = both(q.replace("| 低 | 已解決 |", "| 低 | 已解決(改了) |")).map((t) => checkQuestioning(t, { result: "pass", independence: "subagent" }));
  T("質問紀錄：狀態寫「已解決(改了)」（後面帶說明）→ 半形全形都擋（狀態只認四種寫法）", qNote.every((p) => p.some((x) => /Q-1：狀態只能是 未回覆 \/ 已回覆 \/ 已解決 \/ 接受風險：APPROVED-NNN/.test(x))), qNote.map((p) => p.join(";") || "（沒有）").join("\n"));
  // 共用的比對函式
  T("比對函式：punctKey / samePunct / isHeading / punctPattern 半形全形當成一樣", samePunct("(a) 會重複發生", "（a）會重複發生") && punctKey("看了哪些狀態（載入）：") === "看了哪些狀態(載入):" && halfPunct("，：；（）？！") === ",:;()?!" && isHeading("## 測試計畫（副工程師）", "測試計畫") && !isHeading("## 測試計畫書", "測試計畫") && new RegExp(punctPattern("# >>> kickoff(由 kh init 維護,不要手改這一段)")).test("# >>> kickoff（由 kh init 維護，不要手改這一段）"));
}

export async function selftest(argv) {
  const { flags } = parseArgs(argv);
  const kitTools = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const kitRoot = path.resolve(kitTools, "..", "..");
  // 技能資料夾 = starter-kit 的上一層有 scripts/new-project.mjs；複製出來的專案沒有
  const inKit = exists(path.resolve(kitRoot, "..", "scripts", "new-project.mjs"));
  if (flags.kit) {
    if (!inKit) {
      say(`selftest --kit 是給技能資料夾（starter-kit/）用的：它檢查開工包本身齊不齊，專案裡本來就沒有 base/、gitignore.txt 這些，也會有 .kickoff/、PROGRAM_SPEC.md。\n這裡（${kitRoot}）是專案，不用跑它。\n  在專案裡請用：kh check（一致性檢查）；想把整套流程跑一遍：kh selftest（不加 --kit）。`);
      return 0;
    }
    return kitCheck(kitRoot);
  }
  /** 這次沒跑的段落和原因（結束時印出來） */
  const skipped = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kickoff 自我測試-"));
  let pass = 0;
  let fail = 0;
  const results = [];
  const T = (name, cond, detail = "") => {
    cond ? pass++ : fail++;
    results.push(`${cond ? "  ✓" : "  ✖"} ${name}${cond || !detail ? "" : `\n      ${String(detail).split("\n").slice(0, 14).join("\n      ")}`}`);
    return cond;
  };
  const H = (title) => results.push(`\n── ${title} ──`);
  const envOf = (root, extra = {}) => ({ ...process.env, KICKOFF_ROOT: root, KICKOFF_CLAUDE_HOME: path.join(tmp, "ai-home"), KICKOFF_NO_GH: "1", KICKOFF_NOW_OFFSET_HOURS: "", KICKOFF_PYTHON: "", KH_INTERNAL: "", GIT_AUTHOR_NAME: "selftest", GIT_AUTHOR_EMAIL: "selftest@example.invalid", GIT_COMMITTER_NAME: "selftest", GIT_COMMITTER_EMAIL: "selftest@example.invalid", ...extra });
  const khe = (root, extra, ...args) => {
    const r = run(process.execPath, [path.join(root, "tools", "kickoff", "kh.mjs"), ...args], { cwd: root, env: envOf(root, extra) });
    r.all = r.out + r.err;
    return r;
  };
  const kh = (root, ...args) => khe(root, {}, ...args);
  /**
   * 交開工前質問、工單質問之前，替「這一輪」補上兩個附件（規則對照-第N輪.md、人工檢查走查-第N輪.md）。
   * name：plan、PLAN-NNN 或 WO-NNNN。N 照指令的算法：開工前質問看那一份 review.json 交過幾輪，工單質問看 evidence.json 交過幾次。
   */
  const reviewAttach = (root, name) => {
    let dir;
    let n;
    if (/^(plan|PLAN-\d{3})$/i.test(String(name))) {
      const pr = abs(root, "doc/data/reviews/plan");
      const plans = exists(pr) ? fs.readdirSync(pr).filter((d) => /^PLAN-\d{3}$/.test(d)).sort() : [];
      const id = /^plan$/i.test(name) ? plans[plans.length - 1] : String(name).toUpperCase();
      if (!id) return;
      dir = `doc/data/reviews/plan/${id}`;
      const log = has(root, `${dir}/review.json`) ? JSON.parse(read(root, `${dir}/review.json`)) : [];
      n = log.filter((e) => e.phase === "review-plan").length + 1;
    } else {
      const id = String(name).toUpperCase();
      dir = `doc/data/reviews/${id}`;
      const ef = `doc/data/test-evidence/${id}/evidence.json`;
      n = (has(root, ef) ? JSON.parse(read(root, ef)) : []).filter((e) => e.phase === "review-order").length + 1;
    }
    // 附件不能跟整個專案交過的任何一個一樣：內容寫進是哪一份紀錄（dir）和第幾輪
    write(root, `${dir}/規則對照-第${n}輪.md`, `# 規則對照（${dir} 第 ${n} 輪）\n\n| 規則 | 檔 | 行號 | 那一行的原文 | 跟來源一樣嗎 |\n|---|---|---|---|---|\n| AC-1（自我測試） | PROGRAM_SPEC.md | 1 | 自我測試 | 一樣 |\n`);
    // 照 §18.2 的表（開工前質問、工單質問都用這一種）；輪數寫進內容，每一輪的雜湊不一樣
    write(root, `${dir}/人工檢查走查-第${n}輪.md`, `# 人工檢查走查（${dir} 第 ${n} 輪）\n\n| 步驟 | 做完之後該是什麼 | 規格怎麼說（行號） | feature \`spec.md\` 怎麼說（行號） | 結果 |\n|---|---|---|---|---|\n| 1. 自我測試第 ${n} 輪 | 回陣列 | FR-001（第 1 行） | AC-1（第 1 行） | 過 |\n`);
  };
  /** 跟 kh 一樣；是 kh review submit <plan|WO-NNNN> --kind plan|order 時，先補這一輪的兩個附件 */
  const khr = (root, ...args) => {
    const k = args[args.indexOf("--kind") + 1];
    if (args[0] === "review" && args[1] === "submit" && (k === "plan" || k === "order")) reviewAttach(root, args[2]);
    return kh(root, ...args);
  };
  const G = (root, ...args) => {
    const r = run("git", ["-c", "core.quotepath=false", "-C", root, ...args], { env: envOf(root) });
    r.all = r.out + r.err;
    return r;
  };
  const abs = (root, rel) => path.join(root, ...rel.split("/"));
  const has = (root, rel) => exists(abs(root, rel));
  const read = (root, rel) => fs.readFileSync(abs(root, rel), "utf8");
  const write = (root, rel, text) => (fs.mkdirSync(path.dirname(abs(root, rel)), { recursive: true }), fs.writeFileSync(abs(root, rel), text));
  const edit = (root, rel, fn) => write(root, rel, fn(read(root, rel)));
  const stub = (root, rel, text) => !has(root, rel) && write(root, rel, text);
  const SKIP = new Set([".git", ".kickoff", "node_modules", "__pycache__", ".spec-work", ".kickoff-computer.json"]);
  const copyTree = (src, dst, top = true) => {
    for (const e of fs.readdirSync(src, { withFileTypes: true })) {
      if (SKIP.has(e.name) || (top && e.name === "base")) continue;
      const s = path.join(src, e.name);
      const d = path.join(dst, e.name);
      if (e.isDirectory()) copyTree(s, d, false);
      else if (e.isFile()) (fs.mkdirSync(dst, { recursive: true }), fs.copyFileSync(s, d));
    }
  };
  const tableRow = (text, headingRe, row) => {
    const lines = text.split("\n");
    let i = lines.findIndex((l) => headingRe.test(l));
    while (i < lines.length && !/^\|\s*-{3}/.test(lines[i])) i++;
    lines.splice(i + 1, 0, row);
    return lines.join("\n");
  };
  const after = (text, headingRe, line) => {
    const lines = text.split("\n");
    const i = lines.findIndex((l) => headingRe.test(l));
    lines.splice(i + 1, 0, line);
    return lines.join("\n");
  };

  /**
   * 開工訪談紀錄：範本（root 的 tools/kickoff/templates/開工訪談.md）的每一題一列，預設都已確認、附原話。
   * over：{ 題號: { q, said, st } } 換掉某幾題；{ 題號: null } 整列拿掉。範本讀不到時用 1 ~ 16。
   */
  /** mk 用 kh log-prompt 記的第一筆對話（CONV-001）；假訪談引用的原話就是這一整句 */
  const SEED_CONV = "就叫這個，照建議的做，先做這兩個，用 main，先做新增和列出，不要深色模式";
  // 範本最後一節「待確認的項目」：預設帶一節空的；要自己寫那一節的測試給 ""
  const PEND_EMPTY = "\n## 待確認的項目（給使用者確認規劃時要全部列出來）\n\n| 題號或項目 | 現在先用的值 | 為什麼還沒確認 | 收掉了沒（CONV-NNN） |\n|---|---|---|---|\n| | | | |\n";
  const fullInterview = (root, over = {}, pend = PEND_EMPTY) => {
    const tplF = abs(root, "tools/kickoff/templates/開工訪談.md");
    const tplT = exists(tplF) ? fs.readFileSync(tplF, "utf8") : "";
    const nos = (tplT.match(/^\|\s*(\d+)\s*\|/gm) || []).map((l) => l.replace(/[|\s]/g, ""));
    const list = nos.length ? [...new Set(nos)] : Array.from({ length: 16 }, (_, i) => String(i + 1));
    const rows = list.filter((n) => over[n] !== null).map((n) => {
      const o = { q: `第 ${n} 題（自我測試）`, said: `「${SEED_CONV}」（CONV-001）`, st: "已確認", ...(over[n] || {}) };
      return `| ${n} | ${o.q} | 建議值 | ${o.said} | 照建議 | ${o.st} |`;
    });
    return `# 開工訪談紀錄\n\n> 自我測試用。\n\n| 題號 | 題目 | 建議值 | 使用者原話 | 實際採用 | 狀態（已確認 / 待確認） |\n|---|---|---|---|---|---|\n${rows.join("\n")}\n${pend}`;
  };
  /** 建一個假專案：工具、技能、範本從開工包複製；專案自己的文件由測試寫最小可用的版本；開工包還缺的檔補替身（只在暫存資料夾裡） */
  const mk = (root, name, slug, docMode = "same-repo") => {
    for (const d of ["tools", "doc/skills", "docs/loops"]) if (exists(abs(kitRoot, d))) copyTree(abs(kitRoot, d), abs(root, d), false);
    for (const f of ["AGENTS.md"]) if (has(kitRoot, f)) fs.copyFileSync(abs(kitRoot, f), abs(root, f));
    for (const f of fs.readdirSync(abs(root, "docs/loops"))) if (/^(LOOP|STATE)-\d+\.md$/.test(f)) fs.rmSync(abs(root, `docs/loops/${f}`));
    // 在專案裡跑時，複製來的總表可能已經有這個專案自己的迴圈判定和迴圈（例：專案層級的判定）：全部拿掉，只留表頭
    if (has(root, "docs/loops/LOOP_PORTFOLIO.md")) edit(root, "docs/loops/LOOP_PORTFOLIO.md", (t) => t.split("\n").filter((l) => !/^\|\s*`?(\d{4}-\d{2}-\d{2}|LOOP-\d{3})\b/.test(l)).join("\n"));
    stub(root, "AGENTS.md", "# {{PROJECT_NAME}}:唯一入口\n\n先 kh window claim。\n");
    // §1 的佔位文字換成「總控照開工訪談寫好的」樣子（kh check C24 在正式運作時看它）
    edit(root, "AGENTS.md", (t) => t.split("\n").map((l) => (l.includes("開工訪談之後由總控把這一段換成") ? "**自我測試專案**：自我測試用；做什麼、給誰用、現在在哪個階段寫在這裡。" : l)).join("\n"));
    const cfg = { schema: SCHEMA, project: { name, slug }, phase: "kickoff", docMode, mainBranch: "main", branchPrefix: "work", paths: { src: ["src"], tests: ["tests"], ui: ["src/web/**"] }, checks: { test: "node --version", build: "", lint: "" }, agentTools: [], windows: defaultWindows(), rules: { ...DEFAULT_RULES }, optional: { discord: false, age: false, cloud: { enabled: false, backend: "folder", remote: "" } } };
    write(root, "kickoff.config.json", JSON.stringify(cfg, null, 2) + "\n");
    write(root, "gitignore.txt", "# >>> kickoff(由 kh init 維護,不要手改這一段)\n.kickoff/\n# <<< kickoff\n");
    // 專案自己的文件（測試寫的最小版本）
    for (const f of DOCS) if (!["DEV_METHOD.md", "loops/LOOP_PORTFOLIO.md"].includes(f)) write(root, `docs/${f}`, `# ${f}\n\n> 自我測試用的最小版本。\n`);
    write(root, "docs/REQUEST_LOG.md", "# Request Log\n\n## Approvals\n\n| Timestamp | ID | Feature scope approved | Source | Open questions resolved | Constraints carried over | Status |\n|---|---|---|---|---|---|---|\n");
    write(root, "docs/CONVERSATION_LOG.md", "# Conversation Log\n\n## Active Summary\n- 最新方向:自我測試\n\n## Log\n");
    // 假訪談的原話要對得到對話紀錄：先用 kh log-prompt 記一筆（CONV-001），fullInterview 預設引用它
    kh(root, "log-prompt", SEED_CONV);
    write(root, "docs/CODE_INDEX.md", "# Code Index\n\n| Path | Responsibility (EN) | 職責(繁中) | Public API | Used By | Tests | Risk |\n|---|---|---|---|---|---|---|\n");
    write(root, "docs/GOLDEN_RULES.md", "# Golden Rules\n\n| ID | 規矩 | 好例子 | 壞例子 | 由誰擋 |\n|---|---|---|---|---|\n| GR-001 | 先紅再綠 | 有 | 沒有 | kh test |\n");
    write(root, "docs/ENTROPY_LOG.md", "# Entropy Log\n\n## Entries\n");
    write(root, "docs/DEV_METHOD.md", DEV_METHOD);
    stub(root, "docs/loops/LOOP_PORTFOLIO.md", `# 迴圈總表\n\n## 迴圈判定紀錄\n\n| ${LOOP_HEADER.join(" | ")} |\n|${LOOP_HEADER.map(() => "---").join("|")}|\n\n## 迴圈總表\n\n| 編號 | 名稱 | 模式 | 狀態 | 等級 | 批准 |\n|---|---|---|---|---|---|\n`);
    write(root, "doc/_設備.md", "# 設備登記表\n\n## 設備\n\n| 名字 | 主電腦 / 別台 | 第一次送分支 | 使用者確認 | 備註 |\n|---|---|---|---|---|\n");
    write(root, "doc/data/README.md", "# doc/data/ 怎麼用\n\n> 自我測試用。\n");
    write(root, "doc/data/examples/README.md", "# 範例\n\n> 自我測試用的替身。\n");
    for (const f of EXAMPLE_ORDER) write(root, `doc/data/examples/WO-範例-自我測試/${f}`, `# ${f.replace(".md", "")}(範例工單)\n\n> 自我測試用的替身。\n`);
    write(root, "doc/data/specs/完成路線.md", "# 完成路線\n\n> 自我測試用。\n\n1. WO-0001 新增筆記:紅 → 綠 → 驗收 → 複查 → 合併。\n2. WO-0002 筆記頁面:同上,另外有美術檢查。\n");
    // 開工訪談紀錄（版本定位前提 7 會看）：每一題都已確認、附使用者原話。開工包有範本時，沒有這個檔版本定位會擋
    // 題號要跟範本一樣齊（範本的每一題都要有一列）
    write(root, "doc/data/specs/開工訪談.md", fullInterview(root, { 1: { q: "專案叫什麼名字" }, 15: { q: "這次開工要先規劃哪些功能" } }));
    // 開工包還缺的：補替身
    stub(root, "doc/skills/README.md", "# 技能索引\n\n## 技能版本表\n\n| 技能 | 版本 | 最後改版 |\n|---|---|---|\n\n## 改版紀錄\n\n| 日期 | 技能 | 版本 | 為什麼 |\n|---|---|---|---|\n");
    stub(root, "doc/skills/_shared/away/SKILL.md", stubSkill("提交分支", "_shared/away"));
    stub(root, "doc/skills/_shared/記憶/MEMORY.md", "- [每次推送都要問](ask-every-push.md) — 推送和合併每次問\n");
    stub(root, "doc/skills/_shared/記憶/ask-every-push.md", "---\nname: ask-every-push\ndescription: 推送和合併每次問\nmetadata:\n  type: feedback\n---\n每次都問。\n");
    for (const f of [...SHARED_DISCIPLINE, ...Object.values(PERSONA_FILES)]) stub(root, `doc/skills/_shared/人格/${f}`, `# ${f.replace(".md", "")}\n\n> 測試替身。\n`);
    for (const w of cfg.windows) {
      stub(root, `doc/skills/${w.id}/SKILL.md`, stubSkill(w.name, w.id));
      stub(root, `doc/skills/${w.id}/人格.md`, `# ${w.name}人格\n\n> 最後更新:2026-01-01\n\n## 1. 我戴的人格\n測試替身。\n\n## 5. 跟其他窗口的界線\n派工一律來自總控。\n`);
      stub(root, `doc/skills/${w.id}/交接.md`, stubHandoff(w.name));
      stub(root, `doc/skills/${w.id}/記憶.md`, `# ${w.name}記憶\n\n> 這個窗口自己學到的事。\n\n## 2026-01-01 測試替身\n- 規矩:照工單。\n- 為什麼:測試。\n- 怎麼用:每次。\n`);
      for (const f of w.requiredReads) stub(root, f, `# ${path.basename(f, ".md")}\n\n> 測試替身。\n`);
      write(root, `doc/data/examples/${w.id}/範例.md`, `# ${w.name}的範例\n\n> 自我測試用的替身。\n`);
    }
    stub(root, "doc/skills/_template-role/SKILL.md", stubSkill("{{ROLE_NAME}}", "{{ROLE_ID}}").replace("自我測試專案", "{{PROJECT_NAME}}") + "\n<!-- 填:這個角色做什麼 -->\n");
    stub(root, "doc/skills/_template-role/交接.md", stubHandoff("{{ROLE_NAME}}"));
    stub(root, "doc/skills/_template-role/記憶.md", "# {{ROLE_NAME}}記憶\n\n> 這個窗口自己學到的事。\n");
    stub(root, "tools/kickoff/templates/LOOP.template.md", "---\nid: {{ID}}\ntitle: {{TITLE}}\npattern: {{PATTERN}}\nstatus: draft\nlevel: L1\napproved: \nlevel_approved: \nstate_file: 【待填】\nowner: 【待填】\n---\n\n# {{ID}} {{TITLE}}\n");
    stub(root, "tools/kickoff/templates/STATE.template.md", "---\nid: {{STATE_ID}}\nloop: {{ID}}\nstate_of: 【待填】\nstatus: draft\n---\n\n# {{STATE_ID}}\n\n## Run Log\n");
    for (const a of listAgents().filter((x) => x.shell)) fs.rmSync(abs(root, a.shell), { force: true });
  };
  const fillOrder = (root, id, { said, ac, testRow }) => {
    const f = `doc/data/work-orders/${fs.readdirSync(abs(root, "doc/data/work-orders")).find((x) => x.startsWith(id))}`;
    edit(root, f, (t) => {
      t = after(t, /^## 使用者原話/, `「${said}」`);
      t = after(t, /^## 目標/, "使用者可以用這個功能。");
      t = after(t, /^## 不做的事/, "不做匯出。");
      t = t.replace(/^- AC-1[:：]\s*$/m, `- AC-1:${ac}`);
      t = tableRow(t, /^## 測試計畫/, testRow);
      t = tableRow(t, /^## 驗證方法/, "| 1 | Unit Tests | 每條驗收條件都要有 |");
      t = t.replace(/^1\.\s*$/m, "1. 新增程式檔,匯出需要的函式");
      t = after(t, /^## 完成定義/, "測試全部通過、完成複查通過、CODE_INDEX 更新。");
      t = after(t, /^## 風險與回復方式/, "做壞了把這張工單的檔還原。");
      return t;
    });
    return f;
  };
  const feature = (root, name) => {
    write(root, `docs/features/${name}/spec.md`, `# ${name} spec\n\n- AC-1:基本行為\n`);
    write(root, `docs/features/${name}/plan.md`, `# ${name} plan\n`);
    write(root, `docs/features/${name}/tasks.md`, `# ${name} tasks\n- TASK-001\n`);
  };
  const approveRow = (root, n, text, said) => edit(root, "docs/REQUEST_LOG.md", (t) => t.replace(/\s*$/, "") + `\n| 2026-01-0${n} 10:00:00 | APPROVED-00${n} | ${text} | user 「${said}」 | — | — | active |\n`);
  const fillQuestion = (root, f, { verdict = "通過", severity = "中", status = "已解決", way = "另一個窗口" } = {}) =>
    edit(root, f, (t) =>
      t
        .replace(/^\| Q-1 \|.*$/m, `| Q-1 | 驗收條件 | AC-1 要怎麼證明? | 只寫了一條 | ${severity} | ${status} |`)
        .replace(/^\| ([^|\n]+) \|\s*\|\s*$/gm, "| $1 | Q-1;其他這次不用問:範圍很小 |")
        .replace(/^結論[:：].*$/m, `結論:${verdict}`)
        .replace(/^依據[:：].*$/m, "依據:逐個面向看過")
        .replace(/^質問的方式[:：].*$/m, `質問的方式:${way}`),
    );
  /** 質問紀錄加一輪：「還沒解決的」「結論」兩節各加一段「### 第 n 輪」，舊輪的留著 */
  const addRound = (root, f, n, { verdict = "通過", way = "另一個窗口", open = "沒有" } = {}) =>
    edit(root, f, (t) => t.replace(/\n## 結論/, `\n### 第 ${n} 輪\n\n${open}\n\n## 結論`).replace(/\s*$/, "") + `\n\n### 第 ${n} 輪\n\n結論:${verdict}\n依據:逐個面向看過(第 ${n} 輪)\n質問的方式:${way}\n`);
  const fillDone = (root, id, { ui = false, result = "pass", defect = false, way = "另一個窗口" } = {}) => {
    const d = `doc/data/reviews/${id}`;
    edit(root, `${d}/功能驗證紀錄.md`, (t) => t.replace(/^狀態：(?:通過／失敗／結果不充分／未執行／不適用)[ \t]*$/m, "狀態：").replace(/^([^\n>#|：]+)：[ \t]*$/gm, (m, k) => `${k}：${k === "狀態" ? "通過" : k === "案例 ID" ? "TC-1" : "不適用:自我測試"}`));
    edit(root, `${d}/方法涵蓋表.md`, (t) => t.replace(/^\| (\d+) \| ([^|]+) \|[ \t|]*$/gm, (m, n, name) => ([1, 13].includes(+n) ? `| ${n} | ${name.trim()} | 通過 | doc/data/test-evidence/${id}/ | engineer-support |` : `| ${n} | ${name.trim()} | 不適用 | 不適用:自我測試的小功能用不到 | 自己 |`)));
    edit(root, `${d}/完成複查.md`, (t) => {
      t = t.replace(/^\| (?:D-1|—) \|.*\n/gm, "").replace(/^不適用[:：]沒有介面\n/m, "");
      t = tableRow(t, /^## 內部缺陷/, defect ? "| D-1 | 中 | 邊界沒處理 | 傳空的進去 | doc/data/reviews/ | 補測試 | 待處理 |" : "| — | — | 沒有發現 | — | 看了程式和測試輸出 | — | — |");
      t = ui ? tableRow(t, /^## 美術缺陷/, "| — | — | — | 沒有發現 | — | 看了美術檢查紀錄 | — | — |") : after(t, /^## 美術缺陷/, "不適用:沒有介面");
      return t.replace(/^結果[:：].*$/m, `結果:${result}`).replace(/^依據[:：].*$/m, "依據:三份紀錄").replace(/^複查的方式[:：].*$/m, `複查的方式:${way}`).replace(/^用了哪幾項驗證方法[:：].*$/m, "用了哪幾項驗證方法:1、13");
    });
  };
  const fillUi = (root, id, { result = "pass", way = "另一個窗口" } = {}) =>
    edit(root, `doc/data/reviews/${id}/美術檢查.md`, (t) =>
      t
        .replace(/^(看了哪些畫面|看了哪些狀態[^:：\n]*|看了哪些寬度|用什麼看[^:：\n]*)[:：].*$/gm, "$1:首頁,桌機和手機寬度")
        .replace(new RegExp(`^\\| (${UI_ASPECTS.join("|")}) \\|.*$`, "gm"), `| $1 | ${result === "pass" ? "通過" : "有缺陷"} | 看了首頁 | doc/data/design/a.png |`)
        .replace(/^結果[:：].*$/m, `結果:${result}`)
        .replace(/^依據[:：].*$/m, "依據:十四個面向")
        .replace(/^檢查的方式[:：].*$/m, `檢查的方式:${way}`),
    );
  /** 像窗口真的更新交接那樣改：「最後更新」那一行換成現在、「做到哪」最上面加一條（不再是開工包出廠的樣子），檔尾也加一行（內容一定不一樣） */
  const touchHandoff = (root, ...ids) =>
    ids.forEach((id) =>
      edit(root, `doc/skills/${id}/交接.md`, (t) => {
        const tag = `${Date.now()}-${Math.random()}`;
        let x = /^>\s*最後更新[:：].*$/m.test(t) ? t.replace(/^>\s*最後更新[:：].*$/m, `> 最後更新:2026-01-05 10:00(自我測試 ${tag})`) : t;
        if (/^## 做到哪\s*$/m.test(x)) x = x.replace(/^## 做到哪\s*$/m, `## 做到哪\n\n- 自我測試:做完一段(${tag})`);
        return x.replace(/\s*$/, "") + `\n- 自我測試:做完一段(${tag})\n`;
      }),
    );
  const claim = (root, ...ids) => ids.map((id) => kh(root, "window", "claim", id, "--window", id));
  const ALL = ROLE_IDS;
  /** 很快做完開工的規劃（給第二個假專案用）：規格（精簡驗證）→ 專案層級迴圈判定 → 開工前質問 */
  const quickPlan = (root) => {
    write(root, "doc/data/specs/PROGRAM_SPEC.draft.md", GOOD_DRAFT);
    const a = khe(root, { KICKOFF_PYTHON: "none" }, "spec", "verify", "--lite", "--said", "這台沒有 Python,先用精簡驗證");
    const b = kh(root, "loop", "decide", "--scope", "project", "--a", "no", "--b", "no", "--c", "no", "--result", "none", "--note", "只有一次性的小功能");
    const c = kh(root, "review", "start", "plan", "--kind", "plan", "--window", "product-manager");
    fillQuestion(root, "doc/data/reviews/plan/PLAN-001/質問紀錄.md");
    const d = khr(root, "review", "submit", "plan", "--kind", "plan", "--result", "pass", "--independence", "window", "--window", "product-manager");
    approveRow(root, 1, "PLAN-001 規劃確認", "可以,照這個規劃做");
    return { ok: a.ok && b.ok && c.ok && d.ok, all: a.all + b.all + c.all + d.all };
  };

  const proj = path.join(tmp, "專案 (一)");
  const remote = path.join(tmp, "remote.git");
  const away = path.join(tmp, "away 筆電");
  const proj2 = path.join(tmp, "proj2");
  const projU = path.join(tmp, "projU");
  let r;
  try {
    // ================= 0. 文件的中文標點半形全形都認 =================
    H("0. 文件的中文標點：半形（舊專案）和全形（開工包）都認");
    punctSelftest(T);

    // ================= 1. 舊設定檔（schema 1）升級 =================
    H("1. 舊的設定檔（schema 1）升級");
    mk(projU, "升級測試", "selftest-upgrade");
    const v1 = { schema: 1, project: { name: "升級測試", slug: "selftest-upgrade" }, phase: "kickoff", docMode: "same-repo", mainBranch: "main", branchPrefix: "away", paths: { src: ["src"], tests: ["tests"] }, checks: { test: "", build: "", lint: "" }, windows: [{ id: "control", name: "總控", canEdit: ["docs/**", "AGENTS.md", "CLAUDE.md", "kickoff.config.json", "doc/data/work-orders/**", "notes/**"], git: true }, { id: "control-assistant", name: "總控助理", canEdit: ["docs/CONTROL_NOTES.md", "doc/_基準.json"], git: false }, { id: "planner", name: "開工單規劃師", canEdit: ["PROGRAM_SPEC.md", "docs/features/**"], git: false }, { id: "engineer-lead", name: "主工程師", canEdit: ["src/**"], git: false }, { id: "engineer-support", name: "副工程師", canEdit: ["tests/**", "doc/data/test-evidence/**"], git: false }], rules: { gitWindows: ["control"], receiveWindows: ["control-assistant"], requireOrderForSrc: true, tddGate: true, autoPushNotes: true, bigFileMB: 20, noSimplifiedChinese: true }, optional: { discord: false, age: false, cloud: { enabled: false, backend: "folder", remote: "" } } };
    write(projU, "kickoff.config.json", JSON.stringify(v1, null, 2) + "\n");
    r = kh(projU, "order", "new", "--title", "x", "--feature", "001-x", "--window", "planner");
    T("舊設定檔：關卡指令先擋，要求升級", !r.ok && /kh init/.test(r.all), r.all);
    r = kh(projU, "init", "--dry-run");
    T("init --dry-run：先印會改什麼，設定檔沒動", r.ok && /schema:1 → 2/.test(r.out) && /product-manager/.test(r.out) && JSON.parse(read(projU, "kickoff.config.json")).schema === 1, r.all);
    r = kh(projU, "init");
    const up = JSON.parse(read(projU, "kickoff.config.json"));
    const uw = (id) => up.windows.find((w) => w.id === id);
    T("init：升級成 schema 2、七個角色、有 personas 和 requiredReads", r.ok && up.schema === 2 && up.windows.length === 7 && uw("product-manager") && uw("frontend-engineer") && uw("control").personas.join() === "1,2,11" && uw("planner").requiredReads.length === 3, r.all);
    T("升級：新規則補上、收分支改成總控、使用者改過的值不動", up.rules.receiveWindows.join() === "control" && up.rules.claimHours === 8 && up.rules.specGate === true && up.rules.bigFileMB === 20 && up.branchPrefix === "away" && uw("control").canEdit.includes("notes/**") && uw("control").canEdit.includes("CLAUDE.md"));
    T("升級：規劃師不能直接改 PROGRAM_SPEC.md、可以改 DEV_METHOD；基準檔只由指令寫", !uw("planner").canEdit.includes("PROGRAM_SPEC.md") && uw("planner").canEdit.includes("docs/DEV_METHOD.md") && !uw("control-assistant").canEdit.includes("doc/_基準.json"));
    if (!inKit) skipped.push("第 1 段「預設可改範圍」比對開工包設定檔的那一項：在專案裡跑，這裡的 kickoff.config.json 是專案自己的（可改範圍可以照專案改），不是開工包的");
    else {
      const kitCfg = JSON.parse(fs.readFileSync(path.join(kitRoot, "kickoff.config.json"), "utf8"));
      const kw = (id) => kitCfg.windows.find((w) => w.id === id) || { canEdit: [] };
      const dw = (id) => defaultWindows().find((w) => w.id === id);
      T(
        "預設可改範圍：副工程師可以改 doc/data/test-evidence/**（人工檢查的截圖）、前端工程師可以改 docs/DECISION_LOG.md；指令的預設、開工包的設定檔、升級後的設定檔三處一樣",
        [dw, kw, uw].every((f) => f("engineer-support").canEdit.includes("doc/data/test-evidence/**") && f("frontend-engineer").canEdit.includes("docs/DECISION_LOG.md") && f("product-manager").canEdit.includes("doc/data/design/reviews/**")),
        JSON.stringify({ support: kw("engineer-support").canEdit, frontend: kw("frontend-engineer").canEdit }),
      );
    }

    // ================= 2. 開工包 → 假專案（七個角色）=================
    H("2. 開工：init、薄殼、交辦、規格、迴圈、工單、質問");
    mk(proj, "自我測試專案", "selftest-proj");
    G(tmp, "init", "-q", "-b", "main", proj);
    r = kh(proj, "init");
    T("init 跑得完（七個角色）", r.ok, r.all);
    T("init 之後沒有殘留的佔位字", !/\{\{PROJECT_(NAME|SLUG)\}\}/.test(read(proj, "AGENTS.md") + read(proj, "doc/skills/control/SKILL.md")));
    T("每個角色四個檔都在", ALL.every((id) => ["SKILL.md", "人格.md", "交接.md", "記憶.md"].every((f) => has(proj, `doc/skills/${id}/${f}`))));
    r = kh(proj, "hooks", "install");
    T("提交檢查、推送檢查裝得上", r.ok, r.all);
    r = kh(proj, "check");
    T("kickoff 階段 kh check 全部通過（開工包技能裡用「」包起來、只是在說明的「【待填】」不算沒補完）", r.ok, r.out);
    {
      const memKeep = read(proj, "doc/skills/engineer-lead/記憶.md");
      edit(proj, "doc/skills/engineer-lead/記憶.md", (t) => t + "\n- 【待填】這一條還沒寫\n");
      const hoKeep = read(proj, "doc/skills/planner/交接.md");
      edit(proj, "doc/skills/planner/交接.md", (t) => t + "\n- 說明:交出去之前不能有「【待填】」(這一行只是說明,不算)\n");
      r = kh(proj, "check");
      T("C08：角色的四個檔裡還有「【待填】」也會擋（記憶.md 一行開頭的算；用「」包起來的說明不算）", !r.ok && /✖ C08 /.test(r.out) && /engineer-lead[:：]記憶\.md 還有 1 個「【待填】」/.test(r.out) && !/planner[:：]交接\.md/.test(r.out), r.out);
      write(proj, "doc/skills/engineer-lead/記憶.md", memKeep);
      write(proj, "doc/skills/planner/交接.md", hoKeep);
    }
    r = kh(proj, "help");
    T(
      "kh help：列了 spec kb-build、快照資料夾 _spec-work-snapshot;dispatch --task 的 --todo 寫「rules.todoGate 開著時必填」；push code 的 --said 必填；cloud 的 --dry-run 只在 push / pull;gate bypass 沒有 --minutes",
      r.ok && /spec kb-build/.test(r.out) && /doc\/data\/specs\/_spec-work-snapshot\//.test(r.out) && /--todo:rules\.todoGate 開著時必填/.test(r.out) && /push --repo code --said "…"/.test(r.out) && /push <路徑> \[--dry-run\] \| pull \[--dry-run\] \| ls \[路徑\] \| status\s*$/m.test(r.out) && !/--minutes/.test(r.out),
      r.out,
    );
    r = kh(proj, "check", "--ci");
    T("kh check --ci：跳過這台電腦的項目（不看 git 檢查有沒有裝）", r.ok && !/git 檢查四個都有裝/.test(r.out) && /--ci/.test(r.out), r.out);
    r = kh(proj, "agent", "list");
    T("agent list：列出內建的工具，不需要薄殼的有註明", r.ok && /claude-code/.test(r.out) && /不需要薄殼/.test(r.out), r.all);
    r = kh(proj, "agent", "add", "claude-code");
    const r1 = kh(proj, "agent", "add", "codex");
    T("agent add：產生薄殼（只指向 AGENTS.md）並登記；本來就讀 AGENTS.md 的只登記", r.ok && r1.ok && /AGENTS\.md/.test(read(proj, "CLAUDE.md")) && JSON.parse(read(proj, "kickoff.config.json")).agentTools.join() === "claude-code,codex", r.all + r1.all);
    fs.rmSync(abs(proj, "CLAUDE.md"));
    r = kh(proj, "check");
    T("薄殼不見了：kh check 會擋（C14）", !r.ok && /C14/.test(r.out), r.out);
    kh(proj, "agent", "add", "claude-code");
    // --- 交辦 ---
    r = kh(proj, "todo", "add", "--text", "幫我做新增筆記的功能", "--window", "control");
    T("todo add：加一筆未分類，同時記進對話紀錄", r.ok && /T-0001/.test(r.out) && /幫我做新增筆記的功能/.test(read(proj, "docs/CONVERSATION_LOG.md")) && /未分類/.test(read(proj, "doc/data/todo/交辦清單.md")), r.all);
    r = kh(proj, "todo", "add", "--text", "x", "--window", "planner");
    T("todo add 只有總控可以", !r.ok && /只有/.test(r.all), r.all);
    {
      const a = kh(proj, "todo", "add", "--text", "沒說是誰");
      const b = kh(proj, "review", "start", "plan", "--kind", "plan");
      const c = kh(proj, "order", "new", "--title", "沒說是誰", "--feature", "001-notes");
      const d = kh(proj, "dispatch", "--task", "沒說是誰", "--to", "planner", "--todo", "T-0001");
      T("會把「是誰」寫進紀錄的指令（todo add、review、order new、dispatch），開工階段也一定要 --window", [a, b, c, d].every((x) => x.code === 2 && /--window/.test(x.all)) && !has(proj, "doc/data/reviews/plan/PLAN-001"), [a, b, c, d].map((x) => x.all).join("\n"));
    }
    // --- 規格：沒有 Python 的路 ---
    const noPy = { KICKOFF_PYTHON: "none" };
    r = khe(proj, noPy, "spec", "verify", "--lite");
    T("精簡驗證沒有 --said：用法錯誤（結束代碼 2）", r.code === 2, r.all);
    r = khe(proj, noPy, "spec", "verify", "--lite", "--said", "先用精簡驗證");
    T("精簡驗證：沒有草稿被擋", !r.ok && /PROGRAM_SPEC\.draft\.md/.test(r.all), r.all);
    write(proj, "doc/data/specs/PROGRAM_SPEC.draft.md", GOOD_DRAFT.replace("## 20. 週期性工程建議", "## 20. 別的標題").replace(/\bFR-\d{3}\b/g, "需求一") + "\n{{PROJECT_NAME}}\n");
    r = khe(proj, noPy, "spec", "verify", "--lite", "--said", "先用精簡驗證");
    T("精簡驗證：草稿不合格被擋（少一章、沒有需求編號、還有範本記號），根目錄沒有動", !r.ok && /第 20 章/.test(r.out) && /需求編號/.test(r.out) && /範本記號/.test(r.out) && !has(proj, "PROGRAM_SPEC.md"), r.all);
    write(proj, "doc/data/specs/PROGRAM_SPEC.draft.md", SHELL_DRAFT);
    r = khe(proj, noPy, "spec", "verify", "--lite", "--said", "先用精簡驗證");
    T(
      "只有二十六個標題的空殼草稿，精簡驗證被擋：說哪幾章內容不到 40 個字、需求不到三條、第 20 章沒有明確判定、第 17 / 23 章是空的",
      !r.ok && /實際內容不到 40 個字/.test(r.out) && /第 0 章「文件使用契約」/.test(r.out) && /需求編號至少要三條/.test(r.out) && /第 20 章[(（]週期性工程建議[)）]沒有明確的判定/.test(r.out) && /第 17 章[(（]測試策略與證據[)）]是空的/.test(r.out) && /第 23 章[(（]完成定義與最終驗收[)）]是空的/.test(r.out) && !has(proj, "PROGRAM_SPEC.md"),
      r.all,
    );
    write(proj, "doc/data/specs/PROGRAM_SPEC.draft.md", GOOD_DRAFT.replace("| FR-003 | AC-3 | tests/notes/remove.test.js |\n", "").replace("## 23. 完成定義與最終驗收\n\n", "## 23. 完成定義與最終驗收\n\n【待填】\n"));
    r = khe(proj, noPy, "spec", "verify", "--lite", "--said", "先用精簡驗證");
    T("需求沒列進第 21 章（追溯矩陣）、還有「【待填】」：精簡驗證被擋，說是哪一條、幾個", !r.ok && /第 21 章[(（]追溯矩陣[)）]沒有列到這幾條需求[:：]FR-003/.test(r.out) && /還有 1 個「【待填】」/.test(r.out) && !has(proj, "PROGRAM_SPEC.md"), r.all);
    r = khe(proj, noPy, "spec", "verify", "--lite", "--said", "好");
    T("--said 太短：說「原話太短，至少要 2 個字；照使用者說的字填，不要自己改寫」，不是說沒有原話（結束代碼 2）", r.code === 2 && /原話太短/.test(r.all) && /至少要 2 個字/.test(r.all) && /不要自己改寫/.test(r.all) && !/沒有原話就先問他/.test(r.all), r.all);
    r = khe(proj, noPy, "spec", "verify");
    T("沒有 Python：完整驗證被擋，並說怎麼走精簡驗證", !r.ok && /--lite/.test(r.all), r.all);
    r = khe(proj, noPy, "spec", "verify", "--offline");
    const r2q = khe(proj, noPy, "spec", "verify", "--staged", "--offline");
    T("spec verify --offline 沒有 --said（使用者同意離線的原話）：用法錯誤", r.code === 2 && r2q.code === 2 && /--said/.test(r.all) && !/離線驗證/.test(read(proj, "docs/ENTROPY_LOG.md")), r.all + r2q.all);
    write(proj, "doc/data/specs/PROGRAM_SPEC.draft.md", GOOD_DRAFT);
    r = khe(proj, noPy, "spec", "verify", "--lite", "--said", "這台沒有 Python,先用精簡驗證");
    let vj = has(proj, "doc/data/specs/verify.json") ? JSON.parse(read(proj, "doc/data/specs/verify.json")) : {};
    T("精簡驗證通過：草稿發布成 PROGRAM_SPEC.md、寫 verify.json、allowLiteSpec = true、記 ENTROPY_LOG", r.ok && has(proj, "PROGRAM_SPEC.md") && vj.mode === "lite" && vj.result === "pass" && JSON.parse(read(proj, "kickoff.config.json")).rules.allowLiteSpec === true && /ENTROPY-001/.test(read(proj, "docs/ENTROPY_LOG.md")), r.all);
    r = khe(proj, noPy, "spec", "status");
    T("spec status（沒有 Python）：報檔案在不在、規格門檻過了；講精簡路線的下一步，不教人跑規格工具的 init", r.ok && /規格門檻過了/.test(r.out) && /精簡驗證那條路的下一步/.test(r.out) && !/-- init/.test(r.out), r.all);
    {
      // 有 Python 的電腦上看精簡驗證發布過的專案：一樣不教 init
      const r2 = kh(proj, "spec", "status");
      T("spec status（有 Python、上次是精簡驗證、規格工具沒初始化）：講精簡路線的下一步，不教人跑 init", r2.ok && /精簡驗證/.test(r2.out) && !/-- init/.test(r2.out), r2.all);
    }
    // --- 規格：有 Python 的路（這台有才測；驗證腳本怎麼說就照實斷言）---
    const py = findPython();
    if (py) {
      r = kh(proj, "spec", "doctor");
      T(`spec doctor(Python ${py.version})：規格工具跑得起來；印一行想走精簡驗證怎麼做`, r.ok && /想走精簡驗證/.test(r.out) && /KICKOFF_PYTHON=none/.test(r.out), r.all);
      r = kh(proj, "spec", "run", "--", "schema");
      T("spec run：參數原樣交給狀態工具，標準輸出只有工具自己的 JSON", r.ok && (() => { try { return typeof JSON.parse(r.out) === "object"; } catch { return false; } })(), r.all.slice(0, 400));
      r = kh(proj, "spec", "kb", "--", "--list-domains");
      T("spec kb：查得到內建知識庫", r.ok && r.out.trim().length > 0, r.all.slice(0, 400));
      r = kh(proj, "spec", "kb-build", "--", "--check");
      T("spec kb-build -- --check：任何窗口都可以檢查知識庫", r.ok, r.all.slice(0, 400));
      r = kh(proj, "spec", "kb-build", "--", "--output", "x.db");
      T("spec kb-build 真的重建：沒有 --said 是用法錯誤", r.code === 2, r.all.slice(0, 300));
      r = kh(proj, "spec", "verify", "--lite", "--said", "x x");
      T("有 Python 的電腦不能用精簡驗證；被擋時也說想走精簡驗證怎麼做", !r.ok && /完整驗證/.test(r.all) && /想走精簡驗證/.test(r.all), r.all);
      r = kh(proj, "spec", "verify");
      T("完整驗證：只有結構的假規格過不了真的驗證腳本（照實：沒過）", !r.ok && /驗證腳本/.test(r.out) && JSON.parse(read(proj, "doc/data/specs/verify.json")).result === "fail", r.all.slice(0, 600));
      r = kh(proj, "order", "list");
      const gen = run(py.cmd, [...py.pre, "-B", "-X", "utf8", "-c", "import sys,datetime;sys.path.insert(0,sys.argv[1]);from validate_spec import self_test_spec;sys.stdout.buffer.write(self_test_spec(datetime.date.today().isoformat(),web=False).encode('utf-8'))", abs(proj, "tools/spec/scripts")], { env: envOf(proj, { PYTHONDONTWRITEBYTECODE: "1" }) });
      if (T("用規格工具自己的範例產生一份合格的規格", gen.ok && /FR-001/.test(gen.out), gen.err.slice(0, 400))) {
        write(proj, "PROGRAM_SPEC.md", gen.out);
        write(proj, ".spec-work/release/PROGRAM_SPEC.md", gen.out);
        r = kh(proj, "spec", "verify", "--staged");
        T("spec verify --staged：驗等待發布的那一份，不寫 verify.json", r.ok && JSON.parse(read(proj, "doc/data/specs/verify.json")).result === "fail", r.all.slice(0, 800));
        r = kh(proj, "spec", "verify");
        vj = JSON.parse(read(proj, "doc/data/specs/verify.json"));
        T("完整驗證：合格的規格通過（驗證腳本 + 結構檢查），verify.json 記完整驗證", r.ok && vj.mode === "full" && vj.result === "pass" && vj.validator?.valid === true, r.all.slice(0, 1200));
        r = kh(proj, "spec", "verify", "--offline", "--said", "這次先離線驗");
        vj = JSON.parse(read(proj, "doc/data/specs/verify.json"));
        T("spec verify --offline --said：不帶嚴格新鮮度檢查，使用者的原話記進 ENTROPY_LOG", r.code !== 2 && vj.offline === true && /規格離線驗證/.test(read(proj, "docs/ENTROPY_LOG.md")) && /這次先離線驗/.test(read(proj, "docs/ENTROPY_LOG.md")), r.all.slice(0, 800));
        kh(proj, "spec", "verify");
        r = kh(proj, "spec", "snapshot", "save");
        const r2 = kh(proj, "spec", "snapshot", "restore");
        T("spec snapshot：存得進 doc/data/specs/_spec-work-snapshot/；這台已經有 .spec-work/ 時不覆蓋", r.ok && has(proj, "doc/data/specs/_spec-work-snapshot/release/PROGRAM_SPEC.md") && !r2.ok, r.all + r2.all);
      }
    } else {
      results.push("  （這台沒有 Python 3.11 以上：完整驗證、spec run / kb / snapshot 的測試略過）");
      skipped.push("第 2 段的「有 Python 的路」（spec doctor / run / kb / kb-build / 完整驗證 / snapshot）：這台找不到 Python 3.11 以上");
      write(proj, "PROGRAM_SPEC.md", GOOD_DRAFT);
      khe(proj, noPy, "spec", "verify", "--lite", "--said", "這台沒有 Python,先用精簡驗證");
    }
    if (JSON.parse(read(proj, "doc/data/specs/verify.json")).result !== "pass") {
      write(proj, "doc/data/specs/PROGRAM_SPEC.draft.md", GOOD_DRAFT);
      khe(proj, noPy, "spec", "verify", "--lite", "--said", "這台沒有 Python,先用精簡驗證");
    }
    // --- 工單：規格門檻、迴圈門檻 ---
    r = kh(proj, "order", "new", "--title", "新增筆記", "--window", "planner");
    T("開工單沒給 --feature：用法錯誤", r.code === 2 && /feature/.test(r.all), r.all);
    r = kh(proj, "order", "new", "--title", "新增筆記", "--feature", "001-notes", "--window", "control");
    T("開工單只有規劃師可以", !r.ok && /只有/.test(r.all), r.all);
    r = kh(proj, "order", "new", "--title", "新增筆記", "--feature", "001-notes", "--spec-refs", "FR-001", "--src", "src/notes/**", "--tests", "tests/notes/**", "--window", "planner");
    T("開工單（type、feature、spec_refs、ui 都進檔頭）", r.ok && /ui false/.test(r.out), r.all);
    r = kh(proj, "order", "set", "WO-0001", "--status", "proposed", "--window", "planner");
    T("工單沒寫完不能送出（列出缺哪幾節、規格門檻、迴圈門檻）", !r.ok && /使用者原話/.test(r.all) && /測試計畫/.test(r.all) && /驗證方法/.test(r.all) && /docs\/features\/001-notes/.test(r.all) && /迴圈門檻/.test(r.all), r.all);
    const wo1 = fillOrder(proj, "WO-0001", { said: "幫我做新增筆記的功能", ac: "呼叫 add(1, 2) 會得到 3", testRow: "| AC-1 | tests/notes/add.test.js | add 會相加 | 得到 3 |" });
    feature(proj, "001-notes");
    r = kh(proj, "order", "set", "WO-0001", "--status", "proposed", "--window", "planner");
    T("每一節都寫了、feature 文件齊了：還缺迴圈判定（迴圈門檻）", !r.ok && /迴圈門檻/.test(r.all) && !/規格門檻/.test(r.all), r.all);
    r = kh(proj, "loop", "decide", "--scope", "001-notes", "--a", "yes", "--b", "no", "--c", "unknown", "--result", "loop", "--note", "想做成迴圈", "--window", "planner");
    T("迴圈判定：結論 loop 但不到兩個 yes 被擋", !r.ok && /至少兩個/.test(r.all), r.all);
    r = kh(proj, "loop", "decide", "--scope", "001-notes", "--a", "no", "--b", "no", "--c", "no", "--result", "none", "--note", "一次性的功能", "--window", "planner");
    T("迴圈判定（不做也要記）", r.ok && /001-notes/.test(read(proj, "docs/loops/LOOP_PORTFOLIO.md")), r.all);
    const specKeep = read(proj, "PROGRAM_SPEC.md");
    write(proj, "PROGRAM_SPEC.md", specKeep + "\n多一行\n");
    r = kh(proj, "order", "set", "WO-0001", "--status", "proposed", "--window", "planner");
    T("規格改過沒重新驗證：規格門檻擋", !r.ok && /規格門檻/.test(r.all) && /重跑 kh spec verify/.test(r.all), r.all);
    write(proj, "PROGRAM_SPEC.md", specKeep);
    edit(proj, wo1, (t) => t.replace("spec_refs: FR-001", "spec_refs: FR-001,FR-999"));
    r = kh(proj, "order", "set", "WO-0001", "--status", "proposed", "--window", "planner");
    T("spec_refs 在規格裡找不到：規格門檻擋", !r.ok && /FR-999/.test(r.all), r.all);
    edit(proj, wo1, (t) => t.replace("spec_refs: FR-001,FR-999", "spec_refs: FR-001"));
    r = kh(proj, "order", "set", "WO-0001", "--status", "proposed", "--window", "planner");
    T("draft → proposed", r.ok && /下一步/.test(r.out), r.all);
    // --- 工單質問、派工門檻、交辦門檻、批准 ---
    r = kh(proj, "order", "set", "WO-0001", "--status", "approved", "--window", "control", "--approved", "APPROVED-001", "--said", "可以,照這樣做");
    T("沒有工單質問通過不能批准", !r.ok && /質問/.test(r.all), r.all);
    r = kh(proj, "dispatch", "WO-0001", "--to", "product-manager", "--window", "planner");
    T("只有總控可以派工", !r.ok && /只有/.test(r.all), r.all);
    r = kh(proj, "dispatch", "WO-0001", "--to", "engineer-support", "--window", "control");
    T("派錯對象被擋，並說該派給誰", !r.ok && /product-manager/.test(r.all), r.all);
    r = kh(proj, "review", "start", "WO-0001", "--kind", "order", "--window", "product-manager");
    T("review start：從範本產生質問紀錄", r.ok && has(proj, "doc/data/reviews/WO-0001/質問紀錄.md"), r.all);
    fillQuestion(proj, "doc/data/reviews/WO-0001/質問紀錄.md", { verdict: "要修改", severity: "高", status: "未回覆" });
    r = khr(proj, "review", "submit", "WO-0001", "--kind", "order", "--result", "changes", "--independence", "window", "--window", "product-manager");
    T("沒有派工紀錄：質問交不出去（等總控派工）", !r.ok && /等總控派工/.test(r.all), r.all);
    r = kh(proj, "dispatch", "WO-0001", "--to", "product-manager", "--window", "control");
    T("派工給產品經理（工單質問）", r.ok && /【派工】/.test(r.out) && /工單質問/.test(r.out), r.all);
    r = khr(proj, "review", "submit", "WO-0001", "--kind", "order", "--result", "pass", "--independence", "window", "--window", "product-manager");
    T("嚴重度高的問題沒解決：不能交 pass（紀錄和指令也要一致）", !r.ok && /不能交 pass|兩邊要一樣/.test(r.all), r.all);
    r = khr(proj, "review", "submit", "WO-0001", "--kind", "order", "--result", "changes", "--independence", "elsewhere", "--window", "product-manager");
    T("--independence 只收 subagent / window / self", r.code === 2, r.all);
    r = khr(proj, "review", "submit", "WO-0001", "--kind", "order", "--result", "changes", "--independence", "window", "--window", "product-manager");
    T("工單質問：要修改 → 工單退回 draft", r.ok && /status: draft/.test(read(proj, wo1)), r.all);
    kh(proj, "order", "set", "WO-0001", "--status", "proposed", "--window", "planner");
    fillQuestion(proj, "doc/data/reviews/WO-0001/質問紀錄.md", { verdict: "通過", severity: "高", status: "已解決" });
    r = khr(proj, "review", "submit", "WO-0001", "--kind", "order", "--result", "pass", "--independence", "window", "--window", "product-manager");
    T("重新送出之後要重新派工（舊的派工不能沿用）", !r.ok && /等總控派工/.test(r.all), r.all);
    kh(proj, "dispatch", "WO-0001", "--to", "product-manager", "--window", "control");
    r = khr(proj, "review", "submit", "WO-0001", "--kind", "order", "--result", "pass", "--independence", "window", "--window", "product-manager");
    T("工單質問通過（狀態留在 proposed）", r.ok && /status: proposed/.test(read(proj, wo1)), r.all);
    r = kh(proj, "order", "set", "WO-0001", "--status", "approved", "--window", "control", "--approved", "APPROVED-001", "--said", "可以,照這樣做");
    T("對不上交辦不能批准（交辦門檻）", !r.ok && /交辦/.test(r.all), r.all);
    r = kh(proj, "todo", "set", "T-0001", "--as", "order", "--window", "control");
    T("todo set --as order 沒給工單：用法錯誤", r.code === 2, r.all);
    r = kh(proj, "todo", "set", "T-0001", "--as", "order", "--order", "WO-0001", "--window", "control");
    T("todo set：已開單", r.ok && /已開單/.test(read(proj, "doc/data/todo/交辦清單.md")), r.all);
    {
      const before = JSON.parse(read(proj, "doc/data/todo/todo.json")).items[0];
      r = kh(proj, "dispatch", "--task", "開工前質問:規格、迴圈判定", "--to", "product-manager", "--todo", "T-0001", "--window", "control");
      const t1 = JSON.parse(read(proj, "doc/data/todo/todo.json")).items[0];
      T("交辦已經是「已開單」時 dispatch --task --todo：分類不改回「已派工」，只在歷程加一筆「另外派了 <窗口> 做 <事>」", r.ok && t1.status === "已開單" && t1.order === "WO-0001" && t1.history.length === (before.history || []).length + 1 && /另外派了 product-manager 做 開工前質問/.test(t1.history[t1.history.length - 1].note), JSON.stringify(t1) + "\n" + r.all);
    }
    r = kh(proj, "order", "set", "WO-0001", "--status", "approved", "--window", "control", "--approved", "APPROVED-001", "--said", "可以,照這樣做");
    T("沒有批准紀錄不能 approved", !r.ok && /REQUEST_LOG/.test(r.all), r.all);
    approveRow(proj, 1, "WO-0001 docs/features/001-notes 新增筆記", "可以,照這樣做");
    r = kh(proj, "order", "set", "WO-0001", "--status", "approved", "--window", "control", "--approved", "APPROVED-001");
    T("批准沒有 --said：用法錯誤", r.code === 2, r.all);
    r = kh(proj, "order", "set", "WO-0001", "--status", "approved", "--window", "control", "--approved", "APPROVED-001", "--said", "可以,照這樣做");
    T("proposed → approved（質問通過 + 交辦 + 批准紀錄 + 原話）", r.ok, r.all);
    T("批准的 status 紀錄，note 帶使用者原話", JSON.parse(read(proj, "doc/data/test-evidence/WO-0001/evidence.json")).some((e) => e.phase === "status" && e.to === "approved" && /APPROVED-001/.test(e.note) && /「可以,照這樣做」/.test(e.note)), read(proj, "doc/data/test-evidence/WO-0001/evidence.json").slice(-600));
    r = kh(proj, "order", "set", "WO-0001", "--status", "green", "--window", "control");
    const r2a = kh(proj, "order", "set", "WO-0001", "--status", "reviewed", "--window", "control");
    T("green / reviewed 不能手動設定", !r.ok && !r2a.ok, r.all + r2a.all);
    // --- 第二張（介面工單）也先準備好 ---
    r = kh(proj, "order", "new", "--title", "筆記頁面", "--feature", "002-web", "--spec-refs", "FR-001", "--src", "src/web/**", "--tests", "tests/web/**", "--ui", "false", "--window", "planner");
    T("範圍碰到介面路徑卻說 ui false：被擋", r.code === 2 && /介面/.test(r.all), r.all);
    r = kh(proj, "order", "new", "--title", "筆記頁面", "--feature", "002-web", "--spec-refs", "FR-001", "--src", "src/web/**", "--tests", "tests/web/**", "--window", "planner");
    T("範圍碰到介面路徑：自動是介面工單，lead 預設前端工程師", r.ok && /ui true/.test(r.out) && /lead frontend-engineer/.test(r.out), r.all);
    const wo2 = fillOrder(proj, "WO-0002", { said: "要有一個看筆記的頁面", ac: "頁面有標題", testRow: "| AC-1 | tests/web/page.test.js | 有標題 | 找得到 h1 |" });
    feature(proj, "002-web");
    kh(proj, "loop", "decide", "--scope", "002-web", "--a", "no", "--b", "no", "--c", "no", "--result", "none", "--note", "一次性的頁面", "--window", "planner");
    kh(proj, "todo", "add", "--text", "要有一個看筆記的頁面", "--window", "control");
    kh(proj, "todo", "set", "T-0002", "--as", "order", "--order", "WO-0002", "--window", "control");
    r = kh(proj, "order", "set", "WO-0002", "--status", "proposed", "--window", "planner");
    kh(proj, "dispatch", "WO-0002", "--to", "product-manager", "--window", "control");
    kh(proj, "review", "start", "WO-0002", "--kind", "order", "--window", "product-manager");
    fillQuestion(proj, "doc/data/reviews/WO-0002/質問紀錄.md");
    khr(proj, "review", "submit", "WO-0002", "--kind", "order", "--result", "pass", "--independence", "subagent", "--window", "product-manager");
    approveRow(proj, 2, "WO-0002 docs/features/002-web 筆記頁面", "好,做");
    fillQuestion(proj, "doc/data/reviews/WO-0002/質問紀錄.md", { way: "子代理" });
    khr(proj, "review", "submit", "WO-0002", "--kind", "order", "--result", "pass", "--independence", "subagent", "--window", "product-manager");
    const r2b = kh(proj, "order", "set", "WO-0002", "--status", "approved", "--window", "control", "--approved", "APPROVED-002", "--said", "好,做");
    T("第二張（介面工單）也走到 approved", r.ok && r2b.ok, r.all + r2b.all);
    {
      // 開工階段（階段 3、4 要先開規劃師、產品經理）：問的那一題不能說「規劃做好了」
      const hadOpened = exists(abs(proj, ".kickoff/opened.json"));
      const o = kh(proj, "window", "open", "--to", "engineer-lead", "--dry-run", "--window", "control");
      T(
        "window open --dry-run（開工階段）：問的是開工版那一題（「還在開工」，不說「規劃做好了」）、模型照實說跟使用者現在這個窗口一樣；什麼都不寫",
        o.ok && /還在開工，接下來的步驟要先開這幾個窗口[:：]主工程師/.test(o.out) && !/規劃做好了/.test(o.out) && /開工用的模型跟你現在這個窗口一樣/.test(o.out) && exists(abs(proj, ".kickoff/opened.json")) === hadOpened,
        o.all,
      );
    }

    // ================= 3. 版本定位：九個前提 =================
    H("3. 設備綁定、版本定位（九個前提各缺一個）");
    r = kh(proj, "baseline", "--tag", "baseline-v1", "--said", "可以,定位");
    T("前提 1（主電腦）、2（倉庫乾淨）、5（專案層級迴圈判定）、7（開工前質問）沒過：版本定位被擋，而且每一個都列出來", !r.ok && /前提 1/.test(r.all) && /前提 2/.test(r.all) && /前提 5/.test(r.all) && /前提 7/.test(r.all), r.all);
    r = kh(proj, "computer", "setup", "--name", "Main-PC", "--main", "--said", "這台設成主電腦", "--agent-memory");
    T("設備綁定（主電腦）", r.ok, r.all);
    write(path.join(tmp, "ai-home"), `projects/${path.resolve(proj).replace(/[^A-Za-z0-9]/g, "-")}/memory/test-rule.md`, "---\nname: test-rule\ndescription: 測試\nmetadata:\n  type: feedback\n---\n測試用的記憶。\n");
    write(path.join(tmp, "ai-home"), `projects/${path.resolve(proj).replace(/[^A-Za-z0-9]/g, "-")}/memory/MEMORY.md`, "- [測試規矩](test-rule.md) — 測試\n");
    r = kh(proj, "memory", "sync");
    T("memory sync：有本機記憶資料夾的工具 → 共用記憶；原本的索引留著", r.ok && has(proj, "doc/skills/_shared/記憶/test-rule.md") && /test-rule/.test(read(proj, "doc/skills/_shared/記憶/MEMORY.md")) && read(proj, "doc/skills/_shared/記憶/MEMORY.md").split("\n").filter(Boolean).length >= 2, r.all);
    kh(proj, "loop", "decide", "--scope", "project", "--a", "no", "--b", "no", "--c", "no", "--result", "none", "--note", "整個專案沒有要做成迴圈的工作", "--window", "planner");
    r = kh(proj, "review", "start", "plan", "--kind", "plan", "--window", "product-manager");
    fillQuestion(proj, "doc/data/reviews/plan/PLAN-001/質問紀錄.md", { verdict: "要修改", severity: "高", status: "未回覆" });
    const rp1 = khr(proj, "review", "submit", "plan", "--kind", "plan", "--result", "changes", "--independence", "window", "--window", "product-manager");
    fillQuestion(proj, "doc/data/reviews/plan/PLAN-001/質問紀錄.md");
    addRound(proj, "doc/data/reviews/plan/PLAN-001/質問紀錄.md", 2);
    const rp2 = khr(proj, "review", "submit", "plan", "--kind", "plan", "--result", "pass", "--independence", "window", "--window", "product-manager");
    const plog = JSON.parse(read(proj, "doc/data/reviews/plan/PLAN-001/review.json"));
    T("開工前質問：同一個 PLAN 可以交好幾輪（要修改 → 通過），每輪記規格的雜湊", r.ok && rp1.ok && rp2.ok && plog.filter((e) => e.phase === "review-plan").map((e) => e.round).join() === "1,2" && !!plog[plog.length - 1].specHash, r.all + rp1.all + rp2.all);
    {
      const x = kh(proj, "baseline", "--tag", "baseline-v1", "--said", "可以,定位", "--dry-run");
      T("批准表只有批准工單的列（沒有「開工」或 PLAN-NNN 字樣）不算使用者確認規劃：前提 7 擋，並說那一列怎麼記", !x.ok && /前提 7/.test(x.all) && /批准工單或迴圈的那幾列不算/.test(x.all) && /PLAN-NNN 開工規劃確認/.test(x.all), x.all);
    }
    approveRow(proj, 6, "PLAN-001 開工規劃確認:規格、迴圈判定、通用開發法、第一批工單、完成路線", "可以,照這個規劃開工");
    G(proj, "add", "-A");
    r = G(proj, "commit", "-q", "-m", "kickoff: 開工包和規劃");
    T("開工階段可以直接 commit（提交檢查放行）", r.ok, r.all);
    const blocked = (n) => {
      const x = kh(proj, "baseline", "--tag", "baseline-v1", "--said", "可以,定位");
      return !x.ok && new RegExp(`前提 ${n}`).test(x.all) ? "" : x.all || "（沒有被擋）";
    };
    const restore = () => (G(proj, "checkout", "-q", "--", "."), G(proj, "clean", "-fdq"));
    let why;
    edit(proj, "docs/CONVERSATION_LOG.md", (t) => t.replace("## Active Summary", "## 摘要"));
    T("缺前提 3（kh check 沒過）被擋", !(why = blocked(3)), why);
    restore();
    edit(proj, "PROGRAM_SPEC.md", (t) => t + "\n多一行\n");
    T("缺前提 4（規格跟驗證紀錄對不上）被擋", !(why = blocked(4)), why);
    restore();
    edit(proj, "docs/loops/LOOP_PORTFOLIO.md", (t) => t.split("\n").filter((l) => !/\| project \|/.test(l)).join("\n"));
    T("缺前提 5（沒有專案層級的迴圈判定）被擋", !(why = blocked(5)), why);
    restore();
    edit(proj, "docs/DEV_METHOD.md", (t) => t.replace("P1。", "【待填】"));
    T("缺前提 6（通用開發法沒填完）被擋", !(why = blocked(6)), why);
    restore();
    edit(proj, "doc/data/reviews/plan/PLAN-001/質問紀錄.md", (t) => t + "\n事後偷改\n");
    T("缺前提 7（質問紀錄在通過之後被改）被擋", !(why = blocked(7)), why);
    restore();
    edit(proj, "docs/REQUEST_LOG.md", (t) => t.split("\n").filter((l) => !/\| APPROVED-\d{3} \|/.test(l)).join("\n"));
    {
      const x = kh(proj, "baseline", "--tag", "baseline-v1", "--said", "可以,定位");
      T("缺前提 7（批准表沒有使用者確認規劃的那一列：active、Source 有「」原話）被擋", !x.ok && /前提 7/.test(x.all) && /使用者確認規劃/.test(x.all), x.all);
    }
    restore();
    edit(proj, "docs/REQUEST_LOG.md", (t) => t.replace(/user 「([^」]*)」/g, "user $1"));
    {
      const x = kh(proj, "baseline", "--tag", "baseline-v1", "--said", "可以,定位");
      T("批准表的 Source 欄沒有用「」包起來的原話：一樣不算", !x.ok && /使用者確認規劃/.test(x.all), x.all);
    }
    restore();
    fs.rmSync(abs(proj, "doc/skills/control/人格.md"));
    T("缺前提 8（少一個角色的人格檔）被擋", !(why = blocked(8)), why);
    restore();
    fs.rmSync(abs(proj, "doc/data/examples/planner"), { recursive: true });
    T("缺前提 9（少一個角色的範例）被擋", !(why = blocked(9)), why);
    restore();
    fs.rmSync(abs(proj, "doc/data/examples/WO-範例-自我測試"), { recursive: true });
    {
      const x = kh(proj, "baseline", "--tag", "baseline-v1", "--said", "可以,定位");
      T("前提 9 也看範例工單資料夾（doc/data/examples/WO-範例-*/）：不見了被擋", !x.ok && /前提 9/.test(x.all) && /WO-範例-<功能>\/ 不見了/.test(x.all), x.all);
    }
    restore();
    fs.rmSync(abs(proj, "doc/data/specs/完成路線.md"));
    {
      const x = kh(proj, "baseline", "--tag", "baseline-v1", "--said", "可以,定位");
      restore();
      write(proj, "doc/data/specs/完成路線.md", "# 完成路線\n\n> 還沒寫。\n");
      const y = kh(proj, "baseline", "--tag", "baseline-v1", "--said", "可以,定位");
      T("前提 7 也看完成路線：doc/data/specs/完成路線.md 不見了、或只有標題和說明，都被擋", !x.ok && /前提 7/.test(x.all) && /找不到 doc\/data\/specs\/完成路線\.md/.test(x.all) && !y.ok && /完成路線\.md 是空的/.test(y.all), x.all + y.all);
    }
    restore();
    r = kh(proj, "baseline", "--tag", "baseline-v1", "--said", "可以,定位", "--dry-run");
    T("baseline --dry-run：九個前提都齊，只印不做", r.ok && /九個前提都齊了/.test(r.out) && /"phase": "kickoff"/.test(read(proj, "kickoff.config.json")), r.all);
    r = kh(proj, "baseline", "--tag", "baseline-v1", "--said", "可以,定位");
    T("版本定位：phase = running、打了標籤、基準檔有封條", r.ok && /"phase": "running"/.test(read(proj, "kickoff.config.json")) && G(proj, "tag", "--list").out.includes("baseline-v1") && !!JSON.parse(read(proj, "doc/_基準.json")).seal, r.all);
    r = kh(proj, "check");
    T("running 階段 kh check 全部通過", r.ok, r.out);

    // ================= 4. 認領（開工簡報）和角色限制 =================
    H("4. 開工簡報、認領、角色限制");
    r = kh(proj, "dispatch", "WO-0001", "--to", "engineer-support", "--window", "control");
    T("還沒認領：關卡指令被擋，要求先認領", !r.ok && /kh window claim control/.test(r.all), r.all);
    r = kh(proj, "window", "claim", "planner", "--window", "control");
    T("不能替別的窗口認領", r.code === 2, r.all);
    r = kh(proj, "window", "claim", "control", "--window", "control");
    T("開工簡報（總控）：身分、跟其他角色的關係、交接三節、手上的工單、還沒結案的交辦、記憶、必讀清單", r.ok && ["你是誰", "你跟其他角色的關係", "誰派工給你", "程式產品經理（product-manager）", "〈下一步〉", "WO-0001", "還沒結案的交辦", "T-0001", "共用記憶索引", "必讀清單", "00-分流與旗標.md", "哪一步讀哪一份技能包"].every((s) => r.out.includes(s)), r.out);
    T("認領寫進 .kickoff/claims/control.json（時間和四個雜湊）", (() => { const c = JSON.parse(read(proj, ".kickoff/claims/control.json")); return c.window === "control" && ["skill", "persona", "memory", "shared"].every((k) => c.hashes[k]); })());
    {
      edit(proj, "doc/skills/control/交接.md", (t) => (/^> 最後更新[:：].*$/m.test(t) ? t.replace(/^> 最後更新[:：].*$/m, "> 最後更新:2026-01-02 09:00(自我測試)") : t.replace(/\n/, "\n\n> 最後更新:2026-01-02 09:00(自我測試)\n")));
      const r0 = kh(proj, "window", "claim", "control", "--window", "control");
      T("開工簡報印交接的「最後更新」那一行", r0.ok && /- 最後更新[:：]2026-01-02 09:00[(（]自我測試[)）]/.test(r0.out), r0.out);
      const keep = read(proj, "doc/skills/control/交接.md");
      edit(proj, "doc/skills/control/交接.md", (t) => t.replace(/^> 最後更新[:：].*$/m, "> 最後更新:2026-01-01(開工包建立)"));
      const a = kh(proj, "window", "claim", "control", "--window", "control");
      write(proj, "doc/skills/control/交接.md", keep);
      // 假裝剛跑過一個關卡指令（跟 footer 的 touchGate 記同樣的欄位）：交接還是那時候的樣子
      const cj = JSON.parse(read(proj, ".kickoff/claims/control.json"));
      write(proj, ".kickoff/claims/control.json", JSON.stringify({ ...cj, lastGateAt: "2026-01-01 00:00:00", lastGateMs: Date.now(), handoffHashAtGate: hashFile(abs(proj, "doc/skills/control/交接.md")) }, null, 2));
      const b0 = { ok: true };
      const b = kh(proj, "window", "claim", "control", "--window", "control");
      touchHandoff(proj, "control");
      const c = kh(proj, "window", "claim", "control", "--window", "control");
      T(
        "正式運作時交接還是開工包出廠的樣子 → 簡報印「交接可能是舊的」；最後一次關卡指令之後交接沒變 → 也提醒；更新之後就不提醒",
        a.ok && /交接可能是舊的[:：]已經正式運作/.test(a.out) && b0.ok && /交接可能是舊的[:：]這個窗口最後一次跑關卡指令/.test(b.out) && c.ok && !/交接可能是舊的/.test(c.out),
        [a.out, b.out, c.out].map((x) => (x.match(/.*交接可能是舊的.*/) || ["（沒有提醒）"])[0]).join("\n"),
      );
    }
    claim(proj, ...ALL.slice(1));
    r = kh(proj, "window", "list");
    T("window list：列出每個窗口最近一次認領", r.ok && /還有效/.test(r.out), r.out);
    {
      // 總控自己開窗口（kh window open；契約 §16「總控自己開窗口」）
      const fe = ".kickoff/claims/frontend-engineer.json";
      const keepFe = read(proj, fe);
      const a = kh(proj, "window", "open", "--to", "frontend-engineer", "--window", "control");
      const b = kh(proj, "window", "open", "--to", "frontend-engineer", "--said", "可以,你自己開", "--window", "planner");
      const c = kh(proj, "window", "open", "--to", "control", "--said", "可以,你自己開", "--window", "control");
      const d = kh(proj, "window", "open", "--to", "frontend-engineer", "--said", "可以,你自己開", "--force", "--window", "control");
      T("window open：沒有使用者原話、不是總控、--to 寫了總控、不認得的選項，都擋", a.code === 2 && /當下.*同意的原話/.test(a.all) && !b.ok && /只有/.test(b.all) && c.code === 2 && /不用開/.test(c.all) && d.code === 2 && /不認得的選項[:：]--force/.test(d.all), [a, b, c, d].map((x) => x.all).join(" | "));
      fs.rmSync(abs(proj, fe));
      const e = kh(proj, "window", "open", "--to", "frontend-engineer,product-manager", "--dry-run", "--window", "control");
      T(
        "window open --dry-run：印要問使用者的那一題（填好角色名稱）、每個窗口的對話名字（統一 <專案名稱>-<角色名稱>）和開工那一句（帶 --session）、模型那一句；已經有有效認領的跳過；什麼都不寫",
        e.ok && /可以讓我自己開嗎/.test(e.out) && !/<角色名稱/.test(e.out) && /跳過/.test(e.out) && /對話名字[:：]\s*自我測試專案-前端工程師\s*$/m.test(e.out) && /window claim frontend-engineer --window frontend-engineer --session "/.test(e.out) && /準備完成/.test(e.out) && /使用者正在說話的這個窗口為準/.test(e.out) && !exists(abs(proj, ".kickoff/opened.json")),
        e.all,
      );
      const f = kh(proj, "window", "open", "--to", "frontend-engineer", "--said", "可以,你自己開", "--window", "control");
      const op = JSON.parse(read(proj, ".kickoff/opened.json") || "{}")["frontend-engineer"];
      const log = read(proj, "doc/_logs/收發紀錄.md") || "";
      const g = kh(proj, "window", "list");
      T(
        "window open（正式）：記下開了哪個對話、同意的原話寫進收發紀錄、印下一步；kh window list 印「總控開了對話…還沒認領」",
        f.ok && !!op?.session && /總控自己開窗口/.test(log) && /可以,你自己開/.test(log) && /下一步（照順序）/.test(f.out) && g.ok && g.out.includes("總控開了對話「" + op.session + "」"),
        f.all + g.out,
      );
      const f2 = kh(proj, "window", "open", "--to", "frontend-engineer", "--dry-run", "--window", "control");
      T(
        "window open：總控開了還沒認領的窗口再開一次 → 標「之前開過」和那個對話的名字，說那個對話還在就貼回去、不要多開一個；正式運作時問的是「規劃做好了」那一題",
        f2.ok && f2.out.includes(`之前開過（這台：總控開了對話「${op?.session}」`) && /不要再開一個/.test(f2.out) && /規劃做好了/.test(f2.out),
        f2.all,
      );
      const h = kh(proj, "window", "claim", "frontend-engineer", "--window", "frontend-engineer", "--session", op?.session || "x");
      const cj = JSON.parse(read(proj, fe) || "{}");
      T(
        "總控開的窗口帶 --session 認領：簡報寫這個對話是總控開的、必讀清單後面印模型那一句（不印一律用最強）、最後說這一行就是準備完成；認領記下對話名字",
        h.ok && /這個對話[:：]「.*」[(（]總控開的[)）]/.test(h.out) && /使用者正在說話的這個窗口為準/.test(h.out) && !/一律用最強/.test(h.out) && /就是「準備完成」的回報/.test(h.out) && cj.session === op?.session,
        h.out.slice(-1500),
      );
      const i = kh(proj, "window", "claim", "frontend-engineer", "--window", "frontend-engineer");
      const j = kh(proj, "window", "claim", "frontend-engineer", "--window", "frontend-engineer", "--session");
      const k = kh(proj, "window", "claim", "control", "--window", "control");
      T(
        "重新認領沒帶 --session：對話名字留著、還是總控開的；--session 沒接名字是用法錯誤；其他窗口的簡報看得到它在哪個對話",
        i.ok && /總控開的/.test(i.out) && JSON.parse(read(proj, fe) || "{}").session === op?.session && j.code === 2 && k.ok && (k.out.split("【這台電腦和階段】")[0] || "").includes(`對話「${op?.session}」`) && /kh window list/.test(k.out),
        [i.out.slice(0, 600), j.all, k.out.slice(0, 2500)].join(" | "),
      );
      const m = kh(proj, "window", "claim", "planner", "--window", "planner");
      T("自己開的窗口（沒帶 --session）：照舊印「開工一律用最強」，不印「準備完成」那一行", m.ok && /一律用最強/.test(m.out) && !/就是「準備完成」的回報/.test(m.out), m.out.slice(-1200));
      {
        // 認領過、但已經沒效（例：開工階段開的規劃師，到階段 8 已經超過 claimHours）→ 再開時標「之前開過」，不要多開一個
        // 只讓前端工程師的認領變舊（總控自己的認領要有效，不然 window open 本身會被讀檔門檻擋）
        const fj = JSON.parse(read(proj, fe) || "{}");
        write(proj, fe, JSON.stringify({ ...fj, atMs: Date.now() - 9 * 3600000 }, null, 2));
        const n = kh(proj, "window", "open", "--to", "frontend-engineer", "--dry-run", "--window", "control");
        T(
          "window open：認領過但已經沒效的窗口 → 照樣列出要開，但標「之前開過」、那個對話的名字和「已經沒效」，說那個對話還在就貼回去",
          n.ok && n.out.includes(`之前開過（這台：對話「${op?.session}」`) && /已經沒效/.test(n.out) && /不要再開一個/.test(n.out),
          n.all,
        );
      }
      fs.rmSync(abs(proj, ".kickoff/opened.json"));
      write(proj, fe, keepFe);
      claim(proj, "frontend-engineer");
    }
    r = khe(proj, { KICKOFF_NOW_OFFSET_HOURS: "9" }, "todo", "review", "--window", "control-assistant");
    T("認領超過 claimHours：被擋，要求重新認領", !r.ok && /超過 8 小時/.test(r.all), r.all);
    edit(proj, "doc/skills/engineer-support/記憶.md", (t) => t + "\n## 2026-01-02 測試一定先看到紅\n- 規矩:先紅。\n- 為什麼:測試。\n- 怎麼用:每張工單。\n");
    r = kh(proj, "test", "red", "WO-0001", "--window", "engineer-support", "--", process.execPath, "-e", "process.exit(1)");
    T("認領之後記憶改了（雜湊變了）：被擋，要求重新認領", !r.ok && /記憶\.md/.test(r.all) && /重新/.test(r.all), r.all);
    claim(proj, "engineer-support");
    r = kh(proj, "todo", "review", "--window", "control");
    const rr1 = kh(proj, "todo", "set", "T-0001", "--as", "answered", "--window", "planner");
    const rr2 = kh(proj, "receive", "--branch", "work/x", "--said", "好", "--window", "control-assistant");
    const rr3 = kh(proj, "loop", "new", "--title", "x", "--pattern", "LP-01", "--window", "control");
    const rr4 = kh(proj, "gate", "bypass", "--window", "planner", "--for", "planner", "--reason", "x", "--said", "好的");
    T("角色限制：todo review 只有助理、todo set 只有總控、receive 只有總控、loop new 只有規劃師、gate 只有總控", [r, rr1, rr2, rr3, rr4].every((x) => !x.ok && /只有/.test(x.all)), [r, rr1, rr2, rr3, rr4].map((x) => x.all).join("\n"));
    r = kh(proj, "todo", "review", "--window", "control-assistant");
    T("todo review（助理）：核對並記下時間，最後一行說你是誰、下一步", r.ok && /— 你是總控助理/.test(r.out) && /下一步/.test(r.out), r.all);
    {
      const a = kh(proj, "order", "note", "WO-0001", "--text", "沒說是誰");
      const b = khe(proj, { KICKOFF_NOW_OFFSET_HOURS: "9" }, "order", "note", "WO-0001", "--window", "control", "--text", "認領過期了");
      const c = kh(proj, "order", "note", "WO-0001", "--window", "control", "--text", "總控補記一行");
      T("order note：沒有 --window 是用法錯誤；正式運作時認領過期被擋；有效認領才記得進去", a.code === 2 && !b.ok && /認領/.test(b.all) && c.ok && /總控補記一行/.test(read(proj, wo1)) && !/認領過期了/.test(read(proj, wo1)), [a, b, c].map((x) => x.all).join("\n"));
    }

    // ================= 5. 一張工單走完：紅 → 綠 → 驗收 → 複查 =================
    H("5. 紅 → 綠 → 驗收 → 完成複查");
    const testCmd = ["--", process.execPath, "tests/notes/add.test.js"];
    r = kh(proj, "test", "red", "WO-0001", "--window", "engineer-support", ...testCmd);
    T("沒有派工紀錄：紅跑不了（等總控派工）", !r.ok && /等總控派工/.test(r.all), r.all);
    r = kh(proj, "test", "red", "WO-0001", "--window", "engineer-lead", ...testCmd);
    T("紅只有工單的 support 可以跑", !r.ok && /support/.test(r.all), r.all);
    r = kh(proj, "dispatch", "WO-0001", "--to", "engineer-support", "--window", "control");
    T("派工給副工程師（紅）；最後一行說下一步", r.ok && /— 你是總控/.test(r.out), r.all);
    {
      // 工單質問已經通過的工單，寫紅可以派輕量；派工單和對方的簡報印「建議層級：輕量」
      const a = kh(proj, "dispatch", "WO-0001", "--to", "engineer-support", "--tier", "light", "--window", "control");
      const b = kh(proj, "window", "claim", "engineer-support", "--window", "engineer-support");
      const ev = JSON.parse(read(proj, "doc/data/test-evidence/WO-0001/evidence.json")).filter((e) => e.phase === "dispatch");
      T("工單質問通過了 → --tier light 派寫紅放行；證據記 tier、派工單和對方簡報都印「建議層級：輕量」", a.ok && /建議層級[:：]輕量/.test(a.out) && ev[ev.length - 1].tier === "light" && b.ok && /已經派給你還沒做[:：]先寫會失敗的測試[(（]紅[)）][(（]建議層級[:：]輕量[)）]/.test(b.out), a.all + b.out);
    }
    r = kh(proj, "window", "claim", "engineer-support", "--window", "engineer-support");
    T("被派工的窗口重新認領，簡報會列「已經派給你還沒做」", r.ok && /已經派給你還沒做/.test(r.out), r.out);
    r = kh(proj, "test", "red", "WO-0001", "--window", "engineer-support", ...testCmd);
    T("還沒有測試檔：紅不成立", !r.ok && /測試檔/.test(r.all), r.all);
    write(proj, "tests/notes/add.test.js", 'import assert from "node:assert";\nlet add;\ntry { ({ add } = await import("../../src/notes/add.js")); } catch { add = null; }\nassert.ok(add, "add 還沒實作");\nassert.strictEqual(add(1, 2), 3);\nconsole.log("ok");\n');
    write(proj, "tests/notes/pkg.test.js", 'import "this-package-is-not-installed";\n');
    r = kh(proj, "test", "red", "WO-0001", "--window", "engineer-support", "--", process.execPath, "tests/notes/pkg.test.js");
    T("紅得不對：套件沒裝不算紅", !r.ok && /環境/.test(r.out), r.all);
    fs.rmSync(abs(proj, "tests/notes/pkg.test.js"));
    kh(proj, "dispatch", "WO-0001", "--to", "engineer-lead", "--window", "control");
    r = kh(proj, "test", "green", "WO-0001", "--window", "engineer-lead", ...testCmd);
    T("還沒紅不能綠", !r.ok, r.all);
    r = kh(proj, "test", "red", "WO-0001", "--window", "engineer-support", ...testCmd);
    T("紅（測試先失敗）→ red", r.ok && /status: red/.test(read(proj, wo1)), r.all);
    r = kh(proj, "test", "red", "WO-0001", "--window", "engineer-support", ...testCmd);
    T("紅可以重跑（沿用同一筆派工）", r.ok, r.all);
    r = kh(proj, "test", "green", "WO-0001", "--window", "engineer-lead", ...testCmd);
    T("沒有派工紀錄：綠跑不了", !r.ok && /等總控派工/.test(r.all), r.all);
    kh(proj, "dispatch", "WO-0001", "--to", "engineer-lead", "--window", "control");
    write(proj, "src/notes/add.js", "// 兩數相加\nexport const add = (a, b) => a + b;\n");
    write(proj, "src/other/x.js", "export const x = 1;\n");
    r = kh(proj, "test", "green", "WO-0001", "--window", "engineer-lead", ...testCmd);
    T("改了工單範圍以外的產品程式：綠被擋", !r.ok && /src\/other\/x\.js/.test(r.all), r.all);
    fs.rmSync(abs(proj, "src/other"), { recursive: true });
    r = kh(proj, "test", "green", "WO-0001", "--window", "engineer-frontend", ...testCmd);
    r = kh(proj, "test", "green", "WO-0001", "--window", "engineer-lead", ...testCmd);
    T("綠（測試通過）→ green", r.ok && /status: green/.test(read(proj, wo1)), r.all);
    r = kh(proj, "test", "verify", "WO-0001", "--window", "engineer-lead", ...testCmd);
    T("實作的人不能自己驗收", !r.ok, r.all);
    r = kh(proj, "test", "verify", "WO-0001", "--window", "engineer-support", ...testCmd);
    T("沒有派工紀錄：驗收跑不了", !r.ok && /等總控派工/.test(r.all), r.all);
    r = kh(proj, "dispatch", "WO-0001", "--to", "engineer-support", "--window", "control");
    T("驗收那一棒的派工單：範圍寫 scope_tests、docs/TEST_REPORT.md、docs/SELF_CHECK.md", r.ok && /範圍[:：]只改 tests\/notes\/\*\*、docs\/TEST_REPORT\.md、docs\/SELF_CHECK\.md/.test(r.out), r.out);
    r = kh(proj, "test", "verify", "WO-0001", "--window", "engineer-support", "--manual-fail", "照步驟按了新增,畫面沒有反應");
    T("人工檢查沒過（--manual-fail）：不執行測試，工單退回 rework", !r.ok && /status: rework/.test(read(proj, wo1)) && JSON.parse(read(proj, "doc/data/test-evidence/WO-0001/evidence.json")).some((e) => e.manual), r.all);
    kh(proj, "dispatch", "WO-0001", "--to", "engineer-lead", "--window", "control");
    kh(proj, "test", "green", "WO-0001", "--window", "engineer-lead", ...testCmd);
    kh(proj, "dispatch", "WO-0001", "--to", "engineer-support", "--window", "control");
    r = kh(proj, "test", "verify", "WO-0001", "--window", "engineer-support", ...testCmd);
    T("rework → 綠 → 獨立驗收通過 → verified", r.ok && /status: verified/.test(read(proj, wo1)), r.all);
    const ev1 = JSON.parse(read(proj, "doc/data/test-evidence/WO-0001/evidence.json"));
    T("每次狀態改變、每次派工都記進 evidence.json，而且有封條", ev1.filter((e) => e.phase === "status").length >= 8 && ev1.filter((e) => e.phase === "dispatch").length >= 6 && ev1.every((e) => e.seal), JSON.stringify(ev1.map((e) => e.phase)));
    // --- 完成複查 ---
    r = kh(proj, "order", "set", "WO-0001", "--status", "accepted", "--window", "control", "--said", "可以,收下");
    T("還沒完成複查不能 accepted", !r.ok, r.all);
    r = kh(proj, "review", "start", "WO-0001", "--kind", "done", "--window", "product-manager");
    T("review start：產生完成複查的三份紀錄", r.ok && ["功能驗證紀錄.md", "方法涵蓋表.md", "完成複查.md"].every((f) => has(proj, `doc/data/reviews/WO-0001/${f}`)), r.all);
    r = kh(proj, "review", "submit", "WO-0001", "--kind", "done", "--result", "pass", "--independence", "window", "--window", "product-manager");
    T("沒有派工紀錄：完成複查交不出去", !r.ok && /等總控派工/.test(r.all), r.all);
    {
      // 完成複查不能派輕量（質問和複查一律不能往下派到輕量）；被擋時沒有記派工
      const before = JSON.parse(read(proj, "doc/data/test-evidence/WO-0001/evidence.json")).length;
      const a = kh(proj, "dispatch", "WO-0001", "--to", "product-manager", "--tier", "light", "--window", "control");
      const b = kh(proj, "dispatch", "WO-0001", "--to", "product-manager", "--tier", "tiny", "--window", "control");
      T("--tier light 派完成複查 → 擋，說為什麼、改用哪一級；--tier 只收 strong / mid / light（用法錯誤）；被擋時沒有記派工", !a.ok && a.code === 1 && /不能用在「完成複查」/.test(a.all) && /--tier mid/.test(a.all) && b.code === 2 && JSON.parse(read(proj, "doc/data/test-evidence/WO-0001/evidence.json")).length === before, a.all + b.all);
    }
    kh(proj, "dispatch", "WO-0001", "--to", "product-manager", "--window", "control");
    r = kh(proj, "review", "submit", "WO-0001", "--kind", "done", "--result", "pass", "--independence", "window", "--window", "product-manager");
    T("三份紀錄還沒填：完成複查被擋（列出缺什麼）", !r.ok && /功能驗證紀錄/.test(r.all) && /方法涵蓋表/.test(r.all) && /完成複查/.test(r.all), r.all);
    {
      const fv = read(proj, "doc/data/reviews/WO-0001/功能驗證紀錄.md");
      const fillAll = (t) => t.replace(/^([^\n>#|：]+)：[ \t]*$/gm, (m, k) => `${k}：${k === "案例 ID" ? "TC-1" : "不適用:自我測試"}`);
      const left = checkFunctional(fillAll(fv), { result: "pass" });
      const one = checkFunctional(fillAll(fv).replace(/^狀態：.*$/m, "狀態：通過"), { result: "pass" });
      const two = checkFunctional(fillAll(fv).replace(/^狀態：.*$/m, "狀態：通過／失敗"), { result: "pass" });
      T(
        "功能驗證紀錄範本的「狀態：」保留使用者原文的五個選項；五個都在 = 還沒填（擋，說把不要的四個刪掉）；只留一個 = 填了；留兩個也擋",
        /^狀態：通過／失敗／結果不充分／未執行／不適用$/m.test(fv) && /把不要的四個刪掉[,，]只留一個/.test(fv) && left.some((p) => /「狀態」還沒填/.test(p)) && !one.some((p) => /狀態/.test(p)) && two.some((p) => /狀態只能是/.test(p)),
        [left, one, two].map((x) => x.filter((p) => /狀態/.test(p)).join(";") || "（沒有）").join("\n"),
      );
    }
    r = kh(proj, "review", "dispatch", "WO-0001", "--methods", "1,13", "--window", "product-manager");
    T("review dispatch：印出選的方法的派工文字，並記下選了哪幾項", r.ok && /第 1 項/.test(r.out) && /第 13 項/.test(r.out) && JSON.parse(read(proj, "doc/data/test-evidence/WO-0001/evidence.json")).some((e) => e.phase === "review-dispatch"), r.all);
    fillDone(proj, "WO-0001", { result: "pass", defect: true });
    r = kh(proj, "review", "submit", "WO-0001", "--kind", "done", "--result", "pass", "--independence", "window", "--window", "product-manager");
    T("有嚴重度「中」還沒處理的缺陷：不能交 pass", !r.ok && /defects/.test(r.all), r.all);
    fillDone(proj, "WO-0001", { result: "pass" });
    edit(proj, "doc/data/reviews/WO-0001/方法涵蓋表.md", (t) => t.replace(/^\| 13 \|.*$/m, "| 13 | Acceptance Tests | 未執行 | 來不及 | 自己 |"));
    r = kh(proj, "review", "submit", "WO-0001", "--kind", "done", "--result", "pass", "--independence", "window", "--window", "product-manager");
    T("通用開發法標「必做」的方法不能是「未執行」", !r.ok && /必做/.test(r.all), r.all);
    edit(proj, "doc/data/reviews/WO-0001/方法涵蓋表.md", (t) => t.replace(/^\| 13 \|.*$/m, "| 13 | Acceptance Tests | 不適用 | 不適用:懶得做 | 自己 |"));
    r = kh(proj, "review", "submit", "WO-0001", "--kind", "done", "--result", "pass", "--independence", "window", "--window", "product-manager");
    T("「必做」的方法填「不適用」也一樣：依據欄沒有 APPROVED-NNN 不能交 pass", !r.ok && /第 13 項在 docs\/DEV_METHOD\.md 標「必做」[,，]不能是「不適用」/.test(r.all), r.all);
    edit(proj, "doc/data/reviews/WO-0001/方法涵蓋表.md", (t) => t.replace(/^\| 13 \|.*$/m, "| 13 | Acceptance Tests | 不適用 | 這張沒有驗收情境,使用者同意這次不做:APPROVED-999 | 自己 |"));
    r = kh(proj, "review", "submit", "WO-0001", "--kind", "done", "--result", "pass", "--independence", "window", "--window", "product-manager");
    T("「不適用」引用的 APPROVED-NNN 在批准表找不到：一樣擋", !r.ok && /APPROVED-999 在批准表找不到/.test(r.all), r.all);
    edit(proj, "doc/data/reviews/WO-0001/方法涵蓋表.md", (t) => t.replace(/^\| 13 \|.*$/m, "| 13 | Acceptance Tests | 不適用 | 這張沒有驗收情境,使用者同意這次不做:APPROVED-001 | 自己 |"));
    r = kh(proj, "review", "submit", "WO-0001", "--kind", "done", "--result", "defects", "--independence", "window", "--window", "product-manager");
    T("「必做」填「不適用」、依據欄有找得到的 APPROVED-NNN：這一項放行（這次是故意讓結果對不上而被擋）", !r.ok && /兩邊要一樣/.test(r.all) && !/第 13 項/.test(r.all), r.all);
    edit(proj, "doc/data/reviews/WO-0001/方法涵蓋表.md", (t) => t.replace(/^\| 13 \|.*$/m, "| 13 | Acceptance Tests | 未執行 | 使用者同意這次不做:APPROVED-001 | 自己 |"));
    r = kh(proj, "review", "submit", "WO-0001", "--kind", "done", "--result", "defects", "--independence", "window", "--window", "product-manager");
    T("必做的方法未執行：依據欄有找得到的 APPROVED-NNN 才放行（這一項不再被擋；這次是故意讓結果對不上而被擋）", !r.ok && /兩邊要一樣/.test(r.all) && !/第 13 項/.test(r.all), r.all);
    fs.rmSync(abs(proj, "doc/data/reviews/WO-0001/方法涵蓋表.md"));
    kh(proj, "review", "start", "WO-0001", "--kind", "done", "--window", "product-manager");
    fillDone(proj, "WO-0001", { result: "pass" });
    const addKeep = read(proj, "src/notes/add.js");
    write(proj, "src/notes/add.js", addKeep + "// 驗收之後偷改\n");
    r = kh(proj, "review", "submit", "WO-0001", "--kind", "done", "--result", "pass", "--independence", "window", "--window", "product-manager");
    T("驗收之後程式又改了：完成複查被擋（要重新驗收）", !r.ok && /重新驗收/.test(r.all), r.all);
    write(proj, "src/notes/add.js", addKeep);
    r = kh(proj, "review", "submit", "WO-0001", "--kind", "done", "--result", "pass", "--independence", "window", "--window", "product-manager");
    T("完成複查通過 → reviewed", r.ok && /status: reviewed/.test(read(proj, wo1)), r.all);
    {
      // 正式運作之後第一次 accepted（還沒有上一次收下 / 合併的紀錄），總控交接還是開工包出廠的樣子 → 擋
      const hf = "doc/skills/control/交接.md";
      const keepH = read(proj, hf);
      write(proj, hf, keepH.replace(/^>\s*最後更新[:：].*$/m, "> 最後更新:2026-01-01(開工包建立)"));
      const a = kh(proj, "order", "set", "WO-0001", "--status", "accepted", "--window", "control", "--said", "可以,收下");
      write(proj, hf, keepH.replace(/^## 做到哪[\s\S]*?(?=^## )/m, "## 做到哪\n\n- 開工包剛建立:七個基本角色的技能、人格、交接、記憶都是第一版(v1.0),還沒有任何一個窗口正式開工。\n\n"));
      const b = kh(proj, "order", "set", "WO-0001", "--status", "accepted", "--window", "control", "--said", "可以,收下");
      write(proj, hf, keepH);
      T(
        " 擋：第一次 accepted、總控交接還是出廠的樣子（「最後更新」寫「開工包建立」，或「做到哪」還是出廠的佔位文字）→ 擋「先寫上現在做到哪再收」，工單還是 reviewed",
        !a.ok && /交接還是開工包出廠的樣子[,，]先寫上現在做到哪再收/.test(a.all) && /開工包建立/.test(a.all) && !b.ok && /佔位文字/.test(b.all) && /status: reviewed/.test(read(proj, wo1)),
        a.all + b.all,
      );
    }
    r = kh(proj, "order", "set", "WO-0001", "--status", "accepted", "--window", "control", "--said", "可以,收下");
    T("reviewed → accepted（使用者原話）；status 紀錄的 note 帶原話", r.ok && JSON.parse(read(proj, "doc/data/test-evidence/WO-0001/evidence.json")).some((e) => e.phase === "status" && e.to === "accepted" && /「可以,收下」/.test(e.note)), r.all);
    r = kh(proj, "order", "set", "WO-0001", "--status", "done", "--window", "control");
    T("改動還沒合併進主線：不能 done", !r.ok && /主線/.test(r.all), r.all);

    // ================= 6. 沒有遠端：本機 submit → inbox → receive → done =================
    H("6. 送分支、合併（沒有遠端，用本機分支）、主線保護");
    const WINS = "planner,product-manager,engineer-lead,engineer-support,control";
    const sub = (...extra) => kh(proj, "submit", "--topic", "wo-0001", "--said", "送吧", "--what", "新增筆記(WO-0001)", "--checks", "紅綠驗收和完成複查都過", ...extra);
    r = sub("--window", "engineer-lead", "--dry-run");
    T("submit：清單裡有這個窗口不該改的路徑被擋（列出每個檔歸誰）", !r.ok && /tests\/notes\/add\.test\.js/.test(r.all) && /engineer-support/.test(r.all), r.all);
    r = sub("--window", WINS, "--dry-run");
    T("submit：跑過關卡指令之後交接沒更新被擋", !r.ok && /交接\.md/.test(r.all), r.all);
    touchHandoff(proj, "planner", "product-manager", "engineer-lead", "engineer-support", "control");
    r = sub("--window", WINS, "--dry-run");
    T("submit --dry-run：連提交檢查一起預演：CODE_INDEX 沒更新，預演就說會被擋；什麼都不動", !r.ok && /\[--dry-run\] 預演提交檢查[:：]✖/.test(r.all) && /CODE_INDEX/.test(r.all) && G(proj, "branch", "--format=%(refname:short)").out.split("\n").every((b) => !b.trim() || b.trim() === "main"), r.all);
    r = sub("--window", WINS);
    T("提交檢查 2：改了產品程式沒同步 CODE_INDEX,commit 被擋；自動退回、沒留下半條分支", !r.ok && /CODE_INDEX/.test(r.all) && G(proj, "branch", "--show-current").out.trim() === "main" && G(proj, "branch", "--format=%(refname:short)").out.split("\n").every((b) => !b.trim() || b.trim() === "main"), r.all);
    edit(proj, "docs/CODE_INDEX.md", (t) => t + "| src/notes/add.js | add two numbers | 兩數相加 | add(a, b) | — | tests/notes/add.test.js | low |\n");
    r = sub("--window", WINS);
    const br1 = (G(proj, "branch", "--format=%(refname:short)").out.split("\n").map((s) => s.trim()).filter((b) => b && b !== "main")[0] || "");
    T("主電腦也用 submit：開本機分支（只對到一張工單、沒問過分支名：預設 <專案代號>-<工單的 lead>/<主題>，並提醒還沒問）、限定路徑 commit、切回主線", r.ok && br1 === "selftest-proj-engineer-lead/wo-0001" && /WO-0001 還沒問使用者分支名/.test(r.all) &&G(proj, "branch", "--show-current").out.trim() === "main" && !has(proj, "src/notes/add.js"), r.all);
    T("沒有遠端：PR 說明存成 doc/data/outputs/control/pr/<分支名>.md，跟著分支走", G(proj, "show", `${br1}:doc/data/outputs/control/pr/${br1}.md`).out.includes("使用者原話"), br1);
    T("指令寫的現況檔（交辦清單、對話紀錄）直接登記進主線，不跟著分支走", /^紀錄:/.test(G(proj, "log", "-1", "--format=%s", "main").out.trim()) && !G(proj, "diff", "--name-only", `main...${br1}`).out.includes("doc/data/todo/"), G(proj, "log", "-3", "--format=%s", "main").out);
    write(proj, "docs/direct.md", "# 直接提交\n");
    G(proj, "add", "--", "docs/direct.md");
    r = G(proj, "commit", "-q", "-m", "直接在主線提交");
    T("提交檢查 1：正式運作後，主線不能直接 commit", !r.ok && /主線/.test(r.all), r.all);
    G(proj, "reset", "-q", "HEAD", "--", "docs/direct.md");
    fs.rmSync(abs(proj, "docs/direct.md"));
    r = kh(proj, "inbox");
    T("inbox：列出本機等著合併的分支（哪台、哪個窗口、主題、會不會衝突）", r.ok && r.out.includes(br1) && /本機/.test(r.out) && /設備表上有/.test(r.out) && /不會衝突/.test(r.out), r.all);
    r = kh(proj, "receive", "--branch", br1, "--window", "control");
    T("receive 沒有 --said：用法錯誤", r.code === 2, r.all);
    r = kh(proj, "receive", "--branch", br1, "--said", "可以合", "--dry-run", "--window", "control");
    T("receive --dry-run：只看不動", r.ok && /\[--dry-run\]/.test(r.out), r.all);
    r = kh(proj, "receive", "--branch", br1, "--said", "可以合", "--window", "control");
    T("receive：合併本機分支進主線（kh 的合併過得了主線保護）、檢查通過、刪掉分支", r.ok && has(proj, "src/notes/add.js") && /^收分支:/.test(G(proj, "log", "--merges", "-1", "--format=%s", "main").out.trim()) && G(proj, "branch", "--format=%(refname:short)").out.split("\n").every((b) => !b.trim() || b.trim() === "main"), r.all);
    // 第 21 段的一項放在這裡（要一張真的走到 done 的工單）：已開單的交辦上還開著一筆派工，工單 done 自動結案時不關、印出來
    const p6d = kh(proj, "dispatch", "--task", "核對一下新增筆記的說明", "--to", "control-assistant", "--todo", "T-0001", "--window", "control");
    const p6id = (JSON.parse(read(proj, "doc/data/todo/todo.json")).items.find((t) => t.id === "T-0001").dispatches || []).slice(-1)[0]?.id || "D-?";
    r = kh(proj, "order", "set", "WO-0001", "--status", "done", "--window", "control");
    const todos = JSON.parse(read(proj, "doc/data/todo/todo.json"));
    T("（第 21 段）已開單的交辦自動結案 → 還開著的派工紀錄不關，印「T-NNNN 自動結案；還有派工沒記已收到：D-NNNN → 窗口」；總控的【派出去還沒核對的】照樣看得到", p6d.ok && r.ok && todos.items.find((t) => t.id === "T-0001").dispatches.find((d) => d.id === p6id)?.status === "open" && new RegExp(`T-0001 自動結案；還有派工沒記已收到：[^\\n]*${p6id} → 總控助理`).test(r.all) && (kh(proj, "window", "claim", "control", "--window", "control").out.split("【派出去還沒核對的】")[1] || "").includes(p6id), p6d.all + r.all);
    T("accepted → done；對應的交辦自動結案", r.ok && /status: done/.test(read(proj, wo1)) && todos.items.find((t) => t.id === "T-0001").status === "完成", r.all);
    T("done 的 status 紀錄，note 帶使用者同意合併的原話（從 kh receive 的合併 commit 帶過來）", JSON.parse(read(proj, "doc/data/test-evidence/WO-0001/evidence.json")).some((e) => e.phase === "status" && e.to === "done" && /「可以合」/.test(e.note)) && /使用者原話[:：]「可以合」/.test(G(proj, "log", "--merges", "-1", "--format=%B", "main").out), G(proj, "log", "--merges", "-1", "--format=%B", "main").out);
    T("done 的登記由 kh 自己 commit（工單、證據、交辦都沒有留在工作資料夾）", !/work-orders\/WO-0001|test-evidence\/WO-0001|data\/todo/.test(G(proj, "status", "--porcelain").out), G(proj, "status", "--porcelain").out);
    r = kh(proj, "order", "set", "WO-0001", "--status", "cancelled", "--note", "不要了", "--window", "control");
    T("已經 done 的工單不能取消（要撤回就另開 fix / chore 工單）；工單還是 done", !r.ok && /已經完成的工單不能取消/.test(r.all) && /type: fix/.test(r.all) && /status: done/.test(read(proj, wo1)), r.all);
    claim(proj, ...ALL);
    r = kh(proj, "check");
    T("做完一張工單後 kh check 全部通過（C17 ~ C23 都過）", r.ok, r.out);
    // C25：技能包跟著角色資料夾走；角色換了 id、技能包沒跟過去 → 正式運作時不過，修法說「改 name 不要換 id」
    {
      const from = abs(proj, "doc/skills/frontend-engineer/美術包");
      const to = abs(proj, "doc/skills/frontend-designer/美術包");
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.renameSync(from, to);
      const c = kh(proj, "check");
      fs.renameSync(to, from);
      fs.rmSync(path.dirname(to), { recursive: true, force: true });
      const c2 = kh(proj, "check");
      T(
        "C25：美術包搬到設定檔沒有的窗口資料夾（像角色換了 id）→ 正式運作時不過，說在哪、設定檔沒有那個窗口、必讀清單缺哪份，修法是改 name 不要換 id；搬回來就過",
        !c.ok && /✖ C25 /.test(c.out) && /美術包 在 doc\/skills\/frontend-designer\/美術包\/[,，]但設定檔沒有 frontend-designer/.test(c.out) && /frontend-engineer 的必讀清單有 \d+ 份不存在/.test(c.out) && /不要換 id/.test(c.out) && c2.ok && /C25/.test(c2.out),
        c.out + c2.out,
      );
    }

    // ================= 7. 介面工單：美術檢查 =================
    H("7. 介面工單：美術檢查");
    const webCmd = ["--", process.execPath, "tests/web/page.test.js"];
    kh(proj, "dispatch", "WO-0002", "--to", "engineer-support", "--window", "control");
    write(proj, "tests/web/page.test.js", 'import fs from "node:fs";\nif (!fs.existsSync("src/web/index.html")) { console.error("頁面還沒做"); process.exit(1); }\nif (!fs.readFileSync("src/web/index.html", "utf8").includes("<h1>")) process.exit(1);\n');
    kh(proj, "test", "red", "WO-0002", "--window", "engineer-support", ...webCmd);
    r = kh(proj, "dispatch", "WO-0002", "--to", "engineer-lead", "--window", "control");
    T("介面工單的綠要派給它的 lead（前端工程師）", !r.ok && /frontend-engineer/.test(r.all), r.all);
    kh(proj, "dispatch", "WO-0002", "--to", "frontend-engineer", "--window", "control");
    write(proj, "src/web/index.html", "<!doctype html>\n<h1>筆記</h1>\n");
    r = kh(proj, "test", "green", "WO-0002", "--window", "engineer-lead", ...webCmd);
    T("綠只有工單的 lead 可以跑", !r.ok && /lead/.test(r.all), r.all);
    kh(proj, "test", "green", "WO-0002", "--window", "frontend-engineer", ...webCmd);
    kh(proj, "dispatch", "WO-0002", "--to", "engineer-support", "--window", "control");
    // 介面工單預設 manual: true：驗收要帶人工檢查通過的紀錄
    write(proj, "doc/data/test-evidence/WO-0002/人工檢查.md", "# 人工檢查\n\n1. 打開首頁：看到標題「筆記」。\n2. 手機寬度：標題沒有被切掉。\n");
    const manualPass = ["--manual-pass", "doc/data/test-evidence/WO-0002/人工檢查.md"];
    r = kh(proj, "test", "verify", "WO-0002", "--window", "engineer-support", ...manualPass, ...webCmd);
    T("介面工單：紅 → 綠（前端工程師）→ 驗收（帶人工檢查通過的紀錄）→ verified", r.ok && /status: verified/.test(read(proj, wo2)) && /^manual: true$/m.test(read(proj, wo2)), r.all);
    r = kh(proj, "dispatch", "WO-0002", "--to", "frontend-engineer", "--window", "control");
    T("美術檢查不能派給這張工單的 lead（它自己是 lead 時由產品經理做）", !r.ok && /product-manager/.test(r.all) && /美術檢查/.test(r.all), r.all);
    r = kh(proj, "review", "submit", "WO-0002", "--kind", "ui", "--result", "pass", "--independence", "self", "--window", "frontend-engineer");
    T("lead 自己做美術檢查：被擋", !r.ok && /lead/.test(r.all), r.all);
    kh(proj, "dispatch", "WO-0002", "--to", "product-manager", "--window", "control");
    kh(proj, "review", "start", "WO-0002", "--kind", "done", "--window", "product-manager");
    fillDone(proj, "WO-0002", { ui: true, result: "pass" });
    r = kh(proj, "review", "submit", "WO-0002", "--kind", "done", "--result", "pass", "--independence", "window", "--window", "product-manager");
    T("介面工單沒有美術檢查通過：完成複查交不出去", !r.ok && /美術檢查/.test(r.all), r.all);
    kh(proj, "review", "start", "WO-0002", "--kind", "ui", "--window", "product-manager");
    r = kh(proj, "review", "submit", "WO-0002", "--kind", "ui", "--result", "pass", "--independence", "subagent", "--window", "product-manager");
    T("美術檢查紀錄沒填：被擋（每個面向都要有結論）", !r.ok && /觀眾視角/.test(r.all), r.all);
    fillUi(proj, "WO-0002", { result: "pass", way: "子代理" });
    r = kh(proj, "review", "submit", "WO-0002", "--kind", "ui", "--result", "pass", "--independence", "subagent", "--window", "product-manager");
    T("美術檢查通過（狀態留在 verified）", r.ok && /status: verified/.test(read(proj, wo2)), r.all);
    r = kh(proj, "test", "verify", "WO-0002", "--window", "engineer-support", ...manualPass, ...webCmd);
    const rui = kh(proj, "dispatch", "WO-0002", "--to", "product-manager", "--window", "control");
    T("重新驗收之後，之前的美術檢查不算數（要再派一次美術檢查）", r.ok && rui.ok && /美術檢查/.test(rui.out), r.all + rui.all);
    T("美術檢查的派工單和紀錄範本，證據位置都是 doc/data/design/reviews/WO-0002/（紀錄本身在 doc/data/reviews/WO-0002/）", /doc\/data\/design\/reviews\/WO-0002\//.test(rui.out) && /只改 doc\/data\/reviews\/WO-0002\/美術檢查\.md/.test(rui.out) && /doc\/data\/design\/reviews\/WO-0002\//.test(read(proj, "doc/data/reviews/WO-0002/美術檢查.md")), rui.out);
    kh(proj, "review", "submit", "WO-0002", "--kind", "ui", "--result", "pass", "--independence", "subagent", "--window", "product-manager");
    kh(proj, "dispatch", "WO-0002", "--to", "product-manager", "--window", "control");
    fillDone(proj, "WO-0002", { ui: true, result: "defects", defect: true, way: "自己" });
    r = kh(proj, "review", "submit", "WO-0002", "--kind", "done", "--result", "defects", "--independence", "self", "--window", "product-manager");
    T("完成複查有缺陷 → rework；自己做的標「獨立性較低」", r.ok && /status: rework/.test(read(proj, wo2)) && /獨立性較低/.test(r.out), r.all);
    {
      const a = kh(proj, "dispatch", "WO-0002", "--to", "product-manager", "--window", "control");
      const b = kh(proj, "dispatch", "WO-0002", "--to", "engineer-support", "--window", "control");
      const ev = JSON.parse(read(proj, "doc/data/test-evidence/WO-0002/evidence.json"));
      write(proj, "doc/data/design/reviews/WO-0002/首頁-手機.txt", "美術檢查截圖的替身\n");
      touchHandoff(proj, "product-manager");
      const ps = kh(proj, "submit", "--topic", "ui-shot", "--window", "product-manager", "--paths", "doc/data/design/reviews/**", "--said", "送吧", "--what", "美術檢查的證據", "--checks", "kh check 通過", "--dry-run");
      T("產品經理（前端工程師當 lead 時做美術檢查）帶 doc/data/design/reviews/WO-NNNN/ 的證據送分支，不會被可改範圍擋", ps.ok && /首頁-手機\.txt/.test(ps.out) && defaultWindows().find((w) => w.id === "product-manager").canEdit.includes("doc/data/design/reviews/**"), ps.all);
      fs.rmSync(abs(proj, "doc/data/design/reviews"), { recursive: true, force: true });
      const hp = kh(proj, "help");
      T("kh help 寫了 rework 時可以派副工程師補測試", /rework 時可以派給 support「補測試」/.test(hp.out), hp.out.slice(0, 300));
      T(
        "rework 可以派給副工程師「補測試」（派工單寫範圍是 scope_tests、不用跑關卡指令、補完再派 lead 做綠）；派給別人照樣擋",
        !a.ok && b.ok && /這一棒[:：]補測試/.test(b.out) && /只改 tests\/web\/\*\*/.test(b.out) && /不用跑關卡指令/.test(b.out) && /status: rework/.test(read(proj, wo2)) && ev.some((e) => e.phase === "dispatch" && e.for === "tests" && e.to === "engineer-support") && /下一步[^\n]*frontend-engineer/.test(b.out),
        a.all + b.all,
      );
    }

    // ================= 8. 交辦清單、不需要工單的派工、迴圈 =================
    H("8. 交辦清單、不需要工單的派工、迴圈");
    kh(proj, "todo", "add", "--text", "請規劃師訪談一下匯出的需求", "--window", "control");
    r = kh(proj, "dispatch", "--task", "訪談匯出的需求", "--to", "planner", "--window", "control");
    T("不需要工單的派工沒帶 --todo：用法錯誤", r.code === 2 && /todo/.test(r.all), r.all);
    r = kh(proj, "dispatch", "--task", "訪談匯出的需求", "--to", "planner", "--todo", "T-0003", "--window", "control");
    T("dispatch --task：印出派工單，那筆交辦變成「已派工」", r.ok && /【派工】訪談匯出的需求/.test(r.out) && JSON.parse(read(proj, "doc/data/todo/todo.json")).items[2].status === "已派工（不需工單）", r.all);
    T(
      "dispatch --task 的派工單跟工單的同一個骨架：使用者原話（從交辦帶）、要做、範圍、完成標準（回報單交回總控、輸出放 doc/data/outputs/<窗口>/）、跟誰有關、做完",
      ["使用者原話：「請規劃師訪談一下匯出的需求」（T-0003）", "\n要做：", "\n範圍：", "\n完成標準：回報單交回總控；輸出放 doc/data/outputs/planner/", "\n跟誰有關：", "\n做完："].every((s) => r.out.includes(s)),
      r.out,
    );
    r = kh(proj, "window", "claim", "planner", "--window", "planner");
    T("規劃師的簡報列出「派給你、還沒結案的事」", r.ok && /T-0003/.test(r.out), r.out);
    r = kh(proj, "todo", "set", "T-0003", "--as", "order", "--order", "WO-0001", "--order", "WO-0002", "--window", "control");
    let t3 = JSON.parse(read(proj, "doc/data/todo/todo.json")).items[2];
    T("還沒完成之前可以改分類（已派工 → 已開單），記歷程；一筆可以對好幾張工單", r.ok && t3.status === "已開單" && t3.order === "WO-0001,WO-0002" && t3.history.length === 2, JSON.stringify(t3));
    r = kh(proj, "todo", "done", "T-0003", "--note", "看過了", "--window", "control");
    T("對到的工單還沒全部 done：不能結案", !r.ok && /WO-0002/.test(r.all), r.all);
    kh(proj, "todo", "add", "--text", "順便問一下可不可以改顏色", "--window", "control");
    r = kh(proj, "todo", "set", "T-0004", "--as", "dropped", "--window", "control");
    T("標成「不做」要使用者原話", r.code === 2, r.all);
    r = kh(proj, "todo", "done", "T-0004", "--note", "x", "--window", "control");
    T("還沒分類不能直接結案", !r.ok && /分類/.test(r.all), r.all);
    kh(proj, "todo", "set", "T-0004", "--as", "answered", "--note", "回答了:可以", "--window", "control");
    r = kh(proj, "todo", "done", "T-0004", "--note", "使用者說知道了", "--window", "control");
    const rl = kh(proj, "todo", "list", "--open", "--json");
    T("todo done / list --open --json", r.ok && rl.ok && JSON.parse(rl.out).every((t) => t.status !== "完成") && JSON.parse(rl.out).some((t) => t.id === "T-0003"), r.all + rl.all);
    r = kh(proj, "log-prompt", "總控收到的另一句話", "--window", "control");
    T("log-prompt：記進對話紀錄；總控的話同時變成一筆交辦", r.ok && /T-0005/.test(r.out), r.all);
    r = kh(proj, "todo", "review", "--window", "control-assistant");
    T("todo review：列出要提醒總控的（還沒分類的）", r.ok && /T-0005 還沒分類/.test(r.out), r.all);
    r = khe(proj, { KICKOFF_NOW_OFFSET_HOURS: "30" }, "check");
    T("C21：超過一天還沒分類的交辦，kh check 不過", !r.ok && /C21/.test(r.out) && /T-0005/.test(r.out), r.out);
    kh(proj, "todo", "set", "T-0005", "--as", "answered", "--window", "control");
    // --- 迴圈 ---
    r = kh(proj, "loop", "new", "--title", "每日整理", "--pattern", "LP-01", "--window", "planner");
    const lp = has(proj, "docs/loops/LOOP-001.md") ? read(proj, "docs/loops/LOOP-001.md") : "";
    T("loop new：產生 LOOP-001 和 STATE-001(draft、L1)，加進總表，檔頭互相指到對方", r.ok && /status: draft/.test(lp) && /level: L1/.test(lp) && /state_file: docs\/loops\/STATE-001\.md/.test(lp) && has(proj, "docs/loops/STATE-001.md") && /LOOP-001/.test(read(proj, "docs/loops/LOOP_PORTFOLIO.md")) && !/\{\{(ID|STATE_ID|TITLE|PATTERN|NOW)\}\}/.test(lp + read(proj, "docs/loops/STATE-001.md")), r.all);
    {
      const pf = read(proj, "docs/loops/LOOP_PORTFOLIO.md");
      const head = (pf.split("\n").find((l) => /^\|\s*(編號|ID)\s*\|/.test(l) && /名稱|模式/.test(l)) || "").split("|").map((s) => s.trim());
      const row = (pf.split("\n").find((l) => /^\|\s*`?LOOP-001`?\s*\|/.test(l)) || "").split("|").map((s) => s.trim());
      const col = (re) => row[head.findIndex((h) => re.test(h))];
      const st = read(proj, "docs/loops/STATE-001.md");
      T(
        "loop new 時總表的「多久跑一次」「預算」兩欄填「見 LOOP-001」；STATE 檔頭 state_of 填成 docs/loops/LOOP-001.md;LOOP 檔頭有 owner 和 reader",
        (!head.some((h) => /多久/.test(h)) || col(/多久/) === "見 LOOP-001") && (!head.some((h) => /預算/.test(h)) || col(/預算/) === "見 LOOP-001") && /^state_of: docs\/loops\/LOOP-001\.md$/m.test(st) && /^owner:/m.test(lp) && (!has(kitRoot, "tools/kickoff/templates/LOOP.template.md") || /^reader:/m.test(lp)),
        JSON.stringify({ head, row }) + "\n" + st.slice(0, 200),
      );
      const a = kh(proj, "loop", "set", "LOOP-001", "--status", "paused", "--note", "先停", "--window", "control");
      const b = kh(proj, "loop", "set", "LOOP-001", "--status", "retired", "--said", "不要了", "--window", "control");
      T("草稿（draft）的迴圈不能設 paused / retired（說草稿不用暫停、不要了就刪檔）", !a.ok && !b.ok && /還是草稿/.test(a.all) && /不用暫停/.test(a.all) && /刪掉/.test(b.all) && /status: draft/.test(read(proj, "docs/loops/LOOP-001.md")), a.all + b.all);
    }
    r = kh(proj, "loop", "set", "LOOP-001", "--status", "approved", "--approved", "APPROVED-003", "--said", "可以上線", "--window", "control");
    T("迴圈上線沒有批准紀錄被擋", !r.ok && /REQUEST_LOG/.test(r.all), r.all);
    approveRow(proj, 3, "docs/loops/LOOP-001 上線 @ L1", "可以上線");
    r = kh(proj, "loop", "set", "LOOP-001", "--status", "approved", "--approved", "APPROVED-003", "--said", "可以上線", "--window", "control");
    T("迴圈上線（狀態檔和總表一起改）", r.ok && /status: approved/.test(read(proj, "docs/loops/LOOP-001.md")) && /status: approved/.test(read(proj, "docs/loops/STATE-001.md")) && /\| LOOP-001 \|[^\n]*approved/.test(read(proj, "docs/loops/LOOP_PORTFOLIO.md")), r.all);
    r = kh(proj, "loop", "level", "LOOP-001", "--to", "L3", "--approved", "APPROVED-003", "--said", "升", "--window", "control");
    const rl2 = kh(proj, "loop", "level", "LOOP-001", "--to", "L2", "--approved", "APPROVED-003", "--said", "升級吧", "--window", "control");
    T("升級只能一級一級，而且每升一級要新的一列批准", !r.ok && !rl2.ok && /新的/.test(rl2.all), r.all + rl2.all);
    approveRow(proj, 4, "LOOP-001 升格 L2", "升級吧");
    r = kh(proj, "loop", "level", "LOOP-001", "--to", "L2", "--approved", "APPROVED-004", "--said", "升級吧", "--window", "control");
    const rl3 = kh(proj, "loop", "set", "LOOP-001", "--status", "paused", "--note", "先停一下", "--window", "control");
    const rl4 = kh(proj, "loop", "list");
    T("loop level / 暫停只要寫原因 / loop list", r.ok && rl3.ok && rl4.ok && /LOOP-001\s+\[paused\]\s+L2/.test(rl4.out), r.all + rl3.all + rl4.all);
    {
      const pfRow = () => (read(proj, "docs/loops/LOOP_PORTFOLIO.md").split("\n").find((l) => /^\|\s*`?LOOP-001`?\s*\|/.test(l)) || "");
      const a = kh(proj, "loop", "set", "LOOP-001", "--status", "approved", "--approved", "APPROVED-003", "--said", "可以再開", "--window", "control");
      const a2 = kh(proj, "loop", "set", "LOOP-001", "--status", "approved", "--approved", "APPROVED-007", "--window", "control");
      approveRow(proj, 7, "docs/loops/LOOP-001 恢復上線", "可以再開");
      const b = kh(proj, "loop", "set", "LOOP-001", "--status", "approved", "--approved", "APPROVED-007", "--said", "可以再開", "--window", "control");
      const lf = read(proj, "docs/loops/LOOP-001.md");
      T(
        "暫停之後恢復上線 = 再下一次 --status approved：沿用舊的批准被擋、沒有原話是用法錯誤；新的一列批准 + 原話才恢復（批准編號接在 approved 後面；總表的「多久跑一次」「預算」不動）",
        !a.ok && /恢復上線要新的一列批准/.test(a.all) && a2.code === 2 && b.ok && /status: approved/.test(lf) && /^approved: APPROVED-003,APPROVED-007$/m.test(lf) && /\[?approved\]?/.test(pfRow()) && (!/見 LOOP-001/.test(read(proj, "docs/loops/LOOP_PORTFOLIO.md")) || /見 LOOP-001/.test(pfRow())),
        a.all + a2.all + b.all + "\n" + pfRow(),
      );
      r = kh(proj, "check");
      T("恢復上線之後 C18 認得全部的批准（上線兩筆、升級一筆）", !/✖ C18 /.test(r.out), r.out);
    }
    fs.rmSync(abs(proj, "docs/loops/STATE-001.md"));
    r = kh(proj, "check");
    T("C18：迴圈少了同號的狀態檔，kh check 不過", !r.ok && /C18/.test(r.out), r.out);

    // ================= 8b. rules.tddGate（先紅再綠）關掉時 =================
    H("8b. rules.tddGate 關掉時：綠不檢查紅，證據記「沒有先紅」");
    claim(proj, ...ALL);
    {
      const ta = kh(proj, "todo", "add", "--text", "做一個小工具", "--window", "control");
      const tid = (ta.out.match(/T-\d{4}/) || [""])[0];
      const on = kh(proj, "order", "new", "--title", "小工具", "--feature", "003-tool", "--spec-refs", "FR-001", "--src", "src/tool/**", "--tests", "tests/tool/**", "--window", "planner");
      const wid = (on.out.match(/WO-\d{4}/) || [""])[0];
      const wo3 = fillOrder(proj, wid, { said: "做一個小工具", ac: "呼叫 tool() 會得到 1", testRow: "| AC-1 | tests/tool/tool.test.js | tool 回 1 | 得到 1 |" });
      feature(proj, "003-tool");
      kh(proj, "loop", "decide", "--scope", "003-tool", "--a", "no", "--b", "no", "--c", "no", "--result", "none", "--note", "一次性的小工具", "--window", "planner");
      kh(proj, "todo", "set", tid, "--as", "order", "--order", wid, "--window", "control");
      kh(proj, "order", "set", wid, "--status", "proposed", "--window", "planner");
      kh(proj, "dispatch", wid, "--to", "product-manager", "--window", "control");
      kh(proj, "review", "start", wid, "--kind", "order", "--window", "product-manager");
      fillQuestion(proj, `doc/data/reviews/${wid}/質問紀錄.md`);
      khr(proj, "review", "submit", wid, "--kind", "order", "--result", "pass", "--independence", "window", "--window", "product-manager");
      approveRow(proj, 5, `${wid} docs/features/003-tool 小工具`, "好,做小工具");
      r = kh(proj, "order", "set", wid, "--status", "approved", "--approved", "APPROVED-005", "--said", "好,做小工具", "--window", "control");
      T("第三張工單走到 approved（給 tddGate 的測試用）", ta.ok && on.ok && r.ok && /status: approved/.test(read(proj, wo3)), ta.all + on.all + r.all);
      const tcmd = ["--", process.execPath, "tests/tool/tool.test.js"];
      write(proj, "tests/tool/tool.test.js", 'import assert from "node:assert";\nconst { tool } = await import("../../src/tool/tool.js");\nassert.strictEqual(tool(), 1);\n');
      write(proj, "src/tool/tool.js", "export const tool = () => 1;\n");
      r = kh(proj, "dispatch", wid, "--to", "engineer-lead", "--window", "control");
      const g1 = kh(proj, "test", "green", wid, "--window", "engineer-lead", ...tcmd);
      T("tddGate 開著（預設）：approved 的工單不能直接派給 lead 做綠，綠也跑不了（要先紅）", !r.ok && /engineer-support/.test(r.all) && !g1.ok, r.all + g1.all);
      edit(proj, "kickoff.config.json", (t) => t.replace('"tddGate": true', '"tddGate": false'));
      r = kh(proj, "dispatch", wid, "--to", "engineer-lead", "--window", "control");
      const g2 = kh(proj, "test", "green", wid, "--window", "engineer-lead", ...tcmd);
      const ev3 = JSON.parse(read(proj, `doc/data/test-evidence/${wid}/evidence.json`));
      const gr = [...ev3].reverse().find((e) => e.phase === "green");
      T("tddGate 關著：approved 的工單可以派給 lead、沒有紅也能綠；印一行提醒，證據記「沒有先紅」", r.ok && g2.ok && /status: green/.test(read(proj, wo3)) && /tddGate/.test(g2.out) && (gr?.flags || []).some((f) => /沒有先紅/.test(f)), r.all + g2.all);
      r = kh(proj, "order", "show", wid);
      T("tddGate 關著：沒有紅的證據不算證據有問題（C11 同一套規則）", r.ok && !/沒有「紅」的證據/.test(r.out), r.out);
      edit(proj, "kickoff.config.json", (t) => t.replace('"tddGate": false', '"tddGate": true'));
      r = kh(proj, "order", "show", wid);
      T("tddGate 改回開著：同一張工單就會被報「沒有紅的證據」", r.ok && /沒有「紅」的證據/.test(r.out), r.out);
      kh(proj, "order", "set", wid, "--status", "cancelled", "--note", "自我測試用完", "--window", "control");
      fs.rmSync(abs(proj, "src/tool"), { recursive: true, force: true });
      fs.rmSync(abs(proj, "tests/tool"), { recursive: true, force: true });
    }

    // ================= 9. 提交檢查十項（在另一條分支上各做一個會被擋的例子）=================
    H("9. 提交檢查其餘各項、kh check 抓得到的問題");
    G(proj, "stash", "-q", "-u");
    G(proj, "switch", "-q", "-c", "test/hooks");
    const clean = () => (G(proj, "reset", "-q", "--hard"), G(proj, "clean", "-fdq"));
    const tryCommit = (msg, ...paths) => (G(proj, "add", "-f", "--", ...paths), G(proj, "commit", "-q", "-m", msg));
    write(proj, "src/free/x.js", "export const x = 1;\n");
    edit(proj, "docs/CODE_INDEX.md", (t) => t + "| src/free/x.js | hotfix | 緊急修正 | x | — | — | low |\n");
    r = tryCommit("沒有工單的程式", "src/free/x.js", "docs/CODE_INDEX.md");
    T("提交檢查 3：改了產品程式但找不到工單，被擋", !r.ok && /工單/.test(r.all), r.all);
    edit(proj, "docs/ENTROPY_LOG.md", (t) => t + "\n## 2026-01-01 — ENTROPY-090 — 別的事(不是 gate bypass 寫的)\n- 測試\n");
    r = tryCommit("夾帶別的 ENTROPY", "src/free/x.js", "docs/CODE_INDEX.md", "docs/ENTROPY_LOG.md");
    T("逃生口只認 gate bypass 寫的那一筆：夾帶別種 ENTROPY 一樣被擋", !r.ok && /工單/.test(r.all), r.all);
    G(proj, "reset", "-q", "HEAD", "--", "docs/ENTROPY_LOG.md");
    G(proj, "checkout", "-q", "--", "docs/ENTROPY_LOG.md");
    r = kh(proj, "gate", "bypass", "--window", "control", "--for", "engineer-lead", "--reason", "自我測試", "--said", "這次可以先放行", "--minutes", "5");
    T("gate bypass 沒有 --minutes（不是限時的）：給了就是用法錯誤", r.code === 2 && /--minutes/.test(r.all), r.all);
    r = kh(proj, "gate", "bypass", "--window", "control", "--for", "engineer-lead", "--reason", "自我測試", "--said", "這次可以先放行");
    const r9 = tryCommit("逃生口放行的修正", "src/free/x.js", "docs/CODE_INDEX.md", "docs/ENTROPY_LOG.md");
    T("唯一的逃生口：gate bypass 記一筆 ENTROPY（附原話），帶著那一筆的那一個 commit 放行", r.ok && r9.ok && /提交檢查放行/.test(read(proj, "docs/ENTROPY_LOG.md")) && /「這次可以先放行」/.test(read(proj, "docs/ENTROPY_LOG.md")), r.all + r9.all);
    write(proj, "src/free/y.js", "export const y = 2;\n");
    edit(proj, "docs/CODE_INDEX.md", (t) => t + "| src/free/y.js | hotfix 2 | 第二個修正 | y | — | — | low |\n");
    r = tryCommit("放行之後的下一個 commit", "src/free/y.js", "docs/CODE_INDEX.md");
    T("放行只有那一個 commit：下一個沒有工單的程式 commit 又被擋", !r.ok && /工單/.test(r.all), r.all);
    clean();
    write(proj, "tests/free/t.test.js", "process.exit(0);\n");
    r = tryCommit("沒有工單的測試", "tests/free/t.test.js");
    T("提交檢查 4：改了測試但找不到工單，被擋", !r.ok && /測試/.test(r.all) && /工單/.test(r.all), r.all);
    clean();
    edit(proj, "doc/skills/planner/人格.md", (t) => t + "\n多一行規矩\n");
    r = tryCommit("改人格沒升版", "doc/skills/planner/人格.md");
    T("提交檢查 5：改了技能（人格.md）沒升版，被擋", !r.ok && /版本/.test(r.all), r.all);
    r = kh(proj, "skill", "bump", "planner", "--to", "v1.1", "--note", "自我測試", "--window", "engineer-lead");
    T("技能只能由擁有它的窗口升版", !r.ok && /只有/.test(r.all), r.all);
    claim(proj, "planner");
    r = kh(proj, "skill", "bump", "planner", "--to", "v9.9", "--note", "自我測試", "--window", "planner");
    const r9b = tryCommit("規劃師技能升版", "doc/skills/planner/人格.md", "doc/skills/planner/SKILL.md", "doc/skills/README.md");
    T("kh skill bump 之後可以 commit；印的是「planner 自己要重新認領」", r.ok && r9b.ok && /planner 自己要重新認領/.test(r.out) && !/其他窗口下次開工會被要求重新認領/.test(r.out), r.all + r9b.all);
    edit(proj, "doc/skills/_shared/人格/00-執行紀律.md", (t) => t + "\n多一條\n");
    r = tryCommit("改共用人格沒升版", "doc/skills/_shared/人格/00-執行紀律.md");
    T("提交檢查 5：改了共用人格沒升版，被擋", !r.ok && /_shared\/人格/.test(r.all), r.all);
    claim(proj, "control-assistant");
    // 在專案裡跑時，複製來的版本表可能已經升過版：從現在的版本往上加一
    const sharedNow = /v(\d+)\.(\d+)/.exec(versionTableOf(read(proj, "doc/skills/README.md"))["_shared/人格"] || "v1.0");
    // _shared/人格/ 裡就算有一份標題帶版本號的 README.md，也不拿它當版本（只認 doc/skills/README.md 版本表那一列）
    const decoy = "# 共用人格說明 v5.0\n\n| 版本 | 日期 | 改了什麼 |\n|---|---|---|\n| v5.0 | 2026-01-01 | 不相干的檔 |\n";
    write(proj, "doc/skills/_shared/人格/README.md", decoy);
    r = kh(proj, "skill", "bump", "_shared/人格", "--to", `v${sharedNow[1]}.${+sharedNow[2] + 1}`, "--note", "自我測試", "--window", "control-assistant");
    const r9c = tryCommit("共用人格升版", "doc/skills/_shared/人格/00-執行紀律.md", "doc/skills/README.md");
    T(
      "kh skill bump _shared/人格 之後可以 commit；版本只認 README 版本表那一列（_shared/人格/README.md 沒被改、也沒被拿來比）；印「不影響任何窗口的認領、戴這幾個人格的窗口下次開工會讀到新版」",
      r.ok && r9c.ok && read(proj, "doc/skills/_shared/人格/README.md") === decoy && versionTableOf(read(proj, "doc/skills/README.md"))["_shared/人格"] === `v${sharedNow[1]}.${+sharedNow[2] + 1}` && /不影響任何窗口的認領/.test(r.out) && /戴這幾個人格的窗口下次開工會讀到新版/.test(r.out),
      r.all + r9c.all,
    );
    fs.rmSync(abs(proj, "doc/skills/_shared/人格/README.md"));
    write(proj, "docs/leak.md", "hook: https://discord.com/api/webhooks/123456789012345678/" + "a".repeat(40) + "\n");
    r = tryCommit("leak", "docs/leak.md");
    T("提交檢查 6：像金鑰的字，被擋", !r.ok && /金鑰/.test(r.all), r.all);
    clean();
    edit(proj, "kickoff.config.json", (t) => t.replace('"bigFileMB": 50', '"bigFileMB": 0.001'));
    write(proj, "docs/big.md", "大".repeat(3000));
    r = tryCommit("big", "docs/big.md");
    T("提交檢查 7：超過 bigFileMB 的檔，被擋", !r.ok && /MB/.test(r.all), r.all);
    clean();
    r = tryCommit("marker", ".kickoff-computer.json");
    T("提交檢查 8：電腦標記不能進倉庫，被擋", !r.ok && /不能進倉庫/.test(r.all), r.all);
    G(proj, "reset", "-q", "HEAD", "--", ".kickoff-computer.json");
    clean();
    edit(proj, "doc/data/todo/todo.json", (t) => t.replace("幫我做新增筆記的功能", "幫我做別的"));
    r = tryCommit("手改交辦", "doc/data/todo/todo.json");
    T("提交檢查 9：手改 todo.json（跟封條、交辦清單.md 對不上），被擋", !r.ok && /封條/.test(r.all), r.all);
    clean();
    edit(proj, "doc/data/test-evidence/WO-0001/evidence.json", (t) => t.replace('"expected": true', '"expected": false'));
    r = tryCommit("手改證據", "doc/data/test-evidence/WO-0001/evidence.json");
    T("提交檢查 9：手改 evidence.json，被擋", !r.ok && /evidence\.json/.test(r.all) && /封條/.test(r.all), r.all);
    clean();
    write(proj, "doc/data/test-evidence/WO-0001/人工檢查-截圖.txt", "截圖的替身\n");
    r = tryCommit("人工檢查的附件", "doc/data/test-evidence/WO-0001/人工檢查-截圖.txt");
    T("提交檢查 9：證據資料夾裡其他的檔（人工檢查的截圖）不管", r.ok, r.all);
    edit(proj, "PROGRAM_SPEC.md", (t) => t + "\n偷改規格\n");
    r = tryCommit("改規格", "PROGRAM_SPEC.md");
    T("提交檢查 10:PROGRAM_SPEC.md 改了但驗證紀錄對不上，被擋", !r.ok && /verify\.json/.test(r.all), r.all);
    clean();
    G(proj, "switch", "-q", "main");
    G(proj, "branch", "-q", "-D", "test/hooks");
    G(proj, "stash", "pop", "-q");
    claim(proj, ...ALL);
    // --- kh check：一次做出好幾種問題，各自要被抓到 ---
    write(proj, "docs/loops/STATE-001.md", "---\nid: STATE-001\nstatus: paused\n---\n");
    r = kh(proj, "check");
    T("恢復之後 kh check 全部通過", r.ok, r.out);
    fs.renameSync(abs(proj, "doc/skills/_shared/人格/03-規劃排程者.md"), abs(proj, "doc/skills/_shared/人格/03.bak"));
    edit(proj, "PROGRAM_SPEC.md", (t) => t + "\n改了沒驗\n");
    edit(proj, "doc/data/reviews/WO-0001/完成複查.md", (t) => t + "\n通過之後偷改\n");
    edit(proj, "doc/data/todo/交辦清單.md", (t) => t.replace("幫我做新增筆記的功能", "手改的"));
    edit(proj, "docs/DEV_METHOD.md", (t) => t.replace("P1。", "【待填】"));
    const evKeep = read(proj, "doc/data/test-evidence/WO-0001/evidence.json");
    write(proj, "doc/data/test-evidence/WO-0001/evidence.json", JSON.stringify(JSON.parse(evKeep).filter((e) => e.phase !== "dispatch"), null, 2));
    write(proj, "docs/sneak.md", "# 繞過檢查直接提交\n");
    G(proj, "add", "--", "docs/sneak.md");
    G(proj, "commit", "-q", "--no-verify", "-m", "偷偷直接提交在主線");
    r = kh(proj, "check");
    for (const [c, what] of [["C16", "少一個人格檔"], ["C17", "規格改了沒重新驗證"], ["C19", "完成複查的紀錄在通過之後被改"], ["C20", "找不到派工紀錄"], ["C21", "交辦清單.md 被手改"], ["C22", "通用開發法有【待填】"], ["C23", "主線上有不是合併也不是 kh 登記的 commit"]]) T(`${c}:${what},kh check 抓得到`, !r.ok && new RegExp(`✖ ${c} `).test(r.out), r.out);
    T("C11:evidence.json 被改過（封條對不上）也抓得到", /✖ C11 /.test(r.out), r.out);
    G(proj, "reset", "-q", "--hard", "HEAD~1");
    fs.renameSync(abs(proj, "doc/skills/_shared/人格/03.bak"), abs(proj, "doc/skills/_shared/人格/03-規劃排程者.md"));
    G(proj, "stash", "-q", "-u");
    G(proj, "stash", "drop", "-q");

    // ================= 10. 有遠端：推主線、別台電腦 =================
    H("10. 有遠端：推主線、別台電腦 catchup / submit、主電腦 inbox / receive");
    G(tmp, "init", "-q", "--bare", "-b", "main", remote);
    G(proj, "remote", "add", "origin", remote);
    r = kh(proj, "push", "--repo", "code", "--window", "control");
    T("推程式倉庫的主線沒有 --said：用法錯誤", r.code === 2, r.all);
    r = kh(proj, "push", "--repo", "code", "--said", "可以推", "--window", "control");
    T("主電腦推主線（kh push）", r.ok && G(proj, "ls-remote", "--heads", "origin").out.includes("refs/heads/main"), r.all);
    G(tmp, "clone", "-q", remote, away);
    r = kh(away, "computer", "setup", "--name", "Laptop", "--agent-memory");
    T("別台電腦設定", r.ok && /別台電腦/.test(r.out), r.all);
    claim(away, "control");
    r = kh(away, "catchup", "--window", "control");
    T("別台 catchup", r.ok, r.all);
    edit(away, "docs/DEV_LOG.md", (t) => t + "\n- 做到一半\n");
    r = kh(away, "catchup", "--window", "control");
    T("別台 catchup：有還沒 commit 的改動、遠端的主線沒有比這台新 → 不擋（印「不用拉」、算跑完），列出改動，改動照留", r.ok && /沒有比這台新的：不用拉/.test(r.out) && /docs\/DEV_LOG\.md/.test(r.out) && /做到一半/.test(read(away, "docs/DEV_LOG.md")), r.all);
    G(away, "checkout", "-q", "--", "docs/DEV_LOG.md");
    r = kh(away, "receive", "--branch", "work/x", "--said", "好", "--window", "control");
    T("別台電腦不能合併分支", !r.ok && /不是主電腦/.test(r.all), r.all);
    G(away, "commit", "-q", "--allow-empty", "--no-verify", "-m", "不該直接在主線 commit");
    r = G(away, "push", "origin", "main");
    T("推送檢查 1：別台電腦推主線，被擋", !r.ok && /不是主電腦/.test(r.all), r.all);
    G(away, "reset", "-q", "--hard", "HEAD~1");
    edit(away, "docs/DEV_LOG.md", (t) => t + "\n- 別台電腦補一行說明\n");
    const asub = (what) => kh(away, "submit", "--topic", "devlog-note", "--window", "control", "--said", "補一行就好", "--what", what, "--checks", "kh check 通過");
    r = asub("補一行說明");
    T("新設備沒寫「新設備：」不能送", !r.ok && /新設備/.test(r.all), r.all);
    r = asub("新設備:使用者的筆電;補一行說明");
    T("別台送分支（推上遠端；沒有 gh 就印 PR 說明）", r.ok && G(away, "ls-remote", "--heads", "origin").out.includes("devlog-note"), r.all);
    r = kh(proj, "inbox");
    T("主電腦 inbox 看得到遠端的分支、標成新設備", r.ok && /新設備/.test(r.out) && /Laptop/.test(r.out) && /遠端/.test(r.out), r.all);
    const br2 = (r.out.match(/selftest-proj-control\/devlog-note[a-z0-9-]*/) || [""])[0];
    r = kh(proj, "receive", "--branch", br2, "--said", "可以合", "--window", "control");
    T("沒登記的設備不能收", !r.ok && /設備表/.test(r.all), r.all);
    r = kh(proj, "device", "add", "--name", "Laptop", "--said", "對,那台是我的筆電", "--window", "control");
    T("登記設備", r.ok, r.all);
    r = kh(proj, "receive", "--branch", br2, "--said", "可以合", "--push", "--window", "control");
    T("總控上一次合併之後交接沒更新（這條分支也沒帶總控的交接）：kh receive 擋「先更新總控的交接」", !r.ok && /先更新總控的交接/.test(r.all) && /交接\.md 沒有更新過/.test(r.all), r.all);
    touchHandoff(proj, "control");
    r = kh(proj, "receive", "--branch", br2, "--said", "可以合", "--push", "--window", "control");
    T("收分支：合併 + 檢查 + 推 + 刪遠端分支", r.ok && !G(proj, "ls-remote", "--heads", "origin").out.includes("devlog-note"), r.all);
    G(proj, "checkout", "-q", "--", "doc/skills/control/交接.md");
    edit(away, "docs/DEV_LOG.md", (t) => t + "\n- 做到一半\n");
    r = kh(away, "catchup", "--window", "control");
    T("別台 catchup：遠端的主線有新的、這台有還沒 commit 的改動 → 擋，工作資料夾不動，下一步講「工單做到一半」要問使用者", !r.ok && /遠端的 main 有新的東西/.test(r.all) && /工單做到一半/.test(r.all) && /做到一半/.test(read(away, "docs/DEV_LOG.md")), r.all);
    G(away, "checkout", "-q", "--", "docs/DEV_LOG.md");
    r = kh(away, "catchup", "--window", "control");
    T("別台 catchup：拉到合併後的主線，列出主線合了什麼", r.ok && G(away, "branch", "--show-current").out.trim() === "main" && /收分支/.test(r.out) && /別台電腦補一行說明/.test(read(away, "docs/DEV_LOG.md")), r.all);
    // --- 交辦在別台電腦---
    claim(away, "control", "planner");
    {
      const todoKeep = has(away, "doc/data/todo/todo.json") ? read(away, "doc/data/todo/todo.json") : "";
      const a = kh(away, "todo", "add", "--text", "這台的使用者交代:先做匯出", "--window", "control");
      const b = kh(away, "todo", "set", "T-0001", "--as", "answered", "--window", "control");
      const c = kh(away, "todo", "done", "T-0001", "--note", "x", "--window", "control");
      T("別台電腦不記交辦：todo add / set / done 都被擋，並說寫進 kh submit 的 --todo，由主電腦的總控合併時登記", [a, b, c].every((x) => !x.ok && /別台電腦不記交辦/.test(x.all) && /--todo/.test(x.all)), [a, b, c].map((x) => x.all).join("\n"));
      r = kh(away, "log-prompt", "這台的使用者說:先做匯出", "--window", "control");
      T("別台電腦的對話紀錄照記，編號帶電腦名（CONV-laptop-001，合併時不會跟主電腦撞號）；不會變成交辦", r.ok && /CONV-laptop-001/.test(r.out) && read(away, "docs/CONVERSATION_LOG.md").includes("— CONV-laptop-001(control @ Laptop)") && (has(away, "doc/data/todo/todo.json") ? read(away, "doc/data/todo/todo.json") : "") === todoKeep, r.all);
      r = kh(away, "dispatch", "--task", "整理匯出的需求", "--to", "planner", "--window", "control");
      T("別台電腦的 dispatch --task：不要求 --todo、不改交辦清單", r.ok && /【派工】整理匯出的需求/.test(r.out) && (has(away, "doc/data/todo/todo.json") ? read(away, "doc/data/todo/todo.json") : "") === todoKeep, r.all);
      const on = kh(away, "order", "new", "--title", "匯出", "--feature", "004-export", "--window", "planner");
      const nid = (on.out.match(/WO-\d{4}/) || [""])[0];
      touchHandoff(away, "planner", "control");
      r = kh(away, "submit", "--topic", "new-order", "--window", "control,planner", "--said", "送吧", "--what", "別台開的新工單", "--checks", "kh check 通過", "--todo", "使用者在這台交代:先做匯出");
      T("別台電腦送分支：對話紀錄跟著分支走，PR 說明的「還沒做完的」帶使用者在這台交代的事", on.ok && r.ok && /使用者在這台交代[:：]先做匯出/.test(r.all), on.all + r.all);
      const ib = kh(proj, "inbox");
      const br3 = (ib.out.match(/selftest-proj-[a-z-]+\/new-order[a-z0-9-]*/) || [""])[0];
      r = kh(proj, "receive", "--branch", br3, "--said", "可以合", "--window", "control");
      T(`主電腦合併後：分支帶來的新工單（${nid}）對不上交辦清單，印提醒要總控補登記（kh todo add + kh todo set … --as order）`, r.ok && new RegExp(`${nid}[^\\n]*對不上主線交辦清單`).test(r.out) && /kh todo add/.test(r.out) && /--as order --order/.test(r.out), r.all);
      r = kh(proj, "log-prompt", "主電腦收到的一句話", "--window", "engineer-lead");
      const convIds = (read(proj, "docs/CONVERSATION_LOG.md").match(/— CONV-[A-Za-z0-9-]+/g) || []).map((s) => s.slice(2));
      T("合併之後主電腦的對話紀錄：別台的 CONV-laptop-001 進來了，主電腦接著用自己的號碼，沒有重複", r.ok && convIds.includes("CONV-laptop-001") && new Set(convIds).size === convIds.length, convIds.join("、"));
    }
    G(proj, "push", "-q", "origin", "main", "--force");
    r = (() => {
      G(proj, "commit", "-q", "--allow-empty", "--no-verify", "-m", "紀錄:測試用");
      G(proj, "push", "-q", "origin", "main");
      G(proj, "reset", "-q", "--hard", "HEAD~1");
      G(proj, "commit", "-q", "--allow-empty", "--no-verify", "-m", "紀錄:分岔");
      return G(proj, "push", "origin", "main", "--force");
    })();
    T("推送檢查 3：強制推送主線，被擋", !r.ok && /強制推送/.test(r.all), r.all);
    r = G(proj, "push", "origin", ":main");
    T("推送檢查 2：刪除遠端的主線，被擋", !r.ok && /刪除/.test(r.all), r.all);

    // ================= 11. nested-repo、擴充角色、雲端大檔案 =================
    H("11. nested-repo（doc/ 是另一個倉庫）、擴充角色、雲端大檔案");
    mk(proj2, "巢狀測試", "selftest-nested", "nested-repo");
    G(tmp, "init", "-q", "-b", "main", proj2);
    G(tmp, "init", "-q", "-b", "main", path.join(proj2, "doc"));
    r = kh(proj2, "init");
    T("nested-repo:init（程式倉庫忽略 doc/）", r.ok && /^doc\/$/m.test(read(proj2, ".gitignore")), r.all);
    r = kh(proj2, "computer", "setup", "--name", "Main-PC", "--main", "--said", "這台設成主電腦", "--agent-memory");
    T("nested-repo：設備綁定，兩個倉庫都裝了檢查", r.ok && has(proj2, ".git/hooks/pre-push") && has(proj2, "doc/.git/hooks/pre-push"), r.all);
    r = quickPlan(proj2);
    T("nested-repo：規格（精簡驗證）、迴圈判定、開工前質問", r.ok, r.all);
    r = kh(proj2, "check");
    T("nested-repo:kh check 全部通過", r.ok, r.out);
    G(proj2, "add", "-A");
    const c1 = G(proj2, "commit", "-q", "-m", "kickoff: 程式倉庫");
    write(proj2, "doc/data/todo/README.md", "# 交辦清單\n\n> 自我測試:這個資料夾的說明。\n");
    G(path.join(proj2, "doc"), "add", "-A");
    const c2 = G(path.join(proj2, "doc"), "commit", "-q", "-m", "kickoff: 筆記倉庫");
    T("nested-repo：兩個倉庫各自 commit（筆記倉庫的提交檢查找得到腳本）", c1.ok && c2.ok && !G(proj2, "ls-files").out.includes("doc/skills"), c1.all + c2.all);
    T("提交檢查：doc/data/todo/README.md 可以進 commit；還沒有 todo.json（第一次 commit）時不對封條", c2.ok && !has(proj2, "doc/data/todo/todo.json") && G(path.join(proj2, "doc"), "ls-files", "--", "data/todo/README.md").out.trim() === "data/todo/README.md", c2.all);
    r = kh(proj2, "baseline", "--tag", "baseline-v1", "--said", "可以,定位");
    T("nested-repo：版本定位，兩個倉庫都有標籤", r.ok && G(proj2, "tag", "--list").out.includes("baseline-v1") && G(path.join(proj2, "doc"), "tag", "--list").out.includes("baseline-v1"), r.all);
    edit(proj2, "doc/skills/planner/SKILL.md", (t) => t.replace("## 0.", "(多一行)\n\n## 0."));
    G(path.join(proj2, "doc"), "switch", "-q", "-c", "test/skill");
    G(path.join(proj2, "doc"), "add", "-A");
    r = G(path.join(proj2, "doc"), "commit", "-q", "-m", "改技能沒升版");
    T("nested-repo：筆記倉庫改技能沒升版也會被擋", !r.ok && /版本/.test(r.all), r.all);
    G(path.join(proj2, "doc"), "reset", "-q", "--hard");
    G(path.join(proj2, "doc"), "switch", "-q", "main");
    claim(proj2, "control");
    // --- nested-repo、沒有遠端：submit → receive ---
    {
      const notesDir = path.join(proj2, "doc");
      edit(proj2, "docs/DEV_LOG.md", (t) => t + "\n- 巢狀送分支的測試(程式倉庫)\n");
      touchHandoff(proj2, "control");
      edit(proj2, "doc/skills/control/交接.md", (t) => t + "\n- 巢狀送分支的測試(筆記倉庫)\n");
      r = kh(proj2, "submit", "--topic", "nested-note", "--window", "control", "--said", "送吧", "--what", "巢狀送分支", "--checks", "kh check 通過");
      const brN = (r.out.match(/selftest-nested-control\/nested-note[a-z0-9-]*/) || [""])[0];
      const prPath = `data/outputs/control/pr/${brN}.md`;
      const prNotes = G(notesDir, "show", `${brN}:${prPath}`);
      T(
        "nested-repo 沒有遠端：兩個倉庫開同名分支；PR 說明進筆記倉庫那一條（它在 doc/ 底下，屬於筆記倉庫），兩個倉庫的說明合在一份；程式倉庫的 commit 不帶它",
        r.ok && !!brN && G(proj2, "show", `${brN}:docs/DEV_LOG.md`).out.includes("巢狀送分支的測試") && prNotes.ok && /程式倉庫/.test(prNotes.out) && /筆記倉庫/.test(prNotes.out) && !/^doc\//m.test(G(proj2, "ls-tree", "-r", "--name-only", brN).out) && G(proj2, "branch", "--show-current").out.trim() === "main" && G(notesDir, "branch", "--show-current").out.trim() === "main",
        r.all + prNotes.all,
      );
      r = kh(proj2, "receive", "--branch", brN, "--said", "可以合", "--window", "control");
      T(
        "nested-repo 沒有遠端：receive 兩個倉庫都合進主線、檢查通過、刪掉兩邊的分支",
        r.ok && read(proj2, "docs/DEV_LOG.md").includes("巢狀送分支的測試") && read(proj2, "doc/skills/control/交接.md").includes("巢狀送分支的測試") && has(proj2, `doc/${prPath}`) && G(proj2, "branch", "--list", "selftest-nested-*").out.trim() === "" && G(notesDir, "branch", "--list", "selftest-nested-*").out.trim() === "",
        r.all,
      );
    }
    r = kh(proj2, "window", "add", "--id", "writer", "--name", "寫文章", "--roles", "領域專責", "--edit", "content/**", "--window", "planner");
    T("新增擴充角色只有總控可以", !r.ok && /只有/.test(r.all), r.all);
    r = kh(proj2, "window", "add", "--id", "writer", "--name", "寫文章", "--roles", "領域專責", "--edit", "content/**", "--window", "control");
    T("新增擴充角色（從範本產生四個檔）；提醒裡兩種記號（<!-- 填：… --> 和「【待填】」）都講", r.ok && ["SKILL.md", "人格.md", "交接.md", "記憶.md"].every((f) => has(proj2, `doc/skills/writer/${f}`)) && /<!-- 填[:：]… -->/.test(r.out) && /「【待填】」/.test(r.out), r.all);
    r = kh(proj2, "check");
    T("擴充角色的技能還沒補完：kh check 會擋（C08）", !r.ok && /C08/.test(r.out), r.out);
    T("擴充角色的 SKILL.md、交接.md 寫在字裡的「【待填】」：C08 也報（_template-role 本身不算；註解裡的由 <!-- 填：… --> 那一項抓）", /writer:SKILL\.md 還有 \d+ 個「【待填】」/.test(r.out) && /writer[:：]交接\.md 還有 \d+ 個「【待填】」/.test(r.out) && !/_template-role/.test(r.out), r.out);
    r = kh(proj2, "window", "claim", "writer", "--window", "writer");
    T("擴充角色的開工簡報：關係讀它 人格.md 的 §5", r.ok && /擴充角色/.test(r.out), r.out);
    edit(proj2, "kickoff.config.json", (t) => {
      const j = JSON.parse(t);
      j.optional.cloud.enabled = true;
      return JSON.stringify(j, null, 2) + "\n";
    });
    fs.mkdirSync(path.join(tmp, "cloud"));
    kh(proj2, "cloud", "setup", "--folder", path.join(tmp, "cloud"));
    write(proj2, "doc/data/outputs/control/big.bin", "大檔案的內容");
    r = kh(proj2, "cloud", "push", "doc/data/outputs/control/big.bin");
    T("雲端：上傳 + 寫索引 + 寫 .gitignore", r.ok && exists(path.join(tmp, "cloud", "data", "outputs", "control", "big.bin")) && /big\.bin/.test(read(proj2, "doc/_大檔案索引.md")), r.all);
    fs.rmSync(abs(proj2, "doc/data/outputs/control/big.bin"));
    r = kh(proj2, "cloud", "pull");
    T("雲端：這台沒有的會下載回來", r.ok && has(proj2, "doc/data/outputs/control/big.bin"), r.all);
    write(proj2, "kickoff.config.json", "{ 壞掉的 json");
    write(proj2, "docs/x.md", "# x\n");
    G(proj2, "switch", "-q", "-c", "test/broken");
    G(proj2, "add", "--", "docs/x.md");
    r = G(proj2, "commit", "-q", "-m", "設定檔壞掉時的提交");
    T("設定檔壞了：提交檢查擋下來，並說怎麼修", !r.ok && /kickoff\.config\.json/.test(r.all), r.all);

    // ================= 12. new-project.mjs（只有在技能資料夾裡跑的時候才有） =================
    const np = path.resolve(kitRoot, "..", "scripts", "new-project.mjs");
    if (exists(np)) {
      H("12. scripts/new-project.mjs --base");
      const dst = path.join(tmp, "新 專案");
      r = run(process.execPath, [np, "--path", dst, "--name", "新專案", "--slug", "new-proj", "--base", "node+web"], { env: envOf(dst) });
      const cj = exists(path.join(dst, "kickoff.config.json")) ? JSON.parse(fs.readFileSync(path.join(dst, "kickoff.config.json"), "utf8")) : {};
      T("new-project：複製開工包、填好專案名稱；base/ 資料夾本身不進專案；基底還沒有就說一聲並繼續", r.ok && cj.project?.slug === "new-proj" && cj.schema === 2 && !exists(path.join(dst, "base")) && exists(path.join(dst, "tools", "kickoff", "kh.mjs")) && (exists(path.join(kitRoot, "base", "node")) || /這套基底還沒有[:：]node/.test(r.out)), r.out + r.err);
      if (exists(path.join(kitRoot, "base", "node+web"))) {
        const same = (rel) => exists(path.join(dst, rel)) && fs.readFileSync(path.join(dst, rel), "utf8") === fs.readFileSync(path.join(kitRoot, "base", "node+web", rel), "utf8");
        const pkg = exists(path.join(dst, "package.json")) ? fs.readFileSync(path.join(dst, "package.json"), "utf8") : "";
        T(
          "new-project --base node+web：合併版的 docs/DEV_METHOD.md 疊上去、package.json 用合併版而且專案名換掉；checks 照基底填好（build 留空）；沒有撞檔提醒",
          same("docs/DEV_METHOD.md") && /"name": "new-proj"/.test(pkg) && !/\{\{PROJECT_/.test(pkg) && /static-check/.test(pkg) && cj.checks?.test === "node --test" && cj.checks?.lint === "node tests/lint.mjs && node tests/web/static-check.mjs" && cj.checks?.build === "" && !/兩套基底都有/.test(r.out),
          r.out + "\n" + JSON.stringify(cj.checks) + "\n" + pkg.slice(0, 200),
        );
        G(tmp, "init", "-q", "-b", "main", dst);
        const ri = kh(dst, "init");
        const rc = kh(dst, "check");
        T("new-project --base node+web 之後：kh init、kh check 通過", ri.ok && rc.ok, ri.all + rc.out);
        const rk = kh(dst, "selftest", "--kit");
        T("在專案裡跑 kh selftest --kit：說清楚它是給技能資料夾用的、在專案裡用 kh check，結束代碼 0，不印缺檔", rk.code === 0 && /給技能資料夾/.test(rk.out) && /kh check/.test(rk.out) && !/還缺/.test(rk.out), rk.all);
      }
      for (const [b, lint] of [["node", "node tests/lint.mjs"], ["web", "node tests/lint.mjs && node tests/web/static-check.mjs"]]) {
        if (!exists(path.join(kitRoot, "base", b))) continue;
        const d2 = path.join(tmp, `新專案-${b}`);
        const rb = run(process.execPath, [np, "--path", d2, "--name", "新專案", "--slug", "new-proj", "--base", b], { env: envOf(d2) });
        const c2j = exists(path.join(d2, "kickoff.config.json")) ? JSON.parse(fs.readFileSync(path.join(d2, "kickoff.config.json"), "utf8")) : {};
        const ds = exists(path.join(d2, "docs", "DESIGN_SYSTEM.md")) ? fs.readFileSync(path.join(d2, "docs", "DESIGN_SYSTEM.md"), "utf8") : null;
        const kitDs = b === "node" ? fs.readFileSync(path.join(kitRoot, "docs", "DESIGN_SYSTEM.md"), "utf8") : fs.readFileSync(path.join(kitRoot, "base", "web", "docs", "DESIGN_SYSTEM.md"), "utf8");
        T(`new-project --base ${b}:checks 照基底填好（test = node --test、lint = ${lint}、build 留空）；docs/DESIGN_SYSTEM.md 用${b === "node" ? "開工包的骨架" : "基底填好的版本"}`, rb.ok && c2j.checks?.test === "node --test" && c2j.checks?.lint === lint && c2j.checks?.build === "" && ds === kitDs && !/兩套基底都有/.test(rb.out), rb.out + rb.err + JSON.stringify(c2j.checks));
      }
      r = run(process.execPath, [np, "--path", dst, "--name", "新專案", "--slug", "new-proj", "--base", "rust"], { env: envOf(dst) });
      T("new-project:--base 只收 node / web / node+web / none", r.code === 2, r.out + r.err);
    } else skipped.push("第 12 段「scripts/new-project.mjs --base」：這裡是複製出來的專案，沒有技能資料夾的 scripts/ 和 base/（那一段只在技能資料夾裡跑）");

    // ================= 14. ：派工紀錄、建議層級、開工前質問、記使用者的回答=================
    H("14. 派工紀錄、建議層級、開工前質問接同一份、記使用者的回答");
    {
      const projK = path.join(tmp, "projK");
      mk(projK, "派工質問測試", "selftest-k3");
      G(tmp, "init", "-q", "-b", "main", projK);
      kh(projK, "init");
      const setCfg = (fn) =>
        edit(projK, "kickoff.config.json", (t) => {
          const j = JSON.parse(t);
          fn(j);
          return JSON.stringify(j, null, 2) + "\n";
        });
      // 這一段只測派工、層級、質問、記回答：規格、迴圈、工單質問三道門檻先關掉，才能很快把工單送到 approved
      setCfg((j) => {
        Object.assign(j.rules, { specGate: false, loopGate: false, pmGate: false });
        j.windows.find((w) => w.id === "planner").tier = "strong";
        // 開工包的設定檔現在每個窗口都有 tier：拿掉總控的，才測得到「沒有這個欄位就不印」
        delete j.windows.find((w) => w.id === "control").tier;
      });
      const tjson = () => JSON.parse(read(projK, "doc/data/todo/todo.json"));
      const NONE = /【派給你還沒回報的】[^\n]*\n- 沒有/;
      // --- 派工紀錄 ---
      kh(projK, "todo", "add", "--text", "幫我做匯出", "--window", "control");
      kh(projK, "order", "new", "--title", "匯出", "--feature", "001-x", "--spec-refs", "FR-001", "--src", "src/x/**", "--tests", "tests/x/**", "--window", "planner");
      fillOrder(projK, "WO-0001", { said: "幫我做匯出", ac: "呼叫 exp() 會回陣列", testRow: "| AC-1 | tests/x/exp.test.js | 會回陣列 | 是陣列 |" });
      feature(projK, "001-x");
      const kp = kh(projK, "order", "set", "WO-0001", "--status", "proposed", "--window", "planner");
      kh(projK, "todo", "set", "T-0001", "--as", "order", "--order", "WO-0001", "--window", "control");
      r = kh(projK, "dispatch", "--task", "整理匯出的欄位清單", "--to", "planner", "--todo", "T-0001", "--window", "control");
      const k1a = kh(projK, "window", "claim", "planner", "--window", "planner");
      const t1 = tjson().items[0];
      T(
        "已開單的交辦再派工 → 分類不改、記一筆派工紀錄（派工文字全文）；對方簡報【派給你還沒回報的】看得到全文；下一步說核對後記已收到（D-0001）、已開單的不用 kh todo done",
        kp.ok && r.ok && t1.status === "已開單" && t1.dispatches?.length === 1 && t1.dispatches[0].status === "open" && /【派工】整理匯出的欄位清單/.test(t1.dispatches[0].text) && /核對後記已收到：kh dispatch --received D-0001 --from planner --window control[(（]這筆交辦已開單，工單全部 done 會自動結案，不用 kh todo done[)）]/.test(r.out) && k1a.ok && /T-0001\s+派工紀錄 D-0001/.test(k1a.out) && /【派工】整理匯出的欄位清單/.test(k1a.out.split("【派給你還沒回報的】")[1] || ""),
        kp.all + r.all + k1a.out,
      );
      r = kh(projK, "dispatch", "--task", "照欄位清單寫匯出程式的草稿", "--to", "engineer-lead", "--todo", "T-0001", "--tier", "mid", "--window", "control");
      const k1b = kh(projK, "window", "claim", "planner", "--window", "planner");
      const k1c = kh(projK, "window", "claim", "engineer-lead", "--window", "engineer-lead");
      const ds = tjson().items[0].dispatches || [];
      // 派給別的窗口不會關掉 A 的那一筆（原本是「A 的那筆關掉、A 的簡報不再列」）
      T(
        "同一筆交辦先派 A 再派 B → A 的那筆照舊開著（A 的簡報還看得到）、B 的簡報看得到；派工單提醒 A 那一筆還開著；帶 --tier → 派工單和對方簡報都印「建議層級：中階」",
        r.ok && ds.length === 2 && ds[0].status === "open" && ds[1].status === "open" && ds[1].tier === "mid" && !/被這一次取代/.test(r.out) && /同一筆交辦派給別的窗口、還開著的派工[(（]照舊開著，不會因為這一次而關掉[)）][:：]planner[(（]D-0001[)）]/.test(r.out) && /建議層級[:：]中階/.test(r.out) && !NONE.test(k1b.out) && /T-0001\s+派工紀錄 D-0001/.test(k1b.out) && /派工紀錄 D-0002[^\n]*建議層級[:：]中階/.test(k1c.out) && /照欄位清單寫匯出程式的草稿/.test(k1c.out),
        r.all + k1b.out + k1c.out,
      );
      r = kh(projK, "todo", "list");
      const k1ctl = kh(projK, "window", "claim", "control", "--window", "control");
      const ctlOut = (k1ctl.out.split("【派出去還沒核對的】")[1] || "").split("【")[0];
      T(
        "kh todo list 看得到每筆交辦開著的派工是派給誰（兩筆都在）；總控的開工簡報【派出去還沒核對的】列出兩筆和怎麼關",
        r.ok && /T-0001[^\n]*派工開著[:：]planner[(（]D-0001[^\n]*engineer-lead[(（]D-0002/.test(r.out) && /^2 筆/.test(ctlOut) && /D-0001[^\n]*派給 planner[(（]交辦 T-0001[)）]/.test(ctlOut) && /D-0002[^\n]*派給 engineer-lead/.test(ctlOut) && /kh dispatch --received T-NNNN --from <派給的窗口> --window control/.test(ctlOut),
        r.out + "\n---\n" + ctlOut,
      );
      const k1d = kh(projK, "dispatch", "--received", "T-0001", "--from", "engineer-lead", "--window", "control");
      const k1e = kh(projK, "window", "claim", "engineer-lead", "--window", "engineer-lead");
      const k1f = kh(projK, "dispatch", "--received", "T-0001", "--from", "engineer-lead", "--window", "control");
      const k1e2 = kh(projK, "window", "claim", "planner", "--window", "planner");
      T("--received --from B 之後 → B 的那一筆關掉、B 的簡報不再列；A 的還開著（A 的簡報還列）；再收一次 B → 擋（沒有開著的派工紀錄）", k1d.ok && tjson().items[0].dispatches[1].status === "closed" && tjson().items[0].dispatches[0].status === "open" && NONE.test(k1e.out) && !NONE.test(k1e2.out) && !k1f.ok && /沒有派給/.test(k1f.all), k1d.all + k1e.out + k1f.all + k1e2.out);
      const k1d2 = kh(projK, "dispatch", "--received", "T-0001", "--from", "planner", "--window", "control");
      const k1e3 = kh(projK, "window", "claim", "planner", "--window", "planner");
      const k1ctl2 = kh(projK, "window", "claim", "control", "--window", "control");
      T("--received --from A 之後 → A 的那一筆才關掉、A 的簡報才不再列；總控的【派出去還沒核對的】變成 0 筆", k1d2.ok && tjson().items[0].dispatches[0].status === "closed" && NONE.test(k1e3.out) && /【派出去還沒核對的】0 筆[^\n]*\n- 沒有。/.test(k1ctl2.out), k1d2.all + k1e3.out + k1ctl2.out.slice(-1500));
      setCfg((j) => (j.rules.todoGate = false));
      r = kh(projK, "dispatch", "--task", "量一下首頁的載入時間", "--to", "frontend-engineer", "--window", "control");
      const k1g = kh(projK, "window", "claim", "frontend-engineer", "--window", "frontend-engineer");
      const unt = tjson().untied || [];
      const k1h = kh(projK, "dispatch", "--received", unt[0]?.id || "D-9999", "--from", "frontend-engineer", "--window", "control");
      const k1i = kh(projK, "window", "claim", "frontend-engineer", "--window", "frontend-engineer");
      T(
        "沒帶 --todo 的派工也記一筆、對方簡報看得到（標「沒有對應的交辦」）、交辦清單.md 多一節；用 --received D-NNNN 關掉",
        r.ok && unt.length === 1 && /（沒有對應的交辦）\s+派工紀錄 D-0003/.test(k1g.out) && /量一下首頁的載入時間/.test(k1g.out) && k1h.ok && NONE.test(k1i.out) && /## 沒有對應交辦的派工/.test(read(projK, "doc/data/todo/交辦清單.md")),
        r.all + k1g.out + k1h.all,
      );
      setCfg((j) => (j.rules.todoGate = true));
      kh(projK, "todo", "add", "--text", "幫我查一下字型授權", "--window", "control");
      kh(projK, "dispatch", "--task", "查字型授權", "--to", "frontend-engineer", "--todo", "T-0002", "--window", "control");
      r = kh(projK, "todo", "done", "T-0002", "--note", "看了回報和授權頁", "--window", "control");
      const k1j = kh(projK, "window", "claim", "frontend-engineer", "--window", "frontend-engineer");
      T("交辦結案 → 還開著的派工紀錄一起關掉，簡報不再列", r.ok && tjson().items[1].dispatches[0].status === "closed" && NONE.test(k1j.out), r.all + k1j.out);
      {
        // 同一筆交辦派給同一個窗口兩次 → 原本「第一筆被第二次取代（關掉）、簡報只列第二筆」，
        // 現在兩筆都開著、簡報兩筆都列；派工單提醒第一筆還開著、要取代就帶 --replaces
        kh(projK, "todo", "add", "--text", "幫我整理一下圖示", "--window", "control");
        const m1a = kh(projK, "dispatch", "--task", "整理圖示（第一次）", "--to", "frontend-engineer", "--todo", "T-0003", "--window", "control");
        const m1b = kh(projK, "dispatch", "--task", "整理圖示（改過的說明）", "--to", "frontend-engineer", "--todo", "T-0003", "--window", "control");
        const m1c = kh(projK, "window", "claim", "frontend-engineer", "--window", "frontend-engineer");
        const d3 = tjson().items[2].dispatches || [];
        const pend = (m1c.out.split("【派給你還沒回報的】")[1] || "").split("【你的記憶】")[0];
        T(
          "同一筆交辦派給同一個窗口兩次 → 兩筆都開著（不自動取代）、簡報兩筆都列；派工單印「之前派給 …、還開著的派工（照舊開著，這一次沒有取代它）」",
          m1a.ok && m1b.ok && d3.length === 2 && d3[0].status === "open" && d3[1].status === "open" && new RegExp(`同一筆交辦之前派給 frontend-engineer、還開著的派工[(（]照舊開著，這一次沒有取代它[)）][:：]${d3[0].id}`).test(m1b.out) && /--replaces D-NNNN/.test(m1b.out) && !/被這一次取代/.test(m1b.out) && /整理圖示[(（]改過的說明[)）]/.test(pend) && /整理圖示[(（]第一次[)）]/.test(pend),
          m1b.all + pend.slice(0, 800),
        );
        // 開著兩筆時 kh todo done 會擋，先逐筆記已收到再結案（原本直接 todo done 一起關）
        for (const d of d3) kh(projK, "dispatch", "--received", d.id, "--from", "frontend-engineer", "--window", "control");
        kh(projK, "todo", "done", "T-0003", "--note", "看了回報", "--window", "control");
      }
      r = kh(projK, "check");
      T("todo.json 多了派工紀錄（和沒有對應交辦的那一節）之後，封條和 交辦清單.md 照樣對得上（C21 不報）", !/✖ C21 /.test(r.out), r.out);
      // --- 建議層級 ---
      const k2a = kh(projK, "window", "claim", "planner", "--window", "planner");
      const k2b = kh(projK, "window", "claim", "control", "--window", "control");
      T("開工簡報【你是誰】印設定檔的建議層級（planner 設了 strong → 「最強」）；沒有 tier 欄位的窗口不印這一行", /這個角色建議的層級[:：]最強/.test(k2a.out) && !/這個角色建議的層級/.test(k2b.out), k2a.out.slice(0, 800) + k2b.out.slice(0, 800));
      r = kh(projK, "dispatch", "--task", "開工前質問", "--to", "product-manager", "--todo", "T-0001", "--tier", "light", "--window", "control");
      T("--tier light 派給產品經理（質問 / 複查）→ 擋，說改用哪一級；交辦沒有多一筆派工紀錄", !r.ok && /--tier light 不能派給/.test(r.all) && /--tier mid/.test(r.all) && tjson().items[0].dispatches.length === 2, r.all);
      // WO-0001 是 proposed、pmGate 關著：工單質問沒過也能批准（這樣才測得到「工單質問沒過就派輕量」）
      approveRow(projK, 1, "WO-0001 docs/features/001-x 匯出", "可以,照這樣做");
      const k2c = kh(projK, "dispatch", "WO-0001", "--to", "product-manager", "--tier", "light", "--window", "control");
      const k2d = kh(projK, "order", "set", "WO-0001", "--status", "approved", "--approved", "APPROVED-001", "--said", "可以,照這樣做", "--window", "control");
      const k2e = kh(projK, "dispatch", "WO-0001", "--to", "engineer-support", "--tier", "light", "--window", "control");
      T("工單質問 --tier light → 擋；工單質問沒過就 --tier light 派寫紅 → 擋（說要工單質問已經通過）", !k2c.ok && /不能用在「工單質問」/.test(k2c.all) && k2d.ok && !k2e.ok && /工單質問已經通過/.test(k2e.all), k2c.all + k2d.all + k2e.all);
      const k2f = kh(projK, "dispatch", "WO-0001", "--to", "engineer-support", "--window", "control");
      const evK = JSON.parse(read(projK, "doc/data/test-evidence/WO-0001/evidence.json")).filter((e) => e.phase === "dispatch");
      const k2g = kh(projK, "window", "claim", "engineer-support", "--window", "engineer-support");
      T("沒帶 --tier → 派工單和簡報都不印建議層級、證據沒有 tier", k2f.ok && !/建議層級/.test(k2f.out) && evK.length === 1 && !("tier" in evK[0]) && /已經派給你還沒做[:：]先寫會失敗的測試[(（]紅[)）]\s*\n/.test(k2g.out), k2f.all + k2g.out);
      // --- 開工前質問接同一份 ---
      const pq = "doc/data/reviews/plan/PLAN-001/質問紀錄.md";
      const plast = () => {
        const l = JSON.parse(read(projK, "doc/data/reviews/plan/PLAN-001/review.json")).filter((e) => e.phase === "review-plan");
        return l[l.length - 1] || {};
      };
      const sub = (...extra) => khr(projK, "review", "submit", "plan", "--kind", "plan", "--result", "pass", "--independence", "window", ...extra, "--window", "product-manager");
      r = kh(projK, "review", "start", "plan", "--kind", "plan", "--window", "product-manager");
      fillQuestion(projK, pq);
      // 根目錄沒有規格、也沒帶 --spec-file → 交 pass 擋（這一輪沒有審任何檔）；交 changes 不擋（下面另外測）
      const k3a0 = sub();
      T(
        "根目錄沒有 PROGRAM_SPEC.md、也沒帶 --spec-file 就交 pass → 擋，訊息說這一輪沒有可以審的規格、要用 --spec-file 指出審的是哪一個檔；沒有記這一輪",
        k3a0.code === 1 && /這一輪沒有可以審的規格：根目錄沒有 PROGRAM_SPEC\.md，也沒有用 --spec-file 指出審的是哪一個檔/.test(k3a0.all) && (!has(projK, "doc/data/reviews/plan/PLAN-001/review.json") || JSON.parse(read(projK, "doc/data/reviews/plan/PLAN-001/review.json")).filter((e) => e.phase === "review-plan").length === 0),
        k3a0.all,
      );
      // 第一輪帶 --spec-file（根目錄沒有規格時一定要指出審的是哪一個檔）
      write(projK, "doc/data/specs/PROGRAM_SPEC.draft.md", "# 候選規格\n\n第一版的候選。\n");
      const k3a = sub("--spec-file", "doc/data/specs/PROGRAM_SPEC.draft.md");
      T(
        "根目錄還沒有規格時帶 --spec-file 審草稿交 pass → matchesPublished false、specHash 是空字串；印「發布之後同一份 PLAN 再交一輪」；開工階段印「不檢查派工紀錄」的提醒",
        r.ok && k3a.ok && !has(projK, "PROGRAM_SPEC.md") && plast().matchesPublished === false && plast().specHash === "" && plast().reviewedFile === "doc/data/specs/PROGRAM_SPEC.draft.md" && /這一輪審的不是根目錄發布的那一份/.test(k3a.out) && /kh review submit PLAN-001 --kind plan/.test(k3a.out) && /開工階段不檢查派工紀錄；正式運作後沒有總控的派工不能交/.test(k3a.out) && !/給使用者確認[(（]記 APPROVED-001[)）]/.test(k3a.out),
        r.all + k3a.all,
      );
      const k3b = kh(projK, "review", "start", "plan", "--kind", "plan", "--window", "product-manager");
      const k3c = kh(projK, "review", "start", "plan", "--kind", "plan", "--new", "--window", "product-manager");
      const k3c2 = kh(projK, "review", "start", "PLAN-002", "--kind", "plan", "--window", "product-manager");
      T("上一輪通過後 start → 接同一份（印「接著 PLAN-001，下一輪是第 2 輪」）、不開新號；--new 沒帶 --reason → 用法錯誤；寫還沒有的 PLAN-002 → 擋（要另開用 --new）", k3b.ok && /接著 PLAN-001，下一輪是第 2 輪/.test(k3b.out) && k3c.code === 2 && /--reason/.test(k3c.all) && !k3c2.ok && /--new/.test(k3c2.all) && !has(projK, "doc/data/reviews/plan/PLAN-002"), k3b.all + k3c.all + k3c2.all);
      write(projK, "doc/data/specs/PROGRAM_SPEC.draft.md", "# 候選規格\n\n第二版的候選。\n");
      addRound(projK, pq, 2);
      const k3d = sub("--spec-file", "doc/data/specs/PROGRAM_SPEC.draft.md");
      T("帶 --spec-file 審候選 → 記 reviewedFile、reviewedHash（候選的雜湊，跟規格雜湊同一種算法）、matchesPublished false", k3d.ok && plast().round === 2 && plast().reviewedFile === "doc/data/specs/PROGRAM_SPEC.draft.md" && plast().reviewedHash === hashFile(abs(projK, "doc/data/specs/PROGRAM_SPEC.draft.md")) && plast().matchesPublished === false, k3d.all + JSON.stringify(plast()));
      setCfg((j) => (j.rules.pmGate = true)); // 版本定位的前提 7 只有 pmGate 開著才看開工前質問
      const k3e = kh(projK, "baseline", "--tag", "baseline-v1", "--said", "可以,定位", "--dry-run");
      T("最後一輪 matchesPublished 是 false → 版本定位（前提 7）擋，訊息說是哪一個原因", !k3e.ok && /前提 7/.test(k3e.all) && /最後一輪[(（]第 2 輪[)）]審的不是根目錄發布的那一份/.test(k3e.all), k3e.all);
      write(projK, "PROGRAM_SPEC.md", read(projK, "doc/data/specs/PROGRAM_SPEC.draft.md"));
      const k3f0 = sub();
      addRound(projK, pq, 3);
      const k3f = sub();
      const k3g = kh(projK, "baseline", "--tag", "baseline-v1", "--said", "可以,定位", "--dry-run");
      T(
        "沒加「### 第 3 輪」就再交 → 擋（舊輪的結論不能當這一輪的）；發布後再交一輪 → matchesPublished true、印給使用者確認和版本定位那一段；版本定位不再報「審的不是根目錄發布的那一份」",
        !k3f0.ok && /這一次交的是第 3 輪/.test(k3f0.all) && k3f.ok && plast().round === 3 && plast().matchesPublished === true && plast().specHash === plast().reviewedHash && /給使用者確認[(（]記 APPROVED-001[)）]/.test(k3f.out) && !/審的不是根目錄發布的那一份/.test(k3g.all),
        k3f0.all + k3f.all + k3g.all,
      );
      edit(projK, pq, (t) => t.replace(/^(\| 編號 \| 回覆 \| 處理 \| 改了哪個檔的哪一段 \|\r?\n\|---\|---\|---\|---\|)[ \t]*$/m, "$1\n| Q-1 | 補上了證明方式 | 隨便 | PROGRAM_SPEC.md 第 6 章 |"));
      addRound(projK, pq, 4);
      const k3h = sub();
      edit(projK, pq, (t) => t.replace("| 隨便 |", "| 改 |"));
      const k3i = sub();
      T("質問紀錄「規劃師的回覆」的「處理」欄只收 改 / 補說明 / 等使用者 / 之後再處理 / 不改：原因", !k3h.ok && /「處理」只能是/.test(k3h.all) && k3i.ok, k3h.all + k3i.all);
      {
        const old = "# 質問紀錄\n\n## 質問清單\n\n| 編號 | 針對哪一段 | 問題 | 為什麼問（看到的依據） | 嚴重度 | 狀態 |\n|---|---|---|---|---|---|\n| Q-1 | 驗收 | 怎麼證明? | 只有一條 | 中 | 已解決 |\n\n## 涵蓋的面向\n\n| 面向 | 問了哪幾題 / 不問的原因 |\n|---|---|\n" + QUESTION_ASPECTS.map((a) => `| ${a} | Q-1 |`).join("\n") + "\n\n## 規劃師的回覆和改了哪裡\n\n| 編號 | 回覆 | 改了哪個檔的哪一段 |\n|---|---|---|\n| Q-1 | 補了 | 規格第 6 章 |\n\n## 還沒解決的\n\n## 結論\n\n結論：通過\n依據：看過\n質問的方式：另一個窗口\n";
        const p = checkQuestioning(old, { result: "pass", independence: "window", round: 3 });
        T("舊格式的質問紀錄（沒有分輪、回覆表沒有「處理」欄）照舊驗得過，不會因為新規則壞掉", p.length === 0, p.join("\n"));
      }
      setCfg((j) => (j.phase = "running"));
      claim(projK, "control", "product-manager");
      addRound(projK, pq, 5);
      const k3j = sub();
      const k3k = kh(projK, "dispatch", "--task", "開工前質問 PLAN-001 第 5 輪：確認發布版", "--to", "product-manager", "--todo", "T-0001", "--window", "control");
      const k3l = sub();
      T("running 階段沒有派給產品經理的派工紀錄就交開工前質問 → 擋；總控派了之後 → 放行（不再印開工階段的提醒）", !k3j.ok && /要有總控派給/.test(k3j.all) && k3k.ok && k3l.ok && plast().round === 5 && !/開工階段不檢查派工紀錄/.test(k3l.out), k3j.all + k3k.all + k3l.all);
      // --- 記使用者的回答 ---
      const conv = () => read(projK, "docs/CONVERSATION_LOG.md");
      const k4a = kh(projK, "log-prompt", "可以", "--window", "control", "--question", "要不要先做匯出？", "--options", "要 / 不要 / 之後再說", "--asked-by", "總控用選項問");
      const k4b = kh(projK, "log-prompt", "可以", "--window", "control", "--question", "要不要加深色模式？", "--options", "要 / 不要", "--asked-by", "總控口頭問");
      const [qa, qb] = tjson().items.slice(-2);
      T(
        "帶 --question → 對話紀錄記到題目、選項、怎麼問的（使用者原話那一行只有他的原字）；交辦直接是已回答、note 帶回答的題目",
        k4a.ok && /\n> 可以\n- 回答的題目：要不要先做匯出？\n- 當時的選項：要 \/ 不要 \/ 之後再說\n- 怎麼問的：總控用選項問\n/.test(conv()) && qa.status === "已回答" && qa.note === "回答的題目：要不要先做匯出？" && qa.text === "可以" && /已回答/.test(k4a.out),
        k4a.all + conv().slice(-600),
      );
      T("兩個一樣的回答（都是「可以」）各帶不同題目 → 對話紀錄和交辦都分得出回答的是哪一題", k4b.ok && qb.text === "可以" && qb.status === "已回答" && qb.note !== qa.note && /要不要加深色模式？/.test(qb.note) && /\n> 可以\n- 回答的題目：要不要加深色模式？\n/.test(conv()), JSON.stringify([qa, qb]));
      const k4c = kh(projK, "log-prompt", "順便看一下首頁", "--window", "control");
      const k4d = kh(projK, "log-prompt", "好", "--window", "control", "--options", "要 / 不要");
      const tl = tjson().items[tjson().items.length - 1];
      T("沒帶 --question → 是未分類；只給 --options 沒有 --question → 用法錯誤（沒有多記）", k4c.ok && tl.status === "未分類" && tl.text === "順便看一下首頁" && /未分類/.test(k4c.out) && k4d.code === 2, k4c.all + k4d.all);
      r = kh(projK, "help");
      T("kh help：列了 dispatch --tier / --received、review start plan --new --reason、review submit --spec-file、log-prompt --question / --options / --asked-by", r.ok && /--tier strong\|mid\|light/.test(r.out) && /dispatch --received T-NNNN\|D-NNNN --from/.test(r.out) && /--new --reason/.test(r.out) && /--spec-file/.test(r.out) && /--question/.test(r.out) && /--options/.test(r.out) && /--asked-by/.test(r.out), r.out);
    }

    // ================= 15.（寫在 cmd/selftest-git.mjs）=================
    await batch2Selftest({ T, H, kh, khr, khe, G, write, read, edit, has, abs, mk, fullInterview, tmp, envOf, kitRoot, inKit, fillOrder, feature, approveRow, fillQuestion, addRound, quickPlan, DEV_METHOD, GOOD_DRAFT, SHELL_DRAFT, skipped });

    // ================= 16. 幾個小程式（寫在 cmd/selftest-git.mjs）=================
    await align1Selftest({ T, H, kh, khr, G, write, read, edit, has, mk, tmp });

    // ================= 17. 程式修正（寫在 cmd/selftest-git.mjs）=================
    await reviewFixSelftest({ T, H, kh, khr, G, write, read, edit, has, abs, mk, fullInterview, tmp, fillQuestion });

    // ================= 18.（寫在 cmd/selftest-git.mjs）=================
    await round4Selftest({ T, H, kh, khr, khe, G, write, read, edit, has, abs, mk, fullInterview, claim, touchHandoff, quickPlan, fillQuestion, tmp, envOf, kitRoot, inKit, GOOD_DRAFT, skipped });

    // ================= 19.（寫在 cmd/selftest-git.mjs）=================
    await round4FinishSelftest({ T, H, kh, khe, G, write, read, edit, has, abs, mk, fillQuestion, fillOrder, feature, addRound, tmp, GOOD_DRAFT });

    // ================= 20.（寫在 cmd/selftest-git.mjs）=================
    await lastFixSelftest({ T, H, kh, G, write, read, edit, mk, tmp });
    await round5Selftest({ T, H, kh, khe, G, write, read, edit, has, abs, mk, fullInterview, fillQuestion, fillOrder, feature, addRound, tmp, GOOD_DRAFT });
    // ================= 22.（寫在 cmd/selftest-git.mjs；有一項在第 19 段）=================
    await closingSelftest({ T, H, kh, G, write, read, edit, abs, mk, fullInterview, tmp });
    // ================= 23.（寫在 cmd/selftest-git.mjs）=================
    await round6Selftest({ T, H, kh, khe, G, write, read, edit, has, abs, mk, fullInterview, fillQuestion, fillOrder, feature, addRound, tmp, GOOD_DRAFT });
    // ================= 24. =================
    await round6bSelftest({ T, H, kh, khe, G, write, read, edit, has, abs, mk, fullInterview, fillQuestion, fillOrder, feature, addRound, tmp, GOOD_DRAFT });

    // ================= 13.（寫在 cmd/selftest-git.mjs）=================
    await gitSelftest({ T, H, kh, khr, khe, G, write, read, edit, has, abs, mk, claim, touchHandoff, quickPlan, tmp, envOf, kitRoot, ALL });
  } catch (e) {
    T("自我測試本身沒有出錯", false, e?.stack || e);
  }
  say(`自我測試（暫存資料夾 ${tmp}）`);
  results.forEach((l) => say(l));
  say(`\n在哪裡跑：${inKit ? "技能資料夾（開工包）" : "複製出來的專案"}（${kitRoot}）`);
  if (skipped.length) (say(`這次跳過 ${skipped.length} 段（不算沒過；在技能資料夾跑、或這台有 Python 時項目數會比較多，是正常的）：`), skipped.forEach((s) => say(`  - ${s}`)));
  else say("這次沒有跳過任何段落。");
  say(`\n${fail ? `✖ ${fail} 項沒過` : "✓ 全部通過"}（${pass} / ${pass + fail}）`);
  if (flags.keep) say(`--keep：暫存資料夾留著 ${tmp}`);
  else
    try {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
    } catch {}
  return fail ? 1 : 0;
}
