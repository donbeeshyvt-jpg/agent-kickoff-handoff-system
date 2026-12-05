# docs/features/ 怎麼用

> **這個檔是做什麼的**：說明功能規格怎麼放、三個檔各寫什麼、它跟開工單是什麼關係。
> **誰維護**：開工單規劃師（`planner`）。這個資料夾裡的規格、計畫、任務都由規劃師寫。
> **什麼時候更新**：規格的格式或流程改了的時候。平常不用動這份說明。

## 一個功能一個資料夾

```
docs/features/NNN-<slug>/
├─ spec.md    ← 要做什麼、為什麼（不寫用什麼技術）
├─ plan.md    ← 怎麼做（技術計畫）
└─ tasks.md   ← 拆成哪些任務
```

- `NNN` 是三位流水號，從 `001` 開始，不重複使用。`<slug>` 用英數小寫和 `-`。
- 順序固定：先 `spec.md` → 問清楚 → `plan.md` → `tasks.md` → 對一遍 → 開工單。前一步沒完成不寫下一步。
- 還沒定案的草稿、訪談紀錄、研究筆記放 `doc/data/specs/`，定案了才寫進這裡。
- 整個專案的總規格是根目錄唯一的 `PROGRAM_SPEC.md`（只由規格工具發布，`kh spec verify` 通過才算數）。這裡的每個功能是它的一塊；工單的 `spec_refs` 要在規格裡找得到。
- 每個 feature 在開第一張工單之前，都要有一列迴圈判定（`kh loop decide --scope <這個資料夾名> … --window planner`，記在 `docs/loops/LOOP_PORTFOLIO.md`），包括結論是「不做」。

## 跟開工單的關係

**規格在這裡，執行和證據在工單。**

| | `docs/features/NNN-<slug>/` | `doc/data/work-orders/WO-NNNN-<slug>.md` |
|---|---|---|
| 回答什麼 | 這個功能是什麼、怎麼設計 | 這一件工作誰做、做到哪、驗過了沒 |
| 誰寫 | 規劃師 | 規劃師開單；狀態、證據、紀錄由指令寫 |
| 會不會變 | 定案後很少改，改了要重新給使用者看 | 一直在變（狀態、證據、紀錄） |

- 一個功能可以拆成好幾張工單；一張工單對一個功能（工單的 `feature:` 欄寫這個資料夾名）。
- `tasks.md` 的每個任務都要寫它屬於哪張工單（`工單：WO-NNNN`）。
- 工單的「驗收條件」從 `spec.md` 的 Acceptance Criteria 來，編號要一樣（`AC-1`、`AC-2`…）。
- 使用者同意的是工單：`docs/REQUEST_LOG.md` 的 Approvals 表那一列要寫工單編號。
- 工單送到 proposed 之前（規格門檻）：這個資料夾的 `spec.md`、`plan.md`、`tasks.md` 三個檔都要在、沒有澄清標記；工單的每個驗收條件編號在 `spec.md` 找得到。
- 改到介面（設定檔 `paths.ui`）的功能，`spec.md` 的 UI Impact 要對得上 `docs/DESIGN_SYSTEM.md`；它的工單是 `ui: true`，由前端工程師當 lead。
- 每張工單的驗證方法從 `docs/DEV_METHOD.md` 第 5 節挑；之後產品經理照它做工單質問和完成複查。

## spec.md 的節

```markdown
# Feature Spec: NNN <功能名稱>

## User Problem
## Goal
## Non-Goals
## Primary User Flow
## Edge Cases
## Acceptance Criteria
- AC-1:
## UI Impact
## API Impact
## Data Model Impact
## Security / Privacy Impact
## Performance Impact
## Accessibility Impact
## Clarifications
## Test Cases
## Open Questions
## Decisions
```

- 驗收條件要能測。不寫「更好」「更快」「更乾淨」這種量不出來的字。
- 只寫「要什麼、為什麼」，不寫用什麼技術（那是 `plan.md` 的事）。
- 還沒問清楚的地方用澄清標記標起來（寫法看 `docs/02_SPEC_KIT_MAPPING.md`）。問清楚後刪掉標記，答案記進 Clarifications 節。**還留著標記就不能往下規劃**，檢查會擋。
- 沒影響的節寫「沒有影響」，不要整節刪掉。

## plan.md 的節

```markdown
# Technical Plan: NNN <功能名稱>

## Summary
## Architecture Change
## Files to Read
## Files to Modify
## Files Not to Touch
## Data Flow
## API Contract
## Validation Rules
## State Management
## Error Handling
## Logging / Observability
## Constitution Gates
## Test Strategy
## User-Perspective Verification
## Rollout Plan
## Rollback Plan
## Risks
## Dependencies
## Docs to Update
```

- 要講清楚：會改什麼、什麼不能改、為什麼這個做法比別的安全、怎麼確認成功、怎麼退回去。
- Constitution Gates：對 `docs/REQUIREMENTS.md` 的原則一條一條寫「符合」或「不符合，原因是…」。
- Files to Modify 之後會變成工單的 `scope_src`、`scope_tests`，要寫準。

## tasks.md 的節

每個任務一段：

```markdown
## TASK-001 — <一句話標題>

Status: pending
Trace ID: FEATURE-NNN/TASK-001
工單：WO-NNNN
Goal:
Inputs:
Files to read:
Files to modify:
Files not to touch:
Forbidden:
Implementation steps:
Verification command:
Manual verification:
User-perspective test:
Docs to update:
Expected commit:
Rollback:
Risk:
```

檔案最後一定要有這一節（拆完任務、開工單之前做）：

```markdown
## /analyze — Cross-Artifact Analysis Gate
- 每條驗收條件都對得到任務：AC-1 → TASK-001 …
- 每個任務都對得到需求（沒有多做的）
- 計畫和規格沒有互相矛盾
- 沒有沒解決的澄清標記
- 原則都符合，或有寫原因
Verdict:
```

- 每個任務要能獨立驗證、只改相關的檔、有寫怎麼退回去。
- 任務的 `Status` 只寫 `pending`、`in_progress`、`done`、`blocked`、`cancelled`。紅、綠、驗收這些細的狀態看工單。
- 拆完之後回報總控，由總控登記到 `docs/TASKS.md` 和 `docs/INTENT_TRACE.md`。
