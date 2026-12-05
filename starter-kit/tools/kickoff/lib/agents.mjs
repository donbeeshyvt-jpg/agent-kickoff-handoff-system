// AI 工具的薄殼入口檔（設計契約 §11.3）。資料全部在 tools/kickoff/agents.json，這裡只讀它。
// 薄殼 = 那一家自己會讀的檔，內容只有「先讀 AGENTS.md」。門檻不做在任何一家的外掛裡。
import path from "node:path";
import { fileURLToPath } from "node:url";
import { P, exists, readText, readJson } from "./core.mjs";

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "agents.json");

/** 內建的每一家：[{ id, name, shell（null = 不需要薄殼）, content[], note, memory? }] */
export function listAgents() {
  const j = readJson(DATA);
  return Array.isArray(j?.agents) ? j.agents.filter((a) => a && a.id) : [];
}
export const agentOf = (id) => listAgents().find((a) => a.id === String(id || "").toLowerCase()) || null;
export const shellText = (a) => (a.content || []).join("\n") + "\n";

/** 設定檔 agentTools 裡每一家的薄殼在不在、有沒有指向 AGENTS.md；回問題清單（空 = 沒問題） */
export function shellProblems(cfg) {
  const probs = [];
  for (const id of cfg.agentTools || []) {
    const a = agentOf(id);
    if (!a) {
      probs.push(`agentTools 裡的 ${id} 不在 tools/kickoff/agents.json`);
      continue;
    }
    if (!a.shell) continue;
    const t = readText(P(a.shell));
    if (t == null) probs.push(`${a.name} 的薄殼入口檔 ${a.shell} 不在`);
    else if (!t.includes("AGENTS.md")) probs.push(`${a.name} 的薄殼入口檔 ${a.shell} 沒有指向 AGENTS.md`);
  }
  return probs;
}
/** 專案根目錄現在有哪些薄殼檔（不管有沒有登記在 agentTools） */
export function shellsPresent() {
  return listAgents().filter((a) => a.shell && exists(P(a.shell)));
}
