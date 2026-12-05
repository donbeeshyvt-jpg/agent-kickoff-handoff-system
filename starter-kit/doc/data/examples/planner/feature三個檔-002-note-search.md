# feature 三個檔：`docs/features/002-note-search/`

> 範例：一個功能的三個檔（`spec.md` 做什麼、`plan.md` 怎麼做、`tasks.md` 拆成任務）各自長什麼樣子；為了好看，三個檔的節錄放在同一份範例裡。
> 對應技能：規劃師 `SKILL.md` §3.7（feature 文件）、§3.8（開工單）；`AGENTS.md` §4（工單的 `feature` 要對到這三個檔）、§8（規格門檻會查）。內容是假的，只看每一節寫到多細。
> 誰維護：規劃師。三個檔是從 `PROGRAM_SPEC.md` 切出來的一塊，不能出現規格裡沒有的新需求；兩邊對不上以規格為準。

## 1. `spec.md`（做什麼、為什麼）

```
# 002 依關鍵字搜尋筆記：spec

## 使用者原話
「筆記多了找不到，幫我加一個可以打關鍵字找筆記的功能，標題跟內容都要能找」（T-0007,CONV-018）
「先一個就好，之後再說」（CONV-019）
「空的就提醒我要打字，不要全部列出來」（CONV-020）

## 問題和目標
筆記變多之後，從列表一頁一頁翻找不到之前記的那一句。目標：打一個字就找得到。

## 誰會用
使用筆記小工具的那一個使用者（單機，規格第 4 章 UC-04）。

## 範圍和不做的事
- 做：一個關鍵字；標題和內容；英文不分大小寫；排序和分頁跟列表一樣。
- 不做：好幾個關鍵字、全形半形視為同一個字、模糊比對、畫面。

## 驗收條件
- AC-1：標題或內容含有關鍵字的筆記都會出現在結果裡；兩樣都不含的不會出現。
- AC-2：英文字母不分大小寫。
- AC-3：沒有符合的，回成功、空清單、total 0。
- AC-4：空的、全是空白、超過 50 字、控制字元、不是字串 → INVALID_INPUT(field: keyword)；剛好 50 字可以。
- AC-5：排序、分頁跟 list() 一樣；total 是符合的筆數。
- AC-6：搜尋不寫任何資料；存放處讀不到 → STORE_FAILED。

## 對到規格
FR-010、FR-011（PROGRAM_SPEC.md 第 6 章）

## 限制
GR-003 零依賴；C-002 錯誤訊息用繁體中文。

## Clarifications
| 不知道的事 | 風險 | 保守的預設 | 要不要問使用者 | 決定 |
|---|---|---|---|---|
| 一個還是好幾個關鍵字 | 範圍差很多 | 一個 | 要（訪談第 4 題） | 一個（CONV-019） |
| 空的關鍵字怎麼辦 | 測試會相反 | 錯誤 | 要（質問 Q-1） | 錯誤（CONV-020） |
| 結果怎麼排 | 低 | 跟列表一樣 | 不用（ASM-07） | 跟列表一樣 |
```

## 2. `plan.md`（怎麼做）

```
# 002 依關鍵字搜尋筆記：plan

## 摘要
在筆記服務上加 search() 方法，在 validate.js 加 checkKeyword()。只讀，逐筆比對。

## 架構會改什麼
不改架構。服務物件多一個方法；對外入口 index.js 不用改。

## 要讀的檔
src/notes/service.js、src/notes/validate.js、src/notes/errors.js、tests/notes/helpers.js

## 要改的檔
src/notes/service.js、src/notes/validate.js（產品程式）；tests/notes/search.test.js（新的測試檔）

## 不能碰的檔
src/notes/stores.js、src/notes/index.js、src/notes/errors.js；既有的 tests/notes/*.test.js;DEFAULT_LIMITS

## 資料怎麼流
search() → checkKeyword() / checkListOptions() → serial(load) → 篩選 → 排序 → 分頁 → 回傳。不呼叫 save()、不碰 state.requests。

## 介面契約
search({ keyword: string, limit?: number, offset?: number }) → Promise<{ items, total, limit, offset }>

## 驗證規則、錯誤處理
見 spec.md AC-4、AC-6；錯誤一律 NoteError，代碼用既有的 INVALID_INPUT、STORE_FAILED，不加新代碼。

## 狀態管理
沒有新狀態。

## 紀錄與觀測
不適用：模組是函式庫，不寫日誌（規格第 15 章）。

## 測試策略
docs/DEV_METHOD.md 第 5 節：必做 1、2、12、13、14、15；這個功能多 5（性質）、8（變異，有 50 字上限）、9（覆蓋率）、35（讀取失敗）。

## 從使用者角度怎麼驗
建一個服務，新增幾筆，用標題的字、內容的字、大小寫不同的字各搜一次。

## 上線步驟和回復步驟
合併進主線就是上線。回復：還原 service.js、validate.js、search.test.js 三個檔（走分支）。沒有資料格式改變。

## 風險
total 算錯、大小寫只處理一半、不小心寫資料。

## 依賴
沒有（不等別的工單）。

## 要更新哪些文件
docs/CODE_INDEX.md、docs/DEV_LOG.md、docs/TEST_REPORT.md

## 迴圈判定
none（docs/loops/LOOP_PORTFOLIO.md 2026-03-02 那一列）

## 五件事
會改什麼：兩個檔加一個方法和一個檢查。不能改：既有四個方法和存放處。為什麼比較安全：只讀、不改既有行為。怎麼驗證成功：tests/notes/search.test.js + 全套。怎麼退回去：還原三個檔。
```

## 3. `tasks.md`（拆成任務）

```
# 002 依關鍵字搜尋筆記：tasks

## TASK-004 關鍵字檢查
- 目標：checkKeyword() 擋掉空的、超長、控制字元、不是字串
- 輸入：spec.md AC-4
- 要讀的檔：src/notes/validate.js
- 要改的檔：src/notes/validate.js
- 不能碰的檔：DEFAULT_LIMITS、checkTitle()
- 禁止事項：不加新的錯誤代碼
- 步驟：加 KEYWORD_MAX = 50 和 checkKeyword()
- 驗證指令：node --test tests/notes/search.test.js
- 人工檢查：不用
- 從使用者角度的測試：空的關鍵字會被提醒
- 要更新的文件：docs/CODE_INDEX.md
- 回復方式：還原 validate.js
- 風險：長度用 .length 算（表情符號會算兩個）
- 是哪一張工單：WO-0003

## TASK-005 搜尋本體（含排序、分頁）
（同樣的欄位，省略；是哪一張工單：WO-0003）

## TASK-006 唯讀與讀取失敗
（同樣的欄位，省略；是哪一張工單：WO-0003）

## 交叉檢查（analyze,2026-03-03 09:20）
- 每條驗收條件至少對到一個任務：AC-4 → TASK-004;AC-1、AC-2、AC-3、AC-5 → TASK-005;AC-6 → TASK-006。
- 每個任務都追得回需求：TASK-004 ~ 006 → FR-010、FR-011；沒有孤兒任務。
- plan.md 跟 spec.md 沒有矛盾；沒有待澄清的標記；FR-010、FR-011 在 PROGRAM_SPEC.md 找得到。
- 三個任務都被 WO-0003 包住。
```
