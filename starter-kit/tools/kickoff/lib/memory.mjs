// 共用記憶同步。共用記憶的本體是專案裡的檔（doc/skills/_shared/記憶/），任何 AI 都直接讀它。
// 有些 AI 工具另外有自己的本機記憶資料夾：哪一家有、放在哪，寫在 tools/kickoff/agents.json 的 memory 欄；
// 這裡只是「順便對一下」（主電腦：本機記憶 → 共用記憶；別台電腦：共用記憶 → 本機記憶）。沒有的就照實說沒有。
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { P, exists, readText, writeText, needRoot, scanSecrets, marker } from "./core.mjs";
import { listAgents } from "./agents.mjs";

export const SHARED_MEMORY = () => P("doc", "skills", "_shared", "記憶");
/**
 * 這台設定成不接 AI 工具的記憶資料夾（kh computer setup --no-agent-memory；電腦標記檔 agentMemory: false）。
 * 那個資料夾在專案外面，這台不碰它：kh memory sync、kh catchup、kh computer setup 都跳過那一段。共用記憶以專案裡的 doc/skills/_shared/記憶/ 為準，不影響任何門檻。
 */
export const agentMemoryOff = (root = needRoot()) => marker(root)?.agentMemory === false;
export const AGENT_MEMORY_OFF = "這台設定不接 AI 工具的記憶資料夾（kh computer setup --no-agent-memory）；共用記憶以 doc/skills/_shared/記憶/ 為準";
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const mdFiles = (dir) => (exists(dir) ? fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".md")) : []);
const target = (l) => (/\]\(([^)]+)\)/.exec(l) || [])[1];

/** 一筆 memory 設定 → 這個專案在這台電腦上的記憶資料夾。homeEnv 指的環境變數有值就用它（正式的改位置做法；kh agent list 會印出每一家用哪個環境變數） */
export function memoryDirOf(agent, root = needRoot()) {
  const m = agent.memory;
  if (!m || !m.path) return null;
  const home = (m.homeEnv && process.env[m.homeEnv]) || String(m.home || "~").replace(/^~(?=$|[\\/])/, os.homedir());
  const sub = String(m.path).replace("{root-dashed}", path.resolve(root).replace(/[^A-Za-z0-9]/g, "-"));
  return path.join(home, ...sub.split("/"));
}
/** 這個專案接的 AI 工具裡，有本機記憶資料夾的那幾家：[{ id, name, dir }]。這台設定不接（agentMemory: false）回 [] */
export function memoryDirs(cfg) {
  if (agentMemoryOff()) return [];
  return memoryDirsAll(cfg);
}
/** 同上，但不管這台接不接（kh computer setup --dry-run 列出「會寫到哪裡」用） */
export function memoryDirsAll(cfg) {
  return listAgents().filter((a) => (cfg.agentTools || []).includes(a.id) && a.memory).map((a) => ({ id: a.id, name: a.name, dir: memoryDirOf(a), env: a.memory.homeEnv || "" }));
}

