<!-- kickoff:dev-method-base 這是基底附的預設內容，還沒照這個專案改過。規劃師逐節對過、改成這個專案的做法之後，刪掉這一行。 -->
# 通用開發法（DEV_METHOD）

> 這個檔是做什麼的：這個專案「怎麼開發」的唯一一份說明：用什麼技術、檔案放哪、跑什麼指令、一張工單每一關下什麼指令、四十二項驗證方法各選不選、怎麼分支合併、怎麼發布和回復。這一份是開工時兩套基底都選（`--base node+web`）附的**已經填好的合併版本**，內容對到 Node 基底的 `src/notes/`、`tests/notes/` 和網頁基底的 `src/web/`、`tests/web/`。
> 誰維護：開工單規劃師（`planner`）起草和定案，**也是唯一能改這個檔的窗口**（它只在規劃師的可改範圍）。前端工程師（`frontend-engineer`）有介面的技術細節要補（第 1 ~ 4、8 節和第 5 節的第 3、16、17、20、40 項）、主工程師（`engineer-lead`）有非介面的部分要補時，不直接改這個檔：規劃師把要他們補的格子標成待填的格子（寫法在規劃師 `SKILL.md` §3.6），總控派工；他們把要補的內容寫成補充檔（`doc/data/outputs/<自己的窗口 id>/DEV_METHOD-補充-<日期>.md`，一格一段：哪一節、哪一格、補什麼、依據），回報總控，由規劃師收進來（前端工程師 `SKILL.md` §3.5 同一個做法）。本文（第一個 `##` 之後）還留著待填的格子，`kh check` 的 C22 和版本定位都不會過。別的窗口要改，寫給總控轉達。產品經理在開工前質問時質問這一份，但不改它。
> 什麼時候更新：技術棧、指令、目錄改了；某一項驗證方法的選用改了（之後的工單照新的走，已經 reviewed 的不回頭改）；導入的等級升了。改完在第 9 節記結果，並通知總控（`kh baseline` 之後的改動照一般流程走分支）。

建立：{{DATE}}。專案：{{PROJECT_NAME}}。

## 1. 技術棧和版本（查證日期）

| 項目 | 用什麼 | 版本 | 查證日期 / 怎麼查的 |
|---|---|---|---|
| 非介面的產品程式 | Node.js 的 ES 模組（基底 `src/notes/`：輸入檢查、錯誤代碼、請求識別碼冪等、時間和識別碼從參數帶進來） | 最低 18 | 在 Node 24 實際跑過 |
| 介面 | 純 HTML / CSS / JavaScript（ES 模組），**不用框架、不用建置工具** | — | 在瀏覽器實際打開示範頁、操作四種狀態、表單、外觀切換，主控台沒有錯誤 |
| 瀏覽器能力 | 只用「廣泛可用」的能力當必要條件（自訂屬性、`:focus-visible`、`clamp()`、邏輯屬性、`prefers-color-scheme`、`prefers-reduced-motion`、`color-scheme`、`dvh`）；`text-wrap: balance` 是新近可用，只當加分 | — | 前端工程師的 `美術包/` 引用的研究筆記（查證日期 2026-11-19）；用新能力之前照 `美術包/` 查基線狀態 |
| 測試和檢查的執行環境 | Node.js（只用來跑測試、靜態檢查和本機伺服器） | 最低 18 | 在 Node 24 實際跑過全部測試和檢查 |
| 依賴 | **沒有任何 npm 依賴** | — | 加任何依賴（框架、測試工具、無障礙掃描工具）都要先有工單、寫 `docs/DECISION_LOG.md`、使用者同意 |
| 測試 | Node 內建的 `node:test` + `node:assert/strict`（測 `validate.js` 這類純函式） | 跟著 Node | — |
| 介面的靜態檢查 | 基底附的 `tests/web/static-check.mjs`（零依賴） | — | — |
| 程式檢查 | 基底附的 `tests/lint.mjs`（零依賴） | — | — |
| 本機看頁面 | 基底附的 `src/web/serve.mjs`（零依賴，只綁 127.0.0.1） | — | — |
| 瀏覽器開發者工具 | 量尺寸、看無障礙樹、模擬深色和減少動態、效能面板 | 跟著瀏覽器 | 美術檢查時記下用的瀏覽器和版本 |

