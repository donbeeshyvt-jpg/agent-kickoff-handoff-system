#!/usr/bin/env node
// 把開工包（starter-kit）複製到一個專案資料夾。已經存在的檔一律不覆蓋，只列出來請你決定怎麼併。
// 用法：
//   node new-project.mjs --path "<專案資料夾>" --name "<專案名稱>" --slug <英數小寫和 ->
//                        [--doc-mode same-repo|nested-repo] [--base node|web|node+web|none] [--dry-run]
// --base：要不要順便複製基底範例程式（starter-kit/base/<名字>/ 的內容複製到專案根目錄；base/ 這個資料夾本身不會進專案）。
//   node+web：先放 node、再放 web，最後把 starter-kit/base/node+web/ 疊上去（合併版的 docs/DEV_METHOD.md、package.json）。
//   照基底把 kickoff.config.json 的 checks 填好（test、lint;build 留空）。
// 做完之後的下一步會印在最後（kh init → kh agent add → kh doctor → …）。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "starter-kit");
const args = process.argv.slice(2);
const flag = (k) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : i >= 0 ? true : undefined;
};
const die = (m) => (process.stderr.write(`✖ ${m}\n`), process.exit(2));
const say = (s = "") => process.stdout.write(s + "\n");

const target = flag("path");
const name = flag("name");
const slug = flag("slug");
const docMode = flag("doc-mode") || "same-repo";
const base = flag("base") || "none";
const dry = flag("dry-run") === true;
if (!target || target === true) die('少了 --path "<專案資料夾>"');
if (!name || name === true) die('少了 --name "<專案名稱>"（顯示用，可以是中文）');
if (!slug || slug === true || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) die("少了 --slug，或格式不對（英數小寫和 -，例 my-app）");
if (!["same-repo", "nested-repo"].includes(docMode)) die("--doc-mode 只能是 same-repo（doc/ 跟程式同一個倉庫）或 nested-repo（doc/ 是另一個私人倉庫）");
if (!["node", "web", "node+web", "none"].includes(base)) die("--base 只能是 node / web / node+web / none");
if (!fs.existsSync(KIT)) die(`找不到開工包：${KIT}`);

/** 每套基底的檢查指令（寫進 kickoff.config.json 的 checks;build 一律留空：基底不需要建置） */
const CHECKS = {
  node: { test: "node --test", build: "", lint: "node tests/lint.mjs" },
  web: { test: "node --test", build: "", lint: "node tests/lint.mjs && node tests/web/static-check.mjs" },
  "node+web": { test: "node --test", build: "", lint: "node tests/lint.mjs && node tests/web/static-check.mjs" },
};

const root = path.resolve(target);
const SKIP = new Set([".git", ".kickoff", ".spec-work", "__pycache__", "node_modules"]);
const copied = [];
const skipped = [];
const sameFile = (a, b) => {
  try {
    return fs.readFileSync(a).equals(fs.readFileSync(b));
  } catch {
    return false;
  }
};
function copyTree(srcRoot, dir, onFile) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name) || e.name === ".kickoff-computer.json") continue;
    const src = path.join(dir, e.name);
    const rel = path.relative(srcRoot, src);
    if (e.isDirectory()) {
      if (srcRoot === KIT && rel === "base") continue; // 基底另外處理，base/ 本身不進專案
      copyTree(srcRoot, src, onFile);
    } else onFile(src, rel);
  }
}
/** 基底的 package.json：把佔位字換掉（kh init 不碰根目錄的 package.json） */
const fillPackage = (text) => text.split("{{PROJECT_SLUG}}").join(slug).split("{{PROJECT_NAME}}").join(JSON.stringify(name).slice(1, -1));
const put = (src, rel) => {
  const dst = path.join(root, rel);
  copied.push(rel);
  if (dry) return;
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  if (rel === "package.json") fs.writeFileSync(dst, fillPackage(fs.readFileSync(src, "utf8")));
  else fs.copyFileSync(src, dst);
};

// 1. 基底先決定好每個檔用哪一份（它附的 docs/DEV_METHOD.md、docs/DESIGN_SYSTEM.md 是填好的版本，要贏過開工包裡的空白版本）
const bases = base === "none" ? [] : base.split("+");
const missingBase = [];
const fromBase = new Map(); // 專案相對路徑 → { src, from（哪套基底） }
const clash = new Map(); // 兩套基底都有、內容又不一樣的檔 → { used, other, otherSrc }
for (const b of bases) {
  const dir = path.join(KIT, "base", b);
  if (!fs.existsSync(dir)) {
    missingBase.push(b);
    continue;
  }
  copyTree(dir, dir, (src, rel) => {
    const had = fromBase.get(rel);
    if (!had) fromBase.set(rel, { src, from: b });
    else if (!sameFile(had.src, src)) clash.set(rel, { used: had.from, other: b, otherSrc: src }); // 內容一樣的（例 tests/lint.mjs）不算撞檔
  });
}
// 兩套都選：合併版（starter-kit/base/node+web/）疊上去，蓋掉兩套都有的檔（docs/DEV_METHOD.md、package.json）
if (bases.length > 1) {
  const dir = path.join(KIT, "base", base);
  if (fs.existsSync(dir))
    copyTree(dir, dir, (src, rel) => {
      fromBase.set(rel, { src, from: base });
      clash.delete(rel);
    });
}
for (const [rel, { src }] of fromBase) {
  if (fs.existsSync(path.join(root, rel))) skipped.push(rel);
  else put(src, rel);
}
// 2. 開工包本體
copyTree(KIT, KIT, (src, rel) => {
  if (fromBase.has(rel)) return; // 基底已經放了填好的版本
  if (fs.existsSync(path.join(root, rel))) skipped.push(rel);
  else put(src, rel);
});
const usedBase = fromBase.size > 0;

