# Self Check

> **這個檔是做什麼的**：每張工單驗收時的自我檢查紀錄：有沒有照規格做、檢查有沒有過、文件有沒有同步、有沒有做多或做少。這是「驗收的人」（副工程師）寫的，不是「寫程式的人」寫的；驗收之後，介面工單還有美術檢查、每張工單還有產品經理的完成複查（紀錄在 `doc/data/reviews/WO-NNNN/`，不寫這裡）。
> **誰維護**：副工程師（`engineer-support`）。
> **什麼時候更新**：每次 `kh test verify` 之後記一筆。規劃師做完「規格、計畫、任務對不對得上」的檢查，也可以請副工程師記在這裡。新的加在最上面（這段說明的下面）。

<!-- 每一筆的範本（複製到下面，新的放最上面）：
## YYYY-MM-DD — WO-NNNN — 一句話標題

Spec compliance：（驗收條件 AC-1..AC-n 一條一條寫：過 / 沒過 / 沒驗到）
Scope check：（改的檔有沒有都在工單範圍裡；有沒有做了工單沒寫的事）
Mechanical checks：（kh check 的結果；專案的測試、建置、程式檢查指令的結果）
Methods：（docs/DEV_METHOD.md 第 5 節標「必做」的方法，這次各留了什麼證據；給產品經理填方法涵蓋表用）
Evidence：（doc/data/test-evidence/WO-NNNN/ 的哪幾個檔）
Docs check：（CODE_INDEX、DEV_LOG 有沒有跟著改）
Not verified：（沒驗到的、驗不了的，老實寫）
Verdict：（通過 → verified / 退回 → rework，退回要寫哪一條沒過、怎麼重現；沒有「大致可以」）
-->

## {{DATE}} — KICKOFF — 建立開工包

Spec compliance：不適用（還沒有規格和程式）。
Mechanical checks：還沒跑。開工流程走完之前，`kh check` 不會全部通過。
Docs check：必要文件都是空白範本。
Verdict：可以開始開工訪談。