- **Node 的維護期限要在開工時查**：照 Node.js 官方的發布時程，Node 18 在 2025-04-30、Node 20 在 2026-04-30 停止維護。開工時到 Node.js 官方網站確認目前的長期支援版本（LTS），把這台實際用的版本記在這一節。
- **目標瀏覽器**：開工訪談時問使用者（第 9 節）；沒指定就是各家目前的版本加上前一個大版本，手機和桌機各一。
- 改用框架或建置工具：這一份整份重寫，第一張工單就是「把基底換成新技術棧的同一套結構」。

## 2. 目錄慣例（程式、測試、介面各放哪）

| 放什麼 | 放哪 | 誰改 | 規則 |
|---|---|---|---|
| 非介面的產品程式 | `src/<模組>/`（例 `src/notes/`），對外只從 `index.js` 匯出 | 主工程師（非介面工單的 `lead`） | 照 `src/README.md` 的五個原則；改了同一個 commit 改 `docs/CODE_INDEX.md` |
| 非介面的測試 | `tests/<模組>/<名字>.test.js` | 副工程師 | 檔名一定是 `.test.js` / `.test.mjs` |
| 頁面 | `src/web/*.html`（設定檔 `paths.ui` = `["src/web/**"]`） | 前端工程師（介面工單的 `lead`） | 碰到 `src/web/**` 的工單一定是 `ui: true` |
| 樣式 | `src/web/styles/`:`tokens.css`（設計變數三層）、`base.css`、`components.css` | 前端工程師 | 只用變數，不在元件樣式寫色碼；改 `tokens.css` 同時改 `docs/DESIGN_SYSTEM.md` |
| 程式 | `src/web/scripts/`：邏輯（純函式，放 `validate.js` 這類檔）和畫面（`app.js`）分開 | 前端工程師 | 使用者打的字一律用 `textContent` 放進畫面 |
| 正式測試 | `tests/web/<名字>.test.mjs`（設定檔 `paths.tests` = `tests`） | 副工程師 | 檔名一定是 `.test.mjs` / `.test.js` |
| 靜態檢查、程式檢查 | `tests/web/static-check.mjs`、`tests/lint.mjs` | 副工程師（檢查規則要加或改由前端工程師提） | 不是測試，是 `checks.lint` 的指令 |
| 截圖、設計稿、量到的數字 | `doc/data/design/`；某張工單美術檢查的截圖和量測放 `doc/data/design/reviews/WO-NNNN/`（紀錄檔 `美術檢查.md` 在 `doc/data/reviews/WO-NNNN/`） | 前端工程師、檢查的人 | 不放 `src/` |
| 測試證據 | `doc/data/test-evidence/WO-NNNN/` | 只有 `kh test` 寫；人工檢查的截圖和紀錄由副工程師放 | 不手改 `evidence.json` |

## 3. 指令（測試 / 建置 / 檢查；跟設定檔 checks 一致）

`kickoff.config.json`（開工時由總控填；`checks.test` 在版本定位之前一定要填）：

```json
"paths": { "src": ["src"], "tests": ["tests"], "ui": ["src/web/**"] },
"checks": { "test": "node --test", "build": "", "lint": "node tests/lint.mjs && node tests/web/static-check.mjs" }
```

| 要做什麼 | 指令 | 說明 |
|---|---|---|
| 跑全部測試（= `checks.test`） | `node --test` | 驗收時當回歸；`kh receive` 合併後也會跑 |
| 只跑一個測試檔 | `node --test tests/web/<名字>.test.mjs` | 工單的紅、綠用這種 |
| 介面靜態檢查 | `node tests/web/static-check.mjs`（加 `--strict` 時「要人工確認」也算沒過） | 每一項印一行；結束代碼 0 / 1 / 2 |
| 程式檢查 | `node tests/lint.mjs` | 語法、`debugger`、`.only`、衝突記號、結尾換行、行尾空白 |
| 全部一次跑完 | `npm run check` | 等於 `node --test && node tests/lint.mjs && node tests/web/static-check.mjs`；驗收用這條 |
| 本機看頁面 | `node src/web/serve.mjs`（或 `npm run serve`） | 打開印出來的網址；直接雙擊 `index.html` 也看得到，但程式不會跑 |
| 建置（= `checks.build`） | 不需要，留空 | `npm run build` 只印一行說明 |

