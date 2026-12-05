# Code Index

> **這個檔是做什麼的**：程式碼地圖。新窗口讀這份就能找到這次要動的 1~3 個檔，不用把整個專案打開來翻。中英兩欄都要寫。這一份是開工時選了 Node 基底（`new-project.mjs --base node`）複製進來的版本，已經把基底範例 `src/notes/` 和它的測試登記好了。
> **誰維護**：主工程師（`engineer-lead`）；介面的檔（設定檔 `paths.ui`）由前端工程師（`frontend-engineer`）維護。誰是那張工單的 `lead`，誰就同時改這份。
> **什麼時候更新**：每次改產品程式（設定檔 `paths.src` 裡的檔）都要在同一個 commit 一起改。沒改，提交檢查會擋。基底被改掉、換掉或刪掉時，下面對應的列一起改或拿掉（`src/README.md`「第一張工單可以怎麼處理它」）。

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
| `src/notes/index.js` | Public entry of the notes module; re-exports the only supported API | 筆記模組的對外入口。別的程式只從這裡 import，裡面的檔之後可以自由改 | `createNoteService`、`createMemoryStore`、`createJsonFileStore`、`emptyState`、`STATE_SCHEMA`、`NoteError`、`ERROR_CODES`、`isNoteError`、`DEFAULT_LIMITS`、`countChars` | 專案自己的程式；`tests/notes/smoke.test.js` | `tests/notes/smoke.test.js` | med（改了匯出就是改介面） |
| `src/notes/service.js` | Note service: create / list / get / update / remove; serializes mutations; idempotency by `requestId`; optimistic locking by `expectedVersion` | 筆記服務：新增、列出、查一筆、修改、刪除；改動排隊一個一個做；同一個請求識別碼只做一次；帶版本號防止蓋掉別人的改動；時間、識別碼、存放處都從參數帶進來 | `createNoteService({ store, now, newId, limits })` → `{ limits, create, list, get, update, remove }` | `src/notes/index.js` | `tests/notes/service.test.js` | high（冪等、排隊、版本衝突的行為都在這裡） |
| `src/notes/validate.js` | Pure input validation and limit settings | 輸入檢查（純函式，不讀時間、不讀檔、不改傳進來的物件）和上限設定；檢查不過丟 `INVALID_INPUT` 並寫是哪一欄 | `DEFAULT_LIMITS`、`countChars`、`resolveLimits`、`checkRequestId`、`checkNoteId`、`checkTitle`、`checkBody`、`checkExpectedVersion`、`checkListOptions`、`checkInputObject`（對外只匯出前兩個） | `src/notes/service.js`、`src/notes/index.js` | `tests/notes/service.test.js`（邊界和失敗的案例） | med |
| `src/notes/errors.js` | The single error class and fixed error codes | 唯一的錯誤類別 `NoteError` 和固定的錯誤代碼；呼叫端看 `code` 決定怎麼處理，不比對訊息文字 | `ERROR_CODES`（`INVALID_INPUT`、`NOT_FOUND`、`LIMIT_REACHED`、`REQUEST_ID_REUSED`、`VERSION_CONFLICT`、`ID_COLLISION`、`STORE_FAILED`）、`NoteError`、`isNoteError` | `src/notes/service.js`、`validate.js`、`stores.js`、`index.js` | `tests/notes/service.test.js`、`tests/notes/json-file-store.test.js` | med（新增代碼要同時改測試和這份） |
| `src/notes/stores.js` | Storage adapters: in-memory and single JSON file (write temp then rename) | 存放處：放記憶體的（測試、示範）和放一個 JSON 檔的（先寫暫存檔再改名，不會寫一半；檔案壞了丟錯、不蓋掉）；狀態格式檢查 | `STATE_SCHEMA`、`emptyState`、`assertState`、`createMemoryStore`、`createJsonFileStore(filePath, { fs, tempSuffix })`；存放處的介面 = `read()`、`write(state)` | `src/notes/service.js`、`src/notes/index.js` | `tests/notes/json-file-store.test.js`、`tests/notes/service.test.js` | high（資料格式和寫檔安全） |
| `src/README.md` | What is in `src/` and how the first work order may treat the base module | 說明 `src/` 現在放的是基底範例、示範的五個原則、第一張工單可以改它 / 換掉它 / 刪掉它 | — | 讀的人 | — | low |

### 測試和檢查（`paths.tests`，由副工程師維護；列在這裡方便從程式找到測試）

| Path | Responsibility (EN) | 職責（繁中） | Public API | Used By | Tests | Risk |
|---|---|---|---|---|---|---|
| `tests/notes/service.test.js` | Tests for the note service: normal, boundary, failure, duplicate requests (incl. concurrent) | 基底模組自己的測試：正常、邊界（空字串、剛好到上限、超過一個字、中文和表情符號的長度）、失敗、重複請求（含同時送） | — | `node --test`(`checks.test`) | （它就是測試） | low |
| `tests/notes/json-file-store.test.js` | Tests for the JSON file store (fake fs, plus one real temp-dir run) | JSON 檔存放處的測試（大部分用假的檔案系統；最後一個在系統暫存資料夾走一次真的磁碟，測完刪掉） | — | `node --test` | （它就是測試） | low |
| `tests/notes/smoke.test.js` | Smoke test through the public entry | 冒煙測試：從對外入口 import，走最短的核心流程 | — | `node --test` | （它就是測試） | low |
| `tests/notes/helpers.js` | Shared test helpers: fixed clock, fixed ids, failing store | 測試共用的小工具：固定的時鐘、固定的識別碼、會失敗的存放處（檔名不叫 `*.test.js`，不會被當成測試跑） | 測試用的小函式 | 上面三份測試 | — | low |
| `tests/lint.mjs` | Zero-dependency lint (syntax, `debugger`, `.only`, conflict markers, final newline, trailing spaces) | 零依賴的程式檢查（語法、`debugger`、`.only`、衝突記號、結尾換行、行尾空白）；是 `checks.lint` 用的指令，不是測試 | `node tests/lint.mjs [檔或資料夾…]` | `checks.lint` | — | low |
| `tests/README.md` | What is in `tests/` and what the base tests may / may not be used for | 說明 `tests/` 現在放的是什麼、這些測試可以當什麼用、不可以當什麼用、跑法 | — | 讀的人 | — | low |

工單的 lead 每次改 `paths.src` 都要更新上面那張表。第一張工單把基底改掉、換掉或刪掉時，對應的列一起改或拿掉。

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
