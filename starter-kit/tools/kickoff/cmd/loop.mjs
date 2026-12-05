// loop decide / new / list / set / level：迴圈判定和迴圈文件（設計契約 §8.2）。
// 這套系統不安裝排程器：迴圈怎麼被叫起來寫在每支迴圈的 LOOP-NNN.md。這裡只管判定紀錄、文件、狀態和批准。
import fs from "node:fs";
import path from "node:path";
import { P, say, ok, die, block, exists, readText, writeText, parseArgs, need, opt, needSaid, loadConfig, needSchema, needRoot, today, now, cell, maskEmail, logConsent, parseFrontmatter, withFrontmatter, mdTables, splitRow, windowName } from "../lib/core.mjs";
import { readLoopDecisions, LOOP_HEADER } from "../lib/records.mjs";
import { findApproval } from "../lib/orders.mjs";
import { actor, footer } from "../lib/windows.mjs";

export const LOOPS_DIR = () => P("docs", "loops");
export const PORTFOLIO = () => P("docs", "loops", "LOOP_PORTFOLIO.md");
const TPL = (name) => path.join(needRoot(), "tools", "kickoff", "templates", name);
const loopFile = (id) => path.join(LOOPS_DIR(), `${id}.md`);
const stateFile = (id) => path.join(LOOPS_DIR(), `${id.replace("LOOP", "STATE")}.md`);

