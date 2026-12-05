// 示範頁的程式。分兩半：
//   上半「邏輯」：狀態怎麼變（純函式，不碰畫面）。
//   下半「畫面」：把狀態畫出來、接上按鈕和表單。只有這一半碰 document。
// 檢查規則在 validate.js（純函式，Node 也測得到）。
// 沒有這支程式頁面照樣看得到：清單預設顯示「有資料」，表單用瀏覽器內建的必填檢查。
import { CATEGORIES, FORM_LIMITS, describeCount, shouldShowError, validateBody, validateCategory, validateNoteForm, validateTitle } from "./validate.js";

// ───────────── 邏輯 ─────────────

/** 清單的四種狀態。 */
export const LIST_STATES = Object.freeze(["loading", "empty", "error", "ready"]);

/** 起始狀態。notes 是示範用的假資料。 */
export function initialState(notes = []) {
  return { list: notes.length ? "ready" : "empty", notes: [...notes], nextId: notes.length + 1 };
}

/**
 * 狀態怎麼變。同樣的狀態和動作，一定得到同樣的新狀態；不改傳進來的物件。
 * @param {{ list: string, notes: Array<object>, nextId: number }} state
 * @param {{ type: "show", list: string } | { type: "add", note: { title: string, body: string, category: string, createdAt: string } }} action
 */
export function reduce(state, action) {
  switch (action.type) {
    case "show":
      if (!LIST_STATES.includes(action.list)) return state;
      return { ...state, list: action.list };
    case "add": {
      const note = { id: `n${state.nextId}`, ...action.note };
      return { list: "ready", notes: [note, ...state.notes], nextId: state.nextId + 1 };
    }
    default:
      return state;
  }
}

/**
 * 清單換樣子時，給螢幕報讀器念的一行摘要（只念這一行，不重念整個清單）。
 * 跟畫面上那一塊的標題或第一句一樣，不另外編新的說法。
 */
export function listSummary(state) {
  if (state.list === "loading") return "正在讀取筆記…";
  if (state.list === "error") return "筆記讀不出來。可以按「重新讀取」。";
  if (state.list === "empty" || state.notes.length === 0) return "還沒有筆記";
  return `共 ${state.notes.length} 筆`;
}

/** 外觀的三個選項（三選一，不循環）。 */
export const THEME_MODES = Object.freeze(["system", "light", "dark"]);

/** 存在瀏覽器裡的值 → 外觀；看不懂的一律當「跟著系統」。 */
export function themeFromStored(value) {
  return value === "light" || value === "dark" ? value : "system";
}

/** 日期給人看的寫法（台灣慣用：年/月/日 時：分）。 */
export function formatDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ───────────── 畫面 ─────────────

const SAMPLE_NOTES = [
  { id: "n2", title: "星期五前交月報", body: "先整理三張圖，再寫摘要。", category: "work", createdAt: "2026-01-02T09:30:00" },
  { id: "n1", title: "買燈泡", body: "", category: "life", createdAt: "2026-01-01T18:05:00" },
];

const FIELD_VALIDATORS = { title: validateTitle, body: validateBody, category: validateCategory };

/** 建一個元素；文字一律用 textContent 放（使用者打的字不會被當成 HTML）。 */
function el(doc, tag, attrs = {}, children = []) {
  const node = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") node.textContent = v;
    else if (v !== false && v !== undefined) node.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children) node.append(c);
  return node;
}

