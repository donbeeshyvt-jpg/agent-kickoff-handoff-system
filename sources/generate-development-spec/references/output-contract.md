# 單一完整程式規格書契約

## 導覽

- 公開輸出與 frontmatter；必要章節；ID 與 primary definition
- 需求、圖、目錄與垂直切片
- 多角色續作；實作代理指令；來源；人工發布 gate

## 公開輸出

公開檔名固定為 PROGRAM_SPEC.md，一個執行只能有這一個公開成果。研究、問答、角色交棒、草稿與驗證結果放在 .spec-work，不能當成交付物。

文件連結只允許同文件 `#anchor` 或直接 `https://`。禁止相對／絕對本機路徑、UNC、file/data/blob、protocol-relative URL、Markdown reference 指向附件，以及 HTML 的 href/src/srcset/data/poster/action 或 CSS url() 本機資源。必要圖使用內嵌 Mermaid；fenced code 內的範例不視為真依賴。

## Frontmatter

最終檔案以 YAML frontmatter 開始，至少包含：

~~~yaml
---
spec_schema_version: "1.1"
project_name: "專案名稱"
spec_revision: "1"
supersedes: "none"
spec_status: "ready_for_implementation"
generated_at: "{{CURRENT_ISO_8601_WITH_TIMEZONE}}"
research_mode: "online_current"
research_as_of: "{{CURRENT_YYYY_MM_DD}}"
research_acceptance_ref: "none"
language: "zh-TW"
output_contract: "single_file"
implementation_mode: "greenfield"
existing_system: false
ui_scope: "web"
interaction_modes: "web,keyboard,touch"
has_data: true
has_api: true
sensitive: true
high_scale: false
needs_schedule: false
needs_loop: false
risk_level: "medium"
scope_fingerprint: "{{SCOPE_FINGERPRINT_SHA256}}"
---
~~~

spec_revision 每次批准的規格變更遞增；supersedes 指向被取代 revision，首版為 none。implementation_mode 只可為 greenfield、brownfield、migration、integration，且 existing_system 在 greenfield 為 false，其餘模式為 true。ui_scope 使用 none、web、mobile、desktop 或 multi；純逐行 CLI 使用 none。interaction_modes 只接受逗號分隔的 canonical token：web、mobile、desktop、cli、tui、voice、embedded、keyboard、touch；不得用 terminal 或 command-line 別名。全螢幕 TUI 若需版面、焦點、色彩與狀態驗收，ui_scope 不可為 none。

has_data、has_api、sensitive、high_scale、needs_schedule、needs_loop 必須是真實 boolean。`generated_at` 是嚴格 RFC 3339 含時區 date-time；`research_as_of` 與 SRC 查證日是嚴格 `YYYY-MM-DD`，不可互換或使用正規化後才合法的日期。`online_current` 在 ready 當日重新查證、使用當日日期且 research_acceptance_ref=none；`offline_accepted` 使用 research_as_of=not-current、有效 UDEC，明載未於本次查證與恢復網路後阻塞重驗，且只允許 low/medium 風險。scope_fingerprint 必須與狀態完全相同。日期、決策參照與雜湊不得照抄示例。

## 必要章節

章名可增加專案語意，但下列 26 個編號與核心目的不得省略：

0. 文件使用契約
1. 決策摘要
2. 問題、目標與成功標準
3. 範圍、非目標、假設與限制
4. 利害關係人、角色與核心情境
5. 詞彙、領域規則與狀態模型
6. 功能需求與驗收範例
7. 非功能需求與服務目標
8. 研究快照與技術選型
9. 系統上下文與架構
10. 模組、邊界與目錄藍圖
11. 資料設計、遷移與生命週期
12. 介面、API、事件與錯誤契約
13. 使用者體驗與視覺系統
14. 安全、隱私與威脅模型
15. 可觀測性、可靠性與營運
16. 建置、環境、部署與供應鏈
17. 測試策略與證據
18. 實作順序與垂直切片工單
19. 多角色協作與續作協定
20. 週期性工程建議
21. 追溯矩陣
22. 風險、決策與開放項
23. 完成定義與最終驗收
24. 給實作代理的完整執行指令
25. 來源與查證紀錄

