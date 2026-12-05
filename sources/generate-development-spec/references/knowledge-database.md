# 內建知識資料庫契約

## 導覽

- 檔案與真實來源；結構版本；共通資料規則；必備資料表
- 索引與查詢路由；執行時流程；Manifest
- 決定性建置；建置驗證；失敗降級
- 維護與 clean-room；自我檢查

## 使用目的

`assets/knowledge.db` 是可攜、唯讀優先的 SQLite 資料庫，保存本技能原創的工作規則、訪談維度、角色責任、輸出章節、品質閘門、追溯、介面體驗規則，以及執行時應重驗的官方來源入口。它讓技能依目前階段精準載入少量知識，不必把所有參考文件一次塞入上下文。

資料庫不是：

- 最新版本、價格、授權、法規或安全建議的權威來源。
- 原始專案文字、程式碼、模板或品牌化內容的封存。
- 使用者專案狀態、訪談答案、祕密或個人資料的儲存位置。
- 最終規格的替代品。

任何會隨時間變動的主張都只能保存「應查什麼、去哪個官方入口查、何時必須重驗」。本次實際查得的版本與結論寫入 `.spec-work`，最後以 `SRC-NNN` 進入單一規格。

## 檔案與真實來源

技能包內至少包含：

~~~text
assets/
├─ knowledge.db
└─ knowledge-manifest.json
scripts/
├─ build_knowledge_db.py
└─ query_knowledge.py
~~~

- `build_knowledge_db.py` 內或其明確列出的原創結構化資料是可審查真實來源。
- `knowledge.db` 是由真實來源決定性產生的發行產物。
- `knowledge-manifest.json` 記錄結構版本、各表筆數與資料庫 SHA-256。
- `query_knowledge.py` 是唯一建議的讀取入口；不得要求模型自行撰寫臨時 SQL 才能使用技能。
- 建置與查詢只依賴 Python 標準函式庫及其內建 SQLite 支援，確保技能可獨立運作。

若資料庫、manifest 或腳本不一致，以可讀建置來源重建，而不是手改二進位資料庫。

## 結構版本

`schema_version` 使用語意化版本：

- major：資料表或欄位契約有不相容變更，舊 reader 必須拒絕。
- minor：向後相容新增表、欄位或可忽略值。
- patch：內容、索引或驗證修正，結構不變。

reader 啟動先比較自己支援範圍與 `metadata.schema_version`。major 不相容時停止查詢、呼叫建置腳本重建並重驗 manifest；不得猜測欄位或靜默忽略。

## 共通資料規則

所有表遵守：

- 主鍵是穩定、可讀且有類型前綴的 ASCII ID；排序或文案修改不重編。
- 文字使用 UTF-8、正體中文；技術識別、URL 與正式標準名稱可保留原文。
- 多值欄位以排序固定的 JSON array 儲存；物件鍵固定排序，避免非決定性雜湊。
- boolean 以 `0`／`1` 儲存並加檢查限制。
- `priority` 為整數，數字越大越優先；相同優先度以穩定 ID 排序。
- `phase`、`domain`、`flags_json`、`tags_json` 是主要路由欄位。
- 每筆指引只表達一個可採取或可驗證的規則，避免巨型段落。
- 原創內容可說明公開標準的用途，但不複製長段原文。
- 來源專案名稱、路徑、專屬角色名、品牌化模板與原始程式碼不得進入資料庫。

`flags_json` 只使用技能定義的路由旗標，如 `HAS_UI`、`HAS_DATA`、`HAS_API`、`SENSITIVE`、`HIGH_SCALE`、`NEEDS_SCHEDULE`、`NEEDS_LOOP`、`HIGH_RISK`、`EXISTING_SYSTEM`。空陣列代表所有專案可考慮，不代表強制採用。

## 必備資料表

以下表名是 v1 reader 的固定契約，使用單數形式。

### `metadata`

鍵值型資料表，供啟動與相容檢查。

| 欄位 | 型別 | 說明 |
|---|---|---|
| key | TEXT PRIMARY KEY | 固定鍵 |
| value | TEXT NOT NULL | 字串或標準 JSON |

