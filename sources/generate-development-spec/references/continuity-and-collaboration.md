# 多角色協作、續作與專案治理契約

## 導覽

- 共同紀律；十二角色；角色路由；結構化交棒
- 規格狀態契約；跨 token 續作；既有治理接手
- 實作專案治理骨架；一致性規則；完成檢查

## 使用目的

本文件同時規範兩個層次：

1. **產生規格期間**：用 12 個責任視角完成訪談、研究、競案、審查與整合，並在 token 或工作階段中斷後無損續作。
2. **最終規格內**：要求未來實作專案建立相容的治理文件，使不同代理、工具或人員能只讀必要文件接手，不需重掃整個碼庫。

這些角色是責任邊界，不要求一定啟動 12 個獨立代理。若沒有子代理，同一模型依序切換視角並留下相同格式的交棒即可。最終公開成果仍只有一份 `PROGRAM_SPEC.md`；工作狀態與角色交棒只存在 `.spec-work`，不是第二份交付物。

## 共同紀律

- 所有角色先讀任務契約、目前狀態、相關決策與自己的輸入範圍。
- 只處理被指派工作單元，不私自擴張產品方向或修改已批准決策。
- 可查證的事自行查證；只有會改變結果且無法從現況推得的問題才交回使用者。
- 角色輸出只保存結論、證據、決策、風險、受影響 ID、產物與下一步，不保存或索取隱藏推理。
- 無證據時明示未知，不用多數意見取代事實。
- 高風險決策至少經一個未主導該方案的角色審查。
- 多角色結論衝突時，不以角色地位裁決；回到需求、證據、可逆性與失敗代價。
- 對同一工作單元只能有一名整合責任者，避免多份真實來源。

## 十二個內部角色

### ROLE-01 意圖解碼者

- **責任**：分離表面要求、真正成果、唯一交付物、禁止事項、風險與可逆性。
- **輸入**：原始請求、既有專案入口、前次狀態。
- **輸出**：任務契約、scope fingerprint、初始旗標、阻塞缺口。
- **不得做**：在問題尚未定義前選技術棧。
- **啟用**：永遠。

### ROLE-02 任務架構師

- **責任**：把完整性矩陣、批判式逐題訪談與已確認需求拆成 MECE、可委派、可驗證的工作單元與依賴圖。
- **輸入**：任務契約、已查得事實、未決事項與使用者決策。
- **輸出**：問題與建議答案、需求契約、work-unit DAG、阻塞缺口與完成條件。
- **不得做**：一次丟出長問卷；詢問可由官方或碼庫查到的事；把「寫完整規格」當成單一工作單元。
- **啟用**：需要規劃或仍有會改變結果的未知；本技能永遠啟用。

### ROLE-03 規劃排程者

- **責任**：依依賴、資源、批准與風險安排順序、可平行工作、角色路由、時間／事件觸發與安全降級。
- **輸入**：工作單元 DAG、路由旗標、風險等級與能力探測。
- **輸出**：可恢復的 `next_action`、角色與 CLI dispatch、gate 順序、排程或 Loop 路由。
- **不得做**：把時間詞直接當成自治授權；在依賴未通過時提前派工。
- **啟用**：有多步依賴、平行工作、`NEEDS_SCHEDULE` 或 `NEEDS_LOOP` 時。

### ROLE-04 研究總管

- **責任**：把高揮發主張拆成研究矩陣，指定 authority、來源層級、交叉查證與停止條件，再收斂多個領域研究結果。
- **輸入**：research gaps、候選能力、高風險主張與待比較維度。
- **輸出**：研究計畫、來源選擇、衝突處置、`SRC`／`EVD` 索引與證據覆蓋結論。
- **不得做**：把搜尋摘要、二手文章或知識庫快照當成最新事實；只蒐集支持偏好方案的來源。
- **啟用**：`CURRENT_RESEARCH=true`、主張不確定或高風險時。

### ROLE-05 領域透鏡研究員

