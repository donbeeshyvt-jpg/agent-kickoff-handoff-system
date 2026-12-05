# doc/data/test-evidence/

> **這個檔是做什麼的**：說明這個資料夾放什麼。
> **誰維護**：這份說明由總控維護；資料夾裡的證據由指令寫。
> **什麼時候更新**：證據的格式改了的時候。

- 這裡放每張工單的證據，一張工單一個資料夾：`WO-NNNN/`。
- 內容由指令**自動寫**：
  - `evidence.json`：一個陣列，每一筆都有哪一種紀錄、哪個窗口、哪台電腦、什麼時候。
  - `<階段>-<時間>.log`:`kh test` 那一次測試指令的完整輸出。

| 紀錄的種類 | 誰寫的 | 記了什麼 |
|---|---|---|
| 狀態改變 | `kh order set`、`kh test`、`kh review submit` | 從哪個狀態到哪個、備註 |
| 派工 | `kh dispatch` | 派給誰、哪一關（工單質問 / 紅 / 綠 / 驗收 / 美術檢查 / 完成複查） |
| 紅 / 綠 / 驗收 | `kh test red` / `green` / `verify` | 指令、結束代碼、輸出檔、當下的 commit 編號、程式範圍和測試範圍的內容雜湊、有沒有被標「注意」 |
| 質問 / 美術檢查 / 完成複查 | `kh review submit` | 結果、獨立性、紀錄檔和它們的內容雜湊、用了哪幾項驗證方法 |
| 複查的子代理派工 | `kh review dispatch` | 選了哪幾項方法 |
| 退回重新規劃 | `kh order set … --status proposed --window planner` | 原因、原本的狀態和批准（都作廢） |

- **`evidence.json` 和它列的輸出檔不要手改、不要刪**。證據只認指令寫的紀錄；窗口自己說「測試都過了」不算。提交檢查和 `kh check` 會對工單狀態和這裡的紀錄（例：`green` 以上要有紅和綠；`verified` 以上要有驗收，而且驗收的窗口不是做綠的窗口；當作證明的輸出檔要還在）。
- **人工檢查的截圖和紀錄**（沒辦法自動測的驗收條件）由副工程師放在同一個 `WO-NNNN/` 裡，檔名自己取、看得出是什麼。人工檢查全部通過用 `kh test verify WO-NNNN --manual-pass <人工檢查紀錄檔> --window <support> -- <測試指令>` 記一筆（`--manual-pass` 一定要跟測試指令一起下；紀錄檔要在這個資料夾裡、不是空的，而且不能是測試指令自己寫出來的檔；工單檔頭 `manual: true` 時一定要帶 `--manual-pass` 或 `--manual-fail`）；沒過用 `kh test verify WO-NNNN --window <support> --manual-fail "<哪一步沒過、看到什麼>"` 記一筆。這個資料夾在 `kh order new` 建工單時會一起建好。
- 開工前質問沒有工單，它的紀錄在 `doc/data/reviews/plan/PLAN-NNN/review.json`。質問、複查、美術檢查的紀錄檔本身在 `doc/data/reviews/`。
- 這些檔要進版控（跟著那張工單的分支走），總控核對和使用者確認都看這裡。
- 給人看的整理（摘要、表格）寫在 `docs/TEST_REPORT.md`，比較長的報告檔放 `doc/data/outputs/engineer-support/`。
