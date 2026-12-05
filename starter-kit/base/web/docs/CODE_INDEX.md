# Code Index

> **這個檔是做什麼的**：程式碼地圖。新窗口讀這份就能找到這次要動的 1~3 個檔，不用把整個專案打開來翻。中英兩欄都要寫。這一份是開工時選了網頁基底（`new-project.mjs --base web`）複製進來的版本，已經把基底範例 `src/web/` 和它的測試、檢查登記好了。
> **誰維護**：主工程師（`engineer-lead`）；介面的檔（設定檔 `paths.ui`，這個基底是 `src/web/**`）由前端工程師（`frontend-engineer`）維護。誰是那張工單的 `lead`，誰就同時改這份。
> **什麼時候更新**：每次改產品程式（設定檔 `paths.src` 裡的檔）都要在同一個 commit 一起改。沒改，提交檢查會擋。基底被改掉、換掉或刪掉時，下面對應的列一起改或拿掉（`src/web/README.md`「第一張介面工單可以怎麼處理它」）。

Last updated: {{DATE}}

## Module Map

- `Path`：檔案或資料夾，相對專案根目錄。
- `Responsibility (EN)` 和 `職責（繁中）`：這個檔負責什麼，兩欄都要填。
- `Public API`：對外提供的函式、類別、路由。
- `Used By`：誰呼叫它。
- `Tests`：對應的測試檔。
- `Risk`：改它的風險，`low`、`med`、`high`。

| Path | Responsibility (EN) | 職責（繁中） | Public API | Used By | Tests | Risk |
|---|---|---|---|---|---|---|
| `src/web/index.html` | Demo page: skip link, landmarks, heading levels, note form, list with four states, theme switch | 示範頁：跳到主要內容的連結、地標（頁首 / 導覽 / 主要內容 / 頁尾）、標題階層、開頭的導讀、新增筆記的表單、可以切換「載入中 / 空的 / 錯誤 / 有資料」的清單、外觀三選一；`<head>` 裡一小段行內程式先套用使用者選過的外觀（防閃白） | 頁面本身；載入三個樣式檔和 `scripts/app.js`(`type="module"`) | 瀏覽器；`src/web/serve.mjs` 送出 | `tests/web/static-check.mjs`（由 `tests/web/static-check.test.mjs` 對示範頁跑一次） | med（地標、標題、標籤改壞，靜態檢查和美術檢查會擋） |
| `src/web/styles/tokens.css` | Design tokens in three layers (reference → semantic → component); light and dark; contrast marks | 設計變數三層（原始 `--ref-*` → 語意 `--color-*`、`--space-*`… → 元件 `--button-*`…）；淺色、深色兩套（跟著系統，或 `<html data-theme>` 手動選）；標了「對比：A / B >= 數字」的組合給靜態檢查算 | CSS 自訂屬性（變數）；清單在 `docs/DESIGN_SYSTEM.md` 第 3 節 | `base.css`、`components.css` | `tests/web/static-check.mjs`（對比、深色模式） | high（改一個語意值會影響全部元件；要同時改 `docs/DESIGN_SYSTEM.md`） |
| `src/web/styles/base.css` | Reset, typography, layout and spacing, focus styles, reduced motion | 重設、排版（中文內文字級、行高、行長）、版面和間距、焦點樣式、減少動態；只用語意層和元件層變數 | 元素選擇器和版面用的 class | `index.html` | `tests/web/static-check.mjs`（焦點外框、減少動態） | med |
| `src/web/styles/components.css` | Components: button, field, alert, list card, state block, theme switch | 元件：按鈕、表單欄位、提示、清單卡片、狀態區塊、主題切換；只用元件層和語意層；每個元件的狀態在 `docs/DESIGN_SYSTEM.md` 第 7 節 | 元件的 class（例 `.button`） | `index.html`、`scripts/app.js` 產生的元素 | `tests/web/static-check.mjs`（懸停 / 按下的對比和變化量） | med |
| `src/web/scripts/validate.js` | Pure form validation rules (shared by browser and Node tests) | 表單的檢查規則（純函式：不碰畫面、不讀時間、不改傳進來的值），瀏覽器和測試用同一份；錯誤訊息的寫法也在這裡 | `FORM_LIMITS`、`CATEGORIES`、`countChars`、`validateTitle`、`validateBody`、`validateCategory`、`FIELD_ORDER`、`FIELD_LABELS`、`validateNoteForm`、`describeCount`、`shouldShowError` | `scripts/app.js` | `tests/web/validate.test.mjs` | med |
| `src/web/scripts/app.js` | Demo page logic (pure, top half) and DOM wiring (bottom half) | 上半是邏輯（純函式：清單四種狀態怎麼變、清單換樣子時報讀念的摘要、外觀三選一、日期格式），Node 也測得到；下半是畫面（畫清單、接表單驗證、字數、外觀切換、焦點），只有有 `document` 時才接上 | `LIST_STATES`、`initialState`、`reduce`、`listSummary`、`THEME_MODES`、`themeFromStored`、`formatDate` | `index.html` | `tests/web/app.test.mjs`（上半的邏輯） | med（下半的畫面行為沒有自動測試，靠美術檢查） |
| `src/web/serve.mjs` | Zero-dependency local static server for viewing the demo page | 本機看示範頁用的小伺服器（只用 Node 內建的 `node:http`；只綁 127.0.0.1、只送 `src/web/` 裡的檔） | `node src/web/serve.mjs [埠]`（預設 4173） | 前端工程師、美術檢查 | — | low |
| `src/web/README.md` | What is in `src/web/`, how to open, test, check, configure, and the measured performance | 說明裡面有什麼、怎麼打開看、怎麼跑測試和靜態檢查、量過的效能數字、設定檔怎麼設、第一張介面工單可以怎麼處理它 | — | 讀的人 | — | low |

