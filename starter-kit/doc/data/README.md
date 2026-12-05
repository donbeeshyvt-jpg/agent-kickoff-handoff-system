# doc/data/ 怎麼用

> **這個檔是做什麼的**：說明 `doc/data/` 每個子資料夾放什麼、誰寫、進不進版控，以及「我手上這個檔該放哪裡」怎麼判斷。
> **誰維護**：總控（`control`）。
> **什麼時候更新**：多了新的輸出種類、資料夾結構改了的時候。
>
> 文中 `kh` = `node tools/kickoff/kh.mjs`（在專案根目錄執行）。

## 硬規則

窗口預計輸出的任何檔案、試跑用的測試檔、假資料、測試報告，**優先放 `doc/data/` 底下自己可以改的資料夾**（`outputs/<自己的 id>/`、`scratch/<自己的 id>/`，和自己可改範圍裡列的那幾個；別的窗口的資料夾不要放）。

只有兩種東西不放這裡：

1. 產品程式 → 設定檔 `paths.src` 指的資料夾。
2. 會進自動檢查的正式自動化測試 → 設定檔 `paths.tests` 指的資料夾。

暫存一律放 `doc/data/scratch/<窗口 id>/`。**不放專案根目錄，不放系統暫存資料夾。**

## 每個子資料夾

| 子資料夾 | 放什麼 | 誰寫 | 進不進版控 |
|---|---|---|---|
| `work-orders/` | 開工單 `WO-NNNN-<slug>.md` | 規劃師開單、填內容；狀態只由指令改；「證據」「紀錄」兩節由指令寫 | 進 |
| `todo/` | 交辦清單：`todo.json`（唯一的資料）和 `交辦清單.md`（給人看的表，指令自動重產） | **只由 `kh todo` 寫**（總控加、分類、結案；總控助理核對）。任何人都不手改 | 進（指令自己登記） |
| `specs/` | 規格草稿、訪談紀錄、研究筆記、完成路線、`verify.json`（規格驗證結果，指令寫）、規格工作狀態的快照 | 規劃師；`verify.json` 和快照由 `kh spec` 寫 | 進 |
| `test-evidence/WO-NNNN/` | 派工、紅 / 綠 / 驗收的紀錄：`evidence.json` 和每一次的輸出 `*.log`；人工檢查的截圖和紀錄 | `kh dispatch`、`kh test`、`kh order set`、`kh review submit` 自動寫；人工檢查的附件由副工程師放 | 進 |
| `reviews/plan/PLAN-NNN/` | 開工前的質問紀錄（`質問紀錄.md`、指令寫的 `review.json`） | 產品經理；`review.json` 由 `kh review` 寫 | 進 |
| `reviews/WO-NNNN/` | 每張工單的質問紀錄、功能驗證紀錄、方法涵蓋表、完成複查、美術檢查、發布後紀錄，和複查時留的輸出、截圖 | 產品經理；美術檢查由做檢查的人（前端工程師，或他是 `lead` 時產品經理） | 進 |
| `design/` | 設計稿、截圖、設計變數草稿、美術檢查的證據 | 前端工程師 | 進 |
| `examples/` | 走完整流程的範例：一張範例工單 + 每個角色的範例。只看格式和做到什麼程度 | 開工包附的；擴充角色自己放自己的 | 進 |
| `outputs/<窗口 id>/` | 各窗口要留下來的輸出檔 | 那個窗口自己 | 進 |
| `scratch/<窗口 id>/` | 暫存：用完就丟的東西 | 那個窗口自己 | **不進**（`.gitignore` 擋），用完就清 |

- 「進版控」的意思：`doc/` 跟程式同一個倉庫時，進程式倉庫；`doc/` 是另一個私人倉庫時，進那個筆記倉庫。不管哪一種，**都是走分支進主線**：窗口改完回報總控，總控用 `kh submit` 送（交辦清單這類指令寫的現況檔，由指令自己登記）。
- 每個窗口**固定**可以改自己的 `outputs/<自己的 id>/` 和 `scratch/<自己的 id>/`。別人的不要動。
- `outputs/<窗口 id>/`、`scratch/<窗口 id>/` 由 `kh init` 建好；擴充角色的在 `kh window add` 時建。
- 各子資料夾自己的說明：`work-orders/README.md`、`specs/README.md`、`test-evidence/README.md`、`reviews/README.md`、`design/README.md`、`examples/README.md`、`outputs/README.md`。`todo/` 的說明寫在下面（那個資料夾裡只放指令寫的兩個檔）。

## 交辦清單 `todo/`

- **是什麼**：使用者交代總控的每一件事，一件一筆（`T-NNNN`），一直留到結案。它是「總控的記憶紀錄」的一部分：任何 AI 接手總控，讀這份清單就知道還欠使用者什麼。
- **兩個檔**：`todo.json`（唯一的資料）、`交辦清單.md`（給人看的表，每次指令自動重產）。**不要手改**：手改了，提交檢查和 `kh check` 會發現兩個檔對不上、或跟指令留的封條對不上。這個資料夾不放別的檔。
- **一筆有什麼**：編號、時間、使用者原話、狀態、對應的工單或說明、派給誰、每次改分類的歷程、總控最後更新的時間、助理最後核對的時間。
- **狀態**：`未分類` → `已回答` / `已開單` / `已派工（不需工單）` / `不做` → `完成`。還沒 `完成` 之前可以改分類。一筆可以對好幾張工單，全部到 `done` 才自動結案。

