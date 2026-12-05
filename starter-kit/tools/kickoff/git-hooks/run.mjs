#!/usr/bin/env node
// git 的提交檢查（pre-commit）、推送檢查（pre-push）、合併前檢查（pre-merge-commit）、合併後檢查（post-merge）。
// 跟 AI 工具無關：任何人、任何工具 commit / push / merge 都會跑。
// 由 .git/hooks/<名字> 呼叫：node run.mjs <pre-commit|pre-push|pre-merge-commit|post-merge> <倉庫根目錄> [git 給的參數…]
// 規則以技能的 references/01_設計契約.md §11.2 為準：提交檢查十項、推送檢查三項、合併前檢查一項、合併後檢查一項（只提醒）。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const K = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
process.env.KICKOFF_ROOT = K;
const core = await import("../lib/core.mjs");
const W = await import("../lib/windows.mjs");
const O = await import("../lib/orders.mjs");
const T = await import("../lib/todo.mjs");

const [, , hook, repoTopArg] = process.argv;
if (!core.ROOT) process.exit(0);
const root = core.ROOT;
let cfg;
try {
  cfg = core.loadConfig(root, { soft: true });
} catch {
  process.stderr.write(`\n✖ ${core.CONFIG_FILE} 壞了（讀不到或不是合法的 JSON），檢查沒辦法跑，所以先擋下來。\n  下一步：跟 git 裡上一版比對，把設定檔修好（git checkout -- ${core.CONFIG_FILE} 可以還原），再試一次。\n\n`);
  process.exit(1);
}
const repoTop = path.resolve(repoTopArg || root);
// 這個倉庫在專案裡的前綴：程式倉庫 = ""；筆記倉庫（nested-repo 的 doc/）= "doc/"
const prefix = path.resolve(repoTop) === path.resolve(root) ? "" : `${core.rel(repoTop, root) || "doc"}/`;
const isNotes = prefix !== "";
const g = (...a) => core.git(repoTop, ...a);
const problems = [];
const notes = [];
const P = (title, lines, fix) => problems.push({ title, lines, fix });
const running = cfg.phase === "running";
// pre-commit-range <倉庫> <base> <head>：不是真的 commit，而是把「base 到 head 的全部改動」當成一次提交來檢查
// （kh receive 合併之後、kh check 的 C23 用；擋分支上用 --no-verify 夾帶的東西）
const range = hook === "pre-commit-range";
const [rangeBase, rangeHead] = range ? process.argv.slice(4, 6) : [];
// pre-commit-preview <倉庫>:kh submit 預演用。呼叫的人用 GIT_INDEX_FILE 指到一份暫存的索引（HEAD + 要送的檔），
// 規則跟 pre-commit 一樣，只是不看「主線不能直接提交」（真的送的時候會開新分支）。git 自己呼叫時一律是 pre-commit，所以這個模式繞不過任何一次真的提交。
const preview = hook === "pre-commit-preview";
if (range && !(rangeBase && rangeHead)) {
  process.stderr.write("✖ pre-commit-range 要給 <base> <head> 兩個 commit\n");
  process.exit(2);
}

const FOOTER_COMMIT = "不要用 --no-verify 繞過。逃生口只有一個，而且只對「改了產品程式但找不到工單」那一項有效：使用者當下同意後，總控 kh gate bypass（它會在 docs/ENTROPY_LOG.md 寫一筆 ENTROPY-NNN），把那一筆跟程式放在同一個 commit，放行的只有那一個 commit。其他幾項沒有逃生口，照修法做。";
function finish(what, footer = FOOTER_COMMIT) {
  for (const n of notes) process.stderr.write(`? ${n}\n`);
  if (!problems.length) process.exit(0);
  process.stderr.write(`\n✖ ${what}被擋下來了（${problems.length} 項）：\n`);
  for (const p of problems) {
    process.stderr.write(`\n  ● ${p.title}\n`);
    for (const l of p.lines || []) process.stderr.write(`      ${l}\n`);
    process.stderr.write(`    修法：${p.fix}\n`);
  }
  process.stderr.write(`\n  ${footer}\n\n`);
  process.exit(1);
}
const khInternal = process.env.KH_INTERNAL === "1";
const onProtectedMain = () => running && cfg.rules.mainProtected && core.curBranch(repoTop) === cfg.mainBranch;
const repoName = isNotes ? "筆記倉庫" : "程式倉庫";