- 不需要 `npm install`。沒有 npm 的電腦直接打 `node` 那幾條。
- **`node --test` 後面不能給資料夾**（例 `node --test tests/web/`、`node --test tests/notes/`）：Node 會把資料夾當成一個檔去跑，結果失敗。只跑一部分測試時，給檔名（`node --test tests/web/validate.test.mjs`），或給**加引號的**萬用字元（`node --test "tests/web/*.test.mjs"`、`node --test "tests/notes/*.test.js"`；不加引號時，有的 shell 會先自己展開）。
- **紅和綠用同一條指令，以紅的證據記的那一條為準**：`kh test` 記進證據的是它實際收到、拿去跑的那一條（shell 先展開了萬用字元的話，記的是展開之後的檔名）。所以「跟紅同一條」看 `doc/data/test-evidence/WO-NNNN/` 裡紅那一份紀錄的「指令」那一行，綠照那一條打；工單或本檔寫的寫法跟它不一樣（例：一個有引號、一個是展開後的檔名），以紅的證據為準。
- **直接雙擊打開 `index.html` 時程式不會跑**：示範頁的程式是 `type="module"`，網址是 `file://` 時瀏覽器不讓它載入（`src/web/README.md`）；`serve.mjs` 只送 `src/web/` 裡的檔，網頁要讀 `src/<模組>/` 的程式時拿不到。使用者要「直接打開檔案就能用」、或網頁要讀 `src/web/` 以外的程式時，規劃時就要改（規劃師 `SKILL.md` §3.6），寫進第 9 節和工單。
- `package.json` 的 `name` 在開工包裡是「專案代號」的雙大括號佔位字，`kh init` 不會換它；**複製開工包的腳本（`scripts/new-project.mjs --base …`）放基底的 `package.json` 時，就把它換成這個專案的代號（`--slug`）了**，不用手改。專案原本就有 `package.json`（腳本不覆蓋）時，才由總控照腳本印的提示把基底的指令併進去，`name` 照專案原本的。

## 4. 一張工單怎麼做（這個專案的紅 → 綠 → 驗收 → 複查，各用哪條指令）

文中 `kh` = `node tools/kickoff/kh.mjs`。每一條指令前，執行的窗口都要有有效的認領（`kh window claim <id> --window <id>`）；每一關前都要有總控的派工（`kh dispatch`）。下面用介面工單 `WO-0001`（`ui: true`,`lead: frontend-engineer`）、測試檔 `tests/web/<名字>.test.mjs` 當例子。

