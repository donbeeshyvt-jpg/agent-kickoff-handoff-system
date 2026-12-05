// agent list / add <工具> / remove <工具>：只管薄殼入口檔（設計契約 §11.3）。
// 薄殼 = 那一家 AI 工具自己會讀的檔，內容只有「先讀 AGENTS.md」。規矩和門檻都不在這裡。
import fs from "node:fs";
import { P, say, ok, warn, die, block, exists, readText, writeText, parseArgs, loadConfig, needSchema, saveConfig, samePunct } from "../lib/core.mjs";
import { listAgents, agentOf, shellText } from "../lib/agents.mjs";
import { actor } from "../lib/windows.mjs";
import { memoryDirOf, agentMemoryOff, AGENT_MEMORY_OFF } from "../lib/memory.mjs";

const USAGE = "用法：kh agent list | add <工具代號> --window control [--dry-run] | remove <工具代號> --window control";

export async function agent(argv) {
  const [sub, ...rest] = argv;
  const { flags, pos } = parseArgs(rest);
  const cfg = loadConfig();
  needSchema(cfg);
  if (sub === "list") {
    say("內建的 AI 工具（資料在 tools/kickoff/agents.json；要加一家，在那個檔加一筆）：\n");
    for (const a of listAgents()) {
      const on = cfg.agentTools.includes(a.id);
      const state = !a.shell ? "不需要薄殼（它本來就會讀 AGENTS.md）" : exists(P(a.shell)) ? `薄殼 ${a.shell} 在` : `薄殼 ${a.shell} 還沒放`;
      say(`  ${on ? "✓" : " "} ${a.id.padEnd(14)} ${a.name}`);
      say(`      ${state}${a.memory ? "；有本機記憶資料夾，kh memory sync 會順便對" : ""}`);
      // 記憶資料夾在專案外面：印出在哪、可以用哪個環境變數改位置（正式的做法，不是只給測試用）
      if (a.memory) say(`      記憶資料夾（在專案外面）：${memoryDirOf(a)}；要改位置：設環境變數 ${a.memory.homeEnv || "（這一家沒有登記環境變數）"}${a.memory.homeEnv ? `（取代 ${a.memory.home || "~"} 那一段）` : ""}；這台不要寫到那裡：kh computer setup … --no-agent-memory`);
      else say("      記憶資料夾：沒有（kh 不會替這一家寫到專案外面）");
      if (a.note) say(`      ${a.note}`);
    }
    if (agentMemoryOff()) say(`\n${AGENT_MEMORY_OFF}`);
    say(`\n這個專案登記了：${cfg.agentTools.join("、") || "（一家都沒有；只靠 AGENTS.md 也能用：請那個 AI 先讀 AGENTS.md）"}`);
    say("不在清單上的工具：請它先讀 AGENTS.md 就可以開工；門檻都在 kh 指令和 git 檢查裡，跟用哪一家無關。");
    return 0;
  }
  if (sub !== "add" && sub !== "remove") die(USAGE, 2);
  actor(cfg, flags, { roles: ["control"], what: `kh agent ${sub}`, gate: false, optional: true });
  const id = pos[0];
  if (!id) die(USAGE, 2);
  const a = agentOf(id);
  if (!a) block(`tools/kickoff/agents.json 裡沒有 ${id}。`, `kh agent list 看有哪幾家；不在清單上的工具不用加，請它先讀 AGENTS.md 就可以`, 2);
  if (sub === "add") {
    const dry = !!flags["dry-run"];
    if (!a.shell) say(`${a.name} 本來就會讀 AGENTS.md，不需要薄殼；只把它登記進 agentTools。`);
    else {
      const f = P(a.shell);
      const cur = readText(f);
      if (cur == null) {
        if (dry) say(`[--dry-run] 會建立 ${a.shell}:\n${shellText(a).split("\n").map((l) => "    | " + l).join("\n")}`);
        else {
          writeText(f, shellText(a));
          ok(`建立薄殼 ${a.shell}（只有幾行，指向 AGENTS.md）`);
        }
      } else if (cur.includes("AGENTS.md")) ok(`${a.shell} 原本就有，而且已經指向 AGENTS.md，沒有動它`);
      else {
        warn(`${a.shell} 原本就有、沒有指向 AGENTS.md。沒有覆蓋。請在它的最上面加這幾行（其他內容自己決定留不留）：`);
        shellText(a).split("\n").forEach((l) => say(`    | ${l}`));
      }
    }
    if (dry) {
      say("[--dry-run] 什麼都沒動。");
      return 0;
    }
    if (!cfg.agentTools.includes(a.id)) {
      cfg.agentTools.push(a.id);
      saveConfig(cfg);
    }
    ok(`agentTools:${cfg.agentTools.join("、")}`);
    if (a.note) say(`  注意：${a.note}`);
    return 0;
  }
  // remove
  if (a.shell && exists(P(a.shell))) {
    if (samePunct(readText(P(a.shell)) || "", shellText(a))) {
      fs.rmSync(P(a.shell));
      ok(`刪掉薄殼 ${a.shell}`);
    } else warn(`${a.shell} 的內容不是原本的薄殼（有人加過東西），沒有刪。不要了就自己刪。`);
  }
  cfg.agentTools = cfg.agentTools.filter((x) => x !== a.id);
  saveConfig(cfg);
  ok(`agentTools:${cfg.agentTools.join("、") || "（空的）"}`);
  return 0;
}
