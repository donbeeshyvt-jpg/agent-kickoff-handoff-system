---
name: generate-development-spec
description: 先以批判式逐題訪談補齊需求，再查證當下的官方與第一手技術資料，最後只交付一份可直接交給程式代理實作、驗證、部署與續作的完整 PROGRAM_SPEC.md。適用於從模糊構想到新系統、既有系統改造、含 API、資料、介面、安全、維運或多代理協作的中大型軟體規格；也適用於需要在多次對話或 token 中斷後無損續作的規格工作。不要用於只要一句建議、單一小修補、直接寫程式碼，或使用者明確不要規格書的任務。
---

# 完整開發規格書產生器

## 唯一成果

把需求轉成一份可實作、可驗收、可追溯的 PROGRAM_SPEC.md。公開成果永遠只有這一份 Markdown；不要另外交付摘要、研究報告、API 檔、設計稿、任務檔或程式碼。所有必要契約、圖、資料模型、介面定義、工單、驗收與來源都嵌入同一份文件。

規格可以很長。完整性優先於精簡，但不得用重複段落、空泛口號或未查證內容灌水。

## 不可違反的行為

1. 先問清楚，再定案；一次只問一個會改變結果的問題，並附建議答案與影響。
2. 可從專案、官方文件或網路查到的事不要問使用者。技術現況、版本、授權與標準必須於本次執行重新查證。
3. 不把知識庫的版本快照當成最新事實；快照只用來找到應查證的官方來源。
4. 不複製知識來源的原文、程式碼、品牌化模板或專案名稱。只使用本技能的原創規則與公開標準。
5. 不在關鍵未知仍存在時發布規格。低風險假設可保留，但必須標示依據、影響與驗證時點。
6. 不產生產品程式碼。規格內可提供契約、介面簽章、結構化範例與短小偽碼，但不可把實作品偽裝成規格。
7. 每個階段完成後寫入內部狀態；遇到 token 或工作階段中斷時從下一個未完成工作單元續作，不重問已回答問題。
8. 最終發布前必須完成反方審查、追溯檢查與機械驗證。

## 啟動與續作

找到本技能根目錄後，設定 `SKILL_ROOT`。第一次操作 schema 4.2 狀態或不確定命令順序時，先讀 references/state-cli-runbook.md；不要從 self-test 原始碼反推一般流程。Python 最低支援 3.11，所有命令使用 `-B -X utf8`。初始化環境範例：

~~~powershell
$env:SKILL_ROOT = (Resolve-Path -LiteralPath "<技能安裝目錄>").Path
$PYTHON = (Get-Command python -ErrorAction Stop).Source
~~~

~~~sh
export SKILL_ROOT="$(cd -- '<技能安裝目錄>' && pwd -P)"
PYTHON="$(command -v python3 || command -v python)"
test -n "$PYTHON"
~~~

先檢查狀態檔是否存在，存在才讀取：

~~~powershell
$STATE = ".spec-work/spec-state.json"
if (Test-Path -LiteralPath $STATE) {
    python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" show --state $STATE --compact
}
~~~

若狀態檔不存在，先用原始 brief 做不寫檔的最小解碼，判斷 greenfield／brownfield／migration／integration 與初始 low／medium／high／critical 風險，再明示初始化；不要先呼叫 `show`，也不要依賴預設值：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" init --project "專案名稱" --output "PROGRAM_SPEC.md" --implementation-mode "greenfield" --risk-level "medium"
~~~

狀態預設放在目前專案的 .spec-work/spec-state.json。初始化會建立 `.spec-work/.gitignore`；這是內部工作記憶，不是公開成果，也不是秘密保管庫。禁止放入憑證、token、私鑰或未遮罩 production data，不要提交到產品版本庫。每次開始先讀 compact 輸出中的 next_action、blocking_gaps、decisions、verification_records 與 completed_work_units。`EVD` 只代表外部研究證據；工作完成、測試、走查與 finding 修正必須由同 WU、同 scope 且直接關聯 affected IDs 的 passed `VER` 證明。若訪談或研究改變風險或實作型態，使用 `reopen-scope --reason "新證據改變風險分級" --scope-patch '{"risk_level":"high"}' --affected-unit WU-NNN` 建立新 scope revision；工具會同步 HIGH_RISK、更新 fingerprint，重置 G0–G6，並使舊 scope 的全部 WU／VER 與 active EVD 待重驗，禁止直接改 JSON、原地改寫 basis 或只切換旗標。

