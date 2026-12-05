<!-- kickoff:dev-method-base 這是基底附的預設內容，還沒照這個專案改過。規劃師逐節對過、改成這個專案的做法之後，刪掉這一行。 -->
# 通用開發法（DEV_METHOD）

> 這個檔是做什麼的：這個專案「怎麼開發」的唯一一份說明：用什麼技術、檔案放哪、跑什麼指令、一張工單每一關下什麼指令、四十二項驗證方法各選不選、怎麼分支合併、怎麼發布和回復。這一份是開工時選了 Node 基底（`--base node`）附的**已經填好的版本**，內容對到基底的 `src/notes/` 和 `tests/`。
> 誰維護：開工單規劃師（`planner`）起草和定案，**也是唯一能改這個檔的窗口**（它只在規劃師的可改範圍）。主工程師（`engineer-lead`）有技術細節要補（第 1 ~ 4、8 節）、前端工程師（`frontend-engineer`）有介面的部分要補（這個基底沒有介面）時，不直接改這個檔：規劃師把要他們補的格子標成待填的格子（寫法在規劃師 `SKILL.md` §3.6），總控派工；他們把要補的內容寫成補充檔（`doc/data/outputs/<自己的窗口 id>/DEV_METHOD-補充-<日期>.md`，一格一段：哪一節、哪一格、補什麼、依據），回報總控，由規劃師收進來（前端工程師 `SKILL.md` §3.5 同一個做法）。本文（第一個 `##` 之後）還留著待填的格子，`kh check` 的 C22 和版本定位都不會過。別的窗口要改，寫給總控轉達。產品經理在開工前質問時質問這一份，但不改它。
> 什麼時候更新：技術棧、指令、目錄改了；某一項驗證方法的選用改了（之後的工單照新的走，已經 reviewed 的不回頭改）；導入的等級升了。改完在第 9 節對應的那一列記結果，並通知總控（`kh baseline` 之後的改動照一般流程走分支）。

建立：{{DATE}}。專案：{{PROJECT_NAME}}。

## 1. 技術棧和版本（查證日期）

| 項目 | 用什麼 | 版本 | 查證日期 / 怎麼查的 |
|---|---|---|---|
| 執行環境 | Node.js | 最低 18（用到的 `node:test`、`node:assert/strict`、`structuredClone`、`node:fs/promises`、`node:crypto` 的 `randomUUID` 在 18 都有） | 在 Node 24 實際跑過全部測試和程式檢查 |
| 依賴 | **沒有任何 npm 依賴**（`package.json` 沒有 `dependencies`、`devDependencies`） | — | 加任何依賴都要先有工單、寫 `docs/DECISION_LOG.md`、使用者同意 |
| 模組格式 | ES 模組（`package.json` 的 `"type": "module"`，檔名 `.js` / `.mjs`） | — | — |
| 測試 | Node 內建的 `node:test` + `node:assert/strict` | 跟著 Node | — |
| 程式檢查 | 基底附的 `tests/lint.mjs`（零依賴：`node --check` 語法 + 五條機械規則） | — | — |
| 覆蓋率 | Node 內建的 `--experimental-test-coverage`（實驗功能；Node 18.15、19.7 以上才有） | 跟著 Node | 用之前在這台跑一次 `node --test --experimental-test-coverage` 確認有輸出 |
| 剖析 / 除錯 | Node 內建的 `--cpu-prof`、`--heap-prof`、`--inspect` | 跟著 Node | — |

- **Node 的維護期限要在開工時查**：照 Node.js 官方的發布時程，Node 18 在 2025-04-30、Node 20 在 2026-04-30 停止維護。開工時到 Node.js 官方網站確認目前的長期支援版本（LTS），把這台實際用的版本記在這一節（`node --version`），每台電腦用同一個主版本。
- 這個專案改用別的語言或框架：這一份整份重寫（照 `doc/skills/product-manager/驗證包/07-範例專案與導入優先順序.md` §3 的順序），第一張工單就是「把基底換成新技術棧的同一套結構」。

