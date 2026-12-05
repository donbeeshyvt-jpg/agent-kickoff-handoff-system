# 通用開發法（DEV_METHOD）

> 這個檔是做什麼的：這個專案「怎麼開發」的唯一一份說明：用什麼技術、檔案放哪、跑什麼指令、一張工單每一關下什麼指令、四十二項驗證方法各選不選、怎麼分支合併、怎麼發布和回復。這是**空白骨架**；開工時選了基底（`new-project.mjs --base node`、`web` 或 `node+web`）會換成已經填好的版本，可以拿來對照格式和寫到什麼程度。
> 誰維護：開工單規劃師（`planner`）起草和定案，**也是唯一能改這個檔的窗口**（它只在規劃師的可改範圍）。主工程師（`engineer-lead`）和前端工程師（`frontend-engineer`）有技術細節要補時，不直接改這個檔：規劃師把要他們補的格子標成待填的格子（寫法在規劃師 `SKILL.md` §3.6），總控派工；他們把要補的內容寫成補充檔（`doc/data/outputs/<自己的窗口 id>/DEV_METHOD-補充-<日期>.md`，一格一段：哪一節、哪一格、補什麼、依據），回報總控，由規劃師收進來（前端工程師 `SKILL.md` §3.5 同一個做法）。本文（第一個 `##` 之後）還留著待填的格子，`kh check` 的 C22 和版本定位都不會過。別的窗口要改，寫給總控轉達；程式產品經理在開工前質問時質問這一份，但不改它。
> 什麼時候更新：開工流程的專案規劃階段（規格 → 迴圈判定 → **這一份** → feature 文件 → 工單）填第一版；技術棧、指令、目錄、驗證方法的選用、導入等級改了的時候。版本定位（`kh baseline`）要求：沒有任何待填記號、第 5 節四十二列都選好、設定檔 `checks.test` 有填（`kh check` C22）。

建立：{{DATE}}。專案：{{PROJECT_NAME}}。

怎麼填：每一個【待填】換成這個專案的內容；用不到的寫「不適用：原因」，不要刪節。填法和四十二項的起點表在 `doc/skills/product-manager/驗證包/07-範例專案與導入優先順序.md` §3（先填第 6 節，再填第 5 節）。

## 1. 技術棧和版本（查證日期）

【待填】語言、執行環境、框架、資料庫、測試工具、檢查工具，每一樣寫版本和查證日期（在這台實際跑 `--version`，或查官方網站的日期）。加任何依賴都要先有工單、寫 `docs/DECISION_LOG.md`、使用者同意。

## 2. 目錄慣例（程式、測試、介面各放哪）

【待填】產品程式放哪（設定檔 `paths.src`）、正式測試放哪（`paths.tests`）、介面放哪（`paths.ui`；沒有介面寫「不適用：沒有介面」）、測試檔怎麼命名、誰改哪一塊。試跑的資料、報告、截圖一律放 `doc/data/`，但只放在做的那個窗口能改的地方：`doc/data/outputs/<窗口 id>/`（要留的）、`doc/data/scratch/<窗口 id>/`（暫存），或它可改範圍裡的 `doc/data/` 資料夾（例：副工程師的 `doc/data/test-evidence/`）；放錯地方送分支會被擋。另外寫**結構測試（架構不變式）**：這個專案要守哪幾條「程式之間的規矩」（例：哪一層不准 import 哪一層、只有對外入口可以被別的模組 import、介面的程式不直接讀寫資料檔），用什麼測（例：放在 `tests/structural/` 的測試，掃 import 關係），由副工程師照一般流程寫；還沒有要守的寫「不適用：原因」。

## 3. 指令（測試 / 建置 / 檢查；跟設定檔 checks 一致）

【待填】跑全部測試、只跑一個測試檔、建置、程式檢查的指令；寫出 `kickoff.config.json` 的 `checks` 三個欄位要填成什麼（沒有的寫「留空」和原因）。