必要鍵：

- `schema_version`
- `knowledge_version`
- `content_language`，固定 `zh-TW`
- `generator_version`
- `source_digest`，所有可讀建置資料的 SHA-256
- `license_expression`
- `build_mode`，應為 deterministic

資料庫自己的檔案 SHA-256 不寫回此表，避免循環雜湊；它只存在外部 manifest。

### `knowledge_item`

通用原則、判斷、反模式與操作規則。專門表能精確表達的內容不要重複塞一份。

| 欄位 | 型別 | 說明 |
|---|---|---|
| id | TEXT PRIMARY KEY | 例如 `KI-ARCH-001` |
| phase | TEXT NOT NULL | intake、research、discovery、model、review、publish 等 |
| domain | TEXT NOT NULL | architecture、data、security、quality、operations 等 |
| kind | TEXT NOT NULL | principle、procedure、decision_rule、anti_pattern、fallback |
| title | TEXT NOT NULL | 短標題 |
| guidance | TEXT NOT NULL | 模型可直接採取的原創規則 |
| rationale | TEXT NOT NULL | 為何需要，避免機械套用 |
| applies_when | TEXT NOT NULL | 可判斷的啟用條件 |
| avoid | TEXT NOT NULL DEFAULT '' | 常見誤用或禁止事項 |
| flags_json | TEXT NOT NULL | JSON array |
| tags_json | TEXT NOT NULL | JSON array |
| priority | INTEGER NOT NULL | 路由後排序 |
| runtime_check | INTEGER NOT NULL | 是否必須以本次證據重驗 |

### `discovery_question`

訪談問題庫。問題是決策工具，不是一次性問卷。

| 欄位 | 型別 | 說明 |
|---|---|---|
| id | TEXT PRIMARY KEY | 例如 `DQ-DATA-001` |
| dimension | TEXT NOT NULL | outcome、users、scope、data、risk、operations 等 |
| question | TEXT NOT NULL | 一次只問一個決策 |
| why_now | TEXT NOT NULL | 會改變哪類結果 |
| recommendation | TEXT NOT NULL | 首選方向與理由 |
| options_json | TEXT NOT NULL | 2–3 個互斥選項及代價；可為空陣列 |
| safe_default | TEXT NOT NULL | 未回答時可採的低風險可逆預設；不可預設時明示 BLOCK |
| blocking_rule | TEXT NOT NULL | 何時必須等待使用者 |
| ask_when | TEXT NOT NULL | 路由條件，避免無關問題 |
| facts_to_research | TEXT NOT NULL | 詢問前應自行查證的事 |
| flags_json | TEXT NOT NULL | JSON array |
| tags_json | TEXT NOT NULL | JSON array |
| priority | INTEGER NOT NULL | 決策影響順序 |

相同執行中已回答、可由碼庫得知、可由官方來源查得，或不會改變結果的問題不得再次提出。

### `role_definition`

保存 12 個內部責任視角及其交棒契約。

| 欄位 | 型別 | 說明 |
|---|---|---|
| id | TEXT PRIMARY KEY | `ROLE-01` 至 `ROLE-12` |
| name | TEXT NOT NULL | 原創正體中文角色名 |
| purpose | TEXT NOT NULL | 唯一責任 |
| activates_when | TEXT NOT NULL | 永遠或旗標／風險條件 |
| inputs_json | TEXT NOT NULL | 必要輸入類型 |
| outputs_json | TEXT NOT NULL | 結構化產出類型 |
| prohibitions_json | TEXT NOT NULL | 不可越界事項 |
| handoff_fields_json | TEXT NOT NULL | 完成時必要交棒欄位 |
| flags_json | TEXT NOT NULL | JSON array |
| priority | INTEGER NOT NULL | 路由與顯示順序 |

角色資料不得要求保存隱藏推理；outputs 只包含結論、證據、決策、風險、ID、產物與下一步。

### `output_section`

定義單一規格的必要章節、條件內容與驗證責任。

