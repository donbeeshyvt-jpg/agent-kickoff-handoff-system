// 共用核心：找專案根目錄、讀設定檔 / 標記檔、git、路徑比對、時間、輸出、封條。
// 零依賴，Node 18 以上。所有指令和 git 檢查都只從這裡拿基本功能。
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const CONFIG_FILE = "kickoff.config.json";
export const MARKER_FILE = ".kickoff-computer.json";
export const RUNTIME_DIR = ".kickoff";
export const SCHEMA = 2;
export const BASIC_WINDOWS = ["control", "control-assistant", "planner", "product-manager", "engineer-lead", "engineer-support", "frontend-engineer"];
/** kh 自己在主線上做的 commit，訊息一律用這幾個開頭（C23 和提交檢查用它認） */
export const KH_SUBJECTS = ["紀錄:", "baseline:", "收分支:"];
/** 指令自己寫的現況檔：主電腦上直接由 kh 登記進主線，不走分支（走分支會跟主線上新寫的互相衝突） */
export const BOOKKEEPING = ["doc/data/todo/**", "doc/_logs/**", "doc/_設備.md", "docs/CONVERSATION_LOG.md"];
/** 只能由指令寫的檔（kh submit 的範圍檢查認這份：誰送都可以帶） */
export const COMMAND_WRITTEN = ["doc/data/todo/**", "docs/CONVERSATION_LOG.md", "doc/data/test-evidence/**", "doc/data/reviews/**/review.json", "doc/_基準.json", "doc/_基準.md", "doc/data/specs/verify.json", "doc/_logs/**", "doc/_設備.md", "doc/_大檔案索引.md", "doc/data/outputs/control/pr/**"];

// ---------- 專案根目錄 ----------
const HERE = path.dirname(fileURLToPath(import.meta.url));
/** 從指定位置往上找 kickoff.config.json；找不到就用腳本自己的位置推（tools/kickoff/lib → 往上三層） */
export function findRoot(start = process.env.KICKOFF_ROOT || process.cwd()) {
  let d = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(d, CONFIG_FILE))) return d;
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  const fromScript = path.resolve(HERE, "..", "..", "..");
  if (fs.existsSync(path.join(fromScript, CONFIG_FILE))) return fromScript;
  return null;
}
export const ROOT = findRoot();

export function needRoot() {
  if (!ROOT) die(`找不到 ${CONFIG_FILE}。請在專案根目錄（或它的子資料夾）執行；還沒開工就先把開工包複製進專案。`, 2);
  return ROOT;
}

// ---------- 輸出 ----------
export const say = (s = "") => process.stdout.write(s + "\n");
export const ok = (s) => say(`  ✓ ${s}`);
export const warn = (s) => say(`  ? ${s}`);
export const bad = (s, fix) => say(`  ✖ ${s}${fix ? `\n    修法：${fix}` : ""}`);
export function die(msg, code = 1) {
  process.stderr.write(`✖ ${msg}\n`);
  process.exit(code);
}
/** 被擋下來：一定印「為什麼」和「下一步」 */
export function block(why, next, code = 1) {
  process.stderr.write(`✖ ${why}\n  下一步：${next}\n`);
  process.exit(code);
}