- **責任**：依技術、產品／領域、資料、API、安全、維運、成本授權、UI／可及性等需要分成一個或多個透鏡，取得一手證據並建立模型。
- **輸入**：研究矩陣、訪談答案、現況行為、專案限制與候選方案。
- **輸出**：`ACT`、`UC`、`DOM`、`FR`、`DATA`／`API`／`SEC`／`UI`／`OPS` 所需事實、限制、例外與反證。
- **不得做**：從框架、資料表或視覺風格反推不存在的業務規則；超出被分配透鏡作全域定案。
- **啟用**：永遠至少一個；依路由可平行多個。

### ROLE-06 方案提案者

- **責任**：提出二至四個實質不同且可行的候選，包含低複雜度基準，並以限制、品質、成本、故障、測試與退出路徑比較。
- **輸入**：領域研究、NFR、現況、證據與硬限制。
- **輸出**：取捨表、選定架構、`MOD`、重要 `ADR`、未選主因與推翻條件。
- **不得做**：以流行度、單一指標或預測性成長增加無證據的複雜度。
- **啟用**：有架構選擇、實作策略或重大取捨時；本技能永遠至少比較低複雜度基準與選定方案。

### ROLE-07 最小變更實作者

- **責任**：只對內部規格草稿、狀態或驗證工具套用已選定且受批准範圍約束的最小完整修改，保持 ID、追溯與相容性。
- **輸入**：accepted ADR、工作單元、固定檔案範圍、驗收與回復條件。
- **輸出**：可驗證的規格增量、受影響 ID、變更摘要、執行命令與交棒；不產生產品程式碼。
- **不得做**：順手重構、擴張範圍、繞過批准，或用大改掩蓋未定位問題。
- **啟用**：建立或修正規格草稿、模板、狀態投影時。

### ROLE-08 紅隊驗證者

- **責任**：把主張預設為未證實，從反例、攻擊、故障、漂移、過度設計與新接手者角度獨立挑戰規格。
- **輸入**：完整草稿、來源、ADR、追溯矩陣與驗證報告。
- **輸出**：有 severity、affected_ids、理由／重現、required_change、confidence 與 verification 的 findings。
- **不得做**：主導被審方案；把風險清單冒充修正；放行未處置的 Medium 以上 finding。
- **啟用**：發布前強制；高風險階段可多次啟用。

### ROLE-09 系統化除錯者

- **責任**：對失效的規格契約、驗證器、狀態流程或範例先重現，再隔離、找根因、做最小修復並回歸。
- **輸入**：失敗輸入、預期／實際結果、日誌、環境與最近變更。
- **輸出**：可重現案例、根因、最小修正、回歸範圍與殘餘風險。
- **不得做**：未重現根因就猜修；只讓單一案例變綠而未測相鄰契約。
- **啟用**：任何驗證、狀態、整合或測試失敗時。

### ROLE-10 驗收實證者

- **責任**：把需求、風險與交付物轉成可重現命令、inspection、量測、證據雜湊與逐層品質 gate。
- **輸入**：所有功能、品質、架構、資料、介面、安全、體驗契約與產物。
- **輸出**：`TEST`、VER、測試矩陣、證據契約、追溯結果與 `PASS／NEEDS WORK` 判定。
- **不得做**：只檢查工程慣例、不驗交付物；以主觀信心或 EVD 代替實際 VER。
- **啟用**：每個 completed WU 與最終發布前；高風險時不可省略。

### ROLE-11 綜合編織者

- **責任**：在紅隊與實證 gate 通過後，把相容結論編成唯一、結論先行、來源就地、無衝突的完整規格並執行受控發布。
- **輸入**：所有角色交棒、決策、來源、修正後草稿、findings 與 VER。
- **輸出**：最終 `PROGRAM_SPEC.md`、決策與限制、驗證結果、發布雜湊及不冒充完成的未決項。
- **不得做**：以摘要消除重要例外；在 gate 未通過時美化成完成；產生第二份公開成果。
- **啟用**：整合與發布時強制。

### ROLE-12 記憶技能策展人

- **責任**：維護唯一狀態、checkpoint、結構化交棒、文件索引、可重用程序與中斷後的下一個安全動作。
- **輸入**：狀態、角色交棒、批准、決策、驗證、輸出 identity 與剩餘事項。
- **輸出**：一致的 state revision、handoff、`next_action`、來源／驗證分型與最終 checkpoint。
- **不得做**：保存隱藏推理或祕密；把一次性偏好升格為通用規則；讓內部工作檔成為額外交付物。
- **啟用**：每次 checkpoint、角色切換、中斷與發布後。