| 欄位 | 型別 | 說明 |
|---|---|---|
| id | TEXT PRIMARY KEY | 例如 `OS-09` |
| section_order | INTEGER NOT NULL UNIQUE | 最終章節順序 |
| title | TEXT NOT NULL | 章名 |
| purpose | TEXT NOT NULL | 此章要消除哪種實作猜測 |
| required | INTEGER NOT NULL | 是否永遠保留章節 |
| activates_when | TEXT NOT NULL | 內容深度的條件 |
| required_content_json | TEXT NOT NULL | 必備子項與 ID 類型 |
| not_applicable_rule | TEXT NOT NULL | 不適用時的可驗證理由與重啟條件 |
| owner_roles_json | TEXT NOT NULL | 主責與審查角色 |
| validation_json | TEXT NOT NULL | 機械與人工 gate |
| flags_json | TEXT NOT NULL | JSON array |
| priority | INTEGER NOT NULL | 載入順序 |

所有契約章節即使不適用也保留；`not_applicable_rule` 禁止以空白或刪除掩蓋未思考。

### `quality_gate`

階段與發布閘門。每筆 gate 必須能判定 pass、fail 或 blocked。

| 欄位 | 型別 | 說明 |
|---|---|---|
| id | TEXT PRIMARY KEY | 例如 `QG-RESEARCH-001` |
| phase | TEXT NOT NULL | gate 所屬階段 |
| name | TEXT NOT NULL | 檢查名稱 |
| condition | TEXT NOT NULL | 可判斷通過條件 |
| evidence | TEXT NOT NULL | 需要的命令、文件或量測 |
| severity | TEXT NOT NULL | error、warning、advisory |
| remediation | TEXT NOT NULL | 失敗後回到哪個工作單元修正 |
| automated | INTEGER NOT NULL | 是否可機械驗證 |
| flags_json | TEXT NOT NULL | JSON array |
| tags_json | TEXT NOT NULL | JSON array |
| priority | INTEGER NOT NULL | 執行順序 |

`error` 不得以警告文字繼續發布；例外必須由外部批准契約處理，資料庫本身不授權例外。

### `research_source`

保存官方或第一手查證入口，而非保存永遠正確的版本結論。

| 欄位 | 型別 | 說明 |
|---|---|---|
| id | TEXT PRIMARY KEY | 例如 `RS-API-001` |
| domain | TEXT NOT NULL | 查證領域 |
| title | TEXT NOT NULL | 官方來源名稱 |
| publisher | TEXT NOT NULL | 標準組織、維護者或原始發布者 |
| canonical_url | TEXT NOT NULL UNIQUE | 直接 HTTPS 官方入口，不是搜尋結果 |
| claim_scope | TEXT NOT NULL | 可支持的主張範圍 |
| cannot_support | TEXT NOT NULL | 不可由此來源推論的內容 |
| volatility | TEXT NOT NULL | low、medium、high |
| refresh_rule | TEXT NOT NULL | 每次、到期或條件式重驗規則 |
| verification_steps | TEXT NOT NULL | 版本、日期、狀態、授權或支援要查什麼 |
| flags_json | TEXT NOT NULL | JSON array |
| tags_json | TEXT NOT NULL | JSON array |
| priority | INTEGER NOT NULL | 同領域的來源優先序 |
| runtime_check | INTEGER NOT NULL | 對時效主張固定為 1 |

若 URL 失效，執行時可從同一發布者官方入口尋找替代，並記錄失敗與新 URL；不能靜默改用低權威二手來源。

### `trace_rule`

定義 ID 之間應存在的雙向追溯。

| 欄位 | 型別 | 說明 |
|---|---|---|
| id | TEXT PRIMARY KEY | 例如 `TR-FR-TEST-001` |
| from_type | TEXT NOT NULL | GOAL、FR、NFR、MOD 等 |
| to_type | TEXT NOT NULL | 目標 ID 類型 |
| cardinality | TEXT NOT NULL | one_or_more、zero_or_more、exactly_one 等 |
| applies_when | TEXT NOT NULL | 條件式規則 |
| rationale | TEXT NOT NULL | 缺少此關聯會造成的風險 |
| validation | TEXT NOT NULL | validator 如何判斷 |
| severity | TEXT NOT NULL | error 或 warning |
| flags_json | TEXT NOT NULL | JSON array |
| priority | INTEGER NOT NULL | 驗證順序 |