## 2. 目錄慣例（程式、測試、介面各放哪）

| 放什麼 | 放哪 | 誰改 | 規則 |
|---|---|---|---|
| 產品程式 | `src/<模組>/`（設定檔 `paths.src` = `src`） | 主工程師（工單的 `lead`） | 一個功能一個資料夾；對外只從 `src/<模組>/index.js` 匯出；改了就同一個 commit 改 `docs/CODE_INDEX.md` |
| 正式測試 | `tests/<模組>/`（設定檔 `paths.tests` = `tests`） | 副工程師 | 檔名一定是 `<名字>.test.js`（`node --test` 靠檔名找測試）；共用小工具不要取 `.test` 的名字 |
| 程式檢查 | `tests/lint.mjs` | 副工程師 | 不是測試，是 `checks.lint` 的指令 |
| 介面 | 這個基底沒有介面；設定檔 `paths.ui` 是空的 | — | 之後加介面：放 `src/web/**`,`paths.ui` 設成 `["src/web/**"]`，並補 `docs/DESIGN_SYSTEM.md` |
| 試跑的資料、示範用的 JSON 檔、報告、截圖 | `doc/data/`（暫存 `doc/data/scratch/<窗口 id>/`，要留的 `doc/data/outputs/<窗口 id>/`） | 各窗口 | 不放 `src/`、`tests/`、專案根目錄 |
| 測試證據 | `doc/data/test-evidence/WO-NNNN/` | 只有 `kh test` 寫 | 不手改 |

模組內部的慣例（照基底 `src/notes/` 的樣子）：

1. 對外介面集中在 `index.js`；內部檔案可以自由改。
2. 輸入檢查是純函式，放 `validate.js`；不合法丟有代碼的錯誤，`field` 寫哪一欄。
3. 一個模組一種錯誤類別 + 固定的錯誤代碼（`errors.js`）；呼叫端看代碼，不比對訊息文字。
4. 會改資料的動作帶請求識別碼（`requestId`），做到同一個請求只做一次。
5. 時間、識別碼產生器、存放處從參數帶進來，不讀全域狀態。
6. 註解和給人看的訊息用繁體中文；識別字用英文。

## 3. 指令（測試 / 建置 / 檢查；跟設定檔 checks 一致）

`kickoff.config.json` 的 `checks` 填成這樣（開工時由總控填；`checks.test` 在版本定位之前一定要填）：

```json
"checks": { "test": "node --test", "build": "", "lint": "node tests/lint.mjs" }
```

| 要做什麼 | 指令 | 說明 |
|---|---|---|
| 跑全部測試（= `checks.test`） | `node --test` | 驗收時當回歸用；`kh receive` 合併後也會跑 |
| 只跑一個測試檔 | `node --test tests/<模組>/<名字>.test.js` | 工單的紅、綠用這種 |
| 程式檢查（= `checks.lint`） | `node tests/lint.mjs` | 語法、`debugger`、`.only`、衝突記號、結尾換行、行尾空白 |
| 測試 + 程式檢查一次跑完 | `npm run check` | 等於 `node --test && node tests/lint.mjs`；驗收用這條，一份證據兩樣都有 |
| 覆蓋率 | `node --test --experimental-test-coverage` | 實驗功能；第 5 節第 9 項 |
| 建置（= `checks.build`） | 不需要，留空 | `npm run build` 只會印一行說明。專案有建置步驟時改 `package.json`、設定檔和這一列 |

