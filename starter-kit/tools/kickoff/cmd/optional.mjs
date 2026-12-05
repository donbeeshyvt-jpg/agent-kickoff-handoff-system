// 三個選配：secrets（age 金鑰自我檢查）、notify(Discord)、cloud（雲端大檔案）
// 沒在 kickoff.config.json 的 optional 打開的，指令只會說「沒啟用」然後結束。
import fs from "node:fs";
import path from "node:path";
import { P, say, ok, warn, bad, die, exists, readText, writeText, readJson, writeJson, parseArgs, need, loadConfig, needRoot, isMain, needMain, computerName, safeName, homeKeyDir, run, hasTool, md5File, walk, rel, runtime, nowSec, mdTable, cell, punctPattern } from "../lib/core.mjs";
import { SECRETS_DIR, RECIPIENT_FILE, webhookFile, findAge, keyFile, publicKeyOf, recipient, encryptTo, decryptFile, isWebhookUrl, notify as sendNotify, SecretError } from "../lib/secrets.mjs";

// ---------- secrets check ----------
export async function secrets(argv) {
  if (argv[0] !== "check") die("用法：kh secrets check", 2);
  const cfg = loadConfig();
  if (!cfg.optional.age) {
    say("沒啟用金鑰加密（kickoff.config.json 的 optional.age）。");
    return 0;
  }
  let fails = 0;
  const F = (m, fix) => (bad(m, fix), fails++);
  say("== age 程式 ==");
  const age = findAge();
  age ? ok(`找得到 age`) : F("找不到 age 程式", "Windows:winget install FiloSottile.age（裝完重開終端機）；macOS:brew install age");
  say("\n== 私鑰檔（不印內容）==");
  say(`    資料夾：${homeKeyDir(cfg)}`);
  let pub = null;
  try {
    const k = keyFile(cfg);
    ok(`用的是：${path.basename(k)}`);
    const n = (readText(k) || "").split(/\r?\n/).filter((l) => l.startsWith("AGE-SECRET-KEY-")).length;
    n === 1 ? ok("裡面有一把私鑰") : F(`裡面有 ${n} 把私鑰（要剛好一把）`, "請使用者重新從密碼管理器貼一次");
    if (age) pub = publicKeyOf(k);
  } catch (e) {
    F(e instanceof SecretError ? e.message : "讀私鑰出錯");
  }
  say("\n== 私鑰配不配 ==");
  const rc = recipient();
  if (!rc) warn("倉庫還沒有公鑰（doc/secrets/age-recipient.txt）。主電腦第一次 kh notify setup 會寫。");
  else if (pub) (pub === rc ? ok("這台的私鑰跟倉庫的公鑰是同一把") : F("這台的私鑰跟倉庫的公鑰不是同一把", "請使用者貼密碼管理器裡那一把。不要產生新鑰匙、不要改公鑰檔"));
  say("\n== 試解 doc/secrets 的 .age（只看解不解得開） ==");
  const files = exists(SECRETS_DIR()) ? fs.readdirSync(SECRETS_DIR()).filter((f) => f.endsWith(".age")) : [];
  if (!files.length) say("    （還沒有加密檔）");
  for (const f of files) {
    try {
      decryptFile(cfg, path.join(SECRETS_DIR(), f));
      ok(`${f}：解得開`);
    } catch {
      F(`${f}：解不開`, "多半是它當初用別把公鑰加密：請主電腦用使用者手上的原始檔重跑 kh notify setup。不要自己想辦法解");
    }
  }
  say("\n== 這台的頻道 ==");
  if (cfg.optional.discord) (exists(webhookFile(computerName())) ? ok(`doc/secrets/discord-${safeName(computerName())}.age 在`) : warn(`這台（${computerName()}）還沒有自己的 Discord 頻道。請使用者建一個頻道和 Webhook，主電腦跑 kh notify setup`));
  say("");
  say(fails ? `✖ ${fails} 項有問題。先照修法做；做不了就停下來問使用者，不要繞。` : "✓ 都沒問題");
  return fails ? 1 : 0;
}

