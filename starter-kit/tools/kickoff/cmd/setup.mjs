// init / doctor / hooks install / computer setup|check / baseline
import fs from "node:fs";
import path from "node:path";
import { P, say, ok, warn, bad, die, block, exists, readText, punctPattern, writeText, readJson, writeJson, parseArgs, need, needSaid, loadConfig, needSchema, saveConfig, defaultWindows, repos, needRoot, isRepo, hooksDir, git, kgit, gitOut, gitLines, hasTool, marker, isMain, computerName, MARKER_FILE, CONFIG_FILE, SCHEMA, DEFAULT_RULES, nowSec, today, sha256, hashText, sealObject, walk, rel, safeName, logConsent, maskEmail, mdTable, BASIC_WINDOWS, GIT_HOOKS, GIT_HOOK_NAMES, windowName, DEFAULT_MODEL_TIERS, DEFAULT_TIERS, DEFAULT_EXTRA_TIER, MODEL_TIER_KEYS } from "../lib/core.mjs";
import { skillFile, personaFile, allSkillVersions, updateVersionTable, readVersionTable, SKILLS_README, skillDir, cmpVersion, claimRead, claimProblem, actor } from "../lib/windows.mjs";
import { readDevices, findDevice, addDevice, updateDevice, DEVICES_FILE } from "../lib/devices.mjs";
import { memoryIn, memoryDirs, memoryDirsAll, sayMemoryIn, agentMemoryOff, AGENT_MEMORY_OFF } from "../lib/memory.mjs";
import { findAge, keyFile, publicKeyOf, recipient, SecretError } from "../lib/secrets.mjs";
import { shellProblems, shellsPresent, agentOf } from "../lib/agents.mjs";
import { runChecks, interviewPending, pendingText, KICKOFF_INTERVIEW, KICKOFF_INTERVIEW_TEMPLATE, CONV_LOG } from "./check.mjs";
import { writeRoleFiles } from "./window.mjs";
import { findPython, specGateProblems, SPEC_FILE } from "./spec.mjs";
import { loopGateProblems } from "./loop.mjs";
import { planReviewProblems } from "./review.mjs";

const GI_BEGIN = "# >>> kickoff（由 kh init 維護，不要手改這一段）";
const GI_END = "# <<< kickoff";
const HOOK_MARK = "# kickoff-hook";
/**
 * .gitattributes 的 kickoff 區塊（開工包的 gitattributes.txt 是程式倉庫那一份）。
 * 開工包管理的文字檔固定用 LF 換行：會自動轉換換行的電腦上提交時，不會每個檔印一行警告。只列開工包的檔和資料夾，不用會影響專案自己程式的全域設定。
 * nested-repo 的筆記倉庫（doc/ 自己是一個倉庫）：路徑從 doc/ 裡面算，整個倉庫都是開工包管理的文件。
 */
const LF_EXT = ["md", "json", "mjs", "py", "txt", "yml"];
/** 基底範例程式放的資料夾和用到的文字檔副檔名（starter-kit/base/ 的 node、web 兩套） */
const BASE_DIRS = ["src/notes", "tests/notes", "src/web", "tests/web"];
const BASE_EXT = ["js", "mjs", "md", "json", "html", "css"];
export function gaBlock(repoKey = "code") {
  const lines = [GI_BEGIN];
  if (repoKey === "notes") {
    lines.push("# 開工包管理的文字檔一律用 LF 換行（這個倉庫就是 doc/，整個都是開工包管理的文件）", ...LF_EXT.map((e) => `*.${e} text eol=lf`));
    lines.push("# 開工包帶進來的其他文字檔：.gitattributes、.gitignore、範例的 .log、kh test 寫的測試證據 .log", ".gitattributes text eol=lf", ".gitignore text eol=lf", "data/examples/**/*.log text eol=lf", "data/test-evidence/**/*.log text eol=lf");
  } else {
    lines.push("# 主電腦和別台電腦都會在檔尾加對話紀錄：合併時兩邊新加的段落都留下，不算衝突", "docs/CONVERSATION_LOG.md merge=union");
    lines.push("# 開工包管理的文字檔一律用 LF 換行（會自動轉換換行的電腦上提交時，才不會每個檔印一行警告）；只列開工包帶進來的檔", "AGENTS.md text eol=lf", "PROGRAM_SPEC.md text eol=lf", "kickoff.config.json text eol=lf");
    for (const dir of ["docs", "doc", "tools/kickoff", "tools/spec"]) for (const e of LF_EXT) lines.push(`${dir}/**/*.${e} text eol=lf`);
    lines.push("# 開工包帶進來的其他文字檔：.gitattributes、.gitignore、.github/ 的流程檔、規格工具的授權檔、範例的 .log、kh test 寫的測試證據 .log", ".gitattributes text eol=lf", ".gitignore text eol=lf", ".github/**/*.yml text eol=lf", "tools/spec/LICENSE text eol=lf", "doc/data/examples/**/*.log text eol=lf", "doc/data/test-evidence/**/*.log text eol=lf");
    // 基底範例程式（new-project.mjs --base 放進來的）：只列基底的那幾個資料夾和檔、只列文字檔的副檔名（圖片等二進位檔不列）
    lines.push("# 基底範例程式（建專案時 --base 放進來的資料夾和檔；只列文字檔）", "package.json text eol=lf", "src/README.md text eol=lf", "tests/README.md text eol=lf", "tests/lint.mjs text eol=lf");
    for (const dir of BASE_DIRS) for (const e of BASE_EXT) lines.push(`${dir}/**/*.${e} text eol=lf`);
  }
  lines.push(GI_END);
  return lines.join("\n");
}
/** 舊版（schema 1）有、這一版拿掉的可改範圍：規格只能由規格工具發布；基準檔只能由指令寫。
 *  （副工程師的 doc/data/test-evidence/** 這一版保留：人工檢查的截圖放那裡，evidence.json 本身有封條） */
const V1_REMOVED = { planner: ["PROGRAM_SPEC.md"], "control-assistant": ["doc/_基準.json"] };
/** docs/TASKS.md 由總控登記：規劃師的可改範圍不再有它。升級時不替規劃師加；已經有的不自動拿掉（kh doctor 提醒） */
export const PLANNER_NOT_TASKS = "docs/TASKS.md";
/** 開工流程規定總控要寫的檔：舊專案的總控可改範圍沒有這個確切的路徑，kh init 補上（只補這一個） */
export const CONTROL_INTERVIEW = "doc/data/specs/開工訪談.md";
/** 總控的可改範圍沒有開工訪談紀錄就補上（直接改 cfg；回改了什麼，給 kh init 印出來） */
export function fillControlInterview(cfg) {
  const w = (cfg.windows || []).find((x) => x.id === "control");
  if (!w || (w.canEdit || []).includes(CONTROL_INTERVIEW)) return [];
  w.canEdit = [...(w.canEdit || []), CONTROL_INTERVIEW];
  return [`windows.control.canEdit：加 ${CONTROL_INTERVIEW}（開工流程要總控寫開工訪談的紀錄；只補這一個檔）`];
}