// ======================= pre-merge-commit（合併前檢查） =======================
// git merge 要做出合併提交之前跑（git 做合併提交時不跑 pre-commit；快轉合併連這一支都不跑，只跑 post-merge）。
// 正式運作時，主線上的合併只能是 kh 自己做的（kh receive、kh catchup / 主電腦跟上遠端，都帶 KH_INTERNAL=1）。
// 在工作分支上合併（例：把主線合進自己的分支）不擋。
if (hook === "pre-merge-commit") {
  if (onProtectedMain() && !khInternal) {
    const from = g("rev-parse", "-q", "--verify", "MERGE_HEAD").out.trim();
    const name = from ? g("name-rev", "--name-only", "--no-undefined", from).out.trim() || from.slice(0, 10) : "（讀不到要合的分支）";
    P(
      `正式運作之後，${repoName}主線 ${cfg.mainBranch} 的合併只能用 kh receive：它會對設備表、重跑提交檢查、要使用者當下的原話`,
      [`要合進來的：${name}`, "為什麼：git 做合併提交時不跑提交檢查，直接 git merge 會把沒經過工單、測試、使用者同意的改動帶進主線"],
      `先取消這次合併：git merge --abort（主線還沒有多任何 commit）。要收這條分支：總控 kh inbox 看 → 使用者當下同意 → kh receive --branch <分支> --said "<使用者原話>" --window control。要把主線的新東西合進自己的工作分支：先 git switch <工作分支> 再合，那裡不擋`,
    );
  }
  finish("這次合併", "不要用 --no-verify 繞過：用了也只會讓合併後檢查印警告、kh check 的 C23 事後報出來，主線上留下一筆要使用者決定怎麼補的紀錄。");
}

// ======================= post-merge（合併後檢查） =======================
// 合併做完之後跑（快轉合併只有這一支會跑）。它擋不了，只能提醒；結束代碼一律 0。
// 只是跟上遠端的主線（合併後的主線本來就在 origin/<主線> 的歷史裡）不提醒：那是拉最新，不是合併新東西。
if (hook === "post-merge") {
  const squash = process.argv[4] === "1";
  if (!squash && onProtectedMain() && !khInternal) {
    const remoteMain = g("rev-parse", "-q", "--verify", `refs/remotes/origin/${cfg.mainBranch}`).out.trim();
    const caughtUp = remoteMain && g("merge-base", "--is-ancestor", "HEAD", remoteMain).ok;
    if (!caughtUp) {
      const orig = g("rev-parse", "-q", "--verify", "ORIG_HEAD").out.trim();
      const commits = orig ? g("log", "--oneline", "--first-parent", `${orig}..HEAD`).out.split("\n").filter(Boolean) : [];
      const w = [
        "",
        "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!",
        `⚠ 警告：${repoName}的主線 ${cfg.mainBranch} 剛被合併了，這次合併沒有經過 kh receive，沒有重跑提交檢查`,
        `  （快轉合併 git 什麼檢查都不跑，合併後檢查只能事後提醒；kh check 的 C23 會報這幾個 commit）`,
        ...commits.slice(0, 10).map((l) => `    ${l}`),
        ...(commits.length > 10 ? [`    …（共 ${commits.length} 個）`] : []),
        `  為什麼要處理：正式運作之後，主線上的改動都要走 kh submit → 使用者當下同意 → kh receive；這次的改動沒有對設備表、沒有重跑提交檢查、沒有使用者的原話。`,
        `  要撤回（還沒推送的話）：git reset --hard ORIG_HEAD`,
        `  要補救：請總控對這次合併進來的改動跑 kh check --ci，把 C23 列出的 commit 和沒過的項目給使用者，由他決定怎麼補（補工單、補測試、還原）；不要改寫已經推出去的歷史`,
        "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!",
        "",
      ];
      process.stderr.write(w.join("\n") + "\n");
    }
  }
  process.exit(0);
}

