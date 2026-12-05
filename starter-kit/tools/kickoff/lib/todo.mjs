// 交辦清單：doc/data/todo/todo.json（唯一的資料，有封條）+ 交辦清單.md（給人看，每次自動重產）。只由 kh todo 和 kh dispatch --task 寫。
// 派工紀錄（kh dispatch --task 每派一次記一筆）：有對應交辦的記在那筆交辦的 dispatches；沒帶 --todo 的記在 todo.json 的 untied；
// 別台電腦不寫 todo.json，派工紀錄記在這台的 .kickoff/dispatches.json（不進版控，只給這台的開工簡報看）。
import { P, exists, readJson, writeJson, readText, writeText, nowSec, computerName, safeQuote, cell, sealObject, sealOk, normText, samePunct, nowMs, parseTime, splitList, runtime, isOtherComputer } from "./core.mjs";
import { listOrders } from "./orders.mjs";

export const TODO_JSON = () => P("doc", "data", "todo", "todo.json");
export const TODO_MD = () => P("doc", "data", "todo", "交辦清單.md");
export const ST = { open: "未分類", answered: "已回答", order: "已開單", task: "已派工（不需工單）", dropped: "不做", done: "完成" };
/** 以前存的寫法（半形括號）；loadTodo 讀到會換成 ST.task */
const ST_TASK_OLD = "已派工(不需工單)";
/** 還沒結案的狀態（要繼續盯的） */
export const OPEN = [ST.open, ST.order, ST.task];
export const DAY = 24 * 3600000;
/** 派工建議的模型層級（kh dispatch --tier；只是建議誰來跑，不影響任何門檻） */
export const TIERS = { strong: "最強", mid: "中階", light: "輕量" };
export const tierLabel = (t) => TIERS[t] || "";

export function loadTodo() {
  const j = readJson(TODO_JSON());
  if (!j || !Array.isArray(j.items)) return { schema: 1, items: [] };
  const { seal, ...rest } = j;
  // 舊資料裡半形括號的狀態名照樣讀得懂（讀進來就換成現在的寫法；歷程裡的也換）
  const fix = (v) => (v === ST_TASK_OLD ? ST.task : v);
  for (const t of rest.items) {
    if (!t || typeof t !== "object") continue;
    t.status = fix(t.status);
    for (const h of Array.isArray(t.history) ? t.history : []) if (h && typeof h === "object") (h.from = fix(h.from)), (h.to = fix(h.to));
  }
  return rest;
}
/** 這幾筆派工紀錄裡還開著的 */
export const openOf = (list) => (list || []).filter((d) => d.status === "open");
export function renderTodo(db) {
  const open = db.items.filter((t) => OPEN.includes(t.status)).length;
  const head = [
    "# 交辦清單",
    "",
    "> 這個檔是做什麼的：使用者交代總控的每一件事，一件一列，一直盯到結案。",
    "> 誰維護：只由 `kh todo` 寫（這個檔是從 todo.json 自動重產的，不要手改；手改了 `kh check` 會發現兩個檔對不上）。",
    "> 什麼時候更新：每次 `kh todo add / set / done / review`，和工單到 done 自動結案的時候。",
    "",
    `還沒結案：${open} 筆；全部：${db.items.length} 筆。`,
    "",
    "| 編號 | 時間 | 使用者原話 | 狀態 | 對應的工單或說明 | 總控最後更新 | 助理最後核對 |",
    "|---|---|---|---|---|---|---|",
  ];
  const rows = db.items.map((t) => {
    const open = openOf(t.dispatches);
    const about = [t.order, t.to ? `派給 ${t.to}` : "", t.note, t.said ? `使用者：「${t.said}」` : "", t.doneNote ? `結案：${t.doneNote}` : "", open.length ? `派工開著：${open.map((d) => `${d.to}（${d.id}）`).join("、")}` : ""].filter(Boolean).join(";");
    return `| ${t.id} | ${t.at} | 「${cell(t.text)}」 | ${t.status} | ${cell(about) || "—"} | ${t.controlAt || "—"} | ${t.reviewedAt || "—"} |`;
  });
  // 沒帶交辦的派工（kh dispatch --task 沒有 --todo）：有才印這一節（舊的檔沒有這一節，照舊對得上）
  const untied = db.untied || [];
  const tail = untied.length ? ["", "## 沒有對應交辦的派工", "", "| 編號 | 時間 | 派給 | 要做的事 | 狀態 |", "|---|---|---|---|---|", ...untied.map((d) => `| ${d.id} | ${d.at} | ${d.to} | ${cell(d.task)} | ${d.status === "open" ? "開著" : `已關（${d.closedAt || "?"}）`} |`)] : [];
  return [...head, ...rows, ...tail].join("\n") + "\n";
}
export function saveTodo(db) {
  writeJson(TODO_JSON(), sealObject({ schema: 1, items: db.items, ...(db.untied && db.untied.length ? { untied: db.untied } : {}) }));
  writeText(TODO_MD(), renderTodo(db));
}

