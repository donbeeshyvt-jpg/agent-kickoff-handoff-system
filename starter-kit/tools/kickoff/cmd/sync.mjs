// 分支、合併、多電腦：catchup / submit / inbox / receive / push / device / memory（設計契約 §12）
// 每次更新都走分支：窗口改完 → git 窗口 kh submit → 使用者當下同意 → 主電腦的總控 kh receive 合併。沒有遠端的專案整套用本機分支。
import path from "node:path";
import { P, say, ok, warn, bad, die, block, exists, readJson, writeJson, writeText, parseArgs, need, opt, needSaid, loadConfig, needSchema, needWindow, windowOf, windowName, editGlobs, repos, isRepo, git, kgit, gitOut, gitLines, hasTool, isMain, marker, computerName, needMain, safeName, mmdd, nowSec, today, runtime, runShell, matchAny, splitList, logConsent, maskEmail, scanSecrets, curBranch, dirtyFiles, commitInternal, repoOf, BOOKKEEPING, COMMAND_WRITTEN, previewCheck, rangeCheck } from "../lib/core.mjs";
import { readDevices, findDevice, addDevice, updateDevice, deviceOf, submitSubjectRe, DEVICES_FILE } from "../lib/devices.mjs";
import { memoryIn, memoryOut, sayMemoryIn, agentMemoryOff, AGENT_MEMORY_OFF } from "../lib/memory.mjs";
import { notifyAndSay } from "../lib/secrets.mjs";
import { listOrders, findOrder, scopeSrc, scopeTests, strayChanges, saveOrder, appendToSection, nextStep } from "../lib/orders.mjs";
import { todosForOrder } from "../lib/todo.mjs";
import { actor, needClaim, claimProblem, handoffStale, controlHandoffStale, markControlAct, footer } from "../lib/windows.mjs";
import { runChecks, markRangeOk } from "./check.mjs";
import { listLoops } from "./loop.mjs";
import { listAgents } from "../lib/agents.mjs";