## 4. 一張工單怎麼做（這個專案的紅 → 綠 → 驗收 → 複查，各用哪條指令）

【待填】用這個專案實際的測試指令，寫出每一關的指令：開單（`kh order new --title "<標題>" --feature <NNN-slug> --window planner`）→ 送出（`kh order set WO-NNNN --status proposed --window planner`）→ 工單質問（`kh review submit … --kind order --window product-manager`）→ 批准（`kh order set … --status approved --approved APPROVED-NNN --said "…" --window control`）→ 先紅（`kh test red WO-NNNN --window engineer-support -- <只跑這張工單的測試>`）→ 再綠（`kh test green WO-NNNN --window <lead> -- <同一條>`）→ 驗收（`kh test verify WO-NNNN --window engineer-support -- <checks.test 的全套>`）→ 介面工單的美術檢查（`kh review submit … --kind ui --window frontend-engineer`）→ 完成複查（`kh review submit … --kind done --window product-manager`，工單變 `reviewed`）→ 使用者收下工單、`accepted` → 送分支 → 使用者同意合併 → `done`。每一關前都要有總控的派工（`kh dispatch`），執行的窗口要有有效的認領（`kh window claim`）。

## 5. 驗證方法選用表

【待填】「選用」只能填 必做 / 視情況 / 不採用；「原因」寫為什麼（必做寫為什麼每張都要，視情況寫條件和頻率，不採用寫為什麼不做、什麼情況會重新考慮）；「用什麼工具」寫這個專案實際用的，不採用寫「—」。方法名稱不要改字，四十二列一列都不能少。

「必做」的意思：每張工單的方法涵蓋表這一項不能是「結果不充分」；填「未執行」或「不適用」時，依據欄除了原因，還要引用 `docs/REQUEST_LOG.md` 批准表找得到的 `APPROVED-NNN`（使用者當下同意這張工單不做這一項的那一列），不然完成複查交不了 pass（`kh review submit WO-NNNN --kind done --window product-manager` 會擋）。所以「有些工單用不到」的方法（例：只有介面工單才會做的），選「視情況」並在原因欄寫條件，不要選「必做」。

