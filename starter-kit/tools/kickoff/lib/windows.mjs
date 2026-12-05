// 窗口：技能版本、交接、認領（開工簡報）、角色限制、跟其他角色的關係。
import fs from "node:fs";
import path from "node:path";
import { P, exists, readText, writeText, readJson, writeJson, runtime, nowSec, computerName, isMain, marker, mdTable, mdSection, hashFile, hashText, nowMs, die, block, say, needWindow, windowOf, windowName, editGlobs, BASIC_WINDOWS, halfPunct, parseTime } from "./core.mjs";
import { listOrders, dispatchPlan, hasDispatch, findDispatch, nextStep, GATE_NAMES } from "./orders.mjs";
import { loadTodo, OPEN, ST, TIERS, tierLabel, openDispatchesFor, allDispatches } from "./todo.mjs";

export const skillDir = (id) => P("doc", "skills", id);
export const skillFile = (id) => P("doc", "skills", id, "SKILL.md");
export const personaFile = (id) => P("doc", "skills", id, "人格.md");
export const handoffFile = (id) => P("doc", "skills", id, "交接.md");
export const memoryFile = (id) => P("doc", "skills", id, "記憶.md");
export const SKILLS_README = () => P("doc", "skills", "README.md");
export const AWAY_SKILL = () => P("doc", "skills", "_shared", "away", "SKILL.md");
export const SHARED_INDEX = () => P("doc", "skills", "_shared", "記憶", "MEMORY.md");
export const PERSONA_DIR = "doc/skills/_shared/人格";
export const PERSONA_FILES = { 1: "01-意圖解碼者.md", 2: "02-任務架構師.md", 3: "03-規劃排程者.md", 4: "04-研究總管.md", 5: "05-領域透鏡研究員.md", 6: "06-方案提案者.md", 7: "07-最小變更實作者.md", 8: "08-紅隊驗證者.md", 9: "09-系統化除錯者.md", 10: "10-驗收實證者.md", 11: "11-綜合編織者.md", 12: "12-記憶技能策展人.md" };
export const SHARED_DISCIPLINE = ["00-執行紀律.md", "00-分流與旗標.md", "00-能力探測與降級.md", "00-專案紀錄延續.md", "00-判斷力補充.md"];

const TITLE_RE = /^# .*?v(\d+)\.(\d+)\s*$/m;
/** 讀 SKILL.md 標題的版本；回 { version:'v1.2', major, minor, changelog:[版本...], lastDate } 或 null */
export function skillInfo(file) {
  return skillInfoText(readText(file));
}
export function skillInfoText(text) {
  if (text == null) return null;
  const m = TITLE_RE.exec(text);
  const { rows } = mdTable(text, "版本");
  return {
    text,
    version: m ? `v${m[1]}.${m[2]}` : null,
    major: m ? +m[1] : null,
    minor: m ? +m[2] : null,
    changelog: rows.map((r) => r[0]),
    lastDate: rows.length ? rows[rows.length - 1][1] : null,
    lastNote: rows.length ? rows[rows.length - 1][2] : null,
  };
}
export const cmpVersion = (a, b) => {
  const pa = /v(\d+)\.(\d+)/.exec(a || "");
  const pb = /v(\d+)\.(\d+)/.exec(b || "");
  if (!pa || !pb) return 0;
  return +pa[1] - +pb[1] || +pa[2] - +pb[2];
};
/** 全部有 SKILL.md 的技能（每個窗口 + 共用的 away）現在的版本 */
export function allSkillVersions(cfg) {
  const list = cfg.windows.map((w) => ({ id: w.id, name: w.name, file: skillFile(w.id) }));
  list.push({ id: "_shared/away", name: "提交分支（共用）", file: AWAY_SKILL() });
  return list.map((s) => ({ ...s, info: skillInfo(s.file) }));
}

/** 交接.md 的「最後更新」時間（字串）與檔案修改時間 */
export function handoffInfo(id) {
  const f = handoffFile(id);
  const text = readText(f);
  if (text == null) return null;
  const m = /^>\s*最後更新[:：]\s*(.+)$/m.exec(text);
  return { text, updated: m ? m[1].trim() : null, mtime: fs.statSync(f).mtimeMs };
}

