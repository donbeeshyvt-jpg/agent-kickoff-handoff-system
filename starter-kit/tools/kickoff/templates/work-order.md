---
id: {{ID}}
title: {{TITLE}}
type: {{TYPE}}
feature: {{FEATURE}}
spec_refs: {{SPEC_REFS}}
ui: {{UI}}
manual: false
status: draft
approved: 
planner: {{PLANNER}}
lead: {{LEAD}}
support: {{SUPPORT}}
scope_src: {{SCOPE_SRC}}
scope_tests: {{SCOPE_TESTS}}
created: {{NOW}}
updated: {{NOW}}
---

# {{ID}} {{TITLE}}

## 使用者原話
<!-- 照他說的字，用「」包起來，一字不改。沒有原話就寫「（總控轉述）」並說明來源。 -->

## 目標
<!-- 做完之後，使用者能做到什麼、看到什麼。一到三句。 -->

## 不做的事
<!-- 這張工單明確不處理的範圍，避免越做越大。 -->

## 驗收條件
<!-- 每一條都要能用測試或指令證明。寫不出怎麼證明的，就還不是驗收條件。編號要跟 docs/features/<feature>/spec.md 一樣。 -->
- AC-1:

## 測試計畫（副工程師照這個先寫測試）
<!-- 每條驗收條件至少一列。含邊界和失敗路徑。 -->
| 驗收條件 | 測試檔 | 測試名稱 | 預期 |
|---|---|---|---|

## 驗證方法（這張工單用四十二項裡的哪幾項）
<!-- 從 docs/DEV_METHOD.md 的選用表挑。必做的都要列；視情況的寫這張為什麼用或不用。 -->
| 編號 | 方法 | 為什麼用 / 為什麼不用 |
|---|---|---|

## 實作步驟（主工程師 / 前端工程師照這個做）
<!-- 最小變更。寫到做的人不用猜：改哪幾個檔、先後順序。 -->
1. 

## 完成定義
<!-- 例：全部測試通過（kh test verify）、完成複查通過、docs/CODE_INDEX.md 和 DEV_LOG.md 更新、kh check 通過。 -->

## 風險與回復方式
<!-- 做壞了怎麼退回去。 -->

## 證據
<!-- kh 自動寫，不要手改 -->

## 紀錄
<!-- kh 自動加一行，不要手改舊的 -->
