// todo add / set / done / list / review：交辦清單（設計契約 §9.5）。
import { say, ok, die, block, parseArgs, need, opt, needSaid, loadConfig, needSchema, needWindow, windowName, nowSec, nowMs, parseTime, maskEmail, splitList, logConversation, isOtherComputer, computerName } from "../lib/core.mjs";
import { loadTodo, saveTodo, addTodo, findTodo, ordersOf, ST, OPEN, DAY, allDispatches, closeDispatches, tierLabel } from "../lib/todo.mjs";
import { listOrders, findOrder } from "../lib/orders.mjs";
import { actor, footer } from "../lib/windows.mjs";

const USAGE = '用法：kh todo add --text "<使用者原話>" --window control\n     kh todo set T-NNNN --as answered|order|task|dropped [--order WO-NNNN（可以重複給或用逗號分開）] [--to <窗口 id>] [--note "…"] [--said "…"] --window control\n     kh todo done T-NNNN --note "<怎麼確認做完的>" --window control\n     kh todo list [--open] [--json]\n     kh todo review --window control-assistant';
const AS = { answered: ST.answered, order: ST.order, task: ST.task, dropped: ST.dropped };
/**
 * 交辦要結案（kh todo done）、改成不做（--as dropped）或改成已回答（--as answered）：請總控先逐筆核對、記已收到，下面兩種都擋：
 * 1. 還開著的派工紀錄不只一筆（不管派給幾個窗口）；
 * 2. 還有開著的派工紀錄，而且這筆交辦派給不只一個窗口（算這筆交辦全部的派工紀錄，開著的和已經收的都算）。
 * 只剩一筆開著、這筆交辦只派給一個窗口的照舊一起關（呼叫的人印出關了哪幾筆）。
 */
function blockIfManyOpen(cfg, t, what) {
  const all = t.dispatches || [];
  const open = all.filter((d) => d.status === "open");
  const tos = [...new Set(all.map((d) => d.to))];
  if (!open.length || (open.length === 1 && tos.length <= 1)) return;
  if (tos.length <= 1) block(`${t.id} 還開著的派工紀錄有 ${open.length} 筆（都派給 ${windowName(cfg, tos[0])}）：${open.map((d) => d.id).join("、")}。每一筆的回報要分別核對，不能${what}時一起關掉。`, `先逐筆核對回報、記已收到：${open.map((d) => `kh dispatch --received ${d.id} --from ${d.to} --window control`).join("；")}；都收完再${what}`);
  block(`${t.id} 派給不只一個窗口（${tos.map((w) => windowName(cfg, w)).join("、")}），還有開著的派工紀錄：${open.map((d) => `${d.id} → ${windowName(cfg, d.to)}`).join("、")}。每個窗口的回報要分別核對，不能${what}時一起關掉。`, `先逐筆核對回報、記已收到：${open.map((d) => `kh dispatch --received ${d.id} --from ${d.to} --window control`).join("；")}；都收完再${what}`);
}