/** 把清單畫成目前的狀態。 */
function renderList(doc, region, state, handlers) {
  region.setAttribute("aria-busy", state.list === "loading" ? "true" : "false");
  region.replaceChildren();

  if (state.list === "loading") {
    region.append(
      el(doc, "div", { class: "state-panel" }, [
        el(doc, "p", {}, [el(doc, "span", { class: "spinner", "aria-hidden": "true" }), doc.createTextNode("正在讀取筆記…")]),
      ]),
    );
    return;
  }

  if (state.list === "empty" || (state.list === "ready" && state.notes.length === 0)) {
    // 次要按鈕：這個畫面的主要按鈕是表單的「新增筆記」，一個畫面只有一個主要按鈕（設計系統第 7 節）
    const go = el(doc, "button", { type: "button", class: "button button--secondary", text: "新增第一筆筆記" });
    go.addEventListener("click", handlers.focusForm);
    region.append(
      el(doc, "div", { class: "state-panel" }, [
        el(doc, "h3", { class: "state-panel__title", text: "還沒有筆記" }),
        el(doc, "p", { text: "筆記會依時間排在這裡，最新的在最上面。用上面的表單新增第一筆。" }),
        go,
      ]),
    );
    return;
  }

  if (state.list === "error") {
    const retry = el(doc, "button", { type: "button", class: "button button--secondary", text: "重新讀取" });
    retry.addEventListener("click", handlers.retry);
    region.append(
      el(doc, "div", { class: "alert alert--error" }, [
        el(doc, "h3", { class: "alert__title", text: "筆記讀不出來" }),
        el(doc, "p", { text: "可能是網路斷了。等一下再按「重新讀取」；一直不行，把這段文字和現在的時間告訴管理的人。剛才打在表單裡的字還在。" }),
        retry,
      ]),
    );
    return;
  }

  const list = el(doc, "ul", { class: "note-list" });
  for (const note of state.notes) {
    const meta = [formatDate(note.createdAt), CATEGORIES[note.category] || CATEGORIES[""]].filter(Boolean).join(" · ");
    const card = el(doc, "article", { class: "note-card" }, [el(doc, "h3", { class: "note-card__title", text: note.title }), el(doc, "p", { class: "note-card__meta", text: meta })]);
    if (note.body) card.append(el(doc, "p", { class: "note-card__body", text: note.body }));
    list.append(el(doc, "li", {}, [card]));
  }
  region.append(el(doc, "p", { class: "small", text: `共 ${state.notes.length} 筆` }), list);
}

/** 把狀態切換按鈕的「被選」標好。 */
function renderStateButtons(buttons, state) {
  for (const b of buttons) b.setAttribute("aria-pressed", b.dataset.state === state.list ? "true" : "false");
}

/** 表單：離開欄位才檢查、送出時列摘要、錯誤跟欄位連在一起、輸入不會被清掉。 */
function setupForm(doc, form, onValid) {
  const summary = doc.getElementById("form-summary");
  const summaryTitle = doc.getElementById("form-summary-title");
  const summaryList = doc.getElementById("form-summary-list");
  const status = doc.getElementById("form-status");
  const fields = {};
  for (const name of ["title", "body", "category"]) {
    const input = form.elements.namedItem(name);
    fields[name] = { input, error: doc.getElementById(`${input.id}-error`), touched: false, showing: false };
  }
  let submitted = false;

  // 有程式時改用自己的檢查（訊息比較清楚）；沒有程式時瀏覽器內建的 required 照樣有效
  form.setAttribute("novalidate", "");

  function show(name, message) {
    const f = fields[name];
    f.showing = Boolean(message);
    f.error.textContent = message || "";
    if (message) f.input.setAttribute("aria-invalid", "true");
    else f.input.removeAttribute("aria-invalid");
  }

  function check(name, event) {
    const f = fields[name];
    const result = FIELD_VALIDATORS[name](f.input.value);
    const visible = shouldShowError({ submitted, touched: f.touched, hasError: !result.ok, showing: f.showing, event });
    show(name, visible ? result.message : "");
  }

  // 字數提示
  const counter = doc.getElementById("note-body-count");
  const counterLive = doc.getElementById("note-body-count-live");
  let wasOver = false;
  function updateCounter() {
    const c = describeCount(fields.body.input.value, FORM_LIMITS.bodyMax);
    counter.textContent = c.text;
    counter.dataset.over = String(c.over);
    // 只在「剛超過」和「剛改回來」的時候念一次，不要每打一個字就念
    if (c.over !== wasOver) counterLive.textContent = c.over ? `內容${c.text}` : "內容沒有超過字數了";
    wasOver = c.over;
  }

  for (const [name, f] of Object.entries(fields)) {
    f.input.addEventListener("input", () => {
      f.touched = f.touched || f.input.value !== "";
      check(name, "input");
      if (name === "body") updateCounter();
    });
    f.input.addEventListener("blur", () => check(name, "blur"));
    f.input.addEventListener("change", () => check(name, "blur"));
  }
  updateCounter();

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submitted = true;
    status.replaceChildren();
    const result = validateNoteForm({ title: fields.title.input.value, body: fields.body.input.value, category: fields.category.input.value });
    for (const name of Object.keys(fields)) check(name, "submit");

    if (!result.valid) {
      // 上方摘要：列出每一個要改的地方，點了跳到那一欄；焦點移到摘要，螢幕報讀器會從這裡念起
      const items = result.errors.map((e) => {
        const link = el(doc, "a", { href: `#${fields[e.field].input.id}`, text: e.message });
        link.addEventListener("click", (ev) => {
          ev.preventDefault();
          fields[e.field].input.focus();
        });
        return el(doc, "li", {}, [link]);
      });
      summaryTitle.textContent = `有 ${result.errors.length} 個地方要改`;
      summaryList.replaceChildren(...items);
      summary.hidden = false;
      doc.title = `（有 ${result.errors.length} 個地方要改）${doc.title.replace(/^\(有 \d+ 個地方要改\)/, "")}`;
      summary.focus();
      return;
    }

    summary.hidden = true;
    summaryList.replaceChildren();
    doc.title = doc.title.replace(/^\(有 \d+ 個地方要改\)/, "");
    onValid(result.values);
    // 成功：清空表單，狀態訊息讓輔助科技不用移動焦點就讀得到
    form.reset();
    submitted = false;
    for (const name of Object.keys(fields)) {
      fields[name].touched = false;
      show(name, "");
    }
    updateCounter();
    status.replaceChildren(el(doc, "p", { class: "alert alert--success", text: `已新增「${result.values.title}」。它在下面清單的最上面。` }));
    fields.title.input.focus();
  });

  return { focusTitle: () => fields.title.input.focus() };
}