| 步驟 | 誰 | 指令 | 過關的樣子 |
|---|---|---|---|
| 1. 開單 | 規劃師 | 寫好工單（`ui: true`、`lead: frontend-engineer`）→ `kh order set WO-0001 --status proposed --window planner` | 「驗證方法」表照第 5 節挑；看得到摸得到的驗收條件在測試計畫寫「人工檢查」和步驟 |
| 2. 工單質問 | 總控派、產品經理做 | `kh dispatch WO-0001 --to product-manager --window control` → `kh review start WO-0001 --kind order --window product-manager` → `kh review submit WO-0001 --kind order --result pass --independence window --window product-manager` | 沒有嚴重度「高」還沒解決的題 |
| 3. 批准 | 總控 | `kh order set WO-0001 --status approved --approved APPROVED-NNN --said "<使用者原話>" --window control` | `docs/REQUEST_LOG.md` 有那一列、對得上一筆交辦 |
| 4. 先紅 | 副工程師 | 先跑一次 `npm run check` 記下原本就紅的；照測試計畫寫測試（能自動測的：純函式、靜態檢查的新規則）；`kh test red WO-0001 --window engineer-support -- node --test tests/web/<名字>.test.mjs` | 指令**失敗**，而且是因為功能還沒做 |
| 5. 再綠 | 前端工程師（`lead`） | 只改 `scope_src` 裡的檔，同時改 `docs/CODE_INDEX.md`、`docs/DEV_LOG.md`、要改的話 `docs/DESIGN_SYSTEM.md`；交出去前照 `美術包/18-交付前檢查清單.md` 自己走一遍；`kh test green WO-0001 --window frontend-engineer -- node --test tests/web/<名字>.test.mjs` | 指令**成功**；紅和綠用同一條（以紅的證據記的那一條為準，第 3 節） |
| 6. 驗收 | 副工程師 | `kh test verify WO-0001 --window engineer-support -- npm run check`；照測試計畫的人工檢查步驟做（鍵盤走一遍、320px 寬、深色、放大 200%），截圖放 `doc/data/test-evidence/WO-0001/`；人工檢查沒過：`kh test verify WO-0001 --window engineer-support --manual-fail "<哪一步、看到什麼>"` | `verified` 或 `rework` |
| 7. 美術檢查 | 不是 `lead` 的人：`lead` 是前端工程師，所以由產品經理做（通常派子代理戴「UI/UX 複查」角色） | `kh dispatch WO-0001 --to product-manager --window control` → `kh review start WO-0001 --kind ui --window product-manager` → 照 `美術包/19-美術檢查怎麼做.md` 填十四個面向 → `kh review submit WO-0001 --kind ui --result pass --independence subagent --window product-manager` | 十四個面向沒有「有缺陷」 |
| 8. 完成複查 | 產品經理 | `kh review start WO-0001 --kind done --window product-manager` → `kh review dispatch WO-0001 --methods 1,2,12,13,14,15,17 --window product-manager` → 三份紀錄 → `kh review submit WO-0001 --kind done --result pass --independence subagent --window product-manager` | 第 5 節標「必做」的不是「未執行」或「結果不充分」 → `reviewed` |
| 9. 收尾 | 總控 | 看 diff + 證據 + 複查紀錄 → 給使用者看（附截圖）→ `kh order set WO-0001 --status accepted --said "<原話>" --window control` → `kh submit … --dry-run` → 送出 → 使用者同意合併 → `kh receive --branch <分支名> --said "<原話>"` → `kh order set WO-0001 --status done --window control` | 工單 `done`；總控登記 `docs/TASKS.md` |

- **非介面的工單**（`ui: false`,`scope_src` 在 `src/<模組>/`,`lead: engineer-lead`）：紅和綠用 `node --test tests/<模組>/<名字>.test.js`，綠由 `kh test green WO-NNNN --window engineer-lead -- …`；沒有第 7 步美術檢查；第 8 步的 `--methods` 不用 17。
- 主工程師當 `lead` 的介面工單（少見）：第 7 步由前端工程師做美術檢查。
- 修 bug、沒辦法自動測的條件、人工檢查沒過，做法同非介面工單（總控先派副工程師調查 → 規劃師開 `type: fix` 工單）。
- 每個指令的完整選項以 `kh help` 為準。

## 5. 驗證方法選用表

這個專案的等級是 P1（第 6 節）。「必做」= 每張工單的方法涵蓋表這一項不能是「未執行」或「結果不充分」（這張工單真的沒有東西可驗時寫「不適用：原因」，而且**依據欄要引用 `docs/REQUEST_LOG.md` 批准表找得到的 `APPROVED-NNN`**，也就是使用者當下同意這張工單不做這一項的那一列；必做的填「未執行」也一樣要引用。沒有引用，完成複查交不了 pass）；「視情況」= 原因欄的條件成立才做；「不採用」= 方法涵蓋表寫「不適用：DEV_METHOD 第 5 節不採用，原因 …」。執行頻率寫在原因欄。