條件不適用時保留章節，以「不適用」加上可驗證理由與會重新啟用的條件；不可用空白或刪除掩蓋未思考。

## ID 命名

| 類型 | 前綴 | 用途 |
|---|---|---|
| 目標 | GOAL- | 可量測成果 |
| 角色 | ACT- | 人、服務或外部系統 |
| 情境 | UC- | 端到端使用情境 |
| 領域 | DOM- | 規則、不變量、狀態 |
| 假設 | ASM- | 可逆且待驗證的假設 |
| 功能 | FR- | 外部可觀察能力 |
| 品質 | NFR- | 有門檻與量測的品質 |
| 決策 | ADR- | 重要架構或產品取捨 |
| 模組 | MOD- | 邊界與責任 |
| 資料 | DATA- | 實體、事件或資料契約 |
| API | API- | 同步介面 |
| 事件 | EVT- | 非同步訊息 |
| 命令列 | CLI- | 命令、串流、退出碼、檔案與平台契約 |
| 體驗 | UI- | 流程、畫面、狀態或設計規則 |
| 安全 | SEC- | 威脅與控制 |
| 營運 | OPS- | 監控、部署、回復或 runbook |
| 測試 | TEST- | 可執行驗證 |
| 切片 | SLICE- | 垂直實作工單 |
| 程式流程 | FLOW- | 重要演算法或執行流程 |
| 資產 | ASSET- | 字型、圖像、資料或其他外部資產 |
| 內部角色 | ROLE- | 規格與實作的責任視角；ROLE-01 至 ROLE-12 固定兩位 |
| 工作單元 | WU- | 跨工作階段可驗證工作 |
| 審查發現 | FND- | 反方或品質審查結果 |
| 品質閘門 | QG- | 機械或人工 gate |
| 變更要求 | REQUEST- | 使用者或治理變更請求 |
| 核准 | APPROVED- | 已取得的範圍或風險批准 |
| 實作任務 | TASK- | 實作專案內的工作狀態；不取代 SLICE |
| 週期工作 | LOOP- | 受控重複工作 |
| 風險 | RISK- | 風險與處置 |
| 來源 | SRC- | 本次查證證據 |

除固定十二角色使用 ROLE-01 至 ROLE-12 外，ID 格式為 PREFIX-NNN，序號至少三位並以 0 左補，例如 FR-001；超過 999 時可自然擴展。ID 一經發布不可因排序改變而重編。刪除項保留 tombstone 或在決策紀錄中說明。

### Primary definition 文法

只有責任章節的 canonical 表格第一欄，或精確的 `###/#### PREFIX-NNN 標題` 可定義 ID。若同一 ID 有精確詳細標題，由該標題擁有 primary，其他首欄摘要列只作 reference；若沒有詳細標題，必須由唯一 canonical 契約列擁有 primary。UI、SEC 與 LOOP 的重複／衝突以各自固定 schema 的逐 ID 契約判定，畫面地圖、威脅摘要與追溯投影不因此成為第二個 primary。一般敘述、Mermaid、來源關聯、追溯矩陣與其他表格的非首欄都只是 reference。FR 與 CLI 必須各有一個詳細標題；每個 CLI 標題下必須有獨立的固定欄位表。Validator 必須拒絕只提及未定義、重複 canonical 定義及引用不存在端點。

### 條件旗標的結構化投影