export async function todo(argv) {
  const [sub, ...rest] = argv;
  const { flags, pos } = parseArgs(rest);
  const cfg = loadConfig();
  needSchema(cfg);

  if (sub === "list") {
    const db = loadTodo();
    const items = flags.open ? db.items.filter((t) => OPEN.includes(t.status)) : db.items;
    if (flags.json) {
      say(JSON.stringify(items, null, 2));
      return 0;
    }
    if (!items.length) say(flags.open ? "沒有還沒結案的交辦。" : "交辦清單是空的。");
    const all = allDispatches(db);
    const openLine = (id) => {
      const open = all.filter((x) => x.todoId === id && x.rec.status === "open");
      return open.length ? `  → 派工開著：${open.map((x) => `${x.rec.to}（${x.rec.id}，${x.rec.at}${x.rec.tier ? `，建議層級：${tierLabel(x.rec.tier)}` : ""}）`).join("、")}` : "";
    };
    for (const t of items) say(`  ${t.id}  [${t.status}]  ${t.at}  「${t.text}」${t.order ? `  → ${t.order}` : ""}${t.to ? `  → 派給 ${t.to}` : ""}${openLine(t.id)}${t.note ? `  （${t.note}）` : ""}`);
    const untied = all.filter((x) => !x.todoId && x.rec.status === "open");
    if (untied.length) {
      say("\n沒有對應交辦、還開著的派工：");
      for (const x of untied) say(`  ${x.rec.id}  ${x.rec.at}  派給 ${x.rec.to}${x.rec.tier ? `（建議層級：${tierLabel(x.rec.tier)}）` : ""}：${x.rec.task}`);
    }
    say(`\n還沒結案 ${db.items.filter((t) => OPEN.includes(t.status)).length} 筆 / 全部 ${db.items.length} 筆。給人看的表：doc/data/todo/交辦清單.md`);
    return 0;
  }

  // 交辦只在主電腦記（別台電腦送來的分支如果帶著 todo.json，合併時編號會撞、內容會互相蓋掉）
  if (["add", "set", "done"].includes(sub) && isOtherComputer()) block(`別台電腦不記交辦（這台是 ${computerName()}，不是主電腦）。`, "把使用者交代的事寫進 kh submit 的 --todo，由主電腦的總控合併時登記（kh todo add / set）");

  if (sub === "add") {
    const win = actor(cfg, flags, { roles: ["control"], what: "加一筆交辦（kh todo add）", gate: false });
    const text = need(flags, "text", "使用者交代的原話，照他說的字");
    const conv = logConversation(text, win) || "";
    const t = addTodo(text, { conv, window: win });
    ok(`加了 ${t.id}（未分類）${conv ? `；這句話也記進 docs/CONVERSATION_LOG.md(${conv})` : ""}`);
    say(`  下一步：分類。回答完了 → kh todo set ${t.id} --as answered --window control；要開工單 → kh todo set ${t.id} --as order --order WO-NNNN --window control；不用工單、派給某個窗口 → kh dispatch --task "…" --to <id> --todo ${t.id} --window control；使用者說不做 → kh todo set ${t.id} --as dropped --said "…" --window control`);
    return 0;
  }

  if (sub === "set") {
    const win = actor(cfg, flags, { roles: ["control"], what: "分類交辦（kh todo set）" });
    const db = loadTodo();
    const t = findTodo(db, pos[0]);
    if (!t) die(`交辦清單沒有 ${pos[0] || "（沒給編號）"}（kh todo list 看有哪些）`, 2);
    const as = need(flags, "as", "answered / order / task / dropped");
    if (!AS[as]) die("--as 只能是 answered / order / task / dropped", 2);
    if (t.status === ST.done) block(`${t.id} 已經結案了，不能再改分類。`, '這是新的事就另外 kh todo add --text "<使用者原話>" --window control');
    const note = maskEmail(opt(flags, "note"));
    if (as === "order") {
      const ids = splitList(need(flags, "order", "工單編號，例 WO-0001；好幾張就重複給或用逗號分開")).map((x) => x.toUpperCase());
      for (const id of ids) if (!findOrder(id)) block(`找不到工單 ${id}。`, 'kh order list 看有哪些；還沒開就請規劃師先開（kh order new --title "…" --feature <NNN-名稱> --window planner）', 2);
      t.order = [...new Set(ids)].join(",");
      t.to = "";
    } else if (as === "task") {
      const to = need(flags, "to", "派給哪個窗口");
      needWindow(cfg, to);
      t.to = to;
      t.order = "";
    } else if (as === "dropped") {
      blockIfManyOpen(cfg, t, "改成不做");
      t.said = maskEmail(needSaid(flags, "把交辦標成「不做」（是使用者說不做，不是總控覺得不用做）"));
      t.order = "";
      t.to = "";
    } else {
      // 改成「已回答」也是結案的一條路，跟 kh todo done、--as dropped 同一條規矩（還開著的派工要逐筆記已收到）
      blockIfManyOpen(cfg, t, "改成已回答");
      t.order = "";
      t.to = "";
    }
    (t.history ||= []).push({ at: nowSec(), from: t.status, to: AS[as], note });
    t.status = AS[as];
    if (note) t.note = note;
    t.controlAt = nowSec();
    // 改成「不做」「已回答」：這筆交辦還開著的派工紀錄（只剩一筆、只派給一個窗口的）一起關掉（對方的開工簡報不再列）
    const closed = as === "dropped" ? closeDispatches(t.dispatches, "交辦改成不做", win) : as === "answered" ? closeDispatches(t.dispatches, `交辦改成已回答${note ? `：${note}` : ""}`, win) : [];
    saveTodo(db);
    ok(`${t.id}:${AS[as]}${t.order ? `（${t.order}）` : ""}${t.to ? `（派給 ${t.to}）` : ""}`);
    if (closed.length) say(`  還開著的派工紀錄一起關掉：${closed.map((cid) => `${cid} → ${windowName(cfg, (t.dispatches || []).find((d) => d.id === cid)?.to || "")}`).join("、")}`);
    footer(cfg, win, `${t.id} 現在是 ${t.status}`, as === "order" ? `${t.order} 全部到 done 的時候這一筆會自動結案` : as === "task" ? `${windowName(cfg, t.to)}做完回報後：kh todo done ${t.id} --note "<怎麼確認做完的>" --window control` : "這一筆不用再盯");
    return 0;
  }

  if (sub === "done") {
    const win = actor(cfg, flags, { roles: ["control"], what: "交辦結案（kh todo done）" });
    const db = loadTodo();
    const t = findTodo(db, pos[0]);
    if (!t) die(`交辦清單沒有 ${pos[0] || "（沒給編號）"}`, 2);
    const note = maskEmail(need(flags, "note", "怎麼確認做完的（看了什麼、證據在哪）"));
    if (t.status === ST.done) die(`${t.id} 已經結案了`, 2);
    if (t.status === ST.open) block(`${t.id} 還沒分類，不能直接結案。`, `先分類：kh todo set ${t.id} --as answered|order|task|dropped … --window control`);
    if (t.status === ST.order) {
      const left = ordersOf(t).filter((id) => findOrder(id)?.data.status !== "done");
      if (left.length) block(`${t.id} 對到的工單還沒做完：${left.map((id) => `${id}[${findOrder(id)?.data.status || "找不到"}]`).join("、")}。`, `工單全部到 done 的時候這一筆會自動結案；真的不做了，先改分類（kh todo set ${t.id} --as dropped --said "…" --window control）`);
    }
    blockIfManyOpen(cfg, t, "結案");
    (t.history ||= []).push({ at: nowSec(), from: t.status, to: ST.done, note });
    t.status = ST.done;
    t.doneAt = nowSec();
    t.doneNote = note;
    t.controlAt = nowSec();
    const closed = closeDispatches(t.dispatches, `交辦結案：${note}`, win);
    saveTodo(db);
    ok(`${t.id} 結案`);
    if (closed.length) say(`  還開著的派工紀錄一起關掉：${closed.map((cid) => `${cid} → ${windowName(cfg, (t.dispatches || []).find((d) => d.id === cid)?.to || "")}`).join("、")}`);
    footer(cfg, win, `${t.id} 現在是 完成`, "還沒結案的：kh todo list --open");
    return 0;
  }

  if (sub === "review") {
    const win = actor(cfg, flags, { roles: ["control-assistant"], what: "核對交辦清單（kh todo review）" });
    const db = loadTodo();
    const orders = listOrders();
    const byId = new Map(orders.map((o) => [o.id.toUpperCase(), o]));
    const old = (s) => nowMs() - parseTime(s) > DAY;
    const out = [];
    for (const t of db.items) {
      if (t.status === ST.open) out.push(`${t.id} 還沒分類${old(t.at) ? "（已經超過一天，kh check 會不過）" : ""}：「${t.text}」`);
      if (t.status === ST.order)
        for (const id of ordersOf(t)) {
          const o = byId.get(id);
          if (!o) out.push(`${t.id} 對到的 ${id} 找不到這張工單`);
          else if (o.data.status === "cancelled") out.push(`${t.id} 對到的 ${id} 已經取消：這件事還做不做？`);
          else if (o.data.status !== "done" && old(o.data.updated)) out.push(`${t.id} 的 ${id} 卡在 ${o.data.status} 超過一天沒動（最後更新 ${o.data.updated}）`);
        }
      if (t.status === ST.task && old(t.controlAt)) out.push(`${t.id} 派給 ${t.to} 超過一天沒有回報 / 結案：「${t.note || t.text}」`);
      if (t.status === ST.done) {
        if (!t.doneNote) out.push(`${t.id} 標成完成，但沒有寫怎麼確認做完的`);
        const left = ordersOf(t).filter((id) => byId.get(id)?.data.status !== "done");
        if (left.length) out.push(`${t.id} 標成完成，但對到的工單 ${left.join("、")} 還沒 done`);
      }
      t.reviewedAt = nowSec();
    }
    const linked = new Set(db.items.flatMap(ordersOf));
    for (const o of orders) if (o.data.status !== "cancelled" && !linked.has(o.id.toUpperCase())) out.push(`${o.id}[${o.data.status}] 對不上任何一筆交辦（是誰交代的？）`);
    // 派工紀錄（kh dispatch --task 的 D 編號）開了一天以上還沒收：那個窗口可能早就回報了、總控還沒 --received（對方每次認領都還會看到它）
    for (const x of allDispatches(db)) if (x.rec.status === "open" && old(x.rec.at)) out.push(`派工紀錄 ${x.rec.id}（${x.todoId || "沒有對應的交辦"}，派給 ${x.rec.to}，${x.rec.at}）開了超過一天還沒收：回報收到了就 kh dispatch --received ${x.rec.id} --from ${x.rec.to} --window control；還沒回報就問那個窗口`);
    // 別台電腦不寫交辦清單（核對時間也不寫）：只印結果
    if (isOtherComputer()) say("（這台是別台電腦：只核對、不寫核對時間；交辦清單只在主電腦寫）");
    else saveTodo(db);
    say(`交辦清單核對（${nowSec()}）：全部 ${db.items.length} 筆，還沒結案 ${db.items.filter((t) => OPEN.includes(t.status)).length} 筆。`);
    if (out.length) {
      say(`要提醒總控的 ${out.length} 件：`);
      out.forEach((l) => say(`  - ${l}`));
    } else say("  沒有要提醒的。");
    footer(cfg, win, `核對完了，${out.length} 件要提醒`, "把上面的結果寫進 docs/CONTROL_NOTES.md，並告訴總控（你不派工、不替他分類）");
    return 0;
  }
  die(USAGE, 2);
}