| 編號 | 方法 | 選用 | 原因 | 用什麼工具 |
|---|---|---|---|---|
| 1 | Unit Tests｜單元測試 | 【待填】 | 【待填】 | 【待填】 |
| 2 | Functional Tests｜功能測試 | 【待填】 | 【待填】 | 【待填】 |
| 3 | Component Tests｜元件測試 | 【待填】 | 【待填】 | 【待填】 |
| 4 | Fuzz Tests｜模糊測試 | 【待填】 | 【待填】 | 【待填】 |
| 5 | Property Based Tests｜性質導向測試 | 【待填】 | 【待填】 | 【待填】 |
| 6 | Formal Verification｜形式化驗證 | 【待填】 | 【待填】 | 【待填】 |
| 7 | Static Analysis｜靜態分析 | 【待填】 | 【待填】 | 【待填】 |
| 8 | Mutation Tests｜變異測試 | 【待填】 | 【待填】 | 【待填】 |
| 9 | Coverage Tests｜覆蓋率檢查 | 【待填】 | 【待填】 | 【待填】 |
| 10 | Benchmark Tests｜基準效能測試 | 【待填】 | 【待填】 | 【待填】 |
| 11 | Contract Tests｜契約測試 | 【待填】 | 【待填】 | 【待填】 |
| 12 | Lint Tests｜規則與程式品質檢查 | 【待填】 | 【待填】 | 【待填】 |
| 13 | Acceptance Tests｜驗收測試 | 【待填】 | 【待填】 | 【待填】 |
| 14 | Regression Tests｜回歸測試 | 【待填】 | 【待填】 | 【待填】 |
| 15 | Smoke Tests｜冒煙測試 | 【待填】 | 【待填】 | 【待填】 |
| 16 | Usability Tests｜易用性測試 | 【待填】 | 【待填】 | 【待填】 |
| 17 | UI/UX Tests｜介面與使用體驗測試 | 【待填】 | 【待填】 | 【待填】 |
| 18 | Penetration Tests｜滲透測試 | 【待填】 | 【待填】 | 【待填】 |
| 19 | Threat Modeling｜威脅建模 | 【待填】 | 【待填】 | 【待填】 |
| 20 | Performance Tests｜效能測試 | 【待填】 | 【待填】 | 【待填】 |
| 21 | Integration Tests｜整合測試 | 【待填】 | 【待填】 | 【待填】 |
| 22 | Tap Compare｜雙版本結果比對 | 【待填】 | 【待填】 | 【待填】 |
| 23 | Load Tests｜負載測試 | 【待填】 | 【待填】 | 【待填】 |
| 24 | Shadowing｜影子流量驗證 | 【待填】 | 【待填】 | 【待填】 |
| 25 | Config Tests｜設定測試 | 【待填】 | 【待填】 | 【待填】 |
| 26 | Soak Tests｜長時間穩定性測試 | 【待填】 | 【待填】 | 【待填】 |
| 27 | Canarying｜金絲雀發布 | 【待填】 | 【待填】 | 【待填】 |
| 28 | Monitoring｜發布期間監控 | 【待填】 | 【待填】 | 【待填】 |
| 29 | Traffic Shaping｜流量調整與分配 | 【待填】 | 【待填】 | 【待填】 |
| 30 | Feature Flagging｜功能旗標 | 【待填】 | 【待填】 | 【待填】 |
| 31 | Exception Tracking｜例外追蹤 | 【待填】 | 【待填】 | 【待填】 |
| 32 | Teeing｜流量分岔與診斷重播 | 【待填】 | 【待填】 | 【待填】 |
| 33 | Profiling｜執行效能剖析 | 【待填】 | 【待填】 | 【待填】 |
| 34 | Logs/Events｜日誌與事件 | 【待填】 | 【待填】 | 【待填】 |
| 35 | Chaos Testing｜混沌測試 | 【待填】 | 【待填】 | 【待填】 |
| 36 | Monitoring｜持續營運監控 | 【待填】 | 【待填】 | 【待填】 |
| 37 | A/B Tests｜A/B 實驗 | 【待填】 | 【待填】 | 【待填】 |
| 38 | Tracing｜分散式追蹤 | 【待填】 | 【待填】 | 【待填】 |
| 39 | Dynamic Exploration｜執行中動態探查 | 【待填】 | 【待填】 | 【待填】 |
| 40 | Real User Monitoring｜真實使用者監測 | 【待填】 | 【待填】 | 【待填】 |
| 41 | Auditing｜稽核 | 【待填】 | 【待填】 | 【待填】 |
| 42 | Oncall Experience｜值班與事故處理經驗 | 【待填】 | 【待填】 | 【待填】 |

## 6. 導入優先順序（P1 / P2 / P3，這個專案在哪一級、為什麼）

【待填】整體在哪一級、為什麼；哪些 feature 在比較高的級；目前不到哪一級、什麼情況會升；最先補的是哪幾種情境（失敗、重試、並行、恢復）。

## 7. 分支、提交、合併的慣例

【待填】照 `AGENTS.md` §6 寫這個專案的做法：主線只進不改；每個窗口的每次更新都由總控用 `kh submit` 送分支 + PR、問使用者、`kh receive` 合併；一條分支一件事；git 只由總控做；只有主電腦能合併、推主線、部署、打基準標籤；推主線每次都要使用者當下同意。專案自己多的規矩（例：PR 說明要附截圖）寫在這裡。

## 8. 發布與回復

【待填】發布是什麼（合併進主線、部署到哪）、誰能做（只有主電腦的總控）、發布前跑什麼、發布後冒煙測哪一條、怎麼退回上一版（另開工單，不改歷史、不強制推送）、資料怎麼回復。

## 9. 還沒決定的事

【待填】表格：事情、現在怎麼做、什麼時候要決定、誰決定。沒有就寫「沒有」。