| 編號 | 方法 | 選用 | 原因 | 用什麼工具 |
|---|---|---|---|---|
| 1 | Unit Tests｜單元測試 | 必做 | 每張工單先紅再綠；非介面模組的輸入檢查、錯誤代碼、冪等規則，和介面的純函式（檢查規則、狀態怎麼變）都用單元測試驗。每張工單一次 | `node:test` + `node:assert/strict`（Node 內建） |
| 2 | Functional Tests｜功能測試 | 必做 | 非介面：從模組的對外入口（`src/<模組>/index.js`）照驗收條件走一遍。介面：使用者在頁面上做的事照測試計畫的「人工檢查」步驟走一遍（沒有零依賴的瀏覽器自動化），截圖當證據 | `node:test`；人工檢查紀錄放 `doc/data/test-evidence/WO-NNNN/` |
| 3 | Component Tests｜元件測試 | 視情況 | 工單新增或改了一個可以單獨使用的零件時做：非介面（新的存放處、檢查函式組）用假的依賴單獨測；介面元件把每一種已定義的狀態（一般、焦點、出錯、停用、四種清單狀態）都看一遍並截圖 | `node:test`（假的依賴）；瀏覽器 |
| 4 | Fuzz Tests｜模糊測試 | 視情況 | 工單新增吃不受信任輸入的地方（貼上的大段文字、匯入檔案、網址參數）時，用固定種子產生大量隨機字串丟給檢查函式，確認不會當掉 | `node:test` + 測試裡自己寫的亂數產生器（固定種子） |
| 5 | Property Based Tests｜性質導向測試 | 視情況 | 有「任何輸入都應成立」的規則時做（例：任何字串的字數用「字」算、檢查函式不改傳進去的值） | `node:test` + 自己寫的輸入產生器 |
| 6 | Formal Verification｜形式化驗證 | 不採用 | 沒有分散式協定或鎖；單一頁面的程式。出現自己設計的同步協定時重新評估 | — |
| 7 | Static Analysis｜靜態分析 | 視情況 | 零依賴沒有型別檢查器；語法檢查在第 12 項。改到表單、輸入處理、把資料放進畫面的工單，lead 和副工程師在回報裡各寫一段「讀過哪些分支、有沒有把使用者的字當成 HTML」。加型別檢查要新增依賴、另開工單 | `node --check`（在 `tests/lint.mjs`）；人工閱讀 |
| 8 | Mutation Tests｜變異測試 | 視情況 | 碰到檢查規則、顯示錯誤時機這類關鍵邏輯的工單，副工程師在複本上手動改一個條件，確認測試會紅 | 人工在 `doc/data/scratch/engineer-support/` 的複本上改 + `node --test` |
| 9 | Coverage Tests｜覆蓋率檢查 | 視情況 | 驗收時看這張工單改到的 `.js` 檔有沒有整段沒測到（看變更區域）；只有畫面的部分不算 | `node --test --experimental-test-coverage`（Node 內建，實驗功能） |
| 10 | Benchmark Tests｜基準效能測試 | 視情況 | 改了大量資料的處理（例：幾千筆清單的排序、篩選）時，先在舊版量一次當基準 | `performance.now()`（瀏覽器和 Node 都內建） |
| 11 | Contract Tests｜契約測試 | 不採用 | 沒有後端 API；頁面和它的程式一起改一起發布。接上後端 API 時重新評估 | — |
| 12 | Lint Tests｜規則與程式品質檢查 | 必做 | 每張工單驗收都跑程式檢查和介面靜態檢查（標籤、標題階層、跳到主要內容、焦點外框、對比…）；成本低、每張都做得到 | `node tests/lint.mjs`、`node tests/web/static-check.mjs`（基底附的，零依賴） |
| 13 | Acceptance Tests｜驗收測試 | 必做 | 每張工單都有驗收條件；副工程師用 `kh test verify` 獨立重跑，人工檢查的條件照步驟做並留截圖 | `kh test verify` + `npm run check`；人工檢查紀錄 |
| 14 | Regression Tests｜回歸測試 | 必做 | 驗收一律跑全套；靜態檢查也是全頁面一起跑，改一頁不會弄壞別頁的結構 | `npm run check`（`node --test` 全套 + 兩支檢查） |
| 15 | Smoke Tests｜冒煙測試 | 必做 | 每張工單驗收時：用本機伺服器打開每一頁，確認載得出來、主控台沒有錯誤、主要按鈕按得到；靜態檢查對全部頁面跑過 | `node src/web/serve.mjs` + 瀏覽器主控台；`node tests/web/static-check.mjs` |
| 16 | Usability Tests｜易用性測試 | 視情況 | 改了主要任務的流程（觀眾卡的前三個任務）時，找沒看過這個畫面的人（或沒參與的對話 / 子代理）做五秒檢查和任務走查；找不到真人要在紀錄寫用什麼代替 | 照 `美術包/01-觀眾視角.md` §4 的步驟；紀錄放 `doc/data/reviews/WO-NNNN/` |
| 17 | UI/UX Tests｜介面與使用體驗測試 | 視情況 | `ui: true` 的工單一定要做：要過美術檢查（介面門檻），十四個面向都要有結論；`ui: false` 的工單寫「不適用：沒有改介面」。這一項標「視情況」不標「必做」的原因：標「必做」的方法填「不適用」要引用批准編號，沒有改介面的工單不該被這樣擋；介面工單有介面門檻把關，不會因此漏掉 | `kh review submit --kind ui` + `美術包/19-美術檢查怎麼做.md`；瀏覽器開發者工具 |
| 18 | Penetration Tests｜滲透測試 | 視情況 | 接上後端、登入、或把網址參數 / 使用者的字放進頁面時做，只在授權的測試環境；現在的示範頁沒有後端，使用者的字一律用 `textContent` 放 | 依工單決定（加工具要另開工單）；沒有工具時寫人工測試步驟 |
| 19 | Threat Modeling｜威脅建模 | 視情況 | 專案層級在規劃時做一次（放 `doc/data/specs/`）；工單改變資料流（開始送資料到後端、存使用者資料、加第三方程式）時更新 | 文件（規劃師寫，產品經理質問） |
| 20 | Performance Tests｜效能測試 | 視情況 | 有效能預算的工單，或加了圖片、字型、第三方程式的工單：LCP 2.5 秒以內、INP 200 毫秒以內、CLS 0.1 以內（實驗室量測用模擬手機和慢網路；實驗室量不到 INP，用總阻塞時間代替） | 瀏覽器開發者工具的效能面板和 Lighthouse 面板 |
| 21 | Integration Tests｜整合測試 | 視情況 | 現在唯一的外部依賴是檔案系統；碰到存放處、檔案讀寫或新外部依賴的工單要用真的依賴測一次（例：系統暫存資料夾走一次真的磁碟，測完刪掉） | `node:test` + `node:fs`、`node:os` 的暫存資料夾（Node 內建） |
| 22 | Tap Compare｜雙版本結果比對 | 視情況 | 重寫一個元件或換掉檢查規則時，同一組輸入在舊版和新版的結果要一樣（畫面就並排截圖比對） | `node:test`（兩版純函式一起比）；截圖並排 |
| 23 | Load Tests｜負載測試 | 不採用 | 靜態頁面，沒有伺服器端的處理 | — |
| 24 | Shadowing｜影子流量驗證 | 不採用 | 沒有上線的服務、沒有真實流量 | — |
| 25 | Config Tests｜設定測試 | 視情況 | 改了設計變數（特別是顏色）或 `FORM_LIMITS` 這類設定的工單：靜態檢查的對比在淺色和深色都要過；上限改了，畫面上的字和檢查規則要一致 | `node tests/web/static-check.mjs`;`node:test` |
| 26 | Soak Tests｜長時間穩定性測試 | 不採用 | 不是長時間運作的服務 | — |
| 27 | Canarying｜金絲雀發布 | 不採用 | 沒有部署平台；不為了它引入平台 | — |
| 28 | Monitoring｜發布期間監控 | 不採用 | 還沒有上線的網站。部署之後改成視情況 | — |
| 29 | Traffic Shaping｜流量調整與分配 | 不採用 | 沒有路由、分流設定 | — |
| 30 | Feature Flagging｜功能旗標 | 不採用 | 沒有用功能旗標 | — |
| 31 | Exception Tracking｜例外追蹤 | 不採用 | 還沒有上線，沒有地方收瀏覽器的例外；開發時看主控台（第 15 項）。上線後改成視情況 | — |
| 32 | Teeing｜流量分岔與診斷重播 | 不採用 | 沒有正式流量；有需要時再評估 | — |
| 33 | Profiling｜執行效能剖析 | 視情況 | 第 20 項量到問題（例：互動卡頓）時，找出慢在哪；修改後重跑正確性和效能 | 瀏覽器開發者工具的效能面板 |
| 34 | Logs/Events｜日誌與事件 | 視情況 | 基底是函式庫，不自己寫日誌，狀況用錯誤代碼回給呼叫端。工單加了可以執行的入口（命令列、服務）時，定事件名稱和必要欄位，不寫個資 | `console` 輸出成一行一筆的 JSON（Node 內建） |
| 35 | Chaos Testing｜混沌測試 | 視情況 | 非介面：碰到存放處、寫入失敗、重試的工單，用假的存放處注入故障，確認資料不會只改一半、重送會成功。介面：接上網路請求的工單模擬斷網、很慢、回錯誤，確認有載入中和錯誤的樣子、輸入沒有不見 | `node:test` + 假的存放處（例 `tests/notes/helpers.js`）；瀏覽器開發者工具的網路節流和離線模式 |
| 36 | Monitoring｜持續營運監控 | 不採用 | 還沒有上線 | — |
| 37 | A/B Tests｜A/B 實驗 | 不採用 | 沒有產品假設要驗、也沒有足夠的使用者 | — |
| 38 | Tracing｜分散式追蹤 | 不採用 | 沒有多個服務 | — |
| 39 | Dynamic Exploration｜執行中動態探查 | 視情況 | 診斷重現得了、但看不出原因的介面 bug 時，用中斷點和元素檢查逐步看；結果寫進根因報告 | 瀏覽器開發者工具 |
| 40 | Real User Monitoring｜真實使用者監測 | 不採用 | 還沒有真實使用者。上線、有流量之後改成視情況，並先決定資料怎麼遮蔽 | — |
| 41 | Auditing｜稽核 | 視情況 | 現在沒有金額、權限、別人的資料。工單加了這些（例：刪除別人的筆記、權限異動）時，必須留痕的操作要有紀錄並測 | `node:test`（驗留痕的內容） |
| 42 | Oncall Experience｜值班與事故處理經驗 | 不採用 | 還沒有上線，不需要值班 | — |

