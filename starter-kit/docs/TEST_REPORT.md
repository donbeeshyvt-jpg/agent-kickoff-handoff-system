# Test Report

> **這個檔是做什麼的**：測試報告的摘要。每張工單跑了哪些測試、結果怎樣、哪些沒跑。給總控核對、給使用者看的時候用這份。
> **誰維護**：副工程師（`engineer-support`）。
> **什麼時候更新**：每次 `kh test red` 和 `kh test verify` 之後記一筆；做完 bug 的重現和根因調查之後也記一筆。新的加在最上面（這段說明的下面）。兩個關卡都要先有總控的派工紀錄，指令才會執行。
>
> - 這裡只寫摘要。原始的執行紀錄由 `kh test` 自動存在 `doc/data/test-evidence/WO-NNNN/`，**那個才是證據**，不要手改。
> - 很長的報告檔（整理過的表格、截圖）放 `doc/data/outputs/engineer-support/`，這裡寫檔名就好。

<!-- 每一筆的範本（複製到下面，新的放最上面）：
## YYYY-MM-DD — WO-NNNN — 紅 / 驗收 — 一句話標題

Environment：（哪台電腦、什麼系統、執行環境的版本）
Command：（實際跑的測試指令）
Baseline：（寫紅之前先跑一次 checks.test 全套，原本就紅的有哪些）
Result：（幾個通過、幾個失敗；紅的階段要寫「失敗的原因是功能還沒做」）
Evidence：（doc/data/test-evidence/WO-NNNN/ 的檔名）
Acceptance criteria：（AC-1..AC-n 各對到哪個測試、結果）
Not run：（沒跑的測試和原因，老實寫）
Bugs found：（發現的問題：怎麼重現、根因在哪、交給誰）
-->

## {{DATE}} — KICKOFF — 建立開工包

Environment：只有骨架。
Automated tests：還沒有。
Not run：產品測試（還沒有程式）。