// 設定檔：填專案名稱、slug、doc 模式、檢查指令（只在這次有複製設定檔時改；原本就有的不動）
const cfgFile = path.join(root, "kickoff.config.json");
if (!dry && copied.includes("kickoff.config.json")) {
  const cfg = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
  cfg.project = { name, slug };
  cfg.docMode = docMode;
  if (bases.includes("web") && usedBase && !(cfg.paths.ui || []).length) cfg.paths.ui = ["src/web/**"];
  if (usedBase && CHECKS[base]) cfg.checks = { ...(cfg.checks || {}), ...CHECKS[base] };
  fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2) + "\n");
}

say(`${dry ? "[--dry-run] 會" : "已經"}把開工包複製到：${root}`);
say(`  複製 ${copied.length} 個檔${usedBase ? `（其中 ${[...fromBase.keys()].filter((r) => copied.includes(r)).length} 個來自基底：${[...new Set([...fromBase.values()].map((v) => v.from))].join("、")}）` : ""}`);
for (const b of missingBase) say(`  ? 這套基底還沒有：${b}（找不到 ${path.join(KIT, "base", b)}）；先略過，其他照常複製。之後照技能的「基底範例與通用開發法」自己做一次，當成第一張工單`);
if (bases.includes("web") && usedBase) say("  介面基底：設定檔的 paths.ui 設成 src/web/**（碰到這些路徑的工單一定是介面工單）");
if (usedBase && CHECKS[base] && copied.includes("kickoff.config.json")) say(`  檢查指令（kickoff.config.json 的 checks）：test = ${CHECKS[base].test}；lint = ${CHECKS[base].lint}；build 留空（基底不需要建置）`);
if (base === "node" && usedBase) say("  docs/DESIGN_SYSTEM.md 用開工包的骨架（只選 node 基底；沒有介面就整份寫「不適用：原因」）");
for (const [rel, c] of clash) say(`  ? 兩套基底都有 ${rel.split(path.sep).join("/")}：用了 ${c.used} 的；${c.other} 那一份在 ${c.otherSrc}，請規劃師把兩份併成一份`);
if (skipped.length) {
  say(`\n  下面 ${skipped.length} 個檔原本就有，沒有覆蓋。請你決定怎麼併（開工包的版本在 ${KIT}）：`);
  for (const s of skipped) {
    const p = s.split(path.sep).join("/");
    let how = "比對兩邊，把開工包多的內容併進去";
    if (p === "AGENTS.md") how = "把開工包那份接在你原本的後面，或把你原本的專案說明搬進開工包那份的開頭；第一行標題要保留「唯一入口」";
    else if (p.startsWith("docs/")) how = "保留你原本的內容；缺的節標題（例 ## Active Summary、Approvals 表頭）照開工包補上";
    else if (p === "kickoff.config.json") how = "原本就有設定檔：這個專案可能已經開工過。先跑 kh doctor；舊版的設定檔用 kh init --dry-run 看升級會改什麼";
    else if (p.startsWith("tools/")) how = "原本就有工具：要升級就把 tools/kickoff/ 和 tools/spec/ 整個換成開工包的版本（這兩個資料夾裡不放專案自己的東西）";
    else if (p === "package.json") how = "原本就有 package.json：把基底的 scripts(test、lint、check)併進去，並確認 kickoff.config.json 的 checks 跟它一樣";
    say(`    - ${p}\n        ${how}`);
  }
}
// 主線分支名：git init 要用跟設定檔一樣的名字（不然 git 用它自己的預設，可能是 master，之後收發、版本定位都對不上）
const mainBranch = (() => {
  for (const f of [cfgFile, path.join(KIT, "kickoff.config.json")])
    try {
      return JSON.parse(fs.readFileSync(f, "utf8")).mainBranch || "main";
    } catch {}
  return "main";
})();
say(`
下一步（在 ${root} 裡；kh = node tools/kickoff/kh.mjs）：
  1. ${docMode === "nested-repo" ? `還不是 git 倉庫就先 git init -b ${mainBranch}（主線分支名跟 kickoff.config.json 的 mainBranch 一樣）；nested-repo:doc/ 要是另一個倉庫。還沒有就在 doc/ 裡 git init -b ${mainBranch}（或把筆記倉庫 clone 成 doc/ 再把開工包的 doc/ 內容放進去）` : `還不是 git 倉庫就先 git init -b ${mainBranch}（主線分支名跟 kickoff.config.json 的 mainBranch 一樣）`}
  2. 打開 kickoff.config.json 確認：paths.src / paths.tests / paths.ui、checks（測試 / build 指令）、mainBranch、三個選配
  3. kh init（會把 gitignore.txt、gitattributes.txt 併進每個倉庫的 .gitignore、.gitattributes，再刪掉這兩個範本）
  4. kh agent list → 要替哪幾家 AI 工具放薄殼入口檔就 kh agent add <工具>（一家都不加也能用：請那個 AI 先讀 AGENTS.md）
  5. kh doctor
  6. 照 AGENTS.md 的開工流程往下走：專案規劃（規格 → 迴圈判定 → 通用開發法 → 工單）→ 開工前質問 → 使用者確認 → 設備綁定 → 版本定位 → 開窗口（總控的 AI 工具能自己開新的對話：kh window open --dry-run 先問使用者一次）→ 照規劃派工，第一張工單走完
  （想先看整套流程跑不跑得起來：kh selftest，它在系統暫存資料夾跑，不會動這個專案）`);
