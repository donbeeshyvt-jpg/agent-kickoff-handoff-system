# 端到端工作流與階段閘門

## 導覽

- 原則與階段 0 任務契約
- 階段 1 新鮮度；階段 2 訪談；階段 3 候選架構
- 階段 4 規格建模；階段 5 反方審查；階段 6 單檔發布
- 變更與失效

## 原則

這個流程的目的不是產生看起來完整的文件，而是降低實作代理仍需猜測的比例。每個階段都必須留下結構化狀態、證據與 next_action；工作階段中斷只影響時間，不得改變決策或遺失已完成工作。

## 階段 0：任務契約

輸入可以是想法、需求文件、既有碼庫或前次狀態。先產生：

- desired_outcome：使用者真正想得到的改變
- public_deliverable：固定為單一 PROGRAM_SPEC.md
- implementation_target：greenfield、brownfield、migration 或 integration
- constraints：成本、時間、團隊、平台、部署、授權、資料位置與禁止事項
- success_signals：可觀察且有門檻的成功指標
- risk_level：low、medium、high、critical
- reversibility：high、medium、low
- routing_flags
- scope_fingerprint

若專案名稱、成果或範圍仍完全不明，可先問一題；否則立刻做新鮮度探測，讓後續問題建立在查證事實上。

Gate G0：

- 唯一成果明確。
- 知道是新建、修改、遷移或整合。
- 已標示高風險與不可逆部分。
- 狀態可被下一個工作階段讀取。

## 階段 1：新鮮度探測

先確認領域中哪些資訊高度揮發，例如框架版本、雲端服務、授權、瀏覽器支援、法規、模型能力、資安基準與套件維護狀態。不要一開始就選技術棧。

輸出為 evidence records 與 research gaps，不是公開研究報告。每筆證據需能回答一個具體主張。

Gate G1：

- 高揮發主張有官方或第一手查證路徑。
- 網路或工具限制已誠實記錄。
- 尚未把候選工具誤寫成已決定方案。
- `online_current` 模式至少有一筆由 `official_source` 或 `primary_source` authority 支持、於 ready 當日查證的 active EVD；official URL hostname 與記錄的 official domain 一致。`offline_accepted` 模式則有真實使用者 UDEC、`not-current` 標記與明確待重驗清單。

## 階段 2：批判式訪談

先列完整性矩陣，再按決策影響排序。問題順序通常是：

1. 問題與成果
2. 使用者、權限與核心情境
3. 範圍、非目標與成功門檻
4. 資料敏感度、法規與不可逆風險
5. 平台、部署、整合與既有相容性
6. 規模、可靠性、效能與成本
7. 體驗、品牌、無障礙與內容
8. 遷移、營運、維護與完成證據

每題格式：

- 問題：只問一個決策。
- 為何現在要問：說明會改變哪一類結果。
- 建議：明確提出首選及理由。
- 選項：最多三個互斥方向，說明代價。
- 預設：未回答時只可採用低風險、可逆的預設。

Gate G2：

- blocking gaps 為零。
- 所有回答、預設與變更均已 checkpoint。
- 已分清事實、使用者選擇、推論與設計決策。
- 每個回答與路由旗標的 basis 明載對應 support target、來源 provenance 與目前 scope revision；不能用存在但無關的 ID 代替。
- 十個維度各自由可追溯至 `USER-*`／`CONV-*` 的 accepted UDEC 支持，不由代理偏好冒充 user authority。
- ROLE-02 的任務架構與需求契約工作單元有 passed VER。

## 階段 3：研究與候選架構

依已知限制做針對性研究。先描述需要的能力與品質，再比較能滿足能力的方案；不得用流行度代替適配性。

至少產生兩個可行候選，必要時第三個為低複雜度基準。比較：

- 對需求與非目標的符合度
- 開發與營運總成本
- 團隊可掌握度
- 安全、隱私與供應鏈風險
- 失敗隔離與復原
- 可測試性與可觀測性
- 相容、移轉與退出成本
- 社群、維護、授權與版本政策

Gate G3：

- 被選方案有具體理由與推翻條件。
- 未選方案有短而可驗證的淘汰理由。
- 每個外部技術決策均連到本次證據。
- 架構沒有超出需求的炫技元件。
- ROLE-06 的候選架構工作單元有 passed VER；accepted ADR 與線上模式的 active EVD 關係完整。