/** 把舊的設定檔（schema 1）升級成這一版：補新欄位和兩個新角色，不動使用者改過的值。回 { next, changes } */
export function upgradeConfig(raw) {
  const next = JSON.parse(JSON.stringify(raw));
  const changes = [];
  next.schema = SCHEMA;
  changes.push(`schema:${raw.schema || 1} → ${SCHEMA}`);
  next.paths ||= {};
  if (!next.paths.ui) (next.paths.ui = []), changes.push("paths.ui：補上（空的；有介面的專案填介面檔的 glob，例 src/web/**）");
  if (!next.agentTools) {
    next.agentTools = shellsPresent().filter((a) => (readText(P(a.shell)) || "").includes("AGENTS.md")).map((a) => a.id);
    changes.push(`agentTools：補上（${next.agentTools.join("、") || "空的"}；看專案根目錄現在有哪幾家的薄殼入口檔）`);
  }
  const defs = defaultWindows(next);
  next.windows ||= [];
  for (const d of defs) {
    const w = next.windows.find((x) => x.id === d.id);
    if (!w) {
      const after = d.id === "product-manager" ? next.windows.findIndex((x) => x.id === "planner") + 1 : next.windows.length;
      next.windows.splice(after || next.windows.length, 0, d);
      changes.push(`windows：加新角色 ${d.id}（${d.name}）`);
      continue;
    }
    if (!w.personas) (w.personas = d.personas), changes.push(`windows.${w.id}.personas：補上 ${d.personas.join("、")}`);
    if (!w.requiredReads) (w.requiredReads = d.requiredReads), changes.push(`windows.${w.id}.requiredReads：補上${d.requiredReads.length ? " " + d.requiredReads.join("、") : "（空的）"}`);
    // docs/TASKS.md 由總控登記：升級時不替規劃師加（指令的預設窗口表還列著它的話也一樣）
    const add = d.canEdit.filter((g) => !(w.canEdit || []).includes(g) && !(w.id === "planner" && g === PLANNER_NOT_TASKS));
    const drop = (V1_REMOVED[w.id] || []).filter((g) => (w.canEdit || []).includes(g));
    if (add.length || drop.length) {
      w.canEdit = [...(w.canEdit || []).filter((g) => !drop.includes(g)), ...add];
      changes.push(`windows.${w.id}.canEdit：${add.length ? `加 ${add.join("、")}` : ""}${add.length && drop.length ? "；" : ""}${drop.length ? `拿掉 ${drop.join("、")}（這一版只能由指令 / 規格工具寫）` : ""}`);
    }
  }
  for (const w of next.windows) {
    if (!w.personas) (w.personas = []), changes.push(`windows.${w.id}.personas：補上（空的；擴充角色戴哪幾個人格請自己填）`);
    if (!w.requiredReads) w.requiredReads = [];
  }
  next.rules ||= {};
  if (JSON.stringify(next.rules.receiveWindows) === JSON.stringify(["control-assistant"])) (next.rules.receiveWindows = ["control"]), changes.push("rules.receiveWindows:control-assistant → control（這一版由總控整合、問使用者、合併；助理只備清單）");
  const added = Object.keys(DEFAULT_RULES).filter((k) => !(k in next.rules));
  for (const k of added) next.rules[k] = DEFAULT_RULES[k];
  if (added.length) changes.push(`rules：補上 ${added.join("、")}（都用預設值）`);
  if (raw.branchPrefix && raw.branchPrefix !== "work") changes.push(`branchPrefix：保留「${raw.branchPrefix}」不動（這一版新專案的預設是 work；要不要改自己決定，改之前先把舊前綴的分支收完）`);
  changes.push(...fillTierFields(next));
  return { next, changes };
}
/**
 * 模型層級的兩個欄位（設定檔最上層的 modelTiers、每個窗口的 tier）：舊設定檔沒有就補上預設（使用者改過的值不動）。
 * 直接改 cfg；回改了什麼（給 kh init 印出來）。這兩個欄位只是建議，不影響任何門檻。
 */
export function fillTierFields(cfg) {
  const changes = [];
  if (!cfg.modelTiers || typeof cfg.modelTiers !== "object" || Array.isArray(cfg.modelTiers)) {
    cfg.modelTiers = DEFAULT_MODEL_TIERS();
    changes.push("modelTiers：補上 { strong: \"\", mid: \"\", light: \"\" }（這次用的 AI 工具各層級對到哪個模型，開工訪談問了再填；不填不影響任何門檻）");
  } else {
    const miss = MODEL_TIER_KEYS.filter((k) => !(k in cfg.modelTiers));
    for (const k of miss) cfg.modelTiers[k] = "";
    if (miss.length) changes.push(`modelTiers：補上 ${miss.join("、")}（空字串；其他的值不動）`);
  }
  const added = [];
  for (const w of cfg.windows || []) {
    if (w.tier !== undefined) continue;
    w.tier = DEFAULT_TIERS[w.id] || DEFAULT_EXTRA_TIER;
    added.push(`${w.id} = ${w.tier}`);
  }
  if (added.length) changes.push(`windows.*.tier：補上建議層級（${added.join("、")}；只是建議誰來跑，不影響任何門檻）`);
  return changes;
}