export function listLoops() {
  if (!exists(LOOPS_DIR())) return [];
  return fs.readdirSync(LOOPS_DIR()).filter((f) => /^LOOP-\d{3}\.md$/.test(f)).sort().map((f) => {
    const id = f.slice(0, -3);
    const { data, body, has } = parseFrontmatter(readText(loopFile(id)) || "");
    return { id, file: loopFile(id), data, body, has, hasState: exists(stateFile(id)) };
  });
}
/** 這支迴圈用過的批准：上線那一筆（approved；暫停後恢復上線會再接一筆，逗號分開）+ 每次升級的（level_approved，逗號分開） */
export const allApprovals = (l) => [...String(l.data.approved || "").split(","), ...String(l.data.level_approved || "").split(",")].map((s) => String(s || "").trim()).filter(Boolean);
/** 迴圈門檻：這個範圍（project 或 feature 資料夾名）有沒有一列判定；回缺什麼 */
export function loopGateProblems(cfg, scope) {
  const text = readText(PORTFOLIO());
  if (text == null) return ["找不到 docs/loops/LOOP_PORTFOLIO.md（迴圈總表和判定紀錄都在這個檔）"];
  const d = readLoopDecisions(text);
  if (!d.found) return d.problems;
  const row = d.rows.filter((r) => r.scope === scope).pop();
  if (!row) return [`還沒有「${scope}」的迴圈判定（做不做成迴圈都要判定一次、寫下來）：kh loop decide --scope ${scope} --a … --b … --c … --result loop|schedule|none --note "<依據>" --window planner`];
  if (!["loop", "schedule", "none"].includes(row.result)) return [`「${scope}」的迴圈判定結論不合法：${row.result}`];
  return [];
}
/** 在總表裡加一列 / 更新那一列（照表頭的字填；找不到總表就加一張） */
function portfolioRow(loop) {
  let text = readText(PORTFOLIO());
  if (text == null) return false;
  const lines = text.split(/\r?\n/);
  const approvals = allApprovals(loop).join("、") || "—（草稿，還沒批准）";
  const want = (h) => (/^(ID|編號|迴圈)$/i.test(h) ? loop.id : /^名稱$/.test(h) ? loop.data.title : /^模式$/.test(h) ? loop.data.pattern : /名稱|模式/.test(h) ? `${loop.data.title}(${loop.data.pattern})` : /狀態檔/.test(h) ? `docs/loops/${loop.id.replace("LOOP", "STATE")}.md` : /狀態/.test(h) ? loop.data.status : /級/.test(h) ? loop.data.level : /批准/.test(h) ? approvals : /多久|預算/.test(h) ? `見 ${loop.id}` : "—");
  // 「多久跑一次」「預算」兩欄 kh loop new 時填「見 LOOP-NNN」（實際的值寫在迴圈文件裡）；kh loop set 不動它們
  let headAt = -1;
  for (let i = 0; i < lines.length; i++) {
    const c = splitRow(lines[i]);
    if (c && /^(ID|編號|迴圈)$/i.test(c[0]) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] || "") && c.some((h) => /名稱|模式/.test(h))) {
      headAt = i;
      break;
    }
  }
  if (headAt < 0) {
    text = `${text.replace(/\s*$/, "")}\n\n## 迴圈總表（kh loop 維護）\n\n| ID | 名稱 / 模式 | 狀態 | 等級 | 批准 |\n|---|---|---|---|---|\n| ${loop.id} | ${cell(loop.data.title)}（${loop.data.pattern}） | ${loop.data.status} | ${loop.data.level} | ${approvals} |\n`;
    writeText(PORTFOLIO(), text);
    return true;
  }
  const header = splitRow(lines[headAt]);
  let end = headAt + 2;
  let hit = -1;
  while (end < lines.length && splitRow(lines[end])) {
    if (splitRow(lines[end])[0].replace(/`/g, "") === loop.id) hit = end;
    end++;
  }
  if (hit >= 0) {
    const old = splitRow(lines[hit]);
    lines[hit] = `| ${header.map((h, i) => (/狀態|級|批准/.test(h) || i === 0 ? cell(want(h)) : old[i] ?? "—")).join(" | ")} |`;
  } else lines.splice(end, 0, `| ${header.map((h) => cell(want(h))).join(" | ")} |`);
  writeText(PORTFOLIO(), lines.join("\n"));
  return true;
}
function saveLoop(l) {
  l.data.updated = now();
  writeText(l.file, withFrontmatter(l.data, l.body));
  // 同號的狀態檔，檔頭的 status 一起改
  const sf = stateFile(l.id);
  const st = parseFrontmatter(readText(sf) || "");
  if (st.has && st.data.status !== l.data.status) {
    st.data.status = l.data.status;
    writeText(sf, withFrontmatter(st.data, st.body));
  }
  portfolioRow(l);
}
function needLoop(id) {
  const l = listLoops().find((x) => x.id === String(id || "").toUpperCase());
  if (!l) die(`找不到 ${id}（kh loop list 看有哪些）`, 2);
  if (!l.has) block(`${l.id}.md 沒有檔頭（--- 包起來的 id / status / level …），指令讀不到它的狀態。`, "迴圈文件請用 kh loop new 產生；手寫的檔要補上檔頭");
  return l;
}
function needApproval(flags, id, what) {
  const approved = need(flags, "approved", "docs/REQUEST_LOG.md 批准表的編號，例 APPROVED-005");
  if (!/^APPROVED-\d{3}$/.test(approved)) die("批准編號格式：APPROVED-NNN", 2);
  const { row, mentions } = findApproval(approved, id);
  if (!row || !mentions) block(`docs/REQUEST_LOG.md 的批准表${row ? `有 ${approved}，但那一列沒有提到 ${id}` : `找不到 ${approved}`}。${what}要使用者當下同意，而且要有一列批准。`, `先在「Approvals」表加一列，「Feature scope approved」欄要寫 ${id}（例：docs/loops/${id} ${what}），Source 欄寫使用者原話，再重跑`);
  return approved;
}

export async function loop(argv) {
  const [sub, ...rest] = argv;
  const { flags, pos } = parseArgs(rest);
  const cfg = loadConfig();
  needSchema(cfg);
  const USAGE = '用法：kh loop decide --scope project|<feature 資料夾名> --a yes|no|unknown --b yes|no|unknown --c yes|no|unknown --result loop|schedule|none --note "<依據>" --window planner\n     kh loop new --title "…" --pattern LP-NN --window planner\n     kh loop list\n     kh loop set LOOP-NNN --status approved --approved APPROVED-NNN --said "…" --window control\n     kh loop set LOOP-NNN --status paused --note "<原因>" --window control\n     kh loop set LOOP-NNN --status retired --said "…" --window control\n     kh loop level LOOP-NNN --to L2|L3 --approved APPROVED-NNN --said "…" --window control';

  if (sub === "list") {
    const list = listLoops();
    if (!list.length) say("還沒有迴圈文件。");
    for (const l of list) say(`  ${l.id}  [${l.data.status || "?"}]  ${l.data.level || "?"}  ${l.data.title || ""}（${l.data.pattern || "?"}）  批准：${allApprovals(l).join("、") || "—"}${l.hasState ? "" : "  ✖ 沒有同號的 STATE 檔"}`);
    const d = readLoopDecisions(readText(PORTFOLIO()) || "");
    say(`\n迴圈判定紀錄：${d.rows.length} 列${d.rows.length ? "：" + d.rows.map((r) => `${r.scope} → ${r.result}`).join("、") : ""}`);
    return 0;
  }

  if (sub === "decide") {
    const win = actor(cfg, flags, { roles: ["planner"], what: "迴圈判定（kh loop decide）", optional: true });
    const scope = need(flags, "scope", "project（整個專案）或 docs/features/ 底下的資料夾名");
    if (scope !== "project" && !exists(P("docs", "features", scope))) block(`docs/features/${scope}/ 不存在。`, "--scope 寫 project，或先建好那個 feature 資料夾（spec.md、plan.md、tasks.md）", 2);
    const abc = ["a", "b", "c"].map((k) => need(flags, k, "yes / no / unknown"));
    if (abc.some((v) => !["yes", "no", "unknown"].includes(v))) die("--a --b --c 只能是 yes / no / unknown", 2);
    const result = need(flags, "result", "loop / schedule / none");
    if (!["loop", "schedule", "none"].includes(result)) die("--result 只能是 loop / schedule / none", 2);
    const note = need(flags, "note", "判定的依據：為什麼是這個結論");
    const yes = abc.filter((v) => v === "yes").length;
    if (result === "loop" && yes < 2) block(`結論是 loop，但三個特徵只有 ${yes} 個是 yes（unknown 不算）。要做成迴圈，（a）（b）（c）至少兩個 yes。`, "照迴圈包的判定方法重看一次；灰色地帶只當排程（--result schedule），或把不確定的那一項問清楚", 1);
    let text = readText(PORTFOLIO());
    if (text == null) block("找不到 docs/loops/LOOP_PORTFOLIO.md。", "從開工包把 docs/loops/LOOP_PORTFOLIO.md 複製回來", 1);
    const d = readLoopDecisions(text);
    if (!d.found) {
      const head = `| ${LOOP_HEADER.join(" | ")} |\n|${LOOP_HEADER.map(() => "---").join("|")}|\n`;
      text = /^## 迴圈判定紀錄/m.test(text) ? text.replace(/^(## 迴圈判定紀錄[^\n]*\n)/m, `$1\n${head}`) : `${text.replace(/\s*$/, "")}\n\n## 迴圈判定紀錄\n\n${head}`;
      say("  （LOOP_PORTFOLIO.md 原本沒有「迴圈判定紀錄」的表，已經補上表頭）");
    }
    const lines = text.split(/\r?\n/);
    let at = lines.findIndex((l) => (splitRow(l) || [])[0] === "日期" && (splitRow(l) || []).length >= 8);
    at += 2;
    while (at < lines.length && splitRow(lines[at])) at++;
    lines.splice(at, 0, `| ${[today(), scope, ...abc, result, cell(maskEmail(note)), win || "planner"].join(" | ")} |`);
    writeText(PORTFOLIO(), lines.join("\n"));
    ok(`記了一列迴圈判定：${scope} → ${result}（（a）${abc[0]}、（b）${abc[1]}、（c）${abc[2]}）`);
    const next = result === "loop" ? `用迴圈包規劃這支迴圈：kh loop new --title "…" --pattern LP-NN --window planner（一律 L1 出生，上線要批准）` : result === "schedule" ? "這件事只當排程：寫進規格第 20 章，時間到了由人動手；不開迴圈文件" : "不做成迴圈；繼續下一步（通用開發法 / 工單）";
    if (win) footer(cfg, win, `「${scope}」的迴圈判定是 ${result}`, `${windowName(cfg, "planner")}:${next}`);
    else say(`  下一步：${next}`);
    return 0;
  }

  if (sub === "new") {
    const win = actor(cfg, flags, { roles: ["planner"], what: "開迴圈文件（kh loop new）", optional: true });
    const title = need(flags, "title", "這支迴圈叫什麼");
    const pattern = need(flags, "pattern", "LP-01 ~ LP-12（迴圈包的模式庫）").toUpperCase();
    if (!/^LP-(0[1-9]|1[0-2])$/.test(pattern)) die("--pattern 只能是 LP-01 ~ LP-12", 2);
    const tl = readText(TPL("LOOP.template.md"));
    const ts = readText(TPL("STATE.template.md"));
    if (tl == null || ts == null) block(`找不到迴圈文件的範本（tools/kickoff/templates/${tl == null ? "LOOP.template.md" : "STATE.template.md"}）。`, "從開工包把 tools/kickoff/templates/ 的 LOOP.template.md 和 STATE.template.md 複製回來", 1);
    if (!exists(PORTFOLIO())) block("找不到 docs/loops/LOOP_PORTFOLIO.md。", "從開工包把它複製回來", 1);
    const n = String(listLoops().map((l) => +l.id.slice(5)).reduce((a, b) => Math.max(a, b), 0) + 1).padStart(3, "0");
    const id = `LOOP-${n}`;
    const map = { "{{ID}}": id, "{{LOOP_ID}}": id, "{{STATE_ID}}": `STATE-${n}`, "{{NNN}}": n, "{{TITLE}}": title.replace(/\r?\n/g, " "), "{{PATTERN}}": pattern, "{{STATUS}}": "draft", "{{LEVEL}}": "L1", "{{DATE}}": today(), "{{NOW}}": now(), "{{WINDOW}}": win || "planner", "{{PROJECT_NAME}}": cfg.project.name, "{{PROJECT_SLUG}}": cfg.project.slug };
    const fill = (t) => Object.entries(map).reduce((s, [k, v]) => s.split(k).join(v), t);
    const parsed = parseFrontmatter(fill(tl));
    const data = { ...parsed.data, id, title: map["{{TITLE}}"], pattern, status: "draft", level: "L1", approved: "", level_approved: "", created: parsed.data.created || now(), updated: now() };
    if (!data.state_file || /待填/.test(data.state_file)) data.state_file = `docs/loops/STATE-${n}.md`;
    const l = { id, file: loopFile(id), data, body: parsed.body };
    writeText(l.file, withFrontmatter(data, parsed.body));
    const st = parseFrontmatter(fill(ts));
    if (st.has) {
      if ("state_of" in st.data) st.data.state_of = `docs/loops/${id}.md`;
      st.data.status = "draft";
      writeText(stateFile(id), withFrontmatter(st.data, st.body));
    } else writeText(stateFile(id), fill(ts));
    portfolioRow(l);
    ok(`開了 ${id}（${pattern}，狀態 draft，等級 L1）和 STATE-${n}.md，並加進 LOOP_PORTFOLIO.md`);
    say("  沒批准的迴圈文件只是草稿。把 LOOP 檔每一節填完（預算、人類閘門、怎麼被叫起來都要寫），給總控問使用者。");
    if (win) footer(cfg, win, `${id} 現在是 draft / L1`, `${windowName(cfg, "planner")}把 ${id}.md 填完交給總控；使用者同意後 ${windowName(cfg, "control")}：kh loop set ${id} --status approved --approved APPROVED-NNN --said "…" --window control`);
    return 0;
  }

  if (sub === "set" || sub === "level") {
    const win = actor(cfg, flags, { roles: ["control"], what: `kh loop ${sub}` });
    const l = needLoop(pos[0]);
    if (sub === "set") {
      const st = need(flags, "status", "approved / paused / retired");
      if (!["approved", "paused", "retired"].includes(st)) die("--status 只能是 approved / paused / retired", 2);
      // 暫停是往安全的方向：只要寫原因，不用批准；上線和退役要使用者當下同意
      const said = st === "paused" ? need(flags, "note", "為什麼暫停") : needSaid(flags, st === "approved" ? "迴圈上線" : "迴圈退役");
      if (l.data.status === "retired") block(`${l.id} 已經退役了。`, "要再用就請規劃師開一支新的迴圈（kh loop new --title \"…\" --pattern LP-NN --window planner）");
      if (l.data.status === st) die(`${l.id} 已經是 ${st}`, 2);
      // 草稿還沒上線，沒有東西可以暫停；草稿不要了就刪檔（LOOP 和 STATE 兩個，總表那一列一起拿掉），不用退役
      if (l.data.status === "draft" && st !== "approved") block(`${l.id} 還是草稿（draft），沒有上線過，不能設成 ${st}。`, st === "paused" ? `草稿本來就不執行，不用暫停；要上線：kh loop set ${l.id} --status approved --approved APPROVED-NNN --said "…" --window control` : `草稿不要了就請規劃師把 docs/loops/${l.id}.md、docs/loops/${l.id.replace("LOOP", "STATE")}.md 刪掉，總表那一列一起拿掉`);
      if (st === "approved") {
        if (!l.hasState) block(`${l.id} 沒有同號的 STATE 檔。`, "迴圈文件請用 kh loop new 產生");
        const resume = l.data.status === "paused";
        const approved = needApproval(flags, l.id, resume ? "恢復上線" : "上線（L1）");
        // 暫停之後恢復上線 = 再上線一次：要新的一列批准和使用者當下的原話（舊的批准不能沿用）
        if (resume && allApprovals(l).includes(approved)) block(`${approved} 已經用在 ${l.id} 之前的上線或升級。暫停之後恢復上線要新的一列批准。`, `問使用者，同意後在 REQUEST_LOG 加「新的」一列（Feature scope approved 寫 docs/loops/${l.id} 恢復上線），再 kh loop set ${l.id} --status approved --approved APPROVED-NNN --said "<他說的字>" --window control`);
        l.data.approved = resume ? [...String(l.data.approved || "").split(",").map((s) => s.trim()).filter(Boolean), approved].join(",") : approved;
      }
      const from = l.data.status;
      l.data.status = st;
      saveLoop(l);
      if (st !== "paused") logConsent(`迴圈 ${l.id}:${from} → ${st}${st === "approved" ? `(${l.data.approved})` : ""}`, said);
      ok(`${l.id}:${from} → ${st}（等級 ${l.data.level}）`);
      footer(cfg, win, `${l.id} 現在是 ${st} / ${l.data.level}`, st === "approved" ? `照 ${l.id}.md 寫的方式把它叫起來（排程功能，或照手動重啟清單由人啟動）；它是 ${l.data.level}：只回報、不自己動手改東西` : "已經記下來；把總表和手動重啟清單對一下");
      return 0;
    }
    const said = needSaid(flags, "迴圈升級");
    const to = need(flags, "to", "L2 / L3").toUpperCase();
    if (!["L2", "L3"].includes(to)) die("--to 只能是 L2 / L3", 2);
    if (l.data.status !== "approved") block(`${l.id} 現在是 ${l.data.status}，還沒上線，不能升級。`, `先上線：kh loop set ${l.id} --status approved --approved APPROVED-NNN --said "…" --window control`);
    const order = ["L1", "L2", "L3"];
    if (order.indexOf(to) !== order.indexOf(l.data.level) + 1) block(`${l.id} 現在是 ${l.data.level}，只能一級一級升（L1 → L2 → L3）。`, `下一級是 ${order[order.indexOf(l.data.level) + 1] || "（已經是最高）"}`);
    const approved = needApproval(flags, l.id, `升級到 ${to}`);
    const used = allApprovals(l);
    if (used.includes(approved)) block(`${approved} 已經用在 ${l.id} 之前的上線或升級。每升一級都要新的一列批准。`, "問使用者，同意後在 REQUEST_LOG 加「新的」一列");
    const from = l.data.level;
    l.data.level = to;
    l.data.level_approved = [...String(l.data.level_approved || "").split(",").map((s) => s.trim()).filter(Boolean), approved].join(",");
    saveLoop(l);
    logConsent(`迴圈 ${l.id} 升級 ${from} → ${to}（${approved}）`, said);
    ok(`${l.id}:${from} → ${to}`);
    footer(cfg, win, `${l.id} 現在是 ${l.data.status} / ${to}`, `把 ${l.id}.md 的批准紀錄和 STATE 檔對一下；升級的證據（度量）留在 STATE-${l.id.slice(5)}.md`);
    return 0;
  }
  die(USAGE, 2);
}