例如核心 `FR` 必須連到至少一個 `TEST` 與 `SLICE`，架構 `MOD` 必須有需求消費者；實際關係由資料列定義，不硬編碼在 query script。

### `ui_rule`

保存原創的體驗與視覺判斷。它不保存外部元件程式碼或品牌模板。

| 欄位 | 型別 | 說明 |
|---|---|---|
| id | TEXT PRIMARY KEY | 例如 `UIR-A11Y-001` |
| category | TEXT NOT NULL | flow、layout、tokens、interaction、content、accessibility、performance 等 |
| platform | TEXT NOT NULL | web、mobile、desktop、multi、any |
| applies_when | TEXT NOT NULL | 元件、旅程、裝置或風險條件 |
| guidance | TEXT NOT NULL | 可直接轉成 UI 規格的原創規則 |
| rationale | TEXT NOT NULL | 使用者與工程理由 |
| states_json | TEXT NOT NULL | 適用的 loading、empty、error、disabled 等狀態 |
| evidence | TEXT NOT NULL | 自動或人工驗收方法 |
| standard_source_ids_json | TEXT NOT NULL | 需執行時重驗的 research_source ID；可為空 |
| flags_json | TEXT NOT NULL | 通常含 HAS_UI |
| tags_json | TEXT NOT NULL | 元件或風險標籤 |
| priority | INTEGER NOT NULL | 載入優先序 |

### `item_relation`（可選但建議）

建立跨表的顯式關係，例如訪談問題啟用某章節、研究來源支持某 gate、UI 規則需要某追溯規則。

| 欄位 | 型別 | 說明 |
|---|---|---|
| from_id | TEXT NOT NULL | 來源記錄的 namespaced ID |
| to_id | TEXT NOT NULL | 目標記錄的 namespaced ID |
| relation_type | TEXT NOT NULL | activates、supports、validates、conflicts、follows 等 |
| applies_when | TEXT NOT NULL | 條件，可為 always |
| sort_order | INTEGER NOT NULL | 穩定排序 |

複合主鍵為 `(from_id, to_id, relation_type)`。因 ID 可能來自不同表，建置腳本需自行驗證兩端存在；不要依賴單一表外鍵假裝已驗證。

## 索引與查詢路由

至少為下列查詢建立索引：

- `knowledge_item(phase, domain, priority)`
- `discovery_question(dimension, priority)`
- `quality_gate(phase, priority)`
- `research_source(domain, priority)`
- `ui_rule(category, platform, priority)`
- `output_section(section_order)`
- `item_relation(from_id)` 與 `item_relation(to_id)`（若存在）

全文搜尋可使用 FTS5，但不能成為唯一查詢方式；若目前 SQLite 不支援，`query_knowledge.py` 以大小寫不敏感的詞彙比對 title、guidance、tags 等欄位降級，並在輸出標示搜尋模式。

### 查詢順序

query script 依下列順序縮小內容：

1. 若指定表或命令，先選專門表。
2. 套用 `phase`、`domain`、`platform` 或 `dimension`。
3. 旗標為空者保留；有旗標者需全部或依命令指定方式匹配目前旗標。
4. 套用 tags 或 search 詞彙。
5. 依條件專一度、priority 降冪、ID 升冪排序。
6. 去除相同 ID 與同一語意重複，套用 limit。
7. 只輸出目前工作單元所需欄位及必要關係。

不得一次輸出整庫。若查詢無結果，回報空結果、實際 filter 與可用 domain，不可偷偷取消旗標或回傳無關資料。

### CLI 契約

~~~powershell
# 依階段載入
python -B -X utf8 "$env:SKILL_ROOT/scripts/query_knowledge.py" --phase research --format markdown

# 依領域載入
python -B -X utf8 "$env:SKILL_ROOT/scripts/query_knowledge.py" --domain discovery --format markdown

