# Task Index

> **這個檔是做什麼的**：所有任務的總表，一列一個任務。看一眼就知道哪些做完、哪些還沒。任務的細節在 `docs/features/NNN-<slug>/tasks.md`，執行過程和證據在工單。
> **誰維護**：總控（`control`）登記這份總表；規劃師拆出來的任務寫在各 feature 的 `tasks.md`（`docs/features/NNN-<slug>/tasks.md`），規劃師不直接改這份總表。規劃師拆完任務和工單、照完成路線排好里程碑後回報，由總控登記；工單到 `done` 之後由總控自己登記（指令只印提醒）。
> **什麼時候更新**：新增任務、工單狀態變了、工單合併進主線（`done`）之後。

Last updated: {{DATE}}

## 怎麼填

- `Task ID`:`TASK-001` 這種編號，跟 `tasks.md` 裡的一樣。
- `Feature`：功能資料夾名，例：`001-<slug>`。
- `工單`：對應的工單編號 `WO-NNNN`。一張工單可以包好幾個任務。
- `Status`:`pending`（還沒開始）、`in_progress`（進行中）、`done`（工單已經 `done`：改動由 `kh receive` 合併進主線）、`blocked`（卡住）、`cancelled`（取消）。更細的狀態（紅、綠、驗收、複查、accepted）看工單，不要在這裡重複寫。
- `Verification`：怎麼驗的，寫測試指令或證據資料夾 `doc/data/test-evidence/WO-NNNN/`。
- `Commit`：合併進主線的那個合併 commit 編號。還沒有就寫 `—`。
- 規劃師的完成路線（`doc/data/specs/完成路線.md`）裡的里程碑，總控看過後也登記在這裡（`Task ID` 寫 `MS-NN`）。

## Tasks

| Task ID | Feature | 工單 | Status | Verification | Commit |
|---|---|---|---|---|---|

還沒有任務。規劃師拆出第一批工單之後，由總控填進來。