- sensitive=true：第 14 章每個 SEC 都有資料／資產分級、處理目的、威脅、控制、保留／刪除、授權／拒絕、殘餘風險、NFR 與 TEST。
- high_scale=true：第 7 章至少一個 NFR 含數字與單位、負載／資料集、窗口、容量／成長、降級／停止、量測與 TEST。
- existing_system=true：第 8 章有 ADR 現況基線、消費者／依賴、相容、分階段遷移／切換、回復／回滾、NFR 與 TEST。
- needs_schedule=true：第 20 章每個 OPS 都有觸發／時區、owner、單步動作、冪等／去重、證據、漏跑／重疊處置、NFR 與 TEST。
- needs_loop=true：三判準各只有一列且至少兩列為 true，未知不算 true；每個 LOOP 逐 ID 定義非目標、owner、OPS／RISK、來源信任、觸發與漏跑／重疊、前置、狀態／cursor、writer／CAS／lease、去重／reopen、允許／禁止動作、驗證、分期預算、人工 gate、circuit breaker、觀測、升級、停止／退役、人工降級、NFR 與 TEST。
- ui_scope≠none：每個 UI 逐 ID 定義流程／IA、token、響應式、鍵盤／焦點、對比、語意／AT、載入、空、錯誤、停用、NFR 與 TEST。

## 需求品質

每個 FR 至少包含：

- 描述與使用者價值
- 前置條件與觸發
- 主流程、替代流程、邊界與失敗
- 權限與資料影響
- 可觀察輸出
- Given/When/Then 或同等精確的驗收例
- 關聯 GOAL、DOM、MOD、TEST、SLICE；has_data=true 時另連 DATA，has_api=true 或存在事件時另連 API/EVT。條件為 false 時以章節級不適用理由取代，不得虛構 ID。

每個 NFR 至少包含量測指標、門檻、負載或環境、觀測窗口、證據位置與失敗時的處置。不要只寫快速、安全、可擴充或友善。

## 圖與模型

至少提供系統上下文圖、容器或部署圖、重要資料流與關鍵狀態機。使用 Mermaid 時：

- 節點有明確名稱與責任。
- 邊有方向、協定或資料。
- 不混合不同抽象層。
- 圖後有文字解釋與對應 ID。
- 不為簡單單步流程加無意義圖。

## 目錄與程式解釋

目錄藍圖需到能消除邊界猜測的深度，不必列每個未來檔案。對重要目錄或檔案說明：

- responsibility
- public contract
- allowed dependencies
- prohibited dependencies
- owner role
- tests
- generated_or_handwritten

涉及複雜演算法時，以偽碼、資料結構、不變量、時間或空間限制、錯誤策略和測試向量解釋；不要輸出完整產品實作。

## 垂直切片工單

每個 SLICE 必須是可獨立展示與驗證的端到端增量，包含：

- outcome 與關聯需求
- 前置與依賴
- 建立或修改的檔案範圍
- 實作步驟及每步理由
- migration/config/feature flag
- 測試與明確命令
- 觀測與驗收證據
- 失敗回復與回滾
- 完成後交棒內容

先做最小 tracer slice 驗證架構接縫，再擴張能力。每一片採 Red→Green，之後進入獨立 Review/Refactor gate 並保持全套測試為 Green。大範圍重構需獨立工單與驗證。

## 多角色與續作

章節 19 的 canonical 角色表固定七欄：`角色 ID｜責任／能力｜輸入｜輸出｜權限／禁止｜升級條件｜驗證`。十二角色語意固定為：ROLE-01 意圖解碼者、ROLE-02 任務架構師、ROLE-03 規劃排程者、ROLE-04 研究總管、ROLE-05 領域透鏡研究員、ROLE-06 方案提案者、ROLE-07 最小變更實作者、ROLE-08 紅隊驗證者、ROLE-09 系統化除錯者、ROLE-10 驗收實證者、ROLE-11 綜合編織者、ROLE-12 記憶技能策展人。每一列都需描述專案內的具體 input/output/authority/verification，不能以角色關鍵字清單冒充契約。