// ---------- init ----------
export async function init(argv) {
  const { flags } = parseArgs(argv);
  const dry = !!flags["dry-run"];
  const root = needRoot();
  let raw = readJson(path.join(root, CONFIG_FILE)) || {};
  const did = [];
  const act = (msg, fn) => {
    did.push(msg);
    if (!dry) fn();
  };
  // 0. 舊的設定檔 → 升級（先印出會改什麼）
  if ((raw.schema || 1) < SCHEMA && raw.windows) {
    const up = upgradeConfig(raw);
    say(`${CONFIG_FILE} 是舊版（schema ${raw.schema || 1}），${dry ? "會" : "現在"}升級成 schema ${SCHEMA}:`);
    up.changes.forEach((c) => say(`  - ${c}`));
    say("  （上面沒列到的欄位都不動。）\n");
    did.push(`${CONFIG_FILE}：升級成 schema ${SCHEMA}（${up.changes.length} 處）`);
    if (!dry) writeJson(path.join(root, CONFIG_FILE), up.next);
    raw = up.next;
  } else if (raw.windows) {
    // 這一版的設定檔（schema 2）但還沒有模型層級的兩個欄位、或總控的可改範圍沒有開工訪談紀錄：補上（先印會補什麼；使用者改過的值不動）
    const next = JSON.parse(JSON.stringify(raw));
    const tierChanges = [...fillTierFields(next), ...fillControlInterview(next)];
    if (tierChanges.length) {
      say(`${CONFIG_FILE} 還缺這一版的欄位，${dry ? "會" : "現在"}補上：`);
      tierChanges.forEach((c) => say(`  - ${c}`));
      say("  （上面沒列到的欄位都不動。）\n");
      did.push(`${CONFIG_FILE}：補上這一版的欄位（${tierChanges.length} 處）`);
      if (!dry) writeJson(path.join(root, CONFIG_FILE), next);
      raw = next;
    }
  }
  const cfg = dry && raw.windows ? normalize(raw) : loadConfig();
  actor(cfg, flags, { roles: ["control"], what: "kh init", gate: false, optional: true });
  const name = cfg.project?.name || "";
  const slug = cfg.project?.slug || "";
  if (!name || /\{\{|專案顯示名稱/.test(name)) die(`先打開 ${CONFIG_FILE}，把 project.name 改成這個專案的名字。`, 2);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug) || slug === "project-slug") die(`先打開 ${CONFIG_FILE}，把 project.slug 改成英數小寫和 -（例 my-app）。`, 2);
  if (!["same-repo", "nested-repo"].includes(cfg.docMode)) die("docMode 只能是 same-repo 或 nested-repo", 2);

  // 1. 設定檔補齊（把預設的窗口、規則寫回去，之後使用者看得到、改得到）
  if (!raw.windows || !raw.rules || !raw.optional || !raw.schema) act(`${CONFIG_FILE}：補上預設的 windows / rules / optional`, () => saveConfig({ ...cfg, schema: SCHEMA }));
  for (const id of BASIC_WINDOWS) if (!cfg.windows.find((w) => w.id === id)) die(`設定檔少了基本角色 ${id}。七個基本角色（${BASIC_WINDOWS.join("、")}）一定要有。`, 2);

  // 2. 佔位字
  const map = { "{{PROJECT_NAME}}": name, "{{PROJECT_SLUG}}": slug, "{{DATE}}": today() };
  const rootMd = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isFile() && /\.md$/i.test(e.name) && e.name !== "PROGRAM_SPEC.md").map((e) => path.join(root, e.name));
  const targets = [...rootMd, ...walk(path.join(root, "docs")), ...walk(path.join(root, "doc"))].filter((f) => /\.(md|json|txt)$/i.test(f) && exists(f) && !rel(f).startsWith("doc/skills/_template-role/") && !rel(f).startsWith("doc/data/examples/"));
  let replaced = 0;
  for (const f of targets) {
    const t = readText(f);
    if (!t || !t.includes("{{")) continue;
    let out = t;
    for (const [k, v] of Object.entries(map)) out = out.split(k).join(v);
    if (out !== t) {
      replaced++;
      if (!dry) writeText(f, out);
    }
  }
  if (replaced) did.push(`把 ${replaced} 個檔裡的 {{PROJECT_NAME}} / {{PROJECT_SLUG}} / {{DATE}} 換成實際的值`);

  // 3. 資料夾
  const dirs = ["doc/data/work-orders", "doc/data/todo", "doc/data/specs", "doc/data/test-evidence", "doc/data/reviews/plan", "doc/data/design", "doc/data/examples", "doc/_logs", "doc/skills/_shared/記憶", "docs/features", "docs/loops", ...cfg.windows.flatMap((w) => [`doc/data/outputs/${w.id}`, `doc/data/scratch/${w.id}`])];
  for (const d of dirs) if (!exists(P(d))) act(`建立 ${d}/`, () => fs.mkdirSync(P(d), { recursive: true }));
  // 3b. 開工訪談紀錄：開工階段還沒有就從範本建一份（已經有的不覆蓋）；總控照它一題一題問、記使用者原話（版本定位前提 7 會看）
  const ivFile = P(...KICKOFF_INTERVIEW.split("/"));
  const ivTpl = P(...KICKOFF_INTERVIEW_TEMPLATE.split("/"));
  if ((cfg.phase || "kickoff") === "kickoff" && !exists(ivFile) && exists(ivTpl))
    act(`從範本建立 ${KICKOFF_INTERVIEW}（照 ${KICKOFF_INTERVIEW_TEMPLATE}；總控每一題給使用者確認、記他的原話）`, () => {
      fs.mkdirSync(path.dirname(ivFile), { recursive: true });
      fs.copyFileSync(ivTpl, ivFile);
    });

  // 4. 設定檔有、資料夾沒有的角色 → 從範本產生四個檔；舊專案少 人格.md 的補上骨架
  for (const w of cfg.windows) {
    const tpl = skillDir("_template-role");
    const m2 = { ...map, "{{ROLE_ID}}": w.id, "{{ROLE_NAME}}": w.name, "{{AGENT_OS_ROLES}}": (w.personas || []).length ? `人格 ${w.personas.join("、")}` : "（待填）", "{{PERSONAS}}": (w.personas || []).join("、") || "（沒有）", "{{CAN_EDIT}}": (w.canEdit || []).join("、") };
    if (!exists(skillFile(w.id))) {
      if (!exists(tpl)) die(`窗口 ${w.id} 沒有技能資料夾，也找不到範本 doc/skills/_template-role/。從開工包複製回來。`, 1);
      act(`從範本建立 doc/skills/${w.id}/（SKILL.md、人格.md、交接.md、記憶.md）`, () => writeRoleFiles(tpl, skillDir(w.id), m2));
    } else if (!exists(personaFile(w.id))) {
      act(`doc/skills/${w.id}/人格.md：補上骨架（標著「填：」的地方要補完；基本角色請從開工包複製完整的版本）`, () => {
        const tmp = path.join(root, ".kickoff", "tmp-role");
        fs.rmSync(tmp, { recursive: true, force: true });
        fs.mkdirSync(path.join(tmp, "empty"), { recursive: true });
        writeRoleFiles(path.join(tmp, "empty"), path.join(tmp, "out"), m2);
        fs.copyFileSync(path.join(tmp, "out", "人格.md"), personaFile(w.id));
        fs.rmSync(tmp, { recursive: true, force: true });
      });
    }
  }

  // 5. .gitignore
  const tplGi = readText(path.join(root, "gitignore.txt"));
  const blockText = [GI_BEGIN, ".kickoff/", MARKER_FILE, ".spec-work/", "__pycache__/", ".env", ".env.*", cfg.docMode === "nested-repo" ? "doc/" : "doc/data/scratch/", GI_END].join("\n");
  const giFile = path.join(root, ".gitignore");
  const cur = readText(giFile) || "";
  const next = GI_RE().test(cur) ? cur.replace(GI_RE(), blockText) : `${cur.replace(/\s*$/, "")}${cur.trim() ? "\n\n" : ""}${blockText}\n`;
  if (next !== cur) act(".gitignore：寫入 kickoff 區塊", () => writeText(giFile, next));
  if (tplGi != null) act("刪掉 gitignore.txt（內容已經併進 .gitignore）", () => fs.rmSync(path.join(root, "gitignore.txt")));
  if (cfg.docMode === "nested-repo") {
    const dgi = P("doc", ".gitignore");
    const dcur = readText(dgi) || "";
    if (!dcur.includes("data/scratch/")) act("doc/.gitignore：擋 data/scratch/", () => writeText(dgi, `${dcur.replace(/\s*$/, "")}${dcur.trim() ? "\n" : ""}data/scratch/\n`));
  }
  // 5b. .gitattributes（每個倉庫一份）：docs/CONVERSATION_LOG.md 兩台電腦都在檔尾加，合併用 union（兩邊新加的都留下，不算衝突）
  const tplGa = path.join(root, "gitattributes.txt");
  for (const r of repos(cfg, root)) {
    const gaFile = path.join(r.dir, ".gitattributes");
    const gaCur = readText(gaFile) || "";
    const block = gaBlock(r.key);
    const gaNext = GI_RE().test(gaCur) ? gaCur.replace(GI_RE(), block) : `${gaCur.replace(/\s*$/, "")}${gaCur.trim() ? "\n\n" : ""}${block}\n`;
    if (gaNext !== gaCur) act(`${r.key === "notes" ? "doc/" : ""}.gitattributes：${gaCur.trim() ? "補上" : "寫入"} kickoff 區塊（${r.key === "notes" ? "" : "docs/CONVERSATION_LOG.md 用 union 合併；"}開工包管理的文字檔固定用 LF 換行）`, () => writeText(gaFile, gaNext));
  }
  if (exists(tplGa)) act("刪掉 gitattributes.txt（內容已經併進 .gitattributes）", () => fs.rmSync(tplGa));

  // 6. 技能版本表
  const VERSION_TABLE_LINE = "doc/skills/README.md：技能版本表對齊每個 SKILL.md";
  if (exists(SKILLS_README())) {
    for (const s of allSkillVersions(cfg)) if (s.info?.version && !dry) updateVersionTable(SKILLS_README(), s.id, s.info.version, s.info.lastDate && /^\d{4}-/.test(s.info.lastDate) ? s.info.lastDate : today());
    did.push(VERSION_TABLE_LINE);
  }

  say(dry ? "[--dry-run] 會做這些事：" : "init 做了這些事：");
  did.forEach((d) => say(`  - ${d}`));
  if (!did.length) say("  （都已經齊了，沒有要補的）");
  // 版本表每次都會重寫（對齊每個 SKILL.md），只剩它一行時就是其他都齊了
  else if (dry && did.length === 1 && did[0] === VERSION_TABLE_LINE) say("  都齊了（只剩每次都會重寫的版本表）");
  if (!dry) {
    say("\n提交檢查、推送檢查、合併前檢查、合併後檢查：");
    installHooks(cfg);
  }
  say("\n下一步（開工流程九個階段；細節看 AGENTS.md）：");
  say("  1. kh agent list / kh agent add <工具> --window control   要不要替哪幾家 AI 工具放薄殼入口檔（一家都不加也能用）");
  say("  2. kh doctor                             看這台缺什麼工具");
  say("  3. 規劃師：規格（kh spec … --window planner）→ 迴圈判定（kh loop decide … --window planner）→ 通用開發法 → feature 文件 → 第一批工單");
  say("     規劃師、產品經理各是一個新的對話：總控的 AI 工具能自己開新的對話，先 kh window open --to planner,product-manager --dry-run --window control，照它印的那一題問使用者一次；不能就把開工那一句給使用者自己開");
  say("  4. 產品經理：開工前質問（kh review start plan --kind plan --window product-manager）→ 通過 → 使用者確認（APPROVED-001）");
  say('  5. kh computer setup --name <這台的名字> --main --said "<使用者原話>"');
  say('  6. kh check 全部通過 → kh baseline --tag baseline-v1 --said "<使用者原話>" --window control');
  say("  7. 開窗口：總控的 AI 工具能自己開新的對話，先 kh window open --to <要開的窗口|all> --dry-run --window control，照它印的那一題問使用者一次；每個窗口回報「準備完成」、kh window list 看到齊了，再照規劃派工（第一張工單走完 = 開工完成）");
  return 0;
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** kickoff 區塊：開頭那一行的中文標點半形全形都認（開工包的 gitignore.txt / gitattributes.txt 是全形的，舊專案的 .gitignore 是半形的） */
const GI_RE = () => new RegExp(`${punctPattern(GI_BEGIN)}[\\s\\S]*?${escapeRe(GI_END)}`);
/** --dry-run 升級時：設定檔還沒寫回去，用記憶體裡升級後的那份 */
function normalize(raw) {
  const tmp = JSON.parse(JSON.stringify(raw));
  tmp.rules = { ...DEFAULT_RULES, ...(tmp.rules || {}) };
  tmp.optional = { discord: false, age: false, cloud: { enabled: false, backend: "folder", remote: "" }, ...(tmp.optional || {}) };
  tmp.paths = { src: ["src"], tests: ["tests"], ui: [], ...(tmp.paths || {}) };
  tmp.checks ||= {};
  tmp.agentTools ||= [];
  tmp.phase ||= "kickoff";
  tmp.docMode ||= "same-repo";
  tmp.mainBranch ||= "main";
  return tmp;
}