若偵測到既有專案治理入口與交接文件，先讀入口、目前摘要、交接、任務與程式碼索引；不要先掃描整個碼庫。只有文件無法回答某個具體問題時，才對相關路徑做定向檢查。

完整狀態與交棒規則見 references/continuity-and-collaboration.md。

## 路由旗標

在 intake 後記錄下列旗標，決定要載入哪些參考資料與角色：

| 旗標 | 何時為 true | 影響 |
|---|---|---|
| CURRENT_RESEARCH | 除非使用者明確要求離線 | 執行時查證技術、標準、版本與授權 |
| EXISTING_SYSTEM | 修改、遷移或接手既有系統 | 先做現況、相容性與遷移分析 |
| HAS_UI | 有 Web、mobile、desktop 或其他需要視覺版面、互動狀態、設計系統與可及性驗收的介面；純逐行 CLI 為 false | 載入 references/ui-ux-system.md；false 時 UI 章寫不適用理由與重新啟用條件 |
| HAS_DATA | 有持久資料、檔案、分析或同步 | 載入資料生命週期與遷移規則 |
| HAS_API | 有 HTTP、事件、外部整合或插件 | 載入介面與錯誤契約規則 |
| SENSITIVE | 涉及身分、付款、健康、兒少、祕密或高影響決策 | 加重安全、隱私、人工閘門與證據要求 |
| HIGH_SCALE | 有明確延遲、吞吐、可用性或大量資料目標 | 要求容量模型、壓測與降級策略 |
| NEEDS_SCHEDULE | 固定時間或事件到達後由人或既定單步程序處理 | 規格內加入排程／人工清單，不建立自主閉環 |
| NEEDS_LOOP | 工作反覆再生、單次不足以維持成果、控制器跨工作階段自行執行／驗證／推進三項中至少兩項為 true | 規格內加入受控持續工作建議與 Loop 三件套 |
| HIGH_RISK | 錯誤代價高、不可逆、法規或重大營運影響 | 啟用完整反方審查與更嚴格發布閘門 |

不要因為「每天」或「定期」一詞就自動啟用 NEEDS_LOOP。必須逐項記錄三項判準及證據；至少兩項明確為 true 才啟用，未知不算 true。少於兩項時歸為 NEEDS_SCHEDULE、既定 pipeline step 或人工清單。

每個 route 與完整性 answer 都要引用精確支持同一 target/value 的 basis，例如 `HAS_UI=false` 或 `PROBLEM_AND_OUTCOME=true`，並保存 authority、來源 provenance、recorded_by、scope revision 及相關 dimension／flag。FACT 只能支持可觀察事實，UDEC 才能支持偏好、離線接受與風險接受，EVD 支持外部當下主張，ASM 只可支持低風險可逆推論，ADR 支持已完成取捨。不可用「存在一筆 basis」取代對題關係。

接受狀態的 UDEC 必須以 `--actor user`、`USER-*` 或 `CONV-*` 來源記錄；代理不得自行建立離線或風險接受。純 CLI 只能驗證 provenance assertion 的格式，不能密碼學證明操作者真是使用者，因此 G2 的人類 gate 還要核對原始對話／簽署事件。

## 工作流

### 0. 建立任務契約

讀 references/workflow.md 的階段 0。解碼使用者真正要達成的結果、唯一成果、禁止事項、風險與可逆性。建立專案指紋、旗標與第一個 next_action。

### 1. 新鮮度探測

讀 references/research-protocol.md。依問題領域先查官方文件、標準組織、原始研究、維護者儲存庫與套件註冊表，確認哪些舊知識可能失效。把來源、查證日期、版本、支持的主張與信心寫入狀態。

線上可查證時使用 `online_current`：ready 當日必須重新查證，active EVD、最終 SRC、`research_as_of` 與本次日期一致，`--max-age-days 0`；不得用舊快取宣稱 current。每筆 EVD 要明示 `official_source`、`primary_source` 或 `secondary_source` authority；`official_source` 還要以 `--official-domain` 鎖定 URL hostname。若網路不可用，不得宣稱「最新」；記錄阻塞與待查主張，取得使用者明確 UDEC 後才可用 `offline_accepted`。離線規格必須標 `research_as_of=not-current`、列開工前阻塞重驗 gate，且只允許 low／medium 風險；不得偽造 EVD、沿用 strict-current 或把待查入口當本次證據。

### 2. 批判式需求訪談

讀 references/discovery-protocol.md，並查詢 discovery 類知識：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/query_knowledge.py" --domain discovery --format markdown
~~~