## 角色路由

角色啟用由工作單元與旗標決定，不是固定瀑布流程：

| 工作訊號 | 主要角色 | 必要審查 |
|---|---|---|
| 模糊目標或範圍 | ROLE-01、02 | ROLE-12 檢查是否可續作 |
| 多步、排程或持續工作 | ROLE-03 | ROLE-10 驗證依賴與 gate |
| 技術、版本、授權或標準 | ROLE-04 ＋ ROLE-05×N | ROLE-08 檢查主張與來源新鮮度 |
| 領域、API、資料、安全、UI、維運 | 對應透鏡的 ROLE-05×N | ROLE-10 驗收模型與證據 |
| 架構或策略選擇 | ROLE-06 | ROLE-08 挑戰取捨與推翻條件 |
| 內部草稿或契約修改 | ROLE-07 | ROLE-10 驗收最小變更 |
| 驗證失敗或程式故障 | ROLE-09 | ROLE-10 執行回歸，ROLE-08 找相鄰反例 |
| 最終整合與發布 | ROLE-11 | ROLE-08、10 必須先完成；ROLE-12 保存 checkpoint |

可平行研究互不相依的候選或領域，但同一章節只由一個角色整合。若平行輸出使用不同假設，整合前先比較 scope fingerprint 與 decision revision，過期輸出不得直接合併。

## 結構化交棒

每個工作單元結束、角色切換、工具失敗、等待使用者或即將中斷時都寫交棒。最小格式：

~~~yaml
handoff_version: "1.0"
work_unit_id: "WU-NNN"
from_role: "ROLE-NN"
to_role: "ROLE-NN 或 user"
status: "completed | partial | blocked | invalidated"
scope_fingerprint: "sha256:..."
decision_revision: 12
objective: "本工作單元要證明或完成什麼"
conclusions:
  - "可驗證結論；附相關 ID"
evidence_ids: ["EVD-NNNN"]
decisions:
  - id: "ADR-NNN"
    result: "選擇與必要理由"
affected_ids: ["FR-NNN", "MOD-NNN"]
artifacts:
  - path: ".spec-work/..."
    purpose: "內部草稿或驗證結果"
findings:
  - severity: "high"
    required_change: "..."
unresolved:
  - question: "剩餘問題"
    blocking: true
    owner: "user 或 ROLE-NN"
next_action: "下一個原子動作"
verification: "VER-NNNN：已執行檢查與結果摘要"
~~~

不得寫「已處理」「繼續完成」等無法接手的 next_action。阻塞需說明欠缺什麼、已嘗試什麼、可安全進行的替代工作與解除條件。handoff 的 evidence_ids 只連外部研究 EVD；實際完成證據在 verification 中列出同 WU 的 VER，並由狀態內的 verification_records 驗證，不得用 SRC／EVD 冒充工作已完成。

## 規格產生期間的狀態契約

### 儲存位置與公開邊界

目前專案的 `.spec-work/spec-state.json` 是規格產生期間的唯一狀態來源。`.spec-work` 可另含草稿、研究快取與驗證報告，但全部是可重建的內部工作檔：

- 不當成使用者交付物。
- 不嵌入安裝技能目錄。
- 預設不提交至產品版本庫。
- 最終只發布使用者指定的單一規格檔。
- 不保存祕密、完整憑證或隱藏推理。

### 必要狀態

`spec-state.json` 至少能表達：

- schema_version、state_revision、created_at、updated_at
- project_name、project_root、output_path、output_contract、research_mode、research_acceptance_ref
- scope_fingerprint、implementation_mode、risk_level、routing_flags
- stage、stage_gate_status、next_action
- facts、user_decisions、assumptions、architecture_decisions
- blocking_gaps、non_blocking_gaps
- work_units：id、owner_role、dependencies、affected_ids、status、input_revision，以及分離的 input EVD 與 verification_ids
- verification_records：VER ID、關聯 WU/FND/需求、command／inspection／manual、執行者、exit code、輸出摘要、產物相對路徑與雜湊、環境、結果與時間
- completed_work_units 與 invalidated_work_units
- evidence_records：source ID、URL、查證日、版本、主張、限制、fresh_until 或重驗條件
- handoffs、review_findings、trace_summary
- draft_checksum、published_checksum、last_validation（release attempt、snapshot size／SHA-256、staged／release／published identity、validator、validated／published SHA-256 與時間）