## 6. 導入優先順序（P1 / P2 / P3，這個專案在哪一級、為什麼）

- **整體：P1**。原因：一個零依賴的 Node 模組加一個靜態的網頁介面，沒有伺服器、沒有金額、庫存、會員權限、多人協作或即時系統。
- P1 的組合在第 5 節的對應：Lint（第 12 項，必做，含介面靜態檢查）、型別檢查（第 7 項：零依賴沒有型別檢查器，先用語法檢查和人工閱讀）、單元（第 1 項，必做）、重要整合（第 21 項：目前唯一的外部依賴是檔案系統，碰到它的工單要做）、核心功能與回歸（第 2、14 項，必做）、部署冒煙（第 15 項：還沒部署，改成本機打開每一頁，必做）、結構化日誌（第 34 項，還沒有後端）、例外與基本告警（第 31、36 項，還沒上線）。P1 提醒「沒有瀏覽器介面的服務不必加瀏覽器測試」，這個專案有介面，所以第 17 項必做、第 2 項用人工檢查補瀏覽器那一段。
- **最先補的不是工具**：每張會改資料的工單驗收條件一定要有「重送（同一個請求識別碼）」「寫一半失敗」「剛好到上限 / 超過一個」；每張介面工單一定要有「空的、出錯、載入中」三種樣子，和「只用鍵盤做得完」一條。
- **目前不到 P2**。什麼情況會升：接上後端並有會員、金額、多人同時編輯。升級要重新填第 5 節。
- **目前不到 P3**。上線、有流量、頻繁發布時重新評估。