// ---------- 檔案 ----------
export const P = (...seg) => path.join(needRoot(), ...seg);
export const exists = (f) => fs.existsSync(f);
const stripBom = (t) => (t.charCodeAt(0) === 0xfeff ? t.slice(1) : t);
export function readText(f, fallback = null) {
  try {
    return stripBom(fs.readFileSync(f, "utf8"));
  } catch {
    return fallback;
  }
}
export function writeText(f, text) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text, "utf8");
}
export function appendText(f, text) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.appendFileSync(f, text, "utf8");
}
export function readJson(f, fallback = null) {
  const t = readText(f);
  if (t == null) return fallback;
  try {
    return JSON.parse(t);
  } catch {
    return fallback;
  }
}
export const writeJson = (f, obj) => writeText(f, JSON.stringify(obj, null, 2) + "\n");
/** 絕對路徑 → 相對專案根目錄、正斜線。不在專案裡回 null */
export function rel(abs, root = needRoot()) {
  const r = path.relative(root, path.resolve(root, abs));
  if (!r || r.startsWith("..") || path.isAbsolute(r)) return r === "" ? "" : null;
  return r.split(path.sep).join("/");
}
export function walk(dir, { skip = [".git", "node_modules", RUNTIME_DIR, "__pycache__"] } = {}) {
  const out = [];
  if (!exists(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.includes(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(full, { skip }));
    else if (e.isFile()) out.push(full);
  }
  return out;
}
export const sha256 = (text) => crypto.createHash("sha256").update(text).digest("hex");
export function md5File(f) {
  const h = crypto.createHash("md5");
  h.update(fs.readFileSync(f));
  return h.digest("hex");
}
/** 文字正規化之後的雜湊：換行一律當成 LF、去掉 BOM（同一份內容在不同電腦、不同換行設定下要算出同一個值） */
export const normText = (t) => stripBom(String(t ?? "")).replace(/\r\n/g, "\n");
export const hashText = (t) => sha256(normText(t));
/** 檔案內容的雜湊（文字檔先正規化換行；二進位檔照原樣）；檔案不在回空字串 */
export function hashFile(f) {
  let buf;
  try {
    buf = fs.readFileSync(f);
  } catch {
    return "";
  }
  return looksBinary(buf) ? sha256(buf) : hashText(buf.toString("utf8"));
}

// ---------- 封條（指令寫的 JSON 檔，手改了會對不上） ----------
const SEAL_SALT = "kickoff-seal-v2";
/** 物件型的檔（todo.json、verify.json、_基準.json）：seal = 內容（不含 seal）的雜湊 */
export function sealObject(obj) {
  const { seal, ...rest } = obj;
  return { ...rest, seal: sha256(SEAL_SALT + JSON.stringify(rest)) };
}
export function sealOk(obj) {
  if (!obj || typeof obj !== "object" || !obj.seal) return false;
  const { seal, ...rest } = obj;
  return seal === sha256(SEAL_SALT + JSON.stringify(rest));
}
/** 陣列型的檔（evidence.json、review.json）：每一筆的 seal 串著前一筆的 seal */
export function sealChainAppend(list, entry) {
  const prev = list.length ? list[list.length - 1].seal || "" : "";
  const { seal, ...rest } = entry;
  list.push({ ...rest, seal: sha256(SEAL_SALT + prev + JSON.stringify(rest)) });
  return list;
}
/** 回第一個對不上的位置（從 0 算）；全部對得上回 -1。最前面沒有 seal 的舊紀錄不算錯，有了 seal 之後就每一筆都要有 */
export function sealChainBroken(list) {
  if (!Array.isArray(list)) return 0;
  let prev = "";
  let started = false;
  for (let i = 0; i < list.length; i++) {
    const e = list[i] || {};
    if (!e.seal) {
      if (started) return i;
      continue;
    }
    started = true;
    const { seal, ...rest } = e;
    if (seal !== sha256(SEAL_SALT + prev + JSON.stringify(rest))) return i;
    prev = seal;
  }
  return -1;
}

// ---------- 時間 ----------
const pad = (n, w = 2) => String(n).padStart(w, "0");
export function now(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const nowSec = (d = new Date()) => `${now(d)}:${pad(d.getSeconds())}`;
export const today = (d = new Date()) => now(d).slice(0, 10);
export const stamp = (d = new Date()) => nowSec(d).replace(/[-: ]/g, "").replace(/^(\d{8})(\d{6})$/, "$1-$2");
export const mmdd = (d = new Date()) => `${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
/** 「YYYY-MM-DD HH:MM(:SS)」→ 毫秒；讀不懂回 NaN */
export function parseTime(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(s || ""));
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime() : NaN;
}
/** 測試用：KICKOFF_NOW_OFFSET_HOURS 可以把「現在」往後撥（只影響認領有沒有過期、交辦有沒有超過一天的判斷） */
export const nowMs = () => Date.now() + (parseFloat(process.env.KICKOFF_NOW_OFFSET_HOURS || "0") || 0) * 3600000;

// ---------- 參數 ----------
/** --key value / --flag / 位置參數 / `--` 之後全部原樣放 rest */
export function parseArgs(argv) {
  const flags = {};
  const pos = [];
  let rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") {
      rest = argv.slice(i + 1);
      break;
    }
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const eq = k.indexOf("=");
      if (eq > 0) flags[k.slice(0, eq)] = k.slice(eq + 1);
      else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        // 同一個選項給兩次（例 --order WO-0001 --order WO-0002）：用逗號接起來
        const v = argv[++i];
        flags[k] = typeof flags[k] === "string" ? `${flags[k]},${v}` : v;
      } else flags[k] = true;
    } else pos.push(a);
  }
  return { flags, pos, rest };
}
export function need(flags, key, hint) {
  const v = flags[key];
  if (v === undefined || v === true || String(v).trim() === "") die(`少了 --${key}${hint ? `（${hint}）` : ""}`, 2);
  return String(v);
}
export const opt = (flags, key, fallback = "") => (flags[key] === undefined || flags[key] === true ? fallback : String(flags[key]));

// ---------- 執行外部程式 ----------
// Windows 上 core.autocrlf=true 時，git 每個檔都印一行「LF will be replaced by CRLF」（只是提醒，不影響實際行為），
// 會把 kh 印的東西洗掉。kh 呼叫 git 時用 core.safecrlf=false 關掉這個提醒（換行照樣轉換），漏網的那幾行也濾掉。
const CRLF_NOISE = /^warning: (?:in the working copy of .*?, )?(?:LF|CRLF) will be replaced by (?:CRLF|LF).*$|^The file will have its original line endings in your working directory\.?$/;
const dropCrlfNoise = (t) => t.split("\n").filter((l) => !CRLF_NOISE.test(l.trim())).join("\n");
export function run(cmd, args = [], opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, windowsHide: true, ...opts });
  const errText = (r.stderr || "").replace(/\r\n/g, "\n");
  return {
    ok: !r.error && r.status === 0,
    code: r.error ? -1 : r.status,
    out: (r.stdout || "").replace(/\r\n/g, "\n"),
    err: (cmd === "git" ? dropCrlfNoise(errText) : errText) + (r.error ? String(r.error.message || r.error) : ""),
  };
}
export const hasTool = (name, arg = "--version") => run(name, [arg]).ok;
/** kh 呼叫 git 時固定帶的設定：路徑不轉義（中文檔名照原樣印）、不印換行轉換的提醒 */
export const GIT_OPTS = ["-c", "core.quotepath=false", "-c", "core.safecrlf=false"];
/** git 指令 */
export function git(dir, ...args) {
  return run("git", [...GIT_OPTS, "-C", dir, ...args]);
}
/** kh 裝的四個 git 檢查（契約 §11.2）：提交檢查、推送檢查、合併前檢查、合併後檢查（只提醒）。kh hooks install / init / computer setup 都裝這四個，kh doctor 和 C14 都檢查這四個 */
export const GIT_HOOKS = ["pre-commit", "pre-push", "pre-merge-commit", "post-merge"];
export const GIT_HOOK_NAMES = { "pre-commit": "提交檢查", "pre-push": "推送檢查", "pre-merge-commit": "合併前檢查", "post-merge": "合併後檢查" };
/** kh 自己做的 git 動作（合併、登記、基準）：帶 KH_INTERNAL=1，提交檢查、合併前檢查、合併後檢查認得 */
export function kgit(dir, ...args) {
  return run("git", [...GIT_OPTS, "-C", dir, ...args], { env: { ...process.env, KH_INTERNAL: "1" } });
}
/**
 * 不真的 commit，照提交檢查的規則跑一次（規則在 tools/kickoff/git-hooks/run.mjs）：
 *   rangeCheck(倉庫，base, head)：把 base 到 head 的全部改動當成一次提交來檢查（kh receive、C23 用）
 *   previewCheck(倉庫，要送的檔)：用一份暫存索引（HEAD + 這些檔）預演 kh submit 那一次 commit
 * 回 { ok, out }；out 是提交檢查印的字（被擋時有每一項和修法）。
 */
const HOOK_RUNNER = path.join(HERE, "..", "git-hooks", "run.mjs");
function hookRun(dir, args, env = {}) {
  const e = { ...process.env, ...env };
  delete e.KH_INTERNAL;
  const r = run(process.execPath, [HOOK_RUNNER, ...args], { env: e, cwd: dir });
  return { ok: r.code === 0, out: (r.out + r.err).trim() };
}
export const rangeCheck = (dir, base, head) => hookRun(dir, ["pre-commit-range", dir, base, head]);
export function previewCheck(dir, paths) {
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kh-preview-")), "index");
  try {
    const env = { GIT_INDEX_FILE: tmp };
    const g2 = (...a) => run("git", [...GIT_OPTS, "-C", dir, ...a], { env: { ...process.env, ...env } });
    const rt = hasHead(dir) ? g2("read-tree", "HEAD") : g2("read-tree", "--empty");
    if (!rt.ok) return { ok: false, out: `預演沒辦法開始（建暫存索引失敗）：${rt.err.split("\n")[0]}` };
    if (paths.length) {
      const a = g2("add", "-A", "--", ...paths);
      if (!a.ok) return { ok: false, out: `預演沒辦法開始（git add 失敗）：${(a.err || a.out).split("\n")[0]}` };
    }
    return hookRun(dir, ["pre-commit-preview", dir], env);
  } finally {
    fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
  }
}
export const isRepo =(dir) => exists(path.join(dir, ".git")) && git(dir, "rev-parse", "--git-dir").ok;
/** 這個倉庫的 git 檢查實際放在哪（會照 core.hooksPath 和 worktree 的設定，不一定是 .git/hooks） */
export function hooksDir(dir) {
  const p = git(dir, "rev-parse", "--git-path", "hooks").out.trim() || path.join(".git", "hooks");
  return path.resolve(dir, p);
}
/** 有追蹤的檔裡還沒 commit 的改動（不含沒追蹤的新檔） */
export const trackedChanges = (dir) => git(dir, "status", "--porcelain", "--untracked-files=no").out.split("\n").filter(Boolean);
export const gitOut = (dir, ...args) => git(dir, ...args).out.trim();
export function gitLines(dir, ...args) {
  return git(dir, ...args).out.split("\n").map((s) => s.trimEnd()).filter(Boolean);
}
export const curBranch = (dir) => gitOut(dir, "branch", "--show-current");
export const hasHead = (dir) => git(dir, "rev-parse", "-q", "--verify", "HEAD").ok;
/** 實際被改的檔：有追蹤的改動 + 沒追蹤的新檔（每個檔一筆）；回 [{ code, path }],path 相對那個倉庫 */
export function dirtyFiles(dir) {
  return git(dir, "status", "--porcelain", "--untracked-files=all").out.split("\n").filter(Boolean).map((l) => {
    let p = l.slice(3);
    if (p.includes(" -> ")) p = p.split(" -> ").pop();
    return { code: l.slice(0, 2), path: p.replace(/^"|"$/g, "") };
  });
}
/** 用 shell 跑一整行指令（給 checks.* 和 kh test 用）；回傳結束代碼和輸出 */
export function runShell(line, cwd = needRoot()) {
  const r = spawnSync(line, { shell: true, cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, windowsHide: true });
  return { code: r.error ? -1 : r.status ?? -1, out: (r.stdout || "") + (r.stderr || "") + (r.error ? `\n${r.error.message}` : "") };
}

// ---------- 設定檔 ----------
const PERSONA_INDEX = "doc/skills/_shared/人格/00-分流與旗標.md";
export function defaultWindows(cfg = {}) {
  const src = (cfg.paths?.src || ["src"]).map((p) => `${p}/**`);
  const tests = (cfg.paths?.tests || ["tests"]).map((p) => `${p}/**`);
  return [
    // 總控：開工流程要總控寫開工訪談的紀錄（doc/data/specs/開工訪談.md），所以單獨列這一個檔（doc/data/specs/ 其他的歸規劃師）
    { id: "control", name: "總控", canEdit: ["docs/**", "AGENTS.md", CONFIG_FILE, "doc/data/work-orders/**", "doc/data/**/README.md", "doc/data/specs/開工訪談.md"], git: true, personas: [1, 2, 11], requiredReads: [PERSONA_INDEX], tier: DEFAULT_TIERS.control },
    {
      id: "control-assistant",
      name: "總控助理",
      canEdit: ["docs/CONTROL_NOTES.md", "doc/skills/README.md", "doc/skills/_shared/**", "doc/_設備.md", "doc/_基準.md", "doc/_logs/**", "doc/_大檔案索引.md", "doc/secrets/**"],
      git: false,
      personas: [3, 12],
      requiredReads: [],
      tier: DEFAULT_TIERS["control-assistant"],
    },
    {
      id: "planner",
      name: "開工單規劃師",
      canEdit: [".spec-work/**", "docs/features/**", "docs/loops/**", "docs/REQUIREMENTS.md", "docs/ARCHITECTURE.md", "docs/DECISION_LOG.md", "docs/DEV_METHOD.md", "doc/data/work-orders/**", "doc/data/specs/**"],
      git: false,
      personas: [4, 5, 6],
      requiredReads: ["doc/skills/planner/規格包/00-索引與總流程.md", "doc/skills/planner/迴圈包/00-索引與判定.md", PERSONA_INDEX],
      tier: DEFAULT_TIERS.planner,
    },
    { id: "product-manager", name: "程式產品經理", canEdit: ["doc/data/reviews/**", "doc/data/design/reviews/**", "docs/PRODUCT_REVIEW.md"], git: false, personas: [8, 10], requiredReads: ["doc/skills/product-manager/驗證包/00-索引.md"], tier: DEFAULT_TIERS["product-manager"] },
    { id: "engineer-lead", name: "主工程師", canEdit: [...src, "docs/CODE_INDEX.md", "docs/DEV_LOG.md", "docs/DECISION_LOG.md"], git: false, personas: [7, 9], requiredReads: [], tier: DEFAULT_TIERS["engineer-lead"] },
    // 副工程師：人工檢查的截圖和紀錄放 doc/data/test-evidence/WO-NNNN/（evidence.json 有封條，手改會被抓到）
    { id: "engineer-support", name: "副工程師", canEdit: [...tests, "docs/TEST_REPORT.md", "docs/SELF_CHECK.md", "doc/data/test-evidence/**"], git: false, personas: [8, 10, 9], requiredReads: [], tier: DEFAULT_TIERS["engineer-support"] },
    {
      id: "frontend-engineer",
      name: "前端工程師",
      canEdit: [...src, "docs/DESIGN_SYSTEM.md", "docs/CODE_INDEX.md", "docs/DEV_LOG.md", "docs/DECISION_LOG.md", "doc/data/design/**", "doc/data/reviews/**/美術檢查.md"],
      git: false,
      personas: [7, 5, 9],
      requiredReads: ["doc/skills/frontend-engineer/美術包/00-索引與流程.md"],
      tier: DEFAULT_TIERS["frontend-engineer"],
    },
  ];
}
/**
 * 模型層級（只是建議誰來跑，不影響任何門檻；唯一會擋的是 kh dispatch --tier light 的那幾棒）。
 * modelTiers：這次用的 AI 工具三個層級各對到哪個模型（使用者在開工訪談說，預設空字串）；窗口的 tier：這個角色建議用哪一級。
 */