// ---------- 技能包跟著角色走（設計契約 §4.4） ----------
/** 四個技能包和開工包裡擁有它的角色 id。角色要改名字改設定檔的 name（顯示名稱），不要換 id：換了 id，開工包的技能包不會跟過去 */
export const SKILL_PACKS = { 規格包: "planner", 迴圈包: "planner", 驗證包: "product-manager", 美術包: "frontend-engineer" };
/** 這個專案裡技能包在哪個窗口資料夾（照設定檔的窗口順序找第一個有 00 開頭索引檔的）；都沒有回 null */
export function packOwner(cfg, pack) {
  const has = (id) => exists(P("doc", "skills", id, pack)) && fs.readdirSync(P("doc", "skills", id, pack)).some((n) => /^00-.*\.md$/.test(n));
  const own = cfg.windows.map((w) => w.id).find(has);
  if (own) return { id: own, configured: true };
  // 設定檔的窗口都沒有：看開工包的預設位置，再看 doc/skills/ 底下其他資料夾（角色換了 id、技能包被搬到新 id 的資料夾但設定檔沒跟上）
  const home = SKILL_PACKS[pack];
  if (home && has(home)) return { id: home, configured: false };
  const dirs = exists(P("doc", "skills")) ? fs.readdirSync(P("doc", "skills"), { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith("_")).map((d) => d.name) : [];
  const stray = dirs.find(has);
  return stray ? { id: stray, configured: false } : null;
}
/** 技能包的資料夾（相對專案根目錄）：找得到用找到的，找不到回開工包的預設位置 */
export const packDir = (cfg, pack) => `doc/skills/${packOwner(cfg, pack)?.id || SKILL_PACKS[pack]}/${pack}`;

// ---------- 必讀清單（設計契約 §6.6） ----------
export function requiredReads(cfg, w) {
  const list = ["AGENTS.md", `doc/skills/${w.id}/SKILL.md`, `doc/skills/${w.id}/人格.md`, `doc/skills/${w.id}/交接.md`, `doc/skills/${w.id}/記憶.md`, `${PERSONA_DIR}/00-執行紀律.md`];
  for (const n of w.personas || []) if (PERSONA_FILES[n]) list.push(`${PERSONA_DIR}/${PERSONA_FILES[n]}`);
  list.push(...(w.requiredReads || []), "doc/skills/_shared/記憶/MEMORY.md", "doc/skills/_shared/away/SKILL.md");
  return [...new Set(list)];
}

// ---------- 認領（.kickoff/claims/<id>.json） ----------
export const claimFile = (id) => runtime("claims", `${id}.json`);
export const claimRead = (id) => readJson(claimFile(id));
export function claimHashes(id) {
  return { skill: hashFile(skillFile(id)), persona: hashFile(personaFile(id)), memory: hashFile(memoryFile(id)), shared: hashFile(SHARED_INDEX()) };
}
export function claimWrite(id, extra = {}) {
  const old = claimRead(id) || {};
  // session（這個對話的名字）：這次有帶 --session 才換；沒帶就留著上一次記的
  const c = { ...old, ...extra, window: id, at: nowSec(), atMs: nowMs(), computer: computerName(), hashes: claimHashes(id) };
  writeJson(claimFile(id), c);
  return c;
}
// ---------- 總控自己開的窗口（.kickoff/opened.json；只記這台，設計契約 §16「總控自己開窗口」） ----------
export const openedFile = () => runtime("opened.json");
export const openedRead = () => readJson(openedFile()) || {};
export function openedWrite(entries) {
  writeJson(openedFile(), { ...openedRead(), ...entries });
}
/** 總控開窗口時給那個對話取的名字：<專案名稱>-<角色名稱>（全部窗口同一個規則）；別台電腦後面再加 -<電腦名>，每台電腦的窗口結構一樣、名字分得出是哪台 */
export const sessionName = (cfg, w) => `${cfg.project.name || cfg.project.slug}-${w.name}${marker() && !isMain() ? `-${computerName()}` : ""}`;
/** 這個對話是不是總控開的：總控開的時候記的名字跟這次認領的對話名字一樣 */
export const openedByControl = (id, session) => {
  const o = openedRead()[id];
  return !!o && !!session && o.session === session;
};
/** 別的窗口在這台的樣子（開工簡報、kh window list 用） */
export function windowPresence(cfg, id) {
  const c = claimRead(id);
  const op = openedRead()[id];
  const t = op ? (Number.isFinite(op.atMs) ? op.atMs : parseTime(op.at)) : NaN;
  if (op && op.session !== c?.session && (!c?.atMs || (Number.isFinite(t) && t > c.atMs))) return `這台：總控開了對話「${op.session}」（${op.at}），還沒認領`;
  if (c?.atMs) return `這台：${c.session ? `對話「${c.session}」，` : ""}最近一次認領 ${c.at}（${claimProblem(cfg, id) ? "已經沒效" : "還有效"}）`;
  return "這台還沒開（沒有認領過）";
}
/** 這個窗口的認領還有沒有效；有效回 null，沒效回原因 */
export function claimProblem(cfg, id) {
  const c = claimRead(id);
  if (!c || !c.atMs) return `「${windowName(cfg, id)}」在這台電腦還沒有認領（沒有拿過開工簡報）`;
  const hours = Number(cfg.rules.claimHours) || 8;
  const age = (nowMs() - c.atMs) / 3600000;
  if (age > hours) return `「${windowName(cfg, id)}」上一次認領是 ${c.at}（${age.toFixed(1)} 小時前），超過 ${hours} 小時了`;
  const nowH = claimHashes(id);
  const names = { skill: "SKILL.md", persona: "人格.md", memory: "記憶.md", shared: "共用記憶索引" };
  const changed = Object.keys(names).filter((k) => (c.hashes || {})[k] !== nowH[k]).map((k) => names[k]);
  if (changed.length) return `「${windowName(cfg, id)}」認領之後，${changed.join("、")}的內容變了（規矩更新過）`;
  return null;
}
export function needClaim(cfg, id) {
  if (cfg.phase !== "running" || !cfg.rules.readGate) return;
  const p = claimProblem(cfg, id);
  if (p) block(`${p}。認領沒有效，這個指令先不能跑。`, `重新從檔案讀一次：kh window claim ${id} --window ${id}（把印出來的開工簡報讀完，再重跑剛才的指令）`);
}
/** 記下這個窗口最後一次跑關卡指令的時間，和當下交接檔的樣子（kh submit 用它判斷交接有沒有更新） */
export function touchGate(id) {
  const c = claimRead(id) || { window: id };
  writeJson(claimFile(id), { ...c, lastGateAt: nowSec(), lastGateMs: Date.now(), handoffHashAtGate: hashFile(handoffFile(id)) });
}
/** 開工簡報用：交接可能是舊的嗎？回原因或 "" */
export function handoffMaybeOld(cfg, id, h = handoffInfo(id)) {
  if (!h) return "";
  if (cfg.phase === "running" && /開工包建立|從擴充角色範本產生/.test(h.updated || "")) return `已經正式運作（phase = running），交接還是開工包出廠的樣子（最後更新：${h.updated}）`;
  const c = claimRead(id);
  if (handoffStale(id)) return GATE_STALE(c?.lastGateAt || "?");
  return "";
}
/** 判斷條件不變（最後一次關卡指令之後交接沒變過就提醒），只把話講成照實的兩種情況 */
export const GATE_STALE = (at) => `這個窗口最後一次跑關卡指令（${at}）之後，交接沒有再變過。那之後如果還有新的進度、決定或要注意的事，交接就是舊的，先補；如果交接是在那之前剛更新、之後沒有新的事，就不用改`;
/** 顯示用：拿掉 HTML 註解，但反引號裡的（行內 `…` 和 ``` 區塊）原樣留著（；不改判斷用的 noComments） */
export function noCommentsKeepCode(text) {
  const keep = [];
  const hold = (s) => `\u0000${keep.push(s) - 1}\u0000`;
  const t = String(text || "")
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$/gm, hold)
    .replace(/`[^`\n]+`/g, hold)
    .replace(/<!--[\s\S]*?-->/g, "");
  return t.replace(/\u0000(\d+)\u0000/g, (m, i) => keep[+i]);
}
/** 交接的內容還是開工包出廠的樣子嗎？回原因或 ""。
 *  出廠的樣子 = 「最後更新」那一行還寫著「開工包建立」（或擴充角色範本的「從擴充角色範本產生」），
 *  或「做到哪」那一節第一行還是出廠的佔位文字（「開工包剛建立」「從擴充角色範本產生」開頭的那一條）。 */
export function handoffFactory(text) {
  if (text == null) return "";
  const m = /^>\s*最後更新[:：]\s*(.+)$/m.exec(text);
  const updated = m ? m[1].trim() : "";
  if (/開工包建立|從擴充角色範本產生/.test(updated)) return `「最後更新」那一行還寫著「${updated}」`;
  const first = (mdSection(text, "做到哪") || "").split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith("#")) || "";
  if (/^[-*]\s*(開工包剛建立|這個角色剛由 `?kh window add`? 從擴充角色範本產生)/.test(first)) return "「做到哪」那一節還是出廠的佔位文字";
  return "";
}
/** 總控做 kh receive / kh order set … accepted 之前：總控自己的交接要跟上一次做這兩個動作時不一樣（跟 kh submit 對其他窗口同一套做法）。
 *  還沒有「上一次」的紀錄（正式運作後第一次做）時，改成跟開工包出廠的樣子比：還是出廠的樣子就擋。
 *  extraTexts：另外也算數的交接內容（例：要合併的分支裡總控的交接）。回問題字串或 "" */
export function controlHandoffStale(cfg, id, extraTexts = []) {
  if (cfg.phase !== "running") return "";
  const c = claimRead(id);
  const cur = readText(handoffFile(id));
  if (!c?.handoffAtControlAct) {
    const texts = [cur, ...extraTexts].filter((t) => t != null);
    if (!texts.length || texts.some((t) => !handoffFactory(t))) return "";
    return `${windowName(cfg, id)}的交接還是開工包出廠的樣子，先寫上現在做到哪再收（doc/skills/${id}/交接.md：${handoffFactory(cur ?? texts[0])}；這是正式運作之後第一次收下工單 / 合併）`;
  }
  const nowH = [hashFile(handoffFile(id)), ...extraTexts.map((t) => hashText(t))].filter(Boolean);
  if (nowH.some((x) => x !== c.handoffAtControlAct)) return "";
  return `${windowName(cfg, id)}上一次做收下工單 / 合併（${c.controlActAt || "?"}）之後，doc/skills/${id}/交接.md 沒有更新過`;
}
export function markControlAct(id) {
  const c = claimRead(id) || { window: id };
  writeJson(claimFile(id), { ...c, handoffAtControlAct: hashFile(handoffFile(id)), controlActAt: nowSec() });
}
/** 這個窗口跑過關卡指令之後，交接檔有沒有更新過（內容真的不一樣才算） */
export function handoffStale(id) {
  const c = claimRead(id);
  if (!c?.lastGateMs) return false;
  return hashFile(handoffFile(id)) === c.handoffHashAtGate;
}

/**
 * 「誰在執行」：讀 --window、檢查角色、檢查認領。
 * roles：可以做這件事的窗口 id（陣列）；null = 不限。optional：還在開工階段（kickoff）時可以不帶 --window。
 * gate：是不是關卡指令（要檢查認領）。回窗口 id（或 null）。
 */
export function actor(cfg, flags, { roles = null, what, gate = true, optional = false } = {}) {
  let win = flags.window;
  if (win === undefined || win === true || !String(win).trim()) {
    if (optional && cfg.phase !== "running") return null;
    die(`少了 --window（${what}要說是哪個窗口在執行${roles ? `；只有 ${roles.join(" / ")} 可以做` : ""}）`, 2);
  }
  win = String(win).trim();
  needWindow(cfg, win);
  if (roles && !roles.includes(win)) block(`${what}只有 ${roles.map((r) => windowName(cfg, r)).join(" / ")} 可以做；你用的是 ${windowName(cfg, win)}。`, `這件事交給 ${roles.join(" / ")}：照回報單寫給總控，由總控安排。不要替別的窗口下它的指令`);
  if (gate) needClaim(cfg, win);
  return win;
}
/** 每個關卡指令成功之後的最後一行：你是誰、現在在哪、下一步是誰做什麼 */
export function footer(cfg, win, where, next) {
  if (win && windowOf(cfg, win)) touchGate(win);
  say(`\n— 你是${win ? windowName(cfg, win) : "（沒說是哪個窗口）"}|${where}|下一步：${next}`);
}
export const footerOrder = (cfg, win, o) => footer(cfg, win, `${o.id} 現在是 ${o.data.status}`, nextStep(cfg, o));

// ---------- 跟其他角色的關係（七個基本角色寫死在這張表；擴充角色讀它 人格.md 的 §5） ----------
const REL = {
  control: {
    does: "接使用者的話、解出他真正要什麼、決定派誰、派工、收回報並親自核對、整合各窗口送來的分支、問使用者要不要合併、執行合併、部署 / 發佈；統一做 git",
    not: "不自己寫大功能、不寫測試、不自己複查自己派的東西",
    from: "使用者直接交代你；沒有別的窗口派工給你",
    to: "要別人做的事用 kh dispatch 派出去；結果整理好回給使用者",
    checkedBy: "使用者（批准、收下工單、合併、推送每一次都要他當下同意）；總控助理會核對你的交辦清單有沒有漏",
    checks: "每個窗口的回報你都要親自核對（看 diff、看指令留的證據），不是聽它說做完了",
    ask: "產品上的決定問使用者；交辦、記憶、設備、待收分支問總控助理",
    others: {
      "control-assistant": "它替你記：交辦清單、總控備忘、共用記憶、待收分支清單和設備核對。它不派工、不合併；它提醒你漏掉的交辦，你要處理",
      planner: "你把需求交給它；它交回規格、迴圈判定、通用開發法、feature 文件和工單。工單要不要做由你問使用者，不是它決定",
      "product-manager": "你派它質問規劃和工單、做完成複查。它說要修改或有缺陷，你把東西派回去改；不能跳過它",
      "engineer-lead": "工單紅了之後你派它實作（綠）。它做完回報你，不自己判定完成、不 commit",
      "engineer-support": "工單批准後你先派它寫會失敗的測試（紅）；lead 做完你再派它獨立驗收",
      "frontend-engineer": "介面工單你派它當 lead 實作；別人當 lead 的介面工單，你派它做美術檢查",
    },
  },
  "control-assistant": {
    does: "所有記憶的管理（共用記憶、各窗口的交接和記憶、總控備忘）；交辦清單：記住使用者交代總控的每一件事，盯到派下去、做完、結案；技能版本表；待收分支清單和設備核對；設備表；每日摘要",
    not: "不派工、不改產品程式、不合併、不部署、不做 git",
    from: "總控（整理、核對、備清單）；每次開工自己先跑 kh todo review --window control-assistant",
    to: "核對結果和提醒寫進 docs/CONTROL_NOTES.md，並告訴總控",
    checkedBy: "總控（你的清單和備忘他會拿來用）；使用者改過的字不動",
    checks: "總控的交辦有沒有漏、每個窗口的交接和技能版本有沒有更新、送來的分支是哪台設備",
    ask: "總控；設備是不是使用者的，由總控去問使用者",
    others: {
      control: "你幫他記、提醒他；他決定和派工。你發現漏掉的交辦、卡住的工單，寫給他，不自己派",
      planner: "你不派工給它。它的交接和技能版本你會核對；共用記憶的規矩由你維護給它讀",
      "product-manager": "它提的優化建議進 docs/PRODUCT_REVIEW.md 之後，你提醒總控把它變成交辦",
      "engineer-lead": "你核對它的交接有沒有更新；它學到、大家都要遵守的規矩，總控決定後由你放進共用記憶",
      "engineer-support": "同上：核對交接、維護共用記憶給它讀",
      "frontend-engineer": "同上：核對交接、維護共用記憶給它讀",
    },
  },
  planner: {
    does: "需求訪談 → 用規格包產出唯一的 PROGRAM_SPEC.md；用迴圈包做迴圈判定和迴圈規劃；寫這個專案的通用開發法；拆成 feature 文件和開工單；給總控一份可以做到完成的路線；回應產品經理的質問並修改規劃",
    not: "不寫產品程式、不寫正式測試、不 commit",
    from: "總控（把使用者的需求交給你）",
    to: "規格、迴圈判定、通用開發法、feature 文件、工單（proposed）交回總控",
    checkedBy: "產品經理（開工前質問、每張工單的質問）；最後由使用者同意",
    checks: "你不驗別人的東西；你回覆產品經理的質問、把規劃改好",
    ask: "需求不清楚：一次一題問使用者（透過總控）；流程和排程的事問總控",
    others: {
      control: "他把需求交給你、把你的工單拿去問使用者。工單批准之後要改驗收條件，要請他退回重新規劃",
      "control-assistant": "它核對你的交接和技能版本；你不用向它回報工作",
      "product-manager": "它質問你的規劃和工單。它只提問題，改是你的事；嚴重度高的問題沒解決，你的東西過不了",
      "engineer-lead": "它照你工單的「實作步驟」做。寫到它不用猜；它發現步驟做不到，會經過總控回來找你",
      "engineer-support": "它照你工單的「測試計畫」先寫測試。驗收條件寫不出怎麼證明的，它寫不了測試",
      "frontend-engineer": "介面工單（ui: true）由它當 lead；規格的介面章和它維護的 docs/DESIGN_SYSTEM.md 要對得上",
    },
  },
  "product-manager": {
    does: "開工前對規劃提出質問，規劃師改好才放行；每張工單送批准前質問；完成後提出內部缺陷、美術缺陷、優化建議；用驗證包的四十二項方法和功能驗證紀錄做複查；可以派子代理戴指定的複查角色",
    not: "不改規格、不改程式、不改測試（只提問題和證據，改是別人的事）",
    from: "總控（派你質問、派你複查；沒有派工紀錄，kh review submit 會被擋）",
    to: "質問紀錄、複查紀錄用 kh review submit 交出去，結果回報總控",
    checkedBy: "總控核對你的紀錄；紀錄完不完整由指令檢查；你交的結論要照實寫獨立性",
    checks: "規劃師的規劃和工單（質問）；lead 和副工程師做完的成品（完成複查）；前端工程師自己當 lead 時的介面（美術檢查）",
    ask: "總控。需要使用者接受風險時，由總控去問，原話寫進紀錄",
    others: {
      control: "他派你、收你的結論。你說要修改或有缺陷，他負責派回去；你不自己找工程師改",
      "control-assistant": "你的優化建議進 docs/PRODUCT_REVIEW.md 後，它會提醒總控變成交辦",
      planner: "你質問它的規劃和工單；它回覆並修改。你不替它改",
      "engineer-lead": "你複查它做完的成品，只寫缺陷和怎麼重現；修是它的事（經過總控派回去）",
      "engineer-support": "它的驗收證據是你複查的依據之一；你不重寫它的測試，測得不夠就寫成缺陷",
      "frontend-engineer": "別人當 lead 的介面工單由它做美術檢查；它自己當 lead 時，美術檢查由你做",
    },
  },
  "engineer-lead": {
    does: "等測試先紅，再照工單寫實作讓測試通過；最小變更；更新程式碼地圖和開發紀錄",
    not: "不改測試、不自己判定完成、不推送、不 commit",
    from: "總控（工單紅了之後派你；沒有派工紀錄，kh test green 會被擋）",
    to: "kh test green 通過後回報總控；總控再派副工程師驗收",
    checkedBy: "副工程師（獨立驗收）、產品經理（完成複查）；介面的部分另外有美術檢查",
    checks: "你不驗別人的東西，也不驗自己的",
    ask: "總控。工單寫的步驟做不到、範圍不夠，回報總控，不要自己擴大範圍",
    others: {
      control: "他派你、收你的回報、統一做 git。你改完告訴他，不自己 commit",
      "control-assistant": "它核對你的交接有沒有更新",
      planner: "你照它工單的「實作步驟」做；要改驗收條件或範圍，經過總控退回給它",
      "product-manager": "它複查你做完的成品；它寫的缺陷經過總控派回來，你再修",
      "engineer-support": "它先寫測試（紅），你才能動程式；你做完由它獨立驗收。你不改它的測試",
      "frontend-engineer": "介面工單由它當 lead；一般工單由你。同一張工單只有一個 lead",
    },
  },
  "engineer-support": {
    does: "先寫會失敗的測試；lead 做完後獨立重跑驗收；重現 bug、隔離根因；測試報告",
    not: "不寫產品實作、不 commit",
    from: "總控（工單批准後派你寫紅；lead 做完派你驗收；沒有派工紀錄會被擋）",
    to: "kh test red / verify 之後回報總控",
    checkedBy: "產品經理（完成複查會看你的驗收夠不夠）；你的證據只認指令寫的紀錄",
    checks: "lead（主工程師或前端工程師）的實作：獨立重跑、找反例和邊界",
    ask: "總控。驗收條件寫不出怎麼測，回報總控請規劃師改",
    others: {
      control: "他派你、收你的回報。驗收沒過，寫清楚哪一條、怎麼重現",
      "control-assistant": "它核對你的交接有沒有更新",
      planner: "你照它工單的「測試計畫」寫測試；計畫有問題經過總控找它",
      "product-manager": "它複查時會用你的驗收證據；測得不夠它會寫成缺陷",
      "engineer-lead": "你先紅，它才能做；它做完你獨立驗收。你不寫它的實作，它不改你的測試",
      "frontend-engineer": "它當 lead 的介面工單，一樣是你先紅、它做完你驗收",
    },
  },
  "frontend-engineer": {
    does: "介面工單的實作（當那張工單的 lead）；維護設計系統；用美術包做美術檢查和 UI/UX 檢查與調整",
    not: "不改測試、不自己判定自己做的介面通過（寫的人和驗的人分開）、不 commit",
    from: "總控（介面工單紅了之後派你實作；別人當 lead 的介面工單派你做美術檢查）",
    to: "kh test green 或 kh review submit --kind ui 之後回報總控",
    checkedBy: "副工程師（獨立驗收）、產品經理（你當 lead 時的美術檢查和完成複查）",
    checks: "別人當 lead 的介面工單的美術檢查；你自己當 lead 的那張不能自己檢查",
    ask: "總控。設計方向的決定由總控去問使用者",
    others: {
      control: "他派你、收你的回報、統一做 git",
      "control-assistant": "它核對你的交接有沒有更新",
      planner: "規格的介面章要跟你維護的 docs/DESIGN_SYSTEM.md 對得上；對不上回報總控",
      "product-manager": "你當 lead 的介面，美術檢查由它做；它寫的美術缺陷經過總控派回來你再調",
      "engineer-lead": "一般工單由它當 lead、介面工單由你；它做的工單有介面時，你做美術檢查",
      "engineer-support": "你當 lead 時，一樣是它先紅、你做完它驗收",
    },
  },
};
export const roleInfo = (id) => REL[id] || null;
/** 擴充角色：讀它 人格.md 的 §5 第一段 */
export function extensionBoundary(id) {
  const t = readText(personaFile(id)) || "";
  const m = /^## 5\.[^\n]*\n([\s\S]*?)(?=\n## |$)/m.exec(t);
  const para = (m ? m[1] : "").replace(/<!--[\s\S]*?-->/g, "").split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean)[0];
  return para ? para.replace(/\s*\n\s*/g, " ") : "";
}

/** 這個窗口跟每張還沒結束的工單的關係：[{ o, waiting（在等你）, dispatched（已經派給你）, line }] */
export function ordersFor(cfg, id) {
  const wide = ["control", "control-assistant", "product-manager"].includes(id);
  const out = [];
  for (const o of listOrders()) {
    const st = o.data.status;
    if (["done", "cancelled"].includes(st)) continue;
    const plan = dispatchPlan(cfg, o);
    const dispatched = plan ? !cfg.rules.dispatchGate || hasDispatch(o, plan.to, plan.for) : false;
    const actorNow = plan ? (dispatched ? plan.to : "control") : st === "draft" ? o.data.planner : "control";
    const mine = [o.data.planner, o.data.lead, o.data.support].includes(id) || actorNow === id || (plan && plan.to === id);
    if (!mine && !wide) continue;
    const isMine = !!plan && dispatched && plan.to === id;
    out.push({ o, waiting: actorNow === id, dispatched: isMine, gate: plan ? GATE_NAMES[plan.for] : "", tier: isMine ? findDispatch(o, plan.to, plan.for)?.tier || "" : "", next: nextStep(cfg, o) });
  }
  return out;
}

// ---------- 定稿的句子（文件和指令同一句） ----------
export const S1_STRONG = "開工（新開一段對話認領一個窗口、把必讀清單一份一份讀完、照那個角色的 `SKILL.md` §0 做完）一律用最強（`strong`）的模型；讀不完必讀清單，就是這一級不夠，換最強重來，不要只讀一部分。";
export const S2_REPORT = "【開工】<角色名稱>（<id>）已認領。電腦：<名字>（主電腦 / 別台電腦）。讀了：必讀 <N> 份（沒讀完的寫哪一份、讀到哪），技能 v<X.Y>。手上：<還沒做完的事；沒有就寫「沒有」>。接下來：<一句話>。";
export const S3_RECLAIM = "改了自己的 `記憶.md` 之後，重跑一次 `kh window claim <id> --window <id>` 再收工（記憶改了，認領就失效，下一個指令會被擋）。";
export const S5_DRIFT = "交接寫的工單狀態跟【手上的工單】或 `kh order list` 對不上時，以工單現況為準，先把交接改成現況，再回報。";
export const S6_AWAY = "別台電腦每次開工：先由 git 窗口（總控）跑 `kh catchup --window control` 拿最新，其他窗口等它跑完，再各自認領。";
export const S7_ASK = "規劃做好了，要照規劃開這幾個窗口：<角色名稱，頓號分開>。可以讓我自己開嗎？可以的話：我照規劃需要的角色自己開新的對話當窗口（有的 AI 工具叫分支或分頁，不是 git 的分支），幫每個對話取名字（窗口也可以把自己的對話改成這個名字）；每個窗口開工用的模型跟你現在這個窗口一樣（你要別的就跟我說），回報準備完成之後換不換由我照當下的情況判斷；每個窗口開工先把自己的交接和記憶建好，也會知道其他窗口在哪個對話；之後一律由我這個總控派工。窗口開好會各自回報我「準備完成」，到齊了我再照規劃派工。不可以的話，我把每個窗口要貼的那一句給你，你自己開。";
/** 還在開工（phase = kickoff）時開窗口要問的那一題：規劃還沒做好（例：階段 3、4 要先開規劃師、產品經理），不能說「規劃做好了」 */
export const S7_ASK_KICKOFF = "還在開工，接下來的步驟要先開這幾個窗口：<角色名稱，頓號分開>。可以讓我自己開嗎？可以的話：我自己開新的對話當窗口（有的 AI 工具叫分支或分頁，不是 git 的分支），幫每個對話取名字（窗口也可以把自己的對話改成這個名字）；每個窗口開工用的模型跟你現在這個窗口一樣（你要別的就跟我說），回報準備完成之後換不換由我照當下的情況判斷；每個窗口開工先把自己的交接和記憶建好，也會知道其他窗口在哪個對話；之後一律由我這個總控派工。窗口開好會各自回報我「準備完成」，到齊了我再派工。不可以的話，我把每個窗口要貼的那一句給你，你自己開。";
/** 要開的窗口之前在這台開過（總控開了還沒認領、或認領過但已經沒效）：不要多開一個同角色的對話 */
export const S9_REOPEN = "那個對話還在：把下面那一句貼回那個對話就好（等於重新認領），不要再開一個；同一個角色同一時間只能有一個對話。那個對話不在了才開新的。";
export const S8_OPEN_MODEL = "總控自己開的窗口，開工用的模型以使用者正在說話的這個窗口為準（他這次討論另外說了用哪個，照他說的）；讀不完必讀清單，就換最強重來。回報準備完成之後，要不要換模型由總控照當下的情況和要做的事判斷。";
/** 總控自己開的窗口要貼的那一句（kh window open 印；設計契約 §16「總控自己開窗口」） */
export function openSentence(cfg, w, session) {
  const away = !!marker() && !isMain();
  return `你是這個專案的${w.name}（${w.id}）${away ? "，這台是別台電腦，總控已經跑完 kh catchup" : ""}。這個對話是總控開的，名字是「${session}」（你的 AI 工具能改對話的名字，就改成這個）。先讀 AGENTS.md，再跑 node tools/kickoff/kh.mjs window claim ${w.id} --window ${w.id} --session "${session}"，把印出來的開工簡報讀完，再用讀檔工具把必讀清單每一份讀完，照你的 SKILL.md §0 做完（自己的交接、記憶照它建好）。交接寫的工單狀態跟【手上的工單】或 kh order list 對不上時，以工單現況為準，先把交接改成現況，再回報。回報的格式照 AGENTS.md §0 第 4 步，回報一行給總控，這一行就是「準備完成」；之後等總控派工，不要自己開始做規劃裡的事。`;
}

const ORDER_STATUS_RE = /\b(draft|proposed|approved|red|green|rework|verified|reviewed|accepted|done|blocked|cancelled)\b/;
/** 交接「手上的工單」那一節寫的工單狀態，跟工單現況對不上的：[{ id, wrote, now }] */
export function handoffOrderDrift(id, text = readText(handoffFile(id))) {
  const sec = mdSection(text || "", "手上的工單", 2, noCommentsKeepCode) || "";
  const now = new Map(listOrders().map((o) => [o.id.toUpperCase(), o.data.status]));
  // 每一處提到都比（同一張工單在這一節寫了好幾次，哪一次對不上都列出來；同一種寫法只列一次）
  const out = [];
  const seen = new Set();
  for (const line of sec.split(/\r?\n/)) {
    for (const m of line.matchAll(/WO-\d{4}/gi)) {
      const wid = m[0].toUpperCase();
      const st = ORDER_STATUS_RE.exec(line.slice(m.index + m[0].length));
      if (!st || !now.has(wid) || now.get(wid) === st[1] || seen.has(`${wid} ${st[1]}`)) continue;
      seen.add(`${wid} ${st[1]}`);
      out.push({ id: wid, wrote: st[1], now: now.get(wid) });
    }
  }
  return out;
}
/** 必讀清單每一份的大小（位元組；不在回 -1） */
export function requiredReadSizes(cfg, w) {
  return requiredReads(cfg, w).map((f) => {
    let size = -1;
    try {
      size = fs.statSync(P(f)).size;
    } catch {}
    return { f, size };
  });
}
const kb = (n) => `${Math.max(1, Math.round(n / 1024))}KB`;

/** 開工簡報：全部當場從檔案讀出來（設計契約 §6.6）；回一行一行的字 */
export function briefing(cfg, w, { session = "" } = {}) {
  const L = [];
  const id = w.id;
  const byControl = openedByControl(w.id, session);
  const info = roleInfo(id);
  const basic = BASIC_WINDOWS.includes(id);
  L.push(`══ 開工簡報：${w.name}（${id}）══  ${nowSec()}`);
  L.push("（下面的內容全部是剛剛從檔案讀出來的。對話被壓縮、接續、換一家 AI 工具接手之後，再跑一次這個指令，不要靠對話裡的印象。）");
  L.push("", "【你是誰】");
  L.push(`- 角色：${w.name}（${id}）${basic ? "" : "，擴充角色"}`);
  if (session) L.push(`- 這個對話：「${session}」${byControl ? "（總控開的）" : ""}`);
  L.push(`- 戴的人格：${(w.personas || []).map((n) => `${n} ${String(PERSONA_FILES[n] || "?").replace(/^\d+-|\.md$/g, "")}`).join("、") || "（沒有登記；看你的 人格.md）"}`);
  if (info) L.push(`- 負責：${info.does}`, `- 不做：${info.not}`);
  // 這個角色建議的模型層級（kickoff.config.json 每個窗口的 tier；沒有這個欄位就不印）
  if (w.tier !== undefined && w.tier !== "") L.push(`- 這個角色建議的層級：${TIERS[w.tier] ? `${tierLabel(w.tier)}（${w.tier}）` : `設定檔寫的是「${w.tier}」，不是 strong / mid / light（回報總控改設定檔）`}`);
  L.push(`- 可以改：${editGlobs(w).join("、")}`);
  L.push("- 其他路徑一律不改；要別的窗口改，寫給總控轉達。產品程式和測試另外要看工單：只有那張工單的 lead / support、在它的範圍裡、狀態對，才可以改。");
  if (!cfg.rules.gitWindows.includes(id)) L.push(`- git（commit / pull / switch / push）由 ${cfg.rules.gitWindows.join(" / ")} 統一做，你不要自己做。`);

  L.push("", "【你跟其他角色的關係】");
  if (info) L.push(`- 誰派工給你：${info.from}`, `- 你做完交給誰：${info.to}`, `- 誰驗你的東西：${info.checkedBy}`, `- 你驗誰的東西：${info.checks}`, `- 有問題找誰：${info.ask}`);
  else L.push(`- （擴充角色）你的界線：${extensionBoundary(id) || "人格.md 的 §5 還沒寫；先補上，不然別的窗口不知道怎麼跟你配合"}`, "- 派工一律來自總控；做完回報總控；有問題找總控。");
  for (const o of cfg.windows) {
    if (o.id === id) continue;
    const line = info?.others?.[o.id] || (BASIC_WINDOWS.includes(o.id) ? "" : `擴充角色。它的界線：${extensionBoundary(o.id) || "（它的 人格.md §5 還沒寫）"}`);
    L.push(`- ${o.name}（${o.id}）：${line || "透過總控配合；不直接派工給它，也不替它下指令"}`);
    L.push(`    ${windowPresence(cfg, o.id)}`);
  }
  L.push(`- 每個窗口在這台的哪個對話、認領還有沒有效：kh window list（上面是這次認領當下的樣子）。${id === "control" ? "" : "要找別的窗口一律透過總控。"}`);

  L.push("", "【這台電腦和階段】");
  L.push(!marker() ? "- 這台還沒做設備綁定（在那之前一律當成別台電腦：不推主線、不合併、不部署）" : `- 這台：${computerName()}（${isMain() ? "主電腦" : "別台電腦：不推主線、不合併、不部署；做完由 git 窗口用 kh submit 送分支"}）`);
  L.push(`- 階段：${cfg.phase}${cfg.phase === "kickoff" ? "（還在開工：窗口門檻放寬；流程看 AGENTS.md）" : "（正式運作：全部門檻生效）"}`);
  if (marker() && !isMain()) L.push(`- ${S6_AWAY}`);

  L.push("", "【做到哪】（你的 交接.md 原文）");
  const h = handoffInfo(id);
  if (!h) L.push("- 找不到 交接.md");
  else {
    L.push(`- 最後更新：${h.updated || "沒寫"}`);
    const why = handoffMaybeOld(cfg, id, h);
    // 「最後一次關卡指令之後交接沒變過」那一種：話已經講了兩種情況，後面不再叫人一律先更新交接
    const gateKind = !!why && why.startsWith("這個窗口最後一次跑關卡指令");
    if (why && gateKind) L.push(`- ⚠ 交接可能是舊的：${why}。拿不準做到哪，以【手上的工單】、交辦清單、收發紀錄（kh order list、kh todo list --open、kh inbox）為準；要補就更新 doc/skills/${id}/交接.md（「最後更新」那一行也要改）。`);
    else if (why) L.push(`- ⚠ 交接可能是舊的：${why}。下面三節先別全信：以【手上的工單】、交辦清單、收發紀錄（kh order list、kh todo list --open、kh inbox）為準；弄清楚做到哪之後，先更新 doc/skills/${id}/交接.md（「最後更新」那一行也要改）。`);
    // 交接「手上的工單」寫的狀態跟工單現況對不上：逐張列出（交接只在那個窗口自己做事時才會更新，工單往後走了就會過時）
    const drift = handoffOrderDrift(id, h.text);
    if (drift.length) L.push(`- ⚠ 交接跟工單現況對不上：${drift.map((d) => `${d.id} 交接寫 ${d.wrote}，現在是 ${d.now}`).join("；")}。${S5_DRIFT}`);
    for (const sec of ["做到哪", "下一步", "手上的工單", "要注意的"]) {
      L.push(`〈${sec}〉`);
      const t = mdSection(h.text, sec, 2, noCommentsKeepCode);
      L.push(...(t ? t.split(/\r?\n/) : ["（這一節是空的）"]));
    }
  }

  L.push("", "【手上的工單】");
  const mine = ordersFor(cfg, id);
  if (mine.length && ["control", "control-assistant", "product-manager"].includes(id)) L.push("- 你這個角色看的是全專案還沒結束的工單；後面標「←」的才是派給你、在等你的。");
  if (mine.length && marker() && !isMain()) L.push("- 這台是別台電腦：工單不記在哪台做，「←」也不分電腦；哪一張在這台做，以總控的交接、總控備忘為準，在主電腦做的不要在這台派、不要在這台做。");
  if (!mine.length) L.push("- 沒有跟你有關、還沒結束的工單。");
  for (const m of mine) L.push(`- ${m.o.id} [${m.o.data.status}] ${m.o.data.title}${m.dispatched ? `  ← 已經派給你還沒做：${m.gate}${m.tier ? `（建議層級：${tierLabel(m.tier)}）` : ""}` : m.waiting ? "  ← 在等你" : ""}\n    下一步：${m.next}`);
  const db = loadTodo();
  const tasks = db.items.filter((t) => t.status === ST.task && t.to === id);
  if (tasks.length) {
    L.push("- 派給你、還沒結案的事（不需要工單的）：");
    for (const t of tasks) L.push(`    ${t.id} ${t.note || ""}（使用者原話：「${t.text}」）`);
  }

  // 每一次 kh dispatch --task 都記一筆派工紀錄；派給你、還開著的全部列出來（含派工文字全文）
  L.push("", "【派給你還沒回報的】（kh dispatch --task 派給你、總控還沒核對完的；派工文字是全文）");
  const pending = openDispatchesFor(id, db);
  if (!pending.length) L.push("- 沒有");
  else L.push("- 下面每一筆：還沒做的才要做；已經做完、回報過的，等總控核對後收（kh dispatch --received），不用重做。");
  for (const x of pending) {
    const t0 = parseTime(x.rec.at);
    const age = Number.isFinite(t0) ? Math.max(0, (nowMs() - t0) / 3600000) : null;
    L.push(`- ${x.todoId || "（沒有對應的交辦）"}  派工紀錄 ${x.rec.id}  ${x.rec.at}${age == null ? "" : `（開了 ${age < 24 ? `${age.toFixed(1)} 小時` : `${Math.floor(age / 24)} 天`}）`}（${x.rec.by || "control"} 派的）${x.rec.tier ? `  建議層級：${tierLabel(x.rec.tier)}` : ""}`);
    // 總控用 --replaces 明講取代的，新的那一筆開頭印取代了哪一筆
    if (x.rec.replaces) L.push(`    這一筆取代 ${x.rec.replaces}`);
    L.push(...String(x.rec.text || x.rec.task || "").split(/\r?\n/).map((l) => `    ${l}`));
  }

  if (["control", "control-assistant"].includes(id)) {
    const open = db.items.filter((t) => OPEN.includes(t.status));
    L.push("", `【還沒結案的交辦】${open.length} 筆`);
    for (const t of open) L.push(`- ${t.id} [${t.status}] 「${t.text}」${t.order ? ` → ${t.order}` : ""}${t.to ? ` → 派給 ${t.to}` : ""}`);
    if (!open.length) L.push("- 沒有。");
    if (id === "control") L.push('- 使用者交代新的事：當回合就 kh todo add --text "<他的原話>" --window control；還沒分類的先分類（kh todo set T-NNNN --as answered|order|task|dropped --window control）。');
    // 派出去、還開著的派工紀錄（kh dispatch --task；派給誰都列）：總控核對完那個窗口的回報才關，不會因為同一筆交辦另外派給別人就消失
    if (id === "control") {
      const out = allDispatches(db).filter((x) => x.rec.status === "open");
      L.push("", `【派出去還沒核對的】${out.length} 筆（kh dispatch --task 派出去、還沒核對完回報的派工紀錄）`);
      if (!out.length) L.push("- 沒有。");
      if (out.length && marker() && !isMain()) L.push("- 這台是別台電腦：下面是主電腦記的派工，別台不收（kh dispatch --received 回主電腦做），只當參考。");
      for (const x of out) L.push(`- ${x.rec.id}  ${x.rec.at}  派給 ${x.rec.to}${x.todoId ? `（交辦 ${x.todoId}）` : "（沒有對應的交辦）"}${x.rec.tier ? `  建議層級：${tierLabel(x.rec.tier)}` : ""}：${x.rec.task || ""}`);
      if (out.length) L.push("- 核對完那個窗口的回報、沒有下一棒要派：kh dispatch --received T-NNNN --from <派給的窗口> --window control（沒有對應交辦的、同一個窗口在同一筆交辦上開著不只一筆的，用 --received D-NNNN 逐筆收）；kh todo done、改成不做只在剩一筆、這筆交辦只派給一個窗口時一起關（不只一筆會擋）；工單全部 done 自動結案的交辦不會關，照樣要記已收到。");
    }
    else L.push("- 開工先跑：kh todo review --window control-assistant，把結果寫進 docs/CONTROL_NOTES.md 並告訴總控。");
  }

  L.push("", "【你的記憶】（記憶.md 每一條的標題）");
  const mem = (readText(memoryFile(id)) || "").split(/\r?\n/).filter((l) => /^## /.test(l)).map((l) => `- ${l.slice(3)}`);
  L.push(...(mem.length ? mem : ["- （還沒有）"]));
  // 開工包附的範例條目（標題寫著「（範例，開工後刪掉）」；半形全形都認）還在：提醒刪掉
  // 範例刪了、檔頭「最後更新」還寫著「開工包建立」（正式運作時）：提醒改檔頭
  const memHeadOld = cfg.phase === "running" && /最後更新[:：][^\n]*開工包建立/.test(readText(memoryFile(id)) || "");
  if (!mem.some((l) => halfPunct(l).replace(/\s+/g, "").includes("(範例,開工後刪掉)")) && memHeadOld) L.push(`- ⚠ 記憶.md 檔頭的「最後更新」還寫著開工包建立：改成今天（用指令查）。${S3_RECLAIM}`);
  if (mem.some((l) => halfPunct(l).replace(/\s+/g, "").includes("(範例,開工後刪掉)"))) L.push(`- ⚠ 還留著開工包的範例條目：正式運作後開工時還留著就刪（檔頭「最後更新」一起改）。${S3_RECLAIM}`);
  L.push("", "【共用記憶索引】（doc/skills/_shared/記憶/MEMORY.md；索引列的每一條都點進去讀）");
  const shared = (readText(SHARED_INDEX()) || "").split(/\r?\n/).filter((l) => l.trim());
  L.push(...(shared.length ? shared : ["- （還沒有）"]));

  const sizes = requiredReadSizes(cfg, w);
  const total = sizes.reduce((s, x) => s + Math.max(0, x.size), 0);
  L.push("", "【必讀清單】（現在就用讀檔工具一份一份讀完；指令只知道你拿到了簡報，不知道你有沒有真的讀）");
  sizes.forEach((x, i) => L.push(`  ${i + 1}. ${x.f}${x.size < 0 ? "  （這個檔不在，回報總控）" : `  ${kb(x.size)}`}`));
  const strong = String(cfg.modelTiers?.strong || "").trim();
  L.push(`  共 ${sizes.length} 份、約 ${kb(total)}。一次讀不完的檔分段讀到最後一行。${byControl ? S8_OPEN_MODEL : S1_STRONG}${strong ? `（這個專案的最強：${strong}）` : ""}`);
  const packs = mdSection(readText(skillFile(id)) || "", "2.", 2);
  L.push("", "【哪一步讀哪一份技能包】（你的 SKILL.md §2 原文）");
  L.push(...(packs ? packs.split(/\r?\n/) : ["（SKILL.md 沒有 §2，或還沒寫）"]));
  L.push("", `讀完、交接改成現況之後，${id === "control" ? "回報使用者" : "回報總控"}一行：${S2_REPORT}`);
  if (byControl) L.push(`這一行就是「準備完成」的回報；之後等總控派工，不要自己開始做規劃裡的事。${pending.length || mine.some((x) => x.dispatched) ? "上面【派給你還沒回報的】或【手上的工單】標了派給你的，就是總控已經派給你的工：回報準備完成之後照那幾筆做（已經做完、回報過的不用重做）。" : ""}`);
  L.push(`這次認領 ${Number(cfg.rules.claimHours) || 8} 小時內有效；技能、人格、記憶改了也要重新認領。${S3_RECLAIM}`);
  return L;
}

/** 更新 doc/skills/README.md 的「技能版本表」那一列（沒有那一列就加） */
export function updateVersionTable(readmeFile, id, version, date) {
  const text = readText(readmeFile);
  if (text == null) return false;
  const lines = text.split(/\r?\n/);
  let headerAt = -1;
  for (let i = 0; i < lines.length; i++) if (/^\|\s*技能\s*\|\s*版本\s*\|/.test(lines[i])) headerAt = i;
  if (headerAt < 0) return false;
  let end = headerAt + 2;
  let hit = false;
  while (end < lines.length && /^\s*\|.*\|\s*$/.test(lines[end])) {
    const c = lines[end].trim().slice(1, -1).split("|").map((s) => s.trim());
    if (c[0].replace(/`/g, "") === id) {
      lines[end] = `| \`${id}\` | ${version} | ${date} |`;
      hit = true;
    }
    end++;
  }
  if (!hit) lines.splice(end, 0, `| \`${id}\` | ${version} | ${date} |`);
  writeText(readmeFile, lines.join("\n"));
  return true;
}
export function readVersionTable(readmeFile) {
  return versionTableOf(readText(readmeFile) || "");
}
export function versionTableOf(text) {
  const { rows } = mdTable(text, "技能");
  const map = {};
  for (const r of rows) map[r[0].replace(/`/g, "")] = r[1];
  return map;
}
