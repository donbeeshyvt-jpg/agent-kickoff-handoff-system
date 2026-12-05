# Spec Kit Mapping

> **這個檔是做什麼的**：對照表。規格導向開發（Spec Kit）的每一步，在這個專案裡對應到哪個檔、哪個窗口做。找不到「這種東西該寫在哪」的時候看這裡。
> **誰維護**：總控（`control`）。
> **什麼時候更新**：資料夾結構或流程改了的時候。平常不用動。

Last updated: {{DATE}}

## Mapping

| Spec Kit command | Artifact | Location here | 誰做 |
|---|---|---|---|
| /constitution | 專案的原則和禁止事項 | `docs/REQUIREMENTS.md` + `docs/GOLDEN_RULES.md` | 規劃師起草，總控定案 |
| /specify | 整個專案的規格（唯一一份，二十六章） | 根目錄 `PROGRAM_SPEC.md`（只由規格工具發布；`kh spec verify` 通過才算數，結果在 `doc/data/specs/verify.json`） | 規劃師（規格包 G0 ~ G6） |
| /specify | 一個功能的規格 | `docs/features/NNN-<slug>/spec.md` | 規劃師 |
| /clarify | 澄清紀錄 | `spec.md` 的 Clarifications 節 | 規劃師問，使用者答 |
| /plan | 技術計畫 | `docs/features/NNN-<slug>/plan.md` | 規劃師 |
| /tasks | 任務清單 | `docs/features/NNN-<slug>/tasks.md`，總表 `docs/TASKS.md` | 規劃師拆，總控登記總表 |
| /analyze | 規格、計畫、任務對不對得上 | `tasks.md` 最後一節，或 `docs/SELF_CHECK.md` | 規劃師 / 副工程師 |
| /implement | 程式和正式測試 | 設定檔的 `paths.src`、`paths.tests` | 副工程師先寫會失敗的測試（`kh test red`）；工單的 `lead`（主工程師，介面工單是前端工程師）讓它通過（`kh test green`）；副工程師獨立驗收（`kh test verify`） |

## 這個專案多出來的東西（Spec Kit 沒有的）

| 東西 | 放哪裡 | 說明 |
|---|---|---|
| 開工單 | `doc/data/work-orders/WO-NNNN-<slug>.md` | 一件可以獨立完成、獨立驗收的工作。規格寫在 `docs/features/`，執行和證據記在工單 |
| 測試證據 | `doc/data/test-evidence/WO-NNNN/` | `kh test`、`kh dispatch`、`kh review` 自動寫的紀錄（`evidence.json`，不手改） |
| 迴圈判定和迴圈 | `docs/loops/LOOP_PORTFOLIO.md`、`LOOP-NNN.md`、`STATE-NNN.md` | 專案一次、每個 feature 一次都要判定（包括「不做」）；`kh loop decide` |
| 通用開發法 | `docs/DEV_METHOD.md` | 技術棧、指令、一張工單怎麼做、四十二項驗證方法選用表 |
| 設計系統 | `docs/DESIGN_SYSTEM.md` | 前端工程師維護；沒有介面寫「不適用」 |
| 質問、美術檢查、完成複查 | `doc/data/reviews/plan/PLAN-NNN/`、`doc/data/reviews/WO-NNNN/` | 產品經理三道關（開工前質問、工單質問、完成複查）和介面工單的美術檢查；`kh review` |
| 缺陷和優化建議總表 | `docs/PRODUCT_REVIEW.md` | 產品經理維護 |
| 交辦清單 | `doc/data/todo/` | 使用者交代總控的每一件事；只由 `kh todo` 寫 |
| 規格草稿、訪談紀錄 | `doc/data/specs/` | 還沒定案的東西。定案後才搬進 `docs/features/` |
| 批准紀錄 | `docs/REQUEST_LOG.md` 的 Approvals 表 | 每張工單批准前要有一列 `APPROVED-NNN`；迴圈上線和升級也各要一列 |

## 澄清標記怎麼寫

規格裡還沒問清楚的地方，用方括號標記：`[NEEDS CLARIFICATION: 要問的問題]`。

- 只寫在 `spec.md` 裡，問清楚之後把標記刪掉，答案記進 Clarifications 節。
- 指令怎麼認：只要出現 `NEEDS CLARIFICATION`（不分大小寫，中間夾空白、連字號、底線、全形字也算）就算待澄清標記，沒有例外，指令一律擋。要寫「已經沒有待澄清的事」，請寫「沒有待澄清的標記」，不要寫出那個英文詞。
- `kh check`（C02）會擋：任何 feature 的 `spec.md`、`plan.md`、`tasks.md` 還留著這個標記，就不能往下規劃。
- 規格門檻：工單從 draft 送到 proposed 時，`kh order set` 會檢查 `PROGRAM_SPEC.md` 通過驗證、feature 的三個檔都在而且沒有這個標記、工單的 `spec_refs` 在規格裡找得到（C17）。