## 7. 分支、提交、合併的慣例

照 `AGENTS.md` §6：

- **主線只進不改**：正式運作之後，主線上的每一個改動都是某條分支被合併進來；沒有人直接在主線 commit（提交檢查會擋）。
- **每個窗口的每次更新**（程式、測試、文件、自己的技能）都一樣：改完 → 回報總控 → 總控用 `kh submit` 開分支、限定路徑 commit、開 PR → 總控整合 → 問使用者 → 使用者當下說可以 → 總控 `kh receive` 合併。
- **一條分支一件事**：一張工單一條；不屬於工單的改動一批一條。分支名開單後問使用者（`kh branch name WO-NNNN`，記在工單的 `branch` 欄）；沒取就用預設 `<專案代號>-<角色id>/<主題>`；之後可以改名（`kh branch rename`）。
- **git 只由總控做**（`rules.gitWindows`）；其他窗口不 commit、不 push、不切分支。
- `kh submit` 一律先 `--dry-run` 看檔案清單；它會對照每個窗口的可改範圍。
- **只有主電腦能 `kh receive`、推主線、部署、打基準標籤**；別台電腦開工先 `kh catchup`，做完 `kh submit`。
- 推主線每一次都要使用者當下同意（`--said`）。
- 衝突：使用者的字優先；兩邊都是使用者的字就並排給使用者挑；看不懂的程式衝突取消合併，交給 lead。
- 介面工單的 PR 說明附截圖的位置（`doc/data/reviews/WO-NNNN/`）。