// ---------- notify ----------
export async function notify(argv) {
  const [sub, ...rest] = argv;
  const { flags, pos } = parseArgs(rest);
  const cfg = loadConfig();
  if (!cfg.optional.discord) {
    say("沒啟用 Discord 通知（kickoff.config.json 的 optional.discord）。");
    return 0;
  }
  if (sub === "send") {
    const text = pos[0];
    if (!text) die('用法：kh notify send "<訊息>" [--to <電腦名>]', 2);
    const to = flags.to && flags.to !== true ? String(flags.to) : computerName();
    const r = await sendNotify(cfg, text, to);
    r.sent ? ok(`發到 ${safeName(to)} 的頻道了`) : bad(`沒發：${r.reason}`);
    return r.sent ? 0 : 1;
  }
  if (sub === "setup") {
    needMain("設定通知");
    if (!cfg.optional.age) die("通知需要 optional.age 一起打開", 1);
    // 網址檔：使用者自己放在金鑰資料夾（或 --dir），檔名 <電腦名>-discord-webhook.txt，一行一個網址
    const dir = path.resolve(flags.dir && flags.dir !== true ? String(flags.dir) : homeKeyDir(cfg));
    if (!exists(dir)) die(`找不到資料夾：${dir}`, 1);
    const jobs = fs.readdirSync(dir).map((f) => ({ f, m: /^(.+)-discord-webhook\.txt$/i.exec(f) })).filter((x) => x.m);
    if (!jobs.length) die(`${dir} 裡沒有 <電腦名>-discord-webhook.txt（例 office-pc-discord-webhook.txt，裡面一行 Webhook 網址）。請使用者自己把網址存成檔案放進去；窗口不看網址。`, 1);
    let rcpt = recipient();
    try {
      const pub = publicKeyOf(keyFile(cfg));
      if (!rcpt) {
        writeText(RECIPIENT_FILE(), pub + "\n");
        rcpt = pub;
        ok("寫了公鑰 doc/secrets/age-recipient.txt（公開的，可以進倉庫）");
      } else if (pub !== rcpt) die("這台的私鑰跟倉庫的公鑰不是同一把。停下來問使用者；不要改公鑰檔、不要產生新鑰匙。", 1);
    } catch (e) {
      die(e instanceof SecretError ? e.message : String(e), 1);
    }
    let badN = 0;
    for (const { f, m } of jobs) {
      const name = safeName(m[1]);
      const src = path.join(dir, f);
      const url = (readText(src) || "").trim();
      say(`\n== ${name} ==`);
      if (!isWebhookUrl(url)) {
        bad(`${f} 裡不是 Discord Webhook 網址（內容沒印；檔案沒動）`, "要是 https://discord.com/api/webhooks/<數字>/<一串字>，一行就好");
        badN++;
        continue;
      }
      const out = webhookFile(name);
      try {
        encryptTo(out, url, rcpt);
        if (decryptFile(cfg, out).trim() !== url) throw new SecretError("解回來對不上");
      } catch (e) {
        fs.rmSync(out, { force: true });
        bad(`加密失敗（${e.message}），原檔留著`);
        badN++;
        continue;
      }
      ok(`加密好了：doc/secrets/${path.basename(out)}（解回來比對過）`);
      if (flags.keep) say("  --keep：原本的網址檔沒刪");
      else {
        fs.rmSync(src);
        ok("原本沒加密的網址檔刪掉了");
      }
    }
    say(`\n${badN ? `✖ ${badN} 個沒設定好` : "✓ 設定好了"}。改了 doc/secrets/，記得 commit 並推上去，別台電腦 kh catchup --window control 之後就能發。`);
    return badN ? 1 : 0;
  }
  die('用法：kh notify setup [--dir <資料夾>] [--keep] | kh notify send "<訊息>" [--to <電腦名>]', 2);
}

