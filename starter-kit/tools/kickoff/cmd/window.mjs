// window list / claim / add;skill bump
import fs from "node:fs";
import path from "node:path";
import { P, say, ok, die, block, exists, readText, writeText, parseArgs, need, opt, loadConfig, needSchema, saveConfig, needWindow, windowOf, windowName, editGlobs, isMain, marker, computerName, today, nowSec, nowMs, splitList, mdTableAppend, cell, needSaid, logConsent, maskEmail, BASIC_WINDOWS, MODEL_TIER_KEYS, DEFAULT_EXTRA_TIER } from "../lib/core.mjs";
import { skillFile, skillInfo, handoffInfo, updateVersionTable, readVersionTable, SKILLS_README, AWAY_SKILL, PERSONA_DIR, skillDir, cmpVersion, claimRead, claimWrite, claimProblem, briefing, actor, footer, openedRead, openedWrite, sessionName, windowPresence, openSentence, S7_ASK, S7_ASK_KICKOFF, S8_OPEN_MODEL, S9_REOPEN } from "../lib/windows.mjs";
import { TIERS, tierLabel } from "../lib/todo.mjs";

export async function window(argv) {
  const [sub, ...rest] = argv;
  if (sub === "list") return list();
  if (sub === "claim") return claim(rest);
  if (sub === "add") return add(rest);
  if (sub === "open") return open(rest);
  die('用法：kh window list | claim <id> --window <id> [--session "<這個對話的名字>"] | open --to <id,id|all> --said "…" --window control [--dry-run] | add --id <id> --name <名稱> --roles "<戴哪幾個人格，或「領域專責」>" --edit "<glob,glob>" [--personas "<1~12，逗號分開>"] [--tier strong|mid|light] --window control [--dry-run]', 2);
}

function list() {
  const cfg = loadConfig();
  say(`窗口（${cfg.windows.length} 個；phase = ${cfg.phase}；這台 ${computerName()}${isMain() ? " = 主電腦" : " = 別台電腦"}）`);
  for (const w of cfg.windows) {
    const info = skillInfo(skillFile(w.id));
    const h = handoffInfo(w.id);
    const c = claimRead(w.id);
    const cp = c?.atMs ? claimProblem(cfg, w.id) : null;
    say(`\n  ${w.id}  ${w.name}${BASIC_WINDOWS.includes(w.id) ? "" : "（擴充）"}`);
    say(`    技能：${info ? info.version || "沒有版本號" : "還沒有 SKILL.md"}    交接最後更新：${h ? h.updated || "沒寫" : "還沒有"}`);
    say(`    最近一次認領：${c?.at ? `${c.at}(${c.computer})${cp ? "，已經沒效：要重新認領" : "，還有效"}` : "這台還沒有認領過"}`);
    if (w.id !== "control" || c?.session) say(`    對話：${windowPresence(cfg, w.id)}`);
    say(`    戴的人格：${(w.personas || []).join("、") || "（沒登記）"}    可以改：${editGlobs(w).join("、")}`);
    say(`    git：${cfg.rules.gitWindows.includes(w.id) ? "可以" : "不可以（改完告訴 " + cfg.rules.gitWindows.join(" / ") + "）"}`);
  }
  return 0;
}

/** 認領窗口：把開工簡報印進對話，並記下這次認領（.kickoff/claims/<id>.json） */
function claim(argv) {
  const { pos, flags } = parseArgs(argv);
  const cfg = loadConfig();
  needSchema(cfg);
  const id = pos[0];
  if (!id) die(`用法：kh window claim <id> --window <id>。現有：${cfg.windows.map((w) => w.id).join("、")}`, 2);
  // 不認得的選項不默默認領（例：--dry-run 沒有這個選項，帶了也會真的認領）
  const unknown = Object.keys(flags).filter((k) => !["window", "session"].includes(k));
  if (unknown.length || pos.length > 1) die(`kh window claim 不認得的選項：${[...unknown.map((k) => `--${k}`), ...pos.slice(1)].join("、")}。這個指令只收：kh window claim <id> --window <id> [--session "<這個對話的名字>"]（沒有預演，跑了就是認領）`, 2);
  // --session：這個對話的名字（總控開的窗口照開工那一句帶；自己開的可以不帶）
  if (flags.session !== undefined && (flags.session === true || !String(flags.session).trim())) die('--session 後面要接這個對話的名字，例：--session "<專案名稱>-<角色名稱>"；不知道就不要帶', 2);
  const session = flags.session === undefined ? "" : String(flags.session).trim();
  const w = needWindow(cfg, id);
  const win = need(flags, "window", `跟前面的 id 一樣：kh window claim ${id} --window ${id}`);
  if (win !== id) block(`認領的是 ${id}，但 --window 寫的是 ${win}。一個對話只扮演一個角色，不能替別的窗口認領。`, `kh window claim ${id} --window ${id}；不知道自己是哪個窗口就問使用者`, 2);
  const keep = session || claimRead(id)?.session || "";
  briefing(cfg, w, { session: keep }).forEach((l) => say(l));
  claimWrite(id, session ? { session } : {});
  return 0;
}