# 全文或標籤搜尋
python -B -X utf8 "$env:SKILL_ROOT/scripts/query_knowledge.py" --search "migration rollback" --limit 12

# 檢視可用路由值
python -B -X utf8 "$env:SKILL_ROOT/scripts/query_knowledge.py" --list-domains

# 機器可讀輸出供狀態工具使用
python -B -X utf8 "$env:SKILL_ROOT/scripts/query_knowledge.py" --phase review --format json
~~~

CLI 成功時 exit code 0；參數錯誤、資料庫不相容、manifest 失配或查詢失敗使用非零碼並將診斷寫到 stderr。JSON 模式維持穩定欄位，不混入人讀提示。

## 執行時使用流程

~~~text
input: stage, work_unit, routing_flags, known_decisions

1. 驗證 manifest、資料庫完整性與 schema 相容。
2. 依 stage 查詢通用 knowledge_item 與 quality_gate。
3. 依工作內容查詢一個或少數 domain 的專門表。
4. 對 runtime_check=1 的項目，只取得查證入口與問題。
5. 使用官方或第一手來源做本次研究，產生 SRC 記錄。
6. 將適用規則轉成專案專屬內容，不複製知識列文字充當規格。
7. 完成工作單元後只保存採用決策、來源 ID、證據與 gate 結果。
~~~

knowledge ID 是內部可追蹤依據，不必全部出現在最終規格；外部時效主張必須以本次 `SRC-NNN` 支持，不能只引用 `RS` 或 `KI`。

## Manifest 契約

`assets/knowledge-manifest.json` 至少包含：

~~~json
{
  "schema_version": "1.0.0",
  "knowledge_version": "1.4.1",
  "database_file": "knowledge.db",
  "database_sha256": "64 個小寫十六進位字元",
  "source_digest": "64 個小寫十六進位字元",
  "row_counts": {
    "metadata": 7,
    "knowledge_item": 0,
    "discovery_question": 0,
    "role_definition": 12,
    "output_section": 26,
    "quality_gate": 0,
    "research_source": 0,
    "trace_rule": 0,
    "ui_rule": 0,
    "item_relation": 0
  }
}
~~~

上例數字只是結構示意，實際由建置腳本計算，不得手填。`row_counts` 必須逐一列出實際存在的每個必備表；可選表若建立也必須列出。manifest 使用 UTF-8、排序固定的 key 與結尾換行。

資料庫 SHA-256 在資料庫關閉並完成建置後計算。reader 在每次首次查詢驗證；同一程序後續可按檔案大小與修改時間快取結果，但檔案改變即重驗。

## 決定性建置

建置腳本需：

1. 在暫存路徑建立全新資料庫，不在舊檔上增量修改。
2. 固定 schema、PRAGMA、資料插入與索引建立順序。
3. 對所有資料按 table、priority／order、ID 做穩定排序。
4. 驗證 JSON 欄位可解析且 array 內容已排序、去重。
5. 執行欄位限制、唯一性、URL、ID、關係與 clean-room 掃描。
6. 執行 `foreign_key_check`（若有外鍵）與 `integrity_check`。
7. 關閉連線，計算資料庫與建置來源 SHA-256。
8. 寫暫存 manifest，再以原子替換發布資料庫與 manifest。
9. 立即以 reader 做 smoke query，確認主要路由有結果。

不要在資料庫內寫入本次建置時間、隨機 ID、絕對路徑或平台差異值，否則相同來源無法得到相同雜湊。若 manifest 需要發布時間，可由發行流程另記，不參與內容判定。

## 建置驗證

建置或發行前至少檢查：