- 不需要 `npm install`。`npm run …` 只是幫你打同樣的指令；沒有 npm 的電腦直接打 `node` 那一條。
- **`node --test` 後面不能給資料夾**（例 `node --test tests/notes/`）：Node 會把資料夾當成一個檔去跑，結果失敗。只跑一部分測試時，給檔名（`node --test tests/notes/service.test.js`），或給**加引號的**萬用字元（`node --test "tests/notes/*.test.js"`；不加引號時，有的 shell 會先自己展開）。
- **紅和綠用同一條指令，以紅的證據記的那一條為準**：`kh test` 記進證據的是它實際收到、拿去跑的那一條（shell 先展開了萬用字元的話，記的是展開之後的檔名）。所以「跟紅同一條」看 `doc/data/test-evidence/WO-NNNN/` 裡紅那一份紀錄的「指令」那一行，綠照那一條打；工單或本檔寫的寫法跟它不一樣（例：一個有引號、一個是展開後的檔名），以紅的證據為準。
- `package.json` 的 `name` 在開工包裡是「專案代號」的雙大括號佔位字：`kh init` 只換 `docs/`、`doc/` 和根目錄 `.md` 裡的佔位字，不會換 `package.json`；**複製開工包的腳本（`scripts/new-project.mjs --base …`）放基底的 `package.json` 時，就把它換成這個專案的代號（`--slug`）了**，不用手改。專案原本就有 `package.json`（腳本不覆蓋）時，才由總控照腳本印的提示把基底的指令併進去，`name` 照專案原本的。

## 4. 一張工單怎麼做（這個專案的紅 → 綠 → 驗收 → 複查，各用哪條指令）

文中 `kh` = `node tools/kickoff/kh.mjs`。每一條指令前，執行的窗口都要有有效的認領（`kh window claim <id> --window <id>`）；每一關前都要有總控的派工（`kh dispatch`）。下面用 `WO-0001`、測試檔 `tests/notes/<名字>.test.js` 當例子，實際的編號和檔名照工單。

| 步驟 | 誰 | 指令 | 過關的樣子 |
|---|---|---|---|
| 1. 開單 | 規劃師 | `kh order new …` 寫好工單 → `kh order set WO-0001 --status proposed --window planner` | 工單的「驗證方法」表照本檔第 5 節挑：必做的都列，視情況的寫這張為什麼用或不用 |
| 2. 工單質問 | 總控派、產品經理做 | `kh dispatch WO-0001 --to product-manager --window control` → `kh review start WO-0001 --kind order --window product-manager` → `kh review submit WO-0001 --kind order --result pass --independence window --window product-manager` | 質問紀錄沒有嚴重度「高」還沒解決的題 |
| 3. 批准 | 總控 | `kh order set WO-0001 --status approved --approved APPROVED-NNN --said "<使用者原話>" --window control` | `docs/REQUEST_LOG.md` 有那一列、對得上一筆交辦 |
| 4. 先紅 | 副工程師 | 先跑一次 `node --test` 記下原本就紅的；照測試計畫寫測試；`kh test red WO-0001 --window engineer-support -- node --test tests/notes/<名字>.test.js` | 指令**失敗**，而且失敗的原因是「功能還沒做」（不是語法錯、不是檔名打錯） |
| 5. 再綠 | 工單的 `lead`（主工程師） | 只改 `scope_src` 裡的檔，同時改 `docs/CODE_INDEX.md`、`docs/DEV_LOG.md`;`kh test green WO-0001 --window engineer-lead -- node --test tests/notes/<名字>.test.js` | 指令**成功**；紅和綠用**同一條**指令（以紅的證據記的那一條為準，第 3 節） |
| 6. 驗收 | 副工程師（不能是做綠的窗口） | `kh test verify WO-0001 --window engineer-support -- npm run check`（沒有 npm 的電腦：`-- node --test` 之後另外跑 `node tests/lint.mjs`，把輸出存進 `doc/data/test-evidence/WO-0001/`）；人工檢查沒過：`kh test verify WO-0001 --window engineer-support --manual-fail "<哪一步、看到什麼>"` | 全套測試和程式檢查都過 → `verified`；沒過 → `rework`，回到第 5 步 |
| 7. 完成複查 | 產品經理 | `kh review start WO-0001 --kind done --window product-manager` → `kh review dispatch WO-0001 --methods 1,2,12,13,14,15 --window product-manager`（照工單選的方法）→ 填功能驗證紀錄、方法涵蓋表、完成複查 → `kh review submit WO-0001 --kind done --result pass --independence subagent --window product-manager` | 方法涵蓋表裡本檔標「必做」的不是「未執行」或「結果不充分」 → `reviewed` |
| 8. 收尾 | 總控 | 看 diff + 證據 + 複查紀錄 → 給使用者看 → `kh order set WO-0001 --status accepted --said "<原話>" --window control` → `kh submit --topic <主題> --window <做事的窗口，逗號分開> --said "<原話>" --what "<改了什麼>" --checks "npm run check 通過" --dry-run`（看清單）→ 拿掉 `--dry-run` 再送 → 使用者同意合併 → `kh receive --branch <分支名> --said "<原話>"` → `kh order set WO-0001 --status done --window control` | 工單 `done`；總控登記 `docs/TASKS.md` |