/**
 * 總控自己開窗口（設計契約 §16「總控自己開窗口」）：先問使用者一次（S7），他同意了才開。
 * 這個指令不會自己開對話（那是 AI 工具的事）；它印每個窗口的對話名字、開工那一句、模型怎麼選，記下這次同意和開了哪些對話。
 */
function open(argv) {
  const { pos, flags } = parseArgs(argv);
  const cfg = loadConfig();
  needSchema(cfg);
  const unknown = Object.keys(flags).filter((k) => !["window", "to", "said", "dry-run"].includes(k));
  if (unknown.length || pos.length) die(`kh window open 不認得的選項：${[...unknown.map((k) => `--${k}`), ...pos].join("、")}。用法：kh window open --to <id,id|all> --said "<使用者同意的原話>" --window control [--dry-run]`, 2);
  const win = actor(cfg, flags, { roles: ["control"], what: "自己開窗口（kh window open）" });
  const raw = need(flags, "to", `要開哪幾個窗口：id 逗號分開，總控以外全部寫 all。現有：${cfg.windows.map((w) => w.id).join("、")}`);
  const wanted = String(raw).trim() === "all" ? cfg.windows.filter((w) => w.id !== "control").map((w) => w.id) : splitList(raw);
  if (wanted.includes("control")) die("總控就是你這個對話，不用開；--to 只寫其他窗口", 2);
  if (!wanted.length) die("--to 沒有寫任何窗口", 2);
  for (const id of wanted) needWindow(cfg, id);
  const ids = [...new Set(wanted)];
  const dry = !!flags["dry-run"];
  // 預演不寫任何東西、不記紀錄，所以不要求原話；正式執行一定要使用者當下同意的原話
  const said = dry && (flags.said === undefined || flags.said === true || !String(flags.said).trim()) ? "" : needSaid(flags, "讓總控自己開窗口");
  const live = ids.filter((id) => claimRead(id)?.atMs && !claimProblem(cfg, id));
  for (const id of live) say(`  ✓ ${windowName(cfg, id)}：${windowPresence(cfg, id)}。那個對話還在就不用再開，這次跳過`);
  const list = ids.filter((id) => !live.includes(id)).map((id) => {
    const w = windowOf(cfg, id);
    // 之前在這台開過（總控開了還沒認領、或認領過但已經沒效）：那個對話可能還在，不要多開一個
    const before = openedRead()[id] || claimRead(id)?.atMs ? windowPresence(cfg, id) : "";
    return { w, session: sessionName(cfg, w), before };
  });
  if (!list.length) {
    ok("要開的窗口在這台都有有效的認領，這次沒有要開的。");
    return 0;
  }
  const away = !!marker() && !isMain();
  if (dry || !said) {
    say("先問使用者這一題（照字問；要開的角色已經填進去了）：");
    say(`  ${(cfg.phase === "running" ? S7_ASK : S7_ASK_KICKOFF).replace("<角色名稱，頓號分開>", list.map((x) => x.w.name).join("、"))}`);
    say("他說可以：帶他的原話再跑一次（不帶 --dry-run）：kh window open --to " + list.map((x) => x.w.id).join(",") + ' --said "<他的原話>" --window control');
    say("他說不可以：請他自己開新的對話，貼使用者自己開的那一句（AGENTS.md 和開工流程 §9.1 那一句，不帶 --session；下面帶 --session 的是總控開的才用），模型由他選。\n");
  }
  say(`${dry ? "[--dry-run] 會開" : "開"}這 ${list.length} 個窗口${away ? "（這台是別台電腦：你已經跑完 kh catchup 才開）" : ""}：`);
  say(`模型：${S8_OPEN_MODEL}`);
  list.forEach((x, i) => {
    const t = x.w.tier;
    say(`\n  ${i + 1}. ${x.w.name}（${x.w.id}）`);
    say(`     對話名字：${x.session}`);
    if (x.before) say(`     之前開過（${x.before}）：${S9_REOPEN}`);
    if (t !== undefined && t !== "") say(`     這個角色建議的層級：${TIERS[t] ? `${tierLabel(t)}（${t}）` : `設定檔寫的是「${t}」`}（回報準備完成之後換不換，照上面那一句判斷）`);
    say("     開工那一句（照字貼進新的對話）：");
    say(`     ${openSentence(cfg, x.w, x.session)}`);
  });
  if (dry) {
    say(`\n[--dry-run] 什麼都沒寫、沒有記紀錄。${said ? "" : '正式執行一定要帶使用者當下同意的原話：--said "<他說的字>"。'}`);
    return 0;
  }
  const at = nowSec();
  openedWrite(Object.fromEntries(list.map((x) => [x.w.id, { session: x.session, at, atMs: nowMs(), by: win, computer: computerName(), said: maskEmail(said) }])));
  logConsent(`總控自己開窗口：${list.map((x) => x.w.id).join("、")}`, said);
  say("\n下一步（照順序）：");
  say("  1. 用你的 AI 工具一個一個開新的對話（有的工具叫分支、分頁或 session），取上面的名字，開工的模型照上面那一句，貼那個窗口的開工那一句（標了「之前開過」的，那個對話還在就貼回那個對話，不要多開一個）。開不起來（工具臨時做不到）：跟使用者說，改請他自己開、貼使用者自己開的那一句（不帶 --session）。");
  say("  2. 每個窗口回報一行，就是「準備完成」。工具能把回報直接送回你就直接收；不能就請使用者貼過來，或看那個窗口的 交接.md。");
  say("  3. 到齊了：kh window list 看每一個都認領了、對話名字對、交接是今天更新的。某個窗口讀不完必讀清單：換最強，開新的對話重來。");
  say("  4. 之後由你照規劃派工（kh dispatch），窗口不會自己開始。");
  footer(cfg, win, `記下了這次同意，要開 ${list.length} 個窗口（${list.map((x) => x.w.id).join("、")}）`, "照上面的下一步開對話、等每個窗口回報準備完成，到齊了再照規劃派工");
  return 0;
}