export const MODEL_TIER_KEYS = ["strong", "mid", "light"];
export const DEFAULT_MODEL_TIERS = () => ({ strong: "", mid: "", light: "" });
export const DEFAULT_TIERS = { control: "mid", "control-assistant": "mid", planner: "strong", "product-manager": "strong", "engineer-lead": "mid", "engineer-support": "mid", "frontend-engineer": "mid" };
/** 擴充角色（kh window add 沒帶 --tier）的預設層級 */
export const DEFAULT_EXTRA_TIER = "mid";
export const DEFAULT_RULES = {
  gitWindows: ["control"],
  receiveWindows: ["control"],
  mainProtected: true,
  requireOrderForSrc: true,
  tddGate: true,
  specGate: true,
  allowLiteSpec: false,
  loopGate: true,
  dispatchGate: true,
  readGate: true,
  claimHours: 8,
  pmGate: true,
  uiGate: true,
  todoGate: true,
  autoPushNotes: true,
  bigFileMB: 50,
  noSimplifiedChinese: true,
};
export class ConfigError extends Error {}
/** soft = true：設定檔壞了就丟 ConfigError（給 git 檢查用，不能讓整個程序直接結束） */
export function loadConfig(root = needRoot(), { soft = false } = {}) {
  const f = path.join(root, CONFIG_FILE);
  const cfg = readJson(f);
  if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) {
    if (soft) throw new ConfigError(`${CONFIG_FILE} 讀不到或不是合法的 JSON`);
    die(`${CONFIG_FILE} 讀不到或不是合法的 JSON`, 2);
  }
  cfg.schema ||= 1;
  cfg.project ||= { name: path.basename(root), slug: "project" };
  cfg.phase ||= "kickoff";
  cfg.docMode ||= "same-repo";
  cfg.mainBranch ||= "main";
  cfg.branchPrefix ||= "work";
  cfg.paths ||= {};
  cfg.paths.src ||= ["src"];
  cfg.paths.tests ||= ["tests"];
  cfg.paths.ui ||= [];
  cfg.checks = { test: "", build: "", lint: "", ...(cfg.checks || {}) };
  cfg.agentTools ||= [];
  // 模型層級（只是建議，不影響門檻）：舊設定檔沒有就當成三個都沒填；kh init 會把欄位寫進檔裡
  if (!cfg.modelTiers || typeof cfg.modelTiers !== "object" || Array.isArray(cfg.modelTiers)) cfg.modelTiers = DEFAULT_MODEL_TIERS();
  cfg.windows ||= defaultWindows(cfg);
  for (const w of cfg.windows) {
    w.canEdit ||= [];
    w.personas ||= [];
    w.requiredReads ||= [];
  }
  cfg.rules = { ...DEFAULT_RULES, ...(cfg.rules || {}) };
  cfg.optional = { discord: false, age: false, ...(cfg.optional || {}) };
  cfg.optional.cloud = { enabled: false, backend: "folder", remote: "", ...(cfg.optional.cloud || {}) };
  return cfg;
}
/** 舊版設定檔（schema 1）只能跑 init / doctor / check / help；其他指令先升級 */
export function needSchema(cfg) {
  if (cfg.schema !== SCHEMA) block(`${CONFIG_FILE} 還是舊版（schema ${cfg.schema}）。這一版的角色和門檻跟舊版不一樣，要先升級才能用。`, "kh init --dry-run 看它會改什麼，確認後 kh init", 1);
}
export const saveConfig = (cfg, root = needRoot()) => writeJson(path.join(root, CONFIG_FILE), cfg);
export const windowOf = (cfg, id) => cfg.windows.find((w) => w.id === id) || null;
export function needWindow(cfg, id) {
  const w = windowOf(cfg, id);
  if (!w) die(`沒有這個窗口：${id}。現有：${cfg.windows.map((x) => x.id).join("、")}`, 2);
  return w;
}
export const windowName = (cfg, id) => {
  const w = windowOf(cfg, id);
  return w ? `${w.name}（${id}）` : id;
};
/** 這個窗口可以改的全部 glob（設定檔的 canEdit + 固定可改的自己的資料夾） */
export function editGlobs(w) {
  return [...(w.canEdit || []), `doc/skills/${w.id}/**`, `doc/data/outputs/${w.id}/**`, `doc/data/scratch/${w.id}/**`];
}