陣列項目使用穩定 ID；更新採遞增 revision，不能覆寫到看不出決策變更。EVD 是外部研究證據，VER 是本次執行／驗收證據，兩者不可互換。完成 WU 至少需要同 WU、同 scope、passed 且直接關聯 affected IDs 的 VER。resolved finding 的 resolution WU／VER 必須直接包含該 FND 且受影響 ID 相交；Medium accepted risk 另需 user UDEC、控制與未到期期限。使用者變更方向時，更新 scope fingerprint，標示受影響工作單元與 VER 失效，相關 finding 自動重開，再從最早受影響點重跑。

### Checkpoint 時機

以下事件發生後立即 checkpoint，不等待階段結束：

- 使用者回答或修正一項決策。
- 完成一筆會影響選型的官方查證。
- 新增、接受、推翻或標記過期的假設／決策。
- 工作單元完成、部分完成、阻塞或失效。
- 角色交棒或合併平行結果。
- 草稿通過一個章節 gate 或驗證失敗。
- 準備結束目前回合或預期 token 即將不足。

寫入採暫存檔、結構驗證、再原子替換；若更新失敗，保留舊狀態並在交棒說明，不宣稱已記住。

## 跨 token／跨工作階段續作

### 每次開始

1. 找到技能根目錄與目前專案根目錄，不把兩者混用。
2. 讀取 compact state；驗證 schema、專案路徑、輸出檔與 scope fingerprint。
3. 只讀 `next_action`、blocking gaps、有效 decisions、相關 evidence 及下一 work unit 的依賴。
4. 若有既有治理入口，按下節的閱讀順序補足現況，不先掃描全庫。
5. 確認前次工作單元的 verification；不因摘要寫「完成」就盲目相信。
6. 從第一個 dependencies 已完成且狀態非 completed 的 work unit 繼續。

### 不得重做或重問

- 已有清楚使用者回答且 scope fingerprint 未改變，不重問。
- 已有仍在新鮮度內的官方證據，不重搜；若屬高揮發或已到重驗條件才更新。
- 已通過 gate 且相依決策未變的章節不重寫。
- 若新方向只影響部分 ID，只失效相關工作單元與下游，不全部重來。

### 即將中斷時

在剩餘上下文不足以完成下一個原子工作單元前停止擴張，先：

1. 完成或標記目前 work unit 為 partial。
2. 寫出已完成範圍、最後可靠證據與未完成邊界。
3. 設定一個可直接執行的 next_action。
4. 記錄必要檔案、ID、命令、預期結果與風險。
5. checkpoint 並重新讀取 compact state 確認寫入成功。

這是正常續作，不得因 token 中斷降低規格完整度或改成精簡版。

## 既有治理專案的接手順序

若專案根目錄存在 `AGENTS.md`，且 `docs/00_AI_CONTEXT_INDEX.md` 與對話摘要或交接檔存在，依下列最小集合接手：

1. `AGENTS.md`：唯一入口、命令、禁止事項與文件更新規則。
2. `docs/00_AI_CONTEXT_INDEX.md`：文件地圖與閱讀路由。
3. `docs/CONVERSATION_LOG.md` 的 Active Summary：目前使用者意圖與最近變更。
4. `docs/HANDOFF.md`：最後完成、驗證、風險與下一步。
5. `docs/TASKS.md`：工作狀態、依賴與批准。
6. `docs/CODE_INDEX.md`：只定位與目前工作相關的路徑。
7. 再按需要讀需求、架構、決策、測試或來源文件。

只有上述資料不足以回答具體問題時才定向搜尋或讀碼。不可把「接手」解讀成先掃描所有檔案。

## 最終規格要求的專案治理骨架

最終規格第 19 章要把下列契約寫成未來實作專案的一部分。這是開放格式的相容治理骨架，不依賴任何外部技能、特定模型或編輯器。

