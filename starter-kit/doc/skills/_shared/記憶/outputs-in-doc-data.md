---
name: outputs-in-doc-data
description: 輸出檔和暫存放 doc/data：要留的放 doc/data/outputs/<窗口 id>/，暫存放 doc/data/scratch/<窗口 id>/，用完就清
metadata:
  type: feedback
---

窗口預計輸出的任何檔案、試跑用的測試檔、假資料、測試報告、截圖、臨時腳本，優先放 `doc/data/`。要留下來的放 `doc/data/outputs/<窗口 id>/`；暫存放 `doc/data/scratch/<窗口 id>/`，用完就清。不放專案根目錄，不放系統暫存資料夾。

**Why：** 散在各處的檔沒人知道是誰的、還要不要、能不能刪；放在專案根目錄的試跑檔很容易被一起 commit 進去；放在系統暫存資料夾的東西換一台電腦、重開機就找不到，別的窗口也接不上。固定放在自己 id 的資料夾裡，誰的東西一眼就看得出來。

**How to apply:**
- 只有兩種東西不放 `doc/data/`：產品程式（`kickoff.config.json` 的 `paths.src`）和會進正式檢查的測試（`paths.tests`）。
- 其他固定位置：工單在 `doc/data/work-orders/`，規格草稿、訪談紀錄、研究筆記在 `doc/data/specs/`，測試證據在 `doc/data/test-evidence/WO-NNNN/`（由 `kh test` 自動寫，不手改）。
- `doc/data/scratch/` 不進版控（提交檢查會擋），所以**要留的東西不要只放在 scratch**；確定要留就搬到 `outputs/`。
- 每個窗口只寫自己 id 的那個資料夾，不寫別人的。
- 做完一段工作，把 scratch 裡用不到的清掉。
- 放不上 git 的大檔：有開雲端選配就用 `kh cloud push <路徑>`，不要硬塞進倉庫。
