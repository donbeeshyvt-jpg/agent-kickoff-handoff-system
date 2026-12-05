# 開工單（work-orders）怎麼用

> **這個檔是做什麼的**：用白話說明開工單怎麼開、有哪些欄位和狀態、每一步誰可以做、每一棒誰派。
> **誰維護**：總控（`control`）。
> **什麼時候更新**：工單的格式或流程改了的時候。
>
> 文中 `kh` = `node tools/kickoff/kh.mjs`（在專案根目錄執行）。每個指令的完整選項以 `kh help` 為準。

## 開工單是什麼

一件可以**獨立完成、獨立驗收**的工作，一個檔：`WO-NNNN-<slug>.md`（`NNNN` 是四位流水號）。

規格寫在根目錄的 `PROGRAM_SPEC.md` 和 `docs/features/NNN-<slug>/`；工單寫的是「這一件誰做、範圍到哪、怎樣算做完、用哪些方法驗、做到哪、驗過了沒」。

## 工單長什麼樣

檔頭（單行 `key: value`，不用巢狀）：

| 欄位 | 意思 |
|---|---|
| `id`、`title` | 編號、一句話 |
| `type` | `feature`（新功能）、`fix`（修 bug）、`chore`（不改行為的整理）。三種都要走完整流程 |
| `feature` | 對應的功能資料夾。一定要填，而且 `docs/features/<feature>/` 的 `spec.md`、`plan.md`、`tasks.md` 都要在 |
| `spec_refs` | 這張工單實現規格裡的哪幾條（逗號分開）。每一個都要在 `PROGRAM_SPEC.md` 裡找得到 |
| `ui` | 會不會改到使用者看得到的介面。`scope_src` 碰到設定檔 `paths.ui` 就一定要是 `true` |
| `manual` | 有沒有人工檢查的步驟：`true` 或 `false`，預設 `false`；`ui: true` 的工單預設 `true`（`kh order new` 可以用 `--manual` / `--no-manual` 指定）。測試計畫有「人工檢查」那一列的工單要寫 `true`。`true` 的工單驗收時，`kh test verify` 要帶 `--manual-pass <人工檢查紀錄檔>`（一定要跟測試指令一起下；測試指令自己寫出來的檔不能當紀錄）或 `--manual-fail`，兩個都沒帶會被擋；完成複查前一定要有人工檢查通過的紀錄，沒有的話交完成複查會被擋。舊工單沒有這個欄位時當成 `false`（`ui: true` 的舊工單會印一行提醒） |
| `status`、`approved` | 狀態、批准編號（只由指令改） |
| `planner`、`lead`、`support` | 誰規劃、誰做、誰寫測試和驗收。`ui: true` 的工單，`lead` 預設是 `frontend-engineer` |
| `scope_src`、`scope_tests` | 可以改的產品程式、測試的路徑（可以多個，用逗號分開）。寫得越窄越好；`lead` 只能改 `scope_src` 裡的檔 |
| `created`、`updated` | 時間 |

內文的節：使用者原話、目標、不做的事、驗收條件（`AC-1`、`AC-2`…）、測試計畫（表：驗收條件、測試檔、測試名稱、預期）、驗證方法（表：這張工單用四十二項裡的哪幾項、為什麼用 / 為什麼不用）、實作步驟、完成定義、風險與回復方式、證據、紀錄。

## 怎麼開

1. 使用者交代的事先由總控記成交辦（`kh todo add`），總控派規劃師（`kh dispatch --task … --to planner --todo T-NNNN --window control`）。
2. 規劃師用 `kh order new --title "…" --feature <NNN-slug> --window planner`（其他選項看 `kh help`）。指令照範本建檔、給編號，狀態是 `draft`，並**順便建這張工單的證據資料夾** `doc/data/test-evidence/WO-NNNN/`（之後測試證據、人工檢查的截圖和紀錄都放這裡）。
3. 規劃師把每一節填好。沒辦法自動測的驗收條件（純視覺、手感）：測試計畫那一列的「測試檔」寫「人工檢查」並列出步驟。
4. 填完，規劃師 `kh order set WO-NNNN --status proposed --window planner`。要過的前提：每一節都有寫；測試計畫和驗證方法的表各至少一列；`scope_src`、`scope_tests`、`feature`、`spec_refs` 有填；規格門檻（規格通過驗證、feature 三個檔都在、`spec_refs` 和驗收條件編號對得上）和迴圈門檻（這個 feature 有迴圈判定）都過。
5. 總控把交辦對上這張工單（`kh todo set T-NNNN --as order --order WO-NNNN --window control`）。對不上交辦的工單批准不了。