const PERSONA_TEMPLATE = `# {{ROLE_NAME}}人格

> 最後更新：{{DATE}}

## 1. 我戴的人格

對應：{{AGENT_OS_ROLES}}

| 人格 | 檔案 | 什麼時候戴 | 戴的時候一定要做 | 做了就算失敗 |
|---|---|---|---|---|
| <!-- 填：人格名稱；對不上十二個人格就寫「領域專責」 --> | <!-- 填：doc/skills/_shared/人格/NN-名稱.md --> | <!-- 填 --> | <!-- 填 --> | <!-- 填 --> |

## 2. 帽子之間怎麼換

<!-- 填：先戴哪個、什麼訊號換下一個、不能同時戴的；只有一個人格就寫「只有一個，不用換」 -->

## 3. 我會收到和打出的旗標

<!-- 填：會從總控收到哪些旗標、自己會打出哪些；沒有就寫「沒有」 -->

## 4. 我自己的人格

沒有。

## 5. 跟其他窗口的界線

<!-- 填：第一段用兩三句寫清楚：誰派工給我、我做完交給誰、誰驗我的東西、哪些事看起來像我的其實是別人的。這一段會印在每個窗口的開工簡報裡 -->
`;

function add(argv) {
  const { flags } = parseArgs(argv);
  const cfg = loadConfig();
  needSchema(cfg);
  actor(cfg, flags, { roles: ["control"], what: "新增窗口（kh window add）", gate: false, optional: true });
  const id = need(flags, "id", "英數小寫和 -");
  const name = need(flags, "name", "顯示名稱");
  const roles = need(flags, "roles", "戴十二個人格的哪幾個；對不上寫「領域專責」並說明產出交給誰驗");
  const edit = splitList(need(flags, "edit", "這個窗口可以改的路徑 glob，逗號分開"));
  const personas = splitList(opt(flags, "personas")).map((n) => +n);
  if (personas.some((n) => !Number.isInteger(n) || n < 1 || n > 12)) die("--personas 只能是 1 ~ 12 的數字，逗號分開", 2);
  // 建議層級：只是建議誰來跑這個角色，不影響任何門檻；沒帶就是中階
  const tier = flags.tier === undefined ? DEFAULT_EXTRA_TIER : String(flags.tier === true ? "" : flags.tier).trim();
  if (!MODEL_TIER_KEYS.includes(tier)) die("--tier 只能是 strong（最強）/ mid（中階）/ light（輕量）；沒帶就是 mid", 2);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) die("id 只能用英數小寫和 -", 2);
  if (windowOf(cfg, id)) die(`已經有 ${id} 這個窗口`, 2);
  const tplDir = skillDir("_template-role");
  if (!exists(tplDir)) block("找不到範本 doc/skills/_template-role/。", "從開工包把 doc/skills/_template-role/ 複製回來再試", 1);
  const dest = skillDir(id);
  if (exists(dest)) die(`doc/skills/${id}/ 已經存在`, 1);
  const map = { "{{ROLE_ID}}": id, "{{ROLE_NAME}}": name, "{{AGENT_OS_ROLES}}": roles, "{{PERSONAS}}": personas.join("、") || "（沒有）", "{{CAN_EDIT}}": edit.join("、"), "{{PROJECT_NAME}}": cfg.project.name, "{{PROJECT_SLUG}}": cfg.project.slug, "{{DATE}}": today() };
  if (flags["dry-run"]) {
    say(`[--dry-run] 會建立 doc/skills/${id}/（SKILL.md、人格.md、交接.md、記憶.md）、doc/data/outputs/${id}/、doc/data/scratch/${id}/，並把窗口加進設定檔（建議層級 tier = ${tier}）和技能版本表。`);
    return 0;
  }
  writeRoleFiles(tplDir, dest, map);
  fs.mkdirSync(P("doc", "data", "outputs", id), { recursive: true });
  fs.mkdirSync(P("doc", "data", "scratch", id), { recursive: true });
  cfg.windows.push({ id, name, canEdit: edit, git: false, personas, requiredReads: [], tier });
  saveConfig(cfg);
  const info = skillInfo(skillFile(id));
  updateVersionTable(SKILLS_README(), id, info?.version || "v1.0", today());
  ok(`新增窗口 ${name}（${id}）：四個檔都產生了；建議層級 ${tier}（只是建議誰來跑，不影響任何門檻）`);
  say(`  下一步：打開 doc/skills/${id}/ 的四個檔（SKILL.md、人格.md、交接.md、記憶.md），把兩種記號都補完：註解 <!-- 填：… -->，和寫在字裡的「【待填】」（人格.md §5 第一段會印在每個窗口的開工簡報裡）；補完跑 kh check（C08 兩種記號都會抓）。`);
  say(`  doc/skills/README.md 的「窗口與分工」表請總控助理補一列。`);
  return 0;
}
/** 從範本資料夾產生一個角色的檔；範本沒有 人格.md 就用內建的骨架（設計契約 §6.3） */
export function writeRoleFiles(tplDir, dest, map) {
  const fill = (t) => Object.entries(map).reduce((s, [k, v]) => s.split(k).join(v), t);
  for (const f of fs.readdirSync(tplDir)) {
    const src = path.join(tplDir, f);
    if (fs.statSync(src).isFile()) writeText(path.join(dest, f), fill(readText(src)));
  }
  if (!exists(path.join(dest, "人格.md"))) writeText(path.join(dest, "人格.md"), fill(PERSONA_TEMPLATE));
}