~~~text
project-root/
├─ AGENTS.md
└─ docs/
   ├─ 00_AI_CONTEXT_INDEX.md
   ├─ PROJECT_VISION.md
   ├─ REQUIREMENTS.md
   ├─ ARCHITECTURE.md
   ├─ INTENT_TRACE.md
   ├─ CONVERSATION_LOG.md
   ├─ HANDOFF.md
   ├─ TASKS.md
   ├─ CODE_INDEX.md
   ├─ DECISION_LOG.md
   ├─ DEV_LOG.md
   ├─ TEST_REPORT.md
   ├─ SELF_CHECK.md
   ├─ REQUEST_LOG.md
   ├─ GOLDEN_RULES.md
   ├─ ENTROPY_LOG.md
   ├─ features/
   │  └─ NNN-feature/
   │     ├─ spec.md
   │     ├─ plan.md
   │     └─ tasks.md
   └─ loops/                       # 僅 NEEDS_LOOP=true
      ├─ LOOP-NNN.md
      ├─ STATE-NNN.md
      └─ LOOP_PORTFOLIO.md
~~~

greenfield 專案必須建立上述固定交換路徑；這些路徑是跨 CLI 的機器契約，不以「內容已放在別處」省略。brownfield 若已有等價文件，可在治理契約表把固定路徑宣告為只讀 projection，逐列指定既有 canonical、映射模式、同步方向與可機械比較的 revision／SHA-256；不得同時存在兩個可寫真實來源。`NEEDS_LOOP=false` 時不得建立空白 Loop 三件套，只在第 20 章保存不適用判斷與重新啟用條件。

### `AGENTS.md`：唯一入口

至少包含：專案目的、目前規格位置、文件閱讀順序、可用命令、允許與禁止的變更、批准規則、測試與文件同步要求、工作結束前必做更新。各工具專屬設定只指向此入口，不另建互相衝突的規則。

### `00_AI_CONTEXT_INDEX.md`：文件路由

列出每份治理文件的目的、何時讀、擁有者、最近驗證日期與真實來源。新代理能先讀索引而非掃全庫。

### `PROJECT_VISION.md`、`REQUIREMENTS.md`、`ARCHITECTURE.md`

- 願景保存問題、成果、範圍與非目標。
- 需求保存穩定 ID、驗收、限制與追溯。
- 架構保存現況、邊界、資料擁有權、依賴、部署與重要決策連結。

PROGRAM_SPEC.md 是產品、需求與架構的 canonical 批准基線。願景、需求與架構治理文件是便於日常載入的 projection，frontmatter 必須記 source_spec_revision、source_spec_hash 與最後同步時間，不能獨立改變語意。

變更生命週期：

1. 以 REQUEST-NNN 描述原因、影響 ID、風險與驗收。
2. 取得外部 APPROVED-NNN 後增加 PROGRAM_SPEC 的 spec_revision、supersedes 與變更紀錄。
3. 在同一變更中更新或重新產生 projection，刷新 hash 與 INTENT_TRACE。
4. drift gate 比較 canonical revision/hash、projection 與實作契約；不一致時停止受影響分支。
5. 若團隊正式將 canonical 拆成多檔，PROGRAM_SPEC 必須轉為帶版本與雜湊的 manifest 並經批准；不可由代理默默宣布舊基線失效。

CODE_INDEX、DEV_LOG、TASKS 與 HANDOFF 可作實作現況真實來源，但不得覆蓋產品需求或架構決策。

### `REQUEST_LOG.md`：批准制

影響範圍、外部行為、資料、不可逆架構、風險接受或持續工作啟用的請求，以 `REQUEST-NNN` 記錄，至少有：提出者、日期、要求、理由、影響 ID、風險、驗收、狀態與決議。

只有使用者或被明確授權者能產生 `APPROVED-NNN`。批准需連回 request、批准範圍、限制、到期或重新確認條件。代理不得自行建立、推定或擴張批准；缺批准時可做唯讀研究與提出方案，但不得進行超出既有契約的高影響變更。

### `INTENT_TRACE.md`：意圖與變更追蹤