- 必備表、欄位、索引與 metadata 齊全。
- schema_version 與 reader 支援範圍一致。
- 每個表的實際筆數等於 manifest。
- 資料庫 SHA-256 與 manifest 完全一致。
- ID 格式正確、跨表不衝突、關係兩端存在。
- phase、domain、kind、severity、platform 等列舉值合法。
- JSON 欄位可解析、去重且為預期型別。
- canonical URL 使用 HTTPS、不是搜尋結果，且 publisher／claim_scope 不空白。
- `runtime_check=1` 的指引沒有把快照版本寫成永久事實。
- 12 個角色與單一規格所有章節均存在且順序唯一。
- 每個 error gate 有 evidence 與 remediation。
- 追溯規則沒有不可能的 cardinality 或未知 ID 類型。
- UI 規則不含外部元件程式碼、品牌模板或來源專案名稱。
- 所有內容無未替換模板標記、祕密、個資、絕對機器路徑與隱藏推理要求。
- 至少 smoke-test `--phase`、`--domain`、`--search`、`--list-domains` 與 JSON 輸出。

建置命令的預期契約：

~~~powershell
# 產生資料庫與 manifest
python -B -X utf8 "$env:SKILL_ROOT/scripts/build_knowledge_db.py"

# 僅驗證既有產物，不修改
python -B -X utf8 "$env:SKILL_ROOT/scripts/build_knowledge_db.py" --check

# 驗證能查到各主要類別
python -B -X utf8 "$env:SKILL_ROOT/scripts/query_knowledge.py" --list-domains
~~~

若實際腳本提供額外參數，預設無參數行為仍需建立標準路徑的產物，`--check` 必須保持唯讀。

## 失敗與降級

| 失敗 | 行為 |
|---|---|
| knowledge.db 不存在 | 以建置腳本重建，成功驗證後才查詢 |
| manifest 不存在或雜湊不符 | 視為產物不可信，重建；不得繞過 |
| schema major 不相容 | 停止 reader，使用相容建置腳本重建 |
| integrity 或關係檢查失敗 | 隔離損壞產物並重建，不讀取部分資料 |
| query 無結果 | 回報 filters 與可用 domain，改讀對應 reference；不回傳整庫 |
| 官方 URL 失效 | 記錄失敗，從相同官方發布者尋找入口並於下版更新 |
| 網路不可用 | 只使用非時效性原則；不得把 research_source 快照當成最新證據 |
| Python SQLite 缺少 FTS | 降級為一般索引與 LIKE 搜尋並明示模式 |

references 文件可作為資料庫不可用時的有限降級知識，但只涵蓋基礎規則；若缺少專案必要的最新研究或條件資料，規格發布仍應阻塞，而非降低標準。

## 維護與 clean-room 原則

新增或修改資料時：

1. 先寫出專案無關、可判斷、可驗證的原創規則。
2. 若規則由公開標準啟發，只保存標準名稱、官方 URL、適用主張與執行時查證步驟；不複製其長段文字或範例。
3. 外部開源專案只可作研究比較，不複製其程式、角色名、資料表、模板或品牌痕跡。
4. 對時效性內容設 `runtime_check=1` 與 refresh rule，不把目前日期硬編碼成永久真相。
5. 新增對應 gate 或 query 測試，重建並比較 manifest。
6. 由未撰寫該筆內容的人做來源名稱、重複、授權與可操作性審查。
7. 更新 knowledge_version；若 schema 改變，同步 reader、builder、本文與相容測試。

發行前進行名稱掃描與語意抽查。掃描字串零命中只是最低門檻；仍要人工確認沒有把原始資料稍作改字後搬入、沒有保留特殊分類或獨特模板結構。

## 自我檢查

- 技能是否能只靠內建腳本、資料庫、manifest 與 references 獨立運作？
- 資料庫是否只保存原創、非時效性規則與查證導航？
- 九個必備表是否存在，名稱、欄位與 reader 一致？
- 12 個角色、所有輸出章節與主要 gate 是否可被定向查詢？
- phase、domain、flags、tags、priority 是否能有效縮小內容？
- manifest 是否逐表記錄真實筆數與最終資料庫 SHA-256？
- 相同來源是否能決定性重建出相同資料庫？
- schema 不相容、雜湊不符或資料庫損壞時是否明確拒絕並重建？
- query 無結果時是否誠實回報，而非取消條件載入整庫？
- 最終規格中的版本與標準主張是否全部來自本次重驗，而非知識庫快照？
