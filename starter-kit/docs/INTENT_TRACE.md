# Intent Trace

> **這個檔是做什麼的**：追蹤表。使用者的每個需要 → 變成哪條需求 → 哪份規格 → 哪個任務和工單 → 哪段程式 → 哪份測試證據。用來確認「沒有漏做，也沒有多做」。
> **誰維護**：總控（`control`）。規劃師拆完工單後回報，由總控登記。
> **什麼時候更新**：多了一個使用者需要、開了新的規格或工單、工單驗收完成的時候。

Last updated: {{DATE}}

## Trace Table

- `Task ID` 欄一起寫工單編號，例：`TASK-001 / WO-0001`。
- `Test Evidence` 欄寫證據資料夾，例：`doc/data/test-evidence/WO-0001/`。
- `Requirement` 欄寫規格裡的需求編號（工單的 `spec_refs`，例 `FR-001`）。
- `Status`:`planned`、`in_progress`、`verified`（副工程師驗收過）、`reviewed`（產品經理完成複查通過）、`done`（合併進主線）、`dropped`（使用者說不做，附原話）。
- 每一列都要對得上交辦清單的一筆 `T-NNNN`（寫在 `User Need` 欄後面）。

| Intent ID | User Need | Requirement | Feature Spec | Task ID | Code Area | Test Evidence | Status |
|---|---|---|---|---|---|---|---|

## Intent Entries

表格一列寫不完的，才在下面加一段。範本：

<!--
### INTENT-000 — 一句話標題

User need：（使用者要什麼）
Original wording：（使用者原話，用「」）
Formal requirement：（寫成可以驗收的需求）
Feature spec:(docs/features/NNN-<slug>/spec.md)
Tasks：（TASK 編號和工單編號）
Code areas：（動到哪些程式）
Verification：（怎麼驗的、證據在哪）
Current status:
Risk of drift：（哪裡容易做偏）
Notes:
-->