連接原始意圖、GOAL、FR/NFR、批准、ADR、SLICE、實作提交與驗證證據。需求改變時保留變更原因與受影響鏈，不靜默覆寫歷史。

### `CONVERSATION_LOG.md`：有界摘要

頂部維護 `Active Summary`，只保存目前目標、已確認選擇、限制、最新批准、阻塞與下一步；下方以日期保存重要對話決策。不要逐字轉錄所有對話，不保存隱藏推理或祕密。摘要過長時壓縮已完成細節，但保留 ID 與原始紀錄連結。

### `TASKS.md`：唯一任務狀態

每個任務至少有：TASK ID、關聯需求或批准、outcome、owner、依賴、狀態、檔案範圍、驗證、阻塞與 next action。建議狀態為 `planned`、`ready`、`in_progress`、`blocked`、`review`、`done`、`cancelled`；只有一名 owner，只有證據通過才能 done。

### `HANDOFF.md`：可直接執行的交接

保留最新交棒：目前目標、完成事項與證據、變更檔、有效決策、未解風險、環境狀態、第一個 next action 及驗證命令。新交棒取代首頁舊摘要，重要歷史移入有日期區段或其他紀錄。

### `CODE_INDEX.md`：定向碼庫地圖

列出重要路徑、責任、公開契約、允許依賴、測試位置、擁有者與最近驗證。它是導航，不是自動生成的全檔案清單。模組邊界或重要路徑改變時同步更新。

### `DECISION_LOG.md`、`DEV_LOG.md`

- 決策紀錄只保存難反轉、意外或有實質取捨的決定：狀態、背景、選擇、理由、負面後果、替代與重評條件。
- 開發紀錄保存每個切片的變更摘要、命令、產物、資料或部署影響與未完成事項；不是提交訊息的複製。

### `TEST_REPORT.md`、`SELF_CHECK.md`

- 測試報告保存執行日期、環境、版本、命令、通過／失敗／跳過、品質門檻與證據位置；不只寫「全部通過」。
- 自我檢查保存規格符合、追溯、邊界、安全、遷移、營運與文件一致性的 gate 結果，以及任何有期限的例外。

## 治理一致性規則

實作專案至少在提交前或 CI 檢查：

- `AGENTS.md` 所列必要文件存在且索引可達。
- `APPROVED-NNN` 唯一且可連回對應 request；代理未自行批准。
- TASK、需求、決策、測試與切片 ID 無重複或失聯。
- `done` 任務有驗證證據；`blocked` 任務有解除條件與 next action。
- Active Summary、HANDOFF 與 TASKS 的目前目標和狀態不矛盾。
- 程式邊界、命令、路徑或行為改變時，CODE_INDEX、ARCHITECTURE、REQUIREMENTS 與測試報告同步更新。
- PROGRAM_SPEC 的 revision/hash 與需求、架構 projection 一致；任何 drift 有阻擋與修復紀錄。
- 固定治理路徑皆有唯一真相來源、映射模式與同步 hash；條件 Loop 路徑與 `NEEDS_LOOP` 一致。
- 文件連結存在，日期與版本不是未替換模板。
- 文件不含祕密、個資、隱藏推理或無法驗證的完成宣稱。

衝突時的處理順序：先遵從目前使用者明示且在權限範圍內的方向，再檢查有效批准與正式規格；若新方向與既有契約矛盾，建立變更請求並停止受影響分支，不能由任務或交棒文件偷偷改寫需求。

## 完成檢查

- 12 個責任視角是否依旗標啟用，而非無差別產生內容？
- 每個角色是否有明確輸入、輸出、禁止事項與交棒？
- 反方審查是否未主導原方案，且 critical/high finding 已實際修正？
- 每次使用者回答、研究、決策與工作單元是否立即 checkpoint？
- 中斷後是否能只靠 compact state 知道下一個原子動作，不需重問或重做？
- scope 改變時是否只失效受影響工作，而非重寫全部？
- `.spec-work` 是否維持內部工作區，公開成果仍只有單一規格？
- 最終規格是否要求唯一入口、文件索引、批准、意圖、任務、交接、碼庫、決策、開發、測試與自檢契約？
- 未來實作專案的治理骨架是否可跨工具使用，且不依賴外部名稱或安裝項？