- 這個基底沒有介面，所以沒有美術檢查那一關（工單 `ui: false`）。之後加了介面，`ui: true` 的工單在第 6、7 步之間多一關美術檢查（`kh review submit WO-NNNN --kind ui …`）。
- 修 bug：總控先 `kh dispatch --task "<調查什麼>" --to engineer-support --todo T-NNNN --window control` 派副工程師調查（重現、隔離、根因報告放 `doc/data/outputs/engineer-support/`）→ 規劃師照根因報告開 `type: fix` 的工單 → 副工程師把重現步驟寫成會失敗的測試 → 照上表走。
- 沒辦法自動測的驗收條件：測試計畫那一列的「測試檔」寫「人工檢查」並列步驟；副工程師驗收時照做，紀錄放 `doc/data/test-evidence/WO-NNNN/`。
- 每個指令的完整選項以 `kh help` 為準。

## 5. 驗證方法選用表

這個專案的等級是 P1（第 6 節）。「必做」= 每張工單的方法涵蓋表這一項不能是「未執行」或「結果不充分」（這張工單真的沒有東西可驗時寫「不適用：原因」，而且**依據欄要引用 `docs/REQUEST_LOG.md` 批准表找得到的 `APPROVED-NNN`**，也就是使用者當下同意這張工單不做這一項的那一列；必做的填「未執行」也一樣要引用。沒有引用，完成複查交不了 pass）；「視情況」= 原因欄寫的條件成立才做；「不採用」= 這個專案不做，方法涵蓋表寫「不適用：DEV_METHOD 第 5 節不採用，原因 …」。執行頻率寫在原因欄。