// ---------- 派工紀錄 ----------
export const DISPATCH_RUNTIME = () => runtime("dispatches.json");
const loadRuntimeDispatches = () => (readJson(DISPATCH_RUNTIME()) || {}).items || [];
const saveRuntimeDispatches = (items) => writeJson(DISPATCH_RUNTIME(), { items });
/** 全部派工紀錄：[{ todoId（沒有對應交辦是 ""）, rec, where（"todo" / "untied" / "runtime"） }] */
export function allDispatches(db = loadTodo()) {
  const out = [];
  for (const t of db.items) for (const rec of t.dispatches || []) out.push({ todoId: t.id, rec, where: "todo" });
  for (const rec of db.untied || []) out.push({ todoId: "", rec, where: "untied" });
  for (const rec of loadRuntimeDispatches()) out.push({ todoId: rec.todo || "", rec, where: "runtime" });
  return out;
}
/** 派給這個窗口、還開著的派工紀錄（開工簡報【派給你還沒回報的】） */
export const openDispatchesFor = (win, db = loadTodo()) => allDispatches(db).filter((x) => x.rec.to === win && x.rec.status === "open");
function nextDispatchId(db) {
  const n = allDispatches(db).map((x) => +(/D-(\d{4})/.exec(x.rec.id || "") || [0, 0])[1]).reduce((a, b) => Math.max(a, b), 0);
  return `D-${String(n + 1).padStart(4, "0")}`;
}
/** 把這幾筆還開著的派工紀錄關掉；回關掉的編號 */
export function closeDispatches(list, note, by = "control") {
  const ids = [];
  for (const d of openOf(list)) {
    d.status = "closed";
    d.closedAt = nowSec();
    d.closedBy = by;
    d.closedNote = note;
    ids.push(d.id);
  }
  return ids;
}
/**
 * 記一筆派工紀錄。db：已經載入的交辦清單（呼叫的人負責 saveTodo；別台電腦不寫 todo.json，改寫這台的 .kickoff/dispatches.json）。
 * t：對應的交辦（沒有給 null）。同一筆交辦又派出新的一次，舊的一律照舊開著（派給同一個窗口也一樣），
 * 每一筆都要總控核對後 kh dispatch --received 才關；只有總控明講 replaces（kh dispatch --task … --replaces D-NNNN）時，
 * 那一筆記成「被 D-MMMM 取代」關掉（replaces 要先用 replaceProblem 驗過）。
 * 回 { rec, closed（被取代而關掉的編號）, sameOpen（同一筆交辦派給同一個窗口、還開著的）, stillOpen（同一筆交辦派給別的窗口、還開著的） }
 */