// ---------- 倉庫 ----------
export function repos(cfg, root = needRoot()) {
  const list = [{ key: "code", dir: root, label: "程式倉庫", prefix: "" }];
  if (cfg.docMode === "nested-repo") list.push({ key: "notes", dir: path.join(root, "doc"), label: "筆記倉庫（doc/）", prefix: "doc/" });
  return list;
}
/** 專案相對路徑屬於哪個倉庫；回 { repo, path（相對那個倉庫） } */
export function repoOf(cfg, relPath, root = needRoot()) {
  const rs = repos(cfg, root);
  const notes = rs.find((r) => r.key === "notes");
  if (notes && (relPath === "doc" || relPath.startsWith("doc/"))) return { repo: notes, path: relPath.slice(4) };
  return { repo: rs[0], path: relPath };
}
/**
 * kh 自己的登記：把指令寫的現況檔（交辦清單、收發紀錄、設備表、對話紀錄，加上 extra）限定路徑 commit 進主線。
 * 只在主電腦、而且人在主線上的時候做；別台電腦的這些檔跟著它送的分支走。回有沒有 commit。
 */
export function commitInternal(cfg, msg, extra = []) {
  if (marker() && !isMain()) return false;
  let did = false;
  const wanted = ["doc/data/todo", "doc/_logs", "doc/_設備.md", "docs/CONVERSATION_LOG.md", ...extra];
  for (const r of repos(cfg)) {
    if (!isRepo(r.dir) || !hasHead(r.dir) || curBranch(r.dir) !== cfg.mainBranch) continue;
    const paths = wanted.filter((p) => repoOf(cfg, p).repo.key === r.key).map((p) => repoOf(cfg, p).path).filter((p) => exists(path.join(r.dir, p)));
    if (!paths.length) continue;
    kgit(r.dir, "add", "--", ...paths);
    if (!gitLines(r.dir, "diff", "--cached", "--name-only", "--", ...paths).length) continue;
    const c = kgit(r.dir, "commit", "-m", KH_SUBJECTS.some((s) => msg.startsWith(s)) ? msg : `紀錄:${msg}`, "--", ...paths);
    if (c.ok) did = true;
    else warn(`紀錄沒 commit 成功（${r.label}）：${(c.err || c.out).split("\n").filter(Boolean)[0] || ""}`);
  }
  return did;
}