// ---------- doctor / computer check ----------
export async function doctor() {
  const root = needRoot();
  const cfg = loadConfig();
  let fails = 0;
  const F = (m, fix) => (bad(m, fix), fails++);
  say("== 工具 ==");
  const major = +process.versions.node.split(".")[0];
  major >= 18 ? ok(`node ${process.versions.node}`) : F(`node ${process.versions.node} 太舊`, "裝 Node 18 以上");
  hasTool("git") ? ok(gitOut(root, "--version") || "git") : F("找不到 git", "先裝 git");
  const py = findPython();
  py ? ok(`python ${py.version}（規格工具可以跑完整驗證）`) : warn("沒有 Python 3.11 以上：規格工具跑不起來，規格只能做精簡驗證（要使用者當下同意）。裝了再跑 kh spec doctor");
  hasTool("gh") ? ok("gh（可以自動開 PR）") : warn("沒有 gh:kh submit 只會推分支，PR 要到網頁上開（沒有遠端的專案不需要）");
  if (cfg.optional.age) (findAge() ? ok("age") : F("選配 age 有開，但找不到 age 程式", "Windows:winget install FiloSottile.age;macOS:brew install age"));
  else say(`  ${findAge() ? "✓" : "—"} age：${findAge() ? "有裝" : "沒有裝"}（選配沒開，只是列出來）`);
  const useRclone = cfg.optional.cloud.enabled && cfg.optional.cloud.backend === "rclone";
  if (useRclone) (hasTool("rclone", "version") ? ok("rclone") : F("雲端後端是 rclone，但找不到 rclone", "裝 rclone 並由使用者自己設好 remote"));
  else say(`  ${hasTool("rclone", "version") ? "✓" : "—"} rclone：${hasTool("rclone", "version") ? "有裝" : "沒有裝"}（${cfg.optional.cloud.enabled ? "雲端後端不是 rclone，只是列出來" : "選配沒開，只是列出來"}）`);
  // 模型層級（只是建議，不影響門檻）：三個都還沒填就提醒一行
  const mt = cfg.modelTiers || {};
  if (["strong", "mid", "light"].every((k) => !String(mt[k] ?? "").trim())) warn("還沒填這次用的 AI 工具各層級對到哪個模型（開工訪談會問）；不填不影響任何門檻");
  // docs/TASKS.md 由總控登記（規劃師把任務寫在 feature 的 tasks.md）：舊專案規劃師的可改範圍還有它時提醒一行（kh init 不自動拿掉）
  const plannerW = (cfg.windows || []).find((w) => w.id === "planner");
  if (plannerW && (plannerW.canEdit || []).includes(PLANNER_NOT_TASKS)) warn(`規劃師的可改範圍（${CONFIG_FILE} 的 windows 裡 planner 的 canEdit）還有 ${PLANNER_NOT_TASKS}：這個檔由總控登記，規劃師把任務寫在 feature 的 tasks.md。舊專案 kh init 不會自動拿掉；確認規劃師沒有在用之後，自己從那一行刪掉`);
  if (cfg.schema !== SCHEMA) F(`${CONFIG_FILE} 是舊版（schema ${cfg.schema}）`, "kh init --dry-run 看會改什麼，確認後 kh init");

  say("\n== 這台電腦 ==");
  const mk = marker();
  if (!mk) warn(`還沒有 ${MARKER_FILE}（當成別台電腦）。開工流程的設備綁定那一步會寫：kh computer setup --name <名字>`);
  else ok(`${mk.name}（${mk.main ? "主電腦" : "別台電腦"}），${mk.boundAt || ""} 綁定`);
  if (mk && mk.project && mk.project !== cfg.project.slug) F(`標記檔是別的專案的（${mk.project}）`, "重跑 kh computer setup");
  const dev = mk ? findDevice(mk.name) : null;
  if (mk && exists(DEVICES_FILE())) (dev ? ok(`設備表上有這台（${dev.role}）`) : warn("設備表上還沒有這台（別台電腦第一次送分支時，主電腦問過使用者才會加）"));
  if (mk && dev && dev.main !== !!mk.main) F("標記檔和設備表對不上（一邊說主電腦、一邊說別台）", "問使用者哪個對；不要自己改標記檔");

  say("\n== 倉庫與 git 檢查 ==");
  for (const r of repos(cfg)) {
    if (!isRepo(r.dir)) {
      F(`${r.label} 還不是 git 倉庫（${rel(r.dir) || "."}）`, r.key === "notes" ? "nested-repo 模式：在 doc/ 裡 git init 或 clone 筆記倉庫" : "git init");
      continue;
    }
    const remote = gitOut(r.dir, "remote");
    ok(`${r.label}：分支 ${gitOut(r.dir, "branch", "--show-current") || "（沒有）"}，遠端 ${remote ? remote.split("\n").join("、") : "（沒有；收發都用本機分支）"}`);
    for (const h of GIT_HOOKS) {
      const f = path.join(hooksDir(r.dir), h);
      (readText(f) || "").includes(HOOK_MARK) ? ok(`${r.label} 的${GIT_HOOK_NAMES[h]}（${h}）有裝`) : F(`${r.label} 沒有裝${GIT_HOOK_NAMES[h]}（${h}）`, "kh hooks install --window control");
    }
  }

  say("\n== AI 工具的薄殼入口檔 ==");
  if (!cfg.agentTools.length) say("  （沒有登記任何一家：只靠 AGENTS.md 也能用。要放薄殼：kh agent list 看有哪幾家）");
  for (const id of cfg.agentTools) {
    const a = agentOf(id);
    if (a) ok(`${a.name}：${a.shell ? `薄殼 ${a.shell}` : "不需要薄殼（它本來就會讀 AGENTS.md）"}`);
  }
  for (const p of shellProblems(cfg)) F(p, "kh agent add <工具> --window control");

  say("\n== 每個窗口最近一次認領（開工簡報）==");
  for (const w of cfg.windows) {
    const c = claimRead(w.id);
    if (!c?.atMs) say(`    ${w.id}：這台還沒有認領過`);
    else {
      const p = claimProblem(cfg, w.id);
      say(`    ${w.id}:${c.at}${p ? "（已經沒效，下一個關卡指令會要求重新認領）" : "（還有效）"}`);
    }
  }

  say("\n== 記憶 ==");
  exists(P("doc", "skills", "_shared", "記憶", "MEMORY.md")) ? ok("共用記憶在專案裡：doc/skills/_shared/記憶/（任何 AI 都直接讀它）") : F("找不到 doc/skills/_shared/記憶/MEMORY.md", "從開工包複製回來");
  const mds = memoryDirs(cfg);
  if (agentMemoryOff()) say(`    ${AGENT_MEMORY_OFF}`);
  else if (!mds.length) say("    這個專案接的 AI 工具都沒有本機記憶資料夾（或一家都沒接）：kh memory sync 沒有可以同步的，不影響使用。");
  for (const m of mds) (exists(m.dir) ? ok(`${m.name} 的本機記憶資料夾（在專案外面）：${m.dir}${m.env ? `（可以用環境變數 ${m.env} 改位置）` : ""}`) : warn(`${m.name} 在這台還沒有本機記憶資料夾（${m.dir}）；用過它的記憶功能才會有`));

  if (cfg.optional.age) {
    say("\n== 金鑰（不印內容）==");
    try {
      const k = keyFile(cfg);
      ok(`私鑰檔：${path.basename(k)}`);
      const pub = publicKeyOf(k);
      const rc = recipient();
      if (!rc) warn("doc/secrets/age-recipient.txt 還沒有（主電腦第一次 kh notify setup 會寫）");
      else pub === rc ? ok("這台的私鑰跟倉庫的公鑰是同一把") : F("這台的私鑰跟倉庫的公鑰不是同一把", "請使用者貼密碼管理器裡那一把；不要產生新鑰匙");
    } catch (e) {
      F(e instanceof SecretError ? e.message : "金鑰檢查出錯");
    }
  }
  say("");
  say(fails ? `✖ ${fails} 項要處理（上面每一項都有修法）` : "✓ 這台沒問題");
  return fails ? 1 : 0;
}

