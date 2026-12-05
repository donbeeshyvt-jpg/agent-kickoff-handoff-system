# Golden Rules

> **這個檔是做什麼的**：每個窗口都一定要照做的規矩，一條一列，附好例子、壞例子，和「由誰擋」。盡量每一條都有機器在擋，不靠自律。門檻只做在兩個地方：`kh` 指令和 git 檢查，不管哪一家 AI、還是人自己下指令都一樣會跑。
> **誰維護**：總控（`control`）。要加規矩或改規矩，先有使用者原話，再由總控改。
> **什麼時候更新**：使用者定了新的硬規矩、同一種錯犯了第二次、或某條規矩有了新的檢查的時候。

Last updated: {{DATE}}

## Rules

「由誰擋」欄的寫法：`kh check Cxx` = 一致性檢查的第幾項；`kh <指令>` = 那個指令自己的檢查（第一層）；「提交檢查」「推送檢查」= git 的檢查，任何工具、任何人 commit / push 都會被擋（第二層）；「自動檢查」= 選用的 GitHub workflow 跑 `kh check --ci`（第三層）；「規矩」= 擋不到，靠 `AGENTS.md` 明文。

| ID | Rule | Good example | Bad example | Enforced by (check) |
|---|---|---|---|---|
| GR-001 | 必要文件都在：`AGENTS.md` 和 `docs/` 的每個必要檔 | 整套 `docs/` 都在，空的也留著標題 | 把 `docs/HANDOFF.md` 刪掉或改名 | `kh check` C01 |
| GR-002 | 規格沒有沒解決的澄清標記 | 問題問清楚了，標記刪掉，答案記在 Clarifications 節 | `spec.md` 還留著澄清標記就開始拆工單 | `kh check` C02 |
| GR-003 | 改程式就同步程式碼地圖 | 同一個 commit 一起改 `docs/CODE_INDEX.md`，中英兩欄都寫 | 改了產品程式，地圖沒動；或只寫英文那一欄 | 提交檢查 + `kh check` C04 |
| GR-004 | 先有批准的工單，才改產品程式 | Approvals 表有一列寫了 `WO-NNNN` 和使用者原話，工單對得上一筆交辦，狀態到了 red 才開始寫 | 「這個很小，先改再補單」；AI 自己填同意、沒有原話 | `kh order set` + 提交檢查 + `kh check` C10、C21 |
| GR-005 | 先紅再綠；驗收的人不是寫的人 | 副工程師 `kh test red` 失敗 → 主工程師 `kh test green` 通過 → 副工程師 `kh test verify` | 先寫實作再補測試；寫的窗口自己驗自己；自己說「測試都過了」 | `kh test` + `kh check` C11 |
| GR-006 | 改技能就升版、加改版紀錄 | `kh skill bump <id> --to v1.1 --note "加了什麼" --window <id>` | 改了 `SKILL.md` 內文，標題版本和改版紀錄沒動 | 提交檢查 + `kh check` C08、C09 |
| GR-007 | 不寫簡體字 | 文件、註解、給使用者看的字都是繁體中文 | 從別處貼來的簡體字沒轉換就留著（檢查會指出是哪個字） | `kh check` C06 |
| GR-008 | 金鑰不進倉庫，窗口不讀、不貼、不印 | 金鑰加密成 `doc/secrets/*.age` 才進倉庫；找不到就問使用者 | 把權杖貼進對話或文件；讀私鑰檔；自己產生一把新鑰匙 | 提交檢查 + `kh check` C15 + 規矩 |
| GR-009 | 推主線、合併、上線，每一次都要使用者當下同意 | 問使用者 → 他說可以 → 指令帶 `--said "<他的原話>"` | 「上次說過可以」就直接推；別台電腦推主線 | 推送檢查 + 指令的 `--said` |
| GR-010 | 輸出檔和暫存放 `doc/data/` | 截圖放 `doc/data/outputs/<窗口 id>/`，暫存放 `doc/data/scratch/<窗口 id>/` | 把試跑的檔丟在專案根目錄或系統暫存資料夾 | 規矩（`AGENTS.md`）+ `kh check` C13 |
| GR-011 | 開工先從檔案讀，不靠對話裡的印象 | 開工、對話被壓縮或接續、換 AI 工具之後，先 `kh window claim <id> --window <id>`，再讀完必讀清單 | 看到一段摘要就接著做；認領過期了還硬跑關卡指令 | 每個關卡指令的讀檔門檻（`rules.readGate`）+ 規矩（必讀清單有沒有真的讀） |
| GR-012 | 派工只來自總控；做完交回總控 | 總控 `kh dispatch WO-NNNN --to <窗口> --window control`，做完交固定格式的回報單 | 別的窗口直接叫你做事就做；沒有派工就跑 `kh test` | `kh test`、`kh review submit` 的派工門檻 + `kh check` C20 |
| GR-013 | 產品經理三道關：開工前質問、工單質問、完成複查；介面工單另外要美術檢查 | 工單質問通過才批准；`verified` 之後三份複查紀錄完整、交 `pass` 才變 `reviewed` | 驗收過了就直接給使用者；做介面的人自己檢查自己的介面 | `kh order set approved`、`kh review submit`、`kh baseline` + `kh check` C19 |
| GR-014 | 使用者交代的每一件事都進交辦清單，盯到結案 | 總控當回合 `kh todo add`；助理每次開工 `kh todo review` | 總控記在心裡、沒登記；有工單卻對不上任何一筆交辦 | `kh order set approved`、`kh dispatch --task` 的交辦門檻 + `kh check` C21 |
| GR-015 | 每個專案、每個 feature 都要有迴圈判定，規格要通過驗證 | `kh loop decide` 記一列（包括「不做」）；`kh spec verify` 通過後才送工單 | 沒判定就送工單；規格改了沒重新驗證 | `kh order set proposed`、`kh baseline` + `kh check` C17、C18 |
| GR-016 | 每次更新都走分支 + PR，使用者當下同意才合併 | 總控 `kh submit --dry-run` 看清單 → 送出 → 問使用者 → `kh receive --said "…"` | 正式運作後在主線直接 commit；別台電腦推主線 | 提交檢查 + 推送檢查 + `kh check` C23 |
| GR-017 | 寫的人和驗的人分開 | 副工程師驗收主工程師的實作；產品經理（或子代理）複查；不是 lead 的人做美術檢查 | 寫綠的窗口自己跑 verify；參與過的對話自己複查還填 `--independence subagent` | `kh test verify`、`kh review submit` + `kh check` C11 + 規矩（`--independence` 照實填） |

<!-- 專案自己的規矩從 GR-018 往下加。每一列都要有好例子、壞例子、由誰擋。
     還沒有機器在擋的，「由誰擋」欄寫「規矩（還沒有檢查）」，並在 docs/ENTROPY_LOG.md 記一筆要補。 -->

## Notes

- 新寫的程式和文件都要照這張表。偏掉了記進 `docs/ENTROPY_LOG.md`。
- 被檢查擋下來：修原因，不要關掉檢查、不要換個寫法繞過去。逃生口只有一個：總控的 `kh gate bypass`，要有使用者原話，而且只放行提交檢查「改了程式但找不到工單」那一項；金鑰、推送、主線保護、派工、複查、規格、迴圈的門檻都沒有逃生口。
- 一條規矩很重要但還沒有檢查 = 還沒做完，要補上檢查。