同章另有固定治理表 `固定交換路徑｜用途／契約｜唯一真相來源｜映射模式｜同步驗證／hash`。greenfield 至少逐列定義 `AGENTS.md`、`docs/00_AI_CONTEXT_INDEX.md`、`docs/PROJECT_VISION.md`、`docs/REQUIREMENTS.md`、`docs/ARCHITECTURE.md`、`docs/INTENT_TRACE.md`、`docs/CONVERSATION_LOG.md`、`docs/HANDOFF.md`、`docs/TASKS.md`、`docs/CODE_INDEX.md`、`docs/DECISION_LOG.md`、`docs/DEV_LOG.md`、`docs/TEST_REPORT.md`、`docs/SELF_CHECK.md`、`docs/REQUEST_LOG.md`、`docs/GOLDEN_RULES.md`、`docs/ENTROPY_LOG.md` 與每個功能的 `docs/features/NNN-*/spec.md`、`plan.md`、`tasks.md`；`needs_loop=true` 時另逐列定義 `docs/loops/LOOP-NNN.md`、`STATE-NNN.md`、`LOOP_PORTFOLIO.md`。brownfield 可把固定路徑設為既有 canonical 的只讀 projection，但要逐列說明同步方向、revision/hash 與 drift blocker；greenfield 不得省略固定交換路徑。

這是產出專案的治理契約，不代表執行本技能時依賴外部技能。角色交棒只保存結論、決策、證據、風險、產物、未決事項與下一步；不得要求保存隱藏推理。

## 實作代理指令

章節 24 是自足的執行契約，至少要求代理：

1. 先讀 frontmatter、分段索引、決策摘要、實作切片、追溯與本指令，再依目前 SLICE 載入全部關聯章節；記錄章節版本與雜湊，最終達成完整閱讀覆蓋，不要求一次塞入單一上下文。
2. 按 SLICE 依賴順序實作，不私自改變需求。
3. 每片先建立可失敗的驗證，再做最小實作，之後獨立審查與整理。
4. 修改行為時同步更新契約、測試與治理索引。
5. 遇到規格矛盾或高風險未知時停止該分支並記錄，不自行猜測。
6. 每片留下命令、輸出摘要、變更檔與剩餘風險。
7. 全部 gate 通過後才宣告完成。

## 來源

online_current 模式下，章節 25 的每個 SRC 包含標題、發布者、有效 hostname 的直接 HTTPS URL、本次 `YYYY-MM-DD` 查證日、版本或日期、支持主張、限制與所有受支持的主張 ID；SRC 集合必須與 active EVD 的 source ID 精確相等，最晚查證日必須等於 `research_as_of`。offline_accepted 可不建立 SRC；若保留待查入口，查證日填 not-current，限制欄明載未於本次查證，且不能把入口當成決策證據。網頁引用需直接連到原始頁，不連搜尋結果。

## 人工發布 gate

- 一名新實作代理只讀這份文件，能否知道第一步、檔案邊界與完成證據？
- 任何核心需求是否仍需代理選產品方向？
- 是否能從每個 GOAL 追到測試與切片，並反向追回？
- 是否涵蓋資料刪除、權限拒絕、外部故障、部分完成、重試與回復？
- 所有「最新」「支援」「安全」「符合標準」是否有本次來源？
- 是否誤把建議寫成已實作，或把無法驗證的願望寫成需求？
- 是否只有一個公開檔案？
- 是否由同一份不可變 bytes snapshot 完成所有驗證與發布，且 snapshot、validated、published、state、public SHA-256 五者一致？
- 是否先寫 durable release journal 與前一版備份，狀態／輸出／發布後驗證任一失敗都可回滾，程序中斷後可調和？
- project root 以下的 `.spec-work`、release、staged file、snapshot、備份、輸出及其 ancestor 是否皆無 symlink、junction、reparse point 或 mount point，且檔案沒有多重硬連結？