// ---------- hooks install ----------
export async function hooks(argv) {
  const [sub, ...rest] = argv;
  if (sub !== "install") die("用法：kh hooks install [--window control]", 2);
  const cfg = loadConfig();
  actor(cfg, parseArgs(rest).flags, { roles: ["control"], what: "kh hooks install", gate: false, optional: true });
  return installHooks(cfg) ? 0 : 1;
}
function hookScript(name) {
  return `#!/bin/sh
${HOOK_MARK}（由 kh hooks install 安裝；不要手改。規則在 tools/kickoff/git-hooks/run.mjs）
TOP="$(git rev-parse --show-toplevel)"
if [ -f "$TOP/tools/kickoff/git-hooks/run.mjs" ]; then K="$TOP"; else K="$TOP/.."; fi
if [ ! -f "$K/tools/kickoff/git-hooks/run.mjs" ]; then
  echo "kickoff：找不到 tools/kickoff/git-hooks/run.mjs,${name} 檢查沒有執行" >&2
  exit 1
fi
exec node "$K/tools/kickoff/git-hooks/run.mjs" ${name} "$TOP" "$@"
`;
}
export function installHooks(cfg) {
  let allOk = true;
  for (const r of repos(cfg)) {
    if (!isRepo(r.dir)) {
      warn(`${r.label} 還不是 git 倉庫，先略過（之後再跑一次 kh hooks install --window control）`);
      allOk = false;
      continue;
    }
    for (const h of GIT_HOOKS) {
      const f = path.join(hooksDir(r.dir), h);
      const cur = readText(f);
      if (cur != null && !cur.includes(HOOK_MARK)) {
        bad(`${r.label} 已經有別人裝的 ${h}（${f}），沒有覆蓋`, "請使用者決定：把原本的內容併進來，或移走後再跑 kh hooks install --window control");
        allOk = false;
        continue;
      }
      writeText(f, hookScript(h));
      try {
        fs.chmodSync(f, 0o755);
      } catch {}
      ok(`${r.label}：${GIT_HOOK_NAMES[h]}（${h}）裝好了`);
    }
  }
  return allOk;
}