export const REPLACED_BY = (id) => `被 ${id} 取代`;
/** 這一筆交辦的派工紀錄（別台電腦看 .kickoff/dispatches.json） */
const dispatchesOf = (t, items) => (isOtherComputer() ? items.filter((d) => d.todo === t.id) : t.dispatches || []);
/** --replaces 指的那一筆能不能被取代：要是同一筆交辦、同一個窗口、還開著；可以回 ""，不行回原因 */
export function replaceProblem(t, to, id) {
  const want = String(id || "").toUpperCase();
  if (!/^D-\d{4}$/.test(want)) return `--replaces 只收派工紀錄的編號 D-NNNN，現在是「${id}」`;
  const hit = allDispatches().find((x) => String(x.rec.id).toUpperCase() === want);
  if (!hit) return `找不到派工紀錄 ${want}`;
  if (!t || (hit.todoId || "").toUpperCase() !== t.id.toUpperCase()) return `${want} 不是這一筆交辦（${t ? t.id : "這一次沒有對應的交辦"}）的派工：${want} 是${hit.todoId ? `交辦 ${hit.todoId} ` : "沒有對應交辦"}的`;
  if (hit.rec.to !== to) return `${want} 是派給 ${hit.rec.to} 的，這一次派給 ${to}：只能取代派給同一個窗口的那一筆`;
  if (hit.rec.status !== "open") return `${want} 已經關了（${hit.rec.closedNote || "已收到"}）：只能取代還開著的那一筆`;
  return "";
}
export function recordDispatch(db, t, { to, task, text, by = "control", tier = "", replaces = "" }) {
  const rec = { id: nextDispatchId(db), at: nowSec(), atMs: Date.now(), to, by, task, text, status: "open", ...(tier ? { tier } : {}), ...(replaces ? { replaces: replaces.toUpperCase() } : {}), computer: computerName() };
  const other = isOtherComputer();
  const items = other ? loadRuntimeDispatches() : null;
  let closed = [];
  let sameOpen = [];
  let stillOpen = [];
  if (t) {
    const mine = dispatchesOf(t, items);
    if (replaces) {
      const old = mine.filter((d) => String(d.id).toUpperCase() === replaces.toUpperCase() && d.to === to);
      closed = closeDispatches(old, REPLACED_BY(rec.id), by);
      for (const d of old) d.replacedBy = rec.id;
    }
    sameOpen = openOf(mine.filter((d) => d.to === to));
    stillOpen = openOf(mine.filter((d) => d.to !== to));
  }
  if (other) {
    items.push({ ...rec, todo: t ? t.id : "" });
    saveRuntimeDispatches(items);
  } else if (t) (t.dispatches ||= []).push(rec);
  else (db.untied ||= []).push(rec);
  return { rec, closed, sameOpen, stillOpen };
}
/** 別台電腦：關掉 .kickoff/dispatches.json 裡符合條件的開著的紀錄；回關掉的編號 */
export function closeRuntimeDispatches(pred, note, by = "control") {
  const items = loadRuntimeDispatches();
  const ids = closeDispatches(items.filter(pred), note, by);
  if (ids.length) saveRuntimeDispatches(items);
  return ids;
}
export function nextTodoId(db) {
  const n = db.items.map((t) => +(/T-(\d{4})/.exec(t.id) || [0, 0])[1]).reduce((a, b) => Math.max(a, b), 0);
  return `T-${String(n + 1).padStart(4, "0")}`;
}
/** 加一筆「未分類」；回那一筆 */
export function addTodo(text, { conv = "", window = "control" } = {}) {
  const db = loadTodo();
  const item = { id: nextTodoId(db), at: nowSec(), conv, text: safeQuote(text), status: ST.open, order: "", to: "", note: "", said: "", controlAt: nowSec(), reviewedAt: "", doneAt: "", doneNote: "", history: [], by: window, computer: computerName() };
  db.items.push(item);
  saveTodo(db);
  return item;
}
/** 給「收到使用者一句話」的地方用：只有總控的對話會變成交辦；其他窗口回 null。
 *  answer：kh log-prompt 帶了 --question（他在回答哪一題）→ 這一筆直接記成「已回答」，note 帶「回答的題目：…」，不用再 kh todo set */