建立完整性矩陣。只問會改變範圍、架構、風險、體驗或驗收的問題；一次一題，提供建議答案、選項差異與「若不回答」的預設。每個回答立即 checkpoint。能查證的事自行查證，不把技術研究轉嫁給使用者。

### 3. 多角色分析與方案競爭

讀 references/continuity-and-collaboration.md。十二個固定角色語意必須與 Agent OS 管線一致，不得為了章節方便改名換責：ROLE-01 意圖解碼、ROLE-02 任務架構、ROLE-03 排程與路由、ROLE-04 研究治理、ROLE-05 領域研究、ROLE-06 方案策略、ROLE-07 實作與規格整合、ROLE-08 反方紅隊、ROLE-09 系統化除錯、ROLE-10 證據驗收、ROLE-11 綜合與發布、ROLE-12 記憶與交接。依旗標啟用實際工作；角色是內部責任視角，不是額外交付物。至少執行：

- 真意與完整性審查
- 當下證據研究
- 產品與領域建模
- 架構候選與取捨
- 測試與可驗證性設計
- 反方挑戰
- 規格整合與發布

產生至少兩個合理候選架構，按限制、風險、營運成本、可測試性、可遷移性與團隊能力比較。只在規格中保留被選方案、未選主因及會推翻決策的條件。

每個角色工作先建立 WU，再以 `verification` 記錄實際 `command`、不同角色執行的 `inspection`，或由使用者簽署的 `manual` gate；completed WU 至少有一筆直接關聯該 WU、同 scope 且 passed 的 VER。inspection reviewer 不得等於 WU owner，manual 則必須是 user authority。研究 EVD 可以是輸入，但不能替代 VER。低自由度命令順序見 references/state-cli-runbook.md。

### 4. 建立規格模型

讀下列與旗標相符的資料：

- references/architecture-and-domain.md
- references/interfaces-data-security.md
- references/quality-delivery-operations.md
- references/ui-ux-system.md，僅在 HAS_UI=true 時
- references/recurring-work.md，僅在 NEEDS_LOOP=true 或需要說明為何不適用時
- references/output-contract.md，永遠讀取

從 assets/program-spec-template.md 建立內部草稿。所有需求使用穩定 ID，並建立目標→需求→架構→資料或介面→測試→實作切片的追溯鏈。規格必須明確說明「做什麼、為什麼、在哪裡做、先後依賴、如何失敗、如何證明完成」。

### 5. 對抗式自我審查

由未主導方案選擇的審查視角執行：

1. 找出矛盾、循環依賴、隱含單點故障與不可能同時成立的需求。
2. 模擬最重要的正常路徑、邊界路徑、失敗路徑、權限錯誤、部分完成、重試、回復與升級。
3. 檢查每個外部相依、版本、標準與授權是否有本次查證證據。
4. 檢查每個驗收是否能由命令、測試、量測、畫面或人工檢查產生證據。
5. 確認實作代理無須猜測關鍵檔案、介面、資料語意、狀態轉移或完成條件。

審查發現必須回到規格修正，不可只列在「風險」章節卸責。resolved finding 的 resolution WU 與 passed VER 都必須直接關聯該 FND，affected IDs 與 finding 相交，verified change 等於 required change。Critical／High 必須修正；Medium 若保留，必須由真實使用者 UDEC 接受，並記錄控制、負責人、到期／重確認時間與重開條件。

### 6. 驗證與單檔發布

把完成草稿寫成 .spec-work/release/PROGRAM_SPEC.md，並確保 release 目錄沒有其他公開候選檔。`online_current` 執行：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/validate_spec.py" ".spec-work/release/PROGRAM_SPEC.md" --public-dir ".spec-work/release" --strict-current --json
~~~

`offline_accepted` 不得加 `--strict-current`：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/validate_spec.py" ".spec-work/release/PROGRAM_SPEC.md" --public-dir ".spec-work/release" --json
~~~

再以人工 gate 檢查 references/output-contract.md。任何 error、關鍵 warning、未解 placeholder、失聯 ID 或缺少來源都要修正並重跑。不要自行複製或重寫驗證後的檔案；由狀態工具讀取同一份 staged bytes、再驗證 release 目錄、以原子替換發布到專案根目錄、讀回比對 SHA-256，最後才提交 ready 狀態：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" ready --spec ".spec-work/release/PROGRAM_SPEC.md" --release-dir ".spec-work/release" --max-age-days 0
~~~

~~~sh
"$PYTHON" -B -X utf8 "$SKILL_ROOT/scripts/state_manager.py" ready --spec ".spec-work/release/PROGRAM_SPEC.md" --release-dir ".spec-work/release" --max-age-days 0
~~~