## 階段 4：規格建模

以 output-contract 的章節為骨架。先建立 ID 與追溯關係，再寫敘述，避免最後才補編號。

建議順序：

1. 目標、角色、情境、詞彙與領域不變量
2. 功能需求、狀態轉移與驗收例
3. 非功能門檻與量測方法
4. 系統邊界、模組、資料、介面與失敗語意
5. 安全、體驗、營運、部署與供應鏈
6. 垂直切片工單與角色交接
7. 追溯、完成定義、實作代理指令與來源

Gate G4：

- 沒有孤立需求、孤立測試或沒有消費者的架構元件。
- 每個狀態都有進入、離開、錯誤、重試與授權規則。
- 每個工單能產生可展示、可測量的垂直結果。
- ROLE-05 的領域透鏡工作單元與 ROLE-10 的證據驗收／測試設計工作單元都有 passed VER；`NEEDS_SCHEDULE` 或 `NEEDS_LOOP` 時另需 ROLE-03。資料、API、安全、UI、維運等透鏡可各建 ROLE-05 WU；追溯摘要無孤立端點，任何必要角色都不能由整合或交棒工作取代。

## 階段 5：反方審查

審查者不沿用設計者的假設。至少做：

- 矛盾搜尋
- 邊界與失敗情境走查
- 權限與資料濫用走查
- 部分故障、重試、冪等與回復走查
- 部署、遷移與回滾演練
- 追溯與驗收可執行性檢查
- 過度設計與隱含成本檢查
- 來源新鮮度與授權檢查

每個 finding 有 severity、affected_ids、reproduction_or_reasoning、required_change、verification。critical 與 high 必須修復；medium 若保留，需使用者接受並有控制措施。

Gate G5：

- critical/high finding 為零。
- 已修正內容重新通過相依章節檢查。
- 開放項只剩不阻塞實作的低風險事項。
- ROLE-08 的獨立紅隊驗證工作單元有 passed VER。
- Medium finding 若保留，必須有真實使用者接受 UDEC、控制措施、負責人、期限與重評條件；代理不可自行 accept-risk。

## 階段 6：單檔發布

先建立 durable release journal 與前一版 state／output 備份，再把 staged file 讀成唯一 bytes snapshot，將 snapshot 寫到私有、無連結的驗證目錄；frontmatter、條件章節、來源、validator 與人工 gate 全部驗證這份不可變副本，再以同一份 bytes 原子替換 PROGRAM_SPEC.md。不可重新讀共享 staging 路徑作為發布內容。狀態提交、輸出替換或發布後驗證失敗時回滾；程序中斷時，下次載入狀態先調和 journal。發布前確認：

- 只有一個公開成果。
- frontmatter 狀態為 ready_for_implementation。
- `online_current` 的 active EVD、最終 SRC 與 research_as_of 都是 ready 當日，`max-age-days=0`。
- 無 TODO、TBD、待補、待確認或模板標記。
- 必要章節、ID、連結、圖與追溯完整。
- 內部工作狀態沒有被誤嵌入公開文件。
- 輸出 checksum 已記錄。
- 專案根、`.spec-work`、release、staged file、snapshot、備份與輸出路徑的每個 ancestor 都不是 symlink、junction、mount 或其他 reparse point，檔案無多重硬連結，且 lexical／resolved path 皆留在專案根。
- snapshot、validator input、published bytes、ready state 與最終 public output 的 SHA-256 五者一致且非空。

Gate G6：validate_spec.py 無 error，人工 gate 全數通過，state stage=ready。

## 變更與失效

新的使用者方向若改變 scope_fingerprint：

1. 不覆蓋舊決策。
2. 增加 revision 與 change record。
3. 重置 G0–G6，將既有 completed／verified WU 與 active EVD 標為待重驗；舊 VER 不得跨 scope 使用。
4. 以 `affected-unit` 記錄最早變更來源並重建工作 DAG；可沿用不具規範力的研究線索，但每個完成宣稱都要在新 scope 重新驗證。
5. 在最終規格的決策章節保留最後有效結果與必要的變更理由。