## 8. 發布與回復

- **現在的發布 = 合併進主線**。示範頁沒有部署；`kh receive` 合併後 `checks.test` 會再跑一次，新冒出來的失敗會讓合併退回。合併前 `kh receive` 也先跑一次 `checks.test` 和 `checks.build`（有設的才跑），看主線現在的狀況：沒過就當場再跑一次。第二次過了 → 當成偶發（印警告：可能是不穩定的測試，要另外處理），合併後照常跑、新冒出來的失敗照常讓合併退回。連兩次都沒過 → 主線本來就是紅的：合併後照樣再跑一次、結果一定印出來；合併後還是沒過，**不退回合併**（主線本來就紅，分不出跟這條分支有沒有關係），但 `kh receive` 的結束代碼不是 0，先把主線修綠再收下一條（總控技能 `doc/skills/control/SKILL.md` §3.12）。
- **版本定位**：`kh baseline --tag baseline-v1 --said "<原話>"`（總控在主電腦下指令）。
- **之後要部署成網站**：因為不用建置，部署就是把 `src/web/` 的檔放到靜態主機。部署前跑 `npm run check`；部署後冒煙測試打開每一頁看主控台；部署只有主電腦的總控做，每次要使用者當下同意。部署方式定了，把這一段改寫成實際的步驟，並重新選第 5 節第 15、20、28、31、36、40 項。
- **回復一張已經合併的工單**：不改歷史、不強制推送。規劃師開一張 `type: fix` 或 `chore` 的工單「把 <工單編號> 的改動退回」，照一般流程走（先寫能證明退回後行為的測試或人工檢查步驟，再改回，再驗收、美術檢查、複查）。已經部署的，再照上一版的檔重新部署一次。
- **使用者在瀏覽器存的東西**：示範頁只存「外觀」一個選擇（`localStorage` 的 `theme`），讀不到就跟著系統，不影響回復。

## 9. 還沒決定的事

| 事情 | 現在怎麼做 | 什麼時候要決定、誰決定 |
|---|---|---|
| 基底的 `src/notes/` 和示範頁留著、改掉還是刪掉 | 原樣留著 | 第一張介面工單由規劃師寫明，使用者同意。換掉或刪掉時，跟著它的測試（`tests/notes/`、`tests/web/`）、說明檔（`src/README.md`、`src/web/README.md`、`tests/README.md`、`tests/web/README.md`）、設計系統的段落、示範樣式、`serve.mjs` 印的字樣一起列進工單；跟使用者的限制衝突的（例：示範頁把外觀記在瀏覽器裡）也是。刪測試在紅那一棒、刪程式在綠那一棒（規劃師 `SKILL.md` §3.6、§3.8.1） |
| 目標瀏覽器和最小寬度 | 各家目前版本 + 前一版；最小 320px | 開工訪談時總控問使用者 |
| 要不要加瀏覽器自動化或無障礙掃描工具（會新增依賴） | 不加；第 2、17 項用人工檢查，第 12 項用零依賴的靜態檢查 | 頁面超過三頁、或人工檢查常常漏東西時，規劃師提案，使用者同意 |
| 品牌色、字體 | 用基底的中性色 + 藍、系統字 | 使用者有品牌規範時，前端工程師改 `tokens.css` 和 `docs/DESIGN_SYSTEM.md` |
| 部署到哪 | 還沒有部署 | 要上線之前，規劃師在規格的營運章寫清楚 |
| 每台電腦用哪一個 Node 主版本 | 開工時查目前的 LTS，記在第 1 節 | 開工訪談時總控問使用者 |