常用指令：`kh order list`（列出全部）、`kh order show WO-NNNN`（看一張，最後會印下一步是誰）、`kh order note WO-NNNN --window <id> --text "…"`（在「紀錄」節加一行）。

## 狀態怎麼走

```
draft ─規劃師→ proposed ─產品經理質問（通過）→（留在 proposed，記一筆質問通過）
proposed ─產品經理質問（要修改）→ draft
proposed ─總控（質問通過 + 使用者同意 + APPROVED-NNN）→ approved
approved ─副工程師 kh test red→ red
red ─lead kh test green→ green
green ─副工程師 kh test verify（通過）→ verified
green ─副工程師 kh test verify（沒過）→ rework ─lead kh test green→ green
verified ─（介面工單：美術檢查通過）+ 產品經理完成複查（通過）→ reviewed
verified ─美術檢查或完成複查（有缺陷）→ rework
reviewed ─總控核對 + 使用者確認→ accepted ─分支合併進主線→ done
任何狀態 ─總控→ blocked / cancelled;blocked ─總控→ 原狀態
```

| 從 → 到 | 意思 | 誰可以做 | 用哪個指令 | 前提 |
|---|---|---|---|---|
| draft → proposed | 規劃好了 | 規劃師 | `kh order set … --status proposed --window planner` | 見上面「怎麼開」第 4 步 |
| proposed：工單質問 | 產品經理把這張工單問到沒有洞 | 產品經理 | `kh review submit WO-NNNN --kind order --result pass\|changes --independence … --window product-manager` | 有總控的派工紀錄；質問紀錄寫完整。`changes` 會把工單退回 `draft` |
| proposed → approved | 使用者同意做 | 總控 | `kh order set … --status approved --approved APPROVED-NNN --said "<使用者原話>" --window control` | 這次進 `proposed` 之後有一筆質問通過；`docs/REQUEST_LOG.md` 的批准表有那一列，而且寫了這張工單的編號；對得上一筆 `已開單` 的交辦 |
| approved → red | 測試寫好了，而且真的會失敗 | 工單的 `support` | `kh test red WO-NNNN --window <support> -- <測試指令>` | 有派工紀錄；測試指令**失敗**，而且是因為功能還沒做 |
| red / rework → green | 實作寫好了，測試通過 | 工單的 `lead` | `kh test green WO-NNNN --window <lead> -- <測試指令>` | 有派工紀錄；有紅的證據；測試指令**成功** |
| green → verified / rework | 獨立重跑 | 工單的 `support` | `kh test verify WO-NNNN --window <support> -- <測試指令>`（人工檢查通過：加 `--manual-pass <紀錄檔>`，檔要在這張工單的證據資料夾裡、不是空的；沒過：`--manual-fail "…"`；`manual: true` 的工單兩個要擇一帶） | 有派工紀錄；跑的窗口**不能**是做 green 的那個窗口 |
| verified：美術檢查（只有 `ui: true`） | 介面看過了 | 不是 `lead` 的窗口：前端工程師；他自己就是 `lead` 時由產品經理 | `kh review submit WO-NNNN --kind ui --result pass\|defects --independence … --window <檢查的人>` | 有派工紀錄；美術檢查紀錄每個面向都有結論。`defects` → rework |
| verified → reviewed / rework | 完成複查 | 產品經理 | `kh review submit WO-NNNN --kind done --result pass\|defects --independence … --window product-manager` | 有派工紀錄；`ui: true` 時先有美術檢查通過；功能驗證紀錄、方法涵蓋表、完成複查三份都完整；`manual: true` 時有人工檢查通過的紀錄 |
| reviewed → accepted | 總控核對過，使用者也確認了 | 總控 | `kh order set … --status accepted --said "<使用者原話>" --window control` | 有完成複查通過的紀錄 |
| accepted → done | 這張工單的改動已經在主線上 | 總控 | `kh order set … --status done --window control` | 帶著它的分支已經由 `kh receive` 合併進主線。對應的交辦自動結案 |
| → blocked / cancelled | 卡住 / 取消 | 總控 | `kh order set … --status blocked --note "<原因>" --window control` | — |
| blocked → 原狀態 | 解除 | 總控 | `kh order set … --status <被擋之前的狀態> --window control` | 只能回到被擋之前那個狀態 |
| proposed → draft | 退回重寫 | 總控或規劃師 | `kh order set … --status draft --window control` | — |
| approved 以後 → proposed | 退回重新規劃（驗收條件本身有問題） | 總控 | `kh order set … --status proposed --window control --note "<原因>"` | 原本的批准、質問通過、紅 / 綠 / 驗收 / 複查的證據**全部作廢**，要從頭再走一次 |