// ======================= pre-commit =======================
if (hook === "pre-commit" || range || preview) {
  const diffArgs = range ? [rangeBase, rangeHead] : ["--cached"];
  const at = range ? rangeHead : ""; // 讀「這次的版本」：真的提交讀暫存區（：path）；預演讀 head(<head>:path)
  const staged = g("diff", ...diffArgs, "--name-status", "--no-renames", "--diff-filter=ACMRD").out.split("\n").filter(Boolean).map((l) => {
    const [st, ...rest] = l.split("\t");
    const p = rest.join("\t");
    return { st: st[0], repoPath: p, path: prefix + p };
  });
  if (!staged.length) process.exit(0);
  const live = staged.filter((f) => f.st !== "D");
  const has = (p) => staged.some((f) => f.path === p);
  const rp = (p) => p.slice(prefix.length);
  const blobBuf = (repoPath) => {
    const r = spawnSync("git", ["-C", repoTop, "show", `${at}:${repoPath}`], { maxBuffer: 64 * 1024 * 1024, windowsHide: true });
    return r.status === 0 ? r.stdout : null;
  };
  // KH_INTERNAL（kh 自己做的登記、合併、基準）只在這三種情況認得，其他時候設了也照常檢查：
  //   ①這次的檔全部都是指令寫的現況檔（交辦清單、收發紀錄、設備表、對話紀錄、驗證紀錄，加上 kh order set done 登記的那張工單和它的 evidence.json）；
  //   ②這是一個合併提交（有 MERGE_HEAD；合併進來的改動由 kh receive 和 C23 對整段重跑）；
  //   ③kh baseline 的基準提交（有 doc/_基準.json，才可以順便帶設定檔和 doc/_基準.md）。
  //   預演（range、preview）一律不認。
  const KH_ONLY = [...core.BOOKKEEPING, "doc/data/specs/verify.json", "doc/data/work-orders/*.md", "doc/data/test-evidence/*/evidence.json"];
  const BASELINE_ONLY = ["doc/_基準.json", "doc/_基準.md", core.CONFIG_FILE];
  const live0 = staged.filter((f) => f.st !== "D");
  // nested-repo 的程式倉庫：基準提交只有設定檔（基準檔在筆記倉庫）。這時要設定檔的內容剛好是基準檔記的那一份（configHash）才算
  const baselineConfigOnly = () => {
    if (!staged.every((f) => f.path === core.CONFIG_FILE && f.st !== "D")) return false;
    const b = (() => {
      try {
        return JSON.parse(core.readText(path.join(root, "doc", "_基準.json")) || "");
      } catch {
        return null;
      }
    })();
    const r = spawnSync("git", ["-C", repoTop, "show", `:${core.CONFIG_FILE.slice(prefix.length)}`], { encoding: "utf8", windowsHide: true });
    try {
      return !!b && core.sealOk(b) && r.status === 0 && core.sha256(JSON.stringify(JSON.parse(r.stdout))) === b.configHash;
    } catch {
      return false;
    }
  };
  const isBaseline = (live0.some((f) => f.path === "doc/_基準.json") && staged.every((f) => core.matchAny(f.path, [...KH_ONLY, ...BASELINE_ONLY]))) || (!isNotes && baselineConfigOnly());
  const merging = !range && !preview && g("rev-parse", "-q", "--verify", "MERGE_HEAD").ok;
  const wantsInternal = !range && !preview && process.env.KH_INTERNAL === "1";
  const internal = wantsInternal && (merging || isBaseline || staged.every((f) => core.matchAny(f.path, KH_ONLY)));
  if (wantsInternal && !internal) notes.push("設了 KH_INTERNAL，但這次的檔不全是指令寫的現況檔、不是合併、也不是 kh baseline 的基準提交：照一般的提交檢查（KH_INTERNAL 只給 kh 自己用）");
  /** 這次要提交的版本（暫存區的）；不在這個倉庫的路徑讀工作資料夾的檔 */
  const indexText = (p) => {
    if (!p.startsWith(prefix) || (prefix === "" && cfg.docMode === "nested-repo" && p.startsWith("doc/"))) return core.readText(path.join(root, p));
    const b = blobBuf(rp(p));
    return b == null ? null : core.normText(b.toString("utf8"));
  };
  const headText = (p) => {
    const r = g("show", `${range ? rangeBase : "HEAD"}:${rp(p)}`);
    return r.ok ? r.out : null;
  };
  const parse = (t) => {
    try {
      return JSON.parse(t);
    } catch {
      return null;
    }
  };

  // ① 正式運作時，不能在主線上直接提交（kh 自己做的合併和登記除外）
  const branch = core.curBranch(repoTop);
  // （KH_INTERNAL 只在上面三種情況認得，所以這裡 internal 成立 = 只帶了指令寫的檔，或是合併提交）
  if (!range && !preview && running && cfg.rules.mainProtected && branch === cfg.mainBranch && !internal) {
    P(`正式運作之後，主線 ${cfg.mainBranch} 不能直接提交`, staged.slice(0, 10).map((f) => f.path), "每次更新都走分支：git 窗口用 kh submit 送分支 → 使用者當下同意 → 總控 kh receive 合併。已經暫存的改動不會不見");
  }

  // ⑧ 不該進倉庫的路徑
  const forbidden = live.filter((f) => f.path.startsWith(".kickoff/") || f.path === core.MARKER_FILE || f.path.startsWith("doc/data/scratch/") || f.path.startsWith(".spec-work/"));
  if (forbidden.length) P("這些是每台電腦自己的狀態或暫存，不能進倉庫", forbidden.map((f) => f.path), "git restore --staged <檔>；跑 kh init 讓 .gitignore 擋住它們");

  if (!internal) {
    // ② 改程式要同步程式碼地圖
    const src = staged.filter((f) => core.underAny(f.path, cfg.paths.src));
    if (src.length && !isNotes) {
      if (!has("docs/CODE_INDEX.md")) P("改了產品程式，但 docs/CODE_INDEX.md 沒有一起更新", src.slice(0, 15).map((f) => f.path), "lead 更新 docs/CODE_INDEX.md（這些檔的職責、對外介面、測試在哪），一起送");
      if (!has("docs/DEV_LOG.md")) notes.push("改了產品程式，但 docs/DEV_LOG.md 沒有一起更新（記做了什麼、為什麼）");
      // ③ 要有工單涵蓋（狀態在 red 以後）
      if (cfg.rules.requireOrderForSrc && running) {
        const orders = O.listOrders().filter((o) => O.COMMIT_OK.includes(O.realStatus(o)));
        const orphan = src.filter((f) => !orders.some((o) => core.matchAny(f.path, O.scopeSrc(o))));
        // 逃生口（kh gate bypass）：沒有工單的程式，只有「同一個 commit 新增了一筆 gate bypass 寫的 ENTROPY」時放行；沒有限時，之後的 commit 不放行
        const bypassRe = new RegExp(`^\\+## .*ENTROPY-\\d{3} — ${core.BYPASS_TITLE}`, "m");
        const entropyAdded = has("docs/ENTROPY_LOG.md") && bypassRe.test(g("diff", ...diffArgs, "-U0", "--", "docs/ENTROPY_LOG.md").out);
        if (orphan.length && entropyAdded) notes.push(`有 ${orphan.length} 個沒有工單涵蓋的產品程式改動，因為這個 commit 同時新增了一筆 kh gate bypass 的 ENTROPY 紀錄而放行（只放行這一個 commit）。記得回去補「收尾」那一行、補工單和測試。`);
        else if (orphan.length) P("這些產品程式的改動沒有任何工單涵蓋（工單要已經到 red 以後，而且 scope_src 包含它）", orphan.slice(0, 15).map((f) => f.path), "回報總控：請規劃師開工單 → 質問 → 使用者同意（APPROVED-NNN）→ 副工程師先紅 → 才改程式。已經有工單的話，檢查它的 scope_src 有沒有寫到這些檔");
      }
    }
    // ④ 改測試要有工單涵蓋（狀態在 approved 以後）
    const tests = staged.filter((f) => core.underAny(f.path, cfg.paths.tests));
    if (tests.length && !isNotes && cfg.rules.requireOrderForSrc && running) {
      const orders = O.listOrders().filter((o) => O.TESTS_COMMIT_OK.includes(O.realStatus(o)));
      const orphan = tests.filter((f) => !orders.some((o) => core.matchAny(f.path, O.scopeTests(o))));
      if (orphan.length) P("這些測試的改動沒有任何工單涵蓋（工單要已經到 approved 以後，而且 scope_tests 包含它）", orphan.slice(0, 15).map((f) => f.path), "回報總控：測試是副工程師照工單的測試計畫寫的；沒有工單就先請規劃師開");
    }

    // ⑤ 改技能（SKILL.md、人格.md、技能包、共用人格）要升版
    const touched = new Map();
    for (const f of staged) {
      const m = /^doc\/skills\/([^/]+)\/(.+)$/.exec(f.path);
      if (!m || m[1] === "_template-role") continue;
      let id = m[1];
      if (id === "_shared") {
        const sub = m[2].split("/")[0];
        if (sub !== "away" && sub !== "人格") continue;
        id = `_shared/${sub}`;
      } else if (["交接.md", "記憶.md"].includes(m[2])) continue;
      if (!touched.has(id)) touched.set(id, []);
      touched.get(id).push(f);
    }
    for (const [id, files] of touched) {
      const names = files.slice(0, 5).map((f) => f.path);
      if (id === "_shared/人格") {
        // 共用人格沒有自己的 SKILL.md：版本只認 doc/skills/README.md 版本表那一列（就算 _shared/人格/ 裡有 README.md 也不看它）
        if (files.every((f) => f.st === "A")) continue;
        const now = W.versionTableOf(indexText("doc/skills/README.md") || "")[id];
        const old = W.versionTableOf(headText("doc/skills/README.md") || "")[id];
        if (!now || (old && W.cmpVersion(now, old) <= 0)) P(`改了共用人格（doc/skills/_shared/人格/），但 doc/skills/README.md 版本表的 ${id} 沒有升版`, names, `總控助理：kh skill bump _shared/人格 --to vX.Y --note "<改了什麼>" --window control-assistant`);
        continue;
      }
      const sk = `doc/skills/${id}/SKILL.md`;
      const now = W.skillInfoText(indexText(sk));
      const old = W.skillInfoText(headText(sk));
      if (!now) {
        if (!files.every((f) => f.st === "D")) P(`${id}：找不到 ${sk}`, names, "每個技能資料夾都要有 SKILL.md");
        continue;
      }
      const owner = id.startsWith("_shared/") ? "control-assistant" : id;
      const bump = `kh skill bump ${id} --to v${old?.version ? `${old.major}.${old.minor + 1}` : "X.Y"} --note "<改了什麼>" --window ${owner}`;
      if (!now.version) P(`${sk}：第一個 # 標題結尾沒有版本號 vX.Y`, [], "標題結尾加版本號，例：# 專案總控技能（control）v1.0");
      else if (!now.changelog.includes(now.version)) P(`${sk}：改版紀錄表沒有 ${now.version} 這一列`, [], bump);
      else if (old?.version && W.cmpVersion(now.version, old.version) <= 0) P(`改了 ${id} 的技能（SKILL.md、人格.md 或技能包），但版本還是 ${old.version}`, names, bump);
    }
  }

  // ⑨ 只能由指令寫的檔，要跟指令留的紀錄對得上（kh 自己的登記也照查：KH_INTERNAL 不能拿來帶手改過的紀錄）
  {
    const cw = [];
    // 只看指令寫的兩個檔（同一個資料夾的 README.md 是說明，可以照常進 commit）；todo.json 還不存在（專案第一次 commit）就不對封條
    if (staged.some((f) => ["doc/data/todo/todo.json", "doc/data/todo/交辦清單.md"].includes(f.path) && f.st !== "D")) {
      const jt = indexText("doc/data/todo/todo.json");
      const j = jt == null ? null : parse(jt);
      if (jt == null) {
        if (indexText("doc/data/todo/交辦清單.md") != null) cw.push("有 doc/data/todo/交辦清單.md，但沒有 todo.json（交辦清單.md 是從 todo.json 自動重產的）");
      } else if (!j || !Array.isArray(j.items)) cw.push("doc/data/todo/todo.json 讀不懂（不是指令寫的格式）");
      else {
        if (!core.sealOk(j)) cw.push("doc/data/todo/todo.json 跟指令留的封條對不上（被手改過）");
        const { seal, ...db } = j;
        if (core.normText(indexText("doc/data/todo/交辦清單.md") || "") !== core.normText(T.renderTodo(db))) cw.push("doc/data/todo/交辦清單.md 跟 todo.json 對不上（其中一個被手改過）");
      }
    }
    for (const f of live.filter((x) => /^doc\/data\/test-evidence\/[^/]+\/evidence\.json$/.test(x.path) || /^doc\/data\/reviews\/plan\/[^/]+\/review\.json$/.test(x.path))) {
      const list = parse(indexText(f.path) || "");
      if (!Array.isArray(list)) {
        cw.push(`${f.path} 讀不懂（不是指令寫的格式）`);
        continue;
      }
      const at = core.sealChainBroken(list);
      if (at >= 0) cw.push(`${f.path} 第 ${at + 1} 筆跟指令留的封條對不上（被手改過，或有人手寫了一筆）`);
      // 只核對 evidence.json 和它列的輸出檔；同一個資料夾裡其他的檔（人工檢查的截圖）不管
      const cur = O.currentEvidence(list);
      const proof = ["red", "green", "verify"].map((ph) => O.lastOf(cur, ph, true)).filter(Boolean);
      for (const e of list.filter((x) => x.log)) {
        const t = e.log.startsWith(prefix) ? indexText(e.log) : null;
        if (t == null) {
          if (proof.includes(e)) cw.push(`${f.path} 列的輸出檔沒有一起進來：${e.log}`);
          continue;
        }
        const m = /^# 結束代碼[:：]\s*(-?\d+)/m.exec(t);
        if (!m || +m[1] !== e.code) cw.push(`${e.log} 記的結束代碼跟 evidence.json 那一筆（${e.code}）對不上`);
      }
    }
    const bj = live.find((f) => f.path === "doc/_基準.json");
    if (!internal && staged.some((f) => f.path === "doc/_基準.json")) cw.push("doc/_基準.json 只能由 kh baseline 寫和提交（這次不是 kh 自己的登記）");
    else if (bj && !core.sealOk(parse(indexText("doc/_基準.json") || ""))) cw.push("doc/_基準.json 跟指令留的封條對不上（被手改過）：基準檔只能由 kh baseline 寫");
    if (live.some((f) => f.path === "doc/data/specs/verify.json") && !core.sealOk(parse(indexText("doc/data/specs/verify.json") || ""))) cw.push("doc/data/specs/verify.json 跟指令留的封條對不上（被手改過）：重跑 kh spec verify");
    if (cw.length) P("只能由指令寫的檔，跟指令留的紀錄對不上", cw, "這些檔不要手改：交辦用 kh todo；證據用 kh test / kh review 重跑；規格驗證用 kh spec verify；基準用 kh baseline。把手改的還原（git checkout -- <檔>）再用指令做一次");
  }

  // ⑩ 規格改了，要有對得上的驗證紀錄
  if (!internal && !isNotes && live.some((f) => f.path === "PROGRAM_SPEC.md")) {
    const v = parse(indexText("doc/data/specs/verify.json") || "");
    const specHash = core.hashText(indexText("PROGRAM_SPEC.md") || "");
    if (!v || !core.sealOk(v) || v.specHash !== specHash || v.result !== "pass") P("根目錄的 PROGRAM_SPEC.md 改了，但 doc/data/specs/verify.json 對不上這一版（沒驗證、沒通過、或驗的是別的版本）", ["PROGRAM_SPEC.md"], "規格只能由規格工具發布；發布之後跑 kh spec verify，把 verify.json 一起送");
  }

  // ⑥ 金鑰 ⑦ 大檔
  const limit = (cfg.rules.bigFileMB || 50) * 1024 * 1024;
  const leaks = [];
  const bigs = [];
  const wrongSecrets = [];
  for (const f of live) {
    if (f.path.startsWith("doc/secrets/") && !/\.age$/.test(f.path) && !["doc/secrets/README.md", "doc/secrets/age-recipient.txt"].includes(f.path)) wrongSecrets.push(f.path);
    const size = +g("cat-file", "-s", `${at}:${f.repoPath}`).out.trim() || 0;
    if (size > limit) {
      bigs.push(`${f.path}(${(size / 1024 / 1024).toFixed(1)} MB)`);
      continue;
    }
    if (/\.age$/.test(f.path) || size > 2 * 1024 * 1024) continue;
    const b = blobBuf(f.repoPath);
    if (!b || core.looksBinary(b)) continue;
    const hits = core.scanSecrets(b.toString("utf8"));
    if (hits.length) leaks.push(`${f.path}:${hits.join("、")}`);
  }
  if (wrongSecrets.length) P("doc/secrets/ 只能放 *.age、age-recipient.txt、README.md", wrongSecrets, "把沒加密的檔拿出倉庫；要進倉庫就用 kh notify setup 這類指令加密");
  if (leaks.length) P("有像金鑰的字", leaks, "把值拿掉（金鑰只能加密成 doc/secrets/*.age）。如果這個值曾經 commit 或推出去過，請使用者換一把新的");
  if (bigs.length) P(`超過 ${cfg.rules.bigFileMB} MB 的檔`, bigs, cfg.optional.cloud.enabled ? "放不上 git 的大檔用 kh cloud push <路徑> 放雲端（會自動寫索引和 .gitignore）" : "大檔不要進 git；需要同步就在 kickoff.config.json 打開 optional.cloud");
  finish(range ? `合併進來的改動（${rangeBase.slice(0, 10)} → ${rangeHead.slice(0, 10)}，照提交檢查的規則重跑一次）` : preview ? "這次要送的檔（預演提交檢查，還沒有真的 commit）" : "這次提交");
}

