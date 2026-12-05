# docs/loops/ 怎麼用

> 這個檔是做什麼的：說明迴圈（會自己重複執行 + 驗證 + 推進的工作程序）的文件放哪、有哪三種、誰可以寫、怎麼從判定走到上線。
> 誰維護：開工單規劃師（`planner`）。這個資料夾裡的迴圈文件都由規劃師寫；狀態、等級、批准由指令寫。
> 什麼時候更新：迴圈文件的種類、指令或流程改了的時候。平常不用動這份說明。

文中 `kh` = `node tools/kickoff/kh.mjs`（在專案根目錄執行）。完整的方法在 `doc/skills/planner/迴圈包/`（五份，從 `00-索引與判定.md` 讀起）。

## 這裡只放三種文件

```
docs/loops/
├─ LOOP_PORTFOLIO.md   ← 全部迴圈的總表、共同限制、迴圈判定紀錄（整個專案只有一份）
├─ LOOP-NNN.md         ← 一支迴圈的定義（目的、節奏、閘門、預算、回復）；預算寫在第 8 節
├─ STATE-NNN.md        ← 同號的狀態檔；執行紀錄在最後一節「## Run Log」
└─ README.md           ← 這份說明
```

- `NNN` 是三位流水號，由指令編，不重複使用。狀態檔一定跟迴圈定義同號。
- 不另外立預算檔、執行紀錄檔、限制檔。規劃書、報告、摘要放 `doc/data/outputs/<窗口 id>/`，不放這裡。
- 狀態檔會進 git：不放帳號密碼、權杖、金鑰、個資。

## 每個專案、每個 feature 都要判定一次

「這件工作要不要做成迴圈」一定要判定，結果寫下來，**包括「不做」**。

```
kh loop decide --scope project|<feature 資料夾名> --a yes|no|unknown --b yes|no|unknown --c yes|no|unknown --result loop|schedule|none --note "<依據>" --window planner
```

- 三個特徵：（a）會重複發生（b）單次做完沒意義（c）要跨對話持續並自己驗證推進。**至少兩個 `yes` 才能判成 `loop`。**
- 分界句：「時間到了，是人動手（排程），還是迴圈自己執行 + 驗證 + 推進（迴圈）？」判不準只當排程（`schedule`），並列進要問使用者的問題。
- 指令在 `LOOP_PORTFOLIO.md` 的 `## 迴圈判定紀錄` 加一列。
- 沒有判定紀錄會被擋：`kh baseline` 要有一列 `project`；工單送 `proposed` 要有那個 feature 的一列。

## 從判定到上線

| 步驟 | 誰 | 做什麼 |
|---|---|---|
| 1 | 規劃師 | `kh loop decide …` 留判定紀錄 |
| 2 | 規劃師 | 結論是 `loop`：照迴圈包選模式、規劃；`kh loop new --title "…" --pattern LP-NN --window planner` 產生 `LOOP-NNN.md` 和 `STATE-NNN.md`（狀態 `draft`、等級 `L1`），並加進總表 |
| 3 | 規劃師 | 把兩個檔填完（每一欄怎麼填：`迴圈包/02-文件契約.md`）；更新總表的共同限制、預算總帳、手動重啟清單 |
| 4 | 產品經理 | 質問（紅隊）和迴圈就緒檢核；規劃師照質問修改 |
| 5 | 總控 | 給使用者看；使用者當下說可以 → `docs/REQUEST_LOG.md` 記一列 `APPROVED-NNN` → `kh loop set LOOP-NNN --status approved --approved APPROVED-NNN --said "…" --window control` |
| 6 | 迴圈指定的窗口 | 每一輪照固定六步跑；人讀完摘要回填狀態檔的 `last_digest_ack` |
| 7 | 總控 | 升級：有證據、使用者當下同意、**新的**一列批准 → `kh loop level LOOP-NNN --to L2|L3 --approved APPROVED-NNN --said "…" --window control`。暫停 / 退役：`kh loop set` |

看現況：`kh loop list`（每支迴圈的狀態、等級、批准編號）。

## 幾條不能破的規矩

- **一律 L1 出生**（只回報，不自己動手改東西）。上線、每升一級，都要使用者當下同意的批准。沒批准的迴圈文件只是草稿，不執行。
- **每一輪固定六步**，跳過任何一步那一輪不算數：先 `kh window claim` 認領窗口 → ①讀 `LOOP_PORTFOLIO.md`（全部暫停開關、自己的狀態、摘要有沒有人讀）→ ②讀 `LOOP-NNN.md` 的限制和預算 → ③讀 `STATE-NNN.md` → ④掃其他狀態檔的 `acting_on` → ⑤動手之前先寫狀態檔 → ⑥收尾寫執行紀錄 + 人一定要讀的摘要。
- **每一輪都從檔案讀，不靠對話裡的印象。** 上一輪做了什麼，只認狀態檔。
- **迴圈不可以觸發另一支迴圈。** 迴圈之間只透過狀態檔、總表和人類閘門互動。
- **做的人和驗的人分開**，用不同的對話。
- 狀態檔的 `Human decision` 和 `last_digest_ack` **只有人能填**。
- 出事先停：把 `LOOP_PORTFOLIO.md` 檔頭的 `loop-pause-all` 改成 `true`；關回去要使用者當下同意。
- **這套系統不安裝排程器，也不綁任何一家 AI 工具。** 迴圈怎麼被叫起來，寫在每支迴圈的 `LOOP-NNN.md` 第 3 節；沒有排程器就列進總表的「手動重啟清單」，由人照表啟動，並寫明是人工。
- 迴圈受的門檻跟平常一樣：改產品程式要有工單、先寫測試再寫程式；git 只有總控做；合併要使用者當下同意。

## 誰可以改這個資料夾

| 檔 | 誰寫 |
|---|---|
| `LOOP_PORTFOLIO.md` 的判定紀錄、迴圈總表 | 指令（`kh loop decide / new / set / level`） |
| `LOOP_PORTFOLIO.md` 其他節、`LOOP-NNN.md` 的內容 | 規劃師 |
| `LOOP-NNN.md` 檔頭的 `status`、`level`、`approved`、`level_approved` | 指令（總控下 `kh loop set / level`） |
| `STATE-NNN.md` | 跑那支迴圈的窗口（每一輪）；`Human decision`、`last_digest_ack` 只有人 |

其他窗口要改這裡的東西，寫給總控轉達。