| 指令 | 誰 | 做什麼 |
|---|---|---|
| `kh todo add --text "<使用者原話>" --window control` | 總控 | 使用者交代一件事，當回合加一筆（同時記進 `docs/CONVERSATION_LOG.md`） |
| `kh todo set T-NNNN --as answered\|order\|task\|dropped … --window control` | 總控 | 分類。`order` 要工單編號；`task` 要窗口；`dropped` 要使用者當下說不做的原話 |
| `kh todo done T-NNNN --note "<怎麼確認做完的>" --window control` | 總控 | 結案（`已開單` 的，工單到 `done` 時自動結案；自動結案不關還開著的派工紀錄，指令印出來，等總控逐筆 `kh dispatch --received`）。這筆還開著的派工紀錄不只一筆、或還有開著的而且派給不只一個窗口時會擋：先逐筆 `kh dispatch --received D-NNNN`；只剩一筆、只派給一個窗口的一起關，並印出關了哪一筆（`--as dropped` 一樣） |
| `kh todo list [--open] [--json]` | 任何人 | 列清單 |
| `kh todo review --window control-assistant` | 總控助理 | 核對：還沒分類的、開了單但工單卡住的、派了工沒回報的、說完成但找不到證據的、有工單卻對不上任何一筆交辦的 |

- 工單要批准，要對得上一筆 `已開單` 的交辦；不需要工單的派工要帶交辦編號；`未分類` 超過一天，`kh check` 不過。
- 其他窗口直接收到使用者的話：用 `kh log-prompt` 記下來，回報總控，由總控登記成交辦。

## 這個檔該放哪裡

| 手上的東西 | 放哪裡 |
|---|---|
| 問題說明書（解碼使用者的話之後的整理）、工作單元圖（拆工作的結果） | `doc/data/outputs/control/` |
| 送分支的 PR 說明（沒有遠端時） | `doc/data/outputs/control/pr/<分支名>.md`（指令寫） |
| 訪談紀錄、研究筆記、規格草稿 | `doc/data/specs/` |
| 完成路線（給總控的「可以做到完成」的路線） | `doc/data/specs/完成路線.md` |
| 定案的規格 | 根目錄 `PROGRAM_SPEC.md`（只由規格工具發布）和 `docs/features/NNN-<slug>/`（不在這裡） |
| `kh test` 的執行紀錄、派工紀錄 | `doc/data/test-evidence/WO-NNNN/`（指令自己寫） |
| 人工檢查的截圖和紀錄 | `doc/data/test-evidence/WO-NNNN/`（檔名自己取，看得出是什麼） |
| 質問紀錄、功能驗證紀錄、方法涵蓋表、完成複查、美術檢查 | `doc/data/reviews/`（用 `kh review start` 產生） |
| 複查時試跑的輸出、截圖、子代理交回來的報告 | `doc/data/reviews/WO-NNNN/`（存成新檔） |
| 缺陷與優化建議的總表 | `docs/PRODUCT_REVIEW.md`（不在這裡） |
| 設計稿、畫面截圖、設計變數草稿 | `doc/data/design/` |
| 根因報告、測試報告的附件 | `doc/data/outputs/engineer-support/`；正式的一段寫進 `docs/TEST_REPORT.md` |
| 交辦核對結果、九項前提核對清單、起草的排程 | `docs/CONTROL_NOTES.md`；比較長的放 `doc/data/outputs/control-assistant/` |
| 每日摘要 | `doc/_logs/YYYY-MM-DD.md`（不在這裡） |
| 迴圈規劃書 | `doc/data/outputs/planner/`；迴圈跑出來的報告放跑它的那個窗口的 `outputs/<窗口 id>/` |
| 沒有跨對話傳訊工具時的回報單 | `doc/data/outputs/<窗口 id>/回報-<編號>-<日期>.md` |
| 給使用者看、之後要留的截圖 | `doc/data/outputs/<窗口 id>/` |
| 自己看一眼就不要的截圖 | `doc/data/scratch/<窗口 id>/` |
| 試跑用的假資料、樣本檔 | 要留：`doc/data/outputs/<窗口 id>/`；不留：`doc/data/scratch/<窗口 id>/` |
| 一次性的試跑腳本、實驗程式、程式的複本 | `doc/data/scratch/<窗口 id>/`；之後還要重複用才搬到 `outputs/` |
| 匯出的 CSV、報表、清單 | `doc/data/outputs/<窗口 id>/` |
| 下載的檔、解壓縮出來的東西、中間產物 | `doc/data/scratch/<窗口 id>/` |
| 正式單元測試、整合測試（會進自動檢查） | 設定檔 `paths.tests`（不在這裡） |
| 正式測試要用的固定樣本 | 跟正式測試放一起，在 `paths.tests` 裡 |
| 產品程式 | 設定檔 `paths.src`（不在這裡） |
| 放不上 git 的大檔 | 有開雲端大檔案選配：用 `kh cloud push`；沒開：問總控，不要硬加進版控 |

拿不準就問總控，不要先丟在根目錄。

## 指令寫的檔不要手改

`todo/` 的兩個檔、`test-evidence/**/evidence.json` 和它列的輸出檔、`reviews/**/review.json`、`specs/verify.json`、`outputs/control/pr/**`。這些只認指令寫的紀錄；手改了提交檢查會擋。要更正，用指令重新產生一筆。

## 暫存用完要清

- `scratch/` 不進版控，所以換一台電腦就沒有了。**要留的東西不要放 `scratch/`。**
- 一段工作做完，把自己的 `scratch/<窗口 id>/` 清掉再更新交接。
- `outputs/` 裡過期、沒人會再看的檔也要清，不要越堆越多。
- 任何輸出檔都不可以有金鑰、權杖、個資。截圖裡有 Email 先遮掉。
