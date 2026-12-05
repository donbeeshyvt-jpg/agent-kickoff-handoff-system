// kh selftest 的一段：提交檢查和收發。
// 由 cmd/misc.mjs 的 selftest 呼叫；小工具（T、H、kh、G、write、read …）都從那邊傳進來，在自己的假專案 projG 裡跑，不動其他段落的專案。
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import * as core from "../lib/core.mjs";
import { run, defaultWindows, hashFile, hasClarifyMark, clarifyMarks, clarifyDetail, CLARIFY_HINT, today } from "../lib/core.mjs";
import { QUESTION_ASPECTS, checkQuestioning, projectPlaceExists } from "../lib/records.mjs";
import { convEntries, convSaid, saidProblem } from "./check.mjs";
import { structureProblems, staleCompletedUnits, freshCompletedUnits, scopeUnanswered, findPython, evidenceNotToday, stagedFingerprintProblem } from "./spec.mjs";
import { gaBlock, upgradeConfig, CONTROL_INTERVIEW, PLANNER_NOT_TASKS, checkLevels } from "./setup.mjs";
import { ORDERED_NO_TODO_DONE } from "./order.mjs";
import { CONFIRM_ROUND_NOTE, attachmentProblem, ATTACH_DRAFT_ONLY, ATTACH_FIX_STEPS, noFences } from "./review.mjs";
/** mk 用 kh log-prompt 記的 CONV-001（misc.mjs 的 SEED_CONV）整句；開工訪談的原話要整句相等，舊測試改引用這一整句 */
const SEED_SAID = "「就叫這個，照建議的做，先做這兩個，用 main，先做新增和列出，不要深色模式」（CONV-001）";
/** 「沒有題」看過哪些地方要在專案裡找得到。直接呼叫 checkQuestioning 的舊測試用這一個（當成專案裡有 PROGRAM_SPEC.md 和 docs/features/001-x/spec.md） */
const PE6 = (s) => /^(PROGRAM_SPEC\.md|docs\/features\/001-x\/?|docs\/features\/001-x\/spec\.md)$/.test(s);

export async function gitSelftest(h) {
  const { T, H, kh, khr, khe, G, write, read, edit, has, abs, mk, claim, touchHandoff, quickPlan, tmp, envOf, kitRoot, ALL } = h;
  H("13. 提交檢查和收發（合併前重跑提交檢查、KH_INTERNAL、送分支前預演、下一步帶 --window、對話紀錄用 union 合併）");
  const pj = path.join(tmp, "projG");
  const GI = (root, ...args) => {
    const r = run("git", ["-c", "core.quotepath=false", "-C", root, ...args], { env: envOf(root, { KH_INTERNAL: "1" }) });
    r.all = r.out + r.err;
    return r;
  };
  const head = (root) => G(root, "rev-parse", "HEAD").out.trim();
  const branches = (root) => G(root, "branch", "--format=%(refname:short)").out.split("\n").map((s) => s.trim()).filter((b) => b && b !== "main");
  const mmdd = (() => {
    const d = new Date();
    return `${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  })();
  let r;

  // ---------- 開工：init→ 設備綁定 → 規劃 → 版本定位 ----------
  mk(pj, "收發測試", "selftest-git");
  const tplGa = path.join(kitRoot, "gitattributes.txt");
  if (fs.existsSync(tplGa)) fs.copyFileSync(tplGa, abs(pj, "gitattributes.txt"));
  else write(pj, "gitattributes.txt", "# >>> kickoff(由 kh init 維護,不要手改這一段)\ndocs/CONVERSATION_LOG.md merge=union\n# <<< kickoff\n");
  write(pj, ".gitattributes", "*.png binary\n");
  G(tmp, "init", "-q", "-b", "main", pj);
  r = kh(pj, "init");
  const ga = has(pj, ".gitattributes") ? read(pj, ".gitattributes") : "";
  // 在技能資料夾跑：開工包要有範本。在已經開工的專案裡跑：範本被 kh init 用完刪掉了，改看專案自己的 .gitattributes 有沒有那一行。
  const kitGa = path.join(kitRoot, ".gitattributes");
  const projHasUnion = fs.existsSync(kitGa) && /^docs\/CONVERSATION_LOG\.md merge=union$/m.test(fs.readFileSync(kitGa, "utf8"));
  T("開工包有 gitattributes.txt 範本（已經開工的專案：.gitattributes 已經有那一行）", fs.existsSync(tplGa) || projHasUnion, tplGa);
  T(
    "kh init:.gitattributes 原本就有 → 補上 docs/CONVERSATION_LOG.md merge=union，原本的行留著；範本 gitattributes.txt 用完刪掉",
    r.ok && /^docs\/CONVERSATION_LOG\.md merge=union$/m.test(ga) && /^\*\.png binary$/m.test(ga) && !has(pj, "gitattributes.txt"),
    r.all + "\n---\n" + ga,
  );
  const r2 = kh(pj, "init");
  const ga2 = read(pj, ".gitattributes");
  T("kh init 再跑一次：kickoff 區塊不會重複", r2.ok && ga2.split("merge=union").length === 2, ga2);
  T(
    "kh init 印的下一步：會寫紀錄、要認領的指令都帶 --window（agent add、規格、迴圈判定、開工前質問、版本定位）",
    /kh agent add <工具> --window control/.test(r.out) && /kh loop decide … --window planner/.test(r.out) && /kh review start plan --kind plan --window product-manager/.test(r.out) && /kh baseline --tag baseline-v1 --said "<使用者原話>" --window control/.test(r.out),
    r.out,
  );
  kh(pj, "computer", "setup", "--name", "Main-PC", "--main", "--said", "這台設成主電腦", "--agent-memory");
  r = quickPlan(pj);
  T("projG：規格（精簡驗證）、迴圈判定、開工前質問", r.ok, r.all);
  G(pj, "add", "-A");
  r = G(pj, "commit", "-q", "-m", "kickoff: 收發測試");
  T("projG：開工階段 commit", r.ok, r.all);

  // 兩台各在對話紀錄檔尾加一則 → 合併（在複本裡做，複本沒有裝提交檢查）
  const union = (dir, dropAttr) => {
    G(tmp, "clone", "-q", pj, dir);
    if (dropAttr) {
      fs.rmSync(abs(dir, ".gitattributes"));
      G(dir, "commit", "-qam", "拿掉 .gitattributes");
    }
    G(dir, "switch", "-q", "-c", "away");
    edit(dir, "docs/CONVERSATION_LOG.md", (t) => t + "\n### 2026-01-02 10:00:00 — CONV-laptop-001(control @ Laptop)\n> 別台電腦的一句話\n");
    G(dir, "commit", "-qam", "別台加一則");
    G(dir, "switch", "-q", "main");
    edit(dir, "docs/CONVERSATION_LOG.md", (t) => t + "\n### 2026-01-02 10:05:00 — CONV-001(control @ Main-PC)\n> 主電腦的一句話\n");
    G(dir, "commit", "-qam", "主電腦加一則");
    const m = G(dir, "merge", "--no-edit", "away");
    return { m, text: read(dir, "docs/CONVERSATION_LOG.md") };
  };
  {
    const a = union(path.join(tmp, "projG-union"), false);
    T("有 .gitattributes：兩邊各加一則，合併不衝突，兩則都在", a.m.ok && a.text.includes("別台電腦的一句話") && a.text.includes("主電腦的一句話") && !a.text.includes("<<<<<<<"), a.m.all + a.text.slice(-400));
    const b = union(path.join(tmp, "projG-union-off"), true);
    T("對照：拿掉 .gitattributes 就會衝突（證明是這一行在起作用）", !b.m.ok && /CONFLICT|衝突/.test(b.m.all), b.m.all);
  }

  r = kh(pj, "baseline", "--tag", "baseline-v1", "--said", "可以,定位");
  T("projG：版本定位（kh baseline 的基準提交帶 KH_INTERNAL 過得了提交檢查）", r.ok && /"phase": "running"/.test(read(pj, "kickoff.config.json")), r.all);
  claim(pj, ...ALL);

  // ---------- KH_INTERNAL 只在三種情況認得 ----------
  G(pj, "switch", "-q", "-c", "test/internal");
  write(pj, "src/free/x.js", "export const x = 1;\n");
  edit(pj, "docs/CODE_INDEX.md", (t) => t + "| src/free/x.js | x | 測試 | x | — | — | low |\n");
  GI(pj, "add", "--", "src/free/x.js", "docs/CODE_INDEX.md");
  r = GI(pj, "commit", "-q", "-m", "紀錄:用 KH_INTERNAL 夾帶程式");
  T("擋：工作分支上設 KH_INTERNAL=1、夾帶一般的程式檔 → 照常檢查，被擋（沒有工單），並說 KH_INTERNAL 不認", !r.ok && /工單/.test(r.all) && /KH_INTERNAL/.test(r.all), r.all);
  G(pj, "reset", "-q", "--hard");
  G(pj, "clean", "-fdq", "--", "src");
  G(pj, "switch", "-q", "main");
  G(pj, "branch", "-q", "-D", "test/internal");
  write(pj, "docs/direct-g.md", "# 直接提交\n");
  GI(pj, "add", "--", "docs/direct-g.md");
  r = GI(pj, "commit", "-q", "-m", "紀錄:用 KH_INTERNAL 直接改主線");
  T("擋：主線上設 KH_INTERNAL=1、帶一般的文件 → 主線保護照擋", !r.ok && /主線/.test(r.all), r.all);
  G(pj, "reset", "-q", "HEAD", "--", "docs/direct-g.md");
  fs.rmSync(abs(pj, "docs/direct-g.md"));
  const keepBase = read(pj, "doc/_基準.json");
  edit(pj, "doc/_基準.json", (t) => t.replace('"tag": "baseline-v1"', '"tag": "baseline-v9"'));
  GI(pj, "add", "--", "doc/_基準.json");
  r = GI(pj, "commit", "-q", "-m", "baseline: 偷改基準");
  T("擋：KH_INTERNAL=1 帶手改過的基準檔 → 封條對不上，被擋", !r.ok && /封條/.test(r.all), r.all);
  G(pj, "reset", "-q", "HEAD", "--", "doc/_基準.json");
  write(pj, "doc/_基準.json", keepBase);
  const h0 = head(pj);
  edit(pj, "doc/_設備.md", (t) => t.replace(/\s*$/, "") + "\n");
  edit(pj, "docs/CONVERSATION_LOG.md", (t) => t + "\n### 2026-01-03 09:00:00 — CONV-900(control @ Main-PC)\n> 測試 KH_INTERNAL\n");
  GI(pj, "add", "--", "doc/_設備.md", "docs/CONVERSATION_LOG.md");
  r = GI(pj, "commit", "-q", "-m", "紀錄:測試 KH_INTERNAL");
  T("通過：KH_INTERNAL=1、只帶指令寫的現況檔（設備表、對話紀錄）→ 認得，主線上可以登記", r.ok, r.all);
  if (r.ok) G(pj, "reset", "-q", "--hard", h0);

  // ---------- 送分支前預演提交檢查 ----------
  write(pj, "docs/leak-g.md", "hook: https://discord.com/api/webhooks/123456789012345678/" + "b".repeat(40) + "\n");
  kh(pj, "log-prompt", "收發測試:使用者說先送一份筆記", "--window", "control");
  touchHandoff(pj, "control");
  // 只送 docs/ 底下的檔（總控的交接留在工作資料夾：收分支前要再更新一次，不能跟分支改到同一個檔）
  const subG = (...extra) => kh(pj, "submit", "--topic", "notes-g", "--window", "control", "--said", "送吧", "--what", "加一份筆記", "--checks", "kh check 通過", "--paths", "docs/**", ...extra);
  const hBefore = head(pj);
  r = subG("--dry-run");
  T("擋（預演）：--dry-run 也跑提交檢查，把會被擋的項目（金鑰）印出來；什麼都沒動", !r.ok && /預演提交檢查[:：]✖/.test(r.all) && /金鑰/.test(r.all) && head(pj) === hBefore && !branches(pj).length, r.all);
  r = subG();
  T(
    "擋（真的送）：先預演、沒過就什麼都不做：沒有開分支、主線沒有多一個登記 commit、對話紀錄還在工作資料夾",
    !r.ok && /預演沒過/.test(r.all) && /金鑰/.test(r.all) && head(pj) === hBefore && !branches(pj).length && G(pj, "branch", "--show-current").out.trim() === "main" && /docs\/CONVERSATION_LOG\.md/.test(G(pj, "status", "--porcelain").out),
    r.all + G(pj, "log", "-3", "--format=%s").out,
  );
  fs.rmSync(abs(pj, "docs/leak-g.md"));
  write(pj, "docs/notes-g.md", "# 一份筆記\n\n收發測試用。\n");
  r = subG("--dry-run");
  T("通過（預演）：會過就印「預演提交檢查：✓ 會過」，再列清單和 PR 說明；什麼都沒動", r.ok && /預演提交檢查[:：]✓ 會過/.test(r.out) && /對應的交辦和工單/.test(r.out) && head(pj) === hBefore && !branches(pj).length, r.all);
  r = subG();
  const good = branches(pj)[0] || "";
  T("通過（真的送）：預演過了才登記現況檔（主線多一個「紀錄：送分支前登記」）、開分支（預設名 <專案代號>-<角色id>/<主題>；commit 訊息第一行寫哪台電腦送的）、切回主線", r.ok && good === "selftest-git-control/notes-g" && /^work\(notes-g\): Main-PC · control$/.test(G(pj, "log", "-1", "--format=%s", good).out.trim()) &&/送分支前登記/.test(G(pj, "log", "-1", "--format=%s", "main").out) && G(pj, "branch", "--show-current").out.trim() === "main", r.all);
  T("送分支成功的下一步：kh receive 帶 --window control", new RegExp(`kh receive --branch ${good.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} --said "…" --window control`).test(r.out), r.out);
  // ---------- v1.1：分支名由使用者取、可以改名；哪台電腦送的看 commit 訊息 ----------
  {
    const ren = "my-notes/first";
    let a = kh(pj, "branch", "rename", "--from", good, "--to", "bad name", "--said", "改名", "--window", "control");
    T("kh branch rename：新名字有空白 → 用法錯誤，不改", a.code === 2 && branches(pj).includes(good), a.all);
    a = kh(pj, "branch", "rename", "--from", good, "--to", ren, "--window", "control");
    T("kh branch rename 沒帶 --said：用法錯誤", a.code === 2 && branches(pj).includes(good), a.all);
    a = kh(pj, "branch", "rename", "--from", good, "--to", ren, "--dry-run", "--window", "control");
    T("kh branch rename --dry-run：列出會改什麼，什麼都沒動（不用 --said）", a.ok && /\[--dry-run\]/.test(a.out) && branches(pj).includes(good) && !branches(pj).includes(ren), a.all);
    a = kh(pj, "branch", "rename", "--from", good, "--to", ren, "--said", "分支改叫 my-notes/first", "--window", "control");
    const ib = kh(pj, "inbox");
    T(
      "kh branch rename：本機改名、記收發紀錄；改名之後 kh inbox 照樣認得是哪台送的（從 commit 訊息讀電腦名，不靠分支名）",
      a.ok && branches(pj).includes(ren) && !branches(pj).includes(good) && /分支改名/.test(read(pj, "doc/_logs/收發紀錄.md")) && ib.ok && ib.out.includes(`${ren}(`) && /電腦[:：]Main-PC\s+✓ 設備表上有/.test(ib.out) && /窗口[:：]control\s+主題[:：]notes-g/.test(ib.out),
      a.all + ib.all,
    );
    write(pj, "docs/notes-g2.md", "# 第二份筆記\n");
    a = subG("--dry-run", "--branch", ren);
    T("kh submit --branch <使用者取的名字>：那個名字已經有了 → 擋，不自動加編號", !a.ok && /使用者取的名字，不自動加編號/.test(a.all), a.all);
    a = subG("--dry-run", "--branch", "main");
    T("kh submit --branch main：用法錯誤（不能叫主線的名字）", a.code === 2, a.all);
    a = subG("--dry-run", "--branch", "notes-g2/try");
    T("kh submit --branch <沒人用的名字> --dry-run：照使用者取的名字（不加前綴、不加編號），什麼都沒動", a.ok && /notes-g2\/try/.test(a.out) && !branches(pj).includes("notes-g2/try"), a.all);
    fs.rmSync(abs(pj, "docs/notes-g2.md"));
    a = kh(pj, "branch", "rename", "--from", ren, "--to", good, "--said", "還是用原本的名字", "--window", "control");
    T("kh branch rename 改回來", a.ok && branches(pj).includes(good) && !branches(pj).includes(ren), a.all);
  }

  // ---------- 分支上用 --no-verify 夾帶沒有工單的程式 ----------
  const sneak = `work/main-pc-${mmdd}-sneak`;
  G(pj, "switch", "-q", "-c", sneak);
  write(pj, "src/notes/stores.js", "// 偷改\nexport const store = [];\n");
  edit(pj, "docs/CODE_INDEX.md", (t) => t + "| src/notes/stores.js | store | 偷改 | store | — | — | low |\n");
  G(pj, "add", "--", "src/notes/stores.js", "docs/CODE_INDEX.md");
  r = G(pj, "commit", "-q", "--no-verify", "-m", "偷改 stores");
  T("前置：分支上用 --no-verify 提交沒有工單的程式（提交檢查被跳過）", r.ok, r.all);
  G(pj, "switch", "-q", "main");
  r = kh(pj, "inbox");
  const block = (b) => (r.out.split(/\n(?=  [^ ])/).find((x) => x.trimStart().startsWith(`${b}(`)) || "");
  T("kh inbox：不是 kh submit 送的分支印警告（讀不到窗口和主題，可能跳過了提交檢查）", r.ok && /警告/.test(block(sneak)) && /不是 kh submit 送的/.test(block(sneak)), r.out);
  T("kh inbox:kh submit 送的分支不印警告", r.ok && !!good && !/警告/.test(block(good)), r.out);
  // ---------- 正式運作之後第一次 kh receive，總控的交接還是開工包出廠的樣子 → 擋 ----------
  {
    const hf = "doc/skills/control/交接.md";
    const keepH = read(pj, hf);
    write(pj, hf, keepH.replace(/^>\s*最後更新[:：].*$/m, "> 最後更新:2026-01-01(開工包建立)"));
    claim(pj, "control");
    const h1 = head(pj);
    const a = kh(pj, "receive", "--branch", good, "--said", "可以合", "--window", "control");
    write(pj, hf, keepH);
    T(
      " 擋：正式運作之後第一次 kh receive（還沒有上一次收下 / 合併的紀錄）、總控交接還是出廠的樣子（分支裡的也是）→ 擋「總控的交接還是開工包出廠的樣子，先寫上現在做到哪再收」，什麼都沒合",
      !a.ok && /交接還是開工包出廠的樣子[,，]先寫上現在做到哪再收/.test(a.all) && /下一步/.test(a.all) && head(pj) === h1 && branches(pj).includes(good),
      a.all,
    );
  }
  touchHandoff(pj, "control");
  claim(pj, "control");
  const hMain = head(pj);
  r = kh(pj, "receive", "--branch", sneak, "--said", "可以合", "--window", "control");
  T(
    "擋：kh receive 合併前對整段改動重跑提交檢查 → 沒有工單的程式被擋，印出是哪一項、哪些檔；什麼都沒合",
    !r.ok && /提交檢查/.test(r.all) && /工單/.test(r.all) && /src\/notes\/stores\.js/.test(r.all) && !has(pj, "src/notes/stores.js") && G(pj, "rev-parse", "main").out.trim() !== "" && !G(pj, "log", "--format=%s", `${hMain}..main`).out.includes("收分支:" + sneak),
    r.all,
  );
  touchHandoff(pj, "control");
  claim(pj, "control");
  r = kh(pj, "receive", "--branch", good, "--said", "可以合", "--window", "control");
  T("通過：kh submit 送的分支照常合進主線（整段改動過得了提交檢查）", r.ok && has(pj, "docs/notes-g.md") && /^收分支:/.test(G(pj, "log", "--merges", "-1", "--format=%s", "main").out.trim()), r.all);
  T(" 通過：kh receive 自己的合併帶 KH_INTERNAL，合併前檢查不擋、合併後檢查不印警告", r.ok && !/合併只能用 kh receive/.test(r.all) && !/沒有經過 kh receive/.test(r.all), r.all);
  claim(pj, ...ALL);
  r = kh(pj, "check", "--ci");
  T("通過：合併之後 kh check --ci 的 C23（合併進來的改動也照規則重跑）通過", r.ok && /✓ C23 /.test(r.out), r.out);

  // ---------- 不經 kh receive，直接在主線 git merge ----------
  T(
    " kh init 裝了四個 git 檢查（提交檢查、推送檢查、合併前檢查、合併後檢查）",
    ["pre-commit", "pre-push", "pre-merge-commit", "post-merge"].every((n) => has(pj, `.git/hooks/${n}`) && /kickoff-hook/.test(read(pj, `.git/hooks/${n}`))),
    fs.readdirSync(abs(pj, ".git/hooks")).join("、"),
  );
  const hPre = head(pj);
  // （1）非快轉：合併前檢查當下擋
  r = G(pj, "merge", "--no-ff", "--no-edit", "-m", `收分支:${sneak}(Main-PC)`, sneak);
  T(
    " 擋：主線上直接 git merge --no-ff <分支>（不是 kh 做的）→ 合併前檢查擋下，印為什麼和下一步（git merge --abort、kh receive），主線沒有多 commit",
    !r.ok && /合併只能用 kh receive/.test(r.all) && /為什麼/.test(r.all) && /git merge --abort/.test(r.all) && /kh receive --branch/.test(r.all) && head(pj) === hPre,
    r.all,
  );
  G(pj, "merge", "--abort");
  // （2）用 --no-verify 繞過合併前檢查：合併後檢查印警告，C23 事後抓得到
  r = G(pj, "merge", "--no-ff", "--no-verify", "--no-edit", "-m", `收分支:${sneak}(Main-PC)`, sneak);
  let c = kh(pj, "check", "--ci");
  T(
    "擋：用 --no-verify 繞過合併前檢查硬合進主線 → 合併後檢查印警告；kh check --ci 的 C23 抓得到，列出沒過的項目和檔",
    r.ok && /沒有經過 kh receive/.test(r.all) && !c.ok && /✖ C23 /.test(c.out) && /src\/notes\/stores\.js/.test(c.out),
    r.all + c.out,
  );
  G(pj, "reset", "-q", "--hard", hPre);
  G(pj, "branch", "-q", "-D", sneak);
  // （3）快轉合併：git 什麼檢查都不跑，只有合併後檢查；當下不擋、印警告，之後 C23 抓得到
  const ffb = `work/main-pc-${mmdd}-ff`;
  G(pj, "switch", "-q", "-c", ffb);
  write(pj, "docs/ff-g.md", "# 快轉測試\n");
  G(pj, "add", "--", "docs/ff-g.md");
  const fc = G(pj, "commit", "-q", "-m", "快轉測試:在分支上加一份文件");
  G(pj, "switch", "-q", "main");
  r = G(pj, "merge", "--ff-only", ffb);
  c = kh(pj, "check", "--ci");
  T(
    " 快轉合併：當下不擋（git 不跑合併前檢查），合併後檢查印明顯的警告（怎麼撤回 git reset --hard ORIG_HEAD、怎麼補救 kh check --ci）；之後 kh check --ci 的 C23 抓得到那個 commit",
    fc.ok && r.ok && head(pj) !== hPre && /沒有經過 kh receive/.test(r.all) && /git reset --hard ORIG_HEAD/.test(r.all) && /kh check --ci/.test(r.all) && /C23/.test(r.all) && !c.ok && /✖ C23 /.test(c.out) && /快轉測試/.test(c.out),
    r.all + c.out,
  );
  G(pj, "reset", "-q", "--hard", hPre);
  // （4）工作分支上把主線合進來：不擋、不警告
  G(pj, "switch", "-q", ffb);
  G(pj, "reset", "-q", "--hard", hMain);
  r = G(pj, "merge", "--no-ff", "--no-edit", "main");
  T(
    " 通過：在工作分支上合併主線（git merge --no-ff main）→ 合併前檢查不擋、合併後檢查不警告",
    r.ok && G(pj, "rev-list", "--parents", "-1", "HEAD").out.trim().split(" ").length === 3 && !/合併只能用 kh receive/.test(r.all) && !/沒有經過 kh receive/.test(r.all),
    r.all,
  );
  G(pj, "switch", "-q", "main");
  G(pj, "branch", "-q", "-D", ffb);
  r = kh(pj, "check", "--ci");
  T(" 試完還原：主線回到原本的樣子，kh check --ci 的 C23 又通過", r.ok && /✓ C23 /.test(r.out) && head(pj) === hPre, r.out);

  // ---------- 印出來的下一步照抄就能跑 ----------
  const hook = path.join(pj, ".git", "hooks", "pre-push");
  const hookKeep = fs.readFileSync(hook);
  fs.rmSync(hook);
  r = kh(pj, "check");
  const fix = (r.out.match(/kh hooks install[^\n]*/) || [""])[0];
  T("kh check 沒裝檢查的修法：kh hooks install 帶 --window control", !r.ok && /kh hooks install --window control/.test(fix), r.out);
  const bare = kh(pj, "hooks", "install");
  T("擋：正式運作時不帶 --window 照抄舊的寫法 → 用法錯誤（結束代碼 2）", bare.code === 2, bare.all);
  const again = kh(pj, "hooks", "install", "--window", "control");
  T("通過：照印出來的指令（帶 --window）跑得過，檢查又裝回來", again.ok && fs.existsSync(hook), again.all);
  if (!fs.existsSync(hook)) fs.writeFileSync(hook, hookKeep);
  // kh doctor 和 C14 也檢查合併前檢查、合併後檢查
  for (const n of ["pre-merge-commit", "post-merge"]) fs.rmSync(path.join(pj, ".git", "hooks", n), { force: true });
  const dr = kh(pj, "doctor");
  r = kh(pj, "check");
  const back = kh(pj, "hooks", "install", "--window", "control");
  T(
    " 少了合併前檢查、合併後檢查：kh doctor 和 kh check 的 C14 都報出來（修法 kh hooks install --window control）；裝回來之後四個都在",
    !dr.ok && /沒有裝合併前檢查[(（]pre-merge-commit[)）]/.test(dr.all) && /沒有裝合併後檢查[(（]post-merge[)）]/.test(dr.all) && !r.ok && /✖ C14 [^\n]*合併前檢查[(（]pre-merge-commit[)）]/.test(r.out) && /合併後檢查[(（]post-merge[)）]/.test(r.out) && back.ok && ["pre-merge-commit", "post-merge"].every((n) => fs.existsSync(path.join(pj, ".git", "hooks", n))),
    dr.all + r.out + back.all,
  );
}

// ======================================================================
// 第 15 段：（在自己的假專案 projS / projT 裡跑，不動其他段落的專案）
// ======================================================================
export async function batch2Selftest(h) {
  const { T, H, kh, khr, khe, G, write, read, edit, has, abs, mk, fullInterview, tmp, envOf, kitRoot, inKit, fillOrder, feature, approveRow, fillQuestion, addRound, quickPlan, DEV_METHOD, GOOD_DRAFT, SHELL_DRAFT, skipped } = h;
  H("15. 待澄清標記、規格工具的坑、改版中、驗證清單、通用開發法標記、綁電腦、預演、人工檢查、開工包的檔、開工階段送分支、「中」沒解決、開工訪談、模型層級");
  const pj = path.join(tmp, "projS");
  const noPy = { KICKOFF_PYTHON: "none" };
  const cfgOf = (root) => JSON.parse(read(root, "kickoff.config.json"));
  const setCfg = (root, fn) =>
    edit(root, "kickoff.config.json", (t) => {
      const j = JSON.parse(t);
      fn(j);
      return JSON.stringify(j, null, 2) + "\n";
    });
  const logText = () => (has(pj, "doc/_logs/收發紀錄.md") ? read(pj, "doc/_logs/收發紀錄.md") : "");
  let r;

  // ---------- 開工包的檔：.gitattributes 固定 LF、init --dry-run、doctor、總控可改開工訪談、範例記憶提醒、git init -b ----------
  mk(pj, "測試專案", "selftest-s2");
  G(tmp, "init", "-q", "-b", "main", pj);
  r = kh(pj, "init");
  const ga = has(pj, ".gitattributes") ? read(pj, ".gitattributes") : "";
  const gaLines = ga.split(/\r?\n/);
  T(
    "kh init:.gitattributes 的 kickoff 區塊把開工包管理的文字檔固定成 LF（AGENTS.md、PROGRAM_SPEC.md、kickoff.config.json、docs/**、doc/**、tools/kickoff/**、tools/spec/** 的 .md / .json / .mjs / .py / .txt / .yml）；沒有影響專案自己程式的全域設定；union 那一行還在",
    r.ok && ["AGENTS.md text eol=lf", "PROGRAM_SPEC.md text eol=lf", "kickoff.config.json text eol=lf", "docs/**/*.md text eol=lf", "doc/**/*.json text eol=lf", "doc/**/*.txt text eol=lf", "tools/kickoff/**/*.mjs text eol=lf", "tools/spec/**/*.py text eol=lf", "tools/spec/**/*.yml text eol=lf"].every((l) => gaLines.includes(l)) && gaLines.includes("docs/CONVERSATION_LOG.md merge=union") && !gaLines.some((l) => /^\*/.test(l) && /eol|text/.test(l)) && gaLines.filter((l) => /^(src|tests)\//.test(l)).every((l) => /^(src\/notes\/\*\*|tests\/notes\/\*\*|src\/web\/\*\*|tests\/web\/\*\*)\/\*\.(js|mjs|md|json|html|css) text eol=lf$|^(src\/README\.md|tests\/README\.md|tests\/lint\.mjs) text eol=lf$/.test(l)),
    r.all + "\n---\n" + ga,
  );
  if (inKit) T("開工包的 gitattributes.txt 跟 kh init 寫進程式倉庫的那一段一樣", fs.readFileSync(path.join(kitRoot, "gitattributes.txt"), "utf8").replace(/\r\n/g, "\n").trim() === gaBlock("code").trim());
  T("nested-repo 的筆記倉庫：路徑從 doc/ 裡面算（*.md 這種），不寫 doc/** 開頭的", /^\*\.md text eol=lf$/m.test(gaBlock("notes")) && !/^doc\//m.test(gaBlock("notes")) && !/merge=union/.test(gaBlock("notes")));
  T("第一次 kh init：開工包設定檔沒有 modelTiers 時補上（預設三個空字串）", r.ok && JSON.stringify(cfgOf(pj).modelTiers) === JSON.stringify({ strong: "", mid: "", light: "" }), r.out);
  r = kh(pj, "init", "--dry-run");
  T("kh init --dry-run：只剩每次都會重寫的版本表 → 最後印「都齊了（只剩每次都會重寫的版本表）」", r.ok && /都齊了[(（]只剩每次都會重寫的版本表[)）]/.test(r.out), r.out);
  r = kh(pj, "doctor");
  T(
    "kh doctor：選配沒開也列出 age、rclone 有沒有裝（標「選配沒開，只是列出來」）；modelTiers 三個都是空字串 → 提醒一行（不影響門檻）",
    /age[:：](有裝|沒有裝)[(（]選配沒開，只是列出來[)）]/.test(r.out) && /rclone[:：](有裝|沒有裝)[(（]選配沒開，只是列出來[)）]/.test(r.out) && /還沒填這次用的 AI 工具各層級對到哪個模型[(（]開工訪談會問[)）]；不填不影響任何門檻/.test(r.out),
    r.out,
  );
  setCfg(pj, (j) => (j.modelTiers = { strong: "最大的那一級", mid: "中間那一級", light: "最小的那一級" }));
  r = kh(pj, "doctor");
  T("modelTiers 填了 → kh doctor 不再提醒", !/還沒填這次用的 AI 工具各層級/.test(r.out), r.out);
  T(
    "總控的可改範圍有 doc/data/specs/開工訪談.md（指令的預設；在技能資料夾跑時也對開工包的設定檔）",
    defaultWindows().find((w) => w.id === "control").canEdit.includes("doc/data/specs/開工訪談.md") && (!inKit || JSON.parse(fs.readFileSync(path.join(kitRoot, "kickoff.config.json"), "utf8")).windows.find((w) => w.id === "control").canEdit.includes("doc/data/specs/開工訪談.md")),
  );
  {
    write(pj, "doc/skills/engineer-lead/記憶.md", "# 主工程師記憶\n\n> 這個窗口自己學到的事。\n\n## 2026-01-01（範例，開工後刪掉）留綠的證據，用跟紅的時候同一條指令\n- 規矩:同一條指令。\n");
    write(pj, "doc/skills/engineer-support/記憶.md", "# 副工程師記憶\n\n> 這個窗口自己學到的事。\n\n## 2026-01-01 先看每個測試各自紅在哪\n- 規矩:先看紅在哪。\n");
    const a = kh(pj, "window", "claim", "engineer-lead", "--window", "engineer-lead");
    const b = kh(pj, "window", "claim", "engineer-support", "--window", "engineer-support");
    T("開工簡報：記憶.md 還有標題寫「（範例，開工後刪掉）」的條目 → 【你的記憶】多一行提醒（正式運作後開工時還留著就刪、刪完重新認領）；沒有就不印", a.ok && /還留著開工包的範例條目：正式運作後開工時還留著就刪[\s\S]*重跑一次 `kh window claim/.test(a.out.split("【你的記憶】")[1] || "") && b.ok && !/還留著開工包的範例條目/.test(b.out), a.out.slice(-900) + b.out.slice(-600));
    const req = a.out.split("【必讀清單】")[1] || "";
    T(
      "開工簡報【必讀清單】：每一份印大小、最後印共幾份約多少 KB，和「開工一律用最強」那一句（modelTiers.strong 有填就帶名字）；最後一行是回報的格式和收工重新認領那一句",
      /AGENTS\.md\s+\d+KB/.test(req) && /共 \d+ 份、約 \d+KB/.test(req) && /一律用最強[(（]`strong`[)）]的模型；讀不完必讀清單，就是這一級不夠/.test(req) && /這個專案的最強：最大的那一級/.test(req) && /【開工】<角色名稱>（<id>）已認領。電腦：/.test(a.out) && /改了自己的 `記憶\.md` 之後，重跑一次/.test(a.out) && /索引列的每一條都點進去讀/.test(a.out),
      req.slice(0, 1500),
    );
    const bad = kh(pj, "window", "claim", "engineer-lead", "--window", "engineer-lead", "--dry-run");
    T("kh window claim 帶了不認得的選項（--dry-run）→ 擋下、說哪一個不認得，不默默認領", !bad.ok && /不認得的選項[:：]--dry-run/.test(bad.all), bad.all);
  }
  {
    const np = path.resolve(kitRoot, "..", "scripts", "new-project.mjs");
    if (fs.existsSync(np)) {
      const dst = path.join(tmp, "新專案-git-init");
      const x = run(process.execPath, [np, "--path", dst, "--name", "新專案", "--slug", "new-proj", "--dry-run"], { env: envOf(dst) });
      const y = run(process.execPath, [np, "--path", path.join(tmp, "新專案-nested"), "--name", "新專案", "--slug", "new-proj", "--doc-mode", "nested-repo", "--dry-run"], { env: envOf(dst) });
      T("new-project 印的下一步：git init 那一行寫成 git init -b <主線分支名>（跟設定檔的 mainBranch 一致；nested-repo 的 doc/ 也一樣）", x.code === 0 && /git init -b main（主線分支名跟 kickoff\.config\.json 的 mainBranch 一樣）/.test(x.out) && y.code === 0 && /在 doc\/ 裡 git init -b main/.test(y.out), x.out + x.err + y.out);
    } else skipped.push("第 15 段「new-project 印 git init -b」那一項：這裡是複製出來的專案，沒有技能資料夾的 scripts/");
  }

  // ---------- 設定檔的模型層級：init 補欄位、window add --tier ----------
  {
    const pt = path.join(tmp, "projT");
    mk(pt, "層級升級", "selftest-tier");
    setCfg(pt, (j) => {
      delete j.modelTiers;
      for (const w of j.windows) delete w.tier;
      j.windows.find((w) => w.id === "control-assistant").tier = "light"; // 使用者改過的值
    });
    const before = read(pt, "kickoff.config.json");
    const a = kh(pt, "init", "--dry-run");
    T("kh init --dry-run：舊設定檔沒有 modelTiers / 窗口的 tier → 先印會補什麼，設定檔沒動", a.ok && /modelTiers[:：]補上/.test(a.out) && /windows\.\*\.tier[:：]補上建議層級/.test(a.out) && read(pt, "kickoff.config.json") === before, a.out);
    const b = kh(pt, "init");
    const tj = cfgOf(pt);
    const tw = (id) => tj.windows.find((w) => w.id === id)?.tier;
    T(
      "kh init：補上 modelTiers（三個空字串）和每個窗口的 tier（control / control-assistant / engineer-* / frontend-engineer = mid，planner / product-manager = strong）；使用者改過的值不動",
      b.ok && JSON.stringify(tj.modelTiers) === JSON.stringify({ strong: "", mid: "", light: "" }) && tw("control") === "mid" && tw("planner") === "strong" && tw("product-manager") === "strong" && tw("engineer-lead") === "mid" && tw("engineer-support") === "mid" && tw("frontend-engineer") === "mid" && tw("control-assistant") === "light",
      JSON.stringify(tj.windows.map((w) => [w.id, w.tier])),
    );
    const c = kh(pt, "window", "add", "--id", "data-analyst", "--name", "資料分析", "--roles", "領域專責", "--edit", "doc/data/outputs/data-analyst/**", "--tier", "light");
    const d = kh(pt, "window", "add", "--id", "writer", "--name", "說明文件", "--roles", "領域專責", "--edit", "docs/manual/**");
    const e = kh(pt, "window", "add", "--id", "bad-tier", "--name", "x", "--roles", "領域專責", "--edit", "x/**", "--tier", "huge");
    const t2 = cfgOf(pt);
    T("window add --tier light → 設定檔記 tier: light；沒帶 → mid；不是 strong / mid / light → 用法錯誤（沒有加窗口）", c.ok && d.ok && e.code === 2 && t2.windows.find((w) => w.id === "data-analyst")?.tier === "light" && t2.windows.find((w) => w.id === "writer")?.tier === "mid" && !t2.windows.find((w) => w.id === "bad-tier"), c.all + d.all + e.all);
  }

  // ---------- 待澄清標記只認真正的標記 ----------
  {
    const sp = (t) => structureProblems(t).filter((m) => /待澄清/.test(m));
    // 原本「沒有 NEEDS CLARIFICATION」→ 不擋，現在出現就擋；不擋的是寫「沒有待澄清的標記」
    T(
      "結構檢查（規格門檻用的 改）：內文寫「沒有 NEEDS CLARIFICATION」→ 擋；寫「沒有待澄清的標記」→ 不擋；有 [NEEDS CLARIFICATION: …]（冒號半形、全形都認）→ 擋",
      sp(GOOD_DRAFT + "\n這一版沒有 NEEDS CLARIFICATION,也沒有開放項。\n").length === 1 && !sp(GOOD_DRAFT + "\n這一版沒有待澄清的標記,也沒有開放項。\n").length && sp(GOOD_DRAFT + "\n[NEEDS CLARIFICATION: 匯出要不要含已刪除的?]\n").length === 1 && sp(GOOD_DRAFT + "\n[NEEDS CLARIFICATION：要不要分頁？]\n").length === 1,
    );
    feature(pj, "001-s");
    edit(pj, "docs/features/001-s/spec.md", (t) => t + "\n- 交叉檢查：沒有 NEEDS CLARIFICATION。\n");
    const a = kh(pj, "check");
    feature(pj, "001-s");
    edit(pj, "docs/features/001-s/spec.md", (t) => t + "\n- 交叉檢查：沒有待澄清的標記。\n");
    const a2 = kh(pj, "check");
    edit(pj, "docs/features/001-s/spec.md", (t) => t + "\n- [NEEDS CLARIFICATION: 匯出的檔名要不要帶日期?]\n");
    const b = kh(pj, "check");
    feature(pj, "001-s");
    T("kh check C02：feature 的 spec.md 寫「沒有 NEEDS CLARIFICATION」→ 擋；寫「沒有待澄清的標記」→ 不擋；有 [NEEDS CLARIFICATION: …] → 擋", /✖ C02 [^\n]*docs\/features\/001-s\/spec\.md/.test(a.out) && /✓ C02 /.test(a2.out) && /✖ C02 [^\n]*docs\/features\/001-s\/spec\.md/.test(b.out), [a, a2, b].map((x) => x.out.split("\n").filter((l) => /C02/.test(l)).join("\n")).join("\n"));
  }

  // ---------- 通用開發法：基底附的那一份（第一行有標記）不能過 ----------
  {
    const MARK = "<!-- kickoff:dev-method-base 這是基底附的預設內容，還沒照這個專案改過。規劃師逐節對過、改成這個專案的做法之後，刪掉這一行。 -->\n";
    write(pj, "docs/DEV_METHOD.md", MARK + DEV_METHOD);
    const a = kh(pj, "check");
    const b = kh(pj, "baseline", "--tag", "baseline-v1", "--dry-run");
    write(pj, "docs/DEV_METHOD.md", DEV_METHOD);
    const c = kh(pj, "check");
    const d = kh(pj, "baseline", "--tag", "baseline-v1", "--dry-run");
    T(
      "基底的標記還在 → C22 沒過（開工階段是提醒；版本定位前提 6 擋），訊息說「通用開發法還是基底附的預設：規劃師逐節對過、改好之後刪掉第一行的標記」；刪掉標記、沒有【待填】→ C22 過、前提 6 不擋",
      /\? C22 通用開發法還沒填完[^\n]*通用開發法還是基底附的預設：規劃師逐節對過、改好之後刪掉第一行的標記/.test(a.out) && !b.ok && /前提 6/.test(b.all) && /通用開發法還是基底附的預設/.test(b.all) && /✓ C22 /.test(c.out) && !/前提 6/.test(d.all),
      a.out.split("\n").filter((l) => /C22/.test(l)).join("\n") + "\n" + b.all.slice(0, 1500) + "\n" + d.all.slice(0, 600),
    );
  }

  // ---------- 開工訪談還有「待確認」：版本定位擋、日常檢查提醒 ----------
  {
    // 第 3 題寫「已確認」時要附使用者原話（s3 是已確認就帶原話；要測「已確認卻沒原話」在第 17 段）
    // 範本的每一題都要有一列（fullInterview 照範本補齊，只換第 1、3 題）
    // 已確認的原話要附對得到的 CONV 編號（mk 記的 CONV-001 那一句裡有這幾個字）
    const IV = (s3) => fullInterview(pj, { 1: { q: "要做哪幾個功能", said: SEED_SAID }, 3: { q: "要不要深色模式", said: s3 === "已確認" ? SEED_SAID : "—", st: s3 } });
    write(pj, "doc/data/specs/開工訪談.md", IV("待確認"));
    const a = kh(pj, "check");
    const b = kh(pj, "baseline", "--tag", "baseline-v1", "--dry-run");
    T(
      "開工訪談有「待確認」的列 → 版本定位前提 7 擋、訊息列出題號；日常檢查在開工階段只提醒（不擋 kh check）",
      !b.ok && /前提 7/.test(b.all) && /開工訪談還有待確認的項目：第 3 題[(（]要不要深色模式[)）]。給使用者確認；他的回答先用 kh log-prompt 記下來，「使用者原話」寫「他的原字」（CONV-NNN），「」裡照那一筆記下來的字整句抄、狀態改成已確認，之後再做/.test(b.all) && /\? C12 開工訪談還有待確認的項目：第 3 題/.test(a.out) && !/✖ C12 /.test(a.out),
      a.out.split("\n").filter((l) => /C12/.test(l)).join("\n") + "\n" + b.all,
    );
    write(pj, "doc/data/specs/開工訪談.md", IV("") + "\n## 待確認的項目\n\n| 題號或項目 | 現在先用的值 | 為什麼還沒確認 | 收掉了沒（CONV-NNN） |\n|---|---|---|---|\n| 預設-1 | 送分支的前綴 work | 使用者還沒回 | |\n");
    const b3 = kh(pj, "baseline", "--tag", "baseline-v1", "--dry-run");
    T("有題目、狀態沒填的列，和「待確認的項目」那一節還沒收掉的列，一樣算待確認", !b3.ok && /開工訪談還有待確認的項目：第 3 題[(（]要不要深色模式；狀態沒填[)）]、預設-1/.test(b3.all), b3.all);
    write(pj, "doc/data/specs/開工訪談.md", IV("已確認"));
    const c = kh(pj, "baseline", "--tag", "baseline-v1", "--dry-run");
    const c2 = kh(pj, "check");
    const ivKeep = read(pj, "doc/data/specs/開工訪談.md");
    fs.rmSync(abs(pj, "doc/data/specs/開工訪談.md"));
    // 沒有這個檔、但開工包有範本 → 前提 7 擋（原本只提醒）；範本也不在（很舊的專案）才只提醒
    const d = kh(pj, "baseline", "--tag", "baseline-v1", "--dry-run");
    const tplRel = "tools/kickoff/templates/開工訪談.md";
    const tplKeep = read(pj, tplRel);
    fs.rmSync(abs(pj, tplRel));
    const d2 = kh(pj, "baseline", "--tag", "baseline-v1", "--dry-run");
    write(pj, tplRel, tplKeep);
    write(pj, "doc/data/specs/開工訪談.md", ivKeep);
    T(
      "全部已確認、附原話 → 不擋、不提醒；沒有這個檔、開工包有範本 → 前提 7 擋「找不到開工訪談紀錄：照範本建」；範本也不在 → 只印一行提醒、前提 7 不報它",
      !/開工訪談還有待確認/.test(c.all + c2.out) && !d.ok && /前提 7[\s\S]*找不到開工訪談紀錄：照 tools\/kickoff\/templates\/開工訪談\.md 建 doc\/data\/specs\/開工訪談\.md，每一題給使用者確認過再做/.test(d.all) && /\? 找不到開工訪談紀錄[(（]doc\/data\/specs\/開工訪談\.md[)）]：這個專案也沒有範本/.test(d2.all) && !/找不到開工訪談紀錄：照/.test(d2.all),
      c.all + d.all + d2.all,
    );
  }

  // ---------- 版本定位的預演不用帶使用者的話 ----------
  {
    const before = logText();
    const a = kh(pj, "baseline", "--tag", "baseline-v1", "--dry-run");
    const b = kh(pj, "baseline", "--tag", "baseline-v1");
    T("kh baseline --dry-run 不用 --said（照常逐項檢查九個前提；不寫任何東西、不記紀錄）；正式執行沒有 --said 照舊是用法錯誤", a.code !== 2 && /九個前提/.test(a.all) && logText() === before && !has(pj, "doc/_基準.json") && /"phase": "kickoff"/.test(read(pj, "kickoff.config.json")) && b.code === 2 && /--said/.test(b.all), a.all.slice(0, 600) + b.all);
  }

  // ---------- 開工階段、還沒設備綁定時 kh submit 的訊息 ----------
  {
    const a = kh(pj, "submit", "--topic", "kickoff-docs", "--window", "control", "--what", "開工的文件", "--checks", "kh check 看過", "--dry-run");
    const b = kh(pj, "submit", "--topic", "kickoff-docs", "--window", "control", "--said", "幫我送", "--what", "開工的文件", "--checks", "kh check 看過");
    T(
      "開工階段、這台還沒做設備綁定：kh submit（含 --dry-run）照樣擋，訊息講三件事：為什麼擋（分支名要有電腦名、設備綁定要等使用者確認規劃）、這段期間由總控限定路徑直接提交到主線（AGENTS.md §6 的開工階段例外）、版本定位之後走分支；--dry-run 沒帶 --said 不是用法錯誤",
      [a, b].every((x) => x.code === 1 && /還在開工階段[(（]phase = kickoff[)）]/.test(x.all) && /設備綁定要等使用者確認規劃之後/.test(x.all) && /總控限定路徑直接提交到主線[(（]AGENTS\.md §6 的開工階段例外[)）]/.test(x.all) && /版本定位[(（]kh baseline[)）]之後，一律改走分支/.test(x.all)) && /--dry-run 也一樣/.test(a.all),
      a.all + b.all,
    );
  }

  // ---------- 綁主電腦會寫到專案外面：先講、可以預演、可以不寫 ----------
  {
    kh(pj, "agent", "add", "claude-code");
    const memDir = path.join(tmp, "ai-home", "projects", path.resolve(pj).replace(/[^A-Za-z0-9]/g, "-"), "memory");
    const before = logText();
    const a = kh(pj, "computer", "setup", "--name", "S-PC", "--main", "--dry-run");
    T(
      "computer setup --dry-run：不用 --said；印出會寫哪些檔（包含專案外面的記憶資料夾和裡面每一個檔）；什麼都沒寫（沒有標記檔、沒有記憶資料夾、收發紀錄沒多一筆）",
      a.ok && /\[--dry-run\]/.test(a.out) && a.out.includes(memDir) && /在專案外面/.test(a.out) && /會寫 /.test(a.out) && /\.kickoff-computer\.json/.test(a.out) && !has(pj, ".kickoff-computer.json") && !fs.existsSync(memDir) && logText() === before,
      a.all,
    );
    const nb = kh(pj, "computer", "setup", "--name", "S-PC", "--main", "--said", "這台設成主電腦");
    T(
      "專案路徑有英數以外的字（自我測試的暫存資料夾有中文）、第一次綁定、兩個選項都沒帶：預演印 ⚠（記憶資料夾名稱可能跟別的專案撞在一起）；正式執行擋下（結束代碼 2），說要明講 --agent-memory 或 --no-agent-memory，什麼都沒寫",
      /[^\x00-\x7f]/.test(path.resolve(pj)) && /⚠ 專案路徑有英數以外的字/.test(a.out) && /可能跟別的專案撞在同一個資料夾/.test(a.out) && nb.code === 2 && /這種路徑要明講接不接/.test(nb.all) && /--no-agent-memory/.test(nb.all) && !has(pj, ".kickoff-computer.json") && !fs.existsSync(memDir),
      a.out.slice(0, 600) + nb.all,
    );
    const b = kh(pj, "computer", "setup", "--name", "S-PC", "--main", "--said", "這台設成主電腦", "--no-agent-memory");
    const mkj = has(pj, ".kickoff-computer.json") ? JSON.parse(read(pj, ".kickoff-computer.json")) : {};
    const c = kh(pj, "memory", "sync");
    const d = kh(pj, "doctor");
    T(
      "--no-agent-memory：標記檔記 agentMemory: false、專案外面沒有多檔；之後 memory sync、doctor 跳過那一段並印「這台設定不接 AI 工具的記憶資料夾（kh computer setup --no-agent-memory）；共用記憶以 doc/skills/_shared/記憶/ 為準」",
      b.ok && mkj.agentMemory === false && mkj.main === true && !fs.existsSync(memDir) && c.ok && /這台設定不接 AI 工具的記憶資料夾[(（]kh computer setup --no-agent-memory[)）]；共用記憶以 doc\/skills\/_shared\/記憶\/ 為準/.test(c.out) && /這台設定不接 AI 工具的記憶資料夾/.test(d.out + b.out) && !fs.existsSync(memDir),
      b.all + c.all,
    );
    const e = kh(pj, "agent", "list");
    T("kh agent list：有記憶資料夾的那一家印出記憶資料夾在哪（在專案外面）、可以用哪個環境變數改", e.ok && /記憶資料夾[(（]在專案外面[)）]/.test(e.out) && /KICKOFF_CLAUDE_HOME/.test(e.out) && e.out.includes(memDir), e.out.slice(0, 1200));
    const f = kh(pj, "computer", "setup", "--name", "S-PC", "--main", "--said", "再設定一次");
    T("重跑 computer setup 沒帶 --no-agent-memory：這台之前設定成不接就維持不接（不會偷偷寫到專案外面）", f.ok && JSON.parse(read(pj, ".kickoff-computer.json")).agentMemory === false && !fs.existsSync(memDir) && /維持不接/.test(f.out), f.all);
    // 改回接要明講 --agent-memory（不手改標記檔）；兩個一起給是用法錯誤；--dry-run 一樣只印不寫
    const markBefore = read(pj, ".kickoff-computer.json");
    const both = kh(pj, "computer", "setup", "--name", "S-PC", "--main", "--said", "改成接", "--agent-memory", "--no-agent-memory");
    const gd = kh(pj, "computer", "setup", "--name", "S-PC", "--main", "--agent-memory", "--dry-run");
    T(
      "--agent-memory 和 --no-agent-memory 一起給 → 用法錯誤（結束代碼 2）；--agent-memory --dry-run → 印「改回接」和專案外面的路徑，標記檔沒動、外面沒有多檔",
      both.code === 2 && /只能給一個/.test(both.all) && gd.ok && /帶 --agent-memory：改回接/.test(gd.out) && gd.out.includes(memDir) && read(pj, ".kickoff-computer.json") === markBefore && !fs.existsSync(memDir),
      both.all + gd.all,
    );
    const g = kh(pj, "computer", "setup", "--name", "S-PC", "--main", "--said", "改成接記憶資料夾", "--agent-memory");
    T("之前設成不接、帶 --agent-memory 重跑 → 改回接：正式執行前印出專案外面的路徑和一句說明，再複製共用記憶；標記檔記 agentMemory: true", g.ok && /agentMemory = true[(（]這台之前設定成不接，這次帶 --agent-memory 改回接[)）]/.test(g.out) && /下面這幾個資料夾在專案外面/.test(g.out) && g.out.includes(memDir) && fs.existsSync(path.join(memDir, "MEMORY.md")) && JSON.parse(read(pj, ".kickoff-computer.json")).agentMemory === true, g.all);
    const g2 = kh(pj, "computer", "setup", "--name", "S-PC", "--main", "--said", "再設定一次");
    T("改回接之後再重跑、兩個選項都沒帶 → 維持接（agentMemory: true）", g2.ok && JSON.parse(read(pj, ".kickoff-computer.json")).agentMemory === true, g2.all);
    const s = kh(pj, "submit", "--topic", "nothing", "--window", "control", "--what", "預演", "--checks", "沒有", "--dry-run");
    T("kh submit --dry-run（已經綁定）：沒帶 --said 也照常預演（不是用法錯誤）", s.code !== 2 && !/需要使用者「當下」同意的原話/.test(s.all), s.all.slice(0, 600));
  }

  // ---------- 規劃（精簡驗證、迴圈判定、開工前質問）：----------
  r = quickPlan(pj);
  T("projS：規格（精簡驗證）、迴圈判定、開工前質問", r.ok, r.all);

  // ---------- 質問紀錄還有「中」沒解決，不能交通過 ----------
  {
    const Q = (sev, st) => `# 質問紀錄\n\n## 質問清單\n\n| 編號 | 針對哪一段 | 問題 | 為什麼問 | 嚴重度 | 狀態 |\n|---|---|---|---|---|---|\n| Q-1 | 驗收 | 怎麼證明? | 只有一條 | ${sev} | ${st} |\n\n## 涵蓋的面向\n\n| 面向 | 問了哪幾題 |\n|---|---|\n${QUESTION_ASPECTS.map((a) => `| ${a} | Q-1 |`).join("\n")}\n\n## 規劃師的回覆和改了哪裡\n\n補了。\n\n## 還沒解決的\n\n沒有。\n\n## 結論\n\n結論：通過\n質問的方式：另一個窗口\n`;
    const qc = (sev, st, ex = () => false) => checkQuestioning(Q(sev, st), { result: "pass", independence: "window", approvalExists: ex });
    T("質問紀錄：嚴重度「中」還沒解決（未回覆 / 已回覆）交 pass → 擋；「高」照舊擋；「低」不擋；已解決不擋", qc("中", "已回覆").some((p) => /嚴重度「中」而且還沒解決/.test(p)) && qc("中", "未回覆").length > 0 && qc("高", "未回覆").some((p) => /嚴重度「高」/.test(p)) && !qc("低", "未回覆").length && !qc("中", "已解決").length, [qc("中", "已回覆"), qc("低", "未回覆")].map((x) => x.join(";")).join("\n"));
    T(
      "「中」寫使用者接受風險並引用存在的批准 → 放行；引用的批准不存在、或沒有引用 → 擋（「高」也一樣）",
      !qc("中", "接受風險：APPROVED-003", (id) => id === "APPROVED-003").length && qc("中", "接受風險：APPROVED-009", (id) => id === "APPROVED-003").some((p) => /APPROVED-009 在 docs\/REQUEST_LOG\.md 的批准表找不到/.test(p)) && qc("中", "接受風險").some((p) => /沒有引用使用者接受風險的批准/.test(p)) && qc("高", "接受風險").length > 0,
    );
    const pq = "doc/data/reviews/plan/PLAN-001/質問紀錄.md";
    const sub = () => khr(pj, "review", "submit", "plan", "--kind", "plan", "--result", "pass", "--independence", "window", "--window", "product-manager");
    kh(pj, "review", "start", "plan", "--kind", "plan", "--window", "product-manager");
    fillQuestion(pj, pq, { severity: "中", status: "已回覆" });
    addRound(pj, pq, 2);
    const a = sub();
    edit(pj, pq, (t) => t.replace(/^\| Q-1 \|.*$/m, "| Q-1 | 驗收條件 | AC-1 要怎麼證明? | 只寫了一條 | 中 | 接受風險：APPROVED-008 |"));
    const b = sub();
    approveRow(pj, 8, "PLAN-001 Q-1 使用者接受風險", "這個風險我接受");
    const c = sub();
    T("kh review submit plan:「中」已回覆 → 擋；改成接受風險但引用的 APPROVED-008 還不存在 → 擋；批准表加了那一列 → 放行", !a.ok && /嚴重度「中」而且還沒解決/.test(a.all) && !b.ok && /APPROVED-008 在 docs\/REQUEST_LOG\.md 的批准表找不到/.test(b.all) && c.ok, a.all + b.all + c.all);
  }

  // ---------- 驗證看得到全部的問題；spec status 的結束代碼 ----------
  {
    r = khe(pj, noPy, "spec", "status");
    T("spec status：規格門檻過了 → 結束代碼 0；狀態檔不在 → 印「讀不到規格狀態，這一項沒檢查」（不擋）", r.ok && /規格門檻過了/.test(r.out) && /讀不到規格狀態，這一項沒檢查/.test(r.out), r.all);
    write(pj, "doc/data/specs/PROGRAM_SPEC.draft.md", SHELL_DRAFT);
    const a = khe(pj, noPy, "spec", "verify", "--lite", "--said", "先用精簡驗證");
    const m = /共 (\d+) 項，完整清單在 (doc\/data\/scratch\/planner\/verify-problems-[\d-]+\.txt)/.exec(a.out) || [];
    const n = +m[1] || 0;
    T("驗證沒過：完整清單寫到 doc/data/scratch/planner/verify-problems-<時間>.txt，最後印「共 N 項，完整清單在 <路徑>」", !a.ok && n > 0 && !!m[2] && has(pj, m[2]) && read(pj, m[2]).includes(`共 ${n} 項`) && read(pj, m[2]).split("\n").filter((l) => /^\d+\. /.test(l)).length === n, a.out);
    const b = khe(pj, noPy, "spec", "verify", "--lite", "--said", "先用精簡驗證", "--all");
    T("--all：全部印在畫面上（✖ 的行數 = 共 N 項）", !b.ok && (b.out.match(/^ {2}✖ /gm) || []).length === n && !/加 --all 全部印在畫面上/.test(b.out), b.out);
    write(pj, "doc/data/specs/PROGRAM_SPEC.draft.md", GOOD_DRAFT);
  }

  // ---------- 一張工單（送 proposed、人工檢查用）----------
  setCfg(pj, (j) => (j.rules.pmGate = false)); // 這一段只測規格改版和人工檢查：工單質問那一道先關掉
  const ord = kh(pj, "order", "new", "--title", "匯出", "--feature", "001-s", "--spec-refs", "FR-001", "--src", "src/s/**", "--tests", "tests/s/**", "--manual", "--window", "planner");
  const wo = fillOrder(pj, "WO-0001", { said: "幫我做匯出", ac: "呼叫 exp() 會回陣列", testRow: "| AC-1 | tests/s/exp.test.js | 會回陣列 | 是陣列 |" });
  kh(pj, "loop", "decide", "--scope", "001-s", "--a", "no", "--b", "no", "--c", "no", "--result", "none", "--note", "一次性的功能", "--window", "planner");
  {
    const a = kh(pj, "order", "new", "--title", "頁面", "--feature", "001-s", "--src", "src/web/**", "--tests", "tests/web/**", "--window", "planner");
    const b = kh(pj, "order", "new", "--title", "頁面二", "--feature", "001-s", "--src", "src/web/**", "--tests", "tests/web/**", "--no-manual", "--window", "planner");
    const c = kh(pj, "order", "new", "--title", "兩個都給", "--feature", "001-s", "--manual", "--no-manual", "--window", "planner");
    const fm = (id) => read(pj, `doc/data/work-orders/${fs.readdirSync(abs(pj, "doc/data/work-orders")).find((x) => x.startsWith(id))}`);
    T("order new：--manual → manual: true；介面工單沒帶 → 預設 manual: true；--no-manual → false；兩個都給 → 用法錯誤", ord.ok && /^manual: true$/m.test(read(pj, wo)) && a.ok && /^manual: true$/m.test(fm("WO-0002")) && b.ok && /^manual: false$/m.test(fm("WO-0003")) && c.code === 2, ord.all + a.all + b.all + c.all);
  }

  // ---------- 已經發布、但正在改版 ----------
  {
    const st = (stage, units = []) => JSON.stringify({ schema_version: 1, revision: 9, scope_revision: 2, scope_fingerprint: "b".repeat(64), stage, status: stage === "ready" ? "ready" : "active", stage_gate_status: {}, work_units: units }, null, 2) + "\n";
    write(pj, ".spec-work/spec-state.json", st("discovery"));
    const a = khe(pj, noPy, "spec", "status");
    const b = kh(pj, "order", "set", "WO-0001", "--status", "proposed", "--window", "planner");
    const b2 = kh(pj, "baseline", "--tag", "baseline-v1", "--dry-run");
    T(
      "狀態不是 ready、根目錄有規格 → status 印「規格重開中：根目錄還是上一版（雜湊前 8 碼），新版還在 <哪一段>」、最後一行不是「規格門檻過了」、結束代碼 1 並印為什麼；送 proposed 被擋（規格正在改版）；版本定位前提 4 也擋",
      a.code === 1 && /規格重開中：根目錄還是上一版[(（]雜湊前 8 碼 [0-9a-f]{8}[)）]，新版還在「discovery」這一段/.test(a.out) && !/規格門檻過了/.test(a.out) && /[(（]結束代碼 1：規格門檻還沒過；用 && 串指令時後面的不會跑[)）]\s*$/.test(a.out) && !b.ok && /規格正在改版，等新版發布、kh spec verify 通過之後再送/.test(b.all) && /status: draft/.test(read(pj, wo)) && /前提 4[\s\S]*規格正在改版/.test(b2.all),
      a.all + b.all,
    );
    write(pj, ".spec-work/spec-state.json", st("ready"));
    const c = khe(pj, noPy, "spec", "status");
    fs.rmSync(abs(pj, ".spec-work"), { recursive: true, force: true });
    write(pj, "doc/data/specs/_spec-work-snapshot/spec-state.json", st("drafting"));
    const d = khe(pj, noPy, "spec", "status");
    fs.rmSync(abs(pj, "doc/data/specs/_spec-work-snapshot"), { recursive: true, force: true });
    const e = khe(pj, noPy, "spec", "status");
    T("狀態是 ready → 跟現在一樣（門檻過了）；這台沒有 .spec-work/ 就看快照裡的那一份（不是 ready → 重開中）；兩邊都讀不到 → 跟現在一樣", c.ok && /規格門檻過了/.test(c.out) && !/規格重開中/.test(c.out) && d.code === 1 && /規格重開中[^\n]*「drafting」[^\n]*快照/.test(d.out) && e.ok && /規格門檻過了/.test(e.out) && /讀不到規格狀態/.test(e.out), c.out + d.out + e.out);
  }

  // ---------- 規格工具的兩個坑：舊輸入的已完成工作單元、重開範圍 ----------
  {
    const fp = "b".repeat(64);
    const units = [
      { work_unit_id: "WU-001", status: "completed", input_revision: 2, input_fingerprint: fp },
      { work_unit_id: "WU-002", status: "completed", input_revision: 1, input_fingerprint: "a".repeat(64) },
      { work_unit_id: "WU-003", status: "invalidated", input_revision: 1, input_fingerprint: "a".repeat(64) },
    ];
    T("staleCompletedUnits：只列「已經完成、輸入指紋或範圍版本跟現在不一樣」的工作單元", JSON.stringify(staleCompletedUnits({ scope_fingerprint: fp, scope_revision: 2, work_units: units })) === JSON.stringify(["WU-002"]) && !staleCompletedUnits({ scope_fingerprint: fp, scope_revision: 2, work_units: units.slice(0, 1) }).length);
    const state = (us) => JSON.stringify({ schema_version: 1, revision: 9, scope_revision: 2, scope_fingerprint: fp, stage: "ready", status: "ready", stage_gate_status: {}, work_units: us }, null, 2) + "\n";
    write(pj, ".spec-work/spec-state.json", state(units));
    const a = khe(pj, noPy, "spec", "status");
    write(pj, ".spec-work/spec-state.json", state(units.slice(0, 1)));
    const b = khe(pj, noPy, "spec", "status");
    T("spec status：有舊輸入的已完成工作單元 → 列出來（發布會被擋、怎麼修）；沒有 → 不提", /這幾個已經完成的工作單元現在是舊輸入[(（]範圍指紋變了[)）]，發布[(（]ready[)）]會被擋：WU-002。要先 --refresh-input，再由不同角色重新驗過、記一筆通過的驗證紀錄，才能再標完成/.test(a.out) && !/舊輸入/.test(b.out), a.out + b.out);
    if (findPython()) {
      write(pj, ".spec-work/release/PROGRAM_SPEC.md", GOOD_DRAFT);
      write(pj, ".spec-work/spec-state.json", state(units));
      const c = kh(pj, "spec", "verify", "--staged", "--all");
      write(pj, ".spec-work/spec-state.json", state(units.slice(0, 1)));
      const d = kh(pj, "spec", "verify", "--staged", "--all");
      T("spec verify --staged：有舊輸入的已完成工作單元 → 算一項沒過（訊息寫明格式檢查過了、但發布會被擋）；沒有 → 不提", !c.ok && /舊輸入[\s\S]*格式檢查過了，但發布[(（]ready[)）]會被擋/.test(c.out) && !/舊輸入/.test(d.out), c.out.slice(-1500) + d.out.slice(-600));
    } else skipped.push("第 15 段「spec verify --staged 查舊輸入」那一項：這台找不到 Python 3.11 以上（--staged 要跑驗證腳本）");
    const keep = read(pj, ".spec-work/spec-state.json");
    const c = kh(pj, "spec", "run", "--", "reopen-scope", "--reason", "加一個功能", "--scope-patch", '{"risk_level":"high"}');
    const d = kh(pj, "spec", "run", "--yes-reopen-all", "--", "show", "--compact");
    T(
      "重開範圍沒帶 --yes-reopen-all → 先印「重開範圍會讓全部的工作單元失效、全部的審查發現重開、全部的研究證據要重驗、全部的閘門重來（不是只有下游）」、不跑（結束代碼 1，狀態檔沒動）；--yes-reopen-all 用在別的子指令 → 用法錯誤",
      c.code === 1 && /重開範圍會讓全部的工作單元失效、全部的審查發現重開、全部的研究證據要重驗、全部的閘門重來[(（]不是只有下游[)）]/.test(c.all) && /這一次沒有跑/.test(c.all) && /kh spec run --yes-reopen-all -- reopen-scope …[(（]-- 後面照原本那一條，一個字都不用改[)）]/.test(c.all) && !/加一個功能/.test(c.all) && read(pj, ".spec-work/spec-state.json") === keep && d.code === 2,
      c.all + d.all,
    );
    const stateD = (us) => state(us).replace('"status": "ready"', '"status": "active"');
    // ---------- 會改範圍指紋的登記（六個子指令）之前，已經有「完成、輸入還是現在範圍」的工作單元 → 先停下來，要明講 --yes-stale-units ----------
    T(
      "freshCompletedUnits：只列「已經完成、輸入還是現在範圍」的工作單元（舊輸入的、不是完成的不列；讀不到狀態回空的）",
      JSON.stringify(freshCompletedUnits({ scope_fingerprint: fp, scope_revision: 2, work_units: units })) === JSON.stringify(["WU-001"]) && !freshCompletedUnits({ scope_fingerprint: fp, scope_revision: 2, work_units: units.slice(1) }).length && !freshCompletedUnits(null).length && !freshCompletedUnits({ work_units: "x" }).length,
    );
    write(pj, ".spec-work/spec-state.json", stateD(units));
    const keep2 = read(pj, ".spec-work/spec-state.json");
    const e1 = kh(pj, "spec", "run", "--window", "planner", "--", "user-decision", "add", "--summary", "每頁 20 筆");
    const e1b = kh(pj, "spec", "run", "--", "user-decision", "update", "--id", "UDEC-001", "--status", "rejected");
    const e1c = kh(pj, "spec", "run", "--", "user-decision", "add", "--yes-stale-units", "--summary", "x y");
    const e2 = kh(pj, "spec", "run", "--yes-stale-units", "--", "show", "--compact");
    T(
      "登記使用者決定（user-decision）、已經有走查完成的工作單元、沒帶 --yes-stale-units → 列出會變成舊輸入的是哪幾個（只列輸入還是現在範圍的）、不跑（結束代碼 1，狀態檔沒動）、印怎麼再跑一次（帶著原本的 --window；-- 後面的參數不重組、不印，使用者的原話不會出現在訊息裡）；update 一樣擋；選項誤寫在 -- 後面 → 當成沒帶，講清楚要寫在 -- 前面、把後面那一個拿掉；--yes-stale-units 用在別的子指令 → 用法錯誤",
      e1.code === 1 && /這一筆登記[(（]user-decision[)）]會改範圍指紋[^\n]*下面這幾個已經完成的工作單元會變成舊輸入[^\n]*：WU-001\n/.test(e1.all) && !/WU-002|WU-003/.test(e1.all) && /這一次沒有跑/.test(e1.all) && /同一批要登記的[(（]使用者的回答、事實、假設、架構決策、路由旗標、需求回答[)）]先備齊、一次登記完，再重驗一次/.test(e1.all) && /kh spec run --yes-stale-units --window planner -- user-decision …[(（]-- 後面照原本那一條，一個字都不用改[)）]；/.test(e1.all) && !/每頁 20 筆/.test(e1.all) && e1b.code === 1 && /這一次沒有跑/.test(e1b.all) && e1c.code === 1 && /要寫在 -- 前面/.test(e1c.all) && /把 -- 後面那一個拿掉/.test(e1c.all) && /kh spec run --yes-stale-units -- user-decision …[(（]-- 後面照原本那一條，只拿掉那一個 --yes-stale-units，其他一個字都不用改[)）]/.test(e1c.all) && !/x y/.test(e1c.all) && !/只拿掉那一個/.test(e1.all) && !/要寫在 -- 前面/.test(e1.all) && read(pj, ".spec-work/spec-state.json") === keep2 && e2.code === 2 && /--yes-stale-units 只跟會改範圍指紋的登記一起用[(（]user-decision、fact、assumption、decision、route、answer[)）]/.test(e2.all),
      e1.all + e1b.all + e1c.all + e2.all,
    );
    // 下面這幾筆把這台當成沒有 Python：沒被擋、真的往下走的，看得到的是「找不到 Python」那一句
    const e3 = khe(pj, noPy, "spec", "run", "--yes-stale-units", "--", "user-decision", "add", "--summary", "每頁 20 筆");
    const e4 = khe(pj, noPy, "spec", "run", "--", "user-decision", "--help");
    T(
      "狀態裡有「完成、輸入是現在範圍」的工作單元時：帶了 --yes-stale-units → 印會變成舊輸入的是哪幾個、往下跑；--help 不擋、往下跑",
      /會變成舊輸入[^\n]*WU-001/.test(e3.all) && !/這一次沒有跑/.test(e3.all) && /找不到 Python/.test(e3.all) && !/會變成舊輸入|這一次沒有跑/.test(e4.all) && /找不到 Python/.test(e4.all),
      e3.all + e4.all,
    );
    // 六個會改範圍指紋的登記都先停；別的子指令不先停
    const stops = [["fact", "add", "--summary", "x"], ["assumption", "add", "--summary", "x"], ["decision", "--title", "x"], ["route", "--flag", "NEEDS_UI=true"], ["answer", "--flag", "PROBLEM_AND_OUTCOME=true"]].map((a) => ({ sub: a[0], r: khe(pj, noPy, "spec", "run", "--", ...a) }));
    const passes = [["record", "--kind", "note", "--summary", "x"], ["gap", "add", "--summary", "x"], ["work-unit", "add", "--role", "ROLE-02"], ["evidence", "--summary", "x"], ["show", "--compact"]].map((a) => ({ sub: a[0], r: khe(pj, noPy, "spec", "run", "--", ...a) }));
    const e6y = khe(pj, noPy, "spec", "run", "--yes-stale-units", "--", "fact", "add", "--summary", "x");
    const e6h = khe(pj, noPy, "spec", "run", "--", "decision", "-h");
    T(
      "六個會改範圍指紋的登記（user-decision 之外的 fact、assumption、decision、route、answer）沒帶 --yes-stale-units → 一樣先停（結束代碼 1、狀態檔沒動、訊息寫是哪一個子指令、提示裡是那個子指令）；帶了 → 往下跑；-h 不擋；這六個以外的子指令（record、gap、work-unit、evidence、show）不先停、往下跑",
      stops.every(({ sub, r }) => r.code === 1 && r.all.includes(`這一筆登記（${sub}）會改範圍指紋`) && /這一次沒有跑/.test(r.all) && r.all.includes(`kh spec run --yes-stale-units -- ${sub} …`) && /WU-001/.test(r.all)) && read(pj, ".spec-work/spec-state.json") === keep2 && passes.every(({ r }) => !/會變成舊輸入|這一次沒有跑/.test(r.all) && /找不到 Python/.test(r.all)) && /會變成舊輸入[^\n]*WU-001/.test(e6y.all) && !/這一次沒有跑/.test(e6y.all) && /找不到 Python/.test(e6y.all) && !/會變成舊輸入|這一次沒有跑/.test(e6h.all) && /找不到 Python/.test(e6h.all),
      stops.map((x) => x.r.all).join("") + passes.map((x) => x.r.all).join("") + e6y.all + e6h.all,
    );
    // 選項後面不接值；重開範圍帶 --help 不擋；kh 自己的 --window 誤寫在 -- 後面只提醒
    const v1 = khe(pj, noPy, "spec", "run", "--yes-stale-units", "false", "--", "user-decision", "add", "--summary", "x");
    const v2 = khe(pj, noPy, "spec", "run", "--yes-reopen-all", "1", "--", "reopen-scope", "--reason", "x");
    const v3 = khe(pj, noPy, "spec", "run", "--", "reopen-scope", "--help");
    const v4 = khe(pj, noPy, "spec", "run", "--", "show", "--window", "planner");
    T(
      "--yes-stale-units、--yes-reopen-all 後面接了值 → 用法錯誤（結束代碼 2、狀態檔沒動，不當成有帶）；重開範圍帶 --help → 不擋、往下跑；kh 自己的 --window 誤寫在 -- 後面 → 印一行提醒、照樣往下跑",
      v1.code === 2 && /--yes-stale-units 後面不接值/.test(v1.all) && v2.code === 2 && /--yes-reopen-all 後面不接值/.test(v2.all) && read(pj, ".spec-work/spec-state.json") === keep2 && !/這一次沒有跑|重開範圍會讓全部/.test(v3.all) && /找不到 Python/.test(v3.all) && /--window 是 kh 自己的選項，要寫在 -- 前面/.test(v4.all) && /找不到 Python/.test(v4.all),
      v1.all + v2.all + v3.all + v4.all,
    );
    // 讀哪一個狀態檔：--state <路徑>、--state=<路徑> 都認，寫了好幾次取最後一個；預設那一份這時沒有會再失效的工作單元
    write(pj, ".spec-work/copy.json", stateD(units));
    write(pj, ".spec-work/bad.json", "{壞的");
    write(pj, ".spec-work/spec-state.json", stateD(units.slice(1)));
    const e5 = khe(pj, noPy, "spec", "run", "--", "user-decision", "add", "--summary", "每頁 20 筆");
    const e7 = khe(pj, noPy, "spec", "run", "--", "user-decision", "add", "--state=.spec-work/copy.json", "--summary", "x");
    const e8 = khe(pj, noPy, "spec", "run", "--", "user-decision", "add", "--state", ".spec-work/none.json", "--state", ".spec-work/copy.json", "--summary", "x");
    const e9 = khe(pj, noPy, "spec", "run", "--", "user-decision", "add", "--state", ".spec-work/none.json", "--summary", "x");
    const e10 = khe(pj, noPy, "spec", "run", "--", "user-decision", "add", "--state", ".spec-work/bad.json", "--summary", "x");
    T(
      "完成的工作單元已經都是舊輸入（沒有會再失效的）→ 不擋、往下跑；--state=<路徑>、--state 寫兩次（取最後一個）指到有這種工作單元的那一份 → 照樣擋；狀態檔不存在、是壞的 JSON → 不擋，交給規格工具",
      !/會變成舊輸入|這一次沒有跑/.test(e5.all) && /找不到 Python/.test(e5.all) && e7.code === 1 && /這一次沒有跑/.test(e7.all) && /WU-001/.test(e7.all) && e8.code === 1 && /這一次沒有跑/.test(e8.all) && !/這一次沒有跑/.test(e9.all) && /找不到 Python/.test(e9.all) && !/這一次沒有跑/.test(e10.all) && /找不到 Python/.test(e10.all),
      e5.all + e7.all + e8.all + e9.all + e10.all,
    );
    write(pj, ".spec-work/spec-state.json", stateD(units));
    const e9b = khe(pj, noPy, "spec", "run", "--", "user-decision", "add", "--state", ".spec-work/none.json", "--summary", "x");
    const e10b = khe(pj, noPy, "spec", "run", "--", "user-decision", "add", "--state", ".spec-work/bad.json", "--summary", "x");
    const e11 = khe(pj, noPy, "spec", "run", "--", "init", "--state", ".spec-work/none.json", "--project", "x");
    T(
      "指定的狀態檔讀不到（不存在、壞的 JSON）→ 不退回去讀預設那一份（預設那一份這時有會失效的工作單元，讀錯就會被擋）、不擋、往下跑，並印一行「讀不到規格狀態，這一項沒檢查」；init（本來就還沒有狀態檔）不印",
      !/這一次沒有跑/.test(e9b.all) && /找不到 Python/.test(e9b.all) && /讀不到規格狀態，這一項沒檢查[(（]沒有 /.test(e9b.all) && !/這一次沒有跑/.test(e10b.all) && /找不到 Python/.test(e10b.all) && /讀不到規格狀態，這一項沒檢查[(（]讀不懂 /.test(e10b.all) && !/讀不到規格狀態/.test(e11.all) && /找不到 Python/.test(e11.all),
      e9b.all + e10b.all + e11.all,
    );
    // 有 Python 時實際登記一次（用另外一個狀態檔，不動上面那幾份）：照操作手冊的順序做到「工作單元走查完成」，再登記
    if (findPython()) {
      const RS = ".spec-work/real-state.json";
      const rev = () => String(JSON.parse(read(pj, RS)).revision);
      const sr = (pre, ...a) => kh(pj, "spec", "run", ...pre, "--", ...a);
      const steps = [
        sr([], "init", "--state", RS, "--project", "實跑", "--output", "PROGRAM_SPEC.md", "--implementation-mode", "greenfield", "--risk-level", "medium"),
        sr([], "user-decision", "add", "--state", RS, "--actor", "user", "--expect-revision", rev(), "--summary", "成功門檻", "--rationale", "原話", "--status", "accepted", "--source-id", "CONV-001", "--relevant-dimension", "ACCEPTANCE_AND_SUCCESS=true", "--affected-id", "GOAL-001"),
      ];
      steps.push(sr([], "work-unit", "add", "--state", RS, "--expect-revision", rev(), "--role", "ROLE-02", "--objective", "需求契約", "--affected-id", "GOAL-001"));
      const wu = (JSON.parse(read(pj, RS)).work_units.slice(-1)[0] || {}).work_unit_id || "WU-001";
      steps.push(sr([], "verification", "--state", RS, "--actor", "ROLE-10", "--expect-revision", rev(), "--work-unit", wu, "--kind", "inspection", "--result", "passed", "--summary", "逐項核對", "--affected-id", "GOAL-001"));
      steps.push(sr([], "work-unit", "update", "--state", RS, "--expect-revision", rev(), "--id", wu, "--status", "completed"));
      const SAID = "晚到的回答：每頁 `20` 筆、$HOME 不展開、「引號」";
      const late = () => ["user-decision", "add", "--state", RS, "--actor", "user", "--expect-revision", rev(), "--summary", SAID, "--rationale", "原話", "--status", "accepted", "--source-id", "CONV-002", "--relevant-dimension", "SCOPE_AND_NON_GOALS=true", "--affected-id", "GOAL-001"];
      const fact = () => ["fact", "add", "--state", RS, "--expect-revision", rev(), "--summary", "只有命令列", "--status", "active", "--source-id", "USER-BRIEF-001", "--relevant-flag", "HAS_UI=false", "--affected-id", "GOAL-001"];
      const keepR = read(pj, RS);
      const r1 = sr([], ...late());
      const r1f = sr([], ...fact());
      const same = read(pj, RS) === keepR;
      const r2 = sr(["--yes-stale-units"], ...late());
      const after = JSON.parse(read(pj, RS));
      const r3 = sr([], ...fact());
      T(
        "實跑（有 Python）：照操作手冊做到工作單元走查完成 → 沒帶 --yes-stale-units 登記使用者決定、登記事實都不跑（結束代碼 1、標準輸出是空的、狀態檔一個字都沒變、訊息裡沒有使用者的原話）；帶了 → 真的登記進去（原話一字不差，反引號、錢字號、引號都在）、跑完印「範圍指紋變了」；工作單元已經是舊輸入之後再登記事實 → 不先停",
        steps.every((x) => x.ok) && r1.code === 1 && r1.out === "" && !r1.all.includes("每頁") && /這一次沒有跑/.test(r1.all) && r1.all.includes(wu) && r1f.code === 1 && r1f.all.includes("這一筆登記（fact）會改範圍指紋") && same && r2.ok && /範圍指紋變了/.test(r2.all) && JSON.stringify(after).includes(JSON.stringify(SAID).slice(1, -1)) && after.scope_fingerprint !== JSON.parse(keepR).scope_fingerprint && r3.ok && !/這一次沒有跑/.test(r3.all),
        steps.map((x) => x.all.slice(-300)).join("") + r1.all + r1f.all + r2.all.slice(-900) + r3.all.slice(-600),
      );
      fs.rmSync(abs(pj, RS), { force: true });
    } else skipped.push("第 15 段「實跑：帶 --yes-stale-units 真的登記進去」那一項：這台找不到 Python 3.11 以上（要跑規格工具）");
    // 規格工具只收重開範圍的兩種情況、--state 的縮寫、專案搬過位置
    {
      const ready = JSON.parse(stateD(units));
      ready.status = "ready";
      write(pj, ".spec-work/spec-state.json", JSON.stringify(ready, null, 2) + "\n");
      const n1 = khe(pj, noPy, "spec", "run", "--yes-stale-units", "--", "fact", "add", "--summary", "x");
      const gp = JSON.parse(stateD(units));
      gp.stage_gate_status = { G0: "passed" };
      write(pj, ".spec-work/spec-state.json", JSON.stringify(gp, null, 2) + "\n");
      const n2 = khe(pj, noPy, "spec", "run", "--yes-stale-units", "--", "route", "--name", "HAS_UI", "--value", "false");
      const n3 = khe(pj, noPy, "spec", "run", "--", "fact", "add", "--summary", "x");
      const n4 = khe(pj, noPy, "spec", "run", "--", "answer", "--name", "X", "--value", "true", "--help");
      T(
        "規格已經發布（status 是 ready）時的六個登記、有閘門通過之後的 route / answer → 不跑（結束代碼 1），講清楚加 --yes-stale-units 也不會收、要重開範圍；有閘門通過之後的 fact 照一般的先停；--help 不擋",
        n1.code === 1 && /規格已經發布[(（]狀態是 ready[)）]/.test(n1.all) && /加 --yes-stale-units 也不會收/.test(n1.all) && /--yes-reopen-all/.test(n1.all) && n2.code === 1 && /已經有閘門通過了：規格工具這時不收路由旗標的變更/.test(n2.all) && n3.code === 1 && n3.all.includes("這一筆登記（fact）會改範圍指紋") && !/加 --yes-stale-units 也不會收/.test(n3.all) && !/這一次沒有跑/.test(n4.all) && /找不到 Python/.test(n4.all),
        n1.all + n2.all + n3.all + n4.all,
      );
      write(pj, ".spec-work/spec-state.json", stateD(units.slice(1)));
      write(pj, ".spec-work/copy.json", stateD(units));
      const a1 = khe(pj, noPy, "spec", "run", "--", "user-decision", "add", "--st", ".spec-work/copy.json", "--summary", "x");
      const a2 = khe(pj, noPy, "spec", "run", "--", "user-decision", "add", "--stat=.spec-work/copy.json", "--summary", "x");
      const a3 = khe(pj, noPy, "spec", "run", "--", "route", "--s", ".spec-work/copy.json", "--name", "HAS_UI", "--value", "false");
      T("--state 寫成縮寫（--s、--st、--stat=）→ 一樣讀那一份、一樣先停", a1.code === 1 && /這一次沒有跑/.test(a1.all) && a2.code === 1 && /這一次沒有跑/.test(a2.all) && a3.code === 1 && /這一次沒有跑/.test(a3.all), a1.all + a2.all + a3.all);
      const mv = JSON.parse(stateD(units.slice(1)));
      mv.project = { root: path.join(tmp, "別的位置") };
      write(pj, ".spec-work/spec-state.json", JSON.stringify(mv, null, 2) + "\n");
      const m1 = khe(pj, noPy, "spec", "run", "--", "show", "--compact");
      const m2 = khe(pj, noPy, "spec", "status");
      mv.project.root = abs(pj, ".");
      write(pj, ".spec-work/spec-state.json", JSON.stringify(mv, null, 2) + "\n");
      const m3 = khe(pj, noPy, "spec", "status");
      T(
        "專案搬過位置：狀態檔記的專案根目錄跟現在不一樣 → spec run、spec status 都講清楚（規格工具不收、三種做法、不要手改路徑）；一樣的（大小寫、結尾斜線不算）→ 不提",
        /這一份規格狀態是在 [^\n]*別的位置 做的/.test(m1.all) && /不要手改狀態檔裡的路徑/.test(m1.all) && /這一份規格狀態是在 [^\n]*別的位置 做的/.test(m2.all) && !/這一份規格狀態是在/.test(m3.all),
        m1.all + m2.all + m3.all,
      );
      const of = JSON.parse(stateD(units.slice(1)));
      of.review_findings = [{ finding_id: "FND-001", status: "open" }, { finding_id: "FND-002", status: "resolved" }];
      write(pj, ".spec-work/spec-state.json", JSON.stringify(of, null, 2) + "\n");
      const f1 = khe(pj, noPy, "spec", "status");
      of.review_findings = [{ finding_id: "FND-002", status: "resolved" }];
      write(pj, ".spec-work/spec-state.json", JSON.stringify(of, null, 2) + "\n");
      const f2 = khe(pj, noPy, "spec", "status");
      T("spec status：還有開著的審查發現 → 多印一行（閘門照樣顯示通過、發布會被擋），列出編號；都處理掉了 → 不提", /還有 1 筆審查發現開著[(（]FND-001[)）]/.test(f1.out) && !/FND-002/.test(f1.out) && !/審查發現開著/.test(f2.out), f1.out + f2.out);
      // 快照還原：快照裡的狀態是在別的位置做的 → 擋
      fs.rmSync(abs(pj, ".spec-work"), { recursive: true, force: true });
      mv.project.root = path.join(tmp, "別的位置");
      write(pj, "doc/data/specs/_spec-work-snapshot/spec-state.json", JSON.stringify(mv, null, 2) + "\n");
      const s1 = khe(pj, noPy, "spec", "snapshot", "restore");
      T("spec snapshot restore：快照裡的狀態是在別的位置做的 → 擋（還原了規格工具也不收），印三種做法；沒有寫出 .spec-work/", !s1.ok && /快照裡的規格狀態是在 [^\n]*別的位置 做的/.test(s1.all) && /不要手改狀態檔裡的路徑/.test(s1.all) && !has(pj, ".spec-work/spec-state.json"), s1.all);
      fs.rmSync(abs(pj, "doc/data/specs/_spec-work-snapshot"), { recursive: true, force: true });
      write(pj, ".spec-work/spec-state.json", stateD(units));
    }
    T(
      "freshCompletedUnits：照條件直接篩（兩個工作單元都沒有編號、一舊一新 → 新的那一個照樣列）",
      freshCompletedUnits({ scope_fingerprint: fp, scope_revision: 2, work_units: [{ status: "completed", input_revision: 2, input_fingerprint: fp }, { status: "completed", input_revision: 1, input_fingerprint: "a".repeat(64) }] }).length === 1 && freshCompletedUnits({ scope_fingerprint: fp, scope_revision: 2, work_units: [{ work_unit_id: "WU-009", status: "completed", input_revision: 2, input_fingerprint: fp }, { work_unit_id: "WU-009", status: "completed", input_revision: 1, input_fingerprint: "a".repeat(64) }] }).length === 1,
    );
    // ---------- 規格草稿已經在了，而範圍的三個面向還有沒登記使用者回答的 → kh spec status 提醒（不改結束代碼的判斷）----------
    T(
      "scopeUnanswered：只認範圍的三個面向（PROBLEM_AND_OUTCOME、SCOPE_AND_NON_GOALS、ACCEPTANCE_AND_SUCCESS），旗標不是 true 的才列；別的面向不列；狀態檔沒有這一塊回空的",
      JSON.stringify(scopeUnanswered({ scope_model: { requirement_answer_flags: { PROBLEM_AND_OUTCOME: true, SCOPE_AND_NON_GOALS: false, ACCEPTANCE_AND_SUCCESS: false, DATA_AND_LIFECYCLE: false } } })) === JSON.stringify(["SCOPE_AND_NON_GOALS", "ACCEPTANCE_AND_SUCCESS"]) && !scopeUnanswered({ scope_model: { requirement_answer_flags: { PROBLEM_AND_OUTCOME: true, SCOPE_AND_NON_GOALS: true, ACCEPTANCE_AND_SUCCESS: true, DATA_AND_LIFECYCLE: false } } }).length && !scopeUnanswered({}).length && !scopeUnanswered(null).length && !scopeUnanswered({ scope_model: { requirement_answer_flags: [] } }).length,
    );
    const sm = (flags, stage = "discovery") => JSON.stringify({ schema_version: 1, revision: 3, scope_revision: 2, scope_fingerprint: fp, stage, status: "in_progress", stage_gate_status: {}, work_units: [], scope_model: { requirement_answer_flags: flags } }, null, 2) + "\n";
    const someOpen = { PROBLEM_AND_OUTCOME: true, SCOPE_AND_NON_GOALS: false, ACCEPTANCE_AND_SUCCESS: false, DATA_AND_LIFECYCLE: false };
    // 前面的段落在這個專案留了沒有 Python 時的草稿（doc/data/specs/PROGRAM_SPEC.draft.md）：先收起來，測完放回去
    const liteDraft = abs(pj, "doc/data/specs/PROGRAM_SPEC.draft.md");
    const liteKeep = fs.existsSync(liteDraft) ? fs.readFileSync(liteDraft) : null;
    fs.rmSync(liteDraft, { force: true });
    write(pj, ".spec-work/spec-state.json", sm(someOpen));
    const g1 = khe(pj, noPy, "spec", "status");
    write(pj, ".spec-work/draft/PROGRAM_SPEC.md", "# 草稿\n");
    const g2 = khe(pj, noPy, "spec", "status");
    write(pj, ".spec-work/spec-state.json", sm({ PROBLEM_AND_OUTCOME: true, SCOPE_AND_NON_GOALS: true, ACCEPTANCE_AND_SUCCESS: true, DATA_AND_LIFECYCLE: false }));
    const g3 = khe(pj, noPy, "spec", "status");
    write(pj, ".spec-work/spec-state.json", sm(someOpen, "ready"));
    const g4 = khe(pj, noPy, "spec", "status");
    fs.rmSync(abs(pj, ".spec-work/draft"), { recursive: true, force: true });
    write(pj, ".spec-work/spec-state.json", sm(someOpen));
    write(pj, "doc/data/specs/PROGRAM_SPEC.draft.md", "# 草稿\n");
    const g5 = khe(pj, noPy, "spec", "status");
    write(pj, ".spec-work/draft/PROGRAM_SPEC.md", "# 草稿\n");
    const g6 = khe(pj, noPy, "spec", "status");
    write(pj, ".spec-work/spec-state.json", sm({ PROBLEM_AND_OUTCOME: "true", SCOPE_AND_NON_GOALS: true, DATA_AND_LIFECYCLE: false }));
    const g7 = khe(pj, noPy, "spec", "status");
    if (liteKeep) fs.writeFileSync(liteDraft, liteKeep);
    else fs.rmSync(liteDraft, { force: true });
    T(
      "spec status：還沒有草稿 → 不提；草稿在了、範圍的面向還有沒登記使用者回答的 → 提醒，列出是哪幾個（已經答的、不是範圍的面向不列），結束代碼跟沒有提醒時一樣；三個都答了 → 不提；已經發布（ready）→ 不提",
      !/規格草稿已經在了/.test(g1.out) && /規格草稿已經在了[^\n]*\.spec-work\/draft\/PROGRAM_SPEC\.md[^\n]*：SCOPE_AND_NON_GOALS[(（]範圍與非目標[)）]、ACCEPTANCE_AND_SUCCESS[(（]驗收與成功[)）]。範圍題要使用者答完、登記完才寫規格草稿/.test(g2.out) && !/PROBLEM_AND_OUTCOME|DATA_AND_LIFECYCLE/.test(g2.out) && g2.code === g1.code && !/規格草稿已經在了/.test(g3.out) && !/規格草稿已經在了/.test(g4.out),
      g1.out + g2.out + g3.out + g4.out,
    );
    T(
      "spec status：沒有 Python 時的草稿（doc/data/specs/PROGRAM_SPEC.draft.md）也算草稿；兩個草稿都在 → 只提醒一行、兩個路徑都列；旗標值不是 true（例：字串 \"true\"）當成還沒回答、缺的鍵不列",
      /規格草稿已經在了[(（]doc\/data\/specs\/PROGRAM_SPEC\.draft\.md[)）]/.test(g5.out) && /規格草稿已經在了[(（]\.spec-work\/draft\/PROGRAM_SPEC\.md、doc\/data\/specs\/PROGRAM_SPEC\.draft\.md[)）]/.test(g6.out) && g6.out.split("規格草稿已經在了").length === 2 && /：PROBLEM_AND_OUTCOME[(（]問題與成果[)）]。/.test(g7.out) && !/SCOPE_AND_NON_GOALS|ACCEPTANCE_AND_SUCCESS/.test(g7.out),
      g5.out + g6.out + g7.out,
    );
    fs.rmSync(abs(pj, ".spec-work"), { recursive: true, force: true });
  }

  // ---------- 驗收可以記「人工檢查通過」 ----------
  {
    r = kh(pj, "order", "set", "WO-0001", "--status", "proposed", "--window", "planner");
    const t1 = kh(pj, "todo", "add", "--text", "幫我做匯出", "--window", "control");
    const tid = (/T-\d{4}/.exec(t1.out) || ["T-0001"])[0];
    kh(pj, "todo", "set", tid, "--as", "order", "--order", "WO-0001", "--window", "control");
    approveRow(pj, 2, "WO-0001 docs/features/001-s 匯出", "可以,照這樣做");
    const ap = kh(pj, "order", "set", "WO-0001", "--status", "approved", "--approved", "APPROVED-002", "--said", "可以,照這樣做", "--window", "control");
    T("projS:WO-0001（manual: true）送出、批准", r.ok && ap.ok, r.all + ap.all);
    const cmd = ["--", process.execPath, "tests/s/exp.test.js"];
    kh(pj, "dispatch", "WO-0001", "--to", "engineer-support", "--window", "control");
    write(pj, "tests/s/exp.test.js", 'import assert from "node:assert";\nlet exp;\ntry { ({ exp } = await import("../../src/s/exp.js")); } catch { exp = null; }\nassert.ok(exp, "exp 還沒實作");\nassert.ok(Array.isArray(exp()));\nconsole.log("ok");\n');
    const rd = kh(pj, "test", "red", "WO-0001", "--window", "engineer-support", ...cmd);
    kh(pj, "dispatch", "WO-0001", "--to", "engineer-lead", "--window", "control");
    write(pj, "src/s/exp.js", "// 匯出\nexport const exp = () => [];\n");
    const gr = kh(pj, "test", "green", "WO-0001", "--window", "engineer-lead", ...cmd);
    // 獨立驗收那一棒的派工單，manual: true 才印 --manual-pass 那一句（先用 manual: false 派一次看不印，再改回 true 派）
    edit(pj, wo, (t) => t.replace(/^manual: true$/m, "manual: false"));
    const dvOff = kh(pj, "dispatch", "WO-0001", "--to", "engineer-support", "--window", "control");
    edit(pj, wo, (t) => t.replace(/^manual: false$/m, "manual: true"));
    const dvOn = kh(pj, "dispatch", "WO-0001", "--to", "engineer-support", "--window", "control");
    T("projS:WO-0001 紅 → 綠", rd.ok && gr.ok && /status: green/.test(read(pj, wo)), rd.all + gr.all);
    T(
      "獨立驗收的派工單，manual: true → 「要做」多印一句（紀錄放證據資料夾、跟全套測試一起下 --manual-pass <人工檢查紀錄檔>）；manual: false → 不印，只有 --manual-fail 那一句",
      dvOff.ok && dvOn.ok && /--manual-fail/.test(dvOff.out) && !/--manual-pass/.test(dvOff.out) && /這張工單有人工檢查的步驟[(（]manual: true[)）]/.test(dvOn.out) && /kh test verify WO-0001 --window engineer-support --manual-pass <人工檢查紀錄檔> -- <checks\.test 的全套指令>/.test(dvOn.out) && /doc\/data\/test-evidence\/WO-0001\//.test(dvOn.out),
      dvOff.out + "\n---\n" + dvOn.out,
    );
    const ED = "doc/data/test-evidence/WO-0001";
    const v0 = kh(pj, "test", "verify", "WO-0001", "--window", "engineer-support", ...cmd);
    T("manual: true 的工單，kh test verify 沒帶 --manual-pass 也沒帶 --manual-fail → 擋（說紀錄放證據資料夾、帶 --manual-pass <檔>；沒過帶 --manual-fail）", !v0.ok && /這張工單有人工檢查的步驟：做完把紀錄放進證據資料夾，帶 --manual-pass <檔>；沒過帶 --manual-fail/.test(v0.all) && /status: green/.test(read(pj, wo)), v0.all);
    const v1 = kh(pj, "test", "verify", "WO-0001", "--window", "engineer-support", "--manual-pass", `${ED}/沒有這個檔.md`, ...cmd);
    write(pj, `${ED}/空的.md`, "  \n");
    const v2 = kh(pj, "test", "verify", "WO-0001", "--window", "engineer-support", "--manual-pass", `${ED}/空的.md`, ...cmd);
    write(pj, "docs/人工檢查.md", "# 人工檢查\n\n照步驟做了。\n");
    const v3 = kh(pj, "test", "verify", "WO-0001", "--window", "engineer-support", "--manual-pass", "docs/人工檢查.md", ...cmd);
    const v4 = kh(pj, "test", "verify", "WO-0001", "--window", "engineer-support", "--manual-pass", `${ED}/evidence.json`, ...cmd);
    const v4b = kh(pj, "test", "verify", "WO-0001", "--window", "engineer-support", "--manual-pass", `${ED}/x.md`);
    T(
      "--manual-pass 的檔不在、是空的、不在這張工單的證據資料夾、是指令自己寫的檔 → 擋；沒接測試指令 → 用法錯誤（人工檢查要跟自動測試的驗收一起下）",
      !v1.ok && /找不到 --manual-pass 給的檔/.test(v1.all) && !v2.ok && /是空的/.test(v2.all) && !v3.ok && /要在這張工單的證據資料夾/.test(v3.all) && !v4.ok && /指令自己寫的檔/.test(v4.all) && v4b.code === 2 && /status: green/.test(read(pj, wo)),
      [v1, v2, v3, v4, v4b].map((x) => x.all).join("\n"),
    );
    write(pj, `${ED}/人工檢查.md`, "# WO-0001 人工檢查\n\n1. 按匯出：下載的檔是陣列格式。\n2. 沒有資料時：畫面顯示「沒有資料」。\n");
    const v5 = kh(pj, "test", "verify", "WO-0001", "--window", "engineer-support", "--manual-pass", "人工檢查.md", ...cmd);
    const lastV = () => JSON.parse(read(pj, `${ED}/evidence.json`)).filter((e) => e.phase === "verify").pop() || {};
    T("帶 --manual-pass 而且檔在 → 過（verified），證據記檔名和雜湊（只寫檔名也找得到證據資料夾裡的檔）", v5.ok && /status: verified/.test(read(pj, wo)) && lastV().manualPass?.path === `${ED}/人工檢查.md` && lastV().manualPass?.hash === hashFile(abs(pj, `${ED}/人工檢查.md`)), v5.all + JSON.stringify(lastV()));
    // 舊工單：沒有 manual 欄位 → 當成 false；ui: true 的印一行提醒
    edit(pj, wo, (t) => t.replace(/^manual: true\r?\n/m, "").replace(/^ui: false$/m, "ui: true"));
    const v6 = kh(pj, "test", "verify", "WO-0001", "--window", "engineer-support", ...cmd);
    T("舊工單沒有 manual 欄位 → 當成 false（不擋）；ui: true 的舊工單印一行提醒", v6.ok && /沒有 manual 欄位[(（]舊工單[)）]：當成 manual: false/.test(v6.all), v6.all);
    edit(pj, wo, (t) => t.replace(/^ui: true$/m, "ui: false\nmanual: true"));
    const subDone = () => kh(pj, "review", "submit", "WO-0001", "--kind", "done", "--result", "pass", "--independence", "window", "--window", "product-manager");
    const d1 = subDone();
    kh(pj, "test", "verify", "WO-0001", "--window", "engineer-support", "--manual-pass", "人工檢查.md", ...cmd);
    edit(pj, `${ED}/人工檢查.md`, (t) => t + "3. 事後補一行\n");
    const d2 = subDone();
    edit(pj, `${ED}/人工檢查.md`, (t) => t.replace("3. 事後補一行\n", ""));
    const d3 = subDone();
    T(
      "manual: true 的工單沒有人工檢查通過的紀錄就交完成複查 → 擋；紀錄檔在驗收記下之後被改過 → 擋；都對 → 這一項放行（這次是被派工門檻擋）",
      !d1.ok && /有人工檢查的步驟[(（]manual: true[)）]：最後一次驗收通過[^\n]*沒有人工檢查通過的紀錄/.test(d1.all) && !d2.ok && /在驗收記下之後被改過/.test(d2.all) && !d3.ok && !/有人工檢查的步驟[(（]manual: true[)）]/.test(d3.all) && /等總控派工/.test(d3.all),
      d1.all + d2.all + d3.all,
    );
    const ck = kh(pj, "check");
    T("kh check C10:manual 欄位只收 true / false（現在的工單合法）", !/manual 只能是 true \/ false/.test(ck.out), ck.out.split("\n").filter((l) => /C10/.test(l)).join("\n"));

    // ---------- 驗收通過之後發現測試缺口：總控直接退回補測試 ----------
    H("驗收後退回補測試、重複派工、交接跟工單對不上、現況檔、派工紀錄開太久、log-prompt 從檔讀、看不見的字元");
    const rw0 = kh(pj, "order", "set", "WO-0001", "--status", "rework", "--note", "缺 1,011 這種", "--window", "engineer-support");
    const rw1 = kh(pj, "order", "set", "WO-0001", "--status", "rework", "--window", "control");
    T("verified → rework：不是總控 → 擋；總控沒寫 --note → 用法錯誤；工單照舊 verified", !rw0.ok && /只有總控[(（]control[)）]可以做/.test(rw0.all) && rw1.code === 2 && /--note/.test(rw1.all) && /status: verified/.test(read(pj, wo)), rw0.all + rw1.all);
    const rw2 = kh(pj, "order", "set", "WO-0001", "--status", "rework", "--note", "缺 1,011 這種：補位的零後面接兩個數字，寫錯法測試抓不到", "--window", "control");
    const evRw = JSON.parse(read(pj, `${ED}/evidence.json`)).filter((e) => e.phase === "reopen-tests").pop() || {};
    T(
      "總控 kh order set … --status rework --note 「缺什麼」→ verified → rework，證據記一筆 reopen-tests（寫了缺什麼），下一步說先派副工程師補測試、再派主工程師用同一條指令重跑綠",
      rw2.ok && /status: rework/.test(read(pj, wo)) && /缺 1,011 這種/.test(evRw.note || "") && /派副工程師[(（]engineer-support[)）]補測試[(（]kh dispatch WO-0001 --to engineer-support --window control[)）]/.test(rw2.out) && /用同一條指令重跑綠/.test(rw2.out),
      rw2.all + JSON.stringify(evRw),
    );
    const sh = kh(pj, "order", "show", "WO-0001");
    T("rework 的下一步分兩種：要改程式才派主工程師；只缺測試先派副工程師補測試", /只缺測試、程式不用改：先派副工程師[(（]engineer-support[)）]補測試 kh dispatch WO-0001 --to engineer-support --window control/.test(sh.all), sh.all.slice(-800));
    const rw3 = kh(pj, "order", "set", "WO-0001", "--status", "rework", "--note", "x", "--window", "control");
    T("不是 verified 時 → 照舊擋（rework 只能由 kh test 產生；訊息講明驗收通過之後的例外）", !rw3.ok && /只能由 kh test 產生/.test(rw3.all) && /驗收通過之後發現測試有缺口/.test(rw3.all), rw3.all);
    const dp1 = kh(pj, "dispatch", "WO-0001", "--to", "engineer-support", "--window", "control");
    const dp2 = kh(pj, "dispatch", "WO-0001", "--to", "engineer-support", "--window", "control");
    T("工單的派工：訊息講明沒有 D 編號、不用 --received；同一棒還沒跑關卡指令又派一次 → 提醒（照樣記）", dp1.ok && /沒有 D 編號、不用 kh dispatch --received/.test(dp1.out) && !/之前已經派給/.test(dp1.out) && dp2.ok && /這一棒[(（]補測試[)）]之前已經派給 副工程師[(（]engineer-support[)）] 了/.test(dp2.out), dp1.out.slice(-600) + dp2.out.slice(-600));
    // 交接「手上的工單」寫的狀態跟現況對不上 → 簡報逐張列出
    write(pj, "doc/skills/engineer-lead/交接.md", "# 主工程師交接\n\n> 最後更新：2026-12-02 10:00（測試）\n\n## 做到哪\n- WO-0001 做完綠。\n\n## 下一步\n- 等驗收。\n\n## 手上的工單\n- WO-0001：green，等副工程師驗收\n\n## 要注意的\n- 沒有。\n");
    const cl = kh(pj, "window", "claim", "engineer-lead", "--window", "engineer-lead");
    T("開工簡報：交接「手上的工單」寫 green、工單現在是 rework → 【做到哪】列出對不上的那一張和「以工單現況為準，先把交接改成現況」；〈手上的工單〉那一節也印出來", cl.ok && /交接跟工單現況對不上：WO-0001 交接寫 green，現在是 rework/.test(cl.out) && /以工單現況為準，先把交接改成現況，再回報/.test(cl.out) && /〈手上的工單〉\s*\n- WO-0001：green/.test(cl.out), cl.out.slice(0, 2500));
    edit(pj, "doc/skills/engineer-lead/交接.md", (t) => t.replace("WO-0001：green，等副工程師驗收", "WO-0001：rework，等補測試"));
    const cl2 = kh(pj, "window", "claim", "engineer-lead", "--window", "engineer-lead");
    T("交接改成現況 → 不再提醒", cl2.ok && !/交接跟工單現況對不上/.test(cl2.out), cl2.out.slice(0, 1500));
    // C24：正式運作時，現況檔還是開工包出廠的樣子 → 不過；TASKS 一張工單都沒提 → 提醒
    const CFGF = "kickoff.config.json";
    const keepCfg = read(pj, CFGF);
    const asRun = () => write(pj, CFGF, keepCfg.replace(/"phase":\s*"kickoff"/, '"phase": "running"'));
    const keepH = read(pj, "docs/HANDOFF.md");
    write(pj, "docs/HANDOFF.md", "# Handoff\n\n開工包剛建立，還在開工（kickoff）階段。\n");
    asRun();
    const c24a = kh(pj, "check");
    write(pj, "docs/HANDOFF.md", keepH);
    const c24b = kh(pj, "check");
    const c24k = (write(pj, CFGF, keepCfg), write(pj, "docs/HANDOFF.md", "# Handoff\n\n開工包剛建立。\n"), kh(pj, "check"));
    write(pj, "docs/HANDOFF.md", keepH);
    T(
      "kh check C24：正式運作時 docs/HANDOFF.md 還寫「開工包剛建立」→ 不過（修法說總控每一步更新哪幾份）；改掉 → 這一項過；docs/TASKS.md 一張工單都沒提 → 提醒；開工階段同樣的情況只提醒、不擋",
      /✖ C24 專案的現況檔還是開工包出廠的樣子[\s\S]*docs\/HANDOFF\.md 還是開工包出廠的樣子/.test(c24a.out) && /更新 docs\/HANDOFF\.md、docs\/CONTROL_NOTES\.md/.test(c24a.out) && /✓ C24 專案的現況檔跟得上階段/.test(c24b.out) && /\? C24 docs\/TASKS\.md 一張工單都沒提/.test(c24b.out) && /\? C24 現況檔還沒寫[(（]版本定位前要寫好[)）]/.test(c24k.out) && !/✖ C24/.test(c24k.out),
      c24a.out.split("\n").filter((l) => /C24|HANDOFF|修法/.test(l)).join("\n") + "\n---\n" + c24b.out.split("\n").filter((l) => /C24/.test(l)).join("\n"),
    );
    const keepA = read(pj, "AGENTS.md");
    write(pj, "AGENTS.md", keepA + "\n（開工訪談之後由總控把這一段換成兩三句）\n");
    asRun();
    const c24c = kh(pj, "check");
    write(pj, "AGENTS.md", keepA);
    write(pj, CFGF, keepCfg);
    T("kh check C24：正式運作時 AGENTS.md §1 還是佔位文字 → 不過", /✖ C24[\s\S]*AGENTS\.md §1「這個專案是什麼」還是開工包的佔位文字/.test(c24c.out), c24c.out.split("\n").filter((l) => /C24|AGENTS/.test(l)).join("\n"));
    // kh todo review：派工紀錄開了一天以上還沒收 → 列出來
    const tq = kh(pj, "todo", "add", "--text", "幫我查一下匯出的欄位", "--window", "control");
    const tq2 = (/T-\d{4}/.exec(tq.out) || ["T-0002"])[0];
    kh(pj, "dispatch", "--task", "查匯出的欄位", "--to", "planner", "--todo", tq2, "--window", "control");
    const TJ = "doc/data/todo/todo.json";
    edit(pj, TJ, (t) => {
      const j = JSON.parse(t);
      for (const it of j.items) for (const d of it.dispatches || []) if (d.status === "open") d.at = "2026-01-01 09:00:00";
      return JSON.stringify(j, null, 2) + "\n";
    });
    const rv = kh(pj, "window", "claim", "control-assistant", "--window", "control-assistant").ok && kh(pj, "todo", "review", "--window", "control-assistant");
    T("kh todo review：派工紀錄（D 編號）開了超過一天還沒收 → 列出來（派給誰、怎麼收）", rv.ok && /派工紀錄 D-\d{4}[(（]T-\d{4}，派給 planner，2026-01-01 09:00:00[)）]開了超過一天還沒收/.test(rv.out) && /kh dispatch --received D-\d{4} --from planner --window control/.test(rv.out), rv.out);
    // kh log-prompt --text-file：原話從檔讀（反斜線、引號照原樣），記完印回來
    const raw = '路徑是 E:\\專案\\amount-words.git，「不要」改，"引號"也照原樣';
    write(pj, "doc/data/scratch/control/原話.txt", raw + "\r\n");
    const lp = kh(pj, "log-prompt", "--text-file", "doc/data/scratch/control/原話.txt", "--window", "control");
    const lpBoth = kh(pj, "log-prompt", "多寫的字", "--text-file", "doc/data/scratch/control/原話.txt", "--window", "control");
    const lpNo = kh(pj, "log-prompt", "--text-file", "doc/data/scratch/control/沒有這個.txt", "--window", "control");
    T(
      "kh log-prompt --text-file：原話從檔讀（反斜線、引號照原樣、去掉結尾換行），對話紀錄記的是同一句，記完把記下的原話印回來；命令列又寫了字 → 用法錯誤；檔不在 → 用法錯誤",
      lp.ok && read(pj, "docs/CONVERSATION_LOG.md").includes(`> ${raw}\n`) && lp.out.includes(`記下的原話：「${raw}」：跟他說的話逐字對一次`) && lpBoth.code === 2 && /只能一個來源/.test(lpBoth.all) && lpNo.code === 2 && /找不到 --text-file 的檔/.test(lpNo.all),
      lp.all + lpBoth.all + lpNo.all,
    );
    fs.rmSync(abs(pj, "doc/data/scratch/control/原話.txt"), { force: true });
    // 看不見的字元：開工訪談的原話裡有響鈴字元（程式填表時 \a 被當跳脫）→ 對不到時講出來
    const convX = convEntries("# Log\n\n### 2026-01-01 10:00:00 — CONV-001(control @ PC)\n> 放在 E:\\amount\n");
    const pX = saidProblem("「放在 E:\u0007mount」（CONV-001）", convX);
    T("開工訪談原話有看不見的字元（U+0007 響鈴）→ 對不到的原因講出是哪個字元、常見原因是跳脫；正常的字 → 不提", /看不見的字元 U\+0007/.test(pX) && /反斜線被當成跳脫/.test(pX) && !/看不見的字元/.test(saidProblem("「放在 E:\\mount」（CONV-001）", convX)), pX);
    // kh dispatch --withdraw：撤回派給那個窗口、還沒做的這一棒（例：改到別台電腦做）
    const wd0 = kh(pj, "dispatch", "WO-0001", "--withdraw", "--to", "engineer-support", "--window", "control");
    const wd1 = kh(pj, "dispatch", "WO-0001", "--withdraw", "--to", "engineer-support", "--note", "使用者改到別台電腦做", "--window", "control");
    const evWd = JSON.parse(read(pj, `${ED}/evidence.json`)).filter((e) => e.phase === "dispatch-withdrawn").pop() || {};
    const wd2 = kh(pj, "dispatch", "WO-0001", "--withdraw", "--to", "engineer-support", "--note", "再撤一次", "--window", "control");
    const dp3 = kh(pj, "dispatch", "WO-0001", "--to", "engineer-support", "--window", "control");
    T(
      "kh dispatch WO-NNNN --withdraw：沒寫 --note → 用法錯誤；寫了 → 撤回（證據記 dispatch-withdrawn：派給誰、哪一棒、原因）；再撤一次 → 擋（沒有可以撤回的）；撤回之後重新派 → 不提醒「之前已經派給」",
      wd0.code === 2 && /--note/.test(wd0.all) && wd1.ok && /撤回了：WO-0001/.test(wd1.out) && /簡報不再列「已經派給你還沒做」/.test(wd1.out) && evWd.to === "engineer-support" && evWd.for === "tests" && /別台電腦/.test(evWd.note || "") && !wd2.ok && /沒有派給 副工程師[(（]engineer-support[)）]、還沒做的這一棒可以撤回/.test(wd2.all) && dp3.ok && !/之前已經派給/.test(dp3.out),
      wd0.all + wd1.all + wd2.all + dp3.out.slice(-400),
    );
    // 交接「手上的工單」同一張寫了好幾次：每一處都比
    edit(pj, "doc/skills/engineer-lead/交接.md", (t) => t.replace("WO-0001：rework，等補測試", "WO-0001：rework，等補測試\n- 舊的寫法：WO-0001 green"));
    const cl3 = kh(pj, "window", "claim", "engineer-lead", "--window", "engineer-lead");
    edit(pj, "doc/skills/engineer-lead/交接.md", (t) => t.replace("\n- 舊的寫法：WO-0001 green", ""));
    const clc = kh(pj, "window", "claim", "control", "--window", "control");
    T(
      "開工簡報：交接「手上的工單」同一張工單第一處對、後面一處寫舊的 → 也列出來；回報對象：主工程師「回報總控一行」、總控「回報使用者一行」",
      cl3.ok && /交接跟工單現況對不上：WO-0001 交接寫 green，現在是 rework/.test(cl3.out) && /回報總控一行：【開工】/.test(cl3.out) && clc.ok && /回報使用者一行：【開工】/.test(clc.out),
      cl3.out.slice(0, 1500) + clc.out.slice(-800),
    );
    // 記憶的範例刪了、檔頭還寫「開工包建立」→ 正式運作時簡報和 C24 提醒；別台電腦的 C24 只提醒
    const MEMF = "doc/skills/engineer-lead/記憶.md";
    const keepMem = read(pj, MEMF);
    write(pj, MEMF, "# 主工程師記憶\n\n> 最後更新：2026-01-01（開工包建立）。\n\n## 2026-01-02 一條真的\n- 規矩：先跑一次全套。\n");
    asRun();
    const mh = kh(pj, "window", "claim", "engineer-lead", "--window", "engineer-lead");
    const mc = kh(pj, "check");
    const MKF = ".kickoff-computer.json";
    const keepMk = has(pj, MKF) ? read(pj, MKF) : null;
    write(pj, MKF, JSON.stringify({ ...(keepMk ? JSON.parse(keepMk) : { name: "測試機" }), main: false }, null, 2) + "\n");
    write(pj, "docs/HANDOFF.md", "# Handoff\n\n開工包剛建立。\n");
    const ma = kh(pj, "check");
    write(pj, "docs/HANDOFF.md", keepH);
    if (keepMk == null) fs.rmSync(abs(pj, MKF), { force: true });
    else write(pj, MKF, keepMk);
    write(pj, CFGF, keepCfg);
    write(pj, MEMF, keepMem);
    kh(pj, "window", "claim", "engineer-lead", "--window", "engineer-lead");
    T(
      "記憶.md 範例刪了、檔頭「最後更新」還寫開工包建立（正式運作）→ 開工簡報提醒改檔頭；kh check C24 提醒是哪個窗口；別台電腦上現況檔還是出廠樣子 → C24 只提醒（說由主電腦的總控改），不擋",
      /記憶\.md 檔頭的「最後更新」還寫著開工包建立/.test(mh.all) && /\? C24 這幾個窗口的 記憶\.md 檔頭「最後更新」還寫著開工包建立：[^\n]*engineer-lead/.test(mc.out) && /\? C24 現況檔還是開工包出廠的樣子[(（]這台是別台電腦/.test(ma.out) && !/✖ C24/.test(ma.out),
      mh.all.split("\n").filter((l) => /記憶/.test(l)).join("\n") + "\n---\n" + mc.out.split("\n").filter((l) => /C24/.test(l)).join("\n") + "\n---\n" + ma.out.split("\n").filter((l) => /C24/.test(l)).join("\n"),
    );
  }

  r = kh(pj, "help");
  T(
    "kh help：列了 computer setup --no-agent-memory / --dry-run、baseline --dry-run 不用 --said、spec run --yes-reopen-all、spec verify --all、order new --manual / --no-manual、test verify --manual-pass、window add --tier",
    r.ok && /computer setup --name <名字> \[--main --said "…"\] \[--no-agent-memory \| --agent-memory\] \[--dry-run\]/.test(r.out) && /--agent-memory：明講要接/.test(r.out) && /baseline --tag <標籤> --dry-run/.test(r.out) && /--yes-reopen-all/.test(r.out) && /--staged\] \[--all\]/.test(r.out) && /\[--manual \| --no-manual\]/.test(r.out) && /--manual-pass <人工檢查紀錄檔>/.test(r.out) && /--tier strong\|mid\|light（建議層級，沒帶是 mid；不影響門檻）/.test(r.out),
    r.out,
  );
  T("kh help：列了 spec run --yes-stale-units（已經有走查完成的工作單元時登記使用者決定；沒帶只列出、不跑）", r.ok && /spec run --yes-stale-units \[--window planner\] -- user-decision/.test(r.out) && /沒帶 --yes-stale-units 只列出是哪幾個、不跑[(（]結束代碼 1[)）]/.test(r.out), r.out);
}

// ======================================================================
// 第 16 段：幾個小程式（質問紀錄的「沒有題」、升級時補總控的開工訪談、doctor 提醒規劃師的 docs/TASKS.md）
// 派工單印 --manual-pass 那一項（第 7 點）在第 15 段的 projS 裡測（那裡才有一張 manual: true、已經綠的工單）
// ======================================================================
export async function align1Selftest(h) {
  const { T, H, kh, khr, G, write, read, edit, has, mk, tmp } = h;
  H("16. 質問紀錄寫「沒有題」、kh init 補總控的開工訪談紀錄、kh doctor 提醒規劃師的 docs/TASKS.md");

  // ---------- 6. 質問紀錄接受「真的沒有題」，但一定要寫看過哪些地方 ----------
  {
    const Q = (rows) => `# 質問紀錄\n\n## 質問清單\n\n| 編號 | 針對哪一段 | 問題 | 為什麼問（看到的依據） | 嚴重度 | 狀態 |\n|---|---|---|---|---|---|\n${rows.join("\n")}\n\n## 涵蓋的面向\n\n| 面向 | 問了哪幾題 / 不問的原因 |\n|---|---|\n${QUESTION_ASPECTS.map((a) => `| ${a} | 照題庫找過，答案在規格第 3 章 |`).join("\n")}\n\n## 規劃師的回覆和改了哪裡\n\n| 編號 | 回覆 | 處理 | 改了哪個檔的哪一段 |\n|---|---|---|---|\n\n## 還沒解決的\n\n### 第 1 輪\n\n沒有。\n\n## 結論\n\n### 第 1 輪\n\n結論：通過\n依據：沒有題\n質問的方式：另一個窗口\n`;
    const qc = (rows) => checkQuestioning(Q(rows), { result: "pass", independence: "window", round: 1, placeExists: PE6 });
    const SEEN = "看過：PROGRAM_SPEC.md 第 3、6、9 章、完成路線、DEV_METHOD §5；題庫每個面向的答案都在那幾章";
    const ok1 = qc([`| 沒有題 | 整份規劃 | | ${SEEN} | | |`]);
    const ok2 = qc([`| Q-1 | 整份規劃（看過的地方見「涵蓋的面向」） | 沒有題：十個面向照題庫逐題找過，都找得到清楚的答案 | ${SEEN} | 低 | 已解決 |`]);
    // 「問題」那一格以「沒有題」開頭的是一般的題（ok2 照一般的題查：嚴重度低、已解決 → 過，不是因為認成「沒有題」）
    T("質問清單只有一列、編號寫「沒有題」、寫了看過哪些地方 → 過（不要求嚴重度和狀態）；「問題」那一格寫「沒有題…」的照一般的題查（低、已解決 → 過）", !ok1.length && !ok2.length, ok1.concat(ok2).join("\n"));
    const b1 = qc(["| 沒有題 | 整份規劃 | | | | |"]);
    const b2 = qc(["| 沒有題 | 整份規劃 | | 看過： | | |"]);
    const b3 = qc(["| 沒有題 | 整份規劃 | | 看過：<每個面向讀了哪幾個檔、哪幾章> | | |"]);
    T(
      "寫了「沒有題」但沒寫看過哪些地方（空的、只有「看過：」、還是範本的 <…>）→ 擋，訊息說寫不出來就不能用「沒有題」",
      [b1, b2, b3].every((p) => p.some((m) => /寫了「沒有題」，但「為什麼問[(（]看到的依據[)）]」那一格沒寫看過哪些地方/.test(m))),
      [b1, b2, b3].map((p) => p.join(";")).join("\n"),
    );
    const b5 = qc([`| 沒有題 | 整份規劃 | | ${SEEN} | | |`, "| Q-2 | 驗收 | 怎麼證明? | 只有一條 | 低 | 已解決 |"]);
    const b6 = qc(["| Q-1 | | | | | |"]);
    T("寫了「沒有題」又有別的題 → 擋（只能有這一列）；一題都沒有、也沒寫「沒有題」→ 照舊擋", b5.some((m) => /就只能有這一列/.test(m)) && b6.some((m) => /一題都沒有/.test(m)), b5.join(";") + "\n" + b6.join(";"));
    const b7 = qc([`| 沒有題 | 整份規劃 | | ${SEEN} | | |`].map((x) => x)).length === 0 && checkQuestioning(Q([`| 沒有題 | 整份規劃 | | ${SEEN} | | |`]).replace("| 迴圈判定 | 照題庫找過，答案在規格第 3 章 |", "| 迴圈判定 |  |"), { result: "pass", independence: "window", round: 1 }).some((m) => /「涵蓋的面向」的「迴圈判定」沒寫/.test(m));
    T("寫「沒有題」時「涵蓋的面向」十列照樣要寫（少寫一列 → 擋）", b7);
  }

  // ---------- 8. kh init 補總控的開工訪談紀錄；kh doctor 提醒規劃師的 docs/TASKS.md ----------
  {
    const pa = path.join(tmp, "projA");
    mk(pa, "訪談質問測試", "selftest-align1");
    G(tmp, "init", "-q", "-b", "main", pa);
    kh(pa, "init");
    const cfgOf = () => JSON.parse(read(pa, "kickoff.config.json"));
    const setCfg = (fn) =>
      edit(pa, "kickoff.config.json", (t) => {
        const j = JSON.parse(t);
        fn(j);
        return JSON.stringify(j, null, 2) + "\n";
      });
    const cw = (j) => j.windows.find((w) => w.id === "control");
    setCfg((j) => (cw(j).canEdit = cw(j).canEdit.filter((g) => g !== CONTROL_INTERVIEW).concat("notes/**")));
    const before = read(pa, "kickoff.config.json");
    const a = kh(pa, "init", "--dry-run");
    T("舊專案總控的可改範圍沒有 doc/data/specs/開工訪談.md → kh init --dry-run 先印會補這一個檔，設定檔沒動", a.ok && /windows\.control\.canEdit[:：]加 doc\/data\/specs\/開工訪談\.md/.test(a.out) && read(pa, "kickoff.config.json") === before, a.out);
    const b = kh(pa, "init");
    const c = kh(pa, "init", "--dry-run");
    const ce = cw(cfgOf()).canEdit;
    T("kh init 補上那一個確切的路徑（使用者自己加的 notes/** 留著，沒有多補別的）；補過之後再跑不再印", b.ok && ce.includes(CONTROL_INTERVIEW) && ce.includes("notes/**") && ce.length === JSON.parse(before).windows.find((w) => w.id === "control").canEdit.length + 1 && !/開工訪談\.md/.test(c.out), b.out + c.out);
    setCfg((j) => {
      const p = j.windows.find((w) => w.id === "planner");
      if (!p.canEdit.includes(PLANNER_NOT_TASKS)) p.canEdit.push(PLANNER_NOT_TASKS);
    });
    const d = kh(pa, "doctor");
    const keepPlanner = JSON.stringify(cfgOf().windows.find((w) => w.id === "planner").canEdit);
    const d2 = kh(pa, "init");
    const stillThere = JSON.stringify(cfgOf().windows.find((w) => w.id === "planner").canEdit) === keepPlanner;
    setCfg((j) => {
      const p = j.windows.find((w) => w.id === "planner");
      p.canEdit = p.canEdit.filter((g) => g !== PLANNER_NOT_TASKS);
    });
    const e = kh(pa, "doctor");
    T(
      "規劃師的可改範圍還有 docs/TASKS.md → kh doctor 提醒一行（由總控登記、kh init 不自動拿掉）；kh init 真的沒拿掉；拿掉之後 doctor 不再提醒",
      /規劃師的可改範圍[^\n]*還有 docs\/TASKS\.md：這個檔由總控登記/.test(d.out) && d2.ok && stillThere && !/規劃師的可改範圍[^\n]*docs\/TASKS\.md/.test(e.out),
      d.out.slice(0, 1500) + e.out.slice(0, 600),
    );
    const v1 = { schema: 1, project: { name: "x", slug: "x" }, windows: [{ id: "control", name: "總控", canEdit: ["docs/**"], git: true }, { id: "planner", name: "開工單規劃師", canEdit: ["docs/features/**"], git: false }], rules: {} };
    const up = upgradeConfig(v1).next;
    T("schema 1 升級時不替規劃師加 docs/TASKS.md；總控補上開工訪談紀錄", !up.windows.find((w) => w.id === "planner").canEdit.includes(PLANNER_NOT_TASKS) && up.windows.find((w) => w.id === "control").canEdit.includes(CONTROL_INTERVIEW), JSON.stringify(up.windows.map((w) => [w.id, w.canEdit])));
  }
}

// ======================================================================
// 第 17 段：程式修正（半形括號、沒有規格就交 pass）
// （派工紀錄只取代派給同一個窗口的）在第 14 段派工紀錄那幾項裡測（那裡才有一串派工）
// ======================================================================
export async function reviewFixSelftest(h) {
  const { T, H, kh, khr, G, write, read, has, abs, mk, fullInterview, tmp, fillQuestion } = h;
  H("17. 「沒有題」只認編號、開工訪談要附原話 / 檔不在會擋 / kh init 從範本建、待澄清標記五種寫法、kh submit 的 --said、程式訊息的括號、沒有規格不能交 pass");

  // ---------- 「沒有題」只認編號那一格 ----------
  {
    const Q = (rows) => `# 質問紀錄\n\n## 質問清單\n\n| 編號 | 針對哪一段 | 問題 | 為什麼問（看到的依據） | 嚴重度 | 狀態 |\n|---|---|---|---|---|---|\n${rows.join("\n")}\n\n## 涵蓋的面向\n\n| 面向 | 問了哪幾題 / 不問的原因 |\n|---|---|\n${QUESTION_ASPECTS.map((a) => `| ${a} | 照題庫找過，答案在規格第 3 章 |`).join("\n")}\n\n## 規劃師的回覆和改了哪裡\n\n| 編號 | 回覆 | 處理 | 改了哪個檔的哪一段 |\n|---|---|---|---|\n\n## 還沒解決的\n\n### 第 1 輪\n\n沒有。\n\n## 結論\n\n### 第 1 輪\n\n結論：通過\n依據：看過\n質問的方式：另一個窗口\n`;
    const qc = (rows) => checkQuestioning(Q(rows), { result: "pass", independence: "window", round: 1, placeExists: PE6 });
    const a = qc(["| Q-1 | 第 5 章 | 沒有題庫來源，數字從哪裡來？ | 第 5 章沒寫 | 高 | 未回覆 |"]);
    const b = qc(["| Q-1 | 第 5 章 | 沒有題 | 第 5 章沒寫 | 中 | 已回覆 |"]);
    T("「問題」那一格以「沒有題」開頭（例：「沒有題庫來源…」）、嚴重度高、未回覆，交 pass → 擋（是一般的題，不是「沒有題」）；「問題」整格寫「沒有題」但編號是 Q-1、中、已回覆 → 一樣擋", a.some((m) => /Q-1：嚴重度「高」而且還沒解決/.test(m)) && b.some((m) => /Q-1：嚴重度「中」而且還沒解決/.test(m)), a.join(";") + "\n" + b.join(";"));
    const SEEN = "看過：PROGRAM_SPEC.md 第 3、6、9 章、完成路線、DEV_METHOD §5";
    const c = qc([`| 沒有題 | 整份規劃 | | ${SEEN} | | |`]);
    const d = qc([`| 沒有題 | 整份規劃 | | ${SEEN} | 高 | 未回覆 |`]);
    T("編號那一格整格是「沒有題」、寫了看過哪些地方 → 放行；「沒有題」那一列卻填了嚴重度高 → 擋（有高、中的題就不是沒有題）", !c.length && d.some((m) => /「沒有題」那一列不能填嚴重度和狀態；有題就給編號、照一般的寫法寫/.test(m)), c.join(";") + "\n" + d.join(";"));
  }

  // ---------- 待澄清標記的五種寫法都擋、兩種敘述不擋 ----------
  {
    const marks = ["[NEEDS CLARIFICATION: 匯出要不要含已刪除的？]", "［NEEDS CLARIFICATION：要不要分頁？］", "【NEEDS CLARIFICATION 要不要分頁】", "- NEEDS CLARIFICATION: 匯出的檔名要不要帶日期", "NEEDS CLARIFICATION ：預設排序是什麼"];
    const plain = ["這一版沒有 NEEDS CLARIFICATION。", "這一份沒有 NEEDS CLARIFICATION 標記，也沒有開放項。"];
    const hit = marks.map((m) => hasClarifyMark(`# 規格\n\n${m}\n`));
    const miss = plain.map((m) => hasClarifyMark(`# 規格\n\n${m}\n`));
    T("[、［、【 緊接著 NEEDS CLARIFICATION，和後面緊接著冒號（半形、全形，中間可以有空白）的 NEEDS CLARIFICATION，五種都算標記（擋）", hit.every(Boolean), JSON.stringify(hit));
    // 原本這兩種敘述「不擋」，現在出現就擋
    T("「沒有 NEEDS CLARIFICATION」「這一份沒有 NEEDS CLARIFICATION 標記」這種敘述也算標記（擋）", miss.every(Boolean), JSON.stringify(miss));
    const sp = (t) => structureProblems(t).filter((m) => /待澄清/.test(m));
    T("規格門檻的結構檢查用同一個判斷（沒有方括號的「NEEDS CLARIFICATION:」也擋；「這一版沒有 NEEDS CLARIFICATION。」也擋；「這一版沒有待澄清的標記。」不擋）", sp("# x\n\nNEEDS CLARIFICATION: 要不要分頁\n").length === 1 && sp("# x\n\n【NEEDS CLARIFICATION 要不要分頁】\n").length === 1 && sp("# x\n\n這一版沒有 NEEDS CLARIFICATION。\n").length === 1 && !sp("# x\n\n這一版沒有待澄清的標記。\n").length);
  }

  // ---------- 一個開工階段的假專案（測括號用）----------
  const pr = path.join(tmp, "projR");
  mk(pr, "修正測試", "selftest-review-fix");
  G(tmp, "init", "-q", "-b", "main", pr);
  kh(pr, "init");
  const IVF = "doc/data/specs/開工訪談.md";
  const TPL = "tools/kickoff/templates/開工訪談.md";

  // ---------- (a) 已確認但沒附使用者原話 → 算待確認 ----------
  {
    // 範本的每一題都要有一列（fullInterview 照範本補齊，只換第 1、4 題）
    // 原話要對得到對話紀錄（mk 用 kh log-prompt 記的 CONV-001 那一句）
    const IV = (said) => fullInterview(pr, { 1: { q: "專案叫什麼名字", said: SEED_SAID }, 4: { q: "主線分支叫什麼", said } });
    const keep = read(pr, IVF);
    const res = ["", "—", "（還沒回答）"].map((s) => {
      write(pr, IVF, IV(s));
      return { b: kh(pr, "baseline", "--tag", "baseline-v1", "--dry-run"), c: kh(pr, "check") };
    });
    write(pr, IVF, IV(SEED_SAID));
    const ok = kh(pr, "baseline", "--tag", "baseline-v1", "--dry-run");
    write(pr, IVF, keep);
    T(
      "狀態寫「已確認」但「使用者原話」是空的（空白、「—」、「（還沒回答）」）→ 版本定位前提 7 擋，訊息講明對不到對話紀錄（沒有編號）；開工階段 kh check 用 C12 提醒",
      res.every(({ b, c }) => !b.ok && /前提 7/.test(b.all) && /開工訪談還有待確認的項目：第 4 題[(（]主線分支叫什麼；寫了已確認，但「使用者原話」對不到對話紀錄：沒有對話紀錄的編號/.test(b.all) && /\? C12 開工訪談還有待確認的項目：第 4 題/.test(c.out)),
      res.map(({ b }) => b.all.slice(0, 900)).join("\n---\n"),
    );
    T("已確認、附了使用者原話 → 前提 7 不報開工訪談", !/開工訪談還有待確認/.test(ok.all) && !/找不到開工訪談紀錄/.test(ok.all), ok.all.slice(0, 900));
  }

  // ---------- (c) kh init 在開工階段從範本建開工訪談紀錄；(b) 檔不在時 C12 提醒 ----------
  {
    const keep = read(pr, IVF);
    fs.rmSync(abs(pr, IVF));
    const c0 = kh(pr, "check");
    const a = kh(pr, "init", "--dry-run");
    const aNo = !has(pr, IVF);
    const b = kh(pr, "init");
    const same = has(pr, IVF) && read(pr, IVF) === read(pr, TPL);
    write(pr, IVF, keep);
    const c = kh(pr, "init");
    const kept = read(pr, IVF) === keep;
    T(
      "開工階段沒有開工訪談紀錄 → kh check 的 C12 提醒「找不到開工訪談紀錄：照範本建」；kh init --dry-run 先印會從範本建（沒有寫）；kh init 從範本建一份（跟範本一樣）；已經有的不覆蓋",
      /\? C12 找不到開工訪談紀錄：照 tools\/kickoff\/templates\/開工訪談\.md 建 doc\/data\/specs\/開工訪談\.md/.test(c0.out) && a.ok && /從範本建立 doc\/data\/specs\/開工訪談\.md/.test(a.out) && aNo && b.ok && same && c.ok && kept && !/從範本建立 doc\/data\/specs\/開工訪談\.md/.test(c.out),
      c0.out.split("\n").filter((l) => /C12/.test(l)).join("\n") + "\n" + a.out + b.out + c.out,
    );
  }

  // ---------- kh submit 沒帶 --said 的訊息 ----------
  {
    const s = kh(pr, "submit", "--topic", "x", "--window", "control", "--what", "改了說明", "--checks", "kh check 看過");
    const o = kh(pr, "baseline", "--tag", "baseline-v1");
    T(
      "kh submit 沒帶 --said → 用法錯誤，訊息講「使用者怎麼交代這件事的原話」（不是「當下同意」）；其他指令（例：kh baseline 正式執行）照舊講「當下」同意",
      s.code === 2 && /送分支需要使用者怎麼交代這件事的原話：--said/.test(s.all) && !/當下」同意/.test(s.all) && o.code === 2 && /版本定位需要使用者「當下」同意的原話/.test(o.all),
      s.all + o.all,
    );
  }

  // ---------- 程式訊息的半形括號（少了 --xxx 的提示、開單那一行）----------
  {
    const a = kh(pr, "dispatch", "--received", "T-0001", "--window", "control");
    const b = kh(pr, "order", "new", "--title", "說明頁", "--feature", "001-r", "--src", "src/r/**", "--tests", "tests/r/**", "--window", "planner");
    T(
      "低：「少了 --from（…）」的提示用全形括號；kh order new 印「開了 WO-NNNN：<路徑>（type …，feature …，ui …，manual …，lead …，support …）」",
      a.code === 2 && /少了 --from（核對的是哪個窗口交回來的回報[(（]當初派給誰[)）]）/.test(a.all) && !/少了 --from\(/.test(a.all) && b.ok && /開了 WO-\d{4}：doc\/data\/work-orders\/[^\n]*（type feature，feature 001-r，ui false，manual false，lead engineer-lead，support engineer-support）/.test(b.out),
      a.all + b.all,
    );
  }

  // ---------- 根目錄沒有規格、沒帶 --spec-file：交 pass 擋、交 changes 不擋 ----------
  {
    const pq = "doc/data/reviews/plan/PLAN-001/質問紀錄.md";
    kh(pr, "review", "start", "plan", "--kind", "plan", "--window", "product-manager");
    fillQuestion(pr, pq, { verdict: "要修改", severity: "高", status: "未回覆" });
    const a = khr(pr, "review", "submit", "plan", "--kind", "plan", "--result", "changes", "--independence", "window", "--window", "product-manager");
    T("低：根目錄沒有 PROGRAM_SPEC.md、沒帶 --spec-file，交 changes → 不擋（要修改的結論本來就不會放行）", !has(pr, "PROGRAM_SPEC.md") && a.ok, a.all);
  }
}

// ======================================================================
// 第 18 段。
// 每一項把列出來的每一種寫法都做成一項（擋的、放行的、差一點就過的反例）
// ======================================================================
export async function round4Selftest(h) {
  const { T, H, kh, khr, khe, G, write, read, edit, has, abs, mk, fullInterview, claim, touchHandoff, quickPlan, fillQuestion, tmp, envOf, kitRoot, inKit, GOOD_DRAFT, skipped } = h;
  H("18. 待澄清標記預設擋、開工訪談五種繞法、「沒有題」那一列、派工紀錄結案、訊息和小擋、收分支重跑測試、幾個提醒");
  const doc = (line) => `# 規格\n\n${line}\n`;

  // ---------- 待澄清標記：預設擋，只放行否定句 ----------
  {
    const mustBlock = [
      ["方括號 + 冒號", "[NEEDS CLARIFICATION: 誰用？]"],
      ["全形方括號 + 全形冒號", "［NEEDS CLARIFICATION：誰用？］"],
      ["【】括號、沒有冒號", "【NEEDS CLARIFICATION 誰用？】"],
      ["沒有括號 + 半形冒號", "NEEDS CLARIFICATION: 誰用？"],
      ["沒有括號 + 全形冒號", "NEEDS CLARIFICATION：誰用？"],
      ["全形圓括號", "（NEEDS CLARIFICATION 誰用？）"],
      ["半形圓括號", "(NEEDS CLARIFICATION 誰用？)"],
      ["〔〕括號", "〔NEEDS CLARIFICATION 誰用？〕"],
      ["「」引號", "「NEEDS CLARIFICATION 誰用？」"],
      ["破折號", "NEEDS CLARIFICATION — 誰用？"],
      ["中間兩個空白", "NEEDS  CLARIFICATION: 誰用？"],
      ["中間換行", "NEEDS\nCLARIFICATION: 誰用？"],
      ["全小寫", "needs clarification: 誰用？"],
      ["大小寫混用 + 方括號", "[Needs Clarification: 誰用？]"],
      ["光禿禿一行", "NEEDS CLARIFICATION"],
      ["句子裡光禿禿的、沒有否定詞", "這一段 NEEDS CLARIFICATION"],
      ["有否定詞但帶內容", "這裡沒有說清楚 [NEEDS CLARIFICATION: 誰用？]"],
      ["程式碼區塊裡", "```\n[NEEDS CLARIFICATION: 誰用？]\n```"],
      ["一句放行、下一句帶內容", "沒有 NEEDS CLARIFICATION。[NEEDS CLARIFICATION: 誰用？]"],
      ["半形破折號（差一點：- 也算）", "NEEDS CLARIFICATION - 誰用？"],
      ["兩個連字號", "NEEDS CLARIFICATION -- 誰用？"],
      ["全形破折號", "NEEDS CLARIFICATION － 誰用？"],
      ["反引號包起來再接冒號", "`NEEDS CLARIFICATION`: 誰用？"],
      ["『』引號", "『NEEDS CLARIFICATION 誰用？』"],
    ];
    for (const [name, line] of mustBlock) T(`擋：${name}（${line.replace(/\n/g, "⏎")}）`, hasClarifyMark(doc(line)), JSON.stringify(clarifyMarks(doc(line))));
    // 原本這五種「放行」，現在出現就擋（否定句、結清的字都不再放行）
    const nowBlock = [
      ["沒有 + 光禿禿的", "沒有 NEEDS CLARIFICATION"],
      ["這一份沒有 … 標記", "這一份沒有 NEEDS CLARIFICATION 標記"],
      ["冒號前面隔了「標記」、這一句有「0 個」", "NEEDS CLARIFICATION 標記：0 個"],
      ["緊接右括號、這一句有「都解決」", "[NEEDS CLARIFICATION] 都解決了"],
      ["已無 … 。", "已無 NEEDS CLARIFICATION。"],
    ];
    for (const [name, line] of nowBlock) T(`擋：${name}（${line}）`, hasClarifyMark(doc(line)), JSON.stringify(clarifyMarks(doc(line))));
    T("放行：完全沒有這個詞（這一份規格的每一題都問過使用者了。）", !hasClarifyMark(doc("這一份規格的每一題都問過使用者了。")));
    const ms = clarifyMarks("# x\n\n第一行沒事\n這一段 NEEDS CLARIFICATION\n");
    T("擋下來時知道是哪一行（第 4 行、那一行的字）", ms.length === 1 && ms[0].line === 4 && ms[0].text === "這一段 NEEDS CLARIFICATION", JSON.stringify(ms));
    const sp = structureProblems("# x\n\n這一段 NEEDS CLARIFICATION\n").filter((m) => /待澄清/.test(m));
    T("規格門檻的結構檢查用同一個判斷：訊息印出第幾行，並多一句「要寫『已經沒有待澄清的事』，請寫『沒有待澄清的標記』」", sp.length === 1 && /第 3 行：這一段 NEEDS CLARIFICATION/.test(sp[0]) && sp[0].includes(CLARIFY_HINT) && CLARIFY_HINT === "這個英文詞只能拿來標還沒澄清的事。要寫『已經沒有待澄清的事』，請寫『沒有待澄清的標記』，不要寫出那個英文詞。", sp.join("\n"));
  }

  // ---------- 一個開工階段的假專案（C02 用）----------
  const p4 = path.join(tmp, "projR4");
  mk(p4, "關卡測試", "selftest-round4");
  G(tmp, "init", "-q", "-b", "main", p4);
  kh(p4, "init");
  const IVF = "doc/data/specs/開工訪談.md";
  const TPL = "tools/kickoff/templates/開工訪談.md";
  const bl = () => kh(p4, "baseline", "--tag", "baseline-v1", "--dry-run");

  // ---------- kh check C02 ----------
  {
    write(p4, "docs/features/001-r4/spec.md", "# spec\n\n- AC-1：基本行為\n- 這一段 NEEDS CLARIFICATION\n");
    const a = kh(p4, "check");
    write(p4, "docs/features/001-r4/spec.md", "# spec\n\n- AC-1：基本行為\n- 交叉檢查：沒有 NEEDS CLARIFICATION。\n");
    const b = kh(p4, "check");
    write(p4, "docs/features/001-r4/spec.md", "# spec\n\n- AC-1：基本行為\n\n```\n[NEEDS CLARIFICATION: 誰用？]\n```\n");
    const c = kh(p4, "check");
    write(p4, "docs/features/001-r4/spec.md", "# spec\n\n- AC-1：基本行為\n- 交叉檢查：沒有待澄清的標記。\n");
    const d = kh(p4, "check");
    fs.rmSync(abs(p4, "docs/features/001-r4"), { recursive: true, force: true });
    T(
      "kh check C02：句子裡光禿禿的 → 擋，列出檔名和第幾行、多一句改寫提示；「沒有 NEEDS CLARIFICATION。」→ 擋（原本不擋）；程式碼區塊裡的 → 照樣擋；「沒有待澄清的標記。」→ 不擋",
      /✖ C02 [^\n]*docs\/features\/001-r4\/spec\.md/.test(a.out) && /docs\/features\/001-r4\/spec\.md 第 4 行：- 這一段 NEEDS CLARIFICATION/.test(a.out) && a.out.includes(CLARIFY_HINT) && /✖ C02 /.test(b.out) && /✖ C02 /.test(c.out) && /✓ C02 /.test(d.out),
      [a, b, c, d].map((x) => x.out.split("\n").filter((l) => /C02|第 \d+ 行|沒有待澄清/.test(l)).join("\n")).join("\n---\n"),
    );
  }

  // ---------- 開工訪談紀錄：五種繞法 ----------
  {
    const keep = read(p4, IVF);
    const run7 = (text) => {
      if (text == null) fs.rmSync(abs(p4, IVF), { force: true });
      else write(p4, IVF, text);
      return bl();
    };
    const ivMsg = (r) => (r.all.split("\n").find((l) => /開工訪談還有待確認的項目|找不到開工訪談紀錄/.test(l)) || "");
    // 1. 狀態只能是「已確認」「待確認」
    for (const st of ["未確認", "確認", "OK", "已確認？", "已確認了"]) {
      const r = run7(fullInterview(p4, { 4: { q: "主線分支叫什麼", said: "", st } }));
      T(`擋：狀態寫「${st}」（原話空著）→ 前提 7 擋，寫明「狀態只能寫 已確認 或 待確認，現在是『${st}』」`, !r.ok && /前提 7/.test(r.all) && ivMsg(r).includes(`第 4 題（主線分支叫什麼；狀態只能寫 已確認 或 待確認，現在是『${st}』）`), ivMsg(r) || r.all.slice(0, 900));
    }
    {
      const r = run7(fullInterview(p4, { 4: { q: "主線分支叫什麼", said: "「用 main」", st: "" } }));
      T("擋：有題目、狀態空著 → 算還沒確認（狀態沒填）", !r.ok && ivMsg(r).includes("第 4 題（主線分支叫什麼；狀態沒填）"), ivMsg(r) || r.all.slice(0, 900));
    }
    // 2. 已確認的列，「使用者原話」要有真的字
    for (const said of ["……", "<他說的>", "「」", "—", "（還沒回答）", "還沒回答", "待補", "「同上」", "...", "-", "（CONV-004）", "「<他說的字>」（CONV-004）"]) {
      const r = run7(fullInterview(p4, { 4: { q: "主線分支叫什麼", said } }));
      T(`擋：已確認、原話是「${said}」→ 算還沒確認（對不到對話紀錄）`, !r.ok && ivMsg(r).includes("第 4 題（主線分支叫什麼；寫了已確認，但「使用者原話」對不到對話紀錄："), ivMsg(r) || r.all.slice(0, 900));
    }
    {
      // 原本這一項用 saidHasWords 驗「OK」「8」「好」算有字（那個判斷拿掉了）；現在驗：先 kh log-prompt 記下他的原字，引用那一筆 → 過
      const conv = (text) => (/記了 (CONV-\d+)/.exec(kh(p4, "log-prompt", text).out) || [])[1] || "CONV-?";
      const [cOk, c8, cGood] = ["OK", "8", "好"].map(conv);
      const r = run7(fullInterview(p4, { 2: { q: "要不要用預設", said: `「OK」（${cOk}）` }, 3: { q: "要幾個", said: `「8」（${c8}）` }, 4: { q: "主線分支叫什麼", said: `「好」（${cGood}）` } }));
      // 原本括號裡接說明（「好」（CONV-NNN，回答：…））也放行 → 整格只收「他的原字」（CONV-NNN），說明拿掉；括號裡接說明改到擋
      const rN1 = run7(fullInterview(p4, { 4: { q: "主線分支叫什麼", said: `「好」（${cGood}，回答：要不要用 main）` } }));
      T("擋：括號裡在編號後面接說明 → 整格格式不對，算還沒確認", !rN1.ok && /整格只能寫「他的原字」/.test(rN1.all), rN1.all.slice(0, 900));
      T("放行：原話只有英文「OK」、只有數字「8」、中文一個字加括號說明，各自引用 kh log-prompt 記下的那一筆 → 算已確認", !/開工訪談還有待確認|找不到開工訪談紀錄/.test(r.all), ivMsg(r) || "（沒有開工訪談的訊息）");
      const r2 = run7(fullInterview(p4, { 4: { q: "主線分支叫什麼", said: `「」（${cGood}）` } }));
      T("擋：「」裡是空的，編號找得到 → 算還沒確認", !r2.ok && ivMsg(r2).includes("「」裡面是空的"), ivMsg(r2) || r2.all.slice(0, 900));
    }
    // 3. 題號要齊（從範本讀）
    {
      const r = run7(fullInterview(p4, { 16: null }));
      T("擋：第 16 題整列刪掉 → 「第 16 題（整列不見了）」", !r.ok && ivMsg(r).includes("第 16 題（整列不見了）"), ivMsg(r) || r.all.slice(0, 900));
      const r2 = run7(fullInterview(p4, { 3: null, 9: null }));
      T("擋：中間少兩題（第 3、9 題）→ 兩題都列出來", !r2.ok && ivMsg(r2).includes("第 3 題（整列不見了）") && ivMsg(r2).includes("第 9 題（整列不見了）"), ivMsg(r2));
      const tplKeep = read(p4, TPL);
      fs.rmSync(abs(p4, TPL));
      const r3 = run7(fullInterview(p4, { 16: null }));
      write(p4, TPL, tplKeep);
      T("範本讀不到（舊專案）→ 題號這一項不查，印一行提醒", !/整列不見了/.test(r3.all) && /找不到開工訪談的範本[^\n]*這一次沒有核對題號齊不齊/.test(r3.all), r3.all.slice(0, 1200));
    }
    // 4. 找不到有「題號」「使用者原話」「狀態」的題目表
    {
      const base = fullInterview(p4);
      const r = run7(base.replace("| 狀態（已確認 / 待確認） |", "| 確認了沒 |"));
      T("擋：「狀態」欄改名 → 「找不到訪談的題目表：表頭要有『題號』『使用者原話』『狀態』」", !r.ok && ivMsg(r).includes("找不到訪談的題目表：表頭要有『題號』『使用者原話』『狀態』"), ivMsg(r) || r.all.slice(0, 900));
      const r2 = run7(base.replace("| 使用者原話 |", "| 他說的 |"));
      T("擋：「使用者原話」欄改名（「狀態」欄還在）→ 擋，說表頭少了『使用者原話』", !r2.ok && ivMsg(r2).includes("表頭少了『使用者原話』"), ivMsg(r2) || r2.all.slice(0, 900));
      const r3 = run7("# 開工訪談紀錄\n\n> 表被刪掉了。\n");
      T("擋：整張題目表刪掉 → 找不到訪談的題目表", !r3.ok && ivMsg(r3).includes("找不到訪談的題目表"), ivMsg(r3) || r3.all.slice(0, 900));
      const r4 = run7(null);
      T("擋：整個檔刪掉（開工包有範本）→ 「找不到開工訪談紀錄：照範本建」", !r4.ok && /前提 7[\s\S]*找不到開工訪談紀錄：照 tools\/kickoff\/templates\/開工訪談\.md 建/.test(r4.all), r4.all.slice(0, 900));
    }
    // 5. 「待確認的項目」那一節：收掉了沒要是「已確認」（可以接 CONV-NNN）
    {
      const sec = (v) => fullInterview(p4) + `\n## 待確認的項目\n\n| 題號或項目 | 現在先用的值 | 為什麼還沒確認 | 收掉了沒（CONV-NNN） |\n|---|---|---|---|\n| 預設-1 | 送分支的前綴 work | 使用者還沒回 | ${v} |\n`;
      for (const v of ["已確認？", "已確認了嗎", "未已確認", "確認", ""]) {
        const r = run7(sec(v));
        T(`擋：「收掉了沒」寫「${v}」→ 預設-1 還沒收掉`, !r.ok && /預設-1[(（]待確認的項目那一節還沒收掉/.test(ivMsg(r)), ivMsg(r) || r.all.slice(0, 900));
      }
      // 原本「已確認」也放行，現在要接找得到的 CONV-<數字>；原本的 CONV-003 換成對話紀錄裡真的有的那一筆（CONV-001）
      {
        const r = run7(sec("已確認"));
        T("擋：「收掉了沒」只寫「已確認」→ 預設-1 還沒收掉", !r.ok && /預設-1[(（]待確認的項目那一節還沒收掉/.test(ivMsg(r)), ivMsg(r) || r.all.slice(0, 900));
      }
      // 「已確認，CONV-001」「已確認（CONV-001）」（只寫編號、沒有原話）擋；放行的是「已確認：「他的原字」（CONV-001）」
      for (const v of ["已確認，CONV-001", "已確認（CONV-001）"]) {
        const r = run7(sec(v));
        T(`擋：「收掉了沒」只寫編號沒有原話「${v}」→ 預設-1 還沒收掉`, !r.ok && /預設-1[(（]待確認的項目那一節還沒收掉/.test(ivMsg(r)), ivMsg(r) || r.all.slice(0, 900));
      }
      for (const v of [`已確認：${SEED_SAID}`, `已確認:${SEED_SAID.replace("（", "(").replace("）", ")")}`]) {
        const r = run7(sec(v));
        T(`放行：「收掉了沒」寫「${v}」（原話等於那一筆、編號在對話紀錄找得到）→ 不報`, !/開工訪談還有待確認|找不到開工訪談紀錄|找不到訪談的題目表|找不到待確認項目的表/.test(r.all), ivMsg(r) || "（沒有開工訪談的訊息）");
      }
    }
    const good = run7(fullInterview(p4));
    write(p4, IVF, keep);
    T("全部照規矩填好（每一題都在、已確認、附原話）→ 前提 7 不報開工訪談", !/開工訪談還有待確認|找不到開工訪談紀錄|找不到訪談的題目表|整列不見了/.test(good.all), ivMsg(good) || "（沒有開工訪談的訊息）");
    const c = kh(p4, "check");
    T("開工階段 kh check 的 C12 照樣只提醒（題號齊、全部已確認 → 不提醒開工訪談）", !/✖ C12 /.test(c.out) && !/開工訪談還有待確認/.test(c.out), c.out.split("\n").filter((l) => /C12/.test(l)).join("\n"));
  }

  // ---------- 質問紀錄「沒有題」那一列 ----------
  {
    const Q = (rows) => `# 質問紀錄\n\n## 質問清單\n\n| 編號 | 針對哪一段 | 問題 | 為什麼問（看到的依據） | 嚴重度 | 狀態 |\n|---|---|---|---|---|---|\n${rows.join("\n")}\n\n## 涵蓋的面向\n\n| 面向 | 問了哪幾題 / 不問的原因 |\n|---|---|\n${QUESTION_ASPECTS.map((a) => `| ${a} | 照題庫找過，答案在規格第 3 章 |`).join("\n")}\n\n## 規劃師的回覆和改了哪裡\n\n| 編號 | 回覆 | 處理 | 改了哪個檔的哪一段 |\n|---|---|---|---|\n\n## 還沒解決的\n\n### 第 1 輪\n\n沒有。\n\n## 結論\n\n### 第 1 輪\n\n結論：通過\n依據：看過\n質問的方式：另一個窗口\n`;
    const qc = (rows) => checkQuestioning(Q(rows), { result: "pass", independence: "window", round: 1, placeExists: PE6 });
    const SEEN = "看過：PROGRAM_SPEC.md 第 3、6、9 章、完成路線、DEV_METHOD §5";
    const NONE_MSG = /「沒有題」那一列不能填嚴重度和狀態；有題就給編號、照一般的寫法寫/;
    for (const [what, row] of [
      ["嚴重度「低」", `| 沒有題 | 整份規劃 | | ${SEEN} | 低 | |`],
      ["嚴重度「嚴重」", `| 沒有題 | 整份規劃 | | ${SEEN} | 嚴重 | |`],
      ["嚴重度「High」", `| 沒有題 | 整份規劃 | | ${SEEN} | High | |`],
      ["嚴重度「高」（「沒有題」那一列填了嚴重度）", `| 沒有題 | 整份規劃 | | ${SEEN} | 高 | 未回覆 |`],
      ["只填了狀態「已解決」", `| 沒有題 | 整份規劃 | | ${SEEN} | | 已解決 |`],
      ["只填了狀態「未回覆」", `| 沒有題 | 整份規劃 | | ${SEEN} | | 未回覆 |`],
      ["「問題」那一格寫了一個真的問題", `| 沒有題 | 整份規劃 | 數字從哪裡來？ | ${SEEN} | | |`],
      ["「問題」那一格寫「還沒有題」（不是「沒有」「無」開頭）", `| 沒有題 | 整份規劃 | 還沒有題 | ${SEEN} | | |`],
    ]) {
      const p = qc([row]);
      T(`擋：「沒有題」那一列${what}`, p.some((m) => NONE_MSG.test(m)), p.join("\n"));
    }
    // 原本「沒有」「無」開頭的放行，現在問題格只認空的、—、-、「沒有題」
    for (const [what, row] of [
      ["問題格寫「沒有新的題」、嚴重度和狀態空著", `| 沒有題 | 整份規劃 | 沒有新的題 | ${SEEN} | | |`],
      ["問題格寫「無」", `| 沒有題 | 整份規劃 | 無 | ${SEEN} | | |`],
    ]) {
      const p = qc([row]);
      T(`擋：「沒有題」那一列${what}`, p.some((m) => NONE_MSG.test(m)), p.join("\n"));
    }
    for (const [what, row] of [
      ["問題格寫「沒有題」", `| 沒有題 | 整份規劃 | 沒有題 | ${SEEN} | | |`],
      ["問題格、嚴重度、狀態都寫「—」", `| 沒有題 | 整份規劃 | — | ${SEEN} | — | — |`],
      ["嚴重度和狀態寫「-」", `| 沒有題 | 整份規劃 | | ${SEEN} | - | - |`],
    ]) {
      const p = qc([row]);
      T(`放行：「沒有題」那一列${what}、看過哪些地方有寫`, !p.length, p.join("\n"));
    }
    for (const sev of ["嚴重", "High", ""]) {
      const p = qc([`| Q-1 | 第 5 章 | 數字從哪裡來？ | 第 5 章沒寫 | ${sev} | 已解決 |`]);
      T(`一般的題：嚴重度「${sev}」→ 擋（只能是 高 / 中 / 低）`, p.some((m) => new RegExp(`Q-1：嚴重度只能是 高 / 中 / 低，現在是「${sev}」`).test(m)), p.join("\n"));
    }
  }

  // ---------- 派工紀錄：結案和提示 ----------
  {
    const tj = () => JSON.parse(read(p4, "doc/data/todo/todo.json"));
    kh(p4, "todo", "add", "--text", "幫我把匯出功能看一遍", "--window", "control");
    const tid = tj().items[tj().items.length - 1].id;
    kh(p4, "dispatch", "--task", "看匯出的程式", "--to", "engineer-lead", "--todo", tid, "--window", "control");
    kh(p4, "dispatch", "--task", "看匯出的測試", "--to", "engineer-support", "--todo", tid, "--window", "control");
    const ds = tj().items.find((t) => t.id === tid).dispatches;
    const [dA, dB] = ds.map((d) => d.id);
    const a = kh(p4, "dispatch", "--received", tid, "--from", "engineer-lead", "--window", "control");
    T(
      "派 A、派 B、收 A → 下一步列出 B 那一筆（D-NNNN → 副工程師（engineer-support）），寫「等那幾筆回報、核對後一樣記已收到」，不印 kh todo done",
      a.ok && new RegExp(`${dB} → 副工程師[(（]engineer-support[)）]`).test(a.out) && /等那幾筆回報、核對後一樣記已收到/.test(a.out) && !/kh todo done/.test(a.out),
      a.all,
    );
    const b = kh(p4, "todo", "done", tid, "--note", "看過回報", "--window", "control");
    const bDrop = kh(p4, "todo", "set", tid, "--as", "dropped", "--said", "不用做了", "--window", "control");
    T("這時 kh todo done → 擋（派給不只一個窗口）、請總控逐筆 --received；--as dropped 也一樣擋", !b.ok && /派給不只一個窗口|還有派給 \d+ 個窗口/.test(b.all) && new RegExp(`kh dispatch --received ${dB} --from engineer-support`).test(b.all) && !bDrop.ok && /改成不做/.test(bDrop.all) && tj().items.find((t) => t.id === tid).status !== "完成", b.all + bDrop.all);
    // 兩個窗口都還開著（新的一筆交辦）：todo done 照樣擋
    kh(p4, "todo", "add", "--text", "幫我查兩個地方", "--window", "control");
    const tid2 = tj().items[tj().items.length - 1].id;
    kh(p4, "dispatch", "--task", "查 A", "--to", "planner", "--todo", tid2, "--window", "control");
    kh(p4, "dispatch", "--task", "查 B", "--to", "frontend-engineer", "--todo", tid2, "--window", "control");
    const b2 = kh(p4, "todo", "done", tid2, "--note", "x", "--window", "control");
    T("兩筆都還開著（派給兩個窗口）→ kh todo done 擋，兩筆都列出來", !b2.ok && /→ 開工單規劃師[(（]planner[)）]/.test(b2.all) && /→ 前端工程師[(（]frontend-engineer[)）]/.test(b2.all), b2.all);
    const c = kh(p4, "dispatch", "--received", dB, "--from", "engineer-support", "--window", "control");
    const d = kh(p4, "todo", "done", tid, "--note", "兩份回報都核對過", "--window", "control");
    T("再收 B（用 D-NNNN）→ 全部都收了才印 kh todo done；kh todo done 過", c.ok && new RegExp(`kh todo done ${tid}`).test(c.out) && !/還有別的開著的派工紀錄/.test(c.out) && d.ok && tj().items.find((t) => t.id === tid).status === "完成", c.all + d.all);
    kh(p4, "todo", "add", "--text", "幫我量一下首頁", "--window", "control");
    const tid3 = tj().items[tj().items.length - 1].id;
    kh(p4, "dispatch", "--task", "量首頁", "--to", "engineer-lead", "--todo", tid3, "--window", "control");
    const one = tj().items.find((t) => t.id === tid3).dispatches[0].id;
    const e = kh(p4, "todo", "done", tid3, "--note", "看了回報", "--window", "control");
    T("只派給一個窗口 → kh todo done 過，印出關了哪一筆（D-NNNN → 主工程師（engineer-lead））", e.ok && new RegExp(`還開著的派工紀錄一起關掉：${one} → 主工程師[(（]engineer-lead[)）]`).test(e.out) && tj().items.find((t) => t.id === tid3).dispatches[0].status === "closed", e.all);
    const f = kh(p4, "dispatch", "--received", tid3, "--from", "engineer-lead", "--window", "control");
    T("沒有開著的派工時的訊息：窗口名字只印一次（不是「主工程師（engineer-lead）（engineer-lead）」）", !f.ok && /主工程師[(（]engineer-lead[)）]、還開著的派工紀錄/.test(f.all) && !/[(（]engineer-lead[)）][(（]engineer-lead[)）]/.test(f.all), f.all);
    // 收掉 tid2 的兩筆（讓後面 kh check 乾淨）
    kh(p4, "dispatch", "--received", tid2, "--from", "planner", "--window", "control");
    kh(p4, "dispatch", "--received", tid2, "--from", "frontend-engineer", "--window", "control");
    T("用 D-NNNN 收 A 的那一筆也算同一筆交辦（前面測過的 A 是 " + dA + "）", tj().items.find((t) => t.id === tid).dispatches.every((x) => x.status === "closed"));
  }

  // ---------- 幾處訊息和小擋 ----------
  {
    const s = kh(p4, "submit", "--topic", "x", "--window", "control", "--said", "好", "--what", "改了說明", "--checks", "kh check 看過");
    const o = kh(p4, "baseline", "--tag", "baseline-v1", "--said", "好");
    T(
      "kh submit --said 太短 → 訊息講「使用者怎麼交代這件事的原話」，不寫「回答：要不要送分支」；kh baseline 的同一個檢查不動（照舊附「回答：要不要版本定位」）",
      s.code === 2 && /--said 的原話太短/.test(s.all) && /使用者怎麼交代這件事的原話/.test(s.all) && !/回答：要不要/.test(s.all) && o.code === 2 && /回答：要不要版本定位/.test(o.all),
      s.all + o.all,
    );
    const pq = "doc/data/reviews/plan/PLAN-001/質問紀錄.md";
    kh(p4, "review", "start", "plan", "--kind", "plan", "--window", "product-manager");
    fillQuestion(p4, pq);
    const sub = (...x) => khr(p4, "review", "submit", "plan", "--kind", "plan", "--independence", "window", "--window", "product-manager", ...x);
    write(p4, "doc/data/specs/PROGRAM_SPEC.draft.md", "  \n\n\t\n");
    const e1 = sub("--result", "pass", "--spec-file", "doc/data/specs/PROGRAM_SPEC.draft.md");
    const e2 = sub("--result", "changes", "--spec-file", "doc/data/specs/PROGRAM_SPEC.draft.md");
    write(p4, "PROGRAM_SPEC.md", "\n   \n");
    const e3 = sub("--result", "pass");
    const e4 = sub("--result", "changes");
    fs.rmSync(abs(p4, "PROGRAM_SPEC.md"));
    const rounds = () => (has(p4, "doc/data/reviews/plan/PLAN-001/review.json") ? JSON.parse(read(p4, "doc/data/reviews/plan/PLAN-001/review.json")).filter((x) => x.phase === "review-plan").length : 0);
    T("--spec-file 指到只有空白的檔：交 pass、交 changes 都擋（沒有東西可以審），沒有記任何一輪", [e1, e2].every((x) => !x.ok && /是空的[(（]沒有內容，或只有空白[)）]/.test(x.all)) && rounds() === 0, e1.all + e2.all);
    T("沒帶 --spec-file、根目錄的 PROGRAM_SPEC.md 只有空白：交 pass、交 changes 都擋", [e3, e4].every((x) => !x.ok && /PROGRAM_SPEC\.md 是空的/.test(x.all)) && rounds() === 0, e3.all + e4.all);
    write(p4, "doc/data/specs/PROGRAM_SPEC.draft.md", GOOD_DRAFT);
    const ok1 = sub("--result", "pass", "--spec-file", "doc/data/specs/PROGRAM_SPEC.draft.md");
    T("放行（對照）：--spec-file 指到有內容的草稿 → 交得出去", ok1.ok && rounds() === 1, ok1.all);
    T("kh review submit plan 印「再交一輪確認發布版」的地方後面接那一句", ok1.ok && /再交一輪確認發布版/.test(ok1.out) && ok1.out.includes(CONFIRM_ROUND_NOTE), ok1.out);
    write(p4, "PROGRAM_SPEC.md", GOOD_DRAFT);
    const b7 = bl();
    fs.rmSync(abs(p4, "PROGRAM_SPEC.md"));
    T("版本定位前提 7（審的不是根目錄發布的那一份）的「再交一輪確認發布版」後面也接那一句", !b7.ok && /再交一輪確認發布版/.test(b7.all) && b7.all.includes(CONFIRM_ROUND_NOTE), b7.all.slice(0, 2000));
    const hp = kh(p4, "help");
    T("kh help 的「再交一輪確認發布版」後面也有那一句", hp.ok && /再交一輪確認發布版/.test(hp.out) && /這一輪除了確認發布版跟審過的那一份一樣，前幾輪沒審過的[(（]迴圈判定、通用開發法、feature 文件、/.test(hp.out) && /第一批工單、完成路線[)）]要照十個面向審完/.test(hp.out), hp.out.split("\n").filter((l) => /確認發布版|十個面向/.test(l)).join("\n"));
  }

  // ---------- 幾個提醒 ----------
  {
    // 7-1 accepted 沒有棒可派
    const on = kh(p4, "order", "new", "--title", "匯出", "--feature", "001-r4", "--src", "src/r4/**", "--tests", "tests/r4/**", "--window", "planner");
    const wo = (/WO-\d{4}/.exec(on.out) || [""])[0];
    const f = `doc/data/work-orders/${fs.readdirSync(abs(p4, "doc/data/work-orders")).find((x) => x.startsWith(wo))}`;
    edit(p4, f, (t) => t.replace(/^status: .*$/m, "status: accepted"));
    const a = kh(p4, "dispatch", wo, "--to", "engineer-lead", "--window", "control");
    edit(p4, f, (t) => t.replace(/^status: .*$/m, "status: draft"));
    const b = kh(p4, "dispatch", wo, "--to", "engineer-lead", "--window", "control");
    T(
      "工單在 accepted 時 kh dispatch WO-NNNN → 照舊擋，下一步多一句「這張工單現在沒有下一棒可以派；要請某個窗口單獨跑測試或查東西，用 kh dispatch --task …」；別的狀態（draft）不多印這一句",
      on.ok && !a.ok && /這張工單現在沒有下一棒可以派；要請某個窗口單獨跑測試或查東西，用 kh dispatch --task "…" --to <窗口> --todo T-NNNN/.test(a.all) && !b.ok && !/沒有下一棒可以派/.test(b.all),
      a.all + b.all,
    );
    // 7-2 kh spec status：證據的查證日不是今天
    const st = (obj) => {
      write(p4, ".spec-work/spec-state.json", JSON.stringify(obj));
      return khe(p4, { KICKOFF_PYTHON: "none" }, "spec", "status");
    };
    const baseState = { stage: "research", work_units: [], scope_fingerprint: "a".repeat(64) };
    const s1 = st({ ...baseState, evidence_records: [{ status: "active", checked_at: "2020-01-01" }, { status: "active", checked_at: today() }, { status: "superseded", checked_at: "2020-01-01" }, { status: "active", checked_at: "不是日期" }] });
    const s2 = st({ ...baseState, evidence_records: [{ status: "active", checked_at: today() }] });
    const s3 = st({ ...baseState });
    const s4 = st({ ...baseState, evidence_records: "格式不對" });
    fs.rmSync(abs(p4, ".spec-work"), { recursive: true, force: true });
    T("有效證據兩筆查證日不是今天（一筆舊日期、一筆認不得的日期；已被取代的那一筆不算）→ 多印「有 2 筆證據的查證日不是今天；線上模式發布當天要重查」", /有 2 筆證據的查證日不是今天；線上模式發布當天要重查/.test(s1.out), s1.out);
    T("全部是今天、沒有 evidence_records、格式認不得 → 都不印，不報錯；結束代碼的規則不變（跟沒有證據時一樣）", ![s2, s3, s4].some((x) => /證據的查證日不是今天/.test(x.out)) && s1.code === s3.code && s2.code === s3.code && s4.code === s3.code && ![s1, s2, s3, s4].some((x) => /TypeError|Error:/.test(x.all)), [s2, s3, s4].map((x) => `${x.code} ${x.out.slice(-300)}`).join("\n"));
    T("evidenceNotToday：讀不到（沒有陣列）回 -1、空陣列 0", evidenceNotToday({}) === -1 && evidenceNotToday({ evidence_records: [] }) === 0 && evidenceNotToday(null) === -1);
    // 7-3 檔頭的 scope_fingerprint 跟規格狀態的範圍指紋
    const A = "a".repeat(64);
    const B = "b".repeat(64);
    const raw = (fp) => `---\nspec_schema_version: "1.1"\n${fp == null ? "" : `scope_fingerprint: "${fp}"\n`}---\n\n# 規格\n`;
    T("--staged：檔頭的 scope_fingerprint 跟規格狀態現在的不一樣 → 算一項沒過（跟舊輸入的工作單元同一類的列法）", /^發布前的狀態：等待發布的規格檔頭的 scope_fingerprint/.test(stagedFingerprintProblem(raw(B), { scope_fingerprint: A })), stagedFingerprintProblem(raw(B), { scope_fingerprint: A }));
    T("一樣 → 不報；檔頭沒有這個欄位 → 不查；狀態檔讀不到範圍指紋 → 不查", !stagedFingerprintProblem(raw(A), { scope_fingerprint: A }) && !stagedFingerprintProblem(raw(null), { scope_fingerprint: A }) && !stagedFingerprintProblem(raw(B), {}) && !stagedFingerprintProblem(raw(B), null));
    T("檔頭還是範本的佔位字（{{SCOPE_FINGERPRINT}}）→ 跟狀態檔的不一樣，算沒過", !!stagedFingerprintProblem(raw("{{SCOPE_FINGERPRINT}}"), { scope_fingerprint: A }));
    // 7-4 交接可能是舊的：判斷條件不變，話照實講
    claim(p4, "control");
    kh(p4, "todo", "add", "--text", "關卡測試：讓總控跑一次關卡指令", "--window", "control");
    const tidx = JSON.parse(read(p4, "doc/data/todo/todo.json")).items.slice(-1)[0].id;
    kh(p4, "todo", "set", tidx, "--as", "answered", "--window", "control");
    const c1 = kh(p4, "window", "claim", "control", "--window", "control");
    T(
      "最後一次關卡指令之後交接沒變 → 照樣提醒（條件不變），話改成照實講兩種情況（有新的事就補；那之前剛更新、之後沒有新的事就不用改）",
      /交接可能是舊的：這個窗口最後一次跑關卡指令[(（][^)）]+[)）]之後，交接沒有再變過。那之後如果還有新的進度、決定或要注意的事，交接就是舊的，先補；如果交接是在那之前剛更新、之後沒有新的事，就不用改/.test(c1.out),
      (c1.out.match(/.*交接可能是舊的.*/) || [c1.out.slice(0, 1500)])[0],
    );
    // 7-5 簡報印交接時，反引號裡的 HTML 註解原樣印出來
    edit(p4, "doc/skills/control/交接.md", (t) => t.replace(/^## 做到哪[^\n]*\n/m, (m) => `${m}\n- 規劃師要刪掉第一行的 \`<!-- kickoff:dev-method-base 這一行刪掉才算改過 -->\` 標記\n<!-- 這一段是給人看的註解，不該印出來 -->\n`));
    const c2 = kh(p4, "window", "claim", "control", "--window", "control");
    T("開工簡報印交接：反引號裡的 <!-- kickoff:dev-method-base … --> 原樣印出來；反引號外面的 HTML 註解照舊不印", c2.out.includes("`<!-- kickoff:dev-method-base 這一行刪掉才算改過 -->`") && !c2.out.includes("不該印出來") && !/交接可能是舊的：這個窗口最後一次跑關卡指令/.test(c2.out), (c2.out.split("【做到哪】")[1] || "").slice(0, 900));
    // 7-6 前提 6 的訊息分兩層、全形冒號
    const dm = read(p4, "docs/DEV_METHOD.md");
    write(p4, "docs/DEV_METHOD.md", `<!-- kickoff:dev-method-base 測試 -->\n${dm}`);
    const d6 = bl();
    write(p4, "docs/DEV_METHOD.md", dm);
    T("kh baseline --dry-run 前提 6：「通用開發法還沒填完：」一行、每一項另起一行，冒號是全形（不再兩層黏在一起、中間半形冒號）", !d6.ok && /前提 6[^\n]*\n\s+- 通用開發法還沒填完：\n\s+- 通用開發法還是基底附的預設/.test(d6.all) && !/通用開發法還沒填完:/.test(d6.all), (d6.all.split("前提 6")[1] || "").slice(0, 500));
  }

  // ---------- 收分支：合併前測試沒過要重跑；主線本來就紅，合併後也照跑 ----------
  {
    const pR = path.join(tmp, "projRecv");
    const flaky = path.join(tmp, "flaky 測試");
    fs.mkdirSync(flaky, { recursive: true });
    // 假的測試指令：每跑一次計數加一；pattern 的第 n 個字（超過就用最後一個）是 1 就失敗
    fs.writeFileSync(path.join(flaky, "flaky.cjs"), 'const fs = require("fs");\nconst p = require("path");\nconst d = __dirname;\nconst n = +(fs.existsSync(p.join(d, "count.txt")) ? fs.readFileSync(p.join(d, "count.txt"), "utf8") : 0) || 0;\nfs.writeFileSync(p.join(d, "count.txt"), String(n + 1));\nconst pat = fs.readFileSync(p.join(d, "pattern.txt"), "utf8").trim() || "0";\nprocess.exit(pat[Math.min(n, pat.length - 1)] === "1" ? 1 : 0);\n');
    const setPat = (pat) => (fs.writeFileSync(path.join(flaky, "pattern.txt"), pat), fs.writeFileSync(path.join(flaky, "count.txt"), "0"));
    const count = () => +fs.readFileSync(path.join(flaky, "count.txt"), "utf8");
    setPat("0");
    mk(pR, "收分支測試", "selftest-recv");
    edit(pR, "kickoff.config.json", (t) => {
      const j = JSON.parse(t);
      j.checks.test = `node "${path.join(flaky, "flaky.cjs")}"`;
      return JSON.stringify(j, null, 2) + "\n";
    });
    G(tmp, "init", "-q", "-b", "main", pR);
    kh(pR, "init");
    kh(pR, "computer", "setup", "--name", "Main-PC", "--main", "--said", "這台設成主電腦", "--agent-memory");
    const qp = quickPlan(pR);
    G(pR, "add", "-A");
    G(pR, "commit", "-q", "-m", "kickoff: 收分支測試");
    const bs = kh(pR, "baseline", "--tag", "baseline-v1", "--said", "可以,定位");
    claim(pR, "control");
    T("前置：假專案版本定位完成（checks.test 是會照計數決定成敗的假測試）", qp.ok && bs.ok, qp.all + bs.all);
    const d = new Date();
    const mmdd = `${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const head = () => G(pR, "rev-parse", "HEAD").out.trim();
    const scen = (name, pat, extra = []) => {
      const br = `work/main-pc-${mmdd}-${name}`;
      G(pR, "switch", "-q", "-c", br);
      write(pR, `docs/r4-${name}.md`, `# ${name}\n`);
      G(pR, "add", "--", `docs/r4-${name}.md`);
      G(pR, "commit", "-q", "-m", `${name}`);
      G(pR, "switch", "-q", "main");
      touchHandoff(pR, "control");
      claim(pR, "control");
      setPat(pat);
      const h0 = head();
      const r = kh(pR, "receive", "--branch", br, "--said", "可以合", "--window", "control", ...extra);
      const merged = G(pR, "log", "--merges", "--format=%s", `${h0}..main`).out.includes(`收分支:${br}`);
      return { r, n: count(), merged, br };
    };
    const dry = scen("dry", "1", ["--dry-run"]);
    T("--dry-run 不變：不跑測試（計數是 0）、什麼都沒合", dry.r.ok && dry.n === 0 && !dry.merged, dry.r.all);
    G(pR, "branch", "-q", "-D", dry.br);
    const a = scen("flaky-ok", "10");
    T(
      "合併前第一次沒過、重跑通過 → 印「合併前第一次沒過、重跑通過，可能是不穩定的測試，要另外處理」，不當成主線紅；合併後照常跑（一共跑 3 次）、過了就合",
      a.r.ok && /合併前第一次沒過、重跑通過，可能是不穩定的測試，要另外處理/.test(a.r.all) && !/連兩次都沒過/.test(a.r.all) && a.n === 3 && a.merged,
      a.r.all,
    );
    const b = scen("flaky-bad", "101");
    T("合併前第一次沒過、重跑通過，合併後沒過 → 照常擋：退回合併前、結束代碼不是 0", !b.r.ok && /合併前第一次沒過、重跑通過/.test(b.r.all) && /合併後檢查沒過，已經退回合併前/.test(b.r.all) && b.n === 3 && !b.merged, b.r.all);
    G(pR, "branch", "-q", "-D", b.br);
    const c = scen("red-green", "110");
    T("合併前連兩次沒過（主線本來就紅）→ 印警告；合併後照跑一次，過了 → 印「合併前主線是紅的，合併後過了」，合進去、結束代碼 0", c.r.ok && /合併前連兩次都沒過/.test(c.r.all) && /合併前主線是紅的，合併後過了/.test(c.r.all) && c.n === 3 && c.merged, c.r.all);
    const e = scen("red-red", "1");
    T(
      "合併前連兩次沒過、合併後還是沒過 → 合併後有跑（一共 3 次）、印「合併後 test 還是沒過；主線本來就是紅的，分不出跟這條分支有沒有關係。先把主線修綠再收下一條」、不退回合併、結束代碼不是 0",
      e.r.code !== 0 && /合併前連兩次都沒過/.test(e.r.all) && /合併後 test 還是沒過[^\n]*；主線本來就是紅的，分不出跟這條分支有沒有關係。先把主線修綠再收下一條/.test(e.r.all) && e.n === 3 && e.merged && !/已經退回合併前/.test(e.r.all),
      e.r.all,
    );
  }

  // ---------- 開工包帶進專案的文字檔固定 LF：第一次 git add 不印換行警告 ----------
  {
    const np = path.resolve(kitRoot, "..", "scripts", "new-project.mjs");
    if (!inKit || !fs.existsSync(np)) skipped.push("第 18 段「各種基底建出來的專案第一次 git add 不印換行警告」：這裡是複製出來的專案，沒有技能資料夾的 scripts/new-project.mjs");
    else
      for (const base of ["node", "web", "node+web", "none"]) {
        const dir = path.join(tmp, `lf-${base.replace("+", "-")}`);
        const mkp = run(process.execPath, [np, "--path", dir, "--name", "換行測試", "--slug", `lf-${base.replace("+", "-")}`, "--base", base], { env: envOf(dir) });
        G(tmp, "init", "-q", "-b", "main", dir);
        const ini = kh(dir, "init");
        // 不經過 kh 的 run（它會濾掉這種警告），直接看 git 印了什麼
        const add = spawnSync("git", ["-c", "core.autocrlf=true", "-c", "core.safecrlf=warn", "-C", dir, "add", "-A"], { encoding: "utf8", env: envOf(dir) });
        const warns = String(add.stderr || "").split(/\r?\n/).filter((l) => /(?:LF|CRLF) will be replaced by/.test(l));
        T(`--base ${base}：建專案、kh init 之後，core.autocrlf=true 下第一次 git add -A 不印換行警告`, mkp.ok && ini.ok && add.status === 0 && !warns.length, `${mkp.err}${ini.err}\n${warns.slice(0, 12).join("\n")}`);
      }
  }
}

// ======================================================================
// 第 19 段。
// 每一項列出來的每一種寫法都做成一項（擋的、放行的、差一點就過的反例）
// ======================================================================
export async function round4FinishSelftest(h) {
  const { T, H, kh, khe, G, write, read, edit, has, abs, mk, fillQuestion, fillOrder, feature, addRound, tmp, GOOD_DRAFT } = h;
  H("19. 否定判斷收緊、派工之後的下一步、版本定位的訊息分行、測試證據 .log 固定 LF、兩種正式做法的附件、質問紀錄範本");
  const doc = (line) => `# 規格\n\n${line}\n`;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

  // ---------- 待澄清標記：光禿禿的只有兩種情況不算 ----------
  {
    const mustBlock = [
      ["否定詞和這一處中間隔了別的字（無法決定）", "這裡無法決定 NEEDS CLARIFICATION"],
      ["否定詞和這一處中間隔了別的字（沒有說清楚）", "這裡沒有說清楚 NEEDS CLARIFICATION"],
      ["「無」是別的詞的一部分（無論如何）", "無論如何 NEEDS CLARIFICATION"],
      ["否定詞後面隔了不在清單裡的詞（沒有標記）", "沒有標記 NEEDS CLARIFICATION"],
      ["否定詞在這一處後面（不是緊接在前面）", "NEEDS CLARIFICATION 沒有"],
      ["否定詞在上一句（句號隔開）", "沒有。NEEDS CLARIFICATION"],
      ["結清的字前面是「沒」（還沒全部解決）", "[NEEDS CLARIFICATION] 還沒全部解決"],
      ["結清的字前面是「沒有」（沒有全部解決）", "[NEEDS CLARIFICATION] 沒有全部解決"],
      ["結清的字前面是「未」（未已解決）", "NEEDS CLARIFICATION 未已解決"],
      ["「0 個」前面是數字（10 個）", "NEEDS CLARIFICATION 標記：10 個"],
      ["結清的字在這一處前面（不算）", "都解決了嗎 NEEDS CLARIFICATION"],
      ["帶內容的照樣擋（沒有任何 + 冒號）", "沒有任何 NEEDS CLARIFICATION: 誰用？"],
    ];
    for (const [name, line] of mustBlock) T(`擋：${name}（${line}）`, hasClarifyMark(doc(line)), JSON.stringify(clarifyMarks(doc(line))));
    // 原本這些「放行」（否定詞緊接在前、結清的字在後），現在出現就擋；只有完全沒有這個詞的照樣放行
    const nowBlock = [
      ["沒有任何", "沒有任何 NEEDS CLARIFICATION"],
      ["已無未解決的 + 方括號", "已無未解決的 [NEEDS CLARIFICATION]"],
      ["沒有其他", "沒有其他 NEEDS CLARIFICATION"],
      ["沒有沒解決的", "沒有沒解決的 NEEDS CLARIFICATION"],
      ["沒有還沒解決的 + 反引號", "沒有還沒解決的 `NEEDS CLARIFICATION`"],
      ["沒有待澄清的 + 全形圓括號", "沒有待澄清的（NEEDS CLARIFICATION）"],
      ["不含 + 「」", "這一份不含「NEEDS CLARIFICATION」"],
      ["不再有其他 + 『』", "不再有其他『NEEDS CLARIFICATION』"],
      ["無 + 【】", "無【NEEDS CLARIFICATION】"],
      ["已無 + 半形方括號 [", "已無 [NEEDS CLARIFICATION]"],
      ["沒有任何其他未解決的（幾個詞連著）", "沒有任何其他未解決的 NEEDS CLARIFICATION"],
      ["後面有「零個」", "NEEDS CLARIFICATION 標記零個"],
      ["後面有「已解決」", "[NEEDS CLARIFICATION] 已解決"],
      ["後面有「全部解決」", "[NEEDS CLARIFICATION] 全部解決了"],
      // 上一輪六種放行的
      ["（上一輪）沒有 + 光禿禿的", "沒有 NEEDS CLARIFICATION"],
      ["（上一輪）這一份沒有 … 標記", "這一份沒有 NEEDS CLARIFICATION 標記"],
      ["（上一輪）冒號前面隔了「標記」、這一句有「0 個」", "NEEDS CLARIFICATION 標記：0 個"],
      ["（上一輪）緊接右括號、這一句有「都解決」", "[NEEDS CLARIFICATION] 都解決了"],
      ["（上一輪）已無 … 。", "已無 NEEDS CLARIFICATION。"],
    ];
    for (const [name, line] of nowBlock) T(`擋：${name}（${line}）`, hasClarifyMark(doc(line)), JSON.stringify(clarifyMarks(doc(line))));
    T("放行：（上一輪）完全沒有這個詞", !hasClarifyMark(doc("這一份規格的每一題都問過使用者了。")));
  }

  // ---------- 版本定位前提 3、8 的訊息：標題一行、每一項一行、全形冒號 ----------
  {
    const a = checkLevels({ id: "C18", msg: "迴圈有問題:\n      - 第一項\n      - 第二項" }, 6);
    T("checkLevels：「標題:」加一行一項 → 「C18 迴圈有問題：」一行、每一項另起一行（全形冒號）", a === "C18 迴圈有問題：\n      - 第一項\n      - 第二項", a);
    const b = checkLevels({ id: "C09", msg: "技能版本表對不上：planner 表上 v1.1、SKILL.md v1.2;control 表上 v1.0、SKILL.md v1.2" }, 8);
    T("checkLevels：一行用半形分號接起來的（C09）→ 在冒號後拆開、一段一行", b === "C09 技能版本表對不上：\n      - planner 表上 v1.1、SKILL.md v1.2\n      - control 表上 v1.0、SKILL.md v1.2", b);
    const c = checkLevels({ id: "C03", msg: "docs/GOLDEN_RULES.md 沒有任何 GR- 規則列" }, 6);
    T("checkLevels：只有一行、沒有清單 → 照原樣（前面加編號）", c === "C03 docs/GOLDEN_RULES.md 沒有任何 GR- 規則列", c);
    const d = checkLevels({ id: "C07", msg: "kickoff.config.json:checks.test 不能空" }, 6);
    T("checkLevels：英文檔名後面的半形冒號不動（只換中文後面的）", d === "C07 kickoff.config.json:checks.test 不能空", d);
    const e = checkLevels({ id: "C02", msg: "規格還有沒解決的待澄清標記：docs/a.md\n      - docs/a.md 第 4 行：x" }, 6);
    T("checkLevels：標題不是冒號結尾 → 不多加冒號，清單照樣另起一行", e === "C02 規格還有沒解決的待澄清標記：docs/a.md\n      - docs/a.md 第 4 行：x", e);
  }

  // ---------- kh test 寫的證據 .log 固定 LF ----------
  {
    const code = gaBlock("code").split("\n");
    const notes = gaBlock("notes").split("\n");
    T("程式倉庫的 .gitattributes 那一段有 doc/data/test-evidence/**/*.log text eol=lf", code.includes("doc/data/test-evidence/**/*.log text eol=lf"));
    T("筆記倉庫（doc/ 另外一個倉庫）的那一段有 data/test-evidence/**/*.log text eol=lf", notes.includes("data/test-evidence/**/*.log text eol=lf"));
    T("沒有放寬成全部的 .log（*.log、**/*.log 都沒有）", !code.some((l) => /^(\*\*\/)?\*\.log\b/.test(l)) && !notes.some((l) => /^(\*\*\/)?\*\.log\b/.test(l)));
  }

  // ---------- 一個開工階段的假專案----------
  const p5 = path.join(tmp, "projR4b");
  mk(p5, "測試專案", "selftest-round4b");
  G(tmp, "init", "-q", "-b", "main", p5);
  kh(p5, "init");
  const bl = () => kh(p5, "baseline", "--tag", "baseline-v1", "--dry-run");

  // 實際的路徑：證據 .log 是 eol=lf，別的地方的 .log 沒有被帶到
  {
    const ca = G(p5, "check-attr", "eol", "--", "doc/data/test-evidence/WO-0001/red-2026.log", "doc/data/other/x.log");
    T("kh init 之後：doc/data/test-evidence/WO-0001/*.log 是 eol: lf；doc/data/other/x.log 沒有設定（不放寬）", /test-evidence\/WO-0001\/red-2026\.log: eol: lf/.test(ca.out) && /doc\/data\/other\/x\.log: eol: unspecified/.test(ca.out), ca.all);
  }

  // 實際跑版本定位預演
  {
    const r = bl();
    const p3 = (r.all.split("前提 3")[1] || "").split("\n  前提 ")[0];
    const p7 = (r.all.split("前提 7")[1] || "").split("\n  前提 ")[0];
    T("前提 3：C18 標題一行（全形冒號）、每一項另起一行，不再「迴圈有問題:       - …」黏成一行", /- C18 迴圈有問題：\n\s+- 還沒有「project」的迴圈判定/.test(p3) && !/迴圈有問題:/.test(p3), p3.slice(0, 600));
    T("前提 7：修法不只一段時一段一行，不再用半形分號接", /修法：\n\s+- 產品經理：[^\n]*\n\s+- 開工前質問通過之後，總控把規劃給使用者看/.test(p7) && !/window product-manager;開工前質問/.test(p7) && !/修法：[^\n]*;/.test(p7), p7.slice(-1500));
    const keep = read(p5, "doc/skills/planner/記憶.md");
    fs.rmSync(abs(p5, "doc/skills/planner/記憶.md"));
    const r8 = bl();
    write(p5, "doc/skills/planner/記憶.md", keep);
    const p8 = (r8.all.split("前提 8")[1] || "").split("\n  前提 ")[0];
    T("前提 8：C08 標題一行（全形冒號）、每一項另起一行", /- C08 窗口檔案不齊：\n\s+- /.test(p8) && !/窗口檔案不齊:/.test(p8), p8.slice(0, 600));
  }

  // 質問紀錄範本
  {
    const t = read(p5, "tools/kickoff/templates/質問紀錄.md");
    T("範本的「沒有題」說明跟指令一致：嚴重度和狀態一定空著；問題格只能空著、—、-，或整格「沒有題」；不再寫「可以空著」、不再寫「沒有」「無」開頭", /嚴重度、狀態兩格一定空著/.test(t) && /「問題」那一格只能空著、寫「—」「-」，或整格寫「沒有題」/.test(t) && !/以「沒有」「無」開頭/.test(t) && !/嚴重度、狀態可以空著/.test(t), t.split("\n").slice(0, 12).join("\n"));
    T("範本有兩行說兩個附件放哪（這個檔旁邊、兩個檔名、N 寫阿拉伯數字、做法在 10 §18）", /規則對照-第<N>輪\.md/.test(t) && /人工檢查走查-第<N>輪\.md/.test(t) && /放在這個檔旁邊/.test(t) && /阿拉伯數字/.test(t) && /10-開工前質問\.md` §18/.test(t), t.split("\n").slice(0, 12).join("\n"));
  }

  // ---------- 開工前質問的兩個附件 ----------
  const PD = "doc/data/reviews/plan/PLAN-001";
  const RULE1 = `${PD}/規則對照-第1輪.md`;
  const WALK1 = `${PD}/人工檢查走查-第1輪.md`;
  const RULE_OK = "# 規則對照（第 1 輪）\n\n| 規則 | 檔 | 行號 | 那一行的原文 | 跟來源一樣嗎 |\n|---|---|---|---|---|\n| FR-001 | PROGRAM_SPEC.md | 12 | 新增筆記 | 一樣 |\n";
  // 這一段交的時候沒帶 --spec-file（審的就是根目錄發布的那一份），草稿輪那一句不收（原本還多一個句號）；改成 §18.2 的表
  const WALK_OK = "# 人工檢查走查（第 1 輪）\n\n## WO-0001\n\n| 步驟 | 做完之後該是什麼 | 規格怎麼說（行號） | feature `spec.md` 怎麼說（行號） | 結果 |\n|---|---|---|---|---|\n| 1. 打開清單 | 回陣列 | FR-001（第 12 行） | AC-1（第 3 行） | 過 |\n";
  const HOW = /做法在產品經理驗證包 10-開工前質問\.md §18/;
  const rounds = () => (has(p5, `${PD}/review.json`) ? JSON.parse(read(p5, `${PD}/review.json`)).filter((x) => x.phase === "review-plan") : []);
  {
    write(p5, "doc/data/specs/PROGRAM_SPEC.draft.md", GOOD_DRAFT);
    const sv = khe(p5, { KICKOFF_PYTHON: "none" }, "spec", "verify", "--lite", "--said", "這台沒有 Python,先用精簡驗證");
    const ld = kh(p5, "loop", "decide", "--scope", "project", "--a", "no", "--b", "no", "--c", "no", "--result", "none", "--note", "只有一次性的小功能");
    const st = kh(p5, "review", "start", "plan", "--kind", "plan", "--window", "product-manager");
    T("前置：規格發布、專案層級迴圈判定、開工前質問的紀錄產生", sv.ok && ld.ok && st.ok && has(p5, `${PD}/質問紀錄.md`), sv.all + ld.all + st.all);
    fillQuestion(p5, `${PD}/質問紀錄.md`);
    const sub = (...x) => kh(p5, "review", "submit", "plan", "--kind", "plan", "--independence", "window", "--window", "product-manager", ...x);
    const rm = (f) => fs.rmSync(abs(p5, f), { force: true });
    // 兩個都沒有
    const a = sub("--result", "pass");
    T("開工前質問：兩個附件都沒有 → 擋，寫明兩個檔名和「做法在產品經理驗證包 10-開工前質問.md §18」，沒有記這一輪", !a.ok && a.all.includes(`${RULE1}（不見了）`) && a.all.includes(`${WALK1}（不見了）`) && HOW.test(a.all) && /第 1 輪的兩個附件還沒齊/.test(a.all) && rounds().length === 0, a.all);
    // 少一個
    write(p5, RULE1, RULE_OK);
    const b = sub("--result", "pass");
    T("開工前質問：只有規則對照、少了人工檢查走查 → 擋，只列少的那一個", !b.ok && b.all.includes(`${WALK1}（不見了）`) && !b.all.includes(`${RULE1}（`) && rounds().length === 0, b.all);
    rm(RULE1);
    write(p5, WALK1, WALK_OK);
    const b2 = sub("--result", "pass");
    T("開工前質問：只有人工檢查走查、少了規則對照 → 擋", !b2.ok && b2.all.includes(`${RULE1}（不見了）`) && !b2.all.includes(`${WALK1}（`) && rounds().length === 0, b2.all);
    write(p5, RULE1, RULE_OK);
    // 空的
    for (const [what, text] of [
      ["只有空白", "  \n\n\t\n"],
      ["完全是空的", ""],
      ["只有標題一行", "# 人工檢查走查（第 1 輪）\n"],
      ["只有兩個標題", "# 人工檢查走查\n\n## WO-0001\n"],
      ["標題加 HTML 註解（差一點：註解不算內容）", "# 人工檢查走查\n\n<!-- 還沒寫 -->\n"],
    ]) {
      write(p5, WALK1, text);
      const r = sub("--result", "pass");
      T(`開工前質問：人工檢查走查${what} → 擋`, !r.ok && r.all.includes(`${WALK1}（沒有表頭是「| 步驟 | 做完之後該是什麼 |`) && rounds().length === 0, r.all);
    }
    // 規則對照空的也一樣
    write(p5, WALK1, WALK_OK);
    write(p5, RULE1, "# 規則對照\n");
    const re = sub("--result", "pass");
    T("開工前質問：規則對照只有標題 → 擋", !re.ok && re.all.includes(`${RULE1}（沒有表頭是「| 規則 | 檔 | 行號 | 那一行的原文 | 跟來源一樣嗎 |」的表`) && rounds().length === 0, re.all);
    // 檔名寫錯（中間有空白）
    rm(RULE1);
    write(p5, `${PD}/規則對照-第 1 輪.md`, RULE_OK);
    const w = sub("--result", "pass");
    rm(`${PD}/規則對照-第 1 輪.md`);
    T("開工前質問：檔名寫成「規則對照-第 1 輪.md」（中間有空白）→ 不算，照樣擋", !w.ok && w.all.includes(`${RULE1}（不見了）`), w.all);
    write(p5, RULE1, RULE_OK);
    // 不管結論：要修改也查
    rm(WALK1);
    fillQuestion(p5, `${PD}/質問紀錄.md`, { verdict: "要修改", severity: "高", status: "未回覆" });
    const ch = sub("--result", "changes");
    T("開工前質問：結論是「要修改」也一樣查（少一個就擋）", !ch.ok && ch.all.includes(`${WALK1}（不見了）`) && rounds().length === 0, ch.all);
    fillQuestion(p5, `${PD}/質問紀錄.md`);
    write(p5, WALK1, WALK_OK);
    // 齊了
    const ok1 = sub("--result", "pass");
    const r1 = rounds().slice(-1)[0] || {};
    const fl = (r1.files || []).map((x) => x.path);
    T("開工前質問：兩個都在、有內容 → 交得出去；兩個附件的檔名和雜湊跟質問紀錄一起記進這一輪", ok1.ok && rounds().length === 1 && fl.includes(`${PD}/質問紀錄.md`) && fl.includes(RULE1) && fl.includes(WALK1) && (r1.files || []).every((x) => x.hash === hashFile(abs(p5, x.path))), ok1.all + JSON.stringify(r1.files));
    // 交了之後改附件
    const c0 = kh(p5, "check");
    edit(p5, RULE1, (t) => t + "| FR-002 | PROGRAM_SPEC.md | 20 | 後來補的 | 一樣 |\n");
    const c1 = kh(p5, "check");
    const b7 = bl();
    write(p5, RULE1, RULE_OK);
    const c2 = kh(p5, "check");
    const bad = new RegExp(`PLAN-001：${esc(RULE1)} 在開工前質問第 1 輪交了之後被改過`);
    T("開工前質問交了之後改附件 → kh check C19 報（「在開工前質問第 1 輪交了之後被改過」）；改回原樣就不報", !bad.test(c0.out) && /✖ C19 /.test(c1.out) && bad.test(c1.out) && !bad.test(c2.out), c1.out.split("\n").filter((l) => /C19|被改過/.test(l)).join("\n"));
    T("開工前質問交了之後改附件 → 版本定位前提 7 報「在質問通過之後被改過」", !b7.ok && new RegExp(`${esc(RULE1)} 在質問通過之後被改過`).test(b7.all), (b7.all.split("前提 7")[1] || "").slice(0, 900));
    // 第 22 段的一項放在這裡（要一份真的交了 pass 的開工前質問）：前提 7 的修法跟 C19 用同一個常數、一字不差
    T("（第 22 段）最新那一輪的附件被改過 → 版本定位前提 7 印跟 C19 一樣的兩步修法（同一個常數 ATTACH_FIX_STEPS：① 還原、要補的寫進下一輪 ② 還原不了就作廢重審）", !b7.ok && b7.all.includes("交了之後被改過的質問紀錄和附件，照這兩步修：") && ATTACH_FIX_STEPS.every((s) => b7.all.includes(s) && c1.out.includes(s)) && ATTACH_FIX_STEPS.length === 2 && ATTACH_FIX_STEPS[0].startsWith("① 把附件還原成交出去時的內容") && ATTACH_FIX_STEPS[1].startsWith("② 還原不了"), (b7.all.split("前提 7")[1] || "").slice(0, 1500));
    rm(WALK1);
    const c3 = kh(p5, "check");
    write(p5, WALK1, WALK_OK);
    T("開工前質問交了之後把附件刪掉 → kh check C19 報「附件不見了」", /✖ C19 /.test(c3.out) && c3.out.includes(`PLAN-001：開工前質問第 1 輪的附件不見了：${WALK1}`), c3.out.split("\n").filter((l) => /C19|不見了/.test(l)).join("\n"));
    // 第 2 輪：N 跟著輪數，第 1 輪的附件不算
    addRound(p5, `${PD}/質問紀錄.md`, 2);
    const r2 = sub("--result", "pass");
    T("開工前質問第 2 輪：只有第 1 輪的附件 → 擋，要的是「規則對照-第2輪.md」「人工檢查走查-第2輪.md」", !r2.ok && r2.all.includes(`${PD}/規則對照-第2輪.md（不見了）`) && r2.all.includes(`${PD}/人工檢查走查-第2輪.md（不見了）`) && /第 2 輪的兩個附件還沒齊/.test(r2.all) && rounds().length === 1, r2.all);
    // 原本這一項驗 attachmentEmpty（「一句話」「| a |」算不空） 拿掉「猜空不空」，改驗結構：一句話、一格的表都不合格，照 §18 的表才合格
    T("E6attachmentProblem：一句話、只有一格的表、只有空白、只有標題、只有註解都不合格；照 §18.1 的表、一列每格有字才合格", ["# x\n\n一句話\n", "| a |\n|---|\n| b |\n", "", " \n\t", "# x\n## y\n", "<!-- x -->\n"].every((x) => attachmentProblem(x, "rule", "plan")) && !attachmentProblem(RULE_OK, "rule", "plan"));
  }

  // ---------- 工單質問的兩個附件；派工之後的下一步 ----------
  {
    const on = kh(p5, "order", "new", "--title", "匯出", "--feature", "001-e6", "--spec-refs", "FR-001", "--src", "src/e6/**", "--tests", "tests/e6/**", "--window", "planner");
    const WO = (/WO-\d{4}/.exec(on.out) || ["WO-0001"])[0];
    fillOrder(p5, WO, { said: "幫我做匯出", ac: "呼叫 exp() 會回陣列", testRow: "| AC-1 | tests/e6/exp.test.js | 會回陣列 | 是陣列 |" });
    feature(p5, "001-e6");
    kh(p5, "loop", "decide", "--scope", "001-e6", "--a", "no", "--b", "no", "--c", "no", "--result", "none", "--note", "一次性的功能", "--window", "planner");
    const pp = kh(p5, "order", "set", WO, "--status", "proposed", "--window", "planner");
    const dp = kh(p5, "dispatch", WO, "--to", "product-manager", "--window", "control");
    const rs = kh(p5, "review", "start", WO, "--kind", "order", "--window", "product-manager");
    T("前置：工單 proposed、派給產品經理、工單質問的紀錄產生", on.ok && pp.ok && dp.ok && rs.ok, on.all + pp.all + dp.all + rs.all);
    const OD = `doc/data/reviews/${WO}`;
    const OR1 = `${OD}/規則對照-第1輪.md`;
    const OW1 = `${OD}/人工檢查走查-第1輪.md`;
    const woFile = () => `doc/data/work-orders/${fs.readdirSync(abs(p5, "doc/data/work-orders")).find((x) => x.startsWith(WO))}`;
    fillQuestion(p5, `${OD}/質問紀錄.md`);
    const osub = (...x) => kh(p5, "review", "submit", WO, "--kind", "order", "--independence", "window", "--window", "product-manager", ...x);
    const ev = () => (has(p5, `doc/data/test-evidence/${WO}/evidence.json`) ? JSON.parse(read(p5, `doc/data/test-evidence/${WO}/evidence.json`)).filter((x) => x.phase === "review-order") : []);
    const a = osub("--result", "pass");
    T("工單質問：兩個附件都沒有 → 擋，寫明 doc/data/reviews/WO-NNNN/ 底下的兩個檔名和做法在哪", !a.ok && a.all.includes(`${OR1}（不見了）`) && a.all.includes(`${OW1}（不見了）`) && HOW.test(a.all) && /11-工單質問\.md §4 最後/.test(a.all) && ev().length === 0, a.all);
    // 附件不能跟整個專案交過的一樣（這一段前面 PLAN-001 第 1 輪交過 RULE_OK）：工單質問的規則對照寫進工單編號（原本原樣用 RULE_OK）
    write(p5, OR1, RULE_OK.replace("（第 1 輪）", `（${WO} 第 1 輪）`));
    const a2 = osub("--result", "pass");
    T("工單質問：少一個（只有規則對照）→ 擋，只列少的那一個", !a2.ok && a2.all.includes(`${OW1}（不見了）`) && !a2.all.includes(`${OR1}（`) && ev().length === 0, a2.all);
    write(p5, OW1, "# 人工檢查走查\n");
    const b = osub("--result", "pass");
    T("工單質問：人工檢查走查只有標題 → 擋", !b.ok && b.all.includes(`${OW1}（沒有表頭是「| 步驟 |`) && ev().length === 0, b.all);
    write(p5, OW1, " \n\n");
    const b3 = osub("--result", "pass");
    T("工單質問：人工檢查走查只有空白 → 擋", !b3.ok && b3.all.includes(`${OW1}（沒有表頭是「| 步驟 |`) && ev().length === 0, b3.all);
    fs.rmSync(abs(p5, OW1));
    fillQuestion(p5, `${OD}/質問紀錄.md`, { verdict: "要修改", severity: "高", status: "未回覆" });
    const ch = osub("--result", "changes");
    T("工單質問：結論是「要修改」也一樣查（少一個就擋，工單不退回 draft）", !ch.ok && ch.all.includes(`${OW1}（不見了）`) && ev().length === 0 && /status: proposed/.test(read(p5, woFile())), ch.all);
    fillQuestion(p5, `${OD}/質問紀錄.md`);
    write(p5, OW1, "# 人工檢查走查（第 1 輪）\n\n## WO-0001\n\n| 步驟 | 做完之後該是什麼 | 規格怎麼說（行號） | feature spec.md 怎麼說（行號） | 結果 |\n|---|---|---|---|---|\n| 1. 呼叫 exp() | 回陣列 | FR-001（第 12 行） | AC-1（第 3 行） | 過 |\n");
    const ok1 = osub("--result", "pass");
    const e1 = ev().slice(-1)[0] || {};
    const fl = (e1.files || []).map((x) => x.path);
    T("工單質問：兩個都在 → 交得出去；兩個附件的檔名和雜湊記進這一次的證據", ok1.ok && ev().length === 1 && fl.includes(`${OD}/質問紀錄.md`) && fl.includes(OR1) && fl.includes(OW1) && (e1.files || []).every((x) => x.hash === hashFile(abs(p5, x.path))), ok1.all + JSON.stringify(e1.files));
    const keepW = read(p5, OW1);
    edit(p5, OW1, (t) => t + "| 2. 再呼叫一次 | 一樣 | 同上 | 同上 | 過 |\n");
    const c1 = kh(p5, "check");
    T("工單質問交了之後改附件 → kh check C19 報（「在工單質問第 1 輪交了之後被改過」）", /✖ C19 /.test(c1.out) && c1.out.includes(`${WO}：${OW1} 在工單質問第 1 輪交了之後被改過`), c1.out.split("\n").filter((l) => /C19|被改過/.test(l)).join("\n"));
    write(p5, OW1, keepW);
    const c2 = kh(p5, "check");
    T("工單質問的附件改回原樣 → kh check 不再報", !c2.out.includes(`${OW1} 在工單質問`), c2.out.split("\n").filter((l) => /C19/.test(l)).join("\n"));

    // ---------- 派工之後的下一步 ----------
    const tj = () => JSON.parse(read(p5, "doc/data/todo/todo.json"));
    const lastId = () => tj().items[tj().items.length - 1].id;
    const foot = (r) => r.out.split("\n").find((l) => /^— 你是/.test(l)) || "";
    // 1. 不需工單的交辦
    kh(p5, "todo", "add", "--text", "幫我看一下說明文件", "--window", "control");
    const t1 = lastId();
    const d1 = kh(p5, "dispatch", "--task", "看說明文件", "--to", "engineer-lead", "--todo", t1, "--window", "control");
    const D1 = (tj().items.find((t) => t.id === t1).dispatches || [{}])[0].id;
    T(`kh dispatch --task --todo（已派工）：下一步是「核對後記已收到：kh dispatch --received D-NNNN --from engineer-lead --window control」，整段輸出沒有 kh todo done`, d1.ok && foot(d1).includes(`下一步：主工程師（engineer-lead）做這件事並回報；核對後記已收到：kh dispatch --received ${D1} --from engineer-lead --window control`) && !/kh todo done/.test(d1.out), d1.all);
    const r1 = kh(p5, "dispatch", "--received", D1, "--from", "engineer-lead", "--window", "control");
    T("全部收完、交辦是「已派工」→ 下一步印 kh todo done", r1.ok && foot(r1).includes(`kh todo done ${t1} --note`), r1.all);
    // 2. 已開單的交辦（派給兩個窗口）
    kh(p5, "todo", "add", "--text", "幫我做匯出", "--window", "control");
    const t2 = lastId();
    const so = kh(p5, "todo", "set", t2, "--as", "order", "--order", WO, "--window", "control");
    const d2 = kh(p5, "dispatch", "--task", "整理匯出的欄位", "--to", "planner", "--todo", t2, "--window", "control");
    const d3 = kh(p5, "dispatch", "--task", "量匯出要多久", "--to", "engineer-support", "--todo", t2, "--window", "control");
    const [D2, D3] = (tj().items.find((t) => t.id === t2).dispatches || []).map((x) => x.id);
    T(`kh dispatch --task --todo（已開單）：下一步是「核對後記已收到：kh dispatch --received D-NNNN …（${ORDERED_NO_TODO_DONE}）」`, so.ok && d2.ok && d3.ok && foot(d2).includes(`核對後記已收到：kh dispatch --received ${D2} --from planner --window control（${ORDERED_NO_TODO_DONE}）`) && foot(d3).includes(`kh dispatch --received ${D3} --from engineer-support --window control（${ORDERED_NO_TODO_DONE}）`), so.all + d2.all + d3.all);
    const r2 = kh(p5, "dispatch", "--received", D2, "--from", "planner", "--window", "control");
    T("已開單、還有一筆沒收 → 列出那一筆、等它回報（不印結案的話）", r2.ok && new RegExp(`${D3} → 副工程師`).test(r2.out) && /等那幾筆回報、核對後一樣記已收到/.test(r2.out) && !r2.out.includes(ORDERED_NO_TODO_DONE), r2.all);
    const r3 = kh(p5, "dispatch", "--received", D3, "--from", "engineer-support", "--window", "control");
    T(`已開單、全部收完 → 下一步印「${ORDERED_NO_TODO_DONE}」`, r3.ok && foot(r3).includes(`下一步：${ORDERED_NO_TODO_DONE}`), r3.all);
    // 3. 逐處確認：已開單的交辦，這幾個指令印的東西裡沒有叫人 kh todo done T-NNNN
    const outs = [so, d2, d3, r2, r3];
    T("已開單的交辦：todo set --as order、兩次 dispatch --task、兩次 --received 印的東西都沒有「kh todo done T-NNNN」（只有「不用 kh todo done」）", outs.every((x) => !/kh todo done T-\d{4}/.test(x.all)), outs.map((x) => x.all.split("\n").filter((l) => /todo done/.test(l)).join("\n")).join("\n---\n"));
  }
}

// ======================================================================
// 第 20 段：訊息的小修正。
// 每一種寫法都做成一項（擋的、放行的、差一點就過的反例）
// ======================================================================
export async function lastFixSelftest(h) {
  const { T, H, kh, G, edit, mk, tmp } = h;
  H("20. kh dispatch --task 只印一行記已收到、待澄清標記的雙重否定");
  const doc = (line) => `# 規格\n\n${line}\n`;

  // ---------- 雙重否定：否定詞前面緊接 並非 / 不是 / 並不是 / 不代表 / 未必 → 算標記 ----------
  {
    const mustBlock = [
      ["並非 + 沒有", "並非沒有 NEEDS CLARIFICATION"],
      ["不是 + 沒有", "不是沒有 NEEDS CLARIFICATION"],
      ["並不是 + 沒有任何", "並不是沒有任何 NEEDS CLARIFICATION"],
      ["不代表 + 沒有 + 方括號", "這樣不代表沒有 [NEEDS CLARIFICATION]"],
      ["未必 + 沒有", "未必沒有 NEEDS CLARIFICATION"],
      ["雙重否定和否定詞中間有空白（未必 沒有）", "未必 沒有 NEEDS CLARIFICATION"],
      ["雙重否定和否定詞中間有好幾個空白（並非  沒有）", "並非  沒有 NEEDS CLARIFICATION"],
      ["並非 + 已無（已無裡面也有無）", "並非已無 NEEDS CLARIFICATION"],
      ["不是 + 無", "不是無 NEEDS CLARIFICATION"],
      ["不是 + 不含 + 「」", "這一份不是不含「NEEDS CLARIFICATION」"],
      ["並非 + 不再有", "並非不再有 NEEDS CLARIFICATION"],
      ["不代表 + 沒有其他未解決的（中間隔了詞）", "不代表沒有其他未解決的 NEEDS CLARIFICATION"],
      ["未必 + 沒有待澄清的 + 反引號", "未必沒有待澄清的 `NEEDS CLARIFICATION`"],
      ["不是 + 沒有，在程式碼區塊裡（不另外放行）", "```\n不是沒有 NEEDS CLARIFICATION\n```"],
    ];
    for (const [name, line] of mustBlock) T(`擋：${name}（${line.replace(/\n/g, "⏎")}）`, hasClarifyMark(doc(line)), JSON.stringify(clarifyMarks(doc(line))));
    // 原本這些「放行」，現在出現就擋（雙重否定的詞表也拿掉了）；只有完全沒有這個詞的照樣放行
    const nowBlock = [
      ["只有否定詞（沒有）", "沒有 NEEDS CLARIFICATION"],
      ["雙重否定的字在上一句（句號隔開），這一句只有「沒有」", "這不是問題。沒有 NEEDS CLARIFICATION"],
      ["雙重否定的字跟否定詞中間隔了別的字（不是每一份都，這一份沒有）", "不是每一份都要寫，這一份沒有 NEEDS CLARIFICATION"],
      ["「是」不是雙重否定（是沒有）", "這一份是沒有 NEEDS CLARIFICATION 標記"],
      ["已無 + 方括號", "已無 [NEEDS CLARIFICATION]"],
      ["沒有任何其他未解決的", "沒有任何其他未解決的 NEEDS CLARIFICATION"],
      ["不含 + 「」", "這一份不含「NEEDS CLARIFICATION」"],
      ["不再有其他 + 『』", "不再有其他『NEEDS CLARIFICATION』"],
      ["後面有「0 個」（結清的字在後面那一種不受影響）", "NEEDS CLARIFICATION 標記：0 個"],
      ["後面有「都解決」", "[NEEDS CLARIFICATION] 都解決了"],
      ["已無 … 。", "已無 NEEDS CLARIFICATION。"],
    ];
    for (const [name, line] of nowBlock) T(`擋：${name}（${line}）`, hasClarifyMark(doc(line)), JSON.stringify(clarifyMarks(doc(line))));
    T("放行：完全沒有這個詞", !hasClarifyMark(doc("這一份規格的每一題都問過使用者了。")));
    // 原本這一項驗雙重否定的詞表是五個 把詞表整段拿掉，改驗它們真的不在了
    T("雙重否定、否定詞、結清的字的詞表都拿掉了（core 沒有 CLARIFY_DOUBLE_NEG、CLARIFY_NEG_BEFORE、CLARIFY_NEG_FILLERS、CLARIFY_SETTLED_AFTER、CLARIFY_NEGATIONS）", ["CLARIFY_DOUBLE_NEG", "CLARIFY_NEG_BEFORE", "CLARIFY_NEG_FILLERS", "CLARIFY_SETTLED_AFTER", "CLARIFY_NEGATIONS"].every((k) => !(k in core)));
  }

  // ---------- 一個開工階段的假專案（C02 用）----------
  const p6 = path.join(tmp, "projLast");
  mk(p6, "訊息測試", "selftest-last");
  G(tmp, "init", "-q", "-b", "main", p6);
  kh(p6, "init");

  // kh check C02 實際跑
  {
    const f = "docs/features/001-g8/spec.md";
    const at = (s) => h.write(p6, f, `# spec\n\n- AC-1：基本行為\n- ${s}\n`);
    at("並非沒有 NEEDS CLARIFICATION");
    const a = kh(p6, "check");
    at("沒有 NEEDS CLARIFICATION。");
    const b = kh(p6, "check");
    fs.rmSync(path.join(p6, "docs/features/001-g8"), { recursive: true, force: true });
    T("kh check C02：「並非沒有 NEEDS CLARIFICATION」→ 擋，列出檔名和第幾行；「沒有 NEEDS CLARIFICATION。」→ 也擋（原本不擋）", /✖ C02 /.test(a.out) && /docs\/features\/001-g8\/spec\.md 第 4 行：- 並非沒有 NEEDS CLARIFICATION/.test(a.out) && /✖ C02 /.test(b.out) && /docs\/features\/001-g8\/spec\.md 第 4 行：- 沒有 NEEDS CLARIFICATION。/.test(b.out), [a, b].map((x) => x.out.split("\n").filter((l) => /C02|第 \d+ 行/.test(l)).join("\n")).join("\n---\n"));
  }

  // ---------- kh dispatch --task 只印一行記已收到（D 編號那一行），不再另外印 T 編號那一行 ----------
  {
    const tj = () => JSON.parse(h.read(p6, "doc/data/todo/todo.json"));
    const lastId = () => tj().items[tj().items.length - 1].id;
    const recvLines = (out) => out.split("\n").filter((l) => /kh dispatch --received/.test(l));
    const OLD = /核對完回報、但沒有下一棒要派時/;
    kh(p6, "todo", "add", "--text", "幫我看一下說明文件", "--window", "control");
    const t1 = lastId();
    const d1 = kh(p6, "dispatch", "--task", "看說明文件", "--to", "engineer-lead", "--todo", t1, "--window", "control");
    const D1 = (tj().items.find((t) => t.id === t1).dispatches || [{}])[0].id;
    const l1 = recvLines(d1.out);
    T("有交辦的 --task：記已收到只印一行（下一步那一行，用 D 編號）；不再有「核對完回報、但沒有下一棒要派時」那一行，也沒有 --received T-NNNN", d1.ok && l1.length === 1 && l1[0].includes(`下一步：`) && l1[0].includes(`kh dispatch --received ${D1} --from engineer-lead --window control`) && !OLD.test(d1.out) && !new RegExp(`--received ${t1}\b`).test(d1.out), d1.all);
    // 同一筆交辦再派給別的窗口：還開著的那一筆照舊提醒（那是另一個窗口的事，不是重複的那一行）；這一次的記已收到還是只有 D 編號那一行
    const d2 = kh(p6, "dispatch", "--task", "量一下載入時間", "--to", "engineer-support", "--todo", t1, "--window", "control");
    const D2 = (tj().items.find((t) => t.id === t1).dispatches || [])[1]?.id;
    const own = recvLines(d2.out).filter((l) => /--from engineer-support/.test(l));
    T("同一筆交辦派第二個窗口：這一次的記已收到只有一行（D 編號）；另一個窗口還開著的提醒照舊印", d2.ok && own.length === 1 && own[0].includes(`kh dispatch --received ${D2} --from engineer-support --window control`) && !OLD.test(d2.out) && /同一筆交辦派給別的窗口、還開著的派工/.test(d2.out), d2.all);
    // 沒有對應交辦（rules.todoGate 關著）：以前那一行用 D 編號，也跟下一步重複，一樣拿掉
    edit(p6, "kickoff.config.json", (t) => {
      const j = JSON.parse(t);
      j.rules.todoGate = false;
      return JSON.stringify(j, null, 2);
    });
    const d3 = kh(p6, "dispatch", "--task", "量一下首頁的載入時間", "--to", "frontend-engineer", "--window", "control");
    edit(p6, "kickoff.config.json", (t) => {
      const j = JSON.parse(t);
      j.rules.todoGate = true;
      return JSON.stringify(j, null, 2);
    });
    const D3 = ((tj().untied || [])[0] || {}).id;
    const l3 = recvLines(d3.out);
    T("沒有對應交辦的 --task：記已收到只印一行（下一步那一行，D 編號）", d3.ok && l3.length === 1 && l3[0].includes(`下一步：`) && l3[0].includes(`kh dispatch --received ${D3} --from frontend-engineer --window control`) && !OLD.test(d3.out), d3.all);
    // 拿掉那一行之後，記已收到照樣關得掉（D 編號）
    const r1 = kh(p6, "dispatch", "--received", D1, "--from", "engineer-lead", "--window", "control");
    T("照下一步那一行的 D 編號記已收到 → 關掉那一筆", r1.ok && tj().items.find((t) => t.id === t1).dispatches[0].status === "closed", r1.all);
  }
}

// ======================================================================
// 第 21 段：：判斷文字的門檻只認列得出來的合格寫法或查得到的編號（白名單）。
// 每一項：驗證報告列過的寫法、列出來的寫法都做成一項（擋的和放行的都有）
// ======================================================================
export async function round5Selftest(h) {
  const { T, H, kh, G, write, read, edit, has, abs, mk, fullInterview, fillQuestion, fillOrder, feature, addRound, tmp, GOOD_DRAFT } = h;
  H("21. 待澄清標記出現就擋、已確認要對得到對話紀錄、質問紀錄四條、附件看結構、附件被改過的兩步修法和作廢重審、派工紀錄不能沒核對就消失");
  const doc = (line) => `# 規格\n\n${line}\n`;
  const ch = (n) => String.fromCharCode(n);
  const ZW = ch(0x200b);
  const WJ = ch(0x2060);
  const BOM = ch(0xfeff);
  const SHY = ch(0xad);
  const IDS = ch(0x3000);
  const BS = ch(92);

  // ---------- 待澄清標記：出現就擋，沒有例外 ----------
  {
    const mustBlock = [
      // 驗證報告列的標記本身的變形
      ["全形英文", "[ＮＥＥＤＳ ＣＬＡＲＩＦＩＣＡＴＩＯＮ：誰用？]"],
      ["兩個字中間夾零寬空白", `NEEDS${ZW}CLARIFICATION: 誰用？`],
      ["字母中間夾零寬空白", `NEE${ZW}DS CLARIFICATION: 誰用？`],
      ["底線", "[NEEDS_CLARIFICATION: 誰用？]"],
      ["連字號", "[NEEDS-CLARIFICATION: 誰用？]"],
      ["黏在一起", "[NEEDSCLARIFICATION: 誰用？]"],
      ["粗體拆開", "**NEEDS** CLARIFICATION: 誰用？"],
      // 驗證報告列的前面有否定詞、後面帶著問題
      ["否定詞 + 逗號接問題", "沒有 NEEDS CLARIFICATION，但誰會用還不知道"],
      ["否定詞 + 直接接問題", "沒有 NEEDS CLARIFICATION 誰用？"],
      ["右括號之後才接冒號", "沒有 [NEEDS CLARIFICATION]：誰用？"],
      ["全形空白再冒號", `沒有 NEEDS CLARIFICATION${IDS}：誰用？`],
      ["en dash", "沒有 NEEDS CLARIFICATION – 誰用？"],
      ["波浪", "沒有 NEEDS CLARIFICATION ~ 誰用？"],
      ["問題拆到表格下一格", "| 沒有 NEEDS CLARIFICATION | 誰用？ |"],
      // 驗證報告列的結清的字在同一句
      ["剩 1 個、另外 2 個已解決", "NEEDS CLARIFICATION 剩 1 個，另外 2 個已解決"],
      ["要全部解決才能發布", "NEEDS CLARIFICATION 要全部解決才能發布"],
      ["從 0 個變成 3 個", "NEEDS CLARIFICATION 從 0 個變成 3 個"],
      ["是否已解決要問使用者", "[NEEDS CLARIFICATION] 是否已解決要問使用者"],
      ["尚待全部解決", "NEEDS CLARIFICATION 尚待全部解決"],
      // 驗證報告列的否定詞前面有別的修飾
      ["幾乎沒有", "幾乎沒有 NEEDS CLARIFICATION"],
      ["不能說沒有", "不能說沒有 NEEDS CLARIFICATION"],
      ["不見得沒有", "不見得沒有 NEEDS CLARIFICATION"],
      ["難道沒有", "難道沒有 NEEDS CLARIFICATION？"],
      ["原本沒有、現在有了", "原本沒有 NEEDS CLARIFICATION，現在有了"],
      ["有無", "有無 NEEDS CLARIFICATION 還要再看"],
      // 列出來的正規化：零寬字元、強調符號、反斜線、空白、連字號
      ["U+2060 夾在中間", `NEEDS${WJ}CLARIFICATION`],
      ["U+FEFF 夾在中間", `NEEDS${BOM} CLARIFICATION`],
      ["U+00AD 夾在字母中間", `NEED${SHY}S CLARIFICATION`],
      ["反斜線跳脫的底線", `NEEDS${BS}_CLARIFICATION`],
      ["反引號拆成兩段", "`NEEDS` `CLARIFICATION`"],
      ["底線包起來的粗體", "__NEEDS CLARIFICATION__"],
      ["刪除線", "~~NEEDS CLARIFICATION~~"],
      ["HTML 註解裡", "<!-- NEEDS CLARIFICATION -->"],
      ["程式碼區塊裡", "```\nNEEDS CLARIFICATION\n```"],
      ["中間換行", "NEEDS\nCLARIFICATION"],
      ["中間全形空白", `NEEDS${IDS}CLARIFICATION`],
      ["全形小寫加全形空白", `ｎｅｅｄｓ${IDS}ｃｌａｒｉｆｉｃａｔｉｏｎ`],
      ["全形連字號", "NEEDS－CLARIFICATION"],
      ["em dash", "NEEDS—CLARIFICATION"],
      ["好幾個連字號和空白", "NEEDS - - CLARIFICATION"],
      ["大小寫混用", "Needs Clarification"],
      ["寫了「沒有待澄清的標記」又寫那個英文詞", "沒有待澄清的標記，NEEDS CLARIFICATION 只剩 0 個"],
    ];
    for (const [name, line] of mustBlock) T(`擋：${name}（${line.replace(/\n/g, "⏎")}）`, hasClarifyMark(doc(line)), JSON.stringify(clarifyMarks(doc(line))));
    const mustPass = [
      ["寫「沒有待澄清的標記」", "沒有待澄清的標記"],
      ["完全沒有這個詞", "這一份規格的每一題都問過使用者了。"],
      ["只有前半個字", "NEEDS 只有前半"],
      ["只有後半個字", "只有 CLARIFICATION"],
      ["空的檔", ""],
    ];
    for (const [name, line] of mustPass) T(`放行：${name}（${line}）`, !hasClarifyMark(doc(line)), JSON.stringify(clarifyMarks(doc(line))));
    const ms = clarifyMarks(`# x\n\n第一行沒事\n- NE${ZW}EDS CLARIFICATION\n`);
    T("正規化之後行號照原文：零寬字元夾在中間的那一處在第 4 行，印的是原文那一行", ms.length === 1 && ms[0].line === 4 && ms[0].text === `- NE${ZW}EDS CLARIFICATION`, JSON.stringify(ms));
    const ms2 = clarifyMarks("# x\n\n第一行沒事\nNEEDS\nCLARIFICATION\n");
    T("中間換行的那一處算在 NEEDS 那一行（第 4 行）", ms2.length === 1 && ms2[0].line === 4, JSON.stringify(ms2));
    T("擋下來的那一句是定稿的原文", CLARIFY_HINT === "這個英文詞只能拿來標還沒澄清的事。要寫『已經沒有待澄清的事』，請寫『沒有待澄清的標記』，不要寫出那個英文詞。" && clarifyDetail(doc("沒有 NEEDS CLARIFICATION"), "spec.md").startsWith("spec.md 第 3 行：沒有 NEEDS CLARIFICATION。") && clarifyDetail(doc("x")).endsWith(CLARIFY_HINT), clarifyDetail(doc("沒有 NEEDS CLARIFICATION"), "spec.md"));
    const sp = (t) => structureProblems(t).filter((m) => /待澄清/.test(m));
    T("規格門檻的結構檢查用同一個判斷：零寬字元、全形英文都擋；「沒有待澄清的標記」不擋", sp(`# x\n\nNEEDS${ZW}CLARIFICATION\n`).length === 1 && sp("# x\n\n［ＮＥＥＤＳ ＣＬＡＲＩＦＩＣＡＴＩＯＮ］\n").length === 1 && !sp("# x\n\n沒有待澄清的標記。\n").length);
  }

  // ---------- 一個開工階段的假專案（C02 用）----------
  const p = path.join(tmp, "projR5");
  mk(p, "測試專案", "selftest-round5");
  G(tmp, "init", "-q", "-b", "main", p);
  kh(p, "init");
  const bl = () => kh(p, "baseline", "--tag", "baseline-v1", "--dry-run");
  const IVF = "doc/data/specs/開工訪談.md";
  const ivMsg = (r) => r.all.split("\n").find((l) => /開工訪談還有待確認的項目|找不到開工訪談紀錄/.test(l)) || "";

  // kh check C02 實際跑
  {
    const f = "docs/features/001-r5/spec.md";
    write(p, f, `# spec\n\n- AC-1：基本行為\n- [ＮＥＥＤＳ ＣＬＡＲＩＦＩＣＡＴＩＯＮ：誰用？]\n- 沒有 NEEDS_CLARIFICATION\n`);
    const a = kh(p, "check");
    write(p, f, "# spec\n\n- AC-1：基本行為\n- 交叉檢查：沒有待澄清的標記。\n");
    const b = kh(p, "check");
    fs.rmSync(abs(p, "docs/features/001-r5"), { recursive: true, force: true });
    T("kh check C02：全形英文、否定句加底線 → 擋，兩處都列出檔名和第幾行、印改寫的那一句；「沒有待澄清的標記。」→ 不擋", /✖ C02 /.test(a.out) && a.out.includes(`${f} 第 4 行：- [ＮＥＥＤＳ`) && a.out.includes(`${f} 第 5 行：- 沒有 NEEDS_CLARIFICATION`) && a.out.includes(CLARIFY_HINT) && /✓ C02 /.test(b.out), [a, b].map((x) => x.out.split("\n").filter((l) => /C02|第 \d+ 行|英文詞/.test(l)).join("\n")).join("\n---\n"));
  }

  // ---------- 開工訪談：已確認要對得到對話紀錄 ----------
  {
    const keep = read(p, IVF);
    const run7 = (text) => (write(p, IVF, text), bl());
    const cQ = (/記了 (CONV-\d+)/.exec(kh(p, "log-prompt", "可以", "--question", "主線分支要叫 main 嗎？", "--options", "main / master").out) || [])[1] || "CONV-?";
    const NO_ID = "沒有對話紀錄的編號";
    // 驗證報告列的的九種佔位寫法（都沒有對得到的 CONV）：一次寫在第 2 ~ 10 題，各自一項
    const M2 = ["尚未回答", "沒回答", "TBD", "N/A", "待補充", "同第 2 題", "見上", "建議值", "待確認"];
    const over = {};
    M2.forEach((s, i) => (over[i + 2] = { q: `佔位 ${i + 2}`, said: s }));
    const r = run7(fullInterview(p, over));
    M2.forEach((s, i) => T(`擋：原話寫「${s}」、狀態已確認 → 對不到對話紀錄（${NO_ID}）`, !r.ok && ivMsg(r).includes(`第 ${i + 2} 題（佔位 ${i + 2}；寫了已確認，但「使用者原話」對不到對話紀錄：${NO_ID}`), ivMsg(r) || r.all.slice(0, 900)));
    const one = (said, want, what) => {
      const x = run7(fullInterview(p, { 4: { q: "主線分支叫什麼", said } }));
      T(`擋：${what}（${said}）`, !x.ok && ivMsg(x).includes("第 4 題（主線分支叫什麼；寫了已確認，但「使用者原話」對不到對話紀錄：") && ivMsg(x).includes(want), ivMsg(x) || x.all.slice(0, 900));
    };
    one("「待補充」（CONV-001）", "「待補充」跟 CONV-001 那一筆使用者說的話不是同一句", "佔位字加一個找得到的編號：引號裡的字不在那一筆裡");
    one("「用 master」（CONV-001）", "「用 master」跟 CONV-001 那一筆使用者說的話不是同一句", "編號找得到，但引號裡的字不在那一筆裡");
    one("「用 main」（CONV-999）", "CONV-999 在 docs/CONVERSATION_LOG.md 找不到", "編號不存在");
    one("「用 main」（CONV-NNN）", NO_ID, "範本的 CONV-NNN 原樣（L2）");
    one("用 main（CONV-001）", "沒有用「」包起來的原話", "編號找得到、字也對，但沒有用「」包起來");
    one(`「${IDS} 」（CONV-001）`, "「」裡面是空的", "「」裡只有空白");
    one("「，」（CONV-001）", "「」裡面是空的", "「」裡只有標點（那一筆裡剛好有這個標點）");
    one("「……」（CONV-001）", "「」裡面是空的", "「」裡只有刪節號");
    one("「可以」（CONV-001）", "「可以」跟 CONV-001 那一筆使用者說的話不是同一句", "原字在另一筆（" + cQ + "）、寫的是 CONV-001");
    // 兩段引號只接一個編號 → 整格格式不對；「其中一段對不到」改成兩段各自接編號
    one(`${SEED_SAID}、「用 master」（CONV-001）`, "「用 master」跟 CONV-001", "兩段（各自接編號），其中一段對不到");
    one(`${SEED_SAID.replace("（CONV-001）", "")}「用 master」（CONV-001）`, "整格只能寫「他的原字」", "兩段引號只接一個編號");
    one(`「用 main」（CONV-001、CONV-998）`, "CONV-998 在 docs/CONVERSATION_LOG.md 找不到", "兩個編號，其中一個找不到");
    // 三件事都對 → 過（空白、全形半形標點不算差別）。只比對使用者說的那一段（--question 記的題目、--options 記的選項不算；那兩種改到第 22 段驗擋）
    // 原本只抄那一筆的一段（「用 main」「就叫這個,照建議的做」）也放行，現在要整句相等：改成整句照抄、空白不一樣、標點半形
    const good = run7(fullInterview(p, { 2: { q: "a", said: SEED_SAID }, 3: { q: "b", said: SEED_SAID.replace(/\s+/g, "") }, 4: { q: "c", said: SEED_SAID.replace(/，/g, ",") }, 5: { q: "d", said: `「可以」（${cQ}）` }, 7: { q: "f", said: `「可以」（${cQ}） ${SEED_SAID}` } }));
    T("放行：三件事都對（編號找得到、有「」、字在那一筆使用者說的話裡；空白、半形全形標點不算差別；帶 --question 記的那一筆，他說的字照樣對得到）→ 前提 7 不報開工訪談", !/開工訪談還有待確認|找不到開工訪談紀錄/.test(good.all), ivMsg(good) || "（沒有開工訪談的訊息）");
    // 對話紀錄不存在
    const logKeep = read(p, "docs/CONVERSATION_LOG.md");
    fs.rmSync(abs(p, "docs/CONVERSATION_LOG.md"));
    const nl = run7(fullInterview(p));
    write(p, "docs/CONVERSATION_LOG.md", logKeep);
    T("擋：docs/CONVERSATION_LOG.md 不存在 → 已確認的列全部算還沒確認，訊息寫明先用 kh log-prompt 記", !nl.ok && ivMsg(nl).includes("第 1 題（第 1 題（自我測試）；寫了已確認，但「使用者原話」對不到對話紀錄：找不到對話紀錄（docs/CONVERSATION_LOG.md）：使用者的回答要先用 kh log-prompt 記") && ivMsg(nl).includes("第 16 題（"), ivMsg(nl).slice(0, 600));
    // 「待確認的項目」那一節
    const SEC_HEAD = "\n## 待確認的項目（給使用者確認規劃時要全部列出來）\n\n";
    const sec = (head, row) => fullInterview(p, {}, "") + `${SEC_HEAD}| 題號或項目 | 現在先用的值 | 為什麼還沒確認 | ${head} |\n|---|---|---|---|\n${row}\n`;
    const secOf = (v) => sec("收掉了沒（CONV-NNN）", `| 預設-1 | 送分支的前綴 work | 使用者還沒回 | ${v} |`);
    {
      const x = run7(sec("收掉沒", "| 預設-1 | 送分支的前綴 work | 還沒問 | 還沒 |"));
      T("擋：「收掉了沒」表頭改成「收掉沒」→ 「找不到待確認項目的表：表頭要有『收掉了沒』」", !x.ok && ivMsg(x).includes("待確認的項目（找不到待確認項目的表：表頭要有『收掉了沒』）"), ivMsg(x) || x.all.slice(0, 900));
      const y = run7(sec("收掉了沒（CONV-NNN）", "|  | 送分支前綴 | 還沒問 | 還沒 |"));
      T("擋：那一列第一格空著、其他格有字 → 一樣算一項、還沒收掉", !y.ok && ivMsg(y).includes("待確認的項目第 1 列（待確認的項目那一節還沒收掉"), ivMsg(y) || y.all.slice(0, 900));
      const z = run7(fullInterview(p, {}, "") + `${SEC_HEAD}- 預設-1：送分支的前綴 work，使用者還沒回\n`);
      T("擋：那一節的標題在、表被刪掉改寫成清單 → 找不到待確認項目的表", !z.ok && ivMsg(z).includes("找不到待確認項目的表"), ivMsg(z) || z.all.slice(0, 900));
    }
    for (const [v, want, what] of [
      ["已確認", "「收掉了沒」只能寫「已確認：「他的原字」（CONV-NNN）」", "只寫「已確認」"],
      ["已確認：「用 main」（CONV-999）", "CONV-999 在 docs/CONVERSATION_LOG.md 找不到", "編號找不到"],
      ["已確認，CONV-001", "「收掉了沒」只能寫「已確認：「他的原字」（CONV-NNN）」", "只寫編號沒有原話"],
      ["已確認（CONV-001）", "「收掉了沒」只能寫", "只寫編號沒有原話、括號"],
      ["已確認：「用 main」（CONV-001）", "不是同一句", "「」裡只抄那一筆的一段"],
      ["已確認，CONV-NNN", "「收掉了沒」只能寫", "範本的 CONV-NNN 原樣（L2）"],
      ["已確認，CONV-001。", "「收掉了沒」只能寫", "後面多一個句號（差一點）"],
      ["確認，CONV-001", "「收掉了沒」只能寫", "少了「已」"],
    ]) {
      const x = run7(secOf(v));
      T(`擋：「收掉了沒」${what}（${v}）→ 預設-1 還沒收掉`, !x.ok && ivMsg(x).includes("預設-1（待確認的項目那一節還沒收掉（") && ivMsg(x).includes(want), ivMsg(x) || x.all.slice(0, 900));
    }
    // 放行的四種寫法（逗號、括號全形半形）改成新寫法的四種（冒號、括號全形半形、中間有空白）
    for (const v of [`已確認：${SEED_SAID}`, `已確認:${SEED_SAID}`, `已確認：${SEED_SAID.replace("（", "(").replace("）", ")")}`, `已確認 ： ${SEED_SAID.replace("」（", "」 （")}`]) {
      const x = run7(secOf(v));
      T(`放行：「收掉了沒」寫「${v}」（原話等於那一筆、編號找得到）→ 不報`, !/開工訪談還有待確認|找不到待確認項目的表/.test(x.all), ivMsg(x) || "（沒有開工訪談的訊息）");
    }
    const e = run7(sec("收掉了沒（CONV-NNN）", "| | | | |"));
    T("放行：那一節只有範本留的空白列（整節沒有任何資料列）→ 不報", !/開工訪談還有待確認|找不到待確認項目的表/.test(e.all), ivMsg(e) || "（沒有開工訪談的訊息）");
    write(p, IVF, keep);
    const conv = convEntries("# Log\n\n### 2026-01-01 10:00:00 — CONV-001(control @ PC)\n> 用 main\n- 回答的題目：主線叫什麼？\n\n### 2026-01-01 10:01:00 — CONV-laptop-002(control @ L)\n> 好\n");
    T("convEntries：照 kh log-prompt 的格式取一筆的內容（「> 原字」和 --question 那幾行，不含標題那一行）；別台電腦的編號照原樣當鍵", conv.get("CONV-001").includes("> 用 main") && conv.get("CONV-001").includes("主線叫什麼？") && !conv.get("CONV-001").includes("10:00:00") && conv.has("CONV-laptop-002") && saidProblem("「用 main」（CONV-001）", conv) === "" && saidProblem("「好」（CONV-laptop-002）", conv) === NO_ID + "：要寫「他的原字」（CONV-NNN），編號是 kh log-prompt 記下的那一筆", JSON.stringify([...conv]));
  }

  // ---------- 質問紀錄 ----------
  {
    const Q = (rows, extra = "") => `# 質問紀錄\n\n## 質問清單\n\n| 編號 | 針對哪一段 | 問題 | 為什麼問（看到的依據） | 嚴重度 | 狀態 |\n|---|---|---|---|---|---|\n${rows.join("\n")}\n${extra}\n## 涵蓋的面向\n\n| 面向 | 問了哪幾題 / 不問的原因 |\n|---|---|\n${QUESTION_ASPECTS.map((a) => `| ${a} | 照題庫找過，答案在規格第 3 章 |`).join("\n")}\n\n## 規劃師的回覆和改了哪裡\n\n| 編號 | 回覆 | 處理 | 改了哪個檔的哪一段 |\n|---|---|---|---|\n\n## 還沒解決的\n\n### 第 1 輪\n\n沒有。\n\n## 結論\n\n### 第 1 輪\n\n結論：通過\n依據：看過\n質問的方式：另一個窗口\n`;
    const approvals = (id) => id === "APPROVED-001";
    const qc = (rows, extra = "") => checkQuestioning(Q(rows, extra), { result: "pass", independence: "window", round: 1, approvalExists: approvals, placeExists: PE6 });
    const SEEN = "看過：PROGRAM_SPEC.md 第 3、6、9 章、完成路線、DEV_METHOD §5";
    const TWO = /質問清單只能有一張表，題目都寫在同一張/;
    const NONE_MSG = /「沒有題」那一列不能填嚴重度和狀態；有題就給編號、照一般的寫法寫/;
    const SEEN_MSG = /寫了「沒有題」，但「為什麼問[(（]看到的依據[)）]」那一格沒寫看過哪些地方：至少要寫一個專案裡真的有的檔名/;
    const STATE_MSG = /Q-1：狀態只能是 未回覆 \/ 已回覆 \/ 已解決 \/ 接受風險：APPROVED-NNN/;
    const second = (row) => `\n| 編號 | 針對哪一段 | 問題 | 為什麼問（看到的依據） | 嚴重度 | 狀態 |\n|---|---|---|---|---|---|\n${row}\n`;
    const s5a = qc([`| 沒有題 | 整份規劃 | | ${SEEN} | | |`], second("| Q-1 | 第 3 章 | 數字從哪來？ | 沒寫來源 | 高 | 未回覆 |"));
    T("擋：第一張表「沒有題」、同一節第二張表藏一題「高 未回覆」→ 質問清單只能有一張表", s5a.some((m) => TWO.test(m)), s5a.join("\n"));
    const s5b = qc(["| Q-1 | 第 1 章 | 低的題 | 看了 | 低 | 未回覆 |"], second("| Q-2 | 第 3 章 | 數字從哪來？ | 沒寫來源 | 高 | 未回覆 |"));
    T("擋：第一張表 Q-1 低、第二張表 Q-2 高 → 質問清單只能有一張表", s5b.some((m) => TWO.test(m)), s5b.join("\n"));
    for (const q of ["沒有說清楚：數字從哪裡來？", "無法確認資料從哪來？", "沒有題，但第 3 章的數字從哪來？", "沒有新的題", "無", "–", "---", "沒有題。"]) {
      const x = qc([`| 沒有題 | 整份規劃 | ${q} | ${SEEN} | | |`]);
      T(`擋（和差一點的）：「沒有題」那一列「問題」格寫「${q}」`, x.some((m) => NONE_MSG.test(m)), x.join("\n"));
    }
    for (const q of ["", "—", "-", "沒有題"]) {
      const x = qc([`| 沒有題 | 整份規劃 | ${q} | ${SEEN} | | |`]);
      T(`放行：「沒有題」那一列「問題」格寫「${q || "（空著）"}」`, !x.length, x.join("\n"));
    }
    for (const s of ["看過了", "全部", "看過：第 3 章、第 6 章", "看過：<每個面向讀了哪幾個檔、哪幾章>"]) {
      const x = qc([`| 沒有題 | 整份規劃 | | ${s} | | |`]);
      T(`擋（和差一點的）：「沒有題」那一列「看過哪些地方」寫「${s}」（沒有檔名也沒有路徑）`, x.some((m) => SEEN_MSG.test(m)), x.join("\n"));
    }
    for (const s of ["看過：PROGRAM_SPEC.md 第 3 章", "看過：docs/features/001-x/", "看過 docs/features/001-x/spec.md 全部"]) {
      const x = qc([`| 沒有題 | 整份規劃 | | ${s} | | |`]);
      T(`放行：「看過哪些地方」寫「${s}」（有檔名或路徑）`, !x.length, x.join("\n"));
    }
    for (const [st, what] of [
      ["已解決？", "L3：已解決？"],
      ["已解決（還在等使用者）", "L3：已解決（還在等使用者）"],
      ["已解決（待確認）", "已解決（待確認）"],
      ["已解決，第 2 輪", "後面帶輪數的附註"],
      ["解決", "少了「已」"],
    ]) {
      const x = qc([`| Q-1 | 第 3 章 | 數字從哪來？ | 沒寫來源 | 高 | ${st} |`]);
      T(`擋：一般題的狀態寫「${st}」（${what}）`, x.some((m) => STATE_MSG.test(m)), x.join("\n"));
    }
    {
      const x = qc(["| Q-1 | 第 3 章 | 跟 APPROVED-001 一樣嗎 | 沒寫來源 | 高 | 接受風險 |"]);
      T("擋：狀態寫「接受風險」、批准編號寫在問題格 → 不算引用（只從狀態那一格找）", x.some((m) => /Q-1：狀態寫了「接受風險」，但沒有引用使用者接受風險的批准/.test(m)), x.join("\n"));
    }
    for (const [st, why] of [
      ["接受風險：APPROVED-002", /APPROVED-002 在 docs\/REQUEST_LOG\.md 的批准表找不到/],
      ["接受風險：APPROVED-NNN", /沒有引用使用者接受風險的批准/],
      ["接受風險： APPROVED-001", /沒有引用使用者接受風險的批准/],
      ["接受風險：APPROVED-001（使用者說可以）", /沒有引用使用者接受風險的批准/],
    ]) {
      const x = qc([`| Q-1 | 第 3 章 | 數字從哪來？ | 沒寫來源 | 中 | ${st} |`]);
      T(`擋：狀態寫「${st}」`, x.some((m) => why.test(m)), x.join("\n"));
    }
    {
      const lowMissing = checkQuestioning(Q(["| Q-1 | 第 3 章 | 數字從哪來？ | 沒寫來源 | 低 | 接受風險：APPROVED-005 |"]), { result: "changes", independence: "window", round: 1, approvalExists: approvals });
      T("擋：嚴重度「低」、交 changes，接受風險引用的 APPROVED-005 找不到 → 一樣擋（狀態的寫法每一題都查）", lowMissing.some((m) => /APPROVED-005 在 docs\/REQUEST_LOG\.md 的批准表找不到/.test(m)), lowMissing.join("\n"));
    }
    for (const st of ["未回覆", "已回覆", "已解決", "接受風險：APPROVED-001", "接受風險:APPROVED-001"]) {
      const x = checkQuestioning(Q([`| Q-1 | 第 3 章 | 數字從哪來？ | 沒寫來源 | 低 | ${st} |`]), { result: "pass", independence: "window", round: 1, approvalExists: approvals });
      T(`放行：一般題（低）的狀態寫「${st}」`, !x.length, x.join("\n"));
    }
    {
      const x = qc(["| Q-1 | 第 3 章 | 數字從哪來？ | 沒寫來源 | 高 | 接受風險：APPROVED-001 |"]);
      T("放行：「高」寫「接受風險：APPROVED-001」、批准表找得到 → 交 pass 放行", !x.length, x.join("\n"));
    }
  }

  // ---------- 附件看結構；附件被改過的修法 ----------
  const PD = (n) => `doc/data/reviews/plan/PLAN-00${n}`;
  const RULE = (d, n) => `${d}/規則對照-第${n}輪.md`;
  const WALK = (d, n) => `${d}/人工檢查走查-第${n}輪.md`;
  const RHEAD = "| 規則 | 檔 | 行號 | 那一行的原文 | 跟來源一樣嗎 |\n|---|---|---|---|---|\n";
  const WHEAD = "| 步驟 | 做完之後該是什麼 | 規格怎麼說（行號） | feature `spec.md` 怎麼說（行號） | 結果 |\n|---|---|---|---|---|\n";
  const ruleOk = (n) => `# 規則對照（第 ${n} 輪）\n\n${RHEAD}| FR-001（CONV-001） | PROGRAM_SPEC.md | 12 | 新增筆記 | 一樣 |\n`;
  const walkOk = (n) => `# 人工檢查走查（第 ${n} 輪）\n\n## WO-0001\n\n${WHEAD}| 1. 打開清單 | 回陣列 | FR-001（第 12 行） | AC-1（第 3 行） | 過 |\n`;
  const draftOnly = (n) => `# 人工檢查走查（第 ${n} 輪）\n\n${ATTACH_DRAFT_ONLY}\n`;
  const prounds = (id) => (has(p, `${PD(id)}/review.json`) ? JSON.parse(read(p, `${PD(id)}/review.json`)).filter((x) => x.phase === "review-plan") : []);
  {
    write(p, "doc/data/specs/PROGRAM_SPEC.draft.md", GOOD_DRAFT);
    const sv = h.khe(p, { KICKOFF_PYTHON: "none" }, "spec", "verify", "--lite", "--said", "這台沒有 Python,先用精簡驗證");
    const ld = kh(p, "loop", "decide", "--scope", "project", "--a", "no", "--b", "no", "--c", "no", "--result", "none", "--note", "只有一次性的小功能");
    const st = kh(p, "review", "start", "plan", "--kind", "plan", "--window", "product-manager");
    T("前置：規格發布、專案層級迴圈判定、開工前質問的紀錄產生", sv.ok && ld.ok && st.ok, sv.all + ld.all + st.all);
    fillQuestion(p, `${PD(1)}/質問紀錄.md`, { verdict: "要修改", severity: "高", status: "未回覆" });
    // 草稿輪那一句只在審的不是根目錄發布的那一份時收：這一段交的時候帶 --spec-file 指一份跟根目錄不一樣的草稿（原本沒帶）
    write(p, "doc/data/specs/PROGRAM_SPEC.next.md", `${GOOD_DRAFT}\n（下一版的候選）\n`);
    const sub = () => kh(p, "review", "submit", "plan", "--kind", "plan", "--result", "changes", "--independence", "window", "--spec-file", "doc/data/specs/PROGRAM_SPEC.next.md", "--window", "product-manager");
    const tryAt = (rule, walk) => {
      write(p, RULE(PD(1), 1), rule);
      write(p, WALK(PD(1), 1), walk);
      return sub();
    };
    // 驗證報告列的一行「待補」、只有表頭、只有 ---
    const m4a = tryAt("待補\n", "待補\n");
    T("擋：兩個附件各只有一行「待補」→ 兩個都擋，寫明缺的是 §18.1 / §18.2 的表", !m4a.ok && m4a.all.includes(`${RULE(PD(1), 1)}（沒有表頭是「| 規則 | 檔 | 行號 | 那一行的原文 | 跟來源一樣嗎 |」的表`) && m4a.all.includes(`${WALK(PD(1), 1)}（沒有表頭是「| 步驟 |`) && /§18\.1/.test(m4a.all) && /§18\.2/.test(m4a.all) && prounds(1).length === 0, m4a.all);
    const m4b = tryAt(`# 規則對照\n\n${RHEAD}`, "# 人工檢查走查\n\n---\n");
    T("擋：規則對照只有標題和表頭兩行（沒有資料列）→ 「表頭對了，但沒有一列每一格都有字」；人工檢查走查只有標題和 --- → 沒有 §18.2 的表", !m4b.ok && m4b.all.includes(`${RULE(PD(1), 1)}（表頭對了，但沒有一列每一格都有字`) && m4b.all.includes(`${WALK(PD(1), 1)}（沒有表頭是「| 步驟 |`) && prounds(1).length === 0, m4b.all);
    for (const [what, rule, frag] of [
      ["表頭少一欄", "| 規則 | 檔 | 行號 | 那一行的原文 |\n|---|---|---|---|\n| a | b | 1 | c |\n", "沒有表頭是"],
      ["表頭多一欄", "| 規則 | 檔 | 行號 | 那一行的原文 | 跟來源一樣嗎 | 備註 |\n|---|---|---|---|---|---|\n| a | b | 1 | c | 一樣 | x |\n", "沒有表頭是"],
      ["表頭欄名換了順序", "| 檔 | 規則 | 行號 | 那一行的原文 | 跟來源一樣嗎 |\n|---|---|---|---|---|\n| a | b | 1 | c | 一樣 |\n", "沒有表頭是"],
      ["資料列有一格空著", `${RHEAD}| FR-001 | PROGRAM_SPEC.md |  | 新增筆記 | 一樣 |\n`, "表頭對了，但沒有一列每一格都有字"],
      ["資料列有一格只有「—」", `${RHEAD}| FR-001 | PROGRAM_SPEC.md | — | 新增筆記 | 一樣 |\n`, "表頭對了，但沒有一列每一格都有字"],
      ["表包在 HTML 註解裡", `<!--\n${RHEAD}| FR-001 | PROGRAM_SPEC.md | 12 | 新增筆記 | 一樣 |\n-->\n`, "沒有表頭是"],
    ]) {
      const x = tryAt(rule, draftOnly(1));
      T(`擋：規則對照${what}`, !x.ok && x.all.includes(`${RULE(PD(1), 1)}（${frag}`) && prounds(1).length === 0, x.all);
    }
    const semi = tryAt(ruleOk(1), "# 人工檢查走查\n\n這一輪只審規格草稿;第一批工單還沒做，人工檢查走查留到確認發布版那一輪做\n");
    T("擋：草稿輪那一句不是一字不差（全形分號寫成半形）→ 擋", !semi.ok && semi.all.includes(`${WALK(PD(1), 1)}（沒有表頭是「| 步驟 |`) && semi.all.includes("改寫這一句（一字不差、自己一行") && prounds(1).length === 0, semi.all);
    const zc = tryAt(ruleOk(1).replace("那一行的原文", "那一行的原文（照抄）"), draftOnly(1));
    T("擋：規則對照的欄名寫成「那一行的原文（照抄）」（驗證包 §18.1 第 4 步和例子表現在是同一行，只收一種）", !zc.ok && zc.all.includes(`${RULE(PD(1), 1)}（沒有表頭是`) && prounds(1).length === 0, zc.all);
    const copy = tryAt(ruleOk(1), draftOnly(1));
    T("放行：規則對照照 §18.1 的表、一列每一格有字；人工檢查走查寫草稿輪那一句（開工前質問）→ 交得出去", copy.ok && prounds(1).length === 1, copy.all);
    // 第 2 輪：直接拿第 1 輪的附件 → 擋；照格式重做 → 過
    addRound(p, `${PD(1)}/質問紀錄.md`, 2, { verdict: "要修改" });
    write(p, RULE(PD(1), 2), read(p, RULE(PD(1), 1)));
    write(p, WALK(PD(1), 2), read(p, WALK(PD(1), 1)));
    const dup = sub();
    T("擋：第 2 輪的附件直接複製第 1 輪的 → 兩個都擋「跟第 1 輪交過的 … 一模一樣：每一輪要重做」", !dup.ok && dup.all.includes(`${RULE(PD(1), 2)}（跟第 1 輪交過的 ${RULE(PD(1), 1)} 一模一樣：每一輪要重做，不能拿前幾輪的附件）`) && dup.all.includes(`${WALK(PD(1), 2)}（跟第 1 輪交過的 ${WALK(PD(1), 1)} 一模一樣`) && prounds(1).length === 1, dup.all);
    write(p, RULE(PD(1), 2), ruleOk(2));
    write(p, WALK(PD(1), 2), walkOk(2));
    const r2 = sub();
    T("放行：第 2 輪照格式重做（規則對照一列、人工檢查走查一張 §18.2 的表）→ 交得出去", r2.ok && prounds(1).length === 2, r2.all);

    // 交過的附件被改過
    const c19 = (x) => x.out.split("\n").filter((l) => /C19|①|②|PLAN-00|被改過|作廢/.test(l)).join("\n");
    const BAD1 = new RegExp(`✖ C19 [\\s\\S]*PLAN-001：${RULE(PD(1), 1).replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")} 在開工前質問第 1 輪交了之後被改過`);
    const keep1 = read(p, RULE(PD(1), 1));
    edit(p, RULE(PD(1), 1), (t) => t + "| FR-002 | PROGRAM_SPEC.md | 20 | 後來補的 | 一樣 |\n");
    const a = kh(p, "check");
    T("改了第 1 輪的附件 → C19 報（已經交了第 2 輪也照報：沒帶 --new 另開，照舊算沒過）；修法印兩步：①還原（git checkout <當時的提交> -- <路徑>，要補的寫進下一輪的新附件）②還原不了就作廢重審（--new --reason）", BAD1.test(a.out) && /① 把附件還原成交出去時的內容[(（]例：git checkout <當時的提交> -- <路徑>[)）]；要補充或更正的，寫進下一輪的新附件/.test(a.out) && /② 還原不了：這一份質問紀錄不能再當依據/.test(a.out) && /kh review start plan --kind plan --new --reason "<哪一輪的附件還原不了>"/.test(a.out) && /工單退回 draft/.test(a.out), c19(a));
    write(p, RULE(PD(1), 1), keep1);
    const b = kh(p, "check");
    T("照第 ① 步還原成交出去時的內容 → C19 這一項清掉", !/PLAN-001：[^\n]*在開工前質問第 1 輪交了之後被改過/.test(b.out) && !/① 把附件還原/.test(b.out), c19(b));
    edit(p, RULE(PD(1), 1), (t) => t + "| FR-003 | PROGRAM_SPEC.md | 30 | 又改了 | 一樣 |\n");
    const nw = kh(p, "review", "start", "plan", "--kind", "plan", "--new", "--reason", "第 1 輪的附件還原不了", "--window", "product-manager");
    const c = kh(p, "check");
    T("還原不了 → 帶理由另開新的 PLAN（PLAN-002）→ 舊的那一項變提醒（? C19 …PLAN-001 已經被 PLAN-002 取代（理由：…），這一項只留紀錄），C19 不算沒過", nw.ok && has(p, `${PD(2)}/review.json`) && /\? C19 PLAN-001：[^\n]*在開工前質問第 1 輪交了之後被改過[^\n]*；PLAN-001 已經被 PLAN-002 取代[(（]理由：第 1 輪的附件還原不了[)）]，這一項只留紀錄/.test(c.out) && !/✖ C19 /.test(c.out), c19(c));
    write(p, RULE(PD(1), 1), keep1);
  }

  // ---------- 工單質問的附件；工單退回重新交之後 ----------
  {
    const on = kh(p, "order", "new", "--title", "匯出", "--feature", "001-r5", "--spec-refs", "FR-001", "--src", "src/r5/**", "--tests", "tests/r5/**", "--window", "planner");
    const WO = (/WO-\d{4}/.exec(on.out) || ["WO-0001"])[0];
    fillOrder(p, WO, { said: "幫我做匯出", ac: "呼叫 exp() 會回陣列", testRow: "| AC-1 | tests/r5/exp.test.js | 會回陣列 | 是陣列 |" });
    feature(p, "001-r5");
    kh(p, "loop", "decide", "--scope", "001-r5", "--a", "no", "--b", "no", "--c", "no", "--result", "none", "--note", "一次性的功能", "--window", "planner");
    const pp = kh(p, "order", "set", WO, "--status", "proposed", "--window", "planner");
    const dp = kh(p, "dispatch", WO, "--to", "product-manager", "--window", "control");
    const rs = kh(p, "review", "start", WO, "--kind", "order", "--window", "product-manager");
    T("前置：工單 proposed、派給產品經理、工單質問的紀錄產生", on.ok && pp.ok && dp.ok && rs.ok, on.all + pp.all + dp.all + rs.all);
    const OD = `doc/data/reviews/${WO}`;
    const osub = (result) => kh(p, "review", "submit", WO, "--kind", "order", "--result", result, "--independence", "window", "--window", "product-manager");
    fillQuestion(p, `${OD}/質問紀錄.md`, { verdict: "要修改", severity: "高", status: "未回覆" });
    // 附件不能跟整個專案交過的一樣（這一段前面 PLAN-001 交過 ruleOk(1)、ruleOk(2)、walkOk(2)）：工單質問的附件寫進工單編號（原本原樣用）
    const forWO = (t) => t.replace("輪）", `輪，${WO}）`);
    write(p, RULE(OD, 1), forWO(ruleOk(1)));
    write(p, WALK(OD, 1), draftOnly(1));
    const d = osub("changes");
    T("擋：工單質問的人工檢查走查只寫草稿輪那一句 → 擋（工單質問不收那一句），訊息講照 §18.2 第 1 步寫", !d.ok && d.all.includes(`${WALK(OD, 1)}（沒有表頭是「| 步驟 |`) && !d.all.includes("改寫這一句") && /照 §18\.2 第 1 步寫/.test(d.all), d.all);
    write(p, WALK(OD, 1), `# 人工檢查走查（第 1 輪）\n\n## ${WO}\n\n${WHEAD}| 這張沒有人工檢查的列 | 不適用：驗收條件都是函式的回傳值 | FR-001（第 12 行） | AC-1（第 3 行） | 過 |\n`);
    const e1 = osub("changes");
    T("放行：工單質問的人工檢查走查照 §18.2 第 1 步寫成表（「這張沒有人工檢查的列」那一列每一格都有字）→ 交得出去，工單退回 draft", e1.ok && /status: draft/.test(read(p, `doc/data/work-orders/${fs.readdirSync(abs(p, "doc/data/work-orders")).find((x) => x.startsWith(WO))}`)), e1.all);
    const BADO = `${WO}：${WALK(OD, 1)} 在工單質問第 1 輪交了之後被改過`;
    const keepW = read(p, WALK(OD, 1));
    edit(p, WALK(OD, 1), (t) => t + "| 2. 後來補的 | 一樣 | 同上 | 同上 | 過 |\n");
    const f1 = kh(p, "check");
    const back = kh(p, "order", "set", WO, "--status", "proposed", "--window", "planner");
    const f2 = kh(p, "check");
    T("工單質問的附件被改過 → C19 報；工單重新送 proposed、還沒重新交工單質問 → 照舊算沒過", f1.out.includes(BADO) && /✖ C19 /.test(f1.out) && back.ok && f2.out.includes(BADO) && /✖ C19 /.test(f2.out) && !f2.out.includes(`${BADO}（附件交了之後不改）；`), f2.out.split("\n").filter((l) => /C19|被改過/.test(l)).join("\n"));
    kh(p, "dispatch", WO, "--to", "product-manager", "--window", "control");
    fillQuestion(p, `${OD}/質問紀錄.md`);
    write(p, RULE(OD, 2), forWO(ruleOk(2)));
    write(p, WALK(OD, 2), forWO(walkOk(2)));
    const e2 = osub("pass");
    const f3 = kh(p, "check");
    T("工單退回 draft、重新送 proposed、重新交了工單質問之後 → 退回之前那一輪的附件問題變提醒（? C19 …已經作廢重審，這一項只留紀錄），C19 不算沒過", e2.ok && new RegExp(`\\? C19 ${BADO.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}[^\\n]*這一輪已經作廢重審，這一項只留紀錄`).test(f3.out) && !/✖ C19 /.test(f3.out), e2.all + f3.out.split("\n").filter((l) => /C19|被改過/.test(l)).join("\n"));
    write(p, WALK(OD, 1), keepW);
  }

  // ---------- 派工紀錄不能沒核對就消失 ----------
  {
    const tj = () => JSON.parse(read(p, "doc/data/todo/todo.json"));
    const lastId = () => tj().items[tj().items.length - 1].id;
    const recs = (tid) => tj().items.find((t) => t.id === tid).dispatches || [];
    // 派工文字裡也有「【派工】」：切到下一節【你的記憶】為止
    const pend = (win) => (kh(p, "window", "claim", win, "--window", win).out.split("【派給你還沒回報的】")[1] || "").split("【你的記憶】")[0];
    kh(p, "todo", "add", "--text", "幫我整理欄位清單", "--window", "control");
    const tA = lastId();
    const a1 = kh(p, "dispatch", "--task", "整理欄位清單第一版", "--to", "planner", "--todo", tA, "--window", "control");
    const a2 = kh(p, "dispatch", "--task", "另一件：查一下匯出格式", "--to", "planner", "--todo", tA, "--window", "control");
    const [D1, D2] = recs(tA).map((d) => d.id);
    const pa = pend("planner");
    T("同一筆交辦、同一個窗口派兩次 → 兩筆都開著（不自動關掉前一筆），對方簡報兩筆都看得到；第二次的輸出提醒前一筆照舊開著", a1.ok && a2.ok && recs(tA).every((d) => d.status === "open") && pa.includes(`派工紀錄 ${D1}`) && pa.includes(`派工紀錄 ${D2}`) && /整理欄位清單第一版/.test(pa) && /另一件：查一下匯出格式/.test(pa) && new RegExp(`同一筆交辦之前派給 planner、還開著的派工[(（]照舊開著，這一次沒有取代它[)）]：${D1}`).test(a2.out), a2.all + pa.slice(0, 1200));
    kh(p, "todo", "add", "--text", "幫我看別的東西", "--window", "control");
    const tB = lastId();
    kh(p, "dispatch", "--task", "看別的東西", "--to", "planner", "--todo", tB, "--window", "control");
    const DB = recs(tB)[0].id;
    kh(p, "dispatch", "--task", "量一下匯出要多久", "--to", "engineer-lead", "--todo", tA, "--window", "control");
    const DL = recs(tA).find((d) => d.to === "engineer-lead").id;
    const before = recs(tA).length;
    const x1 = kh(p, "dispatch", "--task", "整理欄位清單第二版", "--to", "planner", "--todo", tA, "--replaces", DB, "--window", "control");
    T("--replaces 擋：指的是別的交辦的派工 → 擋，什麼都沒記", !x1.ok && new RegExp(`--replaces ${DB} 不能用：${DB} 不是這一筆交辦[(（]${tA}[)）]的派工`).test(x1.all) && recs(tA).length === before && recs(tB)[0].status === "open", x1.all);
    const x2 = kh(p, "dispatch", "--task", "整理欄位清單第二版", "--to", "planner", "--todo", tA, "--replaces", DL, "--window", "control");
    T("--replaces 擋：指的是派給別的窗口的那一筆 → 擋", !x2.ok && new RegExp(`${DL} 是派給 engineer-lead 的，這一次派給 planner：只能取代派給同一個窗口的那一筆`).test(x2.all) && recs(tA).length === before, x2.all);
    kh(p, "dispatch", "--received", D1, "--from", "planner", "--window", "control");
    const x3 = kh(p, "dispatch", "--task", "整理欄位清單第二版", "--to", "planner", "--todo", tA, "--replaces", D1, "--window", "control");
    T("--replaces 擋：指的那一筆已經關了（記過已收到）→ 擋", !x3.ok && new RegExp(`${D1} 已經關了[^\\n]*只能取代還開著的那一筆`).test(x3.all) && recs(tA).length === before, x3.all);
    const x4 = kh(p, "dispatch", "--task", "整理欄位清單第二版", "--to", "planner", "--todo", tA, "--replaces", "D-9999", "--window", "control");
    const x5 = kh(p, "dispatch", "--task", "整理欄位清單第二版", "--to", "planner", "--todo", tA, "--replaces", tA, "--window", "control");
    // 沒帶 --todo：rules.todoGate 開著時先被「少了 --todo」擋；關掉 todoGate 再試，--replaces 照樣擋（沒有對應交辦，不是同一筆）
    const gate = (on) => edit(p, "kickoff.config.json", (t) => { const j = JSON.parse(t); j.rules.todoGate = on; return JSON.stringify(j, null, 2) + "\n"; });
    gate(false);
    const x6 = kh(p, "dispatch", "--task", "整理欄位清單第二版", "--to", "planner", "--replaces", D2, "--window", "control");
    gate(true);
    T("--replaces 擋（差一點的）：找不到的編號、給的是交辦編號 T-NNNN、沒帶 --todo（todoGate 關著時也擋：沒有對應交辦就不是同一筆）", !x4.ok && /找不到派工紀錄 D-9999/.test(x4.all) && !x5.ok && /--replaces 只收派工紀錄的編號 D-NNNN/.test(x5.all) && !x6.ok && /不是這一筆交辦/.test(x6.all) && recs(tA).length === before, x4.all + x5.all + x6.all);
    const x7 = kh(p, "dispatch", "WO-0001", "--to", "product-manager", "--replaces", D2, "--window", "control");
    T("--replaces 只用在 --task：工單的派工帶它 → 用法錯誤", x7.code === 2 && /--replaces 只用在不需要工單的派工/.test(x7.all), x7.all);
    const ok = kh(p, "dispatch", "--task", "整理欄位清單第二版（照新的格式）", "--to", "planner", "--todo", tA, "--replaces", D2, "--window", "control");
    const D3 = recs(tA)[recs(tA).length - 1].id;
    const old = recs(tA).find((d) => d.id === D2);
    const pb = pend("planner");
    T("--replaces 放行：同一筆交辦、同一個窗口、還開著 → 舊的記「被 D-MMMM 取代」關掉；對方簡報新的那一筆開頭印「這一筆取代 D-NNNN」，舊的不再列", ok.ok && old.status === "closed" && old.closedNote === `被 ${D3} 取代` && old.replacedBy === D3 && recs(tA).find((d) => d.id === D3).replaces === D2 && new RegExp(`派工紀錄 ${D3}[^\\n]*\\n    這一筆取代 ${D2}\\n`).test(pb) && !pb.includes(`派工紀錄 ${D2} `) && new RegExp(`這一筆取代 ${D2}[(（]${D2} 記成「被 ${D3} 取代」`).test(ok.out), ok.all + pb.slice(0, 1200));
    kh(p, "dispatch", "--received", D3, "--from", "planner", "--window", "control");
    kh(p, "dispatch", "--received", DL, "--from", "engineer-lead", "--window", "control");
    kh(p, "dispatch", "--received", DB, "--from", "planner", "--window", "control");
  }
}

// ======================================================================
// 第 22 段。有一項放在第 19 段（要一份真的交了 pass 的開工前質問）。
// 每一項：列出來的寫法都做成一項（擋的和放行的都有）
// ======================================================================
export async function closingSelftest(h) {
  const { T, H, kh, G, write, read, edit, abs, mk, fullInterview, tmp } = h;
  H("22. 待澄清標記的分隔、原話只對使用者說的字、「待確認的項目」不能整節刪掉、記已收到要逐筆、附件的表和看過的地方");
  const doc = (line) => `# 規格\n\n${line}\n`;

  // ---------- 待澄清標記的分隔 ----------
  {
    for (const [name, line] of [
      ["中間是句點", "NEEDS.CLARIFICATION"],
      ["中間是斜線", "NEEDS/CLARIFICATION"],
      ["少了 S", "NEED CLARIFICATION"],
      ["少了 S、黏在一起、小寫", "need clarification：誰用？"],
      ["HTML 空白實體 &nbsp;", "NEEDS&nbsp;CLARIFICATION"],
      ["HTML 空白實體大寫 &NBSP;", "NEEDS&NBSP;CLARIFICATION"],
      ["HTML 空白實體 &#160;", "NEEDS&#160;CLARIFICATION"],
      ["HTML 空白實體 &ensp;", "NEEDS&ensp;CLARIFICATION"],
      ["HTML 空白實體 &emsp;", "NEEDS&emsp;CLARIFICATION"],
      ["中間 8 個不是英文字母的字元（剛好到上限）", "NEEDS 1.2/3-4CLARIFICATION"],
      ["中間夾中文", "NEEDS 中文 CLARIFICATION"],
      ["中間是冒號和空白", "NEEDS : CLARIFICATION"],
      ["沒有變鬆：中間 20 個空白（原本就擋）", `NEEDS${" ".repeat(20)}CLARIFICATION`],
      ["沒有變鬆：中間好幾個換行和連字號（原本就擋）", "NEEDS\n\n-\n -  - \nCLARIFICATION"],
    ])
      T(`擋：${name}（${line.replace(/\n/g, "⏎")}）`, hasClarifyMark(doc(line)), JSON.stringify(clarifyMarks(doc(line))));
    // 中間夾英文單字、拼錯、別的文字的相似字母冒充的，不擋（照實測出來；文件「擋不到的地方」有寫）
    for (const [name, line] of [
      ["照實：中間夾英文單字", "NEEDS MORE CLARIFICATION"],
      ["照實：拼錯", "NEEDS CLARIFICATON"],
      ["照實：西里爾字母 Е 冒充 E", `N${String.fromCharCode(0x415)}EDS CLARIFICATION`],
      ["照實：中間 9 個不是英文字母的字元（超過上限）", "NEEDS123456789CLARIFICATION"],
      ["放行：寫「沒有待澄清的標記」", "沒有待澄清的標記"],
    ])
      T(`${name}（${line}）→ 不擋`, !hasClarifyMark(doc(line)), JSON.stringify(clarifyMarks(doc(line))));
    const ms = clarifyMarks("# x\n\n第一行沒事\n- NEEDS&nbsp;CLARIFICATION\n");
    T("HTML 空白實體換成空白之後行號照原文：在第 4 行，印的是原文那一行", ms.length === 1 && ms[0].line === 4 && ms[0].text === "- NEEDS&nbsp;CLARIFICATION", JSON.stringify(ms));
  }

  // ---------- 一個開工階段的假專案----------
  const p = path.join(tmp, "projClose");
  mk(p, "測試專案", "selftest-close");
  G(tmp, "init", "-q", "-b", "main", p);
  kh(p, "init");
  const bl = () => kh(p, "baseline", "--tag", "baseline-v1", "--dry-run");
  const IVF = "doc/data/specs/開工訪談.md";
  const ivMsg = (r) => r.all.split("\n").find((l) => /開工訪談還有待確認的項目|找不到開工訪談紀錄/.test(l)) || "";
  const keep = read(p, IVF);
  const run7 = (text) => (write(p, IVF, text), bl());

  // ---------- 原話只對使用者說的字 ----------
  {
    const id = (r) => (/記了 (CONV-\d+)/.exec(r.out) || [])[1] || "CONV-?";
    const cA = id(kh(p, "log-prompt", "可以", "--question", "主線分支要叫 main 嗎？", "--options", "要 / 不要 / 之後再說", "--asked-by", "總控用選項問"));
    const cB = id(kh(p, "log-prompt", "main", "--question", "主線分支叫什麼？", "--options", "main / master / trunk"));
    const one = (said, want, what) => {
      const x = run7(fullInterview(p, { 4: { q: "主線分支叫什麼", said } }));
      T(`擋：${what}（${said}）`, !x.ok && ivMsg(x).includes("第 4 題（主線分支叫什麼；寫了已確認，但「使用者原話」對不到對話紀錄：") && ivMsg(x).includes(want), ivMsg(x) || x.all.slice(0, 900));
    };
    one(`「主線分支要叫 main 嗎」（${cA}）`, `「主線分支要叫 main 嗎」跟 ${cA} 那一筆使用者說的話不是同一句（「」裡要等於那一筆記下的他說的整段，只抄一部分不算；只比對他說的字，題目、選項不算）`, "把 --question 記的題目原文抄進「」");
    one(`「不要」（${cA}）`, `「不要」跟 ${cA} 那一筆使用者說的話不是同一句`, "抄 --options 記的選項，但使用者沒說那幾個字");
    one(`「總控用選項問」（${cA}）`, `「總控用選項問」跟 ${cA} 那一筆使用者說的話不是同一句`, "抄 --asked-by 記的怎麼問的");
    one(`「master」（${cB}）`, `「master」跟 ${cB} 那一筆使用者說的話不是同一句`, "抄另一個選項（使用者選的是 main）");
    const good = run7(fullInterview(p, { 4: { q: "主線分支叫什麼", said: `「main」（${cB}）` }, 5: { q: "要不要叫 main", said: `「可以」（${cA}）` } }));
    T("放行：使用者說的字剛好等於其中一個選項（他真的說了「main」）、帶 --question 記的那一筆他說的「可以」→ 前提 7 不報開工訪談", !/開工訪談還有待確認|找不到開工訪談紀錄/.test(good.all), ivMsg(good) || "（沒有開工訪談的訊息）");
    const conv = convEntries("# Log\n\n### 2026-01-01 10:00:00 — CONV-001(control @ PC)\n> 可以\n- 回答的題目：主線叫 main 嗎？\n- 當時的選項：要 / 不要\n- 怎麼問的：總控用選項問\n");
    T("convSaid：一筆裡只取「> 」開頭的那一行（他的原字）；題目、選項、怎麼問的三行不算；saidProblem 抄題目擋、抄他說的字過", convSaid(conv.get("CONV-001")) === "可以" && saidProblem("「主線叫 main 嗎」（CONV-001）", conv) !== "" && saidProblem("「要」（CONV-001）", conv) !== "" && saidProblem("「可以」（CONV-001）", conv) === "", JSON.stringify([convSaid(conv.get("CONV-001")), saidProblem("「主線叫 main 嗎」（CONV-001）", conv)]));
  }

  // ---------- 「待確認的項目」那一節不能整節刪掉 ----------
  {
    const MISS = "開工訪談紀錄（少了『待確認的項目』那一節";
    const a = run7(fullInterview(p, {}, ""));
    T("擋：範本有「待確認的項目」那一節、專案那一份整節刪掉 → 算還沒確認（「少了『待確認的項目』那一節」）", !a.ok && ivMsg(a).includes(MISS), ivMsg(a) || a.all.slice(0, 900));
    const b = run7(fullInterview(p, {}, "\n## 待確認項目\n\n| 題號或項目 | 現在先用的值 | 為什麼還沒確認 | 收掉了沒（CONV-NNN） |\n|---|---|---|---|\n| | | | |\n"));
    T("擋（差一點的）：標題改成「待確認項目」（少一個字）→ 一樣算少了那一節", !b.ok && ivMsg(b).includes(MISS), ivMsg(b) || b.all.slice(0, 900));
    const c = run7(fullInterview(p));
    T("放行：那一節在（標題照範本、只有一列空白列）→ 不報", !/開工訪談還有待確認|少了『待確認的項目』/.test(c.all), ivMsg(c) || "（沒有開工訪談的訊息）");
    const tpl = "tools/kickoff/templates/開工訪談.md";
    const tplKeep = read(p, tpl);
    fs.rmSync(abs(p, tpl));
    const d = run7(fullInterview(p, {}, ""));
    write(p, tpl, tplKeep);
    T("範本讀不到（舊專案）→ 這一項不查（跟題號同一條規矩），印一行提醒", !d.all.includes("少了『待確認的項目』") && /找不到開工訪談的範本[^\n]*「待確認的項目」那一節在不在/.test(d.all), d.all.slice(0, 1200));
    write(p, IVF, keep);
  }

  // ---------- 記已收到要逐筆 ----------
  {
    const tj = () => JSON.parse(read(p, "doc/data/todo/todo.json"));
    const lastId = () => tj().items[tj().items.length - 1].id;
    const recs = (tid) => tj().items.find((t) => t.id === tid).dispatches || [];
    kh(p, "todo", "add", "--text", "幫我整理欄位清單", "--window", "control");
    const tA = lastId();
    kh(p, "dispatch", "--task", "整理欄位清單第一版", "--to", "planner", "--todo", tA, "--window", "control");
    kh(p, "dispatch", "--task", "另一件：查一下匯出格式", "--to", "planner", "--todo", tA, "--window", "control");
    const [D1, D2] = recs(tA).map((d) => d.id);
    const r1 = kh(p, "dispatch", "--received", tA, "--from", "planner", "--window", "control");
    T("擋：同一個窗口在這筆交辦上開著兩筆，用交辦編號 T-NNNN 收 → 擋，列出每一筆、請用 --received D-NNNN 逐筆收；兩筆都還開著", !r1.ok && r1.all.includes(`${tA} 派給 `) && r1.all.includes(`還開著的派工紀錄有 2 筆：${D1}、${D2}`) && r1.all.includes(`kh dispatch --received ${D1} --from planner --window control`) && r1.all.includes(`kh dispatch --received ${D2} --from planner --window control`) && recs(tA).every((d) => d.status === "open"), r1.all);
    const r2 = kh(p, "todo", "done", tA, "--note", "看過了", "--window", "control");
    const r3 = kh(p, "todo", "set", tA, "--as", "dropped", "--said", "不做了", "--window", "control");
    T("擋：兩筆開著（都派給同一個窗口）時 kh todo done、--as dropped → 都擋，請先逐筆 --received；交辦和兩筆都沒變", !r2.ok && r2.all.includes(`還開著的派工紀錄有 2 筆（都派給 `) && r2.all.includes("不能結案時一起關掉") && !r3.ok && r3.all.includes("不能改成不做時一起關掉") && recs(tA).every((d) => d.status === "open") && tj().items.find((t) => t.id === tA).status !== "完成", r2.all + r3.all);
    const r4 = kh(p, "dispatch", "--received", D1, "--from", "planner", "--window", "control");
    T("放行：用 D-NNNN 逐筆收 → 那一筆關掉、另一筆照舊開著，下一步列出還開著的那一筆", r4.ok && recs(tA).find((d) => d.id === D1).status === "closed" && recs(tA).find((d) => d.id === D2).status === "open" && r4.all.includes(`還有別的開著的派工紀錄：${D2} → `), r4.all);
    const r5 = kh(p, "todo", "done", tA, "--note", "看過了", "--window", "control");
    T("放行：只剩一筆、只派給一個窗口 → kh todo done 照舊一起關，印出關了哪一筆", r5.ok && recs(tA).find((d) => d.id === D2).status === "closed" && r5.all.includes(`還開著的派工紀錄一起關掉：${D2} → `), r5.all);
    kh(p, "todo", "add", "--text", "幫我看另一件", "--window", "control");
    const tB = lastId();
    kh(p, "dispatch", "--task", "看另一件", "--to", "planner", "--todo", tB, "--window", "control");
    const r6 = kh(p, "dispatch", "--received", tB, "--from", "planner", "--window", "control");
    T("放行：那個窗口在這筆交辦上只開著一筆 → 用交辦編號 T-NNNN 收照舊", r6.ok && recs(tB).every((d) => d.status === "closed"), r6.all);
  }

  // ---------- 附件的表、看過哪些地方 ----------
  {
    const RHEAD = "| 規則 | 檔 | 行號 | 那一行的原文 | 跟來源一樣嗎 |\n|---|---|---|---|---|\n";
    const ROW = "| FR-001（CONV-001） | PROGRAM_SPEC.md | 12 | 新增筆記 | 一樣 |\n";
    for (const [what, text] of [
      ["表寫在三個反引號的程式碼區塊裡", "# 規則對照\n\n```\n" + RHEAD + ROW + "```\n"],
      ["表寫在標了語言的程式碼區塊裡", "# 規則對照\n\n```markdown\n" + RHEAD + ROW + "```\n"],
      ["表寫在 ~~~ 的程式碼區塊裡", "# 規則對照\n\n~~~\n" + RHEAD + ROW + "~~~\n"],
      ["程式碼區塊沒有收尾（後面全部算程式碼區塊）", "# 規則對照\n\n```\n說明\n\n" + RHEAD + ROW],
    ]) {
      const x = attachmentProblem(text, "rule", "plan");
      T(`擋：規則對照${what} → 不算一張表`, x.startsWith("沒有表頭是「| 規則 |") && x.includes("寫在程式碼區塊、HTML 註解裡的表不算"), x);
    }
    const w = attachmentProblem("# 人工檢查走查\n\n```\n| 步驟 | 做完之後該是什麼 | 規格怎麼說（行號） | feature `spec.md` 怎麼說（行號） | 結果 |\n|---|---|---|---|---|\n| 1. 打開 | 回陣列 | FR-001（12） | AC-1（3） | 過 |\n```\n", "walk", "order");
    T("擋：人工檢查走查的表寫在程式碼區塊裡 → 不算", w.startsWith("沒有表頭是「| 步驟 |"), w);
    const okBoth = attachmentProblem("# 規則對照\n\n```\n範例：| a | b |\n```\n\n" + RHEAD + ROW, "rule", "plan");
    T("放行：程式碼區塊外面有一張照格式的表（程式碼區塊只是說明）→ 合格", okBoth === "" && noFences("a\n```\nb\n```\nc") === "a\nc", okBoth);
    const Q = (seen) => `# 質問紀錄\n\n## 質問清單\n\n| 編號 | 針對哪一段 | 問題 | 為什麼問（看到的依據） | 嚴重度 | 狀態 |\n|---|---|---|---|---|---|\n| 沒有題 | 整份規劃 | | ${seen} | | |\n\n## 涵蓋的面向\n\n| 面向 | 問了哪幾題 / 不問的原因 |\n|---|---|\n${QUESTION_ASPECTS.map((a) => `| ${a} | 照題庫找過，答案在規格第 3 章 |`).join("\n")}\n\n## 規劃師的回覆和改了哪裡\n\n| 編號 | 回覆 | 處理 | 改了哪個檔的哪一段 |\n|---|---|---|---|\n\n## 還沒解決的\n\n### 第 1 輪\n\n沒有。\n\n## 結論\n\n### 第 1 輪\n\n結論：通過\n依據：看過\n質問的方式：另一個窗口\n`;
    const qc = (seen) => checkQuestioning(Q(seen), { result: "pass", independence: "window", round: 1, approvalExists: () => true, placeExists: PE6 });
    const SEEN_MSG = /寫了「沒有題」，但「為什麼問[(（]看到的依據[)）]」那一格沒寫看過哪些地方/;
    for (const s of ["看過 https://example.com/docs/spec", "看過 http://example.com/", "看過 https://example.com/a.md", "看過：HTTPS://EXAMPLE.COM/x/y"]) {
      const x = qc(s);
      T(`擋：「沒有題」那一列「看過哪些地方」只寫網址「${s}」→ 網址不算路徑`, x.some((m) => SEEN_MSG.test(m)), x.join("\n"));
    }
    for (const s of ["看過 https://example.com/ 和 PROGRAM_SPEC.md 第 3 章", "看過 docs/features/001-x/spec.md（另外查了 https://example.com/）"]) {
      const x = qc(s);
      T(`放行：網址之外另外寫了檔名或路徑「${s}」`, !x.length, x.join("\n"));
    }
  }
}

// ======================================================================
// 第 23 段：。
// 每一項：報告列的每一種重現寫法、列出來的，都做成一項（擋的和放行的都有）
// ======================================================================
export async function round6Selftest(h) {
  const { T, H, kh, khe, G, write, read, edit, has, abs, mk, fullInterview, fillQuestion, fillOrder, feature, addRound, tmp, GOOD_DRAFT } = h;
  H("23. 草稿輪那一句只在審草稿的輪收、要自己一行、附件不能拿整個專案交過的、原話要整句相等、質問紀錄的節不能重複、處理欄、看過的地方要找得到、待澄清標記的正規化、--as answered、C02 查三個檔、訊息");
  const RHEAD = "| 規則 | 檔 | 行號 | 那一行的原文 | 跟來源一樣嗎 |\n|---|---|---|---|---|\n";
  const WHEAD = "| 步驟 | 做完之後該是什麼 | 規格怎麼說（行號） | feature `spec.md` 怎麼說（行號） | 結果 |\n|---|---|---|---|---|\n";
  const D = ATTACH_DRAFT_ONLY;

  // ---------- 那一句要自己一行（函式）；只有 draftOk 才收 ----------
  {
    const ap = (text, draftOk) => attachmentProblem(text, "walk", "plan", { draftOk });
    for (const [what, text] of [
      ["自己一行", `# 人工檢查走查\n\n${D}\n`],
      ["前後有空白", `# 人工檢查走查\n\n   ${D}   \n`],
      ["開頭是清單符號「- 」", `# 人工檢查走查\n\n- ${D}\n`],
      ["開頭是清單符號「1. 」", `# 人工檢查走查\n\n1. ${D}\n`],
    ])
      T(`放行（審規格草稿那一輪）：那一句${what} → 合格`, ap(text, true) === "", ap(text, true));
    for (const [what, text] of [
      ["寫在三個反引號的程式碼區塊裡", `# 人工檢查走查\n\n\`\`\`\n${D}\n\`\`\`\n`],
      ["寫在 ~~~ 的程式碼區塊裡", `# 人工檢查走查\n\n~~~\n${D}\n~~~\n`],
      ["包在否定句裡（不是「…」這種情況）", `# 人工檢查走查\n\n不是「${D}」這種情況\n`],
      ["後面加「。」", `# 人工檢查走查\n\n${D}。\n`],
      ["前面接別的字", `# 人工檢查走查\n\n說明：${D}\n`],
      ["寫在引用「> 」裡", `# 人工檢查走查\n\n> ${D}\n`],
      ["寫在 HTML 註解裡", `# 人工檢查走查\n\n<!-- ${D} -->\n`],
    ]) {
      const x = ap(text, true);
      T(`擋（審規格草稿那一輪也擋）：那一句${what}`, x.startsWith("沒有表頭是「| 步驟 |") && x.includes("自己一行"), x);
    }
    const conf = ap(`# 人工檢查走查\n\n${D}\n`, false);
    T("擋：審的就是根目錄發布的那一份（draftOk 是 false）只寫那一句 → 擋，訊息講確認發布版那一輪要照每一張工單走（§18.2、§18.3）", conf.includes("確認發布版那一輪") && conf.includes("§18.3") && conf.includes("| 步驟 |"), conf);
    const dflt = attachmentProblem(`# 人工檢查走查\n\n${D}\n`, "walk", "plan");
    T("沒給 draftOk 時當成不收那一句（比較嚴的那一邊）", dflt !== "", dflt);
    const ord = attachmentProblem(`# 人工檢查走查\n\n${D}\n`, "walk", "order", { draftOk: true });
    T("工單質問照舊不收那一句（給了 draftOk 也不收），訊息不叫人改寫那一句", ord.startsWith("沒有表頭是「| 步驟 |") && !ord.includes("改寫這一句"), ord);
    const tbl = ap(`# 人工檢查走查\n\n## WO-0001\n\n${WHEAD}| 1. 打開 | 回陣列 | FR-001（第 12 行） | AC-1（第 3 行） | 過 |\n`, false);
    T("放行：確認發布版那一輪寫 §18.2 的表 → 合格", tbl === "", tbl);
    const noneRow = attachmentProblem(`# 人工檢查走查\n\n${WHEAD}| 這張沒有人工檢查的列 |  |  |  |  |\n`, "walk", "order");
    const noneDash = attachmentProblem(`# 人工檢查走查\n\n${WHEAD}| 這張沒有人工檢查的列 | — | — | — | — |\n`, "walk", "order");
    const noneFull = attachmentProblem(`# 人工檢查走查\n\n${WHEAD}| 這張沒有人工檢查的列 | 不適用：\`manual: false\`；測試計畫 8 列都是自動測試 | FR-010（第 334 行）：結果是回傳值 | 範圍和不做的事（第 15 行）：不做畫面 | 沒有人工檢查的步驟 |\n`, "walk", "order");
    T("「這張沒有人工檢查的列」只寫第一格、其他格空著或「—」→ 擋；照 §18.2 第 1 步五格都寫 → 合格", noneRow !== "" && noneDash !== "" && noneFull === "", [noneRow, noneDash, noneFull].join("\n"));
  }

  // ---------- 原話要整句相等（函式）----------
  {
    const log = [
      ["CONV-001", "照你建議"],
      ["CONV-002", "做一個筆記小工具，給我自己用"],
      ["CONV-003", "同一個倉庫就好"],
      ["CONV-004", "用 main"],
      ["CONV-016", "不知道，先不用分"],
      ["CONV-017", `${"很長的回答".repeat(60)}`.slice(0, 237) + "..."],
      ["CONV-018", "寄到 •••@••• 就好"],
    ];
    const conv = convEntries(`# Log\n\n${log.map(([id, s]) => `### 2026-01-01 10:00:00 — ${id}(control @ PC)\n> ${s}\n- 回答的題目：第幾題？\n`).join("\n")}`);
    for (const [said, what] of [
      ["「好」（CONV-003）", "一個字（切自「同一個倉庫就好」）"],
      ["「我」（CONV-002）", "一個字（切自「做一個筆記小工具，給我自己用」）"],
      ["「n」（CONV-004）", "一個英文字母（切自「用 main」）"],
      ["「建議」（CONV-001）", "切一段（切自「照你建議」）"],
      ["「照建議：t」（CONV-001）", "照舊總控技能把「照你建議」記成「照建議：<內容>」"],
      ["「寄到 me@example.com 就好」（CONV-018）", "Email 照原字抄（紀錄裡遮掉了）"],
      ["「不知道」（CONV-016）", "只抄前半句"],
      ["「同一個倉庫就好，不用另外開」（CONV-003）", "比那一筆多寫了字"],
    ]) {
      const x = saidProblem(said, conv);
      T(`擋：${what}（${said}）`, x.includes("不是同一句") && x.includes("照 docs/CONVERSATION_LOG.md 那一筆記下來的字整句抄"), x);
    }
    for (const [said, what] of [
      ["「同一個倉庫就好」（CONV-003）", "整句照抄"],
      ["「同一個 倉庫 就好」（CONV-003）", "整句照抄、多了空白（空白不算差別）"],
      ["「不知道,先不用分」（CONV-016）", "整句照抄、逗號寫成半形（標點全形半形不算差別）"],
      ["「照你建議」（CONV-001）", "他說「照你建議」就寫「照你建議」"],
      [`「${log[5][1]}」（CONV-017）`, "太長被截斷的：照紀錄裡記下來的字（含最後的 ...）"],
      ["「寄到 •••@••• 就好」（CONV-018）", "Email 被遮掉的：照紀錄裡記下來的字"],
    ])
      T(`放行：${what}`, saidProblem(said, conv) === "", saidProblem(said, conv));
  }

  // ---------- 一個開工階段的假專案（實跑、用）----------
  const p = path.join(tmp, "projR6");
  mk(p, "測試專案", "selftest-r6");
  G(tmp, "init", "-q", "-b", "main", p);
  kh(p, "init");
  const bl = () => kh(p, "baseline", "--tag", "baseline-v1", "--dry-run");
  const IVF = "doc/data/specs/開工訪談.md";
  const ivMsg = (r) => r.all.split("\n").find((l) => /開工訪談還有待確認的項目|找不到開工訪談紀錄/.test(l)) || "";
  const keep = read(p, IVF);
  const run7 = (text) => (write(p, IVF, text), bl());
  const id = (r) => (/記了 (CONV-\d+)/.exec(r.out) || [])[1] || "CONV-?";
  const PH = "\n## 待確認的項目（給使用者確認規劃時要全部列出來）\n\n| 題號或項目 | 現在先用的值 | 為什麼還沒確認 | 收掉了沒（已確認：「他的原字」（CONV-NNN）） |\n|---|---|---|---|\n";
  {
    const c3 = id(kh(p, "log-prompt", "同一個倉庫就好", "--question", "doc/ 要跟程式放同一個倉庫嗎？"));
    const c16 = id(kh(p, "log-prompt", "不知道，先不用分", "--question", "有哪幾級模型？"));
    const one = (said, what) => {
      const x = run7(fullInterview(p, { 3: { q: "doc/ 放哪", said } }));
      T(`實跑擋（kh baseline --dry-run 前提 7）：${what}（${said}）`, !x.ok && ivMsg(x).includes("第 3 題（doc/ 放哪；寫了已確認，但「使用者原話」對不到對話紀錄：") && ivMsg(x).includes("不是同一句"), ivMsg(x) || x.all.slice(0, 900));
    };
    one(`「好」（${c3}）`, "一個字");
    one(`「倉庫」（${c3}）`, "切一段");
    const good = run7(fullInterview(p, { 3: { q: "doc/ 放哪", said: `「同一個倉庫就好」（${c3}）` } }));
    T("實跑放行：整句照抄那一筆 → 前提 7 不報開工訪談", !/開工訪談還有待確認|找不到開工訪談紀錄/.test(good.all), ivMsg(good) || "（沒有開工訪談的訊息）");
    // 「待確認的項目」那一節的「收掉了沒」改成「已確認：「他的原字」（CONV-NNN）」
    const pend = (cell) => run7(fullInterview(p, {}, `${PH}| 預設-1 | work | 還沒問 | ${cell} |\n`));
    for (const [cell, what] of [
      [`已確認，${c16}`, "舊寫法：只寫編號沒有原話（已確認，CONV-NNN）"],
      [`已確認（${c16}）`, "舊寫法：只寫編號沒有原話（已確認（CONV-NNN））"],
      ["已確認", "只寫已確認"],
      [`已確認：「不知道」（${c16}）`, "「」裡只抄一部分"],
      [`已確認：「照你建議」（${c16}）`, "「」裡的字不是那一筆說的"],
      ["已確認：「不知道，先不用分」（CONV-999）", "編號找不到"],
      ["已確認：「不知道，先不用分」（CONV-NNN）", "還是範本的 CONV-NNN"],
    ]) {
      const x = pend(cell);
      T(`擋（待確認的項目）：${what}（${cell}）`, !x.ok && ivMsg(x).includes("待確認的項目那一節還沒收掉"), ivMsg(x) || x.all.slice(0, 900));
    }
    for (const [cell, what] of [
      [`已確認：「不知道，先不用分」（${c16}）`, "新寫法、全形冒號和括號"],
      [`已確認:「不知道,先不用分」(${c16})`, "新寫法、半形冒號和括號"],
    ]) {
      const x = pend(cell);
      T(`放行（待確認的項目）：${what}`, !/開工訪談還有待確認|待確認的項目那一節還沒收掉/.test(x.all), ivMsg(x) || "（沒有開工訪談的訊息）");
    }
    write(p, IVF, keep);
  }

  // ---------- 節不能重複、處理欄、看過的地方（函式）----------
  {
    const proj = path.join(tmp, "projR6seen");
    for (const f of ["PROGRAM_SPEC.md", "docs/features/001-x/spec.md", "doc/data/specs/完成路線.md", "node_modules/pkg/hidden.md", ".git/HEAD.md"]) write(proj, f, "# x\n");
    const exists7 = projectPlaceExists(proj);
    const Q = ({ list = "| Q-1 | 第 3 章 | 數字從哪來？ | 只寫了一次 | 低 | 已解決 |", extra = "", reply = "", end = "" } = {}) => `# 質問紀錄\n\n## 質問清單\n\n| 編號 | 針對哪一段 | 問題 | 為什麼問（看到的依據） | 嚴重度 | 狀態 |\n|---|---|---|---|---|---|\n${list}\n${extra}\n## 涵蓋的面向\n\n| 面向 | 問了哪幾題 / 不問的原因 |\n|---|---|\n${QUESTION_ASPECTS.map((a) => `| ${a} | Q-1 |`).join("\n")}\n\n## 規劃師的回覆和改了哪裡\n\n| 編號 | 回覆 | 處理 | 改了哪個檔的哪一段 |\n|---|---|---|---|\n${reply}\n\n## 還沒解決的\n\n### 第 1 輪\n\n沒有。\n\n## 結論\n\n### 第 1 輪\n\n結論：通過\n依據：看過\n質問的方式：另一個窗口\n${end}`;
    const qc = (text) => checkQuestioning(text, { result: "pass", independence: "window", round: 1, approvalExists: () => true, placeExists: exists7 });
    const base = qc(Q());
    T("前置：一節一個、照範本寫 → 沒有問題", !base.length, base.join("\n"));
    const dupList = qc(Q({ extra: "\n## 質問清單\n\n| 編號 | 針對哪一段 | 問題 | 為什麼問（看到的依據） | 嚴重度 | 狀態 |\n|---|---|---|---|---|---|\n| Q-4 | a | 誰用？ | b | 高 | 未回覆 |\n" }));
    T("擋：第二個「## 質問清單」節，裡面一題「高」未回覆，交 pass → 擋（「## 質問清單」這一節出現了 2 次）", dupList.some((m) => m.includes("「## 質問清單」這一節出現了 2 次")), dupList.join("\n"));
    for (const name of ["涵蓋的面向", "規劃師的回覆和改了哪裡", "還沒解決的", "結論"]) {
      const x = qc(Q({ end: `\n## ${name}\n\n另外寫的一段\n` }));
      T(`擋：「## ${name}」出現兩次`, x.some((m) => m.includes(`「## ${name}」這一節出現了 2 次`)), x.join("\n"));
    }
    const sub3 = qc(Q({ extra: "\n### 第 2 輪補的\n\n說明\n" }));
    T("放行（差一點的）：同一節裡加「###」小標題寫說明（不是同名的二級節）→ 不報節重複", !sub3.some((m) => m.includes("這一節出現了")), sub3.join("\n"));
    const rp = (act) => qc(Q({ reply: `| Q-1 | 回覆 | ${act} | PROGRAM_SPEC.md 第 3 章 |` }));
    for (const act of ["改不了", "改？", "補說明（其實沒寫在哪）", "等使用者回答再說", "之後再處理吧，不一定", "之後再處理不了", "不改", "不改：", "亂寫", "改了"]) {
      const x = rp(act);
      T(`擋：「處理」寫「${act}」`, x.some((m) => m.includes("規劃師回覆的「處理」只能是")), x.join("\n"));
    }
    for (const act of ["改", "補說明", "等使用者", "之後再處理", "不改：這個專案沒有那種情況", "不改:半形冒號也收"]) {
      const x = rp(act);
      T(`放行：「處理」寫「${act}」`, !x.some((m) => m.includes("「處理」")), x.join("\n"));
    }
    const none = (seen) => qc(Q({ list: `| 沒有題 | 整份規劃 |  | ${seen} |  |  |` }));
    const NOT_FOUND = /寫的 .+ 在專案裡都找不到/;
    const NO_SEEN = /那一格沒寫看過哪些地方/;
    for (const [seen, re] of [
      ["全部/全部", NOT_FOUND],
      ["是/否都看過", NOT_FOUND],
      ["看過了 e.g. 全部", NOT_FOUND],
      ["看過 a.b", NOT_FOUND],
      ["看過 1/2", NOT_FOUND],
      ["看過 Node.js 的說明", NOT_FOUND],
      ["看過 www.example.com", NOT_FOUND],
      ["看過了 ftp://x/y", NO_SEEN],
      ["看過了 http:/a/b", NOT_FOUND],
      ["看過 docs/features/002-list/spec.md", NOT_FOUND],
      ["看過 ../PROGRAM_SPEC.md", NOT_FOUND],
      ["看過 hidden.md", NOT_FOUND],
      ["看過 HEAD.md", NOT_FOUND],
      ["看過了", NO_SEEN],
      ["看過 PROGRAM_SPEC.md第3章", NO_SEEN],
    ]) {
      const x = none(seen);
      T(`擋：「沒有題」看過哪些地方寫「${seen}」`, x.some((m) => re.test(m)), x.join("\n"));
    }
    for (const seen of ["看過 PROGRAM_SPEC.md 第 3 章", "看過 docs/features/001-x/ 三個檔", "看過 `docs/features/001-x/spec.md:12`", "看過 ./docs/features/001-x/spec.md#AC-1", "看過 完成路線.md（只寫檔名，專案裡有同名的檔）", "看過 www.example.com 和 PROGRAM_SPEC.md。"]) {
      const x = none(seen);
      T(`放行：「${seen}」`, !x.length, x.join("\n"));
    }
    const nofn = checkQuestioning(Q({ list: "| 沒有題 | 整份規劃 |  | 看過 PROGRAM_SPEC.md 第 3 章 |  |  |" }), { result: "pass", independence: "window", round: 1, approvalExists: () => true });
    T("沒給 placeExists 時一律當成找不到（比較嚴的那一邊）", nofn.some((m) => NOT_FOUND.test(m)), nofn.join("\n"));
  }

  // ---------- 待澄清標記的正規化 ----------
  {
    const doc = (line) => `# 規格\n\n${line}\n`;
    for (const [what, line] of [
      ["<b> 包住後面那個字", "NEEDS <b>CLARIFICATION</b>: 誰用？"],
      ["<span> 包住", "NEEDS <span>CLARIFICATION</span>"],
      ["兩個字各自用 <strong> 包住", "<strong>NEEDS</strong> <strong>CLARIFICATION</strong>"],
      ["<br> 隔開", "NEEDS<br>CLARIFICATION"],
      ["<span class=…> 帶屬性", "NEEDS <span class=\"x\">CLARIFICATION</span>"],
      ["十六進位實體 &#xA0;", "NEEDS&#xA0;CLARIFICATION"],
      ["十六進位實體大寫 &#XA0;", "NEEDS&#XA0;CLARIFICATION"],
      ["具名實體 &thinsp;", "NEEDS&thinsp;CLARIFICATION"],
      ["十進位實體 &#8201;", "NEEDS&#8201;CLARIFICATION"],
      ["數字實體寫字母 &#78;EEDS", "&#78;EEDS CLARIFICATION"],
      ["組合底線 N + U+0332", `N${String.fromCharCode(0x332)}EEDS CLARIFICATION`],
      ["變音符號 E + U+0301", `NE${String.fromCharCode(0x301)}EDS CLARIFICATION`],
      ["寫在標籤裡面 <x NEEDS CLARIFICATION>（拿掉標籤那一種找不到，不拿掉的那一種找得到）", "<x NEEDS CLARIFICATION>"],
      ["沒有變鬆：&#32;（原本就擋）", "NEEDS&#32;CLARIFICATION"],
      ["沒有變鬆：U+00A0（原本就擋）", `NEEDS${String.fromCharCode(0xa0)}CLARIFICATION`],
    ])
      T(`擋：${what}`, hasClarifyMark(doc(line)), JSON.stringify(clarifyMarks(doc(line))));
    T("放行：寫「沒有待澄清的標記」、一般的 HTML（<b>重點</b>）", !hasClarifyMark(doc("沒有待澄清的標記")) && !hasClarifyMark(doc("<b>重點</b>&amp;<br>說明")));
    const ms = clarifyMarks("# x\n<span\nclass=\"a\">說明</span>\n第四行 NEEDS&#10;CLARIFICATION\n第五行沒事\n");
    T("行號照原文：標籤跨行、&#10; 換成空白不多算一行 → 在第 4 行，印原文那一行，只算一處", ms.length === 1 && ms[0].line === 4 && ms[0].text === "第四行 NEEDS&#10;CLARIFICATION", JSON.stringify(ms));
    const two = clarifyMarks("a\nNEEDS <b>CLARIFICATION</b> 和 NEEDS CLARIFICATION\n");
    T("同一行兩處：兩種正規化取找到比較多的那一種，不重複算", two.length === 2 && two.every((m) => m.line === 2), JSON.stringify(two));
  }

  // ---------- kh check C02 查 spec.md、plan.md、tasks.md ----------
  {
    feature(p, "009-c02");
    const c0 = kh(p, "check");
    for (const f of ["plan.md", "tasks.md"]) {
      edit(p, `docs/features/009-c02/${f}`, (t) => t + "\n[NEEDS CLARIFICATION: 誰用？]\n");
      const c = kh(p, "check");
      T(`擋：只有 ${f} 有待澄清標記、spec.md 乾淨 → ✖ C02，列出 ${f} 那一行`, /✖ C02 /.test(c.out) && c.out.includes(`docs/features/009-c02/${f} 第`), c.out.split("\n").filter((l) => /C02|009-c02/.test(l)).join("\n"));
      edit(p, `docs/features/009-c02/${f}`, (t) => t.replace("\n[NEEDS CLARIFICATION: 誰用？]\n", "\n沒有待澄清的標記。\n"));
    }
    const c1 = kh(p, "check");
    T("放行：三個檔都沒有那個英文詞（寫「沒有待澄清的標記」）→ ✓ C02，數的是三種檔", /✓ C02 [^\n]*spec\.md、plan\.md、tasks\.md/.test(c0.out) && /✓ C02 /.test(c1.out), c1.out.split("\n").filter((l) => /C02/.test(l)).join("\n"));
  }

  // ---------- kh todo set --as answered 跟 todo done 同一條 ----------
  {
    const tj = () => JSON.parse(read(p, "doc/data/todo/todo.json"));
    const lastId = () => tj().items[tj().items.length - 1].id;
    const recs = (tid) => tj().items.find((t) => t.id === tid).dispatches || [];
    const st = (tid) => tj().items.find((t) => t.id === tid).status;
    kh(p, "todo", "add", "--text", "幫我查兩件事", "--window", "control");
    const tA = lastId();
    kh(p, "dispatch", "--task", "查第一件", "--to", "planner", "--todo", tA, "--window", "control");
    kh(p, "dispatch", "--task", "查第二件", "--to", "planner", "--todo", tA, "--window", "control");
    const [D1, D2] = recs(tA).map((d) => d.id);
    const a = kh(p, "todo", "set", tA, "--as", "answered", "--note", "直接答了", "--window", "control");
    T("擋：兩筆派工都開著（都派給同一個窗口）時 --as answered → 擋，列出兩筆、請逐筆 --received；交辦沒變成已回答、兩筆照舊開著", !a.ok && a.all.includes(`還開著的派工紀錄有 2 筆`) && a.all.includes("不能改成已回答時一起關掉") && a.all.includes(`kh dispatch --received ${D1}`) && st(tA) !== "已回答" && recs(tA).every((d) => d.status === "open"), a.all);
    kh(p, "dispatch", "--task", "查第三件（另一個窗口）", "--to", "product-manager", "--todo", tA, "--window", "control");
    kh(p, "dispatch", "--received", D1, "--from", "planner", "--window", "control");
    kh(p, "dispatch", "--received", D2, "--from", "planner", "--window", "control");
    const b = kh(p, "todo", "set", tA, "--as", "answered", "--note", "直接答了", "--window", "control");
    T("擋：只剩一筆開著、但這筆交辦派給不只一個窗口 → --as answered 擋（跟 todo done 同一條）", !b.ok && b.all.includes("派給不只一個窗口") && st(tA) !== "已回答", b.all);
    kh(p, "todo", "add", "--text", "幫我看一件", "--window", "control");
    const tB = lastId();
    kh(p, "dispatch", "--task", "看一件", "--to", "planner", "--todo", tB, "--window", "control");
    const c = kh(p, "todo", "set", tB, "--as", "answered", "--note", "直接答了", "--window", "control");
    T("放行：只剩一筆、只派給一個窗口 → --as answered 照舊一起關，印出關了哪一筆", c.ok && st(tB) === "已回答" && recs(tB).every((d) => d.status === "closed") && c.all.includes("還開著的派工紀錄一起關掉："), c.all);
    kh(p, "todo", "add", "--text", "幫我答一題", "--window", "control");
    const tC = lastId();
    const d = kh(p, "todo", "set", tC, "--as", "answered", "--window", "control");
    T("放行：沒有派工紀錄 → --as answered 照舊", d.ok && st(tC) === "已回答", d.all);
  }

  // ---------- 訊息 ----------
  {
    const x = run7(fullInterview(p, { 3: { q: "doc/ 放哪", st: "待確認", said: "（還沒回答）" } }));
    const fix = (x.all.split("前提 7")[1] || "").split("前提 8")[0];
    T("前提 7 開工訪談那一段的修法：先 kh log-prompt、「使用者原話」照紀錄整句抄加 CONV 編號；不再是「把他的原話填進」", !x.ok && /kh log-prompt 記進 docs\/CONVERSATION_LOG\.md/.test(fix) && fix.includes("「」裡照那一筆記下來的字整句抄") && fix.includes("已確認：「他的原字」（CONV-NNN）") && !fix.includes("把他的原話填進"), fix.slice(0, 1500));
    write(p, IVF, keep);
    const s = kh(p, "review", "start", "plan", "--kind", "plan", "--window", "product-manager");
    T("kh review start plan 印的下一步提到兩個附件要一起交、做法在驗證包 10 §18", s.ok && s.all.includes("兩個附件（規則對照-第N輪.md、人工檢查走查-第N輪.md）") && s.all.includes("10-開工前質問.md §18"), s.all);
    kh(p, "todo", "add", "--text", "第一件", "--window", "control");
    const tj = () => JSON.parse(read(p, "doc/data/todo/todo.json"));
    const t1 = tj().items[tj().items.length - 1].id;
    kh(p, "dispatch", "--task", "做第一件", "--to", "planner", "--todo", t1, "--window", "control");
    const dOld = tj().items.find((t) => t.id === t1).dispatches[0].id;
    kh(p, "todo", "add", "--text", "第二件", "--window", "control");
    const t2 = tj().items[tj().items.length - 1].id;
    const r = kh(p, "dispatch", "--task", "做第二件", "--to", "planner", "--todo", t2, "--replaces", dOld, "--window", "control");
    T("--replaces 指到別的交辦的派工：訊息「是交辦 T-NNNN 的」編號和中文之間有一個空白", !r.ok && r.all.includes(`${dOld} 是交辦 ${t1} 的`), r.all);
  }

  // ---------- 提前做的確認發布版那一輪（--release-candidate：審的是發布候選）實跑 ----------
  {
    const q = path.join(tmp, "projCand");
    mk(q, "發布候選質問測試", "selftest-cand");
    G(tmp, "init", "-q", "-b", "main", q);
    kh(q, "init");
    const PD = "doc/data/reviews/plan/PLAN-001";
    const RULE = (n) => `${PD}/規則對照-第${n}輪.md`;
    const WALK = (n) => `${PD}/人工檢查走查-第${n}輪.md`;
    const ruleOk = (tag) => `# 規則對照（${tag}）\n\n${RHEAD}| FR-001（CONV-001） | PROGRAM_SPEC.md | 12 | 新增筆記（${tag}） | 一樣 |\n`;
    const walkOk = (tag) => `# 人工檢查走查（${tag}）\n\n## WO-0001\n\n${WHEAD}| 1. 打開清單（${tag}） | 回陣列 | FR-001（第 12 行） | AC-1（第 3 行） | 過 |\n`;
    const draftOnly = (tag) => `# 人工檢查走查（${tag}）\n\n${D}\n`;
    const rounds = () => (has(q, `${PD}/review.json`) ? JSON.parse(read(q, `${PD}/review.json`)).filter((x) => x.phase === "review-plan") : []);
    const DRAFT = "doc/data/specs/PROGRAM_SPEC.draft.md";
    const NEXT = "doc/data/specs/PROGRAM_SPEC.next.md";
    const base = () => kh(q, "baseline", "--tag", "baseline-v1", "--said", "可以,定位", "--dry-run");
    const p7 = (r) => (r.all.split("前提 7")[1] || "").split("\n  前提 ")[0];
    const sub = (...x) => kh(q, "review", "submit", "plan", "--kind", "plan", "--result", "pass", "--independence", "window", "--window", "product-manager", ...x);
    write(q, DRAFT, GOOD_DRAFT);
    kh(q, "review", "start", "plan", "--kind", "plan", "--window", "product-manager");
    fillQuestion(q, `${PD}/質問紀錄.md`);
    write(q, RULE(1), ruleOk("第 1 輪"));
    write(q, WALK(1), draftOnly("第 1 輪"));
    const u1 = sub("--release-candidate");
    const u2 = sub("--release-candidate", "yes", "--spec-file", DRAFT);
    const u4 = kh(q, "review", "start", "plan", "--kind", "plan", "--release-candidate", "--window", "product-manager");
    const u3 = kh(q, "review", "submit", "WO-0001", "--kind", "order", "--result", "pass", "--independence", "window", "--release-candidate", "--window", "product-manager");
    T(
      "發布候選：--release-candidate 沒跟 --spec-file 一起用、後面接了值、用在工單質問、用在 review start → 用法錯誤（結束代碼 2），沒有記任何一輪",
      u1.code === 2 && /--release-candidate 要跟 --spec-file 一起用/.test(u1.all) && u2.code === 2 && /--release-candidate 後面不接值/.test(u2.all) && u3.code === 2 && u4.code === 2 && /start 不用帶/.test(u4.all) && rounds().length === 0,
      u1.all + u2.all + u3.all,
    );
    // 第 1 輪：一般的草稿輪（沒帶 --release-candidate），只寫「只審規格草稿」那一句 → 交得出去
    const d1 = sub("--spec-file", DRAFT);
    // 之後發布的內容剛好跟那一輪審的一樣（沒有 Python 那條路：草稿原樣複製到根目錄）→ 前提 7 照舊擋（那一輪不是提前做的確認發布版那一輪）
    const lite = khe(q, { KICKOFF_PYTHON: "none" }, "spec", "verify", "--lite", "--said", "這台沒有 Python,先用精簡驗證");
    const b1 = base();
    T(
      "發布候選（沒有變鬆）：沒帶 --release-candidate 的草稿輪通過，之後發布的內容剛好跟它一字不差 → 版本定位前提 7 照舊擋「審的不是根目錄發布的那一份…再交一輪確認發布版」（紀錄沒有 releaseCandidate）",
      d1.ok && lite.ok && read(q, "PROGRAM_SPEC.md") === read(q, DRAFT) && rounds().length === 1 && rounds()[0].releaseCandidate === undefined && rounds()[0].matchesPublished === false && !b1.ok && /最後一輪[(（]第 1 輪[)）]審的不是根目錄發布的那一份/.test(p7(b1)) && /再交一輪確認發布版/.test(p7(b1)),
      d1.all + lite.all + p7(b1),
    );
    // 第 2 輪：提前做的確認發布版那一輪，審的是下一版的發布候選（跟根目錄現在那一份不一樣）
    write(q, NEXT, `${GOOD_DRAFT}\n（下一版的發布候選）\n`);
    addRound(q, `${PD}/質問紀錄.md`, 2);
    write(q, RULE(2), ruleOk("第 2 輪"));
    write(q, WALK(2), draftOnly("第 2 輪"));
    const c1 = sub("--spec-file", NEXT, "--release-candidate");
    T(
      "發布候選擋：帶 --release-candidate 的那一輪，人工檢查走查只寫「只審規格草稿」那一句 → 擋（要 §18.2 的表，照確認發布版那一輪查），沒有記這一輪",
      !c1.ok && c1.all.includes(`${WALK(2)}（這一輪審的是發布候選（提前做的確認發布版那一輪），不收`) && c1.all.includes("§18.3") && rounds().length === 1,
      c1.all,
    );
    write(q, WALK(2), walkOk("第 2 輪"));
    const c2 = sub("--spec-file", NEXT, "--release-candidate");
    const b2 = base();
    T(
      "發布候選放行：人工檢查走查寫成表 → 交得出去，紀錄有 releaseCandidate: true、matchesPublished 是 false、reviewedHash 是那一份的雜湊，印「這一輪審的是發布候選：規劃師照這一份發布…一字不差…就不用再交一輪確認發布版」；這時根目錄還是別的內容 → 前提 7 擋「發布候選…跟根目錄發布的那一份不一樣（差一個字也算）」",
      c2.ok && rounds().length === 2 && rounds()[1].releaseCandidate === true && rounds()[1].matchesPublished === false && rounds()[1].reviewedFile === NEXT && rounds()[1].reviewedHash === hashFile(abs(q, NEXT)) && /這一輪審的是發布候選：規劃師照這一份發布、kh spec verify 通過之後，發布的那一份跟這一輪審的一字不差[(（]雜湊一樣[)）]，就不用再交一輪確認發布版/.test(c2.all) && /發布候選：之後發布的那一份要跟它一字不差/.test(c2.all) && !b2.ok && /最後一輪[(（]第 2 輪[)）]審的發布候選[(（]doc\/data\/specs\/PROGRAM_SPEC\.next\.md[)）]跟根目錄發布的那一份不一樣[(（]差一個字也算[)）]/.test(p7(b2)) && /再交一輪確認發布版/.test(p7(b2)),
      c2.all + JSON.stringify(rounds()[1] || {}) + p7(b2),
    );
    // 發布：根目錄換成跟那一輪審的一字不差 → 前提 7 的開工前質問那一段不再報
    write(q, "PROGRAM_SPEC.md", read(q, NEXT));
    const b3 = base();
    write(q, "PROGRAM_SPEC.md", `${read(q, NEXT)} `);
    const b4 = base();
    fs.rmSync(abs(q, "PROGRAM_SPEC.md"));
    const b5 = base();
    write(q, "PROGRAM_SPEC.md", read(q, NEXT));
    const keepWalk = read(q, WALK(2));
    write(q, WALK(2), `${keepWalk}\n補一行\n`);
    const b6 = base();
    write(q, WALK(2), keepWalk);
    T(
      "發布候選：發布的那一份跟那一輪審的一字不差 → 前提 7 不再報「發布候選」「審的不是根目錄發布的那一份」「舊版的規格」；多一個空白 → 擋（差一個字也算、照舊再交一輪確認發布版）；根目錄沒有規格 → 擋（照那一份發布）；雜湊一樣但那一輪的附件交了之後被改過 → 照樣擋「在質問通過之後被改過」",
      !/發布候選|審的不是根目錄發布的那一份|通過的是舊版的規格|在質問通過之後被改過/.test(p7(b3)) && /審的發布候選[^\n]*跟根目錄發布的那一份不一樣[(（]差一個字也算[)）]/.test(p7(b4)) && /審的是發布候選[^\n]*根目錄還沒有 PROGRAM_SPEC\.md：規劃師照那一份發布[(（]內容一字不差[)）]/.test(p7(b5)) && /人工檢查走查-第2輪\.md 在質問通過之後被改過/.test(p7(b6)),
      p7(b3) + "\n---\n" + p7(b4) + "\n---\n" + p7(b5) + "\n---\n" + p7(b6),
    );
    // 審的檔剛好就是根目錄那一份（matchesPublished 是 true）又帶了 --release-candidate：照一般的確認發布版那一輪記，之後規格改了照舊擋
    addRound(q, `${PD}/質問紀錄.md`, 3);
    write(q, RULE(3), ruleOk("第 3 輪"));
    write(q, WALK(3), walkOk("第 3 輪"));
    const c3 = sub("--spec-file", NEXT, "--release-candidate");
    const b7 = base();
    write(q, "PROGRAM_SPEC.md", `${read(q, NEXT)}\n之後又改了\n`);
    const b8 = base();
    T(
      "發布候選：審的那一份已經跟根目錄一樣（matchesPublished 是 true）時帶了也收；之後根目錄的規格又改了 → 前提 7 擋",
      c3.ok && rounds().length === 3 && rounds()[2].matchesPublished === true && !/發布候選|審的不是根目錄發布的那一份|通過的是舊版的規格/.test(p7(b7)) && /發布候選[^\n]*不一樣|通過的是舊版的規格/.test(p7(b8)),
      c3.all + p7(b7) + "\n---\n" + p7(b8),
    );
    // ---------- 小的三項（同一個假專案）：超過 240 個字的原話、路徑排除不分大小寫、舊的狀態名 ----------
    {
      const long = "長".repeat(300);
      const lp = kh(q, "log-prompt", long, "--window", "control");
      const log = read(q, "docs/CONVERSATION_LOG.md");
      const lp2 = kh(q, "log-prompt", "短的一句", "--window", "control");
      T(
        "log-prompt：超過 240 個字 → 「> 」那一行照舊是前 237 個字加「...」，底下多一行完整的原話，訊息講完整的在底下那一行；沒超過的不多記那一行",
        lp.ok && log.includes(`> ${"長".repeat(237)}...\n`) && log.includes(`- 完整的原話（上面那一行只記了前 237 個字）：${long}\n`) && /完整的原話記在它底下那一行/.test(lp.all) && lp2.ok && !(read(q, "docs/CONVERSATION_LOG.md").split("短的一句")[1] || "").includes("完整的原話"),
        lp.all + lp2.all,
      );
      write(q, "Node_Modules/onlyhere9.md", "x");
      write(q, ".GIT2/x.md", "x");
      const pe = projectPlaceExists(q);
      T("「沒有題」看過哪些地方：.git、node_modules 不分大小寫都不算（.GIT/config、Node_Modules/x、只寫檔名而那個檔只在 Node_Modules 裡）；一般的檔照樣找得到", !pe(".GIT/config") && !pe(".git/config") && !pe("Node_Modules/x") && !pe("onlyhere9.md") && pe("x.md") && pe("AGENTS.md"));
      kh(q, "todo", "add", "--text", "舊資料測試", "--window", "control");
      const TJ = "doc/data/todo/todo.json";
      const tid = JSON.parse(read(q, TJ)).items.slice(-1)[0].id;
      const ts = kh(q, "todo", "set", tid, "--as", "task", "--to", "planner", "--window", "control");
      const NEWL = "已派工（不需工單）";
      const OLDL = "已派工(不需工單)";
      const had = read(q, TJ).includes(NEWL);
      write(q, TJ, read(q, TJ).split(NEWL).join(OLDL));
      const tl = kh(q, "todo", "list");
      const ts2 = kh(q, "todo", "set", tid, "--as", "answered", "--window", "control");
      T(
        "交辦的狀態名是全形括號「已派工（不需工單）」；舊資料裡半形括號的照樣讀得懂（列表印全形、之後存回去的也是全形）",
        ts.ok && had && tl.ok && tl.out.includes(`[${NEWL}]`) && !tl.out.includes(OLDL) && ts2.ok && !read(q, TJ).includes(OLDL),
        ts.all + tl.all + ts2.all,
      );
    }
  }

  // ---------- 實跑 kh review submit ----------
  {
    const q = path.join(tmp, "projR6plan");
    mk(q, "質問測試", "selftest-r6p");
    G(tmp, "init", "-q", "-b", "main", q);
    kh(q, "init");
    const PD = (n) => `doc/data/reviews/plan/PLAN-00${n}`;
    const RULE = (d, n) => `${d}/規則對照-第${n}輪.md`;
    const WALK = (d, n) => `${d}/人工檢查走查-第${n}輪.md`;
    const ruleOk = (tag) => `# 規則對照（${tag}）\n\n${RHEAD}| FR-001（CONV-001） | PROGRAM_SPEC.md | 12 | 新增筆記（${tag}） | 一樣 |\n`;
    const walkOk = (tag) => `# 人工檢查走查（${tag}）\n\n## WO-0001\n\n${WHEAD}| 1. 打開清單（${tag}） | 回陣列 | FR-001（第 12 行） | AC-1（第 3 行） | 過 |\n`;
    const draftOnly = (tag) => `# 人工檢查走查（${tag}）\n\n${D}\n`;
    const rounds = (n) => (has(q, `${PD(n)}/review.json`) ? JSON.parse(read(q, `${PD(n)}/review.json`)).filter((x) => x.phase === "review-plan") : []);
    write(q, "doc/data/specs/PROGRAM_SPEC.draft.md", GOOD_DRAFT);
    const sv = khe(q, { KICKOFF_PYTHON: "none" }, "spec", "verify", "--lite", "--said", "這台沒有 Python,先用精簡驗證");
    kh(q, "loop", "decide", "--scope", "project", "--a", "no", "--b", "no", "--c", "no", "--result", "none", "--note", "只有一次性的小功能");
    // 審草稿那一輪的候選：內容跟根目錄那一份不一樣（matchesPublished 會是 false）
    write(q, "doc/data/specs/PROGRAM_SPEC.next.md", `${GOOD_DRAFT}\n（下一版的候選）\n`);
    const st = kh(q, "review", "start", "plan", "--kind", "plan", "--window", "product-manager");
    T("前置：規格發布、迴圈判定、開工前質問的紀錄產生", sv.ok && st.ok, sv.all + st.all);
    fillQuestion(q, `${PD(1)}/質問紀錄.md`, { verdict: "要修改", severity: "高", status: "未回覆" });
    const sub = (...x) => kh(q, "review", "submit", "plan", "--kind", "plan", "--result", "changes", "--independence", "window", "--window", "product-manager", ...x);
    write(q, RULE(PD(1), 1), ruleOk("PLAN-001 第 1 輪"));
    write(q, WALK(PD(1), 1), draftOnly("PLAN-001 第 1 輪"));
    const a = sub();
    T("擋：沒帶 --spec-file（審的就是根目錄發布的那一份）、人工檢查走查只寫那一句 → 擋，沒有記這一輪", !a.ok && a.all.includes(`${WALK(PD(1), 1)}（這一輪審的就是根目錄發布的那一份（確認發布版那一輪），不收`) && a.all.includes("§18.3") && rounds(1).length === 0, a.all);
    const a2 = sub("--spec-file", "doc/data/specs/PROGRAM_SPEC.draft.md");
    T("擋（差一點的）：--spec-file 指的檔內容跟根目錄那一份一樣（matchesPublished 是 true）→ 一樣擋", !a2.ok && a2.all.includes("確認發布版那一輪") && rounds(1).length === 0, a2.all);
    const b = sub("--spec-file", "doc/data/specs/PROGRAM_SPEC.next.md");
    T("放行：--spec-file 指的是跟根目錄不一樣的草稿（審規格草稿那一輪）、那一句自己一行 → 交得出去", b.ok && rounds(1).length === 1 && rounds(1)[0].matchesPublished === false, b.all);
    // 作廢重審另開 PLAN-002，把 PLAN-001 交過的附件原樣抄過去 → 擋
    const nw = kh(q, "review", "start", "plan", "--kind", "plan", "--new", "--reason", "PLAN-001 第 1 輪的附件還原不了", "--window", "product-manager");
    fillQuestion(q, `${PD(2)}/質問紀錄.md`, { verdict: "要修改", severity: "高", status: "未回覆" });
    write(q, RULE(PD(2), 1), read(q, RULE(PD(1), 1)));
    write(q, WALK(PD(2), 1), read(q, WALK(PD(1), 1)));
    const c = sub("--spec-file", "doc/data/specs/PROGRAM_SPEC.next.md");
    T("擋：作廢重審開的 PLAN-002 第 1 輪原樣抄 PLAN-001 的兩個附件 → 兩個都擋「跟 PLAN-001 第 1 輪交過的 … 一模一樣」，沒有記這一輪", nw.ok && !c.ok && c.all.includes(`${RULE(PD(2), 1)}（跟 PLAN-001 第 1 輪交過的 ${RULE(PD(1), 1)} 一模一樣`) && c.all.includes(`${WALK(PD(2), 1)}（跟 PLAN-001 第 1 輪交過的`) && c.all.includes("不能拿整個專案交過的附件") && rounds(2).length === 0, c.all);
    write(q, RULE(PD(2), 1), ruleOk("PLAN-002 第 1 輪"));
    const c2 = sub("--spec-file", "doc/data/specs/PROGRAM_SPEC.next.md");
    T("擋：只換掉規則對照、人工檢查走查還是抄 PLAN-001 的 → 只擋那一個", !c2.ok && !c2.all.includes(`${RULE(PD(2), 1)}（`) && c2.all.includes(`${WALK(PD(2), 1)}（跟 PLAN-001 第 1 輪交過的`) && rounds(2).length === 0, c2.all);
    write(q, WALK(PD(2), 1), draftOnly("PLAN-002 第 1 輪"));
    const c3 = sub("--spec-file", "doc/data/specs/PROGRAM_SPEC.next.md");
    T("放行：兩個都重做（內容跟交過的都不一樣）→ 交得出去", c3.ok && rounds(2).length === 1, c3.all);
    // 照實：抄上一輪改一個字，指令只比得出一字不差的重複（文件「擋不到的地方」有寫）
    addRound(q, `${PD(2)}/質問紀錄.md`, 2, { verdict: "要修改" });
    write(q, RULE(PD(2), 2), read(q, RULE(PD(2), 1)).replace("第 1 輪", "第 2 輪"));
    write(q, WALK(PD(2), 2), walkOk("PLAN-002 第 2 輪"));
    const m11 = sub();
    T("照實：第 2 輪的規則對照是抄第 1 輪、只改標題 → 交得出去（擋不到，文件寫在擋不到的地方）；人工檢查走查在確認發布版那一輪寫成表", m11.ok && rounds(2).length === 2, m11.all);
    // 工單質問：WO-0002 的附件抄 WO-0001 交過的 → 擋
    const mkWO = (name) => {
      const on = kh(q, "order", "new", "--title", `匯出${name}`, "--feature", `00${name}-r6`, "--spec-refs", "FR-001", "--src", `src/r6${name}/**`, "--tests", `tests/r6${name}/**`, "--window", "planner");
      const WO = (/WO-\d{4}/.exec(on.out) || ["WO-0001"])[0];
      fillOrder(q, WO, { said: "幫我做匯出", ac: "呼叫 exp() 會回陣列", testRow: `| AC-1 | tests/r6${name}/exp.test.js | 會回陣列 | 是陣列 |` });
      feature(q, `00${name}-r6`);
      kh(q, "loop", "decide", "--scope", `00${name}-r6`, "--a", "no", "--b", "no", "--c", "no", "--result", "none", "--note", "一次性的功能", "--window", "planner");
      kh(q, "order", "set", WO, "--status", "proposed", "--window", "planner");
      kh(q, "dispatch", WO, "--to", "product-manager", "--window", "control");
      kh(q, "review", "start", WO, "--kind", "order", "--window", "product-manager");
      fillQuestion(q, `doc/data/reviews/${WO}/質問紀錄.md`, { verdict: "要修改", severity: "高", status: "未回覆" });
      return WO;
    };
    const W1 = mkWO("1");
    const osub = (WO) => kh(q, "review", "submit", WO, "--kind", "order", "--result", "changes", "--independence", "window", "--window", "product-manager");
    write(q, RULE(`doc/data/reviews/${W1}`, 1), ruleOk(`${W1} 第 1 輪`));
    write(q, WALK(`doc/data/reviews/${W1}`, 1), walkOk(`${W1} 第 1 輪`));
    const o1 = osub(W1);
    const W2 = mkWO("2");
    write(q, RULE(`doc/data/reviews/${W2}`, 1), read(q, RULE(`doc/data/reviews/${W1}`, 1)));
    write(q, WALK(`doc/data/reviews/${W2}`, 1), walkOk(`${W2} 第 1 輪`));
    const o2 = osub(W2);
    T(`擋：${W2} 的工單質問抄 ${W1} 交過的規則對照 → 擋「跟 ${W1} 第 1 輪交過的 … 一模一樣」`, o1.ok && !o2.ok && o2.all.includes(`${RULE(`doc/data/reviews/${W2}`, 1)}（跟 ${W1} 第 1 輪交過的`), o1.all + o2.all);
    write(q, RULE(`doc/data/reviews/${W2}`, 1), read(q, RULE(PD(2), 1)));
    const o3 = osub(W2);
    T(`擋：工單質問抄開工前質問交過的附件（PLAN-002 第 1 輪）→ 一樣擋`, !o3.ok && o3.all.includes("跟 PLAN-002 第 1 輪交過的"), o3.all);
    write(q, RULE(`doc/data/reviews/${W2}`, 1), ruleOk(`${W2} 第 1 輪`));
    const o4 = osub(W2);
    T("放行：重做之後 → 交得出去", o4.ok, o4.all);
  }
}

// ======================================================================
// 第 24 段：
// ======================================================================
export async function round6bSelftest(h) {
  const { T, H, kh, khe, G, write, read, edit, has, abs, mk, fullInterview, fillQuestion, fillOrder, feature, addRound, tmp, GOOD_DRAFT } = h;
  H("24. 原話整格的格式、質問紀錄不能拿交過的、有工單之後不收草稿那一句、題目表放錯節、看過的路徑排除 .git、不改的原因、範例列照抄會擋、log-prompt 的提醒");
  const D = ATTACH_DRAFT_ONLY;
  const RHEAD = "| 規則 | 檔 | 行號 | 那一行的原文 | 跟來源一樣嗎 |\n|---|---|---|---|---|\n";
  const WHEAD = "| 步驟 | 做完之後該是什麼 | 規格怎麼說（行號） | feature `spec.md` 怎麼說（行號） | 結果 |\n|---|---|---|---|---|\n";

  // ---------- 原話整格的格式（函式）----------
  {
    const conv = convEntries("# L\n\n### t — CONV-003(c @ p)\n> 同一個倉庫就好\n\n### t — CONV-004(c @ p)\n> 用 main\n");
    const FMT = "「使用者原話」整格只能寫「他的原字」（CONV-NNN）";
    for (const [s, what] of [
      ["他沒回答「同一個倉庫就好」（CONV-003）", "前面寫否定"],
      ["「同一個倉庫就好」（CONV-003）——其實他後來改口說要兩個倉庫", "後面接一句說明"],
      ["「同一個倉庫就好」（CONV-003）。", "後面多一個句號"],
      ["「同一個倉庫就好」「用 main」（CONV-003）", "兩段「」只接一個編號"],
      ["「同一個倉庫就好」（CONV-003、CONV-004）", "一段「」接兩個編號"],
      ["「同一個倉庫就好」（CONV-003）「用 main」（CONV-004）", "兩段之間沒有「、」或空白"],
      ["「同一個倉庫就好」（CONV-003），「用 main」（CONV-004）", "兩段之間用逗號"],
      ["見上：「同一個倉庫就好」（CONV-003）", "前面寫「見上」"],
      ["他沒回答「好」（CONV-003）", "前面寫否定、「」裡只有一個字"],
    ]) {
      const x = saidProblem(s, conv);
      T(`擋：${what}（${s}）`, x.startsWith(FMT), x);
    }
    const sw = saidProblem("「用 main」（CONV-003）、「同一個倉庫就好」（CONV-004）", conv);
    T("擋：兩段都在、但每一段要等於緊接在它後面那一個編號那一筆（換了順序）", sw.includes("不是同一句"), sw);
    for (const [s, what] of [
      ["「同一個倉庫就好」（CONV-003）", "一段"],
      ["  「同一個倉庫就好」（CONV-003）  ", "前後空白"],
      ["「同一個倉庫就好」（CONV-003）、「用 main」（CONV-004）", "兩段用「、」隔開"],
      ["「同一個倉庫就好」（CONV-003） 「用 main」(CONV-004)", "兩段用空白隔開、括號半形"],
      ["「同一個倉庫就好」 （ CONV-003 ）", "「」和括號中間有空白"],
    ])
      T(`放行：${what}`, saidProblem(s, conv) === "", saidProblem(s, conv));
  }

  // ---------- 一個開工階段的假專案（實跑、log-prompt 提醒、範例列）----------
  const p = path.join(tmp, "projR6b");
  mk(p, "測試專案", "selftest-r6b");
  G(tmp, "init", "-q", "-b", "main", p);
  kh(p, "init");
  const IVF = "doc/data/specs/開工訪談.md";
  const keep = read(p, IVF);
  const ivMsg = (r) => r.all.split("\n").find((l) => /開工訪談還有待確認的項目|找不到開工訪談紀錄/.test(l)) || "";
  const run7 = (text) => (write(p, IVF, text), kh(p, "baseline", "--tag", "baseline-v1", "--dry-run"));
  {
    const r = kh(p, "log-prompt", "同一個倉庫就好", "--question", "doc/ 放哪？", "--window", "control");
    const c3 = (/記了 (CONV-\d+)/.exec(r.out) || [])[1];
    T("item 9 放行：一般的一句話（沒有截斷、沒有 Email）→ 不多印提醒", r.ok && !/記下來的跟他說的不一樣/.test(r.all), r.all);
    for (const said of [`他沒回答「同一個倉庫就好」（${c3}）`, `「同一個倉庫就好」（${c3}）——其實他後來改口說要兩個倉庫`]) {
      const x = run7(fullInterview(p, { 3: { q: "doc/ 放哪", said } }));
      T(`實跑擋（kh baseline --dry-run 前提 7）：${said}`, !x.ok && ivMsg(x).includes("第 3 題（doc/ 放哪；寫了已確認，但「使用者原話」對不到對話紀錄：「使用者原話」整格只能寫"), ivMsg(x) || x.all.slice(0, 900));
    }
    const good = run7(fullInterview(p, { 3: { q: "doc/ 放哪", said: `「同一個倉庫就好」（${c3}）、「同一個倉庫就好」（${c3}）` } }));
    T("實跑放行：兩段用「、」隔開、每一段都整句等於那一筆 → 前提 7 不報開工訪談", !/開工訪談還有待確認|找不到開工訪談紀錄/.test(good.all), ivMsg(good) || "（沒有開工訪談的訊息）");
    const PH = "\n## 待確認的項目（給使用者確認規劃時要全部列出來）\n\n| 題號或項目 | 現在先用的值 | 為什麼還沒確認 | 收掉了沒（已確認：「他的原字」（CONV-NNN）） |\n|---|---|---|---|\n";
    for (const cell of [`已確認：「同一個倉庫就好」（${c3}）。`, `備註 已確認：「同一個倉庫就好」（${c3}）`, `已確認：「同一個倉庫就好」（${c3}）、「同一個倉庫就好」（${c3}）`]) {
      const x = run7(fullInterview(p, {}, `${PH}| 預設-1 | work | 還沒問 | ${cell} |\n`));
      T(`擋（「收掉了沒」整格只收一種）：${cell}`, !x.ok && ivMsg(x).includes("待確認的項目那一節還沒收掉"), ivMsg(x) || x.all.slice(0, 900));
    }
    write(p, IVF, keep);
    const lg = kh(p, "log-prompt", "我想要" + "一個可以記筆記也可以搜尋的小工具，".repeat(20), "--window", "control");
    T("item 9 擋（提醒）：超過 240 個字 → 多印一行「記下來的跟他說的不一樣（超過 240 個字…）」、之後引用從那一筆照抄", lg.ok && /記下來的跟他說的不一樣[(（]超過 240 個字/.test(lg.all) && lg.all.includes("照抄"), lg.all);
    const em = kh(p, "log-prompt", "寄到 me@example.com 就好", "--window", "control");
    T("item 9 擋（提醒）：有 Email → 多印一行「Email 遮成「•••@•••」」", em.ok && /Email 遮成/.test(em.all) && em.all.includes("照抄"), em.all);
  }

  // ---------- 題目表放錯節、不改的原因、路徑排除 .git（函式）----------
  {
    const proj = path.join(tmp, "projR6bseen");
    for (const f of ["PROGRAM_SPEC.md", "docs/x.md", ".git/config", "node_modules/pkg/hidden.md", "a/node_modules/b.md"]) write(proj, f, "# x\n");
    const pe = projectPlaceExists(proj);
    T("擋：寫路徑的 .git/config、node_modules/pkg/hidden.md、a/node_modules/b.md 都當成找不到；放行：docs/x.md、PROGRAM_SPEC.md", !pe(".git/config") && !pe("node_modules/pkg/hidden.md") && !pe("a/node_modules/b.md") && pe("docs/x.md") && pe("PROGRAM_SPEC.md"));
    const LIST = "| 編號 | 針對哪一段 | 問題 | 為什麼問（看到的依據） | 嚴重度 | 狀態 |\n|---|---|---|---|---|---|\n";
    const Q = ({ head = "", mid = "", reply = "", end = "" } = {}) => `# 質問紀錄\n${head}\n## 質問清單\n\n${LIST}| Q-1 | 第 3 章 | 數字從哪來？ | 只寫了一次 | 低 | 已解決 |\n${mid}\n## 涵蓋的面向\n\n| 面向 | 問了哪幾題 / 不問的原因 |\n|---|---|\n${QUESTION_ASPECTS.map((a) => `| ${a} | Q-1 |`).join("\n")}\n\n## 規劃師的回覆和改了哪裡\n\n| 編號 | 回覆 | 處理 | 改了哪個檔的哪一段 |\n|---|---|---|---|\n${reply}\n\n## 還沒解決的\n\n### 第 1 輪\n\n沒有。\n\n## 結論\n\n### 第 1 輪\n\n結論：通過\n依據：看過\n質問的方式：另一個窗口\n${end}`;
    const qc = (o) => checkQuestioning(Q(o), { result: "pass", independence: "window", round: 1, approvalExists: () => true, placeExists: pe });
    const HIDE = `${LIST}| Q-4 | a | 誰用？ | b | 高 | 未回覆 |\n`;
    const N4 = "題目只能寫在「## 質問清單」那一節的那一張表裡";
    for (const [what, o] of [
      ["寫在「## 質問清單續」（改了名字的節）", { mid: `\n## 質問清單續\n\n${HIDE}` }],
      ["寫在「## 第 2 輪的質問清單」", { mid: `\n## 第 2 輪的質問清單\n\n${HIDE}` }],
      ["寫在一級標題「# 質問清單」底下", { head: `\n# 質問清單\n\n${HIDE}` }],
      ["寫在「## 涵蓋的面向」那一節裡", { end: "" , mid: "" , reply: "", _cov: true }],
      ["寫在「## 結論」那一節的最後", { end: `\n${HIDE}` }],
    ]) {
      const text = o._cov ? Q().replace("## 規劃師的回覆和改了哪裡", `${HIDE}\n## 規劃師的回覆和改了哪裡`) : Q(o);
      const x = checkQuestioning(text, { result: "pass", independence: "window", round: 1, approvalExists: () => true, placeExists: pe });
      T(`擋：題目表${what}`, x.some((m) => m.includes(N4)), x.join("\n"));
    }
    const ok4 = qc();
    T("放行：題目表只在「## 質問清單」那一節", !ok4.length, ok4.join("\n"));
    for (const act of ["不改：-", "不改：—", "不改：", "不改: — ", "不改：。", "不改:-"]) {
      const x = qc({ reply: `| Q-1 | 回覆 | ${act} | PROGRAM_SPEC.md |` });
      T(`擋：「處理」寫「${act}」（原因空的、只有符號）`, x.some((m) => m.includes("規劃師回覆的「處理」只能是")), x.join("\n"));
    }
    for (const act of ["不改：這個專案沒有那種情況", "不改:1", "不改： 已經有了"]) {
      const x = qc({ reply: `| Q-1 | 回覆 | ${act} | PROGRAM_SPEC.md |` });
      T(`放行：「處理」寫「${act}」`, !x.some((m) => m.includes("「處理」")), x.join("\n"));
    }
    // 第 8 項：「沒有題」範例列照抄不改會擋（產品經理 SKILL §4.2、驗證包 10 §16 那一列）
    for (const rel of ["doc/skills/product-manager/SKILL.md", "doc/skills/product-manager/驗證包/10-開工前質問.md"]) {
      if (!has(p, rel)) continue;
      const row = read(p, rel).split("\n").find((l) => l.startsWith("| 沒有題 | 整份規劃 |"));
      const x = row ? checkQuestioning(Q().replace(/\| Q-1 \| 第 3 章 \|[^\n]*/, row), { result: "pass", independence: "window", round: 1, approvalExists: () => true, placeExists: projectPlaceExists(p) }) : ["找不到範例列"];
      T(`第 8 項 擋：「沒有題」範例列（${rel}）照抄不改 → 看過哪些地方算沒寫`, !!row && x.some((m) => /那一格沒寫看過哪些地方/.test(m)), x.join("\n"));
    }
    const ag = has(p, "AGENTS.md") ? read(p, "AGENTS.md") : "";
    T("AGENTS.md 擋不到的地方有「對話紀錄那一筆是不是在回答這一題，指令看不出來」「縮排四格、或包在引用裡的程式碼區塊的表，指令當成一般的表」「抄舊的質問紀錄改幾個字，指令看不出來」", ["對話紀錄那一筆是不是在回答這一題，指令看不出來", "縮排四格、或包在引用裡的程式碼區塊的表，指令當成一般的表", "抄舊的質問紀錄改幾個字，指令看不出來"].every((s) => ag.includes(s)));
  }

  // ---------- 實跑 kh review submit ----------
  {
    const q = path.join(tmp, "projR6bplan");
    mk(q, "質問測試", "selftest-r6bp");
    G(tmp, "init", "-q", "-b", "main", q);
    kh(q, "init");
    const PD = (n) => `doc/data/reviews/plan/PLAN-00${n}`;
    const RULE = (d, n) => `${d}/規則對照-第${n}輪.md`;
    const WALK = (d, n) => `${d}/人工檢查走查-第${n}輪.md`;
    const ruleOk = (tag) => `# 規則對照（${tag}）\n\n${RHEAD}| FR-001 | PROGRAM_SPEC.md | 12 | 新增筆記（${tag}） | 一樣 |\n`;
    const walkOk = (tag) => `# 人工檢查走查（${tag}）\n\n## WO-0001\n\n${WHEAD}| 1. 打開清單（${tag}） | 回陣列 | FR-001（第 12 行） | AC-1（第 3 行） | 過 |\n`;
    const draftOnly = (tag) => `# 人工檢查走查（${tag}）\n\n${D}\n`;
    const rounds = (n) => (has(q, `${PD(n)}/review.json`) ? JSON.parse(read(q, `${PD(n)}/review.json`)).filter((x) => x.phase === "review-plan") : []);
    write(q, "doc/data/specs/PROGRAM_SPEC.draft.md", GOOD_DRAFT);
    khe(q, { KICKOFF_PYTHON: "none" }, "spec", "verify", "--lite", "--said", "這台沒有 Python,先用精簡驗證");
    kh(q, "loop", "decide", "--scope", "project", "--a", "no", "--b", "no", "--c", "no", "--result", "none", "--note", "只有一次性的小功能");
    write(q, "doc/data/specs/PROGRAM_SPEC.next.md", `${GOOD_DRAFT}\n（下一版的候選）\n`);
    const NEXT = ["--spec-file", "doc/data/specs/PROGRAM_SPEC.next.md"];
    const sub = (...x) => kh(q, "review", "submit", "plan", "--kind", "plan", "--result", "changes", "--independence", "window", "--window", "product-manager", ...x);
    kh(q, "review", "start", "plan", "--kind", "plan", "--window", "product-manager");
    fillQuestion(q, `${PD(1)}/質問紀錄.md`, { verdict: "要修改", severity: "高", status: "未回覆" });
    write(q, RULE(PD(1), 1), ruleOk("PLAN-001 第 1 輪"));
    write(q, WALK(PD(1), 1), draftOnly("PLAN-001 第 1 輪"));
    const a = sub(...NEXT);
    T("前置：PLAN-001 第 1 輪（審草稿、還沒有工單）交得出去", a.ok && rounds(1).length === 1, a.all);
    // 作廢重審另開 PLAN-002，原樣抄 PLAN-001 的質問紀錄 → 擋
    kh(q, "review", "start", "plan", "--kind", "plan", "--new", "--reason", "演練：抄舊的質問紀錄", "--window", "product-manager");
    write(q, `${PD(2)}/質問紀錄.md`, read(q, `${PD(1)}/質問紀錄.md`));
    write(q, RULE(PD(2), 1), ruleOk("PLAN-002 第 1 輪"));
    write(q, WALK(PD(2), 1), draftOnly("PLAN-002 第 1 輪"));
    const c = kh(q, "review", "submit", "plan", "--kind", "plan", "--result", "changes", "--independence", "window", "--window", "product-manager", ...NEXT);
    T("擋：作廢重審開的 PLAN-002 原樣抄 PLAN-001 第 1 輪交過的質問紀錄（其他都照規矩）→ 擋「跟 PLAN-001 第 1 輪交過的 … 一模一樣」", !c.ok && c.all.includes(`${PD(2)}/質問紀錄.md 跟 PLAN-001 第 1 輪交過的`) && c.all.includes("不能拿交過的質問紀錄") && rounds(2).length === 0, c.all);
    write(q, `${PD(2)}/質問紀錄.md`, read(q, `${PD(1)}/質問紀錄.md`).replace("PLAN-001", "PLAN-002"));
    const c2 = kh(q, "review", "submit", "plan", "--kind", "plan", "--result", "changes", "--independence", "window", "--window", "product-manager", ...NEXT);
    T("照實：抄舊的質問紀錄改一個字 → 交得出去（指令看不出來，文件寫在擋不到的地方）", c2.ok, c2.all);
    // 專案裡有 proposed 以後的工單 → 帶 --spec-file 也不收草稿那一句
    const on = kh(q, "order", "new", "--title", "匯出", "--feature", "001-r6b", "--spec-refs", "FR-001", "--src", "src/r6b/**", "--tests", "tests/r6b/**", "--window", "planner");
    const WO = (/WO-\d{4}/.exec(on.out) || ["WO-0001"])[0];
    fillOrder(q, WO, { said: "幫我做匯出", ac: "呼叫 exp() 會回陣列", testRow: "| AC-1 | tests/r6b/exp.test.js | 會回陣列 | 是陣列 |" });
    feature(q, "001-r6b");
    kh(q, "loop", "decide", "--scope", "001-r6b", "--a", "no", "--b", "no", "--c", "no", "--result", "none", "--note", "一次性的功能", "--window", "planner");
    const pp = kh(q, "order", "set", WO, "--status", "proposed", "--window", "planner");
    addRound(q, `${PD(2)}/質問紀錄.md`, 2, { verdict: "要修改" });
    write(q, RULE(PD(2), 2), ruleOk("PLAN-002 第 2 輪"));
    write(q, WALK(PD(2), 2), draftOnly("PLAN-002 第 2 輪"));
    const d = kh(q, "review", "submit", "plan", "--kind", "plan", "--result", "changes", "--independence", "window", "--window", "product-manager", ...NEXT);
    T(`擋：${WO} 已經是 proposed、帶 --spec-file 審一份跟根目錄不一樣的檔、人工檢查走查只寫那一句 → 擋，訊息講專案裡已經有 proposed 以後的工單`, pp.ok && !d.ok && d.all.includes(`專案裡已經有 proposed 以後的工單（${WO}）`) && rounds(2).length === 1, pp.all + d.all);
    const d2 = kh(q, "review", "submit", "plan", "--kind", "plan", "--result", "changes", "--independence", "window", "--window", "product-manager", "--spec-file", "AGENTS.md");
    T("擋：--spec-file 指到 AGENTS.md（不是規格）也一樣不收那一句", !d2.ok && d2.all.includes("專案裡已經有 proposed 以後的工單"), d2.all);
    write(q, WALK(PD(2), 2), walkOk("PLAN-002 第 2 輪"));
    const d3 = kh(q, "review", "submit", "plan", "--kind", "plan", "--result", "changes", "--independence", "window", "--window", "product-manager", ...NEXT);
    T("放行：改成 §18.2 的表 → 交得出去", d3.ok && rounds(2).length === 2, d3.all);
    const fx = attachmentProblem(`# x\n\n${D}\n`, "walk", "plan", { draftOk: false, noDraftWhy: "專案裡已經有 proposed 以後的工單（WO-0009）" });
    T("函式：noDraftWhy 寫進擋下來的訊息", fx.startsWith("專案裡已經有 proposed 以後的工單（WO-0009），不收「"), fx);
  }
}
