# Code Index

> **這個檔是做什麼的**：程式碼地圖。新窗口讀這份就能找到這次要動的 1~3 個檔，不用把整個專案打開來翻。中英兩欄都要寫。
> **誰維護**：主工程師（`engineer-lead`）；介面的檔（設定檔 `paths.ui`）由前端工程師（`frontend-engineer`）維護。誰是那張工單的 `lead`，誰就同時改這份。
> **什麼時候更新**：每次改產品程式（設定檔 `paths.src` 裡的檔）都要在同一個 commit 一起改。沒改，提交檢查會擋。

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

還沒有程式；工單的 lead 每次改 paths.src 都要更新這張表。開工時選了基底的話，總控在第一次提交前把基底的檔補進來（例：`src/notes/index.js`、`src/web/index.html`）。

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
