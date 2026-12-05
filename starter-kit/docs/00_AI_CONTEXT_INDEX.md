# AI Context Index

> **這個檔是做什麼的**：專案的一頁總覽：是什麼、怎麼跑、怎麼測、現在做到哪。新窗口先 `kh window claim <id> --window <id>` 拿開工簡報、讀完 `AGENTS.md` 和自己的必讀清單之後，第一個讀這份。
> **誰維護**：總控（`control`）。其他窗口發現內容過期，回報總控改。
> **什麼時候更新**：技術選定了、執行 / 測試 / 建置的指令變了、目前在做的功能換了、開工階段結束了。

Last updated: {{DATE}}

## Project Purpose
{{PROJECT_NAME}}：（待填）一句話說這個專案是做什麼的。

## User / Product Goal
（待填）使用者想靠這個專案達成什麼。細節在 `docs/PROJECT_VISION.md`。

## Current Status
開工包剛建立，還在開工階段（`kickoff.config.json` 的 `phase` = `kickoff`）。還沒有規格（`PROGRAM_SPEC.md`）、迴圈判定、通用開發法、工單；開工時選了基底的話，`src/`、`tests/` 裡是基底範例程式（不是這個專案的需求）。

七個基本角色：總控、總控助理、開工單規劃師、程式產品經理、主工程師、副工程師、前端工程師（加上使用者追加的擴充角色）。每個窗口開工、對話被壓縮或接續之後，都先跑 `kh window claim <id> --window <id>`，從檔案重讀自己是誰、跟其他角色的關係、做到哪。

## Tech Stack
（待填）規劃完成後寫：語言、框架、資料庫、部署在哪裡。還沒決定就寫「還沒決定」。完整的技術棧、指令、驗證方法選用表在 `docs/DEV_METHOD.md`；介面的設計規則在 `docs/DESIGN_SYSTEM.md`。

## How to Run
（待填）在本機把專案跑起來的指令。還沒有就寫「還沒有」。

## How to Test
（待填）跑測試的指令。要跟 `kickoff.config.json` 的 `checks.test` 一樣。

## How to Build
（待填）建置的指令。要跟 `kickoff.config.json` 的 `checks.build` 一樣。

## Current Feature
（待填）現在在做哪個功能，寫 `docs/features/NNN-<slug>/`、工單編號 `WO-NNNN` 和狀態（draft → proposed → approved → red → green → verified → reviewed → accepted → done）。手上還沒結案的交辦看 `doc/data/todo/交辦清單.md`。

## Architecture Summary
（待填）兩三句話。完整的在 `docs/ARCHITECTURE.md`。

## Important Files
看 `docs/CODE_INDEX.md`（程式碼地圖）。窗口和技能看 `doc/skills/README.md`。整個專案的規格是根目錄的 `PROGRAM_SPEC.md`（只能由規格工具發布，任何窗口都不直接改）。缺陷和優化建議的總表是 `docs/PRODUCT_REVIEW.md`。

## Do Not Touch Without Approval
- `.env`、任何金鑰和權杖
- `.kickoff-computer.json`、`.kickoff/`、`.spec-work/`
- 根目錄的 `PROGRAM_SPEC.md`（只由規格工具發布）
- 只能由指令寫的檔（例）：`doc/data/todo/**`、`evidence.json`、`review.json`、`doc/_基準.json`、`doc/data/specs/verify.json`、`doc/_logs/收發紀錄.md`。完整清單以 `AGENTS.md` §9 第 5 條（`tools/kickoff/lib/core.mjs` 的 `COMMAND_WRITTEN`）為準
- 正式環境的設定和資料
- （待填）這個專案另外不能碰的東西

## AI Tools In Use（這次用的 AI 工具）
【待填】由總控填，內容是開工訪談第 16 題的答案：用哪一家 AI 工具、各層級（最強 / 中階 / 輕量）對到哪一個模型、有沒有子代理功能、能不能在同一段對話換模型（不能換的：開工那一段對話用最強做完）、AI 窗口能不能開瀏覽器 / 截圖 / 看主控台、使用者用哪些瀏覽器、能不能雙擊打開本機網頁檔。模型的答案也記在 `kickoff.config.json` 的 `modelTiers`。怎麼照層級分派，看 `doc/skills/_shared/模型分級與子代理派發.md`。還沒決定就寫「還沒決定」。

## Known Risks
（待填）已經知道的風險。沒有就寫「還沒有」。

## Next Safe Step
完成開工流程的九個階段：探測 → 開工訪談 → 複製開工包 → 專案規劃（規格 → 迴圈判定 → 通用開發法 → feature 文件 → 第一批工單 → 完成路線）→ 開工前質問（產品經理）→ 使用者確認 → 設備綁定 → 版本定位 → 開窗口 + 試跑。細節看 `docs/HANDOFF.md` 和 `AGENTS.md`。