### 測試和檢查（`paths.tests`，由副工程師維護；列在這裡方便從程式找到測試）

| Path | Responsibility (EN) | 職責（繁中） | Public API | Used By | Tests | Risk |
|---|---|---|---|---|---|---|
| `tests/web/validate.test.mjs` | Tests for the form validation rules: normal, boundary, failure | 表單檢查規則的測試：正常、邊界、失敗 | — | `node --test`(`checks.test`) | （它就是測試） | low |
| `tests/web/app.test.mjs` | Tests for the demo page logic (state changes, announced summary, theme) | 示範頁上半邏輯的測試：狀態怎麼變、清單換樣子時報讀念什麼、外觀三選一 | — | `node --test` | （它就是測試） | low |
| `tests/web/static-check.mjs` | Zero-dependency static check of HTML and CSS (structure, accessibility, contrast) | 介面的靜態檢查：看原始碼判斷得了的結構、無障礙、對比問題，每一項印一行（通過 / 沒過 / 人工）；是 `checks.lint` 的一部分，不能取代美術檢查 | `node tests/web/static-check.mjs [檔或資料夾…] [--strict]`；也匯出 `checkHtml`、`checkCss`、`runChecks`、`report`、`contrastRatio`、`parseColor`、`parseCss` 等給自己的測試用 | `checks.lint`;`tests/web/static-check.test.mjs` | `tests/web/static-check.test.mjs` | med |
| `tests/web/static-check.test.mjs` | Tests for the static check itself (catches each problem, no false alarms, demo page passes) | 靜態檢查本身的測試：每一種問題都抓得到、好的頁面不亂報、開工包的示範頁全部通過 | — | `node --test` | （它就是測試） | low |
| `tests/lint.mjs` | Zero-dependency lint (syntax, `debugger`, `.only`, conflict markers, final newline, trailing spaces) | 零依賴的程式檢查（語法、`debugger`、`.only`、衝突記號、結尾換行、行尾空白）；是 `checks.lint` 用的指令，不是測試 | `node tests/lint.mjs [檔或資料夾…]` | `checks.lint` | — | low |
| `tests/web/README.md` | What is in `tests/web/` and how to run it | 說明 `tests/web/` 放了什麼、怎麼跑 | — | 讀的人 | — | low |

工單的 lead 每次改 `paths.src` 都要更新上面那張表。第一張介面工單把基底改掉、換掉或刪掉時，對應的列一起改或拿掉。設計變數、元件狀態的清單不寫在這裡，寫在 `docs/DESIGN_SYSTEM.md`。

<!-- 表格一列寫不完的，才在下面加一段。範本：
## src/path/to/file.ext
Responsibility (EN):
職責（繁中）：
Public functions/classes:
Depends on:
Used by:
Related tests:
Change risk: low / med / high
Notes / 備註：
-->