// ---------- 電腦標記 ----------
export function marker(root = needRoot()) {
  return readJson(path.join(root, MARKER_FILE));
}
export const isMain = (root = needRoot()) => marker(root)?.main === true;
/** 已經做過設備綁定、而且不是主電腦（還沒綁定的開工階段不算別台：那時候交辦、對話紀錄照主電腦的方式記） */
export const isOtherComputer = (root = needRoot()) => !!marker(root) && !isMain(root);
export const computerName = (root = needRoot()) => marker(root)?.name || "（還沒設定）";
/** 分支名 / 頻道名用的安全名字：小寫、空白變 -、去掉不能當分支名的字 */
export function safeName(s) {
  return String(s).trim().toLowerCase().replace(/\s+/g, "-").replace(/[~^:?*\[\]\\\/@{}<>|"'`]+/g, "").replace(/\.+$/, "").replace(/^-+|-+$/g, "");
}
export function needMain(what) {
  if (!isMain()) block(`這台（${computerName()}）不是主電腦，不能${what}。`, "別台電腦做完的東西用 kh submit 送分支，由主電腦的總控合併");
}

// ---------- glob ----------
export function globToRe(glob) {
  let re = "";
  const g = glob.replace(/\\/g, "/").replace(/^\.\//, "");
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === "*") {
      if (g[i + 1] === "*") {
        i++;
        if (g[i + 1] === "/") {
          i++;
          re += "(?:.*/)?";
        } else re += ".*";
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, process.platform === "win32" ? "i" : "");
}
export function matchAny(p, globs) {
  const s = String(p).replace(/\\/g, "/").replace(/^\.\//, "");
  return (globs || []).some((g) => g && globToRe(String(g).trim()).test(s));
}
export const splitList = (v) => String(v || "").split(",").map((s) => s.trim()).filter(Boolean);
export const underAny = (p, dirs) => matchAny(p, (dirs || []).map((d) => `${String(d).replace(/\/+$/, "")}/**`));
/** 兩個 glob 有沒有可能指到同一個檔（用固定的開頭比；寧可說有） */
export function globsOverlap(a, b) {
  const A = String(a).replace(/\\/g, "/");
  const B = String(b).replace(/\\/g, "/");
  const wild = (g) => /[*?]/.test(g);
  if (!wild(A)) return matchAny(A, [B]);
  if (!wild(B)) return matchAny(B, [A]);
  const head = (g) => g.slice(0, g.search(/[*?]/)).toLowerCase();
  return head(A).startsWith(head(B)) || head(B).startsWith(head(A));
}

// ---------- frontmatter（單行 key: value） ----------
export function parseFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text || "");
  if (!m) return { data: {}, body: text || "", has: false };
  const data = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i <= 0 || /^\s/.test(line)) continue;
    data[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { data, body: text.slice(m[0].length), has: true };
}
export function withFrontmatter(data, body) {
  const head = Object.entries(data).map(([k, v]) => `${k}: ${v ?? ""}`).join("\n");
  return `---\n${head}\n---\n${body.startsWith("\n") ? body : "\n" + body}`;
}

// ---------- 中文標點（文件可能是半形，也可能是全形） ----------
// 開工包的文件用全形的中文標點（，：；？！），舊專案的檔還是半形。拿文件的字跟指令裡的常數（節名、表頭、欄位名）比的時候，
// 一律先過 punctKey，兩種都認。
const FULL_TO_HALF = { "，": ",", "：": ":", "；": ";", "（": "(", "）": ")", "？": "?", "！": "!" };
/** 全形的 ，：；？！ 換成半形（一個字換一個字，長度不變） */
export const halfPunct = (s) => String(s ?? "").replace(/[，：；（）？！]/g, (c) => FULL_TO_HALF[c]);
/** 比對用的樣子：標點換成半形、標點後面和左括號前面的空白拿掉、頭尾空白拿掉（「(a) 會」和「（a）會」一樣） */
export const punctKey = (s) => halfPunct(s).replace(/([,:;()?!])[ \t]+/g, "$1").replace(/[ \t]+\(/g, "(").trim();
/** 兩段字只差在中文標點是半形還是全形（和標點旁邊的空白）：當成一樣 */
export const samePunct = (a, b) => punctKey(a) === punctKey(b);
/** 一段固定的字 → 正規表示式的字串：裡面的 ,:;?! 半形全形都認，標點前後可以有空白 */
export function punctPattern(s) {
  const HALF_TO_FULL = { ",": "，", ":": "：", ";": "；", "(": "（", ")": "）", "?": "？", "!": "！" };
  let out = "";
  for (const c of halfPunct(s)) out += HALF_TO_FULL[c] ? `[ \\t]*[\\${c}${HALF_TO_FULL[c]}][ \\t]*` : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return out;
}
/** 這一行是不是「## 標題」（標題後面可以接空白 / 括號說明 / 冒號；半形全形都認） */
export function isHeading(line, heading, level = 2, { space = true } = {}) {
  const want = punctKey("#".repeat(level) + " " + heading);
  const t = punctKey(line);
  if (!t.startsWith(want)) return false;
  const tail = t.slice(want.length);
  return tail === "" || (space ? /^[\s(:]/ : /^[(:]/).test(tail);
}

// ---------- 待澄清標記 ----------
/** 待澄清標記：出現就擋，沒有例外（規格門檻、kh check C02 都用這一個判斷）。
 *  1. 比對前先正規化：NFKC（全形英數、全形空白、全形連字號變半形）、拿掉零寬字元（U+200B ~ U+200D、U+2060、U+FEFF、U+00AD）、
 *     拿掉 * _ ~ 反引號 反斜線（粗體、底線、刪除線、程式碼的記號）。
 *     常見的 HTML 空白實體（&nbsp; &#160; &ensp; &emsp;，不分大小寫）先換成一個空白。
 *     再拿掉 HTML 標籤（<b>、<br>、<span …>；拿掉和不拿掉兩種都找）、數字實體（&#NNN; &#xHH;）換成對應的字、
 *     其他具名實體換成一個空白、NFKD 之後拿掉組合用的附加符號。
 *  2. 正規化之後不分大小寫找 NEED（S 可有可無）和 CLARIFICATION：中間可以沒有東西，可以是不限個數的空白（含換行）、連字號或破折號，
 *     或是最多 8 個不是英文字母的字元（例 . / 數字、標點）。中間夾英文單字（NEEDS MORE CLARIFICATION）、
 *     拼錯、用別的文字的相似字母冒充的認不到（文件「擋不到的地方」有寫）。
 *  3. 找得到就是待澄清標記：前面有沒有否定詞、後面寫什麼、在 HTML 註解、程式碼區塊、刪除線、表格裡，都一樣算。
 *  不去猜一句話是不是在說「沒有了」；要寫「已經沒有待澄清的事」，就寫「沒有待澄清的標記」（不寫那個英文詞）。 */
export const CLARIFY_RE = /NEEDS?(?:[\s\-\u2010-\u2015\u2212]*|[^A-Za-z]{0,8})CLARIFICATION/gi;
const CLARIFY_STRIP = /[\u200B-\u200D\u2060\uFEFF\u00AD*_~\`\\]/g;
const CLARIFY_ENTITIES = /&(?:nbsp|#160|ensp|emsp);/gi;
/** 數字實體（十進位 &#NNN;、十六進位 &#xHH;）換成對應的字；換出來是換行一類的字換成空白（換行數不變）；其他具名實體（&thinsp; 這類）換成一個空白 */
const CLARIFY_NUM_ENTITY = /&#(?:[xX]([0-9A-Fa-f]{1,6})|([0-9]{1,7}));/g;
const CLARIFY_NAMED_ENTITY = /&[A-Za-z][A-Za-z0-9]{1,31};/g;
const LINE_BREAKS = [10, 11, 12, 13, 0x85, 0x2028, 0x2029];
const decodeNum = (m, hex, dec) => {
  const n = hex ? parseInt(hex, 16) : parseInt(dec, 10);
  if (!Number.isFinite(n) || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff) || LINE_BREAKS.includes(n)) return " ";
  return String.fromCodePoint(n);
};
/** HTML 標籤（< 到 >，含 <br>、<b>、<span …>）拿掉；標籤裡的換行留著（換行數不變） */
const CLARIFY_TAG = /<[^<>]*>/g;
const dropTags = (s) => s.replace(CLARIFY_TAG, (m) => m.replace(/[^\n]/g, ""));
/** 比對用的樣子（換行的數量不變，所以第幾行跟原文一樣）。tags：要不要拿掉 HTML 標籤 */
export const clarifyNormalize = (text, { tags = true } = {}) => {
  let s = String(text ?? "");
  if (tags) s = dropTags(s);
  s = s.replace(CLARIFY_ENTITIES, " ").replace(CLARIFY_NUM_ENTITY, decodeNum).replace(CLARIFY_NAMED_ENTITY, " ");
  // NFKC（全形變半形），再 NFKD 拆開、拿掉組合用的附加符號（\p{M}：組合底線、變音符號這類）
  return s.normalize("NFKC").normalize("NFKD").replace(/\p{M}/gu, "").replace(CLARIFY_STRIP, "");
};
/** 擋下來時多印的一句（C02 和規格門檻共用） */
export const CLARIFY_HINT = "這個英文詞只能拿來標還沒澄清的事。要寫『已經沒有待澄清的事』，請寫『沒有待澄清的標記』，不要寫出那個英文詞。";
/** 一段文字裡每一處待澄清標記：[{ line（從 1 算）, text（原文那一行，去頭尾空白） }] */
export function clarifyMarks(text) {
  const raw = String(text ?? "");
  const lines = raw.split("\n");
  // 拿掉 HTML 標籤和不拿掉的兩種都找（拿掉標籤時，寫在標籤裡面的那個詞會一起不見，所以兩種都看）；同一行取找到比較多處的那一種
  const per = new Map();
  for (const tags of [true, false]) {
    const t = clarifyNormalize(raw, { tags });
    const cnt = new Map();
    for (const m of t.matchAll(new RegExp(CLARIFY_RE.source, "gi"))) {
      const line = t.slice(0, m.index).split("\n").length;
      cnt.set(line, (cnt.get(line) || 0) + 1);
    }
    for (const [line, n] of cnt) per.set(line, Math.max(per.get(line) || 0, n));
  }
  const out = [];
  for (const line of [...per.keys()].sort((a, b) => a - b)) for (let i = 0; i < per.get(line); i++) out.push({ line, text: (lines[line - 1] || "").replace(/\r$/, "").trim() });
  return out;
}
export const hasClarifyMark = (text) => clarifyMarks(text).length > 0;
/** 擋下來時的說明：「第 N 行：…」（最多列 5 處）+ 那一句提示 */
export function clarifyDetail(text, file = "") {
  const ms = clarifyMarks(text);
  const list = ms.slice(0, 5).map((m) => `${file ? `${file} ` : ""}第 ${m.line} 行：${m.text.length > 80 ? m.text.slice(0, 77) + "..." : m.text}`).join("；");
  return `${list}${ms.length > 5 ? `；…共 ${ms.length} 處` : ""}。${CLARIFY_HINT}`;
}

// ---------- markdown ----------
export function splitRow(line) {
  if (!/^\s*\|.*\|\s*$/.test(line || "")) return null;
  return line.trim().slice(1, -1).split("|").map((s) => s.trim());
}
const isSep = (line) => /^\s*\|?\s*:?-{3,}/.test(line || "");
/** 取出第一個「表頭第一格 = firstHeader」的表格的資料列（每列是字串陣列） */
export function mdTable(text, firstHeader) {
  const hit = mdTables(text).find((t) => samePunct(t.header[0], firstHeader));
  return hit || { header: null, rows: [] };
}
/** 一段文字裡全部的表格：[{ header, rows }] */
export function mdTables(text) {
  const lines = (text || "").split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const header = splitRow(lines[i]);
    if (!header || !isSep(lines[i + 1])) continue;
    const rows = [];
    let j = i + 2;
    for (; j < lines.length; j++) {
      const c = splitRow(lines[j]);
      if (!c) break;
      rows.push(c);
    }
    out.push({ header, rows });
    i = j - 1;
  }
  return out;
}
/** 在「表頭第一格 = firstHeader」的表格最後加一列；找不到表格回 null */
export function mdTableAppend(text, firstHeader, cells) {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const c = splitRow(lines[i]);
    if (c && samePunct(c[0], firstHeader) && isSep(lines[i + 1])) {
      let j = i + 2;
      while (j < lines.length && splitRow(lines[j])) j++;
      lines.splice(j, 0, `| ${cells.join(" | ")} |`);
      return lines.join("\n");
    }
  }
  return null;
}
export const cell = (s) => String(s ?? "").replace(/\|/g, "/").replace(/\r?\n/g, " ").trim();
/** 拿掉 HTML 註解 */
export const noComments = (t) => String(t || "").replace(/<!--[\s\S]*?-->/g, "");
/** 某一節（## 標題；標題後面可以接括號說明；半形全形的標點都認）的內容，去掉註解；沒有那一節回 null */
export function mdSection(text, heading, level = 2, strip = noComments) {
  const lines = String(text || "").split(/\r?\n/);
  const at = lines.findIndex((l) => isHeading(l, heading, level));
  if (at < 0) return null;
  let end = at + 1;
  const stop = new RegExp(`^#{1,${level}} `);
  while (end < lines.length && !stop.test(lines[end])) end++;
  return strip(lines.slice(at + 1, end).join("\n")).trim();
}

// ---------- 個資 / 金鑰 ----------
export const maskEmail = (s) => String(s).replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "•••@•••");
export const SECRET_PATTERNS = [
  { name: "age 私鑰", re: /AGE-SECRET-KEY-1[0-9A-Z]{20,}/ },
  { name: "Discord Webhook 網址", re: /https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d{5,}\/[\w-]{20,}/ },
  { name: "私鑰區塊", re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/ },
  { name: "GitHub 權杖", re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}\b/ },
  { name: "AWS 金鑰", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "Google API 金鑰", re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: "Slack 權杖", re: /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/ },
  { name: "AI 服務的 API 金鑰", re: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}\b/ },
];
export function scanSecrets(text) {
  const hits = [];
  for (const p of SECRET_PATTERNS) if (p.re.test(text)) hits.push(p.name);
  return hits;
}
export const looksBinary = (buf) => buf.subarray(0, 8000).includes(0);
/** 使用者的一句話 → 可以記下來的版本（遮 Email、有像金鑰的字就不記內容、截短） */
export function safeQuote(text, max = 240) {
  let ex = maskEmail(String(text).replace(/\s+/g, " ").trim());
  if (scanSecrets(ex).length) ex = "（這一句有像金鑰的字，沒有記錄內容）";
  if (ex.length > max) ex = ex.slice(0, max - 3) + "...";
  return ex;
}

// ---------- 紀錄 ----------
/** 把使用者同意的原話記進 doc/_logs/收發紀錄.md（--said 一律走這裡） */
export function logConsent(action, said, extra = "") {
  // 收發紀錄只由主電腦寫（別台電腦的同意原話已經在工單紀錄、commit 訊息、PR 說明裡）。還沒設備綁定（開工中）時照寫。
  if (marker() && !isMain()) return;
  const f = P("doc", "_logs", "收發紀錄.md");
  if (!exists(f)) writeText(f, "# 收發紀錄\n\n> 指令自動寫。每一筆都有使用者當下同意的原話。不要手改舊的紀錄。\n\n| 時間 | 電腦 | 動作 | 使用者原話 | 補充 |\n|---|---|---|---|---|\n");
  appendText(f, `| ${nowSec()} | ${cell(computerName())} | ${cell(action)} | 「${cell(maskEmail(said))}」 | ${cell(extra)} |\n`);
}
/**
 * --said 一定要有。kind：
 *  "consent"（預設）= 使用者「當下」同意的原話；
 *  "instruction" = 使用者怎麼交代這件事的原話（kh submit 用：送分支本身不用再問一次同意，記的是他交代這件事時說的字）。
 */
export function needSaid(flags, what, kind = "consent") {
  const v = flags.said;
  if (v === undefined || v === true || !String(v).trim()) {
    if (kind === "instruction") die(`${what}需要使用者怎麼交代這件事的原話：--said "<他交代這件事時說的字>"。照他說的字填，不要自己改寫；找不到他交代的原話就先問他。`, 2);
    die(`${what}需要使用者「當下」同意的原話：--said "<他說的字>"。上一次的同意不能拿來這次用；沒有原話就先問他。`, 2);
  }
  const MIN_SAID = 2;
  if (String(v).trim().length < MIN_SAID && kind === "instruction") die(`--said 的原話太短：至少要 ${MIN_SAID} 個字（現在是「${String(v).trim()}」）。${what}要的是使用者怎麼交代這件事的原話：照他交代這件事時說的字填，不要自己改寫；找不到他交代的原話就先問他。`, 2);
  if (String(v).trim().length < MIN_SAID) die(`--said 的原話太短：至少要 ${MIN_SAID} 個字（現在是「${String(v).trim()}」）。照使用者說的字填，不要自己改寫；他只說了一個字（例：「好」），就在後面用括號附上他在回答什麼，例：--said "好（回答：要不要${what}）"。`, 2);
  return String(v).trim();
}
/**
 * 把使用者的一句話記進 docs/CONVERSATION_LOG.md；回 CONV 編號（檔案不在回 null）。
 * 編號不靠「數有幾則」：主電腦（和還沒做設備綁定的開工階段）用 CONV-NNN（取現在最大的號碼 + 1）；
 * 別台電腦用 CONV-<電腦名>-NNN（只跟自己這台的號碼比）。別台送來的分支合進主線時，兩邊的號碼不會撞。
 */
export function logConversation(text, win = "未認領") {
  const log = P("docs", "CONVERSATION_LOG.md");
  if (!exists(log)) return null;
  const t = readText(log) || "";
  const tag = isOtherComputer() ? `${safeName(computerName())}-` : "";
  const safeTag = tag.replace(/[^A-Za-z0-9_-]/g, "\\$&");
  const re = new RegExp("^### .* — CONV-" + safeTag + "(\\d+)(?=[(（\\s]|$)", "gm");
  const max = [...t.matchAll(re)].map((m) => +m[1]).reduce((a, b) => Math.max(a, b), 0);
  const id = `CONV-${tag}${String(max + 1).padStart(3, "0")}`;
  appendText(log, `\n### ${nowSec()} — ${id}(${win} @ ${computerName()})\n> ${safeQuote(text)}\n`);
  return id;
}
/** kh gate bypass 寫的 ENTROPY 標題開頭：提交檢查第 ③ 項只認「這個 commit 新增了這種標題的一筆」 */
export const BYPASS_TITLE = "提交檢查放行";
/** 在 docs/ENTROPY_LOG.md 加一筆；回編號 */
export function addEntropy(title, lines) {
  const f = P("docs", "ENTROPY_LOG.md");
  const text = readText(f) || "# Entropy Log\n";
  const n = String(([...text.matchAll(/ENTROPY-(\d{3})/g)].map((m) => +m[1]).reduce((a, b) => Math.max(a, b), 0) || 0) + 1).padStart(3, "0");
  appendText(f, `\n## ${today()} — ENTROPY-${n} — ${title}\n${lines.map((l) => `- ${l}`).join("\n")}\n`);
  return `ENTROPY-${n}`;
}

// ---------- 執行期狀態（.kickoff/） ----------
export const runtime = (...seg) => P(RUNTIME_DIR, ...seg);
export function homeKeyDir(cfg) {
  return path.join(os.homedir(), ".kickoff", cfg.project.slug);
}