/** 主電腦：本機記憶 → 共用記憶。check = 只看不寫。回每一家的結果；一家都沒有回 []（這台設定不接也回 []） */
export function memoryOut(cfg, { check = false } = {}) {
  const to = SHARED_MEMORY();
  return memoryDirs(cfg).map(({ id, name, dir: from }) => {
    const res = { id, name, added: 0, updated: 0, same: 0, blocked: [], missing: !exists(from), from, to };
    if (res.missing) return res;
    const copied = new Set();
    for (const f of mdFiles(from)) {
      if (f === "MEMORY.md") continue; // 索引另外合併，不整份蓋掉
      const text = readText(path.join(from, f)) || "";
      const hits = scanSecrets(text);
      if (hits.length) {
        res.blocked.push({ file: f, why: `像金鑰的字（${hits.join("、")}）` });
        continue;
      }
      if (EMAIL.test(text)) {
        res.blocked.push({ file: f, why: "裡面有 Email（個資不進倉庫；先在記憶檔裡遮掉或拿掉）" });
        continue;
      }
      copied.add(f);
      const cur = readText(path.join(to, f));
      if (cur === text) res.same++;
      else {
        cur == null ? res.added++ : res.updated++;
        if (!check) writeText(path.join(to, f), text);
      }
    }
    // 索引：本機記憶的索引行（只留有成功複製的）+ 共用資料夾原本就有、本機沒有的行（開工包預放的、總控助理直接寫的）
    const aiLines = (readText(path.join(from, "MEMORY.md")) || "").split(/\r?\n/).filter((l) => l.trim() && target(l) && copied.has(target(l)));
    const aiTargets = new Set(aiLines.map(target));
    const sharedLines = (readText(path.join(to, "MEMORY.md")) || "").split(/\r?\n/).filter((l) => l.trim());
    const keep = sharedLines.filter((l) => !target(l) || (!aiTargets.has(target(l)) && (exists(path.join(to, target(l))) || copied.has(target(l)))));
    const merged = [...keep, ...aiLines].join("\n") + "\n";
    if ((readText(path.join(to, "MEMORY.md")) || "") !== merged && merged.trim()) {
      res.indexChanged = true;
      if (!check) writeText(path.join(to, "MEMORY.md"), merged);
    }
    return res;
  });
}
/**
 * 別台電腦（和主電腦第一次設定）：共用記憶 → 本機記憶。只新增 / 覆蓋同名，這台多出來的不刪；索引合併（這台自己的行留著）。
 * dry = true：不寫任何檔，只回「會寫哪些檔」（res.writes，絕對路徑；kh computer setup --dry-run 用）。all = true：不管這台設定接不接都算（預演用）。
 */
export function memoryIn(cfg, { dry = false, all = false } = {}) {
  const from = SHARED_MEMORY();
  if (!exists(from)) return [];
  return (all ? memoryDirsAll(cfg) : memoryDirs(cfg)).map(({ id, name, dir: to, env }) => {
    const res = { id, name, added: 0, updated: 0, same: 0, keptLines: 0, from, to, env, writes: [] };
    const put = (f, text) => {
      res.writes.push(f);
      if (!dry) writeText(f, text);
    };
    for (const f of mdFiles(from)) {
      if (f === "MEMORY.md") continue;
      const text = readText(path.join(from, f)) || "";
      const cur = readText(path.join(to, f));
      if (cur === text) res.same++;
      else {
        cur == null ? res.added++ : res.updated++;
        put(path.join(to, f), text);
      }
    }
    const sharedIndex = (readText(path.join(from, "MEMORY.md")) || "").split(/\r?\n/).filter((l) => l.trim());
    const localIndex = (readText(path.join(to, "MEMORY.md")) || "").split(/\r?\n/).filter((l) => l.trim());
    const sharedTargets = new Set(sharedIndex.map(target).filter(Boolean));
    const keep = localIndex.filter((l) => target(l) && !sharedTargets.has(target(l)) && exists(path.join(to, target(l))));
    res.keptLines = keep.length;
    if (sharedIndex.length || keep.length) put(path.join(to, "MEMORY.md"), [...sharedIndex, ...keep].join("\n") + "\n");
    return res;
  });
}
/** 把 memoryIn 的結果印成一段話 */
export function sayMemoryIn(list, say) {
  if (agentMemoryOff()) return say(`  ${AGENT_MEMORY_OFF}`);
  if (!list.length) say("  這個專案接的 AI 工具都沒有本機記憶資料夾（或一家都沒接）：沒有可以同步的。共用記憶直接讀 doc/skills/_shared/記憶/ 就好。");
  for (const m of list) say(`  ${m.name}：新 ${m.added}、更新 ${m.updated}、一樣 ${m.same}（這台自己的 ${m.keptLines} 行索引留著）`);
}