// ---------- computer ----------
export async function computer(argv) {
  const [sub, ...rest] = argv;
  if (sub === "check") return doctor();
  if (sub !== "setup") die('用法：kh computer setup --name <名字> [--main --said "…"] [--no-agent-memory | --agent-memory] [--dry-run] | kh computer check', 2);
  const { flags } = parseArgs(rest);
  const root = needRoot();
  const cfg = loadConfig();
  needSchema(cfg);
  const name = need(flags, "name", "這台電腦的名字，使用者取");
  if (/[\\/|]/.test(name) || !safeName(name)) die("名字不能有 / \\ |，也不能是空的", 2);
  const wantMain = !!flags.main;
  const dry = !!flags["dry-run"];
  const devices = exists(DEVICES_FILE()) ? readDevices() : [];
  const curMain = devices.find((d) => d.main && !d.retired);
  const mk = marker();
  // 不接 AI 工具的記憶資料夾（在專案外面）：這次帶了 --no-agent-memory，或這台之前就設定成不接（重跑設定不會偷偷改回接）。
  // 要改回接，明講 --agent-memory（不手改標記檔）；兩個一起給是用法錯誤
  const onFlag = flags["agent-memory"] !== undefined;
  const offFlag = flags["no-agent-memory"] !== undefined;
  if (onFlag && offFlag) die("--agent-memory 和 --no-agent-memory 只能給一個：要接 AI 工具的記憶資料夾帶 --agent-memory，不接帶 --no-agent-memory，都沒帶就維持這台現在的設定", 2);
  const keptOff = !offFlag && !onFlag && mk?.agentMemory === false;
  const turnedOn = onFlag && mk?.agentMemory === false;
  const noAgentMemory = offFlag || keptOff;
  // 預演（--dry-run）不寫任何東西、不記紀錄，所以不要求使用者的原話；正式執行一定要 --said
  const said = wantMain ? (dry && (flags.said === undefined || flags.said === true || !String(flags.said).trim()) ? "" : needSaid(flags, "把這台設成主電腦")) : "";
  if (wantMain && curMain && curMain.name.toLowerCase() !== name.toLowerCase()) block(`設備表上的主電腦已經是 ${curMain.name}。一個專案只能有一台主電腦。`, "要換主電腦，請使用者決定後由總控在原本的主電腦上處理", 1);
  if (!wantMain && curMain && curMain.name.toLowerCase() === name.toLowerCase()) die(`${name} 是主電腦的名字，別台電腦不能用。`, 2);
  if (!wantMain && mk?.main) block(`這台現在是主電腦（${mk.name}）。這個指令不會把主電腦改成別台。`, "真的要改請使用者決定", 1);
  const markerData = { name, main: wantMain, project: cfg.project.slug, boundAt: nowSec(), agentMemory: !noAgentMemory };
  // 會寫到專案外面的：AI 工具自己的記憶資料夾（共用記憶複製過去），和裝在專案外面的 git 檢查（有設 core.hooksPath 時）
  const memPlan = noAgentMemory ? [] : memoryIn(cfg, { dry: true, all: true });
  const outside = (f) => rel(f) == null;
  const hookFiles = repos(cfg).filter((r) => isRepo(r.dir)).flatMap((r) => GIT_HOOKS.map((h) => path.join(hooksDir(r.dir), h)));
  // 專案路徑有英數以外的字（例：中文）：AI 工具常把這些字換成減號當記憶資料夾的名字，不同的專案可能撞進同一個資料夾、記憶混在一起。
  // 這種路徑第一次綁定、又沒明講接不接 → 要使用者自己選（預演照樣印出會寫到哪）
  const nonAscii = /[^\x00-\x7f]/.test(root);
  const mustChoose = nonAscii && !onFlag && !offFlag && mk?.agentMemory === undefined && memoryDirsAll(cfg).length > 0;
  const collide = mustChoose ? `專案路徑有英數以外的字（${root}）：AI 工具的記憶資料夾名稱常把這些字換成減號，可能跟別的專案撞在同一個資料夾（${memoryDirsAll(cfg).map((m) => m.dir).join("、")}），記憶會混在一起` : "";
  if (mustChoose && !dry) block(`${collide}。這種路徑要明講接不接。`, "先告訴使用者上面這件事、問他要不要寫到專案外面；不要：加 --no-agent-memory（共用記憶照樣以 doc/skills/_shared/記憶/ 為準，不影響任何門檻）；要：加 --agent-memory。想先看會寫哪些檔：--dry-run", 2);
  if (dry) {
    if (mustChoose) say(`  ⚠ ${collide}。正式執行要明講 --agent-memory 或 --no-agent-memory。`);
    say(`[--dry-run] kh computer setup 會做這些事（什麼都還沒寫、沒有記紀錄）：`);
    say(`  - 寫 ${MARKER_FILE}（專案裡，不進版控）：${JSON.stringify({ ...markerData, boundAt: "（執行的時間）" })}`);
    if (wantMain && exists(DEVICES_FILE()) && !findDevice(name)) say("  - doc/_設備.md：加主電腦這一列（附使用者原話）");
    if (wantMain) say("  - doc/_logs/收發紀錄.md：記一筆設備綁定和使用者原話");
    for (const f of hookFiles) say(`  - 裝 git 檢查：${outside(f) ? `${f}（在專案外面）` : rel(f)}`);
    if (turnedOn) say(`  - 這台之前設定成不接 AI 工具的記憶資料夾，這次帶 --agent-memory：改回接（${MARKER_FILE} 的 agentMemory 改成 true），下面列出會寫到專案外面的路徑`);
    if (noAgentMemory) say(`  - 不碰 AI 工具的記憶資料夾：${AGENT_MEMORY_OFF.replace(/^這台設定不接/, "這台會設定成不接")}${keptOff ? "（這台之前就設定成不接，維持不接；要改回接：帶 --agent-memory 重跑）" : ""}`);
    else if (!memoryDirsAll(cfg).length) say("  - 這個專案接的 AI 工具都沒有本機記憶資料夾（或一家都沒接）：不會寫到專案外面的記憶資料夾");
    else
      for (const m of memoryDirsAll(cfg)) {
        const p = memPlan.find((x) => x.id === m.id);
        say(`  - 共用記憶複製到 ${m.name} 的記憶資料夾（在專案外面）：${m.dir}${m.env ? `（位置可以用環境變數 ${m.env} 改）` : ""}`);
        (p?.writes || []).forEach((f) => say(`      會寫 ${f}`));
        if (p && !p.writes.length) say("      （裡面已經一樣，沒有要寫的檔）");
        if (!p) say("      （專案裡還沒有 doc/skills/_shared/記憶/，沒有要寫的檔）");
      }
    if (!noAgentMemory && memoryDirsAll(cfg).length) say("    不要寫到專案外面：加 --no-agent-memory（共用記憶照樣以 doc/skills/_shared/記憶/ 為準，不影響任何門檻）");
    say(`\n[--dry-run] 什麼都沒寫、沒有記紀錄。${wantMain && !said ? '正式執行一定要帶使用者當下同意的原話：--said "<他說的字>"。' : ""}`);
    return 0;
  }
  writeJson(path.join(root, MARKER_FILE), markerData);
  if (wantMain) {
    ok(`${MARKER_FILE}:${name} = 主電腦`);
    if (exists(DEVICES_FILE()) && !findDevice(name)) {
      addDevice({ name, main: true, first: "—", confirmed: `${today()}（「${maskEmail(said)}」）`, note: "唯一能合併分支進主線、推主線、打基準標籤的電腦" });
      ok("設備表加了主電腦這一列");
    }
    logConsent(`設備綁定：${name} = 主電腦`, said);
  } else ok(`${MARKER_FILE}:${name} = 別台電腦（不推主線、不合併；做完用 kh submit 送分支）`);
  if (noAgentMemory) ok(`${MARKER_FILE}:agentMemory = false（${keptOff ? "這台之前就設定成不接，維持不接；要改成接，帶 --agent-memory 重跑（不要手改標記檔）" : "這台不把共用記憶複製到 AI 工具的記憶資料夾"}）`);
  if (turnedOn) ok(`${MARKER_FILE}:agentMemory = true（這台之前設定成不接，這次帶 --agent-memory 改回接）`);
  say("\n== 提交檢查、推送檢查、合併前檢查、合併後檢查 ==");
  const hooksOutside = hookFiles.filter(outside);
  if (hooksOutside.length) warn(`git 檢查裝在專案外面（這個倉庫設了 core.hooksPath）：${hooksOutside.join("、")}`);
  installHooks(cfg);
  say("\n== 共用記憶 → 這台 AI 工具的本機記憶 ==");
  if (!noAgentMemory && memPlan.some((p) => p.writes.length)) {
    say("  下面這幾個資料夾在專案外面（AI 工具自己的記憶資料夾），共用記憶會複製過去：");
    for (const p of memPlan.filter((x) => x.writes.length)) say(`    ${p.name}：${p.to}（${p.writes.length} 個檔${p.env ? `；位置可以用環境變數 ${p.env} 改` : ""}）`);
    say("  不要寫到專案外面：下次加 --no-agent-memory（共用記憶照樣以 doc/skills/_shared/記憶/ 為準）；想先看會寫哪些檔：--dry-run。");
  }
  sayMemoryIn(memoryIn(cfg), say);
  const base = readJson(P("doc", "_基準.json"));
  if (base) {
    say(`\n== 對版本定位（${base.tag},${base.at}）==`);
    let behind = 0;
    for (const s of allSkillVersions(cfg)) {
      const b = base.skills?.[s.id];
      if (!s.info?.version) (bad(`${s.id} 讀不到版本`), behind++);
      else if (b && cmpVersion(s.info.version, b) < 0) (bad(`${s.id} 這台是 ${s.info.version}，比基準 ${b} 還舊`, `先 kh catchup --window ${cfg.rules.gitWindows[0] || "control"} 拉最新`), behind++);
    }
    if (!behind) ok("每個技能都在基準版本以上");
  }
  say("\n下一步：kh computer check 看這台有沒有缺的；" + (wantMain ? '九個前提都齊了就做版本定位（kh baseline --tag baseline-v1 --said "<使用者原話>" --window control）。' : `之後每次開工：先由 git 窗口跑 kh catchup --window ${cfg.rules.gitWindows[0] || "control"} 拿最新，其他窗口等它跑完，再各自 kh window claim <自己的 id> --window <自己的 id>。`));
  return 0;
}