// ---------- cloud ----------
const INDEX = () => P("doc", "_大檔案索引.md");
const INDEX_HEAD = "# 大檔案索引\n\n> kh cloud push 自動維護，不要手改。這些檔放不上 git，在雲端同樣的相對位置；別台電腦用 kh cloud pull 下載。\n\n| 路徑 | 大小 | MD5 | 上傳時間 | 上傳的電腦 |\n|---|---|---|---|---|\n";
const CG_BEGIN = "# >>> kickoff-cloud（由 kh cloud push 維護，不要手改這一段）";
const CG_END = "# <<< kickoff-cloud";
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;
function readIndex() {
  const { rows } = mdTable(readText(INDEX()) || "", "路徑");
  return rows.map((r) => ({ path: r[0].replace(/`/g, ""), size: r[1], md5: r[2], at: r[3], by: r[4] }));
}
function writeIndex(rows) {
  rows.sort((a, b) => a.path.localeCompare(b.path));
  writeText(INDEX(), INDEX_HEAD + rows.map((r) => `| \`${cell(r.path)}\` | ${r.size} | ${r.md5} | ${r.at} | ${cell(r.by)} |`).join("\n") + (rows.length ? "\n" : ""));
}
function writeIgnore(cfg, rows) {
  const nested = cfg.docMode === "nested-repo";
  const file = nested ? P("doc", ".gitignore") : path.join(needRoot(), ".gitignore");
  const lines = rows.map((r) => (nested ? `/${r.path}` : `/doc/${r.path}`));
  const block = [CG_BEGIN, ...lines, CG_END].join("\n");
  const cur = readText(file) || "";
  const re = new RegExp(`${punctPattern(CG_BEGIN)}[\\s\\S]*?${CG_END.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
  const next = re.test(cur) ? cur.replace(re, block) : `${cur.replace(/\s*$/, "")}${cur.trim() ? "\n\n" : ""}${block}\n`;
  if (next !== cur) writeText(file, next);
}
/** 後端：folder（本機的雲端同步資料夾，每台電腦自己設）或 rclone（使用者自己設好的 remote） */
function backend(cfg) {
  const c = cfg.optional.cloud;
  if (c.backend === "rclone") {
    if (!c.remote) die("optional.cloud.remote 沒填（例 gdrive:my-project-doc）。rclone 的 remote 由使用者自己用 rclone config 設好。", 1);
    if (!hasTool("rclone", "version")) die("找不到 rclone", 1);
    const R = (p) => `${c.remote.replace(/\/+$/, "")}/${p}`;
    return {
      name: `rclone ${c.remote}`,
      put: (abs, p) => run("rclone", ["copyto", abs, R(p)]).ok,
      get: (p, abs) => run("rclone", ["copyto", R(p), abs]).ok,
      has: (p) => run("rclone", ["lsf", R(p)]).out.trim() !== "",
      ls: (p) => run("rclone", ["lsf", R(p || "")]).out.split("\n").filter(Boolean),
    };
  }
  const local = readJson(runtime("cloud.json"))?.folder;
  if (!local) die('這台還沒設定雲端同步資料夾。請使用者告訴你那個資料夾在這台的位置，再跑：kh cloud setup --folder "<路徑>"（每台電腦各設一次，不進倉庫）', 1);
  if (!exists(local)) die(`雲端同步資料夾不在：${local}`, 1);
  const L = (p) => path.join(local, ...p.split("/"));
  return {
    name: `資料夾 ${local}`,
    put: (abs, p) => (fs.mkdirSync(path.dirname(L(p)), { recursive: true }), fs.copyFileSync(abs, L(p)), true),
    get: (p, abs) => (fs.mkdirSync(path.dirname(abs), { recursive: true }), fs.copyFileSync(L(p), abs), true),
    has: (p) => exists(L(p)),
    ls: (p) => (exists(L(p || "")) ? fs.readdirSync(L(p || ""), { withFileTypes: true }).map((e) => e.name + (e.isDirectory() ? "/" : "")) : []),
  };
}
export async function cloud(argv) {
  const [sub, ...rest] = argv;
  const { flags, pos } = parseArgs(rest);
  const cfg = loadConfig();
  if (!cfg.optional.cloud.enabled) {
    say("沒啟用雲端大檔案（kickoff.config.json 的 optional.cloud.enabled）。");
    return 0;
  }
  const dry = !!flags["dry-run"];
  const docRoot = P("doc");
  if (sub === "setup") {
    const folder = path.resolve(need(flags, "folder", "這台電腦上雲端同步資料夾的位置"));
    if (!exists(folder)) die(`找不到資料夾：${folder}`, 1);
    writeJson(runtime("cloud.json"), { folder, at: nowSec() });
    ok(`這台的雲端同步資料夾：${folder}（只記在這台，不進倉庫）`);
    return 0;
  }
  const be = backend(cfg);
  if (sub === "ls") {
    const p = (pos[0] || "").replace(/\\/g, "/").replace(/^doc\//, "");
    const list = be.ls(p);
    say(`雲端 /${p}:${list.length} 個（${be.name}）`);
    list.forEach((l) => say(`  ${l}`));
    return 0;
  }
  if (sub === "status") {
    const rows = readIndex();
    if (!rows.length) {
      say("索引是空的（doc/_大檔案索引.md），雲端還沒有登記大檔案。");
      return 0;
    }
    let off = 0;
    for (const r of rows) {
      const abs = path.join(docRoot, ...r.path.split("/"));
      const local = !exists(abs) ? "這台沒有" : md5File(abs) === r.md5 ? "一樣" : "這台的不一樣";
      const remote = be.has(r.path) ? "雲端有" : "雲端沒有";
      if (local !== "一樣" || remote !== "雲端有") off++;
      say(`  ${local === "一樣" && remote === "雲端有" ? "✓" : "?"} ${r.path}(${r.size})：${local}、${remote}`);
    }
    say(off ? `\n${off} 個要處理：這台沒有的跑 kh cloud pull；雲端沒有或不一樣的問上傳的那台。` : "\n✓ 都對得上");
    return 0;
  }
  if (sub === "pull") {
    let n = 0;
    let failed = 0;
    for (const r of readIndex()) {
      const abs = path.join(docRoot, ...r.path.split("/"));
      if (exists(abs) && md5File(abs) === r.md5) continue;
      if (!be.has(r.path)) {
        bad(`${r.path}：雲端沒有`, "問上傳的那台（索引寫的是 " + r.by + "）");
        failed++;
        continue;
      }
      if (exists(abs)) {
        warn(`${r.path}：這台有一份不一樣的，沒有覆蓋（確定要用雲端版就先把這台的移走）`);
        failed++;
        continue;
      }
      say(`  ${dry ? "[--dry-run] 會下載" : "下載"} ${r.path}(${r.size})`);
      if (!dry) {
        be.get(r.path, abs);
        if (md5File(abs) !== r.md5) (bad(`${r.path}：下載回來的雜湊對不上索引`, "可能還在同步中，晚點再試"), failed++);
      }
      n++;
    }
    say(n ? `\n${dry ? "會下載" : "下載了"} ${n} 個` : failed ? "" : "這台不缺大檔案。");
    return failed ? 1 : 0;
  }
  if (sub === "push") {
    if (!pos[0]) die("用法：kh cloud push <doc/ 底下的檔案或資料夾> [--dry-run]", 2);
    const target = path.resolve(needRoot(), pos[0]);
    const relDoc = path.relative(docRoot, target).split(path.sep).join("/");
    if (relDoc.startsWith("..") || !exists(target)) die("只能上傳 doc/ 底下、存在的檔案或資料夾（雲端的結構跟 doc/ 一樣）", 2);
    const files = fs.statSync(target).isDirectory() ? walk(target, { skip: [".git"] }) : [target];
    const rows = readIndex();
    let failedUp = 0;
    for (const abs of files) {
      const p = path.relative(docRoot, abs).split(path.sep).join("/");
      const size = fs.statSync(abs).size;
      say(`  ${dry ? "[--dry-run] 會上傳" : "上傳"} ${p}(${mb(size)})`);
      if (dry) continue;
      if (!be.put(abs, p)) {
        bad(`${p}：上傳失敗`);
        failedUp++;
        continue;
      }
      const row = { path: p, size: mb(size), md5: md5File(abs), at: nowSec(), by: computerName() };
      const i = rows.findIndex((r) => r.path === p);
      i >= 0 ? (rows[i] = row) : rows.push(row);
    }
    if (!dry) {
      writeIndex(rows);
      writeIgnore(cfg, rows);
      ok(`索引和 .gitignore 更新了（${rows.length} 個大檔案）。這兩個改動要跟著 commit / 送分支。`);
    }
    return failedUp ? 1 : 0;
  }
  die('用法：kh cloud setup --folder "<路徑>" | push <路徑> [--dry-run] | pull [--dry-run] | ls [路徑] | status', 2);
}