## 每一棒誰派（派工門檻）

**只有總控可以派工**：`kh dispatch WO-NNNN --to <窗口 id> --window control`。指令照工單當下的狀態決定這一棒是哪一關，印出派工單，並記一筆派工紀錄。沒有派工紀錄，那一關的 `kh test`、`kh review submit` 不執行。

| 工單狀態 | 派給誰 | 這一棒是哪一關 |
|---|---|---|
| proposed | 產品經理 | 工單質問 |
| approved | 工單的 `support` | 寫紅 |
| red / rework | 工單的 `lead` | 做綠 |
| green | 工單的 `support` | 獨立驗收 |
| verified（`ui: true`、還沒有美術檢查通過） | 美術檢查的人 | 美術檢查 |
| verified | 產品經理 | 完成複查 |

工單在 `accepted` 時沒有下一棒可以派：下一步是總控送分支、合併。這時 `kh dispatch WO-NNNN` 會說明這一點；要請某個窗口單獨跑測試或查東西，用不需要工單的派工：`kh dispatch --task "…" --to <窗口 id> --todo T-NNNN --window control`。工單的狀態不會因此改變。

指令不會幫忙傳話：派工單由總控傳給那個窗口。對方沒收到文字，重跑 `kh window claim`，開工簡報會在【手上的工單】那一張旁邊標「已經派給你還沒做」（用 `kh dispatch --task` 派的，列在【派給你還沒回報的】）。

## 要記住的幾件事

- `red`、`green`、`verified`、`rework` **只能由 `kh test` 產生**；`reviewed` **只能由 `kh review submit` 產生**。用 `kh order set` 改成這幾個狀態會被拒絕。
- 沒有批准的工單，不改產品程式；沒有紅的證據，交不了綠。`lead` 不改測試；`support` 不寫產品實作；驗收的人不是寫的人；做美術檢查的人不是 `lead`。
- **有條件通過 = 不通過**。沒有「大致可以」這個狀態。
- 紅和綠用**同一條**測試指令（只跑這張工單的測試）；驗收用設定檔 `checks.test` 的全套（同時當回歸）。
- 紅可以重跑（測試寫錯修正之後，工單還在 `red` 時再跑一次重留證據）。
- 證據記了程式範圍和測試範圍的內容雜湊：紅之後測試改過、綠之後程式或測試改過，會被標「注意」；**驗收之後**程式或測試又變了，完成複查會被擋，要重新驗收。
- **退回重做之後，後面的關全部重來**：`rework` 再綠之後要重新驗收；之前的美術檢查和完成複查不算數。
- `reviewed` 之後才發現問題：是 bug → 不改原工單，另開一張 `type: fix` 的工單；是驗收條件本身有問題 → 總控退回重新規劃。已經 `accepted` / `done` 的一律另開。
- 修 bug 的順序：總控先派副工程師調查（重現、隔離、根因報告）→ 規劃師照根因報告開 `type: fix` 的工單 → 照一般流程走。
- **什麼叫 done**：改動已經合併進主線，而且 `docs/TASKS.md`、交辦清單已經登記。推不推上遠端不影響 done。
- 被擋了照指令印的「為什麼」和「下一步」做；做不到回報總控，不要繞。

## 「證據」和「紀錄」兩節不要手改

- **證據**：`kh test`、`kh review submit` 每跑一次就自動加一行；完整的紀錄在 `doc/data/test-evidence/WO-NNNN/`（`evidence.json` 和輸出檔）、`doc/data/reviews/WO-NNNN/`。證據只認指令寫的；自己打字寫「測試都過了」不算。
- **紀錄**：`kh order set`、`kh order note`、`kh dispatch` 自動加一行。舊的不要改、不要刪。要補充就用 `kh order note` 再加一行。
- 檔頭的 `status`、`approved` 也只由指令改。

沒有跨對話傳訊工具的時候，回報的重點可以用 `kh order note` 寫進「紀錄」節，再請使用者把工單編號告訴總控。

## 這個資料夾裡還有什麼

只放 `WO-NNNN-<slug>.md` 和這份說明。草稿放 `doc/data/specs/`，測試證據放 `doc/data/test-evidence/`，質問和複查紀錄放 `doc/data/reviews/`。範例工單在 `doc/data/examples/WO-範例-搜尋筆記/`（不在這裡，所以不會被當成真的工單檢查）。工單的更新跟其他改動一樣走分支進主線。