export async function skill(argv) {
  const [sub, ...rest] = argv;
  if (sub !== "bump") die('用法：kh skill bump <id> --to vX.Y --note "<改了什麼>" --window <擁有這個技能的窗口>', 2);
  const { flags, pos } = parseArgs(rest);
  const cfg = loadConfig();
  needSchema(cfg);
  const id = pos[0];
  if (!id) die("少了技能 id（窗口 id，或 _shared/away、_shared/人格）", 2);
  const shared = id.startsWith("_shared/");
  if (shared && !["_shared/away", "_shared/人格"].includes(id)) die("共用的技能只有 _shared/away 和 _shared/人格", 2);
  if (!shared) needWindow(cfg, id);
  const owner = shared ? "control-assistant" : id;
  const win = actor(cfg, flags, { roles: [owner], what: `升版 ${id}（技能只能由擁有它的窗口改）`, optional: true });
  const to = need(flags, "to", "新版本，例 v1.1");
  const note = need(flags, "note", "改了什麼");
  if (!/^v\d+\.\d+$/.test(to)) die("版本格式是 vX.Y，例 v1.1", 2);
  // 共用人格沒有自己的 SKILL.md：版本只認 doc/skills/README.md 版本表那一列（不去找 _shared/人格/README.md）
  const file = id === "_shared/away" ? AWAY_SKILL() : id === "_shared/人格" ? null : skillFile(id);
  const info = file ? skillInfo(file) : null;
  let from;
  if (info) {
    if (!info.version) block(`${path.basename(file)} 的第一個 # 標題沒有版本號（結尾要是 vX.Y）。`, "先在標題結尾補上現在的版本，再升版", 1);
    if (cmpVersion(to, info.version) <= 0) die(`新版本 ${to} 要比現在的 ${info.version} 大`, 2);
    const text = info.text.replace(/^(# .*?)v\d+\.\d+(\s*)$/m, `$1${to}$2`);
    const appended = mdTableAppend(text, "版本", [to, today(), cell(note)]);
    if (!appended) block(`${path.basename(file)} 最後沒有「改版紀錄」表（| 版本 | 日期 | 改了什麼 |）。`, "先補上那張表再升版", 1);
    writeText(file, appended);
    from = info.version;
  } else if (id === "_shared/人格") {
    // 共用人格沒有自己的 SKILL.md：版本只記在 doc/skills/README.md 的版本表和改版紀錄
    from = readVersionTable(SKILLS_README())[id] || "v1.0";
    if (readVersionTable(SKILLS_README())[id] && cmpVersion(to, from) <= 0) die(`新版本 ${to} 要比現在的 ${from} 大`, 2);
  } else block(`找不到 ${file}。`, "先確認這個技能的 SKILL.md 在不在", 1);
  updateVersionTable(SKILLS_README(), id, to, today());
  const readme = readText(SKILLS_README()) || "";
  const logged = mdTableAppend(readme, "日期", [today(), `\`${id}\``, `${from} → ${to}`, cell(note)]);
  if (logged) writeText(SKILLS_README(), logged);
  ok(`${id}:${from} → ${to}（${info ? "標題、改版紀錄、" : ""}doc/skills/README.md 版本表${logged ? "和改版紀錄" : ""}都改了）`);
  // 認領只算這個窗口自己的 SKILL.md / 人格.md / 記憶.md 和共用記憶索引：升的是誰的技能，誰要重新認領；共用的兩樣不影響任何窗口的認領
  const wearers = cfg.windows.filter((w) => (w.personas || []).length).map((w) => w.id);
  const effect = id === "_shared/人格" ? `這不影響任何窗口的認領（認領只算自己的四個檔和共用記憶索引）；戴這幾個人格的窗口下次開工會讀到新版：${wearers.join("、") || "（沒有）"}` : id === "_shared/away" ? "這不影響任何窗口的認領；每個窗口下次開工會讀到新版（它在每個窗口的必讀清單）" : `${id} 的 SKILL.md 改了：${id} 自己要重新認領（kh window claim ${id} --window ${id}）；其他窗口的認領不受影響`;
  say(`  ${effect}。`);
  if (win) footer(cfg, win, `${id} 升到 ${to}`, `回報總控，請他把這次技能更新送分支（kh submit --topic <主題> --window ${win}${win === "control" ? "" : ",control"} --said "…" --what "…" --checks "…"）${shared ? "" : `；你自己先重新認領：kh window claim ${id} --window ${id}`}`);
  return 0;
}