// ======================= pre-push =======================
if (hook === "pre-push") {
  const main = `refs/heads/${cfg.mainBranch}`;
  const isMainPc = core.isMain();
  const lines = fs.readFileSync(0, "utf8").split("\n").filter(Boolean);
  for (const l of lines) {
    const [localRef, localSha, remoteRef, remoteSha] = l.split(" ");
    if (remoteRef !== main) continue;
    const zero = /^0+$/;
    // ① 不是主電腦卻推主線
    if (!isMainPc) {
      P(`這台（${core.computerName()}）不是主電腦，不能推主線 ${cfg.mainBranch}`, [`${localRef} → ${remoteRef}`], "做完的東西用 kh submit 送分支，等主電腦合併");
      continue;
    }
    // ② 刪除主線 ③ 強制推送主線
    if (zero.test(localSha)) P(`不能刪除遠端的主線 ${cfg.mainBranch}`, [], "這個操作不允許");
    else if (!zero.test(remoteSha) && !g("merge-base", "--is-ancestor", remoteSha, localSha).ok) P(`不能強制推送主線（遠端的 ${remoteSha.slice(0, 7)} 不在你要推的歷史裡）`, [], "先拉最新再推；不要 --force。遠端真的被改壞了就停下來問使用者");
  }
  finish("這次推送");
}
process.exit(0);