| 編號 | 方法 | 選用 | 原因 | 用什麼工具 |
|---|---|---|---|---|
| 1 | Unit Tests｜單元測試 | 必做 | 每張工單都先紅再綠，紅和綠跑的就是這張工單的單元測試；模組的輸入檢查、錯誤代碼、冪等規則都要有單元測試。每張工單一次 | `node:test` + `node:assert/strict`（Node 內建） |
| 2 | Functional Tests｜功能測試 | 必做 | 從模組的對外入口（`src/<模組>/index.js`）照驗收條件走一遍使用者會做的事（例：新增後列得出來、刪除後查不到）。最常改、最重要的路徑每張工單都要驗。每張工單一次 | `node:test`（從 `index.js` import，不 import 內部檔） |
| 3 | Component Tests｜元件測試 | 視情況 | 工單新增或改了一個可以單獨使用的零件（例：新的存放處、新的檢查函式組）時，單獨測它的每一種已定義狀態；只改既有流程的工單不用 | `node:test`（用假的依賴，例 `tests/notes/json-file-store.test.js` 的假檔案系統） |
| 4 | Fuzz Tests｜模糊測試 | 視情況 | 工單新增吃不受信任輸入的入口（解析檔案、匯入資料、命令列參數、網路請求）時要做；用固定的種子產生大量隨機輸入，確認不會當掉、只會丟有代碼的錯誤。其他工單不用 | `node:test` + 測試裡自己寫的小型亂數產生器（固定種子，失敗時印出種子才重現得了） |
| 5 | Property Based Tests｜性質導向測試 | 視情況 | 有「任何合法輸入都應成立」的規則時做（例：同一個請求識別碼送 n 次結果都一樣、長度上限對任何字元都用「字」算）。碰到冪等、上限、排序規則的工單要做 | `node:test` + 自己寫的輸入產生器（同第 4 項） |
| 6 | Formal Verification｜形式化驗證 | 不採用 | 只有一個行程、沒有自己設計的分散式協定或跨服務一致性；排隊處理改動就能保證順序。拆成多個服務、或自己設計鎖和協定時重新評估 | — |
| 7 | Static Analysis｜靜態分析 | 視情況 | 零依賴的 JavaScript 沒有型別檢查器；語法檢查已經包在第 12 項（`node --check`）。改到輸入檢查、錯誤處理、檔案寫入的工單，lead 和副工程師在回報裡各寫一段「讀過哪些分支、沒處理的錯誤路徑」。要加型別檢查（例：TypeScript 或其他檢查器）得新增依賴，要另開工單、使用者同意；加了之後這一項改成必做 | `node --check`（在 `tests/lint.mjs` 裡）；人工閱讀 |
| 8 | Mutation Tests｜變異測試 | 視情況 | 沒有零依賴的變異測試工具。碰到冪等、上限、版本衝突這類關鍵邏輯的工單，副工程師在**複本**上手動改一個條件（例：把 `>` 改成 `>=`），確認測試會紅，結果寫進測試報告。不動工作資料夾 | 人工在 `doc/data/scratch/engineer-support/` 的複本上改 + `node --test` |
| 9 | Coverage Tests｜覆蓋率檢查 | 視情況 | 驗收時看這張工單改到的檔有沒有整段沒被測到（看變更區域，不追全專案的百分比）；這台的 Node 沒有這個功能時寫「未執行：Node 版本不支援」並回報總控 | `node --test --experimental-test-coverage`（Node 內建，實驗功能） |
| 10 | Benchmark Tests｜基準效能測試 | 視情況 | 工單改了演算法、或驗收條件裡有速度的數字時做；先在舊版（複本）量一次當基準，容許值寫在工單 | `node:perf_hooks` 的 `performance.now()`（Node 內建）寫在測試裡 |
| 11 | Contract Tests｜契約測試 | 不採用 | 只有一個模組、唯一的呼叫端跟它一起改一起發布；對外介面由第 2 項從 `index.js` 驗。出現不跟它一起發布的呼叫端（例：另一個服務、對外的 API）時重新評估 | — |
| 12 | Lint Tests｜規則與程式品質檢查 | 必做 | 每張工單驗收時都跑，擋語法錯、留下的 `debugger`、`.only`、衝突記號、結尾換行、行尾空白；成本低、每張都做得到 | `node tests/lint.mjs`（基底附的，零依賴） |
| 13 | Acceptance Tests｜驗收測試 | 必做 | 這個專案每張工單都有驗收條件；副工程師用 `kh test verify` 獨立重跑，人工檢查的條件照步驟做並留紀錄 | `kh test verify` + `npm run check`；人工檢查的紀錄放 `doc/data/test-evidence/WO-NNNN/` |
| 14 | Regression Tests｜回歸測試 | 必做 | 驗收一律跑 `checks.test` 全套，確認沒有弄壞舊的功能；`kh receive` 合併後也會再跑一次 | `node --test`（全套） |
| 15 | Smoke Tests｜冒煙測試 | 必做 | 每個模組有一支最短的冒煙測試（從對外入口 import、走一次核心流程，例 `tests/notes/smoke.test.js`）；新增模組的工單要附，其他工單跑全套時一起跑到 | `node:test`（包在 `node --test` 裡） |
| 16 | Usability Tests｜易用性測試 | 不採用 | 這個基底沒有人直接操作的介面。加了介面（`paths.ui` 有設）時重新評估 | — |
| 17 | UI/UX Tests｜介面與使用體驗測試 | 不採用 | 沒有介面，`paths.ui` 是空的，工單都是 `ui: false`。加了介面就改成必做（美術檢查本來就是門檻） | — |
| 18 | Penetration Tests｜滲透測試 | 視情況 | 工單加了網路入口、身分驗證、授權、檔案路徑由使用者決定這類功能時做，只在授權的測試環境；現在的基底只在本機讀寫一個指定的檔 | 依工單決定（加工具要另開工單、使用者同意）；沒有工具時寫人工測試步驟 |
| 19 | Threat Modeling｜威脅建模 | 視情況 | 專案層級在規劃時做一次（放 `doc/data/specs/`，規格的安全章引用）；工單改變資料流、信任邊界、權限、檔案存放位置時更新 | 文件（規劃師寫，產品經理質問） |
| 20 | Performance Tests｜效能測試 | 視情況 | 規格或工單有效能預算（例：列 1000 筆要在幾毫秒內）時做；沒有預算的工單不做 | `node:perf_hooks`（Node 內建） |
| 21 | Integration Tests｜整合測試 | 視情況 | 現在唯一的外部依賴是檔案系統；碰到存放處、檔案讀寫或新外部依賴的工單要用真的依賴測一次（例：系統暫存資料夾走一次真的磁碟，測完刪掉） | `node:test` + `node:fs`、`node:os` 的暫存資料夾（Node 內建） |
| 22 | Tap Compare｜雙版本結果比對 | 視情況 | 重構、換掉存放處或演算法時，同一組輸入跑舊版和新版，結果要一樣；舊版只在複本上跑 | `node:test`（兩個實作一起 import 比對） |
| 23 | Load Tests｜負載測試 | 不採用 | 單一行程、本機使用，沒有多人同時操作；同時送出的請求已由第 1、5 項驗（排隊、冪等）。變成多人用的服務時重新評估 | — |
| 24 | Shadowing｜影子流量驗證 | 不採用 | 沒有上線的服務、沒有真實流量可以複製 | — |
| 25 | Config Tests｜設定測試 | 視情況 | 工單新增或修改設定（例：`limits` 上限、存放位置）時，測不合法的設定會在建立時就被擋（丟 `TypeError`），合法的會生效 | `node:test` |
| 26 | Soak Tests｜長時間穩定性測試 | 不採用 | 不是長時間運作的服務；每次呼叫都是短的。變成常駐的服務時重新評估，並排進 `docs/loops/` | — |
| 27 | Canarying｜金絲雀發布 | 不採用 | 沒有部署，發布就是合併進主線；沒有可以只導少量流量的平台。不為了它引入平台 | — |
| 28 | Monitoring｜發布期間監控 | 不採用 | 沒有上線的服務 | — |
| 29 | Traffic Shaping｜流量調整與分配 | 不採用 | 沒有路由、分流、限流設定 | — |
| 30 | Feature Flagging｜功能旗標 | 不採用 | 沒有用功能旗標；功能用工單和分支控制 | — |
| 31 | Exception Tracking｜例外追蹤 | 不採用 | 沒有上線的程式，沒有地方收例外；錯誤由錯誤代碼和測試涵蓋。部署成服務時改成視情況（改到例外處理的工單 + 專案層級驗一次） | — |
| 32 | Teeing｜流量分岔與診斷重播 | 不採用 | 沒有正式流量；有需要時再評估 | — |
| 33 | Profiling｜執行效能剖析 | 視情況 | 處理效能或記憶體問題的工單（第 10、20 項量到問題之後）才做；修改後重跑正確性和效能測試 | `node --cpu-prof`、`node --heap-prof`（Node 內建） |
| 34 | Logs/Events｜日誌與事件 | 視情況 | 基底是函式庫，不自己寫日誌，狀況用錯誤代碼回給呼叫端。工單加了可以執行的入口（命令列、服務）時，定事件名稱和必要欄位，不寫個資 | `console` 輸出成一行一筆的 JSON（Node 內建） |
| 35 | Chaos Testing｜混沌測試 | 視情況 | 碰到存放處、寫入失敗、逾時、重試的工單，用假的存放處注入故障（例：寫入失敗、讀到壞資料），確認資料不會只改一半、重送會成功 | `node:test` + 假的存放處（例 `tests/notes/helpers.js` 的 `spyStore`） |
| 36 | Monitoring｜持續營運監控 | 不採用 | 沒有上線的服務、沒有指標和告警 | — |
| 37 | A/B Tests｜A/B 實驗 | 不採用 | 沒有產品假設要驗、也沒有足夠的使用者 | — |
| 38 | Tracing｜分散式追蹤 | 不採用 | 單一行程，一次操作不跨服務；需要看流程時用第 34 項 | — |
| 39 | Dynamic Exploration｜執行中動態探查 | 視情況 | 診斷一個重現得了、但看不出原因的 bug 時，副工程師用除錯器逐步看；結果寫進根因報告 | `node --inspect`（Node 內建） |
| 40 | Real User Monitoring｜真實使用者監測 | 不採用 | 沒有瀏覽器介面，也沒有真實使用者 | — |
| 41 | Auditing｜稽核 | 視情況 | 現在沒有金額、權限、別人的資料。工單加了這些（例：刪除別人的筆記、權限異動）時，必須留痕的操作要有紀錄並測 | `node:test`（驗留痕的內容） |
| 42 | Oncall Experience｜值班與事故處理經驗 | 不採用 | 沒有上線的服務，不需要值班。部署成服務時重新評估 | — |

