# Request Log

> **這個檔是做什麼的**：記下使用者的要求、定下的約束、同意過什麼、中途改過什麼。它是「使用者到底同意了什麼」的唯一依據，指令和檢查都會讀這份。
> **誰維護**：總控（`control`）。其他窗口不改這個檔，有東西要記就回報總控。
> **什麼時候更新**：使用者提了新要求、說了新的約束、同意了一張工單、中途改了方向的時候，同一回合就記。
>
> 這份是整理過的摘要，不是完整對話。完整的原話在 `docs/CONVERSATION_LOG.md`。只有會影響方向的話，才照原字抄過來（用「」包）。

Last updated: {{DATE}}

## Active User Constraints

使用者說過、現在還有效的約束。一條一列。

- `ID`:`C-001` 這種編號，不重複使用。
- `Source`：使用者原話（用「」）或哪一天的對話。
- `Status`:`active`（有效）或 `superseded`（被新的話取代了）。被取代的不要刪，改狀態就好。

| ID | Constraint | Source | Status |
|---|---|---|---|

## Approvals

**每張工單批准前，這張表一定要有一列。** 沒有這一列，工單不能改成 `approved`，產品程式也改不了。迴圈上線（`kh loop set … --status approved --window control`）、迴圈升級（L1 → L2 → L3）、使用者接受的風險和精簡驗證（`kh spec verify --lite`）、必做的驗證方法這次不做，也各要一列。

- `ID`:`APPROVED-NNN`，三位流水號，不重複使用。
- `Feature scope approved`：**一定要出現工單編號 `WO-NNNN`**，後面可以接功能資料夾和任務範圍。
- `Source`：**寫使用者當下說的原話**，用「」包。AI 自己填「使用者同意」而沒有原話 = 偽造批准。
- `Open questions resolved`：這次同意順便定下來的問題。沒有就寫 `—`。
- `Constraints carried over`：這張工單要遵守上面哪幾條約束（寫 `C-NNN`）。沒有就寫 `—`。
- `Status`:`active`（有效）、`superseded`（被新的批准取代）、`revoked`（使用者收回）。
- 上一次的同意不能拿來這次用。範圍變了就要重新問、加新的一列。
- 加完這一列，總控才能把工單改成 `approved`（指令會回來對這張表）。另外兩個前提：這次進 proposed 之後有一筆產品經理的工單質問通過；工單對得上一筆「已開單」的交辦（`kh todo set T-NNNN --as order --order WO-NNNN --window control`）。

| Timestamp | ID | Feature scope approved | Source | Open questions resolved | Constraints carried over | Status |
|---|---|---|---|---|---|---|

<!-- 範例（照這個格式，在上面的表格最後加一列；NNN、NNNN 換成真的編號，「」裡換成使用者真的說的話）：
範例列 → | YYYY-MM-DD HH:MM:SS | APPROVED-NNN | WO-NNNN docs/features/NNN-<slug> TASK-001..003 | user 「可以，照這樣做」 | Q1 … | C-001 | active |
這個範例放在註解裡，不算真的批准。不要把它直接搬出來用。
-->

## Corrections / Mid-flight Changes

使用者做到一半改方向，記在這裡，讓後面接手的窗口馬上看到最新的方向。

每回合的第一件事：拿 `docs/CONVERSATION_LOG.md` 最新幾筆，對上面的 Active User Constraints。有衝突就在這張表加一列，並把舊的那條約束改成 `superseded`，再更新 `CONVERSATION_LOG.md` 的 Active Summary。不可以讓新的話悄悄蓋掉記下來的約束。

| Timestamp | What changed | Why | Affected docs / tasks | Status |
|---|---|---|---|---|

## Request Entries

使用者的每個要求一段，新的加在最上面。範本：

<!--
### YYYY-MM-DD — REQ-000 — 一句話標題

Source type：（對話 / 文件 / 會議）
User intent summary：（使用者要什麼，一兩句）
Important original wording：（會影響方向的原話，用「」；沒有就留空）
Exact constraints：（這次說的硬條件；同時加進上面的約束表）
Converted into：（變成哪個功能、哪張工單）
Status:(new / planned / in_progress / done / dropped)
Affected docs:
Affected code:
Notes:
-->

還沒有要求。開工訪談之後由總控填。使用者交代的每一件事，總控同一回合也要 `kh todo add` 進交辦清單（`doc/data/todo/`），這裡的 Request Entries 是給人看的整理，交辦清單才是盯到結案的那一份。