// ---------- baseline ----------
/** 開工流程階段 5（使用者確認規劃）的批准：docs/REQUEST_LOG.md 的批准表至少一列 active、Source 欄有用「」包起來的原話 */
export function planApprovalProblems() {
  const text = readText(P("docs", "REQUEST_LOG.md"));
  if (text == null) return ["找不到 docs/REQUEST_LOG.md（批准表在那裡）"];
  const { header, rows } = mdTable(text, "Timestamp");
  if (!header) return ["docs/REQUEST_LOG.md 找不到批准表（表頭 | Timestamp | ID | Feature scope approved | Source | … | Status |）"];
  const at = (name, fallback) => (header.indexOf(name) >= 0 ? header.indexOf(name) : fallback);
  const iSrc = at("Source", 3);
  const iSt = at("Status", 6);
  const iScope = at("Feature scope approved", 2);
  const good = rows.filter((r) => /^APPROVED-\d{3}$/.test(r[1] || "") && (r[iSt] || "").trim().toLowerCase() === "active" && /「.+」/.test(r[iSrc] || "") && /開工|PLAN-\d{3}/.test(r[iScope] || ""));
  return good.length ? [] : ["docs/REQUEST_LOG.md 的批准表還沒有使用者確認規劃的那一列：要有一列 Status 是 active、「Feature scope approved」欄寫明是開工的規劃（有「開工」兩個字或引用 PLAN-NNN，例「PLAN-001 開工規劃確認：規格、迴圈判定、通用開發法、第一批工單、完成路線」）、Source 欄有用「」包起來的使用者原話。批准工單或迴圈的那幾列不算。開工流程階段 5 的同意少了"];
}
/** 完成路線（規劃師給總控的「可以做到完成」的路線，設計契約 §21.5）：檔要在，而且不是空的 */
export function finishRouteProblems() {
  const t = readText(P("doc", "data", "specs", "完成路線.md"));
  if (t == null) return ["找不到 doc/data/specs/完成路線.md（規劃師給總控的「可以做到完成」的路線）"];
  const body = t.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/).filter((l) => !/^\s*(#|>)/.test(l)).join("").replace(/\s/g, "");
  if (body.length < 10) return ["doc/data/specs/完成路線.md 是空的（只有標題或說明）：規劃師把里程碑、每一步交給誰、怎麼算完成寫進去"];
  return [];
}
/**
 * 版本定位前提 3、8 印 kh check 沒過的那一項：
 * 標題一行、每一項另起一行；標題結尾和中文後面的半形冒號換成全形；只有一行、用半形分號接起來的（例 C09）在第一個冒號後拆開、一段一行。
 * max：最多看訊息的前幾行（跟原本一樣，3 看 6 行、8 看 8 行）。
 */
export function checkLevels(f, max) {
  const cjkColon = (s) => s.replace(/([⺀-鿿＀-￯」』）])\s*:\s*/g, "$1：");
  const [title0, ...rest] = String(f.msg || "").split("\n").slice(0, max);
  let title = title0.trim();
  let items = rest.map((l) => l.trim().replace(/^-\s*/, "")).filter(Boolean);
  if (!items.length && title.includes(";")) {
    const c = title.search(/[:：]/);
    if (c >= 0) {
      items = title.slice(c + 1).split(";").map((x) => x.trim()).filter(Boolean);
      title = title.slice(0, c);
    }
  }
  const split = items.length && rest.length === 0;
  const endsColon = split || /[:：]\s*$/.test(title);
  const head = `${f.id} ${cjkColon(title).replace(/\s*[:：]\s*$/, "")}`;
  return items.length ? `${head}${endsColon ? "：" : ""}\n      - ${items.map(cjkColon).join("\n      - ")}` : head;
}

export async function baseline(argv) {
  const { flags } = parseArgs(argv);
  const root = needRoot();
  const cfg = loadConfig();
  needSchema(cfg);
  const win = actor(cfg, flags, { roles: cfg.rules.receiveWindows, what: "版本定位（kh baseline）", optional: true });
  const tag = need(flags, "tag", "標籤名，例 baseline-v1");
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(tag)) die("標籤只能用英數、. _ -", 2);
  const dry = !!flags["dry-run"];
  // 預演（--dry-run）不寫任何東西、不記紀錄，所以不要求使用者的原話；正式執行一定要 --said
  const said = dry && (flags.said === undefined || flags.said === true || !String(flags.said).trim()) ? "" : needSaid(flags, "版本定位");
  const rs = repos(cfg);
  // ---- 九個前提（缺一不可；缺哪個列哪個）----
  const miss = [];
  const M = (n, title, list, fix) => list.length && miss.push({ n, title, list, fix });
  M(1, "這台要先綁成主電腦", isMain() ? [] : [marker() ? `這台（${computerName()}）是別台電腦` : "這台還沒做設備綁定"], 'kh computer setup --name <名字> --main --said "<使用者原話>"');
  const dirty = [];
  for (const r of rs) {
    if (!isRepo(r.dir)) dirty.push(`${r.label} 還不是 git 倉庫`);
    else if (!gitOut(r.dir, "rev-parse", "--verify", "-q", "HEAD")) dirty.push(`${r.label} 還沒有任何 commit`);
    else {
      const d = gitLines(r.dir, "status", "--porcelain");
      if (d.length) dirty.push(`${r.label} 有 ${d.length} 個還沒 commit 的改動：${d.slice(0, 6).map((l) => l.slice(3)).join("、")}${d.length > 6 ? " …" : ""}`);
      if (git(r.dir, "rev-parse", "-q", "--verify", `refs/tags/${tag}`).ok) dirty.push(`${r.label} 已經有 ${tag} 這個標籤（重大改版請用下一號，例 baseline-v2）`);
    }
  }
  M(2, "每個倉庫都要乾淨", dirty, "把開工產生的檔 commit 進去（還沒有倉庫就 git init）；再跑一次");
  const { fails } = runChecks(cfg, { quiet: true, asRunning: true, skip: ["C12"] });
  const own = ["C08", "C09", "C16", "C17", "C22"];
  M(3, "kh check 要全部通過", fails.filter((f) => !own.includes(f.id)).map((f) => checkLevels(f, 6)), "kh check 看每一項的修法");
  M(4, "規格門檻：PROGRAM_SPEC.md 要通過驗證", cfg.rules.specGate ? specGateProblems(cfg) : [], "規劃師：kh spec status 看缺什麼 → kh spec verify --window planner");
  M(5, "迴圈門檻：要有專案層級的迴圈判定", cfg.rules.loopGate ? loopGateProblems(cfg, "project") : [], 'kh loop decide --scope project --a … --b … --c … --result loop|schedule|none --note "<依據>" --window planner');
  // 前提 6：C22 的訊息是「標題:」加一行一項；分成兩層（標題一行、每一項一行），冒號用全形
  const twoLevels = (msg) => {
    const [title, ...items] = msg.split("\n").slice(0, 7);
    const head = title.replace(/[:：]\s*$/, "");
    const list = items.map((l) => l.trim().replace(/^-\s*/, "")).filter(Boolean);
    return list.length ? `${head}：\n      - ${list.join("\n      - ")}` : head;
  };
  M(6, "通用開發法要填完、checks.test 要填", fails.filter((f) => f.id === "C22").map((f) => twoLevels(f.msg)), "規劃師填 docs/DEV_METHOD.md（有基底時逐節對過、改好之後刪掉第一行的 kickoff:dev-method-base 標記；沒有「【待填】」、§5 四十二列）；設定檔 checks.test 填測試指令");
  {
    // 前提 7 有三個部分：缺哪個部分就只印那個部分的修法（同一段修法只印一次）
    const p7review = cfg.rules.pmGate ? planReviewProblems() : [];
    const p7route = finishRouteProblems();
    const p7approve = planApprovalProblems();
    // 開工訪談還有「待確認」的項目（總控用建議值先填、使用者還沒確認的）：使用者確認規劃這一步還沒做完（；算在前提 7 裡）
    const iv = interviewPending();
    // 這個檔不存在：開工包有範本（這一版開出來的專案）就算沒過；範本也不在（很舊的專案）才只提醒
    const p7interview = iv.pending.length
      ? [`開工訪談還有待確認的項目：${pendingText(iv.pending)}。給使用者確認；他的回答先用 kh log-prompt 記下來，「使用者原話」寫「他的原字」（CONV-NNN），「」裡照那一筆記下來的字整句抄、狀態改成已確認，之後再做`]
      : !iv.exists && iv.template
        ? [`找不到開工訪談紀錄：照 ${KICKOFF_INTERVIEW_TEMPLATE} 建 ${KICKOFF_INTERVIEW}，每一題給使用者確認過再做`]
        : [];
    for (const n of iv.notes || []) say(`  ? ${n}`);
    if (!iv.exists && !iv.template) say(`  ? 找不到開工訪談紀錄（${KICKOFF_INTERVIEW}）：這個專案也沒有範本（${KICKOFF_INTERVIEW_TEMPLATE}），是很舊的專案，不擋；有的話裡面「待確認」的項目要先給使用者確認`);
    const fix7 = [
      p7route.length && "規劃師把 doc/data/specs/完成路線.md 寫好",
      p7review.length && "產品經理：kh review start plan --kind plan --window product-manager → 質問 → 規劃師修改 → kh review submit plan --kind plan --result pass --independence window --window product-manager",
      p7interview.length && `總控${iv.exists ? "" : `先照 ${KICKOFF_INTERVIEW_TEMPLATE} 建 ${KICKOFF_INTERVIEW}（kh init 在開工階段會從範本建一份），`}把 ${KICKOFF_INTERVIEW} 裡每一題「待確認」的建議值給使用者確認：他的回答先用 kh log-prompt 記進 ${CONV_LOG}；「使用者原話」寫「他的原字」（CONV-NNN），「」裡照那一筆記下來的字整句抄（記的時候太長會截斷、Email 會遮掉，以紀錄裡的字為準），CONV-NNN 是它印的編號；再把狀態改成「已確認」（他改了就照他的改「實際採用」；對不到對話紀錄不能寫已確認）；「待確認的項目」那一節收掉的寫「已確認：「他的原字」（CONV-NNN）」`,
      p7approve.length && "開工前質問通過之後，總控把規劃給使用者看，他當下同意就在 docs/REQUEST_LOG.md 的批准表加一列 APPROVED-NNN（「Feature scope approved」欄寫「PLAN-NNN 開工規劃確認：…」、Status 寫 active、Source 欄寫他的原話，用「」包起來）",
    ].filter(Boolean);
    // 修法不只一段時一段一行（不再用半形分號接成一行）
    M(7, "開工前質問要通過、完成路線要寫好，使用者確認規劃要記批准", [...p7review, ...p7route, ...p7interview, ...p7approve], fix7.length > 1 ? `\n      - ${fix7.join("\n      - ")}` : fix7.join(""));
  }
  M(8, "每個角色的四個檔和人格檔都在、版本表對得上", fails.filter((f) => ["C08", "C09", "C16"].includes(f.id)).map((f) => checkLevels(f, 8)), "從開工包補齊缺的檔；kh init --window control 對齊版本表");
  const ex = [];
  if (!exists(P("doc", "data", "examples", "README.md"))) ex.push("少了 doc/data/examples/README.md");
  for (const w of cfg.windows) if (!walk(P("doc", "data", "examples", w.id)).length) ex.push(`doc/data/examples/${w.id}/ 一個範例都沒有`);
  // 走完整流程的範例工單（doc/data/examples/WO-範例-<功能>/）：工單、質問、驗收、複查各一份的參考
  const exDir = P("doc", "data", "examples");
  const exOrders = exists(exDir) ? fs.readdirSync(exDir).filter((d) => /^WO-範例-/.test(d) && fs.statSync(path.join(exDir, d)).isDirectory()) : [];
  if (!exOrders.length) ex.push("doc/data/examples/WO-範例-<功能>/ 不見了（走完整流程的範例工單）");
  for (const d of exOrders) if (!walk(path.join(exDir, d)).length) ex.push(`doc/data/examples/${d}/ 是空的`);
  M(9, "每個角色的範例、範例工單都要在", ex, "從開工包把 doc/data/examples/ 複製回來（含 WO-範例-<功能>/ 那個資料夾）；擴充角色自己放至少一個範例（格式和做到什麼程度的參考）");
  if (miss.length) {
    process.stderr.write(`✖ 還不能做版本定位：九個前提缺 ${miss.length} 個。\n`);
    for (const m of miss) process.stderr.write(`\n  前提 ${m.n}：${m.title}\n${m.list.map((l) => `    - ${l}`).join("\n")}\n    修法：${m.fix}\n`);
    process.stderr.write(`\n  下一步：照上面每一項補齊，再跑一次 kh baseline --tag ${tag}${dry ? " --dry-run" : ' --said "<使用者原話>"'} --window control。程序缺一不可。${dry ? "（預演不用 --said；正式執行一定要）" : ""}\n`);
    return 1;
  }
  const skills = {};
  for (const s of allSkillVersions(cfg)) skills[s.id] = s.info.version;
  const shared = readVersionTable(SKILLS_README())["_shared/人格"];
  if (shared) skills["_shared/人格"] = shared;
  const data = sealObject({
    schema: SCHEMA,
    tag,
    at: nowSec(),
    computer: computerName(),
    project: cfg.project,
    docMode: cfg.docMode,
    mainBranch: cfg.mainBranch,
    windows: cfg.windows.map((w) => w.id),
    skills,
    basedOn: Object.fromEntries(rs.map((r) => [r.key, gitOut(r.dir, "rev-parse", "HEAD")])),
    configHash: sha256(JSON.stringify({ ...cfg, phase: "running" })),
    specHash: hashText(readText(SPEC_FILE()) || ""),
    said: maskEmail(said),
  });
  if (dry) {
    say("[--dry-run] 九個前提都齊了。會寫這份基準、打標籤、把 phase 改成 running:");
    say(JSON.stringify(data, null, 2));
    say(`[--dry-run] 什麼都沒寫、沒有記紀錄。${said ? "" : "這次預演沒有帶 --said；"}正式執行一定要帶使用者當下同意的原話：kh baseline --tag ${tag} --said "<使用者原話>" --window control`);
    return 0;
  }
  const jf = P("doc", "_基準.json");
  const mf = P("doc", "_基準.md");
  const old = readJson(jf);
  let md = readText(mf) || `# 版本定位\n\n> kh baseline 寫的。別台電腦設定時會對這份：它拿到的技能版本要在基準以上。不要手改。\n`;
  const section = [`### ${tag}(${data.at},${data.computer})`, "", `- 使用者原話：「${data.said}」`, `- 窗口：${data.windows.join("、")}`, `- 定位時各倉庫的 commit:${Object.entries(data.basedOn).map(([k, v]) => `${k} ${v.slice(0, 10)}`).join("、")}`, `- 規格的雜湊：${data.specHash.slice(0, 16)}…`, "", "| 技能 | 版本 |", "|---|---|", ...Object.entries(skills).map(([k, v]) => `| \`${k}\` | ${v} |`), ""].join("\n");
  md = md.replace(/\n## 現在的基準[\s\S]*?(?=\n## 歷史|$)/, "");
  const hist = /\n## 歷史\n([\s\S]*)$/.exec(md);
  const head = md.replace(/\n## 歷史\n[\s\S]*$/, "").replace(/\s*$/, "");
  const prev = old ? `### ${old.tag}(${old.at},${old.computer})\n${Object.entries(old.skills || {}).map(([k, v]) => `- ${k} ${v}`).join("\n")}\n\n` : "";
  writeText(mf, `${head}\n\n## 現在的基準\n\n${section}\n## 歷史\n${prev}${hist ? hist[1] : ""}`.replace(/\n{3,}/g, "\n\n"));
  writeJson(jf, data);
  if (findDevice(computerName())) updateDevice(computerName(), 4, (v) => (v.includes(tag) ? v : `${v ? v + ";" : ""}版本定位 ${tag}（${today()}）`));
  cfg.phase = "running";
  saveConfig(cfg);
  logConsent(`版本定位 ${tag}`, said);
  // commit 基準檔（限定路徑，kh 自己的登記），再打標籤
  const commits = [];
  for (const r of rs) {
    const all = ["doc/_基準.json", "doc/_基準.md", "doc/_設備.md", "doc/_logs", CONFIG_FILE];
    const present = all.filter((p) => (p.startsWith("doc/") ? rs.find((x) => x.key === "notes") || rs[0] : rs[0]) === r).map((p) => (r.key === "notes" ? p.slice(4) : p)).filter((p) => exists(path.join(r.dir, p)));
    if (present.length) {
      kgit(r.dir, "add", "--", ...present);
      if (gitLines(r.dir, "diff", "--cached", "--name-only", "--", ...present).length) {
        const c = kgit(r.dir, "commit", "-m", `baseline: ${tag}（版本定位，${computerName()}）`, "--", ...present);
        if (!c.ok) die(`${r.label} commit 基準檔失敗：\n${c.out}${c.err}`, 1);
      }
    }
    const t = git(r.dir, "tag", "-a", tag, "-m", `版本定位 ${tag}(${data.at},${computerName()})`);
    if (!t.ok) die(`${r.label} 打標籤失敗：${t.err}`, 1);
    commits.push(`${r.label} ${gitOut(r.dir, "rev-parse", "--short", "HEAD")}`);
  }
  ok(`版本定位 ${tag} 完成：${commits.join("、")}；phase 改成 running（全部門檻生效；主線從現在起只收合併）`);
  say(`  寫了 doc/_基準.json、doc/_基準.md，設備表記了這次定位，每個倉庫都打了標籤（基準檔和標籤都在上面那個 commit：${commits.join("、")}，已經進了主線）。`);
  say("  正式運作的讀檔門檻從現在開始：總控自己也要重新認領（kh window claim control --window control），之後的關卡指令才跑得動。");
  if (rs.some((r) => gitLines(r.dir, "remote").includes("origin"))) {
    say("  主線和標籤還沒推上去。問使用者之後：");
    for (const r of rs) if (gitLines(r.dir, "remote").includes("origin")) say(`    kh push --repo ${r.key}${r.key === "code" || !cfg.rules.autoPushNotes ? ' --said "<使用者原話>"' : ""} --window control`);
  }
  say(`\n— 你是${win ? windowName(cfg, win) : "（開工中，沒說是哪個窗口）"}|版本定位 ${tag} 完成，phase = running|下一步：每個角色開一個對話，第一件事 kh window claim <自己的 id> --window <自己的 id>；第一張工單走完整流程`);
  return 0;
}