`ready` 會逐層拒絕專案根內輸出路徑的 symlink、junction、mount／reparse ancestor 與多重硬連結檔案；只讀 staged file 一次形成 immutable bytes，驗證私有 snapshot，再用 durable release journal、前一版狀態／輸出備份與同一 bytes 原子發布。狀態提交或發布後驗證失敗時會回滾；程序在中途被終止時，下次載入狀態會先依 journal 完成或復原交易。最後讀回比對 snapshot／validated／published／state／public SHA-256，並再次比對 scope fingerprint、路由旗標、WU／VER、finding、研究模式與最終檔案；通過後只回覆這一份 PROGRAM_SPEC.md。

## 內建知識庫

assets/knowledge.db 是本技能的原創 SQLite 知識庫。它包含工作流規則、訪談維度、角色責任、條件式章節、品質閘門、追溯規則、UI/UX 檢查與需在執行時複查的官方來源。

依階段查詢，不要一次把整庫載入上下文：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/query_knowledge.py" --phase research --format markdown
python -B -X utf8 "$env:SKILL_ROOT/scripts/query_knowledge.py" --search "migration rollback" --limit 12
python -B -X utf8 "$env:SKILL_ROOT/scripts/query_knowledge.py" --list-domains
~~~

資料庫結構、重建與版本策略見 references/knowledge-database.md。若資料庫缺失或結構版本不符，執行 scripts/build_knowledge_db.py 重建，再驗證 manifest。

## 降級規則

- 無子代理：用同一模型分段扮演各責任視角，每段仍寫交棒紀錄。
- 無網路：不得聲稱最新；高揮發技術決策原則上阻塞發布。
- 無既有治理文件：只做定向碼庫盤點，並在最終規格內要求實作階段建立治理骨架。
- 無排程器：持續工作建議降級為人工啟動清單，不假裝已自動化。
- 工具或來源失敗：記錄失敗、已試方法、替代來源與剩餘不確定性；不可偷偷省略。

## 完成定義

只有同時符合以下條件才算完成：

- 唯一公開檔案是 PROGRAM_SPEC.md。
- 使用者的關鍵問題均已回答或以明示、低風險假設處理。
- online_current 的技術與標準主張有本次第一手查證日期及來源；offline_accepted 則有使用者接受、not-current 揭露與開工前阻塞重驗，不冒充最新。
- 每個需求都有驗收與追溯鏈；每個實作切片都有前置、檔案範圍、測試與完成證據。
- 第 19、24 章把多代理治理落成可交換契約：ROLE-01 至 ROLE-12 依固定 Agent OS 語意完整定義；`AGENTS.md` 是唯一入口；固定外接記憶為 `docs/00_AI_CONTEXT_INDEX.md`、`docs/PROJECT_VISION.md`、`docs/INTENT_TRACE.md`、`docs/CONVERSATION_LOG.md`、`docs/HANDOFF.md`、`docs/TASKS.md`、`docs/DECISION_LOG.md`、`docs/CODE_INDEX.md`、`docs/TEST_REPORT.md`、`docs/SELF_CHECK.md`、`docs/REQUEST_LOG.md`、`docs/GOLDEN_RULES.md`、`docs/ENTROPY_LOG.md`、`docs/REQUIREMENTS.md`、`docs/ARCHITECTURE.md`、`docs/DEV_LOG.md`；每個功能使用 `docs/features/NNN-*/spec.md`、`docs/features/NNN-*/plan.md`、`docs/features/NNN-*/tasks.md`；NEEDS_LOOP=true 時另有 `docs/loops/LOOP-NNN.md`、`docs/loops/STATE-NNN.md`、`docs/loops/LOOP_PORTFOLIO.md`。brownfield 可把既有等價文件宣告為 projection，但必須逐路徑指定唯一真相來源、映射模式與同步 hash；greenfield 不可用 projection 逃避建立固定路徑。
- 第 24 章提供自足的實作順序、檔案範圍、驗證命令、失敗停止、批准與交接規則；非小修改碼前取得 `APPROVED-NNN`，並保留機械一致性檢查及 EVD／VER 分型。規格不得假設特定 CLI、代理品牌或外部協作系統存在。
- UI、資料、API、安全、維運、遷移與持續工作等條件章節均正確啟用或明確說明不適用。
- 反方審查已修正，不只記錄。
- validate_spec.py 無 error，人工發布 gate 通過；completed WU 與 finding disposition 均有直接相關的 passed VER。
- 狀態標記 ready，保留可續作的最終 checkpoint 與輸出雜湊。