const hasOrigin = (dir) => gitLines(dir, "remote").includes("origin");
const isAncestor = (dir, a, b) => git(dir, "merge-base", "--is-ancestor", a, b).ok;
const refExists = (dir, ref) => git(dir, "rev-parse", "-q", "--verify", ref).ok;
function pickRepos(cfg, only) {
  const list = repos(cfg).filter((r) => !only || r.key === only);
  if (only && !list.length) die(`--only / --repo ${only}：這個專案沒有這個倉庫（docMode = ${cfg.docMode}）`, 2);
  for (const r of list) if (!isRepo(r.dir)) block(`${r.label} 還不是 git 倉庫。`, "先 git init（nested-repo 的 doc/ 也要是倉庫），再跑 kh hooks install --window control");
  return list;
}
// ---------- 分支：名字由使用者取（kh branch），kh 認分支靠 commit 訊息，不靠名字 ----------
/** 主線以外的分支（本機，或 remote 時遠端的 origin/…）；去掉 HEAD 指標 */
export function otherBranches(dir, main, { remote = false } = {}) {
  const lines = gitLines(dir, "branch", ...(remote ? ["-r"] : []), "--format=%(refname:short)").map((s) => s.trim());
  return lines.filter((b) => b && !b.startsWith("(") && !/(^|\/)HEAD$/.test(b) && b !== "origin" && b !== main && b !== `origin/${main}` && (!remote || b.startsWith("origin/")));
}
/** 這條分支在主線以外的 commit 訊息第一行（新的在前）；整條都已經合進主線了，就看分支最上面那一個 */
export function branchSubjects(dir, ref, main) {
  const own = gitLines(dir, "log", "--no-merges", "--format=%s", `${main}..${ref}`);
  return own.length ? own : gitLines(dir, "log", "-1", "--no-merges", "--format=%s", ref);
}
/** kh 送的分支：上面有 kh submit 做的 commit，或是舊格式的名字（<前綴>/…）。catchup、推主線之後清分支只清這種，使用者自己的分支不動 */
export const isKhBranch = (cfg, dir, ref, name = ref) => name.replace(/^origin\//, "").startsWith(`${cfg.branchPrefix}/`) || branchSubjects(dir, ref, cfg.mainBranch).some((s) => submitSubjectRe(cfg.branchPrefix).test(s));
/** 預設的分支名：<專案代號>-<角色 id>/<主題>（使用者沒有另外取名時用；開單後總控會先問使用者，kh branch name 記在工單上） */
export const defaultBranch = (cfg, win, topic) => `${cfg.project.slug}-${win}/${topic}`;
/** 分支名合不合格（git 自己的規則；另外不能跟主線同名、不能有空白） */
export function branchNameProblem(cfg, name) {
  const n = String(name || "").trim();
  if (!n) return "分支名是空的";
  if (/\s/.test(n)) return "分支名不能有空白（用 - 代替）";
  if (n === cfg.mainBranch || n === `origin/${cfg.mainBranch}`) return `分支名不能跟主線（${cfg.mainBranch}）一樣`;
  if (n.startsWith("origin/")) return "分支名不要用 origin/ 開頭（那是遠端的寫法）";
  if (!git(".", "check-ref-format", "--branch", n).ok) return `「${n}」不是 git 收的分支名（不能有 ~ ^ : ? * [ \\、不能有 ..、不能用 / 或 . 結尾）`;
  return "";
}
// 「你是」後面接英文開頭的名字（例：git 窗口）時空一格，中文開頭的照原樣接
const tail = (cfg, who, where, next) => say(`\n— 你是${/^[A-Za-z0-9]/.test(who) ? " " : ""}${who}|${where}|下一步：${next}`);

// ---------- catchup ----------
export async function catchup(argv = []) {
  const cfg = loadConfig();
  needSchema(cfg);
  actor(cfg, parseArgs(argv).flags, { roles: cfg.rules.gitWindows, what: "kh catchup（會動 git）", gate: false, optional: true });
  const rs = pickRepos(cfg).filter((r) => hasOrigin(r.dir));
  const main = cfg.mainBranch;
  if (!rs.length) {
    say("這個專案沒有設遠端（origin）：沒有東西可以拉。收發都用本機分支：kh submit 送、kh inbox 看、kh receive 合併。");
    return 0;
  }
  if (isMain()) {
    say("這台是主電腦：主線就是在這台推進的。只看遠端有沒有比較新、清掉已經合併的本機分支。");
    let bad_ = false;
    for (const r of rs) {
      if (!followRemoteMain(cfg, r)) bad_ = true;
      for (const b of otherBranches(r.dir, main)) if (b !== curBranch(r.dir) && isAncestor(r.dir, b, main) && isKhBranch(cfg, r.dir, b)) (git(r.dir, "branch", "-D", b), ok(`${b} 已經合併，刪掉本機這條`));
    }
    say("要看等著合併的分支：kh inbox。");
    return bad_ ? 1 : 0;
  }
  // 1. 先 fetch（只更新遠端的參照，不動工作資料夾）
  for (const r of rs) {
    const f = git(r.dir, "fetch", "origin", "--prune");
    if (!f.ok) die(`${r.label} fetch 失敗（網路？登入？）：${f.err.split("\n")[0]}`, 1);
  }
  // 2. 有追蹤的檔有沒存的改動：遠端主線沒有比這台新的 → 不用拉，照常開工；有新的 → 擋，什麼都不動（沒追蹤的新檔不擋：快轉不會動到它）
  const dirty = rs.map((r) => ({ r, files: dirtyFiles(r.dir).filter((f) => f.code !== "??") })).filter((x) => x.files.length);
  if (dirty.length) {
    const behind = rs.filter((r) => refExists(r.dir, `origin/${main}`) && (!refExists(r.dir, `refs/heads/${main}`) || !isAncestor(r.dir, `origin/${main}`, main)));
    const list = () => {
      for (const d of dirty) {
        say(`\n  ${d.r.label}（${d.files.length} 個）：`);
        d.files.slice(0, 30).forEach((f) => say(`    ${f.code} ${f.path}`));
        if (d.files.length > 30) say(`    …還有 ${d.files.length - 30} 個沒列（全部：git status --short）`);
      }
    };
    if (!behind.length) {
      ok(`遠端的 ${main} 沒有比這台新的：不用拉，這次 catchup 算跑完（其他窗口可以認領了）。這台有還沒 commit 的改動，照舊留著：`);
      list();
      say(`\n  下一步：做到一半的那一棒照常做完；工單收下之後再送分支（kh submit …）。只是這台自己的檔 → 問使用者要不要留。`);
      return 0;
    }
    say(`✖ 遠端的 ${main} 有新的東西（${behind.map((r) => r.label).join("、")}），但這台有還沒 commit 的改動，先處理再拉（不會幫你蓋掉，也沒有發通知）：`);
    list();
    say(`\n  下一步：要送給主電腦的（工單已經收下的那一棒、做完的事）→ kh submit --topic <主題> --window <窗口> --said "…" --what "…" --checks "…"；工單做到一半、還沒收下 → 問使用者：先在這台做完那一棒、收下、送分支再拉，還是現在就要拉；只是這台自己的檔 → 問使用者要不要留。處理完再跑一次 kh catchup`);
    return 1;
  }
  let stuck = false;
  const summary = [];
  for (const r of rs) {
    say(`\n== ${r.label} ==`);
    if (!refExists(r.dir, `origin/${main}`)) {
      bad(`遠端沒有 ${main} 分支`);
      stuck = true;
      continue;
    }
    if (!refExists(r.dir, `refs/heads/${main}`)) git(r.dir, "branch", main, `origin/${main}`);
    const cur = curBranch(r.dir);
    const before = gitOut(r.dir, "rev-parse", main);
    // 2. 人還在自己送的分支上：合了就切回主線，沒合就留著
    if (cur !== main) {
      if (isAncestor(r.dir, cur, `origin/${main}`)) {
        git(r.dir, "switch", main);
        ok(`${cur} 已經被主電腦收了：切回 ${main}`);
      } else say(`  還在 ${cur}（主電腦還沒收）。留在這條分支，${main} 照樣更新；新的工作不要疊在沒合的分支上。`);
    }
    // 3. 主線只快轉
    if (!isAncestor(r.dir, main, `origin/${main}`)) {
      const extra = gitLines(r.dir, "log", "--oneline", `origin/${main}..${main}`);
      bad(`不能快轉：這台的 ${main} 有 ${extra.length} 個主電腦沒有的 commit（有人直接在這台的主線 commit 了）`, "不要自己硬合或 reset。把下面這幾個 commit 列給使用者 / 主電腦的總控，通常是開一條分支送出去");
      extra.slice(0, 10).forEach((l) => say(`      ${l}`));
      stuck = true;
      continue;
    }
    // kh 自己的快轉（帶 KH_INTERNAL）：合併後檢查認得，不會印「沒有經過 kh receive」的警告
    const up = curBranch(r.dir) === main ? kgit(r.dir, "merge", "--ff-only", `origin/${main}`) : git(r.dir, "branch", "-f", main, `origin/${main}`);
    if (!up.ok) {
      bad(`更新 ${main} 失敗：${(up.err || up.out).split("\n")[0]}`);
      stuck = true;
      continue;
    }
    const after = gitOut(r.dir, "rev-parse", main);
    // 4. 已經合併的本機分支刪掉
    for (const b of otherBranches(r.dir, main)) {
      if (b === curBranch(r.dir)) continue;
      if (isAncestor(r.dir, b, main) && isKhBranch(cfg, r.dir, b)) {
        git(r.dir, "branch", "-D", b);
        ok(`${b} 已經合併，刪掉本機這條`);
      }
    }
    // 5. 列出主線合了什麼
    if (before === after) say("  主電腦那邊沒有新的");
    else {
      const merges = gitLines(r.dir, "log", "--merges", "--first-parent", "--date=format:%Y-%m-%d %H:%M", "--format=%ad  %s", `${before}..${after}`);
      const own = gitLines(r.dir, "log", "--no-merges", "--first-parent", "--date=format:%Y-%m-%d %H:%M", "--format=%ad  %s", `${before}..${after}`);
      const files = gitLines(r.dir, "diff", "--name-only", before, after);
      if (merges.length) (say("  主線合併了："), merges.forEach((l) => say(`    ${l}`)));
      if (own.length) (say("  主電腦登記了："), own.slice(0, 30).forEach((l) => say(`    ${l}`)));
      say(`  改到 ${files.length} 個檔${files.length ? "：" + files.slice(0, 12).join("、") + (files.length > 12 ? " …" : "") : ""}`);
      say("  → 看懂這些再開工：有沒有改到你要做的檔、技能有沒有改版（改版的窗口要重新認領：kh window claim <它的 id> --window <它的 id>）。");
    }
    summary.push(`${r.key} ${after.slice(0, 7)}`);
  }
  if (stuck) {
    say("\n✖ 有倉庫沒辦法更新到最新（看上面）。沒有發通知。");
    return 1;
  }
  say("\n共用記憶 → 這台 AI 工具的本機記憶：");
  sayMemoryIn(memoryIn(cfg), say);
  say(`\n✓ 已經是最新：${summary.join("、")}，可以繼續工作`);
  await notifyAndSay(cfg, `🔄 拉到最新\n${computerName()}|${nowSec()}\n${summary.join("、")}`, computerName(), say);
  return 0;
}

// ---------- submit ----------
/** 這個窗口送分支時可以帶的路徑：可改範圍 + 它是 lead / support 的未結工單的範圍 + 那些工單的檔 */
function submitGlobs(cfg, id) {
  const w = windowOf(cfg, id);
  const g = [...editGlobs(w)];
  // 門檻本身（指令、git 檢查、規格工具）、薄殼入口檔、.gitignore 歸總控
  if (id === "control") g.push("tools/kickoff/**", "tools/spec/**", ".gitignore", ".github/**", "package.json", ...listAgents().filter((a) => a.shell).map((a) => a.shell));
  // 每支迴圈檔頭 owner 寫的那個窗口，可以改同號的狀態檔
  for (const l of listLoops()) if (l.data.owner === id) g.push(`docs/loops/${l.id.replace("LOOP", "STATE")}.md`);
  for (const o of listOrders()) {
    if (["done", "cancelled"].includes(o.data.status)) continue;
    if (o.data.lead === id) g.push(...scopeSrc(o));
    if (o.data.support === id) g.push(...scopeTests(o));
    if ([o.data.planner, o.data.lead, o.data.support].includes(id)) g.push(`doc/data/work-orders/${o.name}`);
  }
  return g;
}
export async function submit(argv) {
  const { flags } = parseArgs(argv);
  const cfg = loadConfig();
  needSchema(cfg);
  const running = cfg.phase === "running";
  const topic = need(flags, "topic", "英數小寫和 -，會變成分支名的一段");
  if (!/^[a-z0-9][a-z0-9-]*$/.test(topic)) die("--topic 只能用英數小寫和 -（例 login-form）", 2);
  const wins = splitList(need(flags, "window", "這件事是哪個窗口做的；好幾個窗口的東西一起送就用逗號分開"));
  wins.forEach((w) => needWindow(cfg, w));
  const dry = !!flags["dry-run"];
  // --said 在這裡是「使用者怎麼交代這件事的原話」（會寫進 commit 和 PR 說明）。預演（--dry-run）什麼都不寫，所以可以先不給；正式送一定要
  const said = dry && (flags.said === undefined || flags.said === true || !String(flags.said).trim()) ? "" : needSaid(flags, "送分支", "instruction");
  const what = need(flags, "what", "一句話說改了什麼");
  const checks = need(flags, "checks", "跑了哪些檢查、結果（例：kh check 通過；測試 12 個全過）");
  const todo = opt(flags, "todo", "沒有");
  const memory = opt(flags, "memory", "沒有");
  const only = opt(flags, "only") || null;
  const pathGlobs = splitList(opt(flags, "paths"));
  // --branch：使用者取的分支名（開單後總控問過他；kh branch name 記在工單上的會自動用，不用再帶）
  const wantBranch = flags.branch === undefined ? "" : flags.branch === true ? die("--branch 後面要接分支名（使用者取的；不給就用工單上記的，或預設 <專案代號>-<角色 id>/<主題>）", 2) : String(flags.branch).trim();
  if (wantBranch) {
    const bp = branchNameProblem(cfg, wantBranch);
    if (bp) die(`--branch：${bp}`, 2);
  }
  const me = computerName();
  if (!marker()) {
    // 開工階段還沒做設備綁定：擋不擋不變，只是把這段期間怎麼辦講清楚（設備綁定要等使用者確認規劃之後）
    if (cfg.phase === "kickoff")
      block(
        `還在開工階段（phase = kickoff），這台還沒做設備綁定，所以送不了分支：送分支的 commit 要寫是哪台電腦送的，而設備綁定要等使用者確認規劃之後才做。${dry ? "（--dry-run 也一樣）" : ""}`,
        "這段期間各窗口交回的檔，由總控限定路徑直接提交到主線（AGENTS.md §6 的開工階段例外）：提交前自己看差異、跑 kh check，再 git commit -- <這次的檔>。版本定位（kh baseline）之後，一律改走分支（kh submit），使用者同意才合併",
      );
    block("這台還沒設定名字（送分支的 commit 要寫是哪台電腦送的）。", "kh computer setup --name <使用者取的名字>（主電腦加 --main --said \"…\"）");
  }
  // git 只由 git 窗口做：指令看不到是哪個對話在下，所以至少要求 git 窗口在這台有有效的認領
  if (running && cfg.rules.readGate && !cfg.rules.gitWindows.some((g) => !claimProblem(cfg, g))) block(`kh submit 會動 git，只由 ${cfg.rules.gitWindows.map((g) => windowName(cfg, g)).join(" / ")} 執行；它在這台沒有有效的認領。`, `由 git 窗口先 kh window claim ${cfg.rules.gitWindows[0]} --window ${cfg.rules.gitWindows[0]}，再由它送；其他窗口改完照回報單告訴它`);
  wins.forEach((w) => needClaim(cfg, w));
  const dev = exists(DEVICES_FILE()) ? findDevice(me) : null;
  if (!isMain() && !dev && !/^新設備[:：]/.test(what)) die(`設備表上還沒有這台（${me}）。新設備第一次送分支，--what 最前面要寫「新設備：<這台是誰的、在哪裡>」，例：--what "新設備：使用者的筆電，外面用；改了登入頁說明"。不寫 Email、地址。`, 2);
  const rs = pickRepos(cfg, only);
  // 主電腦：指令自己寫的現況檔（交辦清單、收發紀錄、設備表、對話紀錄）直接登記進主線，不跟著分支走。
  // 這一步放在「預演提交檢查通過」之後才做：送不成的話主線不會多一個登記 commit（下面 preCommitOk 之後）
  const allowed = [...new Set(wins.flatMap((w) => submitGlobs(cfg, w))), ...COMMAND_WRITTEN];
  const plans = [];
  for (const r of rs) {
    let files = dirtyFiles(r.dir).map((f) => ({ ...f, full: r.prefix + f.path }));
    if (pathGlobs.length) files = files.filter((f) => matchAny(f.full, pathGlobs));
    if (isMain()) files = files.filter((f) => !matchAny(f.full, BOOKKEEPING));
    if (files.length) plans.push({ r, files });
  }
  if (!plans.length) {
    if (isMain() && !dry) commitInternal(cfg, `紀錄:送分支前登記（${me}）`);
    say("沒有要送的改動。");
    return 0;
  }
  const all = plans.flatMap((p) => p.files.map((f) => f.full));
  // 門檻一：清單裡有這個窗口不該改的路徑 → 擋
  const outside = all.filter((p) => !matchAny(p, allowed));
  if (outside.length) {
    const owner = (p) => cfg.windows.filter((w) => matchAny(p, submitGlobs(cfg, w.id))).map((w) => w.id).join(" / ") || "沒有任何窗口登記可以改它";
    block(`這次要送的檔裡，有 ${outside.length} 個不在 ${wins.join("、")} 的可改範圍（也不是它名下工單的範圍）：\n${outside.slice(0, 20).map((p) => `    ${p}（歸：${owner(p)}）`).join("\n")}${outside.length > 20 ? "\n    …" : ""}`, `是別的窗口做的：把它加進 --window（逗號分開，那個窗口也要有有效的認領和更新過的交接），或用 --paths 只送這個窗口的檔；真的是 ${wins.join("、")} 改了不該改的檔：還原那些改動，回報總控`);
  }
  // 門檻二：交接沒比它最後一次關卡指令新 → 擋
  const stale = wins.filter((w) => handoffStale(w));
  if (stale.length) block(`${stale.map((w) => windowName(cfg, w)).join("、")} 跑過關卡指令之後，交接.md 還沒更新。`, `先更新 ${stale.map((w) => `doc/skills/${w}/交接.md`).join("、")}（做到哪、下一步、手上的工單、要注意的；「最後更新」那一行要改），再送`);
  const notes = [];
  if (running) {
    const stray = strayChanges(cfg);
    if (stray.skipped) say("（這個資料夾不是 git 倉庫：略過「有沒有改到工單範圍以外的產品程式」的檢查）");
    else if (stray.files.some((f) => all.includes(f))) notes.push(`有產品程式不在任何進行中工單的範圍裡：${stray.files.filter((f) => all.includes(f)).slice(0, 6).join("、")}（提交檢查會擋，除非跟 kh gate bypass 寫的那一筆 ENTROPY 一起送）`);
  }
  // 對應的工單和交辦（從檔名和範圍看出來）
  const orders = listOrders().filter((o) => all.some((p) => p.includes(o.id) || matchAny(p, [...scopeSrc(o), ...scopeTests(o)])));
  const linked = orders.map((o) => `${o.id}[${o.data.status}]${todosForOrder(o.id).length ? `(${todosForOrder(o.id).map((t) => t.id).join("、")})` : ""}`).join("、") || "沒有對到工單";
  // 分支名：每個倉庫用同一個名字（kh receive 用名字在每個倉庫找同一條分支）。
  // 順序：--branch（使用者這次取的）→ 對到的工單上記的（kh branch name，開單後問過使用者）→ 預設 <專案代號>-<角色 id>/<主題>。
  // 使用者取的名字已經有了就停下來問（不自己改名）；預設的名字已經有了才自動往後編號
  for (const r of rs) if (isRepo(r.dir) && hasOrigin(r.dir)) git(r.dir, "fetch", "origin", "--prune");
  const named = [...new Set(orders.map((o) => String(o.data.branch || "").trim()).filter(Boolean))];
  if (!wantBranch && named.length > 1) block(`這次的檔對到好幾張工單，各自記了不同的分支名：${named.join("、")}。`, "一條分支一件事：用 --paths 分開送，或帶 --branch <使用者取的名字> 明講這次用哪一個");
  const chosen = wantBranch || named[0] || "";
  const unnamed = orders.filter((o) => !String(o.data.branch || "").trim() && !["done", "cancelled", "draft", "proposed"].includes(o.data.status));
  if (!chosen && unnamed.length) notes.push(`${unnamed.map((o) => o.id).join("、")} 還沒問使用者分支名，這次用預設的名字；之後要改：kh branch rename --from <這次的名字> --to <新名字> --said "…" --window control`);
  if (chosen) {
    const bp = branchNameProblem(cfg, chosen);
    if (bp) block(`工單上記的分支名不能用：${bp}。`, `請使用者重新取名：kh branch name <工單> --to <新名字> --said "…" --window control`);
  }
  const taken = (b) => rs.some((r) => refExists(r.dir, `refs/heads/${b}`) || refExists(r.dir, `refs/remotes/origin/${b}`));
  // 預設名的角色：只對到一張工單、它的 lead 是設定檔裡的窗口 → 用 lead（跟 kh branch name 的建議名一致）；不然用 --window 的第一個
  const lead = orders.length === 1 ? String(orders[0].data.lead || "") : "";
  const base = chosen || defaultBranch(cfg, lead && cfg.windows.some((w) => w.id === lead) ? lead : wins[0], topic);
  let branch = base;
  if (chosen && taken(chosen)) block(`分支 ${chosen} 已經有了（使用者取的名字，不自動加編號）。`, `先看那一條是什麼（kh inbox）：還沒合併的同一件事，就合併或改名之後再送；要用別的名字，問使用者後帶 --branch <新名字>（或 kh branch rename 把舊的改名）`);
  for (let n = 2; taken(branch); n++) branch = `${base}-${n}`;
  // 門檻三：先預演一次提交檢查（用暫存索引，不動工作資料夾、不開分支）；--dry-run 也跑。沒過就什麼都不做
  const pre = plans.map((p) => ({ p, ...previewCheck(p.r.dir, p.files.map((f) => f.path)) }));
  const preBad = pre.filter((x) => !x.ok);
  for (const x of pre.filter((y) => y.ok && y.out)) x.out.split("\n").filter(Boolean).forEach((l) => notes.push(`提交檢查（${x.p.r.label}）：${l.replace(/^\?\s*/, "")}`));
  if (preBad.length) {
    const detail = preBad.map((x) => `== ${x.p.r.label} ==\n${x.out}`).join("\n\n");
    if (dry) {
      say(`[--dry-run] 預演提交檢查：✖ 真的送會被擋（${preBad.map((x) => x.p.r.label).join("、")}）。什麼都沒動。\n\n${detail}`);
      say(`\n  下一步：照上面每一項的修法修好，再 kh submit --topic ${topic} --window ${wins.join(",")} --said "…" --what "…" --checks "…" --dry-run 看一次；不要 --no-verify`);
      return 1;
    }
    block(`提交檢查預演沒過，這次不送（什麼都沒動：沒有開分支、主線也沒有多登記 commit）：\n\n${detail}\n`, "照上面每一項的修法修好再送一次；不要 --no-verify");
  }
  if (dry) say("[--dry-run] 預演提交檢查：✓ 會過");
  else if (isMain()) commitInternal(cfg, `紀錄:送分支前登記（${me}）`);
  // 沒有遠端的倉庫：PR 說明存成 doc/data/outputs/control/pr/<分支名>.md。這個路徑屬於哪個倉庫，就進那個倉庫的 commit 清單
  // （nested-repo 時它在筆記倉庫；程式倉庫忽略 doc/，把它塞進程式倉庫的 commit 會失敗）。那個倉庫這次沒有別的改動，就替它開一條只放 PR 說明的同名分支。
  const localPlans = plans.filter((p) => !hasOrigin(p.r.dir));
  const prHome = repoOf(cfg, "doc/data/outputs/control/pr/x.md");
  let prPlan = null;
  let prLoose = false; // PR 說明的倉庫這次沒有要送（--only 擋掉了）：只寫檔、不 commit
  if (localPlans.length) {
    prPlan = plans.find((p) => p.r.key === prHome.repo.key) || null;
    if (!prPlan) {
      if (rs.some((r) => r.key === prHome.repo.key) && isRepo(prHome.repo.dir)) plans.push((prPlan = { r: prHome.repo, files: [], prOnly: true }));
      else prLoose = true;
    }
  }
  const prRel = `doc/data/outputs/control/pr/${branch}.md`;
  for (const p of plans) {
    const r = p.r;
    p.branch = branch;
    if (p.prOnly) {
      p.body = `## ${branch}\n\n（${r.label}這次沒有別的改動：這條分支只放 PR 說明 ${prRel}）`;
      continue;
    }
    p.body = [
      `## ${branch}`,
      "",
      `- **電腦**：${me}（${isMain() ? "主電腦" : "別台電腦"}）`,
      `- **窗口**：${wins.join("、")}`,
      `- **對應的交辦和工單**：${linked}`,
      said ? `- **使用者原話**：「${maskEmail(said)}」` : "- **使用者原話**：（預演沒有帶 --said；正式送的時候一定要給使用者怎麼交代這件事的原話）",
      `- **改了什麼**：${maskEmail(what)}`,
      `- **還沒做完的**：${maskEmail(todo)}`,
      "",
      "### 檢查",
      maskEmail(checks),
      ...(notes.length ? ["", "### 注意", ...notes.map((n) => `- ${n}`)] : []),
      "",
      "### 要記進共用記憶的規矩",
      maskEmail(memory),
      "",
      `### 檔案（${p.files.length} 個，${r.label}）`,
      ...p.files.map((f) => `- \`${f.full}\``),
      "",
      "收法：主電腦 `kh inbox` 看 → 對設備表 → 使用者當下說可以 → 總控 `kh receive --branch " + branch + ' --said "…" --window control`。',
    ].join("\n");
    const hits = scanSecrets(p.body);
    if (hits.length) block(`PR 說明裡有像金鑰的字（${hits.join("、")}）。`, "把那個值從 --what / --checks / --memory 拿掉再送");
  }
  // 沒有遠端的倉庫的 PR 說明合成一份（同一個分支名 = 同一個檔），放進它所屬倉庫的清單
  const prText = localPlans.map((p) => p.body).join("\n\n---\n\n") + "\n";
  if (prPlan) prPlan.prFile = prHome.repo.key === "notes" ? prRel.slice(prHome.repo.prefix.length) : prRel;
  let rc = 0;
  for (const p of plans) {
    const r = p.r;
    const remote = hasOrigin(r.dir);
    say(`\n== ${r.label} ==`);
    say(`  分支：${p.branch}${remote ? "" : "（沒有遠端：分支留在本機）"}`);
    say(`  檔案（${p.files.length + (p.prFile ? 1 : 0)}）：`);
    p.files.slice(0, 40).forEach((f) => say(`    ${f.full}`));
    if (p.prFile) say(`    ${prRel}（PR 說明${p.prOnly ? "；這個倉庫只放它" : ""}）`);
    notes.forEach((n) => warn(`注意：${n}`));
    const prev = curBranch(r.dir);
    if (prev !== cfg.mainBranch) warn(`現在不在 ${cfg.mainBranch}（在 ${prev}）：新分支會從這裡開出去。`);
    const prWhere = remote ? "" : prPlan ? `${prRel}（${prPlan.r.label}的同名分支上）` : `${prRel}（只寫了檔、沒有 commit:${prHome.repo.label}這次沒有送）`;
    if (dry) {
      say(`  [--dry-run] 會 commit、${remote ? "推這條分支、開 PR" : `把 PR 說明存成 ${prWhere}`}、切回 ${prev}。PR 說明：`);
      p.body.split("\n").forEach((l) => say(`    | ${l}`));
      continue;
    }
    const sw = git(r.dir, "switch", "-c", p.branch);
    if (!sw.ok) die(`開分支失敗：${sw.err}`, 1);
    // 只 commit 這次清單上的檔（限定路徑）：別人先暫存起來的東西不會被一起帶走
    const paths = p.files.map((f) => f.path);
    if (p.prFile) {
      writeText(path.join(r.dir, ...p.prFile.split("/")), prText);
      paths.push(p.prFile);
    }
    git(r.dir, "add", "-A", "--", ...paths);
    const c = git(r.dir, "commit", "-m", `${cfg.branchPrefix}(${topic}): ${me} · ${wins.join("+")}`, "-m", `${maskEmail(what)}\n\n使用者原話：「${maskEmail(said)}」`, "--", ...paths);
    if (!c.ok) {
      // 提交檢查沒過：退回原本的分支、把剛開的分支拿掉（改動都還在），修好再送就不會多出 -2
      git(r.dir, "reset", "-q", "--", ...paths);
      if (p.prFile) git(r.dir, "clean", "-fq", "--", p.prFile);
      if (prev) git(r.dir, "switch", prev);
      git(r.dir, "branch", "-D", p.branch);
      block(`commit 被提交檢查擋了，已經退回 ${prev || "原本的狀態"}（改動都還在，沒有留下半條分支）：\n${c.out}${c.err}`, "照上面每一項的修法修好再送一次；不要 --no-verify");
    }
    let pr = "";
    if (remote) {
      const pu = git(r.dir, "push", "-u", "origin", p.branch);
      if (!pu.ok) {
        bad(`推分支失敗（commit 已經在本機的 ${p.branch} 上）：${pu.err.split("\n").filter(Boolean).slice(-1)[0] || ""}`, `修好連線或登入後 git push -u origin ${p.branch}（由 git 窗口做），或請使用者處理`);
        rc = 1;
      } else {
        const bodyFile = runtime(`pr-${r.key}-${topic}.md`);
        writeText(bodyFile, p.body + "\n");
        if (hasTool("gh") && process.env.KICKOFF_NO_GH !== "1") {
          const g = runShell(`gh pr create --base ${cfg.mainBranch} --head ${p.branch} --title "${maskEmail(what).replace(/"/g, "'").slice(0, 120)}" --body-file "${bodyFile}"`, r.dir);
          pr = (g.out.match(/https?:\/\/\S+/) || [""])[0];
          if (g.code !== 0) warn(`gh 開 PR 失敗（分支已經推上去了）：${g.out.split("\n")[0]}`);
        }
        if (pr) ok(`PR:${pr}`);
        else {
          warn("沒有自動開 PR（沒有 gh，或 gh 失敗）。分支已經推上去；請到網頁上對這條分支開 PR，說明貼這一段：");
          p.body.split("\n").forEach((l) => say(`    | ${l}`));
        }
      }
    } else ok(`分支留在本機；PR 說明存在 ${prWhere}`);
    // 送出後工作資料夾切回原本的分支（通常是主線）：那些改動要等合併後才會回到主線上
    if (prev) {
      const back = git(r.dir, "switch", prev);
      back.ok ? ok(`切回 ${prev}（剛送的改動現在在分支上，合併後才會回到主線）`) : warn(`切不回 ${prev}:${(back.err || back.out).split("\n")[0]}。現在停在 ${p.branch}`);
    }
    await notifyAndSay(cfg, `📮 提交成功\n${me}|${nowSec()}|${wins.join("、")}\n${r.label} ${p.branch}\n${maskEmail(what)}\n${p.files.length} 個檔${pr ? "\n" + pr : ""}`, me, say);
  }
  if (dry) {
    say(`\n[--dry-run] 什麼都沒動。${said ? "" : "正式送的時候一定要帶 --said \"<使用者怎麼交代這件事的原話>\"。"}`);
    return 0;
  }
  if (prLoose) {
    writeText(P(...prRel.split("/")), prText);
    warn(`PR 說明存在 ${prRel}，但${prHome.repo.label}這次沒有送（--only），所以沒有 commit；下次送${prHome.repo.label}時一起送`);
  }
  tail(cfg, "git 窗口（代 " + wins.join("、") + " 送）", `送了 ${plans.length} 條分支：${plans.map((p) => p.branch).join("、")}`, isMain() ? `把分支和 PR 說明給使用者看；他當下說可以：kh receive --branch ${plans[0].branch} --said "…" --window control` : `把分支名告訴使用者 / 主電腦的總控；看到「已合併」之後跑 kh catchup --window ${cfg.rules.gitWindows[0] || "control"}`);
  return rc;
}

// ---------- inbox ----------
function inboxList(cfg) {
  const out = [];
  const main = cfg.mainBranch;
  for (const r of repos(cfg)) {
    if (!isRepo(r.dir) || !refExists(r.dir, `refs/heads/${main}`)) continue;
    const remote = hasOrigin(r.dir);
    if (remote) git(r.dir, "fetch", "origin", "--prune");
    // 主線以外、還沒合進主線的每一條分支都列（分支名由使用者取，不看名字；不是 kh submit 送的會印警告）
    const refs = new Map();
    if (remote) for (const ref of otherBranches(r.dir, main, { remote: true })) refs.set(ref.replace(/^origin\//, ""), { ref, where: "遠端" });
    for (const b of otherBranches(r.dir, main)) refs.has(b) ? (refs.get(b).where = "遠端 + 本機") : refs.set(b, { ref: `refs/heads/${b}`, where: "本機" });
    const submitRe = submitSubjectRe(cfg.branchPrefix);
    for (const [branch, { ref, where }] of refs) {
      if (isAncestor(r.dir, ref, main)) continue;
      const d = deviceOf(branch, branchSubjects(r.dir, ref, main), cfg.branchPrefix);
      const mt = git(r.dir, "merge-tree", "--write-tree", main, ref);
      const subject = gitOut(r.dir, "log", "-1", "--format=%s", ref);
      const sm = submitRe.exec(subject);
      // 不是 kh submit 做的 commit（合併不算）：訊息不是「<前綴>(<主題>): <電腦> · <窗口>」的樣子
      const foreign = gitLines(r.dir, "log", "--no-merges", "--format=%h %s", `${main}..${ref}`).filter((l) => !submitRe.test(l.replace(/^\S+ /, "")));
      out.push({
        foreign,
        repo: r.key,
        label: r.label,
        branch,
        where,
        computer: d?.name || "?",
        registered: !!d?.device,
        retired: !!d?.device?.retired,
        topic: sm ? sm[1] : "",
        window: sm ? sm[3].replace(/\+/g, "、") : "",
        date: gitOut(r.dir, "log", "-1", "--date=format:%Y-%m-%d %H:%M", "--format=%ad", ref),
        author: gitOut(r.dir, "log", "-1", "--format=%an", ref),
        commits: +gitOut(r.dir, "rev-list", "--count", `${main}..${ref}`) || 0,
        subject: gitOut(r.dir, "log", "-1", "--format=%s%n%b", ref).split("\n").filter(Boolean).slice(0, 2).join(" / "),
        files: gitLines(r.dir, "diff", "--name-only", `${main}...${ref}`).map((f) => r.prefix + f),
        conflict: mt.code === 1 ? true : mt.code === 0 ? false : null,
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
export async function inbox(argv) {
  const { flags } = parseArgs(argv);
  const cfg = loadConfig();
  needSchema(cfg);
  needMain("看待收的分支（合併只在主電腦做）");
  const list = inboxList(cfg);
  if (flags.json) {
    say(JSON.stringify(list, null, 2));
    return 0;
  }
  if (!list.length) {
    say("沒有等著合併的分支。");
    return 0;
  }
  say(`等著合併的分支（${list.length} 條，照送上來的時間）：`);
  for (const b of list) {
    say(`\n  ${b.branch}(${b.label};${b.where})`);
    say(`    電腦：${b.computer}  ${b.retired ? "✖ 這台已停用，先問使用者" : b.registered ? "✓ 設備表上有" : "✖ 新設備：先問使用者「這台是你的嗎？」，確認後 kh device add --name ${b.computer} --said \"<他說的字>\" --window control 才能收"}`);
    say(`    時間：${b.date}  窗口：${b.window || "?"}  主題：${b.topic || "?"}  ${b.commits} 個 commit  ${b.files.length} 個檔`);
    if (!b.window || b.foreign.length) {
      say(`    ✖ 警告：這條分支${!b.window ? "不是 kh submit 送的（讀不到窗口和主題）" : `有 ${b.foreign.length} 個 commit 不是 kh submit 做的`}；可能有人手動 commit 或用 --no-verify，跳過了提交檢查：`);
      b.foreign.slice(0, 5).forEach((l) => say(`        ${l}`));
      say("      kh receive 合併時會對整段改動重跑一次提交檢查的規則，沒過就不合。先問送的那台這些 commit 是怎麼來的，再決定要不要收。");
    }
    say(`    說明：${b.subject}`);
    say(`    檔案：${b.files.slice(0, 10).join("、")}${b.files.length > 10 ? " …" : ""}`);
    say(`    合進主線：${b.conflict === true ? "✖ 會衝突（使用者的字優先；兩邊都是使用者的字就並排給他挑）" : b.conflict === false ? "不會衝突" : "不確定（git 版本太舊，合的時候才知道）"}`);
  }
  say('\n下一步：總控助理把上面對過設備表和交辦清單，寫給總控；總控核對 diff 和證據 → 列給使用者 → 他當下說可以 → 照時間一條一條：kh receive --branch <分支> --said "<他說的字>" --window control');
  // 新的分支發一次「收到分支」
  const seenFile = runtime("inbox-seen.json");
  const seen = readJson(seenFile, []) || [];
  const fresh = list.filter((b) => !seen.includes(`${b.repo}:${b.branch}`));
  if (fresh.length) {
    await notifyAndSay(cfg, `📥 收到分支（${fresh.length} 條）\n${fresh.map((b) => `${b.computer}|${b.date}|${b.branch}|${b.files.length} 個檔${b.registered ? "" : "|新設備"}${b.conflict ? "|會衝突" : ""}`).join("\n")}`, computerName(), say);
    writeJson(seenFile, [...seen, ...fresh.map((b) => `${b.repo}:${b.branch}`)].slice(-500));
  }
  return 0;
}

/** 主電腦：遠端主線比本機新（例：有人在網頁上按了合併）就先快轉跟上；分岔了回 false 並說明 */
function followRemoteMain(cfg, r) {
  const main = cfg.mainBranch;
  if (!hasOrigin(r.dir)) return true;
  git(r.dir, "fetch", "origin", "--prune");
  if (!refExists(r.dir, `refs/remotes/origin/${main}`)) return true; // 遠端還沒有主線（第一次推）
  if (isAncestor(r.dir, `origin/${main}`, main)) return true; // 本機已經包含遠端
  if (!isAncestor(r.dir, main, `origin/${main}`)) {
    bad(`${r.label}：本機主線和遠端主線分岔了（兩邊各有對方沒有的 commit）`, "停下來，把兩邊多出來的 commit 列給使用者（git log --oneline origin/" + main + ".." + main + " 和反過來），由他決定；不要強制推送");
    return false;
  }
  const m = curBranch(r.dir) === main ? kgit(r.dir, "merge", "--ff-only", `origin/${main}`) : git(r.dir, "branch", "-f", main, `origin/${main}`);
  if (!m.ok) {
    bad(`${r.label}：遠端主線比較新，但本機跟不上：${(m.err || m.out).split("\n")[0]}`, "先處理本機沒 commit 的改動再試");
    return false;
  }
  ok(`${r.label}：遠端主線比較新（有人在別的地方合併或推送過），本機已經快轉跟上`);
  return true;
}

// ---------- push（主線）+ 收尾 ----------
async function pushMain(cfg, r) {
  const main = cfg.mainBranch;
  // 這次推上去之後才算合併的遠端分支（只清 kh 送的；使用者自己的分支不動）
  const merged = otherBranches(r.dir, main, { remote: true }).filter((ref) => isAncestor(r.dir, ref, main) && !isAncestor(r.dir, ref, `origin/${main}`) && isKhBranch(cfg, r.dir, ref));
  const devs = new Map(merged.map((ref) => [ref, deviceOf(ref.replace(/^origin\//, ""), branchSubjects(r.dir, ref, main), cfg.branchPrefix)]));
  const p = git(r.dir, "push", "origin", main, "--follow-tags");
  if (!p.ok) {
    bad(`${r.label} 推主線失敗：${(p.err || p.out).split("\n").filter(Boolean).slice(-1)[0]}`, "被推送檢查擋了就照它說的處理；不要 --no-verify、不要 --force");
    return false;
  }
  ok(`${r.label} 推到 ${gitOut(r.dir, "rev-parse", "--short", main)}`);
  for (const ref of merged) {
    const branch = ref.replace(/^origin\//, "");
    const d = devs.get(ref);
    await notifyAndSay(cfg, `✅ 已合併\n${nowSec()}|${r.label}\n${branch}（${d?.name || "?"}）\n別台電腦：跑 kh catchup --window ${cfg.rules.gitWindows[0] || "control"} 拉最新再繼續`, computerName(), say);
    const del = git(r.dir, "push", "origin", "--delete", branch);
    del.ok ? ok(`刪掉遠端分支 ${branch}`) : warn(`遠端分支 ${branch} 沒刪掉：${del.err.split("\n")[0]}`);
  }
  return true;
}
export async function push(argv) {
  const { flags } = parseArgs(argv);
  const cfg = loadConfig();
  needSchema(cfg);
  const win = actor(cfg, flags, { roles: cfg.rules.receiveWindows, what: "推主線（kh push）", gate: false, optional: true });
  needMain("推主線");
  const key = need(flags, "repo", "code 或 notes");
  const [r] = pickRepos(cfg, key);
  if (!hasOrigin(r.dir)) block(`${r.label} 沒有設遠端（origin），沒有地方可以推。`, "這個專案只用本機分支的話不用推；要備份到遠端：git remote add origin <網址>（登入由使用者自己做）");
  const auto = key === "notes" && cfg.rules.autoPushNotes;
  const said = auto && (flags.said === undefined || flags.said === true) ? null : needSaid(flags, `推${r.label}的主線`);
  if (curBranch(r.dir) !== cfg.mainBranch) block(`${r.label} 現在不在 ${cfg.mainBranch}。`, `git 窗口先切回 ${cfg.mainBranch}`);
  if (!followRemoteMain(cfg, r)) return 1;
  if (said) logConsent(`推主線（${r.label}）`, said);
  commitInternal(cfg, `紀錄:推主線前登記（${r.label},${computerName()}）`);
  const firstPush = !refExists(r.dir, `refs/remotes/origin/${cfg.mainBranch}`);
  const ahead = firstPush ? gitLines(r.dir, "log", "--oneline", cfg.mainBranch) : gitLines(r.dir, "log", "--oneline", `origin/${cfg.mainBranch}..${cfg.mainBranch}`);
  if (firstPush) say(`${r.label}：遠端還沒有 ${cfg.mainBranch}，這是第一次推。`);
  if (!ahead.length && !gitLines(r.dir, "tag", "--points-at", "HEAD").length) {
    say(`${r.label} 沒有還沒推的 commit。`);
    return 0;
  }
  say(`${r.label} 要推 ${ahead.length} 個 commit:`);
  ahead.slice(0, 20).forEach((l) => say(`  ${l}`));
  const { fails } = runChecks(cfg, { quiet: true, skip: ["C14"] });
  const blocking = fails.filter((f) => f.id === "C15");
  if (blocking.length) block(`金鑰檢查沒過，不推：\n  ${blocking.map((f) => f.msg).join("\n  ")}`, "把值拿掉；已經 commit 過的要請使用者換新金鑰");
  const done = await pushMain(cfg, r);
  if (done) tail(cfg, win ? windowName(cfg, win) : "（開工中）", `${r.label} 的主線已經推上遠端`, `別台電腦可以 kh catchup --window ${cfg.rules.gitWindows[0] || "control"} 拉最新`);
  return done ? 0 : 1;
}

// ---------- receive ----------
export async function receive(argv) {
  const { flags } = parseArgs(argv);
  const cfg = loadConfig();
  needSchema(cfg);
  const win = actor(cfg, flags, { roles: cfg.rules.receiveWindows, what: "合併分支（kh receive）", optional: true });
  needMain("合併分支");
  const branch = need(flags, "branch", `分支名，例 ${defaultBranch(cfg, "engineer-lead", "login-form")}（kh inbox 列的那個名字）`).replace(/^origin\//, "");
  const dry = !!flags["dry-run"];
  const said = dry ? "" : needSaid(flags, "合併分支");
  const main = cfg.mainBranch;
  const cand = pickRepos(cfg, opt(flags, "repo") || null);
  const rs = [];
  for (const r of cand) {
    if (hasOrigin(r.dir)) git(r.dir, "fetch", "origin", "--prune");
    const ref = refExists(r.dir, `refs/remotes/origin/${branch}`) ? `origin/${branch}` : refExists(r.dir, `refs/heads/${branch}`) ? `refs/heads/${branch}` : null;
    if (ref) rs.push({ r, ref });
  }
  if (!rs.length) block(`找不到 ${branch}（遠端和本機都沒有）。`, "kh inbox 看有哪些等著合併的分支");
  // 1. 對設備表（是哪台送的：看 kh submit 寫的 commit 訊息，不看分支名）
  const d = deviceOf(branch, branchSubjects(rs[0].r.dir, rs[0].ref, main), cfg.branchPrefix);
  if (!d?.device) block(`這條分支的電腦「${d?.name || "?"}」不在設備表上。`, `先問使用者「這台是你的嗎？」；他確認後：kh device add --name ${d?.name || "<名字>"} --said "<他說的字>" --window control，再收`);
  if (d.device.retired) block(`設備 ${d.device.name} 已經停用。`, "先問使用者這條分支是怎麼來的");
  // 總控自己的交接：要跟上一次收下工單 / 合併時不一樣（分支裡帶著更新過的總控交接也算；送出之後工作資料夾會回到主線的版本）
  if (win) {
    const hf = `doc/skills/${win}/交接.md`;
    const inBranch = rs.map(({ r, ref }) => (hf.startsWith(r.prefix) ? git(r.dir, "show", `${ref}:${hf.slice(r.prefix.length)}`) : null)).filter((x) => x && x.ok).map((x) => x.out);
    const stale = controlHandoffStale(cfg, win, inBranch);
    if (stale) block(`${stale}。總控是唯一做合併的窗口，交接沒跟上，對話壓縮後接手的 AI 會照舊的「下一步」做。`, `先更新總控的交接：${hf}（做到哪、下一步、手上的工單；「最後更新」那一行要改），再跑一次${inBranch.length ? `。注意：這條分支也帶著 ${hf}，在主線上改它會跟分支改到同一個檔、合不進來；要在分支上更新交接再送一次（kh submit），或請使用者決定` : ""}`);
  }
  let rc = 0;
  // 指令自己寫的現況檔先登記掉，不讓它們擋住合併
  if (!dry) commitInternal(cfg, `紀錄:收分支前登記（${computerName()}）`);
  // 合併之前先記下「本來就沒過的檢查」：合併之後只有「新冒出來的」才算這條分支的問題
  const before = new Set(runChecks(cfg, { quiet: true, skip: ["C14"] }).fails.map((f) => `${f.id}|${f.msg}`));
  const redBefore = new Set();
  if (!dry && rs.some((x) => x.r.key === "code"))
    for (const k of ["test", "build"]) {
      if (!cfg.checks[k]) continue;
      say(`合併前先跑一次 ${k}（看主線現在的狀況）：${cfg.checks[k]}`);
      if (runShell(cfg.checks[k]).code === 0) continue;
      // 第一次沒過：再跑一次。第二次過了當成偶發（合併後照常跑、照常擋）；連兩次沒過才算主線本來就是紅的
      say(`  ${k} 合併前第一次沒過，再跑一次：${cfg.checks[k]}`);
      if (runShell(cfg.checks[k]).code === 0) warn(`${k} 合併前第一次沒過、重跑通過，可能是不穩定的測試，要另外處理（合併後照常跑、沒過照常退回）`);
      else {
        redBefore.add(k);
        warn(`${k} 合併前連兩次都沒過：主線本來就是紅的（跟這條分支無關），要另外處理；合併後還是會再跑一次，結果會印出來`);
      }
    }
  const redAfter = [];
  const merged = [];
  const newOrders = new Set();
  for (const { r, ref } of rs) {
    say(`\n== ${r.label}：${branch}(${d.device.name}) ==`);
    if (curBranch(r.dir) !== main) block(`${r.label} 現在不在 ${main}。`, `git 窗口先切回 ${main}（git switch ${main}）再收`);
    if (!dry && !followRemoteMain(cfg, r)) {
      rc = 1;
      continue;
    }
    const commits = gitLines(r.dir, "log", "--oneline", `${main}..${ref}`);
    const files = gitLines(r.dir, "diff", "--name-only", `${main}...${ref}`);
    say(`  ${commits.length} 個 commit、${files.length} 個檔：${files.slice(0, 12).join("、")}${files.length > 12 ? " …" : ""}`);
    // 只看有追蹤的檔的改動：跟這條分支改到同一個檔的才擋；其他沒 commit 的改動（別的工單做到一半的）不擋
    const dirty = dirtyFiles(r.dir).filter((f) => f.code !== "??").map((f) => f.path);
    const clash = dirty.filter((f) => files.includes(f));
    if (clash.length) block(`${r.label} 有沒 commit 的改動，而且跟這條分支改到同一個檔：${clash.slice(0, 8).join("、")}${clash.length > 8 ? " …" : ""}。`, "那些改動是誰的就請 git 窗口先幫它送分支（kh submit），或確認不要了再還原；不要在改到一半的狀態合併");
    if (dirty.length) warn(`工作資料夾還有 ${dirty.length} 個沒 commit 的改動（別的工作做到一半的）；跟這條分支沒有重疊，合併不會動到它們`);
    if (dry) {
      const mt = git(r.dir, "merge-tree", "--write-tree", main, ref);
      say(`  [--dry-run] ${mt.code === 1 ? "會衝突" : mt.code === 0 ? "不會衝突" : "衝突不確定"}；什麼都沒動。真的合的時候，合併之後會對整段改動重跑一次提交檢查的規則，沒過就退回。`);
      continue;
    }
    // 2. 合併（kh 自己做的，帶 KH_INTERNAL）
    // 新的工單（這條分支新增的工單檔）：合併之後要對得上主線的交辦清單
    const added = gitLines(r.dir, "diff", "--name-only", "--diff-filter=A", `${main}...${ref}`).map((f) => (/^doc\/data\/work-orders\/(WO-\d{4})[^/]*\.md$/.exec(r.prefix + f) || [])[1]).filter(Boolean);
    // 合併 commit 的說明記使用者同意合併的原話（工單到 done 時，kh order set 從這裡帶）
    const preMerge = gitOut(r.dir, "rev-parse", "HEAD");
    const m = kgit(r.dir, "merge", "--no-ff", ref, "-m", `收分支:${branch}（${d.device.name}）`, "-m", `使用者原話：「${maskEmail(said)}」`);
    if (!m.ok) {
      const conf = gitLines(r.dir, "diff", "--name-only", "--diff-filter=U");
      git(r.dir, "merge", "--abort");
      bad(`合併沒成功，已經取消（什麼都沒留下）：${conf.join("、") || (m.err || m.out).split("\n").filter(Boolean)[0]}`, "有衝突：使用者的字優先；兩邊都是使用者的字 → 兩個版本並排給他挑，不猜；程式衝突看不懂 → 交給主工程師。可以請送的那台在自己的分支合進最新主線、解好再送");
      rc = 1;
      continue;
    }
    // 3. 檢查
    // 3a. 合併進來的整段改動（合併前的主線 → 合併後）照提交檢查的規則重跑一次：分支上用 --no-verify 夾帶的東西在這裡擋
    const rc3 = rangeCheck(r.dir, preMerge, gitOut(r.dir, "rev-parse", "HEAD"));
    if (!rc3.ok) {
      git(r.dir, "reset", "--merge", "ORIG_HEAD");
      bad(`這條分支的改動沒過提交檢查的規則（分支上可能有人用 --no-verify 或在別的地方 commit，跳過了提交檢查），已經退回合併前，什麼都沒合：\n${rc3.out.split("\n").map((l) => `      ${l}`).join("\n")}`, "不要合。把上面是哪一項、哪些檔列給使用者；請送的那台照修法修好、用 kh submit 重新送（不要 --no-verify）");
      rc = 1;
      continue;
    }
    markRangeOk(r.dir, preMerge, gitOut(r.dir, "rev-parse", "HEAD"));
    const problems = [];
    const { fails } = runChecks(cfg, { quiet: true, skip: ["C14"] });
    const fresh = fails.filter((f) => !before.has(`${f.id}|${f.msg}`));
    if (fresh.length) problems.push(...fresh.map((f) => `kh check ${f.id}（合併之後才出現的）：${f.msg.split("\n").slice(0, 4).join(" ")}`));
    const old = fails.length - fresh.length;
    if (old) warn(`主線本來就有 ${old} 項 kh check 沒過（跟這條分支無關，不擋這次合併；之後要處理：kh check）`);
    const stillRed = [];
    if (r.key === "code")
      for (const k of ["test", "build"]) {
        const line = cfg.checks[k];
        if (!line) continue;
        say(`  跑 ${k}：${line}`);
        const t = runShell(line);
        // 合併前主線就是紅的（連兩次沒過）：合併後照樣跑、結果一定印出來；還是沒過不退回（分不出是不是這條分支造成的），但結束代碼不是 0
        if (redBefore.has(k)) {
          if (t.code === 0) ok(`合併前主線是紅的，合併後過了（${k}）`);
          else stillRed.push(`合併後 ${k} 還是沒過（${line}，結束代碼 ${t.code}）；主線本來就是紅的，分不出跟這條分支有沒有關係。先把主線修綠再收下一條`);
        } else if (t.code !== 0) problems.push(`${k} 沒過（${line}，結束代碼 ${t.code}）`);
      }
    for (const m of stillRed) bad(m);
    if (problems.length) {
      git(r.dir, "reset", "--merge", "ORIG_HEAD");
      bad(`合併後檢查沒過，已經退回合併前：\n      - ${problems.join("\n      - ")}`, "請送的窗口修好再送，或派主工程師看");
      rc = 1;
      continue;
    }
    if (stillRed.length) {
      redAfter.push(...stillRed);
      rc = 1;
    }
    ok(`合進 ${main}:${gitOut(r.dir, "rev-parse", "--short", "HEAD")}，${stillRed.length ? "沒有退回（主線本來就是紅的）；結束代碼不是 0" : "檢查通過"}`);
    merged.push(r.label);
    added.forEach((id) => newOrders.add(id));
    logConsent(`收分支 ${branch}(${r.label},${d.device.name})`, said);
    if (win) markControlAct(win);
    if (/^—?$/.test(d.device.first || "") && !d.device.main) updateDevice(d.device.name, 2, () => `${today()}(${branch})`);
    commitInternal(cfg, `紀錄:收分支 ${branch}（${d.device.name}）`);
    // 4. 推（另外問過才推）+ 刪分支
    const remote = hasOrigin(r.dir);
    const canPush = remote && (r.key === "notes" ? cfg.rules.autoPushNotes || !!flags.push : !!flags.push);
    if (canPush) {
      if (!(await pushMain(cfg, r))) rc = 1;
    } else if (remote) say(`  還沒推上去（推主線每次都要使用者同意）。他說可以之後：kh push --repo ${r.key} --said "<他說的字>" --window control（會順便發「已合併」、刪遠端分支）`);
    else say("  這個倉庫沒有遠端：合併進本機的主線就算完成。");
    if (refExists(r.dir, `refs/heads/${branch}`)) (git(r.dir, "branch", "-D", branch), ok(`刪掉本機分支 ${branch}`));
  }
  if (!dry && merged.length) {
    // 別台電腦不記交辦：它送來的新工單，主線的交辦清單一定對不上，由總控補登記（不補，工單批准和 kh check C21 之後會擋）
    const unlinked = [...newOrders].filter((id) => findOrder(id) && !todosForOrder(id).length);
    if (unlinked.length) {
      warn(`這條分支帶來的新工單 ${unlinked.join("、")} 對不上主線交辦清單的任何一筆（別台電腦不記交辦）。`);
      say(`    總控補登記：看 PR 說明的「還沒做完的」（那台的使用者交代的事寫在那裡）→ kh todo add --text "<使用者原話>" --window control → kh todo set T-NNNN --as order --order ${unlinked.join(" --order ")} --window control`);
      say("    不補的話，這幾張工單批准時會被交辦門檻擋；批准之後 kh check 的 C21 也會報。");
    }
    const acc = listOrders().filter((o) => o.data.status === "accepted");
    if (redAfter.length) say(`\n✖ 這次合併沒有退回，但${redAfter.map((m) => m.split("；")[0]).join("、")}：主線本來就是紅的，先把主線修綠再收下一條（這次 kh receive 的結束代碼是 1）。`);
    tail(cfg, win ? windowName(cfg, win) : "（開工中）", `${branch} 已經合併進 ${main}（${merged.join("、")}）`, acc.length ? `合進來的工單設成 done:${acc.map((o) => `kh order set ${o.id} --status done --window control`).join(";")}；還有別條就對著新的主線再看一次（kh inbox）` : "還有別條就對著新的主線再看一次（kh inbox）；PR 說明有「要記進共用記憶的規矩」就交給總控助理");
  }
  return rc;
}

// ---------- device ----------
export async function device(argv) {
  const [sub, ...rest] = argv;
  const { flags } = parseArgs(rest);
  const cfg = loadConfig();
  if (!exists(DEVICES_FILE())) die("找不到 doc/_設備.md", 1);
  if (sub === "list") {
    const list = readDevices();
    if (!list.length) say("設備表是空的（設備綁定時會加主電腦）。");
    for (const d of list) say(`  ${d.name}  ${d.role}${d.retired ? "（停用）" : ""}  第一次送：${d.first || "—"}  確認：${d.confirmed || "—"}`);
    return 0;
  }
  if (sub !== "add" && sub !== "retire") die('用法：kh device list | add --name <名字> --said "…" [--note "…"] [--window control] | retire --name <名字> --said "…" [--window control]', 2);
  needSchema(cfg);
  actor(cfg, flags, { roles: cfg.rules.receiveWindows, what: "改設備表（kh device）", gate: false, optional: true });
  needMain("改設備表");
  const name = need(flags, "name", "那台電腦的名字（跟它的標記檔、分支名一樣）");
  if (sub === "add") {
    const said = needSaid(flags, "登記設備");
    if (findDevice(name)) die(`${name} 已經在表上`, 2);
    addDevice({ name, main: false, first: "—", confirmed: `${today()}（「${maskEmail(said)}」）`, note: opt(flags, "note") });
    logConsent(`登記設備 ${name}`, said);
    ok(`設備表加了 ${name}（別台）`);
    commitInternal(cfg, `紀錄:登記設備 ${name}`);
    return 0;
  }
  const said = needSaid(flags, "停用設備");
  const d = findDevice(name);
  if (!d) die(`表上沒有 ${name}`, 2);
  if (d.main) block("主電腦不能用這個指令停用。", "換主電腦請使用者決定");
  updateDevice(name, 4, (v) => `${v ? v + ";" : ""}停用 ${today()}`);
  logConsent(`停用設備 ${name}`, said);
  ok(`${name} 標成停用（不刪列）。之後這個名字送來的分支一律先問使用者。`);
  commitInternal(cfg, `紀錄:停用設備 ${name}`);
  return 0;
}

// ---------- memory ----------
export async function memory(argv) {
  const [sub, ...rest] = argv;
  if (sub !== "sync") die("用法：kh memory sync [--check] [--window control-assistant]", 2);
  const { flags } = parseArgs(rest);
  const cfg = loadConfig();
  needSchema(cfg);
  actor(cfg, flags, { roles: ["control-assistant"], what: "共用記憶同步（kh memory sync）", gate: false, optional: true });
  // 這台設定不接 AI 工具的記憶資料夾：那一段跳過（不讀也不寫專案外面的資料夾）
  if (agentMemoryOff()) {
    say(AGENT_MEMORY_OFF);
    return 0;
  }
  if (isMain()) {
    const list = memoryOut(cfg, { check: !!flags.check });
    if (!list.length) {
      say("這個專案接的 AI 工具都沒有本機記憶資料夾（或一家都沒接）：沒有可以同步的。共用記憶的本體就是 doc/skills/_shared/記憶/ 裡的檔，任何 AI 都直接讀它。");
      return 0;
    }
    let rc = 0;
    for (const r of list) {
      if (r.missing) {
        warn(`${r.name}：這台還沒有它的本機記憶資料夾（${r.from}），沒有東西可以同步`);
        continue;
      }
      say(`${flags.check ? "[--check] 只看不寫：" : ""}${r.name} 的本機記憶 → doc/skills/_shared/記憶/：新 ${r.added}、更新 ${r.updated}、一樣 ${r.same}`);
      for (const b of r.blocked) (bad(`${b.file} 沒有複製：${b.why}`, "把值從記憶檔拿掉"), (rc = 1));
      if (r.indexChanged) say(`  索引 MEMORY.md ${flags.check ? "會" : "已經"}合併更新（共用資料夾原本有的索引行都留著）。`);
      if (!flags.check && (r.added + r.updated || r.indexChanged)) say("  改了共用記憶：告訴總控，由總控一起送分支（其他窗口下次開工會被要求重新認領）。");
    }
    return rc;
  }
  if (flags.check) {
    say("別台電腦：記憶只有一個方向（共用記憶 → 這台）。這台學到的長期規矩寫在 kh submit --memory。");
    return 0;
  }
  say("共用記憶 → 這台 AI 工具的本機記憶：");
  sayMemoryIn(memoryIn(cfg), say);
  return 0;
}

// ---------- branch（分支名由使用者取；開單後問、之後可以改名） ----------
/**
 * kh branch name WO-NNNN [--to <名字> --said "…"] --window control：
 *   沒有 --to：印建議的名字和要問使用者的那一題（什麼都不寫）；有 --to：記在工單檔頭的 branch，之後 kh submit 送這張工單的檔就用這個名字
 * kh branch rename --from <舊> --to <新> --said "…" --window control [--dry-run]：本機和遠端一起改名，工單上記的名字跟著改
 */
export async function branch(argv) {
  const [sub, ...rest] = argv;
  const { pos, flags } = parseArgs(rest);
  const cfg = loadConfig();
  needSchema(cfg);
  if (sub === "name") return branchName(cfg, pos, flags);
  if (sub === "rename") return branchRename(cfg, flags);
  die('用法：kh branch name WO-NNNN [--to <分支名> --said "…"] --window control | rename --from <舊名字> --to <新名字> --said "…" --window control [--dry-run]', 2);
}
function branchName(cfg, pos, flags) {
  const win = actor(cfg, flags, { roles: cfg.rules.gitWindows, what: "幫工單取分支名（kh branch name）", gate: !!flags.to && flags.to !== true });
  const o = findOrder(pos[0]);
  if (!o) die(`找不到工單 ${pos[0] || "（沒寫）"}。用法：kh branch name WO-NNNN [--to <分支名> --said "…"] --window control`, 2);
  const suggest = defaultBranch(cfg, o.data.lead || "engineer-lead", o.id.toLowerCase());
  const now = String(o.data.branch || "").trim();
  if (flags.to === undefined) {
    say(`${o.id}「${o.data.title || ""}」${now ? `現在記的分支名：${now}` : "還沒有取分支名"}`);
    say(`建議：${suggest}（<專案代號>-<做實作的角色 id>/<工單編號>）`);
    say("\n先問使用者這一題（照字問）：");
    say(`  ${o.id} 這張工單之後送上來的分支，名字要用「${now || suggest}」嗎？想取別的名字直接告訴我（英數、- 和 /，不要空白）。`);
    say(`他說可以或給了名字：kh branch name ${o.id} --to <名字> --said "<他的原話>" --window ${win || "control"}`);
    return 0;
  }
  if (flags.to === true) die("--to 後面要接分支名", 2);
  const to = String(flags.to).trim();
  const bp = branchNameProblem(cfg, to);
  if (bp) die(`--to：${bp}`, 2);
  const said = needSaid(flags, "幫工單取分支名");
  if (["done", "cancelled"].includes(o.data.status)) block(`${o.id} 已經是 ${o.data.status}，不用再取分支名。`, "要改的是已經送上來的分支：kh branch rename --from <舊> --to <新> --said \"…\" --window control");
  const clash = listOrders().find((x) => x.id !== o.id && String(x.data.branch || "").trim() === to && !["done", "cancelled"].includes(x.data.status));
  if (clash) block(`${clash.id} 已經記了同一個分支名 ${to}（一條分支一件事）。`, "請使用者換一個名字");
  o.data.branch = to;
  o.body = appendToSection(o.body, "紀錄", `- ${nowSec()} ${win || "control"}：分支名${now ? ` ${now} →` : ""} ${to}；使用者：「${maskEmail(said)}」`);
  saveOrder(o);
  logConsent(`工單 ${o.id} 的分支名 ${to}`, said);
  ok(`${o.id} 的分支名記成 ${to}（工單檔頭 branch）。之後 kh submit 送這張工單的檔，分支就叫這個名字。`);
  if (win) footer(cfg, win, `${o.id} 的分支名是 ${to}`, nextStep(cfg, findOrder(o.id)));
  return 0;
}
function branchRename(cfg, flags) {
  const win = actor(cfg, flags, { roles: cfg.rules.gitWindows, what: "分支改名（kh branch rename）", optional: true });
  const from = String(need(flags, "from", "現在的分支名（kh inbox 列的那個）")).trim().replace(/^origin\//, "");
  const to = String(need(flags, "to", "新的分支名（使用者取的）")).trim();
  const bp = branchNameProblem(cfg, to);
  if (bp) die(`--to：${bp}`, 2);
  if (from === cfg.mainBranch) die(`主線（${cfg.mainBranch}）不能改名`, 2);
  if (from === to) die("新名字跟舊名字一樣", 2);
  const dry = !!flags["dry-run"];
  const said = dry && (flags.said === undefined || flags.said === true || !String(flags.said).trim()) ? "" : needSaid(flags, "分支改名");
  const rs = pickRepos(cfg, opt(flags, "repo") || null);
  for (const r of rs) if (hasOrigin(r.dir)) git(r.dir, "fetch", "origin", "--prune");
  const plan = rs.map((r) => ({ r, local: refExists(r.dir, `refs/heads/${from}`), remote: hasOrigin(r.dir) && refExists(r.dir, `refs/remotes/origin/${from}`) })).filter((x) => x.local || x.remote);
  if (!plan.length) block(`找不到 ${from}（本機和遠端都沒有）。`, "kh inbox 看有哪些分支");
  const taken = rs.filter((r) => refExists(r.dir, `refs/heads/${to}`) || refExists(r.dir, `refs/remotes/origin/${to}`));
  if (taken.length) block(`${to} 已經有了（${taken.map((r) => r.label).join("、")}）。`, "請使用者換一個名字");
  const orders = listOrders().filter((o) => String(o.data.branch || "").trim() === from);
  for (const x of plan) say(`  ${x.r.label}：${from} → ${to}（${[x.local ? "本機" : "", x.remote ? "遠端" : ""].filter(Boolean).join(" + ")}）`);
  if (orders.length) say(`  工單上記的分支名跟著改：${orders.map((o) => o.id).join("、")}`);
  if (plan.some((x) => x.remote)) warn("遠端改名 = 推一條新名字的分支、再刪掉舊名字的那一條；舊名字開的 PR 會被關掉，要重新開（有 gh 會印網址；沒有就到網頁上對新名字開 PR，說明照原本那一份）");
  if (dry) {
    say("\n[--dry-run] 什麼都沒動。");
    return 0;
  }
  let rc = 0;
  for (const x of plan) {
    const r = x.r;
    if (x.local) {
      const m = git(r.dir, "branch", "-m", from, to);
      if (!m.ok) (bad(`${r.label} 本機改名失敗：${(m.err || m.out).split("\n")[0]}`), (rc = 1));
      else ok(`${r.label} 本機：${from} → ${to}`);
    }
    if (x.remote) {
      const src = x.local ? `refs/heads/${to}` : `refs/remotes/origin/${from}`;
      const p = git(r.dir, "push", "origin", `${src}:refs/heads/${to}`);
      if (!p.ok) {
        bad(`${r.label} 推新名字失敗（舊名字的分支還在遠端，沒有刪）：${(p.err || p.out).split("\n").filter(Boolean).slice(-1)[0] || ""}`, `修好連線或登入後重跑 kh branch rename --from ${from} --to ${to} --said "…"`);
        rc = 1;
        continue;
      }
      if (x.local) git(r.dir, "branch", "--set-upstream-to", `origin/${to}`, to);
      const d = git(r.dir, "push", "origin", "--delete", from);
      d.ok ? ok(`${r.label} 遠端：${from} → ${to}`) : warn(`${r.label} 遠端的新名字推上去了，舊名字 ${from} 沒刪掉：${(d.err || "").split("\n")[0]}`);
    }
  }
  for (const o of orders) {
    o.data.branch = to;
    o.body = appendToSection(o.body, "紀錄", `- ${nowSec()} ${win || "control"}：分支改名 ${from} → ${to}；使用者：「${maskEmail(said)}」`);
    saveOrder(o);
  }
  logConsent(`分支改名 ${from} → ${to}`, said);
  tail(cfg, win ? windowName(cfg, win) : "（開工中）", `${from} 已經改名成 ${to}`, isMain() ? `收的時候用新名字：kh receive --branch ${to} --said "…" --window control` : `把新名字告訴使用者 / 主電腦的總控`);
  return rc;
}
