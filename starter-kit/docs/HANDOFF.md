# Handoff

> **這個檔是做什麼的**：專案層級的交接。換一個窗口、換一個 AI 工具、隔了幾天再回來，讀這份就知道現況和下一步。每個窗口自己做到哪，寫在各自的 `doc/skills/<id>/交接.md`，不寫這裡。
> **誰維護**：總控（`control`）。其他窗口做完一段工作，在回報單裡告訴總控要改什麼。
> **什麼時候更新**：每完成一張工單、每次收發完成、方向改變的時候。舊的細節刪掉，只留接手需要的。

Last updated: {{DATE}}

## Current State
開工包剛建立，還在開工（kickoff）階段。還沒有規格、迴圈判定、通用開發法、工單；`src/`、`tests/` 裡如果有東西，是開工時選的基底範例程式。這台電腦還沒綁定，也還沒做版本定位。

## Last Completed Task
KICKOFF：複製開工包、建立 `docs/` 和 `doc/` 骨架。

## Current Branch
（待填）目前在哪個分支。還沒有 git 倉庫就寫「還沒有」。

## Changed Files
開工包的骨架檔：`AGENTS.md`、`kickoff.config.json`、`docs/`、`doc/`、`tools/kickoff/`、`tools/spec/`（選了基底的話還有 `src/`、`tests/`、`package.json`）。

## Test Status
還沒有產品測試。一致性檢查（`kh check`）在開工流程走完之前不會全部通過，這是正常的。

## Known Risks
（待填）沒有就寫「還沒有」。

## Next Safe Task
完成開工流程，照這個順序：

1. **開工訪談**：一次一題問使用者（專案是什麼、`doc/` 放哪、要哪些角色、要不要替哪幾家 AI 工具放薄殼入口檔、用哪套基底、三個選配），紀錄放 `doc/data/specs/`。
2. **專案規劃**（規劃師）：規格（`kh spec`，產出根目錄唯一的 `PROGRAM_SPEC.md`）→ 迴圈判定（`kh loop decide --scope project … --window planner`）→ 通用開發法（`docs/DEV_METHOD.md`）→ feature 文件 → 第一批工單（proposed）→ 完成路線（`doc/data/specs/完成路線.md`）。需要更多角色由總控 `kh window add`。
3. **開工前質問**：總控派產品經理（另一個對話或子代理）質問整份規劃，規劃師修改，直到質問紀錄結論「通過」。
4. **使用者確認**：總控把角色表、規格摘要、迴圈判定、第一批工單、完成路線、質問紀錄給使用者看，拿到當下的同意，記 `APPROVED-001`。
5. **設備綁定**：把這台綁成主電腦（`kh computer setup --name <名字> --main --said "…"`）。
6. **版本定位**：總控助理先備好九項前提的清單（主電腦、倉庫乾淨、`kh check` 通過、規格、迴圈判定、通用開發法、開工前質問、每個角色的檔、範例）給總控；總控在主電腦下 `kh baseline --tag baseline-v1 --said "…" --window control`。完成後 `phase` 變成 `running`，所有門檻開始生效。
7. **開窗口 + 試跑**：每個角色開一個對話，各自 `kh window claim`、讀完必讀清單；第一張工單走完整流程到 `done`。

## Do Not Touch
`.env`、金鑰、`.kickoff-computer.json`、`.kickoff/`、正式環境的設定和資料。

## Useful Commands
- `node tools/kickoff/kh.mjs doctor`：探測環境
- `node tools/kickoff/kh.mjs window list`：看有哪些窗口
- `node tools/kickoff/kh.mjs check`：一致性檢查
- `node tools/kickoff/kh.mjs order list`：看工單
- `node tools/kickoff/kh.mjs todo list --open`：還沒結案的交辦
- `node tools/kickoff/kh.mjs inbox`：等著合併的分支
- `node tools/kickoff/kh.mjs help`：每個指令的完整選項

## Notes for Next Agent
- 先讀 `AGENTS.md`，照它的順序讀檔，不要掃整個程式碼庫。
- 開工第一件事是認領窗口（`kh window claim <id> --window <id>`）；對話被壓縮、被接續、換了 AI 工具，再跑一次。
- 還沒結案的交辦：`kh todo list --open`。等著合併的分支：`kh inbox`。
- 使用者講到哪：看 `docs/CONVERSATION_LOG.md` 的 Active Summary 和最新幾筆。
- 同意過什麼、改過什麼：看 `docs/REQUEST_LOG.md` 的 Approvals 和 Corrections。
- 總控手上還沒結的事：看 `docs/CONTROL_NOTES.md`。
- 會改 `paths.src`、`paths.tests` 的工作，都要先有批准的工單（而且對得上一筆交辦）；派工只來自總控。
- 每個窗口的每次更新都由總控 `kh submit` 送分支、問使用者、`kh receive` 合併；正式運作後主線不直接 commit。