## 6. 導入優先順序（P1 / P2 / P3，這個專案在哪一級、為什麼）

- **整體：P1**（基本正確性與可恢復性）。原因：這是一個單一行程、零依賴、在本機讀寫一個檔的小模組，沒有金額、庫存、會員權限、多人協作或即時系統。
- P1 的組合在第 5 節的對應：Lint（第 12 項，必做）、型別檢查（第 7 項；零依賴沒有型別檢查器，先用語法檢查和人工閱讀，加型別檢查要另開工單）、單元（第 1 項，必做）、重要整合（第 21 項，碰到檔案系統的工單）、核心功能與回歸（第 2、14 項，必做）、部署冒煙（第 15 項：沒有部署，改成每個模組一支冒煙測試，必做）、結構化日誌（第 34 項，有可執行的入口時）、例外與基本告警（第 31、36 項：沒有上線，不採用）。
- **最先補的不是工具**：每張會改資料的工單，驗收條件一定要有「重送」（同一個請求識別碼）、「寫一半失敗」、「輸入剛好到上限 / 超過一個」三種情境。基底 `tests/notes/` 示範了這三種的測法。
- **目前不到 P2**。原因：沒有金額、庫存、權限、多人同時操作。**什麼情況會升到 P2**：加了上面任何一樣，或變成多人同時用的服務。升級要重新填第 5 節（第 5、8、23、35、41 項要重新選），並重新做開工前質問的對應面向。
- **目前不到 P3**。原因：只有一個行程、沒有部署平台。拆成多個獨立發布的服務、或開始對外提供服務時重新評估。