export function addFromPrompt(conv, text, sessionWindow, answer = null) {
  if (sessionWindow !== "control") return null;
  if (!answer || !answer.question) return addTodo(text, { conv, window: "control" });
  const db = loadTodo();
  const note = `回答的題目：${safeQuote(answer.question)}`;
  const item = { id: nextTodoId(db), at: nowSec(), conv, text: safeQuote(text), status: ST.answered, order: "", to: "", note, said: "", controlAt: nowSec(), reviewedAt: "", doneAt: "", doneNote: "", history: [{ at: nowSec(), from: "", to: ST.answered, note: "kh log-prompt --question：記下時就是回答" }], by: "control", computer: computerName(), question: safeQuote(answer.question), options: answer.options ? safeQuote(answer.options) : "", askedBy: answer.askedBy ? safeQuote(answer.askedBy) : "" };
  db.items.push(item);
  saveTodo(db);
  return item;
}
export const findTodo = (db, id) => db.items.find((t) => t.id.toUpperCase() === String(id || "").toUpperCase()) || null;
export const openTodos = () => loadTodo().items.filter((t) => OPEN.includes(t.status));
/** 一筆交辦對到的工單編號（可以好幾張；存成逗號分開的字） */
export const ordersOf = (t) => splitList(t.order).map((x) => x.toUpperCase());
/** 對得上某張工單的交辦（已開單或已經因為它結案的） */
export const todosForOrder = (orderId) => loadTodo().items.filter((t) => ordersOf(t).includes(String(orderId).toUpperCase()));
/**
 * 工單到 done：對到它的「已開單」交辦，如果它對到的每一張工單都 done 了就自動結案；回結案了哪幾筆。
 * 還開著的派工紀錄不關（總控還沒核對過那個窗口的回報）；照舊留在對方的簡報和總控的【派出去還沒核對的】，等總控 --received。
 * 回 { closed（結案的交辦編號）, open: [{ todoId, rec }]（結案的交辦上還開著的派工） }
 */
export function closeForOrder(orderId, note) {
  const db = loadTodo();
  const done = new Set(listOrders().filter((o) => o.data.status === "done").map((o) => o.id.toUpperCase()));
  done.add(String(orderId).toUpperCase());
  const hit = db.items.filter((t) => t.status === ST.order && ordersOf(t).includes(String(orderId).toUpperCase()) && ordersOf(t).every((x) => done.has(x)));
  for (const t of hit) {
    (t.history ||= []).push({ at: nowSec(), from: t.status, to: ST.done, note });
    t.status = ST.done;
    t.doneAt = nowSec();
    t.doneNote = note;
    t.controlAt = nowSec();
  }
  if (hit.length) saveTodo(db);
  return { closed: hit.map((t) => t.id), open: hit.flatMap((t) => openOf(t.dispatches).map((rec) => ({ todoId: t.id, rec }))) };
}
/** 超過一天還沒分類的 */
export const staleUnsorted = () => loadTodo().items.filter((t) => t.status === ST.open && nowMs() - parseTime(t.at) > DAY);
/** 兩個檔對不對得上、封條對不對（kh check C21 和提交檢查用）；回問題清單 */
export function todoFileProblems() {
  const probs = [];
  if (!exists(TODO_JSON())) {
    if (exists(TODO_MD())) probs.push("有 交辦清單.md 但沒有 todo.json");
    return probs;
  }
  const raw = readJson(TODO_JSON());
  if (!raw || !Array.isArray(raw.items)) return ["todo.json 讀不懂（不是指令寫的格式）"];
  if (!sealOk(raw)) probs.push("todo.json 跟指令留的封條對不上（被手改過）");
  const { seal, ...db } = raw;
  if (!samePunct(normText(readText(TODO_MD()) || ""), normText(renderTodo(db)))) probs.push("交辦清單.md 跟 todo.json 對不上（其中一個被手改過）");
  const ids = db.items.map((t) => t.id);
  if (new Set(ids).size !== ids.length) probs.push("todo.json 有重複的編號");
  for (const t of db.items) if (!Object.values(ST).includes(t.status)) probs.push(`${t.id} 的狀態不合法：${t.status}`);
  return probs;
}