/** 外觀三選一：跟著系統 / 淺色 / 深色。選擇記在這台瀏覽器（記不住也沒關係，下次就跟著系統）。 */
function setupTheme(doc) {
  const buttons = [...doc.querySelectorAll("[data-theme-choice]")];
  const live = doc.getElementById("theme-status");
  if (!buttons.length) return;
  const NAMES = { system: "跟著系統", light: "淺色", dark: "深色" };
  const read = () => {
    try {
      return themeFromStored(globalThis.localStorage.getItem("theme"));
    } catch {
      return "system";
    }
  };
  const apply = (mode, announce) => {
    if (mode === "system") doc.documentElement.removeAttribute("data-theme");
    else doc.documentElement.setAttribute("data-theme", mode);
    try {
      if (mode === "system") globalThis.localStorage.removeItem("theme");
      else globalThis.localStorage.setItem("theme", mode);
    } catch {
      // 不能存（例：無痕模式）：這次照樣切換，只是下次不記得
    }
    for (const b of buttons) b.setAttribute("aria-pressed", b.dataset.themeChoice === mode ? "true" : "false");
    if (announce && live) live.textContent = `外觀改成${NAMES[mode]}`;
  };
  apply(read(), false);
  for (const b of buttons) {
    b.addEventListener("click", () => {
      if (THEME_MODES.includes(b.dataset.themeChoice)) apply(b.dataset.themeChoice, true);
    });
  }
}

function start(doc) {
  let state = initialState(SAMPLE_NOTES);
  const region = doc.getElementById("list-region");
  const listStatus = doc.getElementById("list-status");
  const listTitle = doc.getElementById("list-title");
  const stateButtons = [...doc.querySelectorAll("[data-state]")];

  // 這幾塊要有程式才能用，沒有程式時是藏起來的
  for (const node of doc.querySelectorAll("[data-needs-js]")) node.hidden = false;

  const handlers = {
    focusForm: () => form.focusTitle(),
    retry: () => {
      // 按下去的「重新讀取」馬上會被換掉，焦點會掉到頁面最上面；先把焦點移到清單的標題
      if (listTitle) listTitle.focus();
      // 讀取中先撐住原本的高度，讀完再放開：下面的內容不會在讀取中縮上來、讀完又被推下去
      region.style.minBlockSize = `${region.offsetHeight}px`;
      // 示範：先顯示載入中，再回到有資料（真的專案這裡是重新向伺服器要資料）
      dispatch({ type: "show", list: "loading" });
      setTimeout(() => {
        dispatch({ type: "show", list: state.notes.length ? "ready" : "empty" });
        region.style.minBlockSize = "";
      }, 1200);
    },
  };

  /** announce：要不要讓螢幕報讀器念摘要。第一次畫（頁面剛打開）不念；新增成功時表單的成功訊息已經講了，也不念。 */
  function dispatch(action, { announce = true } = {}) {
    state = reduce(state, action);
    renderList(doc, region, state, handlers);
    renderStateButtons(stateButtons, state);
    if (listStatus && announce) listStatus.textContent = listSummary(state);
  }

  const form = setupForm(doc, doc.getElementById("note-form"), (values) => {
    dispatch({ type: "add", note: { ...values, createdAt: new Date().toISOString() } }, { announce: false });
  });

  for (const b of stateButtons) b.addEventListener("click", () => dispatch({ type: "show", list: b.dataset.state }));

  setupTheme(doc);
  dispatch({ type: "show", list: state.list }, { announce: false });
}

// 只有在瀏覽器裡才接上畫面；在 Node 裡 import 這個檔只會拿到上半的邏輯
if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => start(document));
  else start(document);
}