## 7. 分支、提交、合併的慣例

照 `AGENTS.md` §6：

- **主線只進不改**：正式運作之後（`phase` = `running`），主線（設定檔 `mainBranch`）上的每一個改動都是某條分支被合併進來；沒有人直接在主線 commit（提交檢查會擋）。
- **每個窗口的每次更新**（程式、測試、文件、自己的技能）都一樣：窗口改完 → 回報總控 → 總控用 `kh submit` 開分支、限定路徑 commit、開 PR → 總控整合（核對、排順序、看會不會衝突）→ 問使用者 → 使用者當下說可以 → 總控 `kh receive` 合併。
- **一條分支一件事**：一張工單一條；不屬於工單的改動（技能更新、文件、交接）一批一條。分支名開單後問使用者（`kh branch name WO-NNNN`，記在工單的 `branch` 欄）；沒取就用預設 `<專案代號>-<角色id>/<主題>`；之後可以改名（`kh branch rename`）。
- **git 只由總控做**（`rules.gitWindows`）。其他窗口不 commit、不 push、不切分支，改完告訴總控。
- `kh submit` 一律先 `--dry-run` 看檔案清單；它只 commit 清單裡的路徑，而且會對照每個窗口的可改範圍。
- 主電腦和別台電腦都用 `kh submit` 送；**只有主電腦能 `kh receive`、推主線、打基準標籤**。別台電腦開工先 `kh catchup`。
- 推主線（`kh push --repo code`）每一次都要使用者當下同意（`--said`），上一次的同意不能拿來用。
- 衝突：使用者的字優先；兩邊都是使用者的字就並排給使用者挑；程式衝突看不懂就取消合併，交給主工程師。
- 提交訊息照 `kh submit --what` 寫的「改了什麼」；工單的改動在說明裡寫工單編號。

## 8. 發布與回復

- **發布 = 合併進主線**。這個基底是給別的程式 import 的模組，沒有伺服器要部署；「上線」就是 `kh receive` 把分支合進主線，合併後 `checks.test` 會再跑一次，新冒出來的失敗會讓合併退回。合併前 `kh receive` 也先跑一次 `checks.test` 和 `checks.build`（有設的才跑），看主線現在的狀況：沒過就當場再跑一次。第二次過了 → 當成偶發（印警告：可能是不穩定的測試，要另外處理），合併後照常跑、新冒出來的失敗照常讓合併退回。連兩次都沒過 → 主線本來就是紅的：合併後照樣再跑一次、結果一定印出來；合併後還是沒過，**不退回合併**（主線本來就紅，分不出跟這條分支有沒有關係），但 `kh receive` 的結束代碼不是 0，先把主線修綠再收下一條（總控技能 `doc/skills/control/SKILL.md` §3.12）。
- **版本定位**：開工的最後一步 `kh baseline --tag baseline-v1 --said "<原話>"` 在每個倉庫打同名標籤；之後重大改版再打 `baseline-v2`。
- **回復一張已經合併的工單**：不改歷史、不強制推送（推送檢查會擋）。由規劃師開一張 `type: fix` 或 `chore` 的工單，內容是「把 <工單編號> 的改動退回」，照一般流程走：副工程師先寫能證明「退回後的行為」的測試（紅）→ lead 用 `git revert` 的結果或手動改回（綠）→ 驗收 → 複查 → 合併。
- **回復資料**：JSON 檔存放處寫入是先寫暫存檔再改名，不會留下寫一半的檔；檔案壞了會丟 `STORE_FAILED`、不會蓋掉它。要回到之前的資料，用備份的檔（備份放哪由專案決定，寫在第 9 節）。
- 之後有部署：這一節改寫成「部署到哪、誰能部署（只有主電腦的總控）、部署前跑什麼、部署後冒煙測哪一條、怎麼退回上一版」，並重新選第 5 節的第 15、27、28、31、36、42 項。

## 9. 還沒決定的事

| 事情 | 現在怎麼做 | 什麼時候要決定、誰決定 |
|---|---|---|
| 基底的 `src/notes/` 留著、改掉還是刪掉 | 原樣留著 | 第一張工單由規劃師寫明三選一（看 `src/README.md`），使用者同意。換掉或刪掉時，跟著它的測試（`tests/notes/`）和說明檔（`src/README.md`、`tests/README.md`）一起列進那張工單；刪測試在紅那一棒、刪程式在綠那一棒（規劃師 `SKILL.md` §3.6、§3.8.1） |
| 要不要加型別檢查（會新增依賴） | 不加；第 7 項用語法檢查和人工閱讀 | 程式超過幾個模組、或有第二個人改同一個模組時，規劃師提案，使用者同意才加 |
| 程式檢查要不要換成正式的 Lint 工具（會新增依賴） | 用 `tests/lint.mjs` | 同上 |
| 覆蓋率要不要設門檻 | 不設門檻，只看變更區域有沒有整段沒測到 | 規劃師觀察前五張工單的結果後提案 |
| 每台電腦用哪一個 Node 主版本 | 開工時查目前的長期支援版本，記在第 1 節 | 開工訪談時，總控問使用者 |
| 資料檔的備份放哪 | 還沒有正式資料 | 有正式資料之前，規劃師在規格的營運章寫清楚 |
