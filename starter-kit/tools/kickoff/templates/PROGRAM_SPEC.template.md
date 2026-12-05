---
spec_schema_version: "1.1"
project_name: "{{PROJECT_NAME}}"
spec_revision: "{{SPEC_REVISION}}"
supersedes: "{{SUPERSEDES_REVISION_OR_NONE}}"
spec_status: "{{SPEC_STATUS}}"
generated_at: "{{GENERATED_AT_ISO_8601}}"
research_mode: "{{RESEARCH_MODE_ONLINE_CURRENT_OR_OFFLINE_ACCEPTED}}"
research_as_of: "{{RESEARCH_AS_OF_DATE}}"
research_acceptance_ref: "{{NONE_OR_UDEC_ID}}"
language: "{{LANGUAGE_TAG}}"
output_contract: "single_file"
implementation_mode: "{{IMPLEMENTATION_MODE}}"
existing_system: {{EXISTING_SYSTEM_BOOLEAN}}
ui_scope: "{{UI_SCOPE}}"
interaction_modes: "{{INTERACTION_MODES}}"
has_data: {{HAS_DATA_BOOLEAN}}
has_api: {{HAS_API_BOOLEAN}}
sensitive: {{SENSITIVE_BOOLEAN}}
high_scale: {{HIGH_SCALE_BOOLEAN}}
needs_schedule: {{NEEDS_SCHEDULE_BOOLEAN}}
needs_loop: {{NEEDS_LOOP_BOOLEAN}}
risk_level: "{{RISK_LEVEL}}"
scope_fingerprint: "{{SCOPE_FINGERPRINT}}"
---

# {{PROJECT_NAME}}－完整程式規格書

<!-- TEMPLATE_CONTROL: remove before publish
1. 所有雙大括號都是草稿控制欄位，正式發布必須移除。
2. 名稱含 NUMBER 的欄位填至少三位數序號，例如 001；ID 一律為 PREFIX-NNN。
3. 範例列與 per-ID 小節是可重複區塊：每個真實實體複製一次，不可用一列塞入多個實體。
4. 條件不適用時刪除該章的範例列、圖與偽碼，改寫「不適用＋理由＋證據＋重新啟用條件」，不得虛構 ID 填滿模板。
5. Markdown 表格內的直線、換行、反引號與 HTML 必須安全跳脫；長敘述移到表後的 per-ID 詳細區塊。
6. YAML enum、Mermaid 安全 ID 與固定契約值必須符合各章規則，不能把控制欄位名稱當成輸出值。
7. interaction_modes 只用逗號分隔 canonical token：web、mobile、desktop、cli、tui、voice、embedded、keyboard、touch；不得填 terminal 或 command-line 別名。
8. ready 的 online_current 必須在驗證當日重新查證，research_as_of 與至少一筆 SRC 查證日皆為當日 YYYY-MM-DD，research_acceptance_ref=none；不得用 30 天快取宣稱 current。offline_accepted 使用 research_as_of=not-current 且 acceptance ref 必須是有效 UDEC。
-->

## 0. 文件使用契約

### 0.1 文件目的

{{DOCUMENT_PURPOSE_AND_EXPECTED_OUTCOME}}

本文件是本次實作的唯一公開規格成果。研究摘錄、訪談逐字、角色工作草稿與驗證中間檔不屬於公開交付物。若本文件與口頭指示、舊文件或實作現況衝突，依下列優先序處理：

1. {{AUTHORITY_ORDER_ITEM_1}}
2. {{AUTHORITY_ORDER_ITEM_2}}
3. {{AUTHORITY_ORDER_ITEM_3}}

發現矛盾時，實作代理不得自行選擇產品方向；應依第 19、22、24 章的停止與升級規則留下可接手紀錄。

### 0.2 適用範圍與讀者

| 讀者／代理 | 先讀章節 | 使用目的 | 必須留下的證據 |
|---|---|---|---|
| {{READER_1}} | {{READER_1_CHAPTERS}} | {{READER_1_PURPOSE}} | {{READER_1_EVIDENCE}} |
| {{READER_2}} | {{READER_2_CHAPTERS}} | {{READER_2_PURPOSE}} | {{READER_2_EVIDENCE}} |
| {{READER_3}} | {{READER_3_CHAPTERS}} | {{READER_3_PURPOSE}} | {{READER_3_EVIDENCE}} |

### 0.3 規範用語

- 必須：{{MUST_DEFINITION}}
- 應該：{{SHOULD_DEFINITION}}
- 可以：{{MAY_DEFINITION}}
- 不適用：必須同時記錄原因、證據與重新啟用條件。
- 已驗證：必須能連到命令、報告、量測、人工簽核或直接來源。

### 0.4 ID 與版本規則

本文件使用 GOAL、ACT、UC、DOM、ASM、FR、NFR、ADR、MOD、DATA、API、EVT、UI、SEC、OPS、TEST、SLICE、FLOW、ASSET、ROLE、WU、FND、QG、REQUEST、APPROVED、TASK、LOOP、RISK、SRC 前綴。除 ROLE-01 至 ROLE-12 外，序號至少三位並以 0 左補。已發布 ID 不因排序改變而重編；移除項以 tombstone 或決策紀錄保留原因。

只有責任章節的 canonical 表格第一欄或精確 `###/#### PREFIX-NNN` 詳細標題能定義 ID。若有詳細標題，該標題是 primary，摘要／追溯表只作 reference；若沒有詳細標題，必須由唯一 canonical 契約列擁有 primary。FR 與 CLI 必須有且只有一個詳細標題；UI、SEC、LOOP 的 canonical 唯一性由各自逐 ID 固定欄位表判定。

版本變更規則：{{SPEC_VERSIONING_RULES}}

### 0.5 已知限制

{{DOCUMENT_LIMITATIONS_OR_VERIFIED_NONE}}

### 0.6 分段閱讀索引與完整性

規格可能大於單一代理的舒適上下文。實作代理先讀 frontmatter、本章、第 1、18、21、24 章，再依目前 SLICE 載入所有被追溯矩陣連到的章節與 per-ID 細節；不可假裝一次讀完，也不可在未讀相依契約時實作。

| 章節 | 摘要 | 主要 ID | 何時必讀 | 章節 SHA-256／版本 |
|---|---|---|---|---|
| {{SECTION_INDEX_NUMBER_TITLE}} | {{SECTION_INDEX_DIGEST}} | {{SECTION_INDEX_IDS}} | {{SECTION_INDEX_LOAD_RULE}} | {{SECTION_INDEX_HASH_REVISION}} |

每次交棒記錄已讀章節、版本／雜湊與目前 SLICE；章節變更時使受影響的閱讀紀錄與下游工作單元失效。完成專案前需證明所有適用章節曾由負責角色在正確版本下讀取與驗證，而不是要求一次塞入同一上下文。

---

## 1. 決策摘要

### 1.1 一頁摘要

| 項目 | 已決定內容 | 理由 | 證據／關聯 |
|---|---|---|---|
| 問題 | {{SUMMARY_PROBLEM}} | {{SUMMARY_PROBLEM_REASON}} | {{SUMMARY_PROBLEM_LINKS}} |
| 解法 | {{SUMMARY_SOLUTION}} | {{SUMMARY_SOLUTION_REASON}} | {{SUMMARY_SOLUTION_LINKS}} |
| 主要使用者 | {{SUMMARY_USERS}} | {{SUMMARY_USERS_REASON}} | {{SUMMARY_USERS_LINKS}} |
| 技術方向 | {{SUMMARY_TECH}} | {{SUMMARY_TECH_REASON}} | {{SUMMARY_TECH_LINKS}} |
| 部署方向 | {{SUMMARY_DEPLOYMENT}} | {{SUMMARY_DEPLOYMENT_REASON}} | {{SUMMARY_DEPLOYMENT_LINKS}} |
| 最大風險 | {{SUMMARY_RISK}} | {{SUMMARY_RISK_REASON}} | {{SUMMARY_RISK_LINKS}} |
| 第一個切片 | {{SUMMARY_FIRST_SLICE}} | {{SUMMARY_FIRST_SLICE_REASON}} | {{SUMMARY_FIRST_SLICE_LINKS}} |

### 1.2 準備度判定

- 實作準備狀態：{{IMPLEMENTATION_READINESS}}
- 判定依據：{{IMPLEMENTATION_READINESS_EVIDENCE}}
- 剩餘非阻塞事項：{{NON_BLOCKING_OPEN_ITEMS_OR_VERIFIED_NONE}}
- 禁止在實作階段重新決定的事項：{{LOCKED_DECISIONS}}
- 可由實作代理在邊界內選擇的事項：{{DELEGATED_IMPLEMENTATION_CHOICES}}

### 1.3 關鍵決策

| ADR | 決策 | 被選方案 | 被拒方案 | 主要取捨 | 推翻條件 |
|---|---|---|---|---|---|
| ADR-{{ADR_NUMBER}} | {{ADR_TITLE}} | {{ADR_SELECTED}} | {{ADR_REJECTED}} | {{ADR_TRADEOFF}} | {{ADR_REVERSAL_TRIGGER}} |

---

## 2. 問題、目標與成功標準

### 2.1 問題陳述

{{PROBLEM_STATEMENT_WITH_CURRENT_STATE_IMPACT_AND_EVIDENCE}}

### 2.2 期望成果

{{DESIRED_OUTCOME_NOT_FEATURE_LIST}}

### 2.3 目標

| ID | 可量測成果 | 基準值 | 目標值 | 觀測窗口 | 量測來源 | 失敗處置 |
|---|---|---:|---:|---|---|---|
| GOAL-{{GOAL_NUMBER}} | {{GOAL_OUTCOME}} | {{GOAL_BASELINE}} | {{GOAL_TARGET}} | {{GOAL_WINDOW}} | {{GOAL_MEASUREMENT}} | {{GOAL_FAILURE_ACTION}} |

### 2.4 成功與失敗訊號

- 領先指標：{{LEADING_INDICATORS}}
- 落後指標：{{LAGGING_INDICATORS}}
- 護欄指標：{{GUARDRAIL_METRICS}}
- 明確失敗條件：{{EXPLICIT_FAILURE_CONDITIONS}}
- 評估日期與負責人：{{EVALUATION_DATE_AND_OWNER}}

---

## 3. 範圍、非目標、假設與限制

### 3.1 範圍內

| 項目 | 包含內容 | 邊界 | 關聯目標／情境 |
|---|---|---|---|
| {{IN_SCOPE_ITEM}} | {{IN_SCOPE_CONTENT}} | {{IN_SCOPE_BOUNDARY}} | {{IN_SCOPE_LINKS}} |

### 3.2 非目標

| 非目標 | 排除理由 | 防止誤納方式 | 重新評估條件 |
|---|---|---|---|
| {{NON_GOAL}} | {{NON_GOAL_REASON}} | {{NON_GOAL_GUARD}} | {{NON_GOAL_REOPEN_TRIGGER}} |

### 3.3 假設

| ID | 假設 | 依據 | 風險 | 驗證方式 | 最晚驗證點 | 推翻後影響 |
|---|---|---|---|---|---|---|
| ASM-{{ASM_NUMBER}} | {{ASSUMPTION}} | {{ASSUMPTION_BASIS}} | {{ASSUMPTION_RISK}} | {{ASSUMPTION_TEST}} | {{ASSUMPTION_DEADLINE}} | {{ASSUMPTION_IMPACT}} |

### 3.4 限制與禁止事項

| 類別 | 限制 | 來源／決策者 | 驗證方式 | 影響 |
|---|---|---|---|---|
| {{CONSTRAINT_CATEGORY}} | {{CONSTRAINT}} | {{CONSTRAINT_SOURCE}} | {{CONSTRAINT_VERIFICATION}} | {{CONSTRAINT_IMPACT}} |

### 3.5 依賴

{{EXTERNAL_ORGANIZATIONAL_DEPENDENCIES_AND_FALLBACKS}}

---

## 4. 利害關係人、角色與核心情境

### 4.1 利害關係人

| 角色 | 利益／責任 | 決策權 | 風險承擔 | 聯繫／升級方式 |
|---|---|---|---|---|
| {{STAKEHOLDER}} | {{STAKEHOLDER_INTEREST}} | {{STAKEHOLDER_AUTHORITY}} | {{STAKEHOLDER_RISK}} | {{STAKEHOLDER_ESCALATION}} |

### 4.2 系統角色

| ID | 角色 | 能做什麼 | 不能做什麼 | 認證／信任邊界 |
|---|---|---|---|---|
| ACT-{{ACT_NUMBER}} | {{ACTOR_NAME}} | {{ACTOR_CAPABILITIES}} | {{ACTOR_PROHIBITIONS}} | {{ACTOR_TRUST_BOUNDARY}} |

### 4.3 核心情境總覽

| ID | 角色 | 觸發 | 期望結果 | 頻率／規模 | 風險 | 關聯目標 |
|---|---|---|---|---|---|---|
| UC-{{UC_NUMBER}} | {{UC_ACTOR}} | {{UC_TRIGGER}} | {{UC_OUTCOME}} | {{UC_FREQUENCY_SCALE}} | {{UC_RISK}} | {{UC_GOALS}} |

### 4.4 情境細節：UC-{{UC_DETAIL_NUMBER}} {{UC_DETAIL_TITLE}}

- 前置條件：{{UC_PRECONDITIONS}}
- 主流程：{{UC_MAIN_FLOW}}
- 替代流程：{{UC_ALTERNATIVE_FLOWS}}
- 邊界與失敗：{{UC_FAILURE_FLOWS}}
- 權限與資料影響：{{UC_AUTH_AND_DATA_IMPACT}}
- 完成後狀態：{{UC_POSTCONDITIONS}}
- 可觀察輸出：{{UC_OBSERVABLE_OUTPUT}}

---

## 5. 詞彙、領域規則與狀態模型

### 5.1 詞彙表

| 詞彙 | 精確定義 | 不代表什麼 | 同義／禁用詞 | 使用範圍 |
|---|---|---|---|---|
| {{DOMAIN_TERM}} | {{DOMAIN_DEFINITION}} | {{DOMAIN_NON_MEANING}} | {{DOMAIN_LANGUAGE_RULE}} | {{DOMAIN_SCOPE}} |

### 5.2 領域規則與不變量

| ID | 規則／不變量 | 適用狀態 | 違反結果 | 執行位置 | 驗證 |
|---|---|---|---|---|---|
| DOM-{{DOM_NUMBER}} | {{DOMAIN_RULE}} | {{DOMAIN_RULE_STATES}} | {{DOMAIN_VIOLATION}} | {{DOMAIN_ENFORCEMENT}} | {{DOMAIN_TESTS}} |

### 5.3 聚合、擁有權與一致性

{{AGGREGATES_OWNERSHIP_TRANSACTION_AND_CONSISTENCY_MODEL}}

### 5.4 關鍵狀態機

~~~mermaid
stateDiagram-v2
    state "{{INITIAL_STATE}}" as S_INITIAL
    state "{{NEXT_STATE}}" as S_NEXT
    state "{{ERROR_STATE}}" as S_ERROR
    state "{{RECOVERY_STATE}}" as S_RECOVERY
    [*] --> S_INITIAL
    S_INITIAL --> S_NEXT : {{TRANSITION_TRIGGER_AND_GUARD}}
    S_NEXT --> S_ERROR : {{FAILURE_TRIGGER}}
    S_ERROR --> S_RECOVERY : {{RECOVERY_TRIGGER}}
    S_RECOVERY --> [*] : {{TERMINAL_CONDITION}}
~~~

| 目前狀態 | 事件 | 守衛條件 | 下一狀態 | 副作用 | 重試／補償 | 權限 |
|---|---|---|---|---|---|---|
| {{STATE_FROM}} | {{STATE_EVENT}} | {{STATE_GUARD}} | {{STATE_TO}} | {{STATE_SIDE_EFFECT}} | {{STATE_RECOVERY}} | {{STATE_PERMISSION}} |

---

## 6. 功能需求與驗收範例

### 6.1 功能需求總覽

| ID | 功能 | 使用者價值 | 優先級 | 關聯 GOAL／UC／DOM | 驗收狀態 |
|---|---|---|---|---|---|
| FR-{{FR_NUMBER}} | {{FR_TITLE}} | {{FR_VALUE}} | {{FR_PRIORITY}} | {{FR_RELATIONS}} | {{FR_ACCEPTANCE_STATUS}} |

### 6.2 FR-{{FR_DETAIL_NUMBER}} {{FR_DETAIL_TITLE}}

- 描述：{{FR_DESCRIPTION}}
- 價值：{{FR_USER_VALUE}}
- 前置條件：{{FR_PRECONDITIONS}}
- 觸發：{{FR_TRIGGER}}
- 主流程：
  1. {{FR_MAIN_STEP_1}}
  2. {{FR_MAIN_STEP_2}}
  3. {{FR_MAIN_STEP_3}}
- 替代流程：{{FR_ALTERNATIVE_FLOWS}}
- 邊界條件：{{FR_BOUNDARIES}}
- 失敗語意：{{FR_FAILURE_SEMANTICS}}
- 權限：{{FR_PERMISSIONS}}
- 資料讀寫：{{FR_DATA_EFFECTS}}
- 可觀察輸出：{{FR_OBSERVABLE_RESULT}}
- 關聯：GOAL {{FR_GOALS}}；DOM {{FR_DOMAINS}}；MOD {{FR_MODULES}}；DATA/API/EVT {{FR_CONTRACTS}}；TEST {{FR_TESTS}}；SLICE {{FR_SLICES}}

驗收範例：

~~~gherkin
Feature: {{FR_FEATURE_NAME}}

  Scenario: {{FR_SCENARIO_NAME}}
    Given {{FR_GIVEN}}
    And {{FR_ADDITIONAL_GIVEN}}
    When {{FR_WHEN}}
    Then {{FR_THEN}}
    And {{FR_ADDITIONAL_THEN}}
~~~

### 6.3 跨需求行為

{{CROSS_CUTTING_FUNCTIONAL_BEHAVIOR_SUCH_AS_IDEMPOTENCY_SEARCH_EXPORT_NOTIFICATIONS}}

---

## 7. 非功能需求與服務目標

### 7.1 品質屬性優先序

| 品質屬性 | 優先序 | 理由 | 犧牲上限 | 決策關聯 |
|---|---|---|---|---|
| {{QUALITY_ATTRIBUTE}} | {{QUALITY_PRIORITY}} | {{QUALITY_REASON}} | {{QUALITY_TRADEOFF_LIMIT}} | {{QUALITY_ADRS}} |

### 7.2 可量測 NFR

| NFR ID | 指標 | 數值門檻 | 負載／環境 | 百分位／窗口 | 容量／成長 | 降級／停止 | 量測／證據 | TEST |
|---|---|---|---|---|---|---|---|---|
| NFR-{{NFR_NUMBER}} | {{NFR_METRIC}} | {{NFR_NUMERIC_THRESHOLD_WITH_UNIT}} | {{NFR_LOAD_ENVIRONMENT_DATASET}} | {{NFR_PERCENTILE_WINDOW}} | {{NFR_CAPACITY_GROWTH_MODEL}} | {{NFR_DEGRADATION_STOP}} | {{NFR_MEASUREMENT_EVIDENCE}} | {{NFR_TEST_IDS}} |

### 7.3 容量模型

- 使用者／租戶：{{CAPACITY_USERS_TENANTS}}
- 讀寫模式：{{CAPACITY_READ_WRITE_PATTERN}}
- 峰值與成長：{{CAPACITY_PEAK_AND_GROWTH}}
- 資料量與保留：{{CAPACITY_DATA_RETENTION}}
- 成本上限：{{CAPACITY_COST_CEILING}}
- 主要瓶頸及驗證：{{CAPACITY_BOTTLENECK_TEST}}

### 7.4 服務目標與錯誤預算

{{SLO_SLI_ERROR_BUDGET_OR_NOT_APPLICABLE_WITH_REASON_AND_TRIGGER}}

---

## 8. 研究快照與技術選型

### 8.1 查證範圍

- 查證日期：{{RESEARCH_DATE}}
- 高揮發主張：{{VOLATILE_CLAIMS}}
- 使用的第一手來源類型：{{PRIMARY_SOURCE_TYPES}}
- 無法查證的限制：{{RESEARCH_LIMITATIONS_OR_VERIFIED_NONE}}
- 必須在實作前重驗的項目：{{PRE_IMPLEMENTATION_RECHECKS}}

### 8.2 候選比較

| 評估面向 | 權重／重要性 | 候選 A | 候選 B | 候選 C／低複雜度基準 | 證據 |
|---|---|---|---|---|---|
| 需求符合度 | {{WEIGHT_FIT}} | {{A_FIT}} | {{B_FIT}} | {{C_FIT}} | {{FIT_SOURCES}} |
| 開發與營運成本 | {{WEIGHT_COST}} | {{A_COST}} | {{B_COST}} | {{C_COST}} | {{COST_SOURCES}} |
| 安全與供應鏈 | {{WEIGHT_SECURITY}} | {{A_SECURITY}} | {{B_SECURITY}} | {{C_SECURITY}} | {{SECURITY_SOURCES}} |
| 可測試與可觀測 | {{WEIGHT_TESTABILITY}} | {{A_TESTABILITY}} | {{B_TESTABILITY}} | {{C_TESTABILITY}} | {{TESTABILITY_SOURCES}} |
| 維護、授權與退出 | {{WEIGHT_EXIT}} | {{A_EXIT}} | {{B_EXIT}} | {{C_EXIT}} | {{EXIT_SOURCES}} |

### 8.3 選型結論

| 領域 | 選擇 | 精確版本／政策 | 選擇理由 | 未選理由 | 推翻條件 | 關聯 SRC／ADR |
|---|---|---|---|---|---|---|
| {{TECH_DOMAIN}} | {{TECH_SELECTION}} | {{TECH_VERSION_POLICY}} | {{TECH_REASON}} | {{TECH_REJECTION_REASON}} | {{TECH_REVERSAL}} | {{TECH_EVIDENCE}} |

### 8.4 相容矩陣

{{RUNTIME_BROWSER_PLATFORM_PROTOCOL_AND_DATA_COMPATIBILITY_MATRIX}}

### 8.5 既有系統遷移契約（existing_system=true 時必填）

| ADR ID | 現況基線 | 消費者／依賴 | 相容策略 | 遷移／切換 | 回復／回滾 | NFR | TEST |
|---|---|---|---|---|---|---|---|
| ADR-{{EXISTING_ADR_NUMBER}} | {{CURRENT_SYSTEM_BASELINE}} | {{EXISTING_CONSUMERS_DEPENDENCIES}} | {{COMPATIBILITY_STRATEGY}} | {{MIGRATION_CUTOVER_STAGES}} | {{RECOVERY_ROLLBACK}} | {{EXISTING_NFR_IDS}} | {{EXISTING_TEST_IDS}} |

---

## 9. 系統上下文與架構

### 9.1 架構原則

| 原則 | 目的 | 具體約束 | 例外批准方式 |
|---|---|---|---|
| {{ARCH_PRINCIPLE}} | {{ARCH_PRINCIPLE_PURPOSE}} | {{ARCH_PRINCIPLE_CONSTRAINT}} | {{ARCH_PRINCIPLE_EXCEPTION}} |

### 9.2 系統上下文圖

~~~mermaid
flowchart LR
    U["{{PRIMARY_ACTOR}}"] -->|"{{USER_PROTOCOL_OR_ACTION}}"| S["{{SYSTEM_NAME}}"]
    S -->|"{{OUTBOUND_PROTOCOL_AND_DATA}}"| X["{{EXTERNAL_SYSTEM}}"]
    X -->|"{{RETURN_DATA_OR_EVENT}}"| S
~~~

圖解與邊界：{{CONTEXT_DIAGRAM_EXPLANATION_AND_IDS}}

### 9.3 容器／執行單元圖

~~~mermaid
flowchart TB
    C1["{{CONTAINER_1_NAME}}<br/>{{CONTAINER_1_RESPONSIBILITY}}"]
    C2["{{CONTAINER_2_NAME}}<br/>{{CONTAINER_2_RESPONSIBILITY}}"]
    D1[("{{DATA_STORE_NAME}}")]
    C1 -->|"{{C1_C2_CONTRACT}}"| C2
    C2 -->|"{{C2_DATA_CONTRACT}}"| D1
~~~

### 9.4 關鍵資料流

~~~mermaid
sequenceDiagram
    participant A as {{SEQUENCE_ACTOR}}
    participant B as {{SEQUENCE_ENTRY}}
    participant C as {{SEQUENCE_SERVICE}}
    participant D as {{SEQUENCE_STORE_OR_EXTERNAL}}
    A->>B: {{SEQUENCE_REQUEST}}
    B->>C: {{SEQUENCE_VALIDATED_COMMAND}}
    C->>D: {{SEQUENCE_IO}}
    D-->>C: {{SEQUENCE_RESULT}}
    C-->>B: {{SEQUENCE_DOMAIN_RESULT}}
    B-->>A: {{SEQUENCE_RESPONSE}}
~~~

失敗、逾時、重試與補償：{{SEQUENCE_FAILURE_BEHAVIOR}}

### 9.5 部署拓撲

{{DEPLOYMENT_TOPOLOGY_DIAGRAM_AND_EXPLANATION}}

---

## 10. 模組、邊界與目錄藍圖

### 10.1 模組清單

| ID | 責任 | 公開契約 | 可依賴 | 禁止依賴 | 擁有資料 | 擁有角色 |
|---|---|---|---|---|---|---|
| MOD-{{MOD_NUMBER}} | {{MOD_RESPONSIBILITY}} | {{MOD_PUBLIC_CONTRACT}} | {{MOD_ALLOWED_DEPS}} | {{MOD_PROHIBITED_DEPS}} | {{MOD_DATA_OWNERSHIP}} | {{MOD_OWNER_ROLE}} |

### 10.2 目錄藍圖

~~~text
{{REPOSITORY_ROOT}}/
├── {{DIRECTORY_A}}/          # {{DIRECTORY_A_RESPONSIBILITY}}
│   ├── {{FILE_A1}}           # {{FILE_A1_PUBLIC_CONTRACT}}
│   └── {{SUBDIRECTORY_A2}}/  # {{SUBDIRECTORY_A2_BOUNDARY}}
├── {{DIRECTORY_B}}/          # {{DIRECTORY_B_RESPONSIBILITY}}
├── {{TEST_DIRECTORY}}/       # {{TEST_DIRECTORY_STRATEGY}}
├── {{DOCS_DIRECTORY}}/       # {{GOVERNANCE_DOCUMENTS}}
└── {{BUILD_FILE}}            # {{BUILD_FILE_RESPONSIBILITY}}
~~~

### 10.3 重要檔案／目錄解釋

| 路徑 | responsibility | public contract | allowed dependencies | prohibited dependencies | owner role | tests | generated_or_handwritten |
|---|---|---|---|---|---|---|---|
| {{IMPORTANT_PATH}} | {{PATH_RESPONSIBILITY}} | {{PATH_CONTRACT}} | {{PATH_ALLOWED_DEPS}} | {{PATH_PROHIBITED_DEPS}} | {{PATH_OWNER}} | {{PATH_TESTS}} | {{PATH_ORIGIN}} |

### 10.4 程式流程與不變量

流程名稱：{{ALGORITHM_OR_WORKFLOW_NAME}}

輸入：{{FLOW_INPUTS}}

輸出：{{FLOW_OUTPUTS}}

不變量：{{FLOW_INVARIANTS}}

~~~text
PROCEDURE {{PROCEDURE_NAME}}({{PROCEDURE_PARAMETERS}})
  VALIDATE {{VALIDATION_RULES}}
  AUTHORIZE {{AUTHORIZATION_RULES}}
  LOAD {{REQUIRED_STATE}}
  IF {{BRANCH_CONDITION}} THEN
    APPLY {{DOMAIN_TRANSITION}}
  ELSE
    RETURN {{STABLE_ERROR_CONTRACT}}
  END IF
  PERSIST {{ATOMIC_OR_EVENTUAL_WRITE_RULE}}
  EMIT {{OBSERVABLE_RESULT_OR_EVENT}}
  RETURN {{PUBLIC_RESULT}}
END PROCEDURE
~~~

- 為何採用此流程：{{FLOW_RATIONALE}}
- 時間／空間限制：{{FLOW_COMPLEXITY_AND_LIMITS}}
- 併發與冪等：{{FLOW_CONCURRENCY_IDEMPOTENCY}}
- 錯誤與補償：{{FLOW_ERROR_COMPENSATION}}
- 測試向量：{{FLOW_TEST_VECTORS}}

### 10.5 依賴方向檢查

{{DEPENDENCY_RULES_AND_AUTOMATED_ENFORCEMENT}}

---

## 11. 資料設計、遷移與生命週期

### 11.1 資料分類與擁有權

| ID | 資料物件 | 擁有模組 | 敏感度 | 真實來源 | 保留／刪除 | 關聯 DOM |
|---|---|---|---|---|---|---|
| DATA-{{DATA_NUMBER}} | {{DATA_OBJECT}} | {{DATA_OWNER_MODULE}} | {{DATA_CLASSIFICATION}} | {{DATA_SOURCE_OF_TRUTH}} | {{DATA_LIFECYCLE}} | {{DATA_DOMAIN_RULES}} |

### 11.2 邏輯模型

~~~mermaid
erDiagram
    {{ENTITY_A}} ||--o{ {{ENTITY_B}} : "{{RELATIONSHIP}}"
    {{ENTITY_A}} {
        {{TYPE_A1}} {{FIELD_A1}} "{{FIELD_A1_RULE}}"
        {{TYPE_A2}} {{FIELD_A2}} "{{FIELD_A2_RULE}}"
    }
    {{ENTITY_B}} {
        {{TYPE_B1}} {{FIELD_B1}} "{{FIELD_B1_RULE}}"
    }
~~~

### 11.3 實體／欄位契約

| 實體.欄位 | 型別 | 必填／預設 | 驗證 | 索引／唯一性 | 加密／遮蔽 | 變更政策 |
|---|---|---|---|---|---|---|
| {{ENTITY_FIELD}} | {{FIELD_TYPE}} | {{FIELD_REQUIRED_DEFAULT}} | {{FIELD_VALIDATION}} | {{FIELD_INDEX}} | {{FIELD_PROTECTION}} | {{FIELD_EVOLUTION}} |

### 11.4 一致性、併發與交易

{{TRANSACTION_BOUNDARIES_ISOLATION_CONFLICT_AND_CONSISTENCY_MODEL}}

### 11.5 遷移

| 階段 | 變更 | 相容策略 | 驗證 | 回滾／前滾 | 資料備份 |
|---|---|---|---|---|---|
| {{MIGRATION_STAGE}} | {{MIGRATION_CHANGE}} | {{MIGRATION_COMPATIBILITY}} | {{MIGRATION_VERIFICATION}} | {{MIGRATION_RECOVERY}} | {{MIGRATION_BACKUP}} |

### 11.6 生命週期

{{DATA_COLLECTION_PURPOSE_RETENTION_EXPORT_DELETION_LEGAL_HOLD_AND_DESTRUCTION}}

---

## 12. 介面、API、事件與錯誤契約

### 12.1 同步介面

| ID | 方法／操作 | 路徑／名稱 | 呼叫者 | 權限 | 請求 | 成功 | 錯誤 | 冪等／版本 |
|---|---|---|---|---|---|---|---|---|
| API-{{API_NUMBER}} | {{API_METHOD}} | {{API_PATH}} | {{API_CALLER}} | {{API_AUTH}} | {{API_REQUEST_SCHEMA}} | {{API_SUCCESS_SCHEMA}} | {{API_ERRORS}} | {{API_IDEMPOTENCY_VERSION}} |

API-{{API_DETAIL_NUMBER}} 詳細契約：

- 前置與速率限制：{{API_PRECONDITIONS_RATE_LIMIT}}
- 驗證與正規化：{{API_VALIDATION_NORMALIZATION}}
- 授權與資源存在性洩漏防護：{{API_AUTHORIZATION_DISCLOSURE}}
- 分頁、排序與篩選：{{API_COLLECTION_BEHAVIOR}}
- 快取與條件請求：{{API_CACHE_CONDITIONS}}
- 逾時、重試與冪等鍵：{{API_TIMEOUT_RETRY_IDEMPOTENCY}}
- 相容與棄用：{{API_COMPATIBILITY_DEPRECATION}}

### 12.2 非同步事件

| ID | 事件 | 生產者 | 消費者 | schema／版本 | 交付語意 | 順序／去重 | 失敗處理 |
|---|---|---|---|---|---|---|---|
| EVT-{{EVT_NUMBER}} | {{EVENT_NAME}} | {{EVENT_PRODUCER}} | {{EVENT_CONSUMERS}} | {{EVENT_SCHEMA_VERSION}} | {{EVENT_DELIVERY}} | {{EVENT_ORDER_DEDUP}} | {{EVENT_FAILURE}} |

### 12.3 錯誤模型

| 錯誤碼／型別 | 條件 | 對外訊息 | 可重試 | 程式處置 | 觀測欄位 | 隱私規則 |
|---|---|---|---|---|---|---|
| {{ERROR_CODE}} | {{ERROR_CONDITION}} | {{ERROR_PUBLIC_MESSAGE}} | {{ERROR_RETRYABILITY}} | {{ERROR_CLIENT_ACTION}} | {{ERROR_OBSERVABILITY}} | {{ERROR_PRIVACY}} |

### 12.4 契約產物

{{MACHINE_READABLE_CONTRACT_FILES_VALIDATION_COMMANDS_AND_DRIFT_PREVENTION}}

### 12.5 CLI 與檔案輸出契約

若 interaction_modes 含 canonical token `cli`，每個 CLI 都要各自複製下列完整區塊；HAS_API=false 不代表 CLI 契約不適用。欄名是 validator schema，不可改成近義詞或把多欄合併。

#### CLI-{{CLI_NUMBER}} {{CLI_TITLE}}

| 欄位 | 契約 |
|---|---|
| command | {{CLI_COMMAND}} |
| subcommands | {{CLI_SUBCOMMANDS}} |
| arguments | {{CLI_POSITIONAL_ARGUMENTS}} |
| options | {{CLI_OPTIONS_DEFAULTS_CONFLICTS}} |
| config_precedence | {{CLI_CONFIG_PRECEDENCE}} |
| stdout | {{CLI_STDOUT_CONTRACT}} |
| stderr | {{CLI_STDERR_CONTRACT}} |
| exit_codes | {{CLI_EXIT_CODE_MAP}} |
| cancellation_signals | {{CLI_SIGNAL_CANCELLATION}} |
| partial_results | {{CLI_PARTIAL_RESULT_SEMANTICS}} |
| machine_schema | {{CLI_MACHINE_OUTPUT_SCHEMA}} |
| schema_version | {{CLI_SCHEMA_VERSION_COMPATIBILITY}} |
| deterministic_order | {{CLI_DETERMINISTIC_ORDER}} |
| atomic_output | {{CLI_ATOMIC_WRITE_POLICY}} |
| existing_output_cleanup | {{CLI_EXISTING_OUTPUT_AND_FAILURE_CLEANUP}} |
| path | {{CLI_PATH_NORMALIZATION_BOUNDARY}} |
| encoding | {{CLI_ENCODING_UNICODE}} |
| symlink_junction_boundary | {{CLI_SYMLINK_JUNCTION_ANCESTOR_POLICY}} |
| case_reserved_long_paths | {{CLI_CASE_RESERVED_LONG_PATH_POLICY}} |
| offline | {{CLI_OFFLINE_AND_TELEMETRY_POLICY}} |
| tty_pipe_color | {{CLI_TTY_PIPE_COLOR_PROGRESS}} |
| windows | {{CLI_WINDOWS_FIXTURES}} |
| macos | {{CLI_MACOS_FIXTURES}} |
| linux | {{CLI_LINUX_FIXTURES}} |
| nfr | {{CLI_NFR_IDS}} |
| tests | {{CLI_TEST_IDS}} |

---

## 13. 使用者體驗與視覺系統

### 13.1 適用範圍與情境路由

- UI 範圍：{{UI_SCOPE_DETAILS}}
- 核心裝置／環境：{{UI_DEVICE_ENVIRONMENT}}
- 使用者熟練度與可及需求：{{UI_USER_CAPABILITIES}}
- 任務頻率、資訊密度與風險：{{UI_TASK_PROFILE}}
- 選擇的體驗路徑及理由：{{UI_ROUTING_DECISION}}
- 未選路徑及推翻條件：{{UI_ROUTING_REJECTIONS}}

### 13.2 體驗原則與指標

| UI ID | 類別 | 原則／成果 | 採納範圍 | 可量測門檻 | 依據／版本 | SRC | 反例 | TEST |
|---|---|---|---|---|---|---|---|---|
| UI-{{UI_PRINCIPLE_NUMBER}} | {{UI_PRINCIPLE_CATEGORY}} | {{UI_PRINCIPLE}} | {{UI_PRINCIPLE_CONTEXT}} | {{UI_PRINCIPLE_THRESHOLD}} | {{UI_PRINCIPLE_BASIS_VERSION}} | {{UI_PRINCIPLE_SOURCES}} | {{UI_PRINCIPLE_ANTI_EXAMPLE}} | {{UI_PRINCIPLE_TESTS}} |

### 13.3 資訊架構與畫面地圖

~~~mermaid
flowchart TD
    E["{{UI_ENTRY_POINT}}"] --> H["{{UI_HOME_OR_WORKSPACE}}"]
    H --> L["{{UI_LIST_OR_OVERVIEW}}"]
    L --> D["{{UI_DETAIL}}"]
    D --> A["{{UI_PRIMARY_ACTION}}"]
    A --> R["{{UI_RESULT_OR_RECEIPT}}"]
~~~

| 畫面 ID | 名稱／URL | 使用者問題 | 核心資料 | 主動作 | 權限 | 進出路徑 |
|---|---|---|---|---|---|---|
| UI-{{UI_SCREEN_NUMBER}} | {{UI_SCREEN_NAME_ROUTE}} | {{UI_SCREEN_QUESTION}} | {{UI_SCREEN_DATA}} | {{UI_SCREEN_ACTION}} | {{UI_SCREEN_PERMISSION}} | {{UI_SCREEN_NAVIGATION}} |

### 13.4 核心流程與例外

| 流程 | 進入 | 正常步驟 | 空／載入 | 驗證／權限錯誤 | 離線／外部失敗 | 部分完成／恢復 |
|---|---|---|---|---|---|---|
| UI-{{UI_FLOW_NUMBER}} | {{UI_FLOW_ENTRY}} | {{UI_FLOW_HAPPY_PATH}} | {{UI_FLOW_LOADING_EMPTY}} | {{UI_FLOW_AUTH_ERROR}} | {{UI_FLOW_OFFLINE_FAILURE}} | {{UI_FLOW_PARTIAL_RECOVERY}} |

### 13.5 畫面規格：UI-{{UI_SCREEN_DETAIL_NUMBER}} {{UI_SCREEN_DETAIL_TITLE}}

- 目的與關聯需求：{{UI_SCREEN_PURPOSE_RELATIONS}}
- 閱讀與焦點順序：{{UI_SCREEN_READING_FOCUS_ORDER}}
- 區域、內容與資料：{{UI_SCREEN_REGIONS_CONTENT_DATA}}
- 主／次／危險動作：{{UI_SCREEN_ACTION_HIERARCHY}}
- 搜尋、篩選、排序、分頁：{{UI_SCREEN_COLLECTION_CONTROLS}}
- 預設、空、載入、部分、過期、錯誤、無權限、離線、成功：{{UI_SCREEN_ALL_STATES}}
- URL、返回、重新整理與未儲存狀態：{{UI_SCREEN_NAV_STATE}}
- 窄寬、縮放、長內容、軟鍵盤與方向：{{UI_SCREEN_RESPONSIVE}}
- 鍵盤、觸控與輔助技術：{{UI_SCREEN_INPUT_ACCESSIBILITY}}
- 分析事件、隱私與成功證據：{{UI_SCREEN_ANALYTICS_EVIDENCE}}

### 13.6 內容與微文案

| 情境 | 標題／標籤 | 輔助說明 | 系統回饋／錯誤 | 下一步 | 翻譯注意 |
|---|---|---|---|---|---|
| {{CONTENT_CONTEXT}} | {{CONTENT_LABEL}} | {{CONTENT_HELP}} | {{CONTENT_FEEDBACK}} | {{CONTENT_NEXT_ACTION}} | {{CONTENT_I18N}} |

內容語氣、術語與禁止寫法：{{CONTENT_STYLE_AND_PROHIBITIONS}}

### 13.7 色彩、排版與版面

| UI ID | kind | token 名稱 | 型別 | 值／alias | 描述與模式 | owner／consumer | deprecated／replacement | 對比／回退／解析證據 |
|---|---|---|---|---|---|---|---|---|
| UI-{{UI_TOKEN_NUMBER}} | {{UI_TOKEN_KIND}} | {{UI_TOKEN_NAME}} | {{UI_TOKEN_TYPE}} | {{UI_TOKEN_VALUE_ALIAS}} | {{UI_TOKEN_DESCRIPTION_MODES}} | {{UI_TOKEN_OWNER_CONSUMERS}} | {{UI_TOKEN_DEPRECATION_REPLACEMENT}} | {{UI_TOKEN_EVIDENCE}} |

- 內容斷點與重排規則：{{RESPONSIVE_BREAKPOINT_BEHAVIOR}}
- 深色／高對比／品牌主題：{{THEME_BEHAVIOR}}
- 字型授權、回退與載入：{{FONT_LICENSE_FALLBACK_LOADING}}
- 圖示、影像與品牌資產：{{ICON_IMAGE_BRAND_RULES}}

### 13.8 元件、表單與狀態

| UI ID | 元件／模式 | 語意 | 狀態 | 鍵盤／焦點 | 資料與驗證 | 錯誤／恢復 |
|---|---|---|---|---|---|---|
| UI-{{UI_COMPONENT_NUMBER}} | {{UI_COMPONENT}} | {{UI_COMPONENT_SEMANTICS}} | {{UI_COMPONENT_STATES}} | {{UI_COMPONENT_KEYBOARD}} | {{UI_COMPONENT_VALIDATION}} | {{UI_COMPONENT_RECOVERY}} |

表單欄位契約：{{FORM_FIELD_CONTRACTS_AUTOFILL_PRIVACY_AND_SUBMISSION}}

### 13.9 動態效果

| UI ID | 觸發／意圖 | 行為 | 可中斷／終態 | 減少動態替代 | 效能與測試 |
|---|---|---|---|---|---|
| UI-{{UI_MOTION_NUMBER}} | {{UI_MOTION_TRIGGER_INTENT}} | {{UI_MOTION_BEHAVIOR}} | {{UI_MOTION_INTERRUPT}} | {{UI_MOTION_REDUCED}} | {{UI_MOTION_EVIDENCE}} |

### 13.10 圖表與複雜資料

| UI ID | 使用者問題 | 資料／更新 | 視覺編碼 | 互動 | 等價文字／表格 | 誤導防護 |
|---|---|---|---|---|---|---|
| UI-{{UI_CHART_NUMBER}} | {{UI_CHART_QUESTION}} | {{UI_CHART_DATA}} | {{UI_CHART_ENCODING}} | {{UI_CHART_INTERACTION}} | {{UI_CHART_EQUIVALENT}} | {{UI_CHART_GUARDS}} |

### 13.11 國際化與在地化

{{UI_LOCALES_FALLBACK_FORMATTING_BIDI_FONTS_PSEUDOLOCALIZATION_AND_NATIVE_REVIEW}}

### 13.12 無障礙

- 採納標準、版本、等級與範圍：{{A11Y_STANDARD_VERSION_LEVEL_SCOPE}}
- 法域／契約要求：{{A11Y_LEGAL_CONTRACT_REQUIREMENTS}}
- 平台與輔助技術矩陣：{{A11Y_PLATFORM_AT_MATRIX}}
- 原生語意、名稱、焦點與鍵盤規則：{{A11Y_SEMANTICS_FOCUS_KEYBOARD}}
- 對比、縮放、重排、目標尺寸與動態：{{A11Y_VISUAL_MOTOR_RULES}}
- 媒體、認知、認證與錯誤協助：{{A11Y_MEDIA_COGNITIVE_AUTH_ERROR}}
- 自動、人工與使用者測試：{{A11Y_TEST_MATRIX}}
- 例外與補救：{{A11Y_EXCEPTIONS_OR_VERIFIED_NONE}}

### 13.13 UI 效能預算

| UI ID（kind=performance） | 情境 | 指標 | 門檻 | 裝置／網路／資料量 | 百分位／窗口 | 證據與失敗處置 |
|---|---|---|---|---|---|---|
| UI-{{UI_PERF_NUMBER}} | {{UI_PERF_SCENARIO}} | {{UI_PERF_METRIC}} | {{UI_PERF_THRESHOLD}} | {{UI_PERF_CONTEXT}} | {{UI_PERF_WINDOW}} | {{UI_PERF_EVIDENCE_ACTION}} |

### 13.14 資產與授權

| 資產 ID | 種類／來源 | 版本／雜湊 | 授權與允許用途 | 修改／交付義務 | 隱私／安全 | 替代方案 |
|---|---|---|---|---|---|---|
| {{ASSET_ID}} | {{ASSET_TYPE_SOURCE}} | {{ASSET_VERSION_HASH}} | {{ASSET_LICENSE_USE}} | {{ASSET_OBLIGATIONS}} | {{ASSET_RISK}} | {{ASSET_EXIT}} |

### 13.15 每個 UI 的機械驗收契約

有視覺 UI 時，每個 UI-NNN 必須恰有一列；欄名不可合併。

| UI ID | 流程／資訊架構／導覽 | 設計 token | 響應式／斷點 | 鍵盤／焦點 | 對比 | 語意／aria／輔助科技 | 載入 | 空狀態 | 錯誤狀態 | 停用 | NFR | TEST |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| UI-{{UI_CONTRACT_NUMBER}} | {{UI_FLOW_IA_NAV}} | {{UI_DESIGN_TOKENS}} | {{UI_RESPONSIVE_BREAKPOINTS}} | {{UI_KEYBOARD_FOCUS}} | {{UI_CONTRAST}} | {{UI_SEMANTICS_ARIA_AT}} | {{UI_LOADING_STATE}} | {{UI_EMPTY_STATE}} | {{UI_ERROR_STATE}} | {{UI_DISABLED_STATE}} | {{UI_NFR_IDS}} | {{UI_TEST_IDS}} |

---

## 14. 安全、隱私與威脅模型

### 14.1 資產、威脅者與信任邊界

| 資產／邊界 | 價值／敏感度 | 威脅者 | 可用攻擊面 | 失陷影響 |
|---|---|---|---|---|
| {{SECURITY_ASSET}} | {{SECURITY_VALUE}} | {{THREAT_ACTOR}} | {{ATTACK_SURFACE}} | {{COMPROMISE_IMPACT}} |

### 14.2 威脅模型

~~~mermaid
flowchart LR
    T["{{UNTRUSTED_ACTOR_OR_ZONE}}"] -->|"{{UNTRUSTED_INPUT}}"| B["{{TRUST_BOUNDARY}}"]
    B -->|"{{VALIDATED_AUTHORIZED_DATA}}"| P["{{PROTECTED_PROCESS}}"]
    P -->|"{{PROTECTED_STORAGE_OR_EGRESS}}"| A["{{PROTECTED_ASSET}}"]
~~~

| 威脅／濫用情境 | SEC 關聯 | 可能性 | 影響 | 控制 | 殘餘風險 | TEST／證據 |
|---|---|---|---|---|---|---|
| {{SEC_THREAT}} | SEC-{{SEC_NUMBER}} | {{SEC_LIKELIHOOD}} | {{SEC_IMPACT}} | {{SEC_CONTROLS}} | {{SEC_RESIDUAL_RISK}} | {{SEC_TEST_EVIDENCE}} |

### 14.3 身分、驗證與授權

{{IDENTITY_SESSION_AUTHENTICATION_AUTHORIZATION_TENANCY_AND_BREAK_GLASS}}

### 14.4 隱私

{{PRIVACY_PURPOSE_MINIMIZATION_CONSENT_RIGHTS_TRANSFER_RETENTION_AND_LOGGING}}

### 14.5 秘密、加密與金鑰

{{SECRETS_ENCRYPTION_KEY_ROTATION_BACKUP_AND_REVOCATION}}

### 14.6 安全驗證基線

{{SECURITY_STANDARD_VERSION_SCOPE_REQUIREMENT_IDS_AND_RECHECK_POLICY}}

### 14.7 敏感資料逐控制契約（sensitive=true 時必填）

| SEC ID | 資料／資產分級 | 處理目的 | 威脅／濫用 | 控制 | 保留／刪除 | 授權／拒絕 | 殘餘風險 | NFR | TEST |
|---|---|---|---|---|---|---|---|---|---|
| SEC-{{SENSITIVE_CONTRACT_NUMBER}} | {{SENSITIVE_DATA_ASSET_CLASSIFICATION}} | {{SENSITIVE_PROCESSING_PURPOSE}} | {{SENSITIVE_THREAT_ABUSE}} | {{SENSITIVE_CONTROLS}} | {{SENSITIVE_RETENTION_DELETION}} | {{SENSITIVE_AUTHORIZATION_DENIAL}} | {{SENSITIVE_RESIDUAL_RISK}} | {{SENSITIVE_NFR_IDS}} | {{SENSITIVE_TEST_IDS}} |

---

## 15. 可觀測性、可靠性與營運

### 15.1 可觀測性契約

| ID | 使用情境／故障 | 訊號 | 必要欄位 | 門檻／查詢 | 隱私 | 保存 |
|---|---|---|---|---|---|---|
| OPS-{{OPS_OBS_NUMBER}} | {{OPS_SCENARIO}} | {{OPS_SIGNAL}} | {{OPS_FIELDS}} | {{OPS_THRESHOLD_QUERY}} | {{OPS_PRIVACY}} | {{OPS_RETENTION}} |

### 15.2 可靠性與故障模式

| 故障模式 | 偵測 | 使用者影響 | 自動處理 | 人工處理 | 恢復目標 | 演練 |
|---|---|---|---|---|---|---|
| {{FAILURE_MODE}} | {{FAILURE_DETECTION}} | {{FAILURE_USER_IMPACT}} | {{FAILURE_AUTOMATION}} | {{FAILURE_RUNBOOK}} | {{FAILURE_RECOVERY_TARGET}} | {{FAILURE_DRILL}} |

### 15.3 告警

{{ALERT_SYMPTOM_BASED_THRESHOLDS_ROUTING_SUPPRESSION_AND_ESCALATION}}

### 15.4 備份、還原與災難復原

{{BACKUP_RPO_RTO_RESTORE_VERIFICATION_FAILOVER_AND_RETURN}}

### 15.5 Runbook 索引

| OPS ID | 情境 | 觸發 | 診斷 | 緩解 | 恢復 | 升級 | 證據 |
|---|---|---|---|---|---|---|---|
| OPS-{{OPS_RUNBOOK_NUMBER}} | {{RUNBOOK_SCENARIO}} | {{RUNBOOK_TRIGGER}} | {{RUNBOOK_DIAGNOSIS}} | {{RUNBOOK_MITIGATION}} | {{RUNBOOK_RECOVERY}} | {{RUNBOOK_ESCALATION}} | {{RUNBOOK_EVIDENCE}} |

---

## 16. 建置、環境、部署與供應鏈

### 16.1 環境矩陣

| 環境 | 用途 | 資料政策 | 存取 | 外部依賴 | 部署方式 | 保留／清理 |
|---|---|---|---|---|---|---|
| {{ENVIRONMENT}} | {{ENV_PURPOSE}} | {{ENV_DATA_POLICY}} | {{ENV_ACCESS}} | {{ENV_DEPENDENCIES}} | {{ENV_DEPLOYMENT}} | {{ENV_RETENTION}} |

### 16.2 可重現建置

- 工具與執行環境版本：{{BUILD_TOOLCHAIN}}
- 鎖定與更新政策：{{DEPENDENCY_LOCK_UPDATE}}
- 建置命令：{{BUILD_COMMANDS}}
- 產物識別、雜湊與簽署：{{ARTIFACT_IDENTITY_SIGNING}}
- 來源到產物的追溯：{{SOURCE_TO_ARTIFACT_PROVENANCE}}

### 16.3 設定與秘密

| 設定 | 環境 | 來源 | 預設／必填 | 驗證 | 敏感度 | 輪替／回滾 |
|---|---|---|---|---|---|---|
| {{CONFIG_KEY}} | {{CONFIG_ENV}} | {{CONFIG_SOURCE}} | {{CONFIG_DEFAULT_REQUIRED}} | {{CONFIG_VALIDATION}} | {{CONFIG_SENSITIVITY}} | {{CONFIG_ROTATION_ROLLBACK}} |

### 16.4 CI/CD 階段

~~~mermaid
flowchart LR
    S["{{SOURCE_GATE}}"] --> B["{{BUILD_GATE}}"]
    B --> T["{{TEST_GATE}}"]
    T --> Q["{{SECURITY_QUALITY_GATE}}"]
    Q --> P["{{PACKAGE_PROVENANCE_GATE}}"]
    P --> D["{{DEPLOYMENT_GATE}}"]
    D --> V["{{POST_DEPLOY_VERIFICATION}}"]
    V -->|"{{FAILURE_CONDITION}}"| R["{{ROLLBACK_OR_FORWARD_FIX}}"]
~~~

### 16.5 部署、遷移與回滾

| 步驟 | 動作 | 前置 gate | 驗證 | 停止條件 | 回滾／前滾 | 負責人 |
|---|---|---|---|---|---|---|
| {{DEPLOY_STEP}} | {{DEPLOY_ACTION}} | {{DEPLOY_PRECONDITION}} | {{DEPLOY_VERIFICATION}} | {{DEPLOY_STOP}} | {{DEPLOY_RECOVERY}} | {{DEPLOY_OWNER}} |

### 16.6 供應鏈

{{SBOM_PROVENANCE_VULNERABILITY_LICENSE_PINNING_REVIEW_AND_EXCEPTION_POLICY}}

---

## 17. 測試策略與證據

### 17.1 測試原則

{{TEST_PRINCIPLES_EXTERNAL_BEHAVIOR_DETERMINISM_AND_SEAMS}}

### 17.2 測試層級

| 層級 | 驗證內容 | 不驗證內容 | 工具／環境 | 速度／隔離 | 觸發 |
|---|---|---|---|---|---|
| {{TEST_LEVEL}} | {{TEST_LEVEL_SCOPE}} | {{TEST_LEVEL_EXCLUSIONS}} | {{TEST_LEVEL_TOOLS}} | {{TEST_LEVEL_SPEED_ISOLATION}} | {{TEST_LEVEL_TRIGGER}} |

### 17.3 測試案例

| ID | 關聯需求／風險 | 前置 | 動作 | 預期 | 證據位置 | 自動／人工 | owner／cadence | 失敗處置 |
|---|---|---|---|---|---|---|---|---|
| TEST-{{TEST_NUMBER}} | {{TEST_RELATIONS}} | {{TEST_PRECONDITIONS}} | {{TEST_ACTION}} | {{TEST_EXPECTED}} | {{TEST_EVIDENCE_PATH}} | {{TEST_METHOD}} | {{TEST_OWNER_CADENCE}} | {{TEST_FAILURE_ACTION}} |

### 17.4 測試資料

{{TEST_DATA_FACTORIES_PRIVACY_EDGE_CASES_RESET_AND_RETENTION}}

### 17.5 品質 gate

外部研究證據使用 SRC／EVD；它只能支持外部主張，不能證明實作工作已完成。每次驗證另產生 `VER-NNNN`：command 保存真實命令與 exit code，inspection 由不同於 WU owner 的角色走查，manual 只由使用者簽署。VER 至少記錄 WU、直接受驗 ID／FND、執行者、方法或命令、環境、時間、passed／failed、摘要、scope revision／fingerprint，以及可選產物相對路徑與 SHA-256。完成 WU 或關閉 finding 的 VER 必須直接關聯同一 WU／FND 與相交的 affected IDs；無關的 passed VER 不得借用。

| Gate | 必要命令／走查 | 通過門檻 | 證據 | 阻擋範圍 |
|---|---|---|---|---|
| {{QUALITY_GATE}} | {{QUALITY_GATE_COMMAND}} | {{QUALITY_GATE_THRESHOLD}} | {{QUALITY_GATE_EVIDENCE}} | {{QUALITY_GATE_BLOCKING}} |

### 17.6 非自動驗證

{{MANUAL_EXPLORATORY_ACCESSIBILITY_SECURITY_USABILITY_AND_DISASTER_TESTS}}

---

## 18. 實作順序與垂直切片工單

### 18.1 依賴順序

~~~mermaid
flowchart LR
    S1["SLICE-{{SLICE_1_NUMBER}}<br/>{{SLICE_1_OUTCOME}}"] --> S2["SLICE-{{SLICE_2_NUMBER}}<br/>{{SLICE_2_OUTCOME}}"]
    S1 --> S3["SLICE-{{SLICE_3_NUMBER}}<br/>{{SLICE_3_OUTCOME}}"]
    S2 --> S4["SLICE-{{SLICE_4_NUMBER}}<br/>{{SLICE_4_OUTCOME}}"]
    S3 --> S4
~~~

第一片必須是能穿過真實架構接縫、可展示與可回復的 tracer slice：{{TRACER_SLICE_RATIONALE}}

### 18.2 SLICE-{{SLICE_DETAIL_NUMBER}} {{SLICE_DETAIL_TITLE}}

- outcome：{{SLICE_OUTCOME}}
- 關聯需求／目標／風險：{{SLICE_RELATIONS}}
- 前置與依賴：{{SLICE_PRECONDITIONS_DEPENDENCIES}}
- 不包含：{{SLICE_EXCLUSIONS}}
- 預計建立／修改檔案：{{SLICE_FILE_SCOPE}}
- migration／config／feature flag：{{SLICE_MIGRATION_CONFIG_FLAG}}

實作步驟與理由：

| 順序 | 階段 | 動作 | 理由 | 檔案邊界 | 驗證命令／證據 | 停止條件 |
|---:|---|---|---|---|---|---|
| 1 | Red | {{SLICE_RED_ACTION}} | {{SLICE_RED_REASON}} | {{SLICE_RED_FILES}} | {{SLICE_RED_EVIDENCE}} | {{SLICE_RED_STOP}} |
| 2 | Green | {{SLICE_GREEN_ACTION}} | {{SLICE_GREEN_REASON}} | {{SLICE_GREEN_FILES}} | {{SLICE_GREEN_EVIDENCE}} | {{SLICE_GREEN_STOP}} |
| 3 | Review | {{SLICE_REVIEW_ACTION}} | {{SLICE_REVIEW_REASON}} | {{SLICE_REVIEW_FILES}} | {{SLICE_REVIEW_EVIDENCE}} | {{SLICE_REVIEW_STOP}} |
| 4 | Refactor | {{SLICE_REFACTOR_ACTION}} | {{SLICE_REFACTOR_REASON}} | {{SLICE_REFACTOR_FILES}} | {{SLICE_REFACTOR_EVIDENCE}} | {{SLICE_REFACTOR_STOP}} |
| 5 | Integrate | {{SLICE_INTEGRATE_ACTION}} | {{SLICE_INTEGRATE_REASON}} | {{SLICE_INTEGRATE_FILES}} | {{SLICE_INTEGRATE_EVIDENCE}} | {{SLICE_INTEGRATE_STOP}} |

- 觀測與驗收證據：{{SLICE_OBSERVABILITY_ACCEPTANCE}}
- 失敗回復與回滾：{{SLICE_FAILURE_ROLLBACK}}
- 完成定義：{{SLICE_DEFINITION_OF_DONE}}
- 交棒內容：{{SLICE_HANDOFF}}

### 18.3 釋出節點

{{MILESTONES_DEMO_RELEASE_CRITERIA_AND_DEPENDENCIES}}

---

## 19. 多角色協作與續作協定

### 19.1 角色責任

| 角色 | 責任 | 輸入 | 產出 | 可決定 | 必須升級 | 驗證 |
|---|---|---|---|---|---|---|
| ROLE-01 | 意圖解碼者：{{ROLE_01_RESPONSIBILITY}} | {{ROLE_01_INPUTS}} | {{ROLE_01_OUTPUTS}} | {{ROLE_01_AUTHORITY}} | {{ROLE_01_ESCALATION}} | {{ROLE_01_VERIFICATION}} |
| ROLE-02 | 任務架構師：{{ROLE_02_RESPONSIBILITY}} | {{ROLE_02_INPUTS}} | {{ROLE_02_OUTPUTS}} | {{ROLE_02_AUTHORITY}} | {{ROLE_02_ESCALATION}} | {{ROLE_02_VERIFICATION}} |
| ROLE-03 | 規劃排程者：{{ROLE_03_RESPONSIBILITY}} | {{ROLE_03_INPUTS}} | {{ROLE_03_OUTPUTS}} | {{ROLE_03_AUTHORITY}} | {{ROLE_03_ESCALATION}} | {{ROLE_03_VERIFICATION}} |
| ROLE-04 | 研究總管：{{ROLE_04_RESPONSIBILITY}} | {{ROLE_04_INPUTS}} | {{ROLE_04_OUTPUTS}} | {{ROLE_04_AUTHORITY}} | {{ROLE_04_ESCALATION}} | {{ROLE_04_VERIFICATION}} |
| ROLE-05 | 領域透鏡研究員：{{ROLE_05_RESPONSIBILITY}} | {{ROLE_05_INPUTS}} | {{ROLE_05_OUTPUTS}} | {{ROLE_05_AUTHORITY}} | {{ROLE_05_ESCALATION}} | {{ROLE_05_VERIFICATION}} |
| ROLE-06 | 方案提案者：{{ROLE_06_RESPONSIBILITY}} | {{ROLE_06_INPUTS}} | {{ROLE_06_OUTPUTS}} | {{ROLE_06_AUTHORITY}} | {{ROLE_06_ESCALATION}} | {{ROLE_06_VERIFICATION}} |
| ROLE-07 | 最小變更實作者：{{ROLE_07_RESPONSIBILITY}} | {{ROLE_07_INPUTS}} | {{ROLE_07_OUTPUTS}} | {{ROLE_07_AUTHORITY}} | {{ROLE_07_ESCALATION}} | {{ROLE_07_VERIFICATION}} |
| ROLE-08 | 紅隊驗證者：{{ROLE_08_RESPONSIBILITY}} | {{ROLE_08_INPUTS}} | {{ROLE_08_OUTPUTS}} | {{ROLE_08_AUTHORITY}} | {{ROLE_08_ESCALATION}} | {{ROLE_08_VERIFICATION}} |
| ROLE-09 | 系統化除錯者：{{ROLE_09_RESPONSIBILITY}} | {{ROLE_09_INPUTS}} | {{ROLE_09_OUTPUTS}} | {{ROLE_09_AUTHORITY}} | {{ROLE_09_ESCALATION}} | {{ROLE_09_VERIFICATION}} |
| ROLE-10 | 驗收實證者：{{ROLE_10_RESPONSIBILITY}} | {{ROLE_10_INPUTS}} | {{ROLE_10_OUTPUTS}} | {{ROLE_10_AUTHORITY}} | {{ROLE_10_ESCALATION}} | {{ROLE_10_VERIFICATION}} |
| ROLE-11 | 綜合編織者：{{ROLE_11_RESPONSIBILITY}} | {{ROLE_11_INPUTS}} | {{ROLE_11_OUTPUTS}} | {{ROLE_11_AUTHORITY}} | {{ROLE_11_ESCALATION}} | {{ROLE_11_VERIFICATION}} |
| ROLE-12 | 記憶技能策展人：{{ROLE_12_RESPONSIBILITY}} | {{ROLE_12_INPUTS}} | {{ROLE_12_OUTPUTS}} | {{ROLE_12_AUTHORITY}} | {{ROLE_12_ESCALATION}} | {{ROLE_12_VERIFICATION}} |

角色依任務需要啟用，未啟用角色的責任必須明確併入另一角色，不可假裝已由不存在的代理完成。

### 19.2 專案記憶與唯一入口

實作專案需建立並維護下列相容治理骨架。固定路徑是跨工具交換介面；greenfield 使用 `editable-source` 且唯一真相來源就是自身。brownfield 可讓固定路徑成為 `read-only-projection` 指向既有唯一真相來源，但必須保存映射與 hash／CI 同步驗證，絕不可維護第二份可編輯真相。

| 固定交換路徑 | 用途／契約 | 唯一真相來源 | 映射模式 | 同步驗證／hash |
|---|---|---|---|---|
| `AGENTS.md` | 所有工具的唯一入口、閱讀順序、命令與禁止事項 | {{AGENTS_TRUTH_SOURCE}} | {{AGENTS_MAPPING_MODE}} | {{AGENTS_SYNC_HASH_CHECK}} |
| `docs/00_AI_CONTEXT_INDEX.md` | 最小接手索引與下一個安全步驟 | {{CONTEXT_INDEX_TRUTH_SOURCE}} | {{CONTEXT_INDEX_MAPPING_MODE}} | {{CONTEXT_INDEX_SYNC_HASH_CHECK}} |
| `docs/PROJECT_VISION.md` | 不可漂移的產品初衷 | {{PROJECT_VISION_TRUTH_SOURCE}} | {{PROJECT_VISION_MAPPING_MODE}} | {{PROJECT_VISION_SYNC_HASH_CHECK}} |
| `docs/INTENT_TRACE.md` | 初衷到需求、工單、程式與測試的追溯 | {{INTENT_TRACE_TRUTH_SOURCE}} | {{INTENT_TRACE_MAPPING_MODE}} | {{INTENT_TRACE_SYNC_HASH_CHECK}} |
| `docs/CONVERSATION_LOG.md` | Active Summary、最近指示與修正，不保存隱藏推理 | {{CONVERSATION_TRUTH_SOURCE}} | {{CONVERSATION_MAPPING_MODE}} | {{CONVERSATION_SYNC_HASH_CHECK}} |
| `docs/HANDOFF.md` | 精確交棒、額度／中斷狀態與下一步 | {{HANDOFF_TRUTH_SOURCE}} | {{HANDOFF_MAPPING_MODE}} | {{HANDOFF_SYNC_HASH_CHECK}} |
| `docs/TASKS.md` | 任務 DAG、owner、狀態與完成 VER | {{TASKS_TRUTH_SOURCE}} | {{TASKS_MAPPING_MODE}} | {{TASKS_SYNC_HASH_CHECK}} |
| `docs/REQUIREMENTS.md` | 需求、驗收與穩定 ID 的 canonical projection | {{REQUIREMENTS_TRUTH_SOURCE}} | {{REQUIREMENTS_MAPPING_MODE}} | {{REQUIREMENTS_SYNC_HASH_CHECK}} |
| `docs/ARCHITECTURE.md` | 架構邊界、ADR 與依賴投影 | {{ARCHITECTURE_TRUTH_SOURCE}} | {{ARCHITECTURE_MAPPING_MODE}} | {{ARCHITECTURE_SYNC_HASH_CHECK}} |
| `docs/DEV_LOG.md` | 已執行動作、結果與時間序列 | {{DEV_LOG_TRUTH_SOURCE}} | {{DEV_LOG_MAPPING_MODE}} | {{DEV_LOG_SYNC_HASH_CHECK}} |
| `docs/features/NNN-*/spec.md` | feature what／why | {{FEATURE_SPEC_TRUTH_SOURCE}} | {{FEATURE_SPEC_MAPPING_MODE}} | {{FEATURE_SPEC_SYNC_HASH_CHECK}} |
| `docs/features/NNN-*/plan.md` | feature 技術方案 | {{FEATURE_PLAN_TRUTH_SOURCE}} | {{FEATURE_PLAN_MAPPING_MODE}} | {{FEATURE_PLAN_SYNC_HASH_CHECK}} |
| `docs/features/NNN-*/tasks.md` | 可驗證垂直工單 | {{FEATURE_TASKS_TRUTH_SOURCE}} | {{FEATURE_TASKS_MAPPING_MODE}} | {{FEATURE_TASKS_SYNC_HASH_CHECK}} |
| `docs/DECISION_LOG.md` | 重要取捨、後果與推翻條件 | {{DECISION_LOG_TRUTH_SOURCE}} | {{DECISION_LOG_MAPPING_MODE}} | {{DECISION_LOG_SYNC_HASH_CHECK}} |
| `docs/CODE_INDEX.md` | 雙語碼庫地圖 | {{CODE_INDEX_TRUTH_SOURCE}} | {{CODE_INDEX_MAPPING_MODE}} | {{CODE_INDEX_SYNC_HASH_CHECK}} |
| `docs/TEST_REPORT.md` | 分離外部研究 EVD 與實際工作 VER，保存命令與結果 | {{TEST_REPORT_TRUTH_SOURCE}} | {{TEST_REPORT_MAPPING_MODE}} | {{TEST_REPORT_SYNC_HASH_CHECK}} |
| `docs/SELF_CHECK.md` | 使用者視角驗收與限制 | {{SELF_CHECK_TRUTH_SOURCE}} | {{SELF_CHECK_MAPPING_MODE}} | {{SELF_CHECK_SYNC_HASH_CHECK}} |
| `docs/REQUEST_LOG.md` | 真實使用者 `APPROVED-NNN` 批准與範圍 | {{REQUEST_LOG_TRUTH_SOURCE}} | {{REQUEST_LOG_MAPPING_MODE}} | {{REQUEST_LOG_SYNC_HASH_CHECK}} |
| `docs/GOLDEN_RULES.md` | 可機械執行的不變量 | {{GOLDEN_RULES_TRUTH_SOURCE}} | {{GOLDEN_RULES_MAPPING_MODE}} | {{GOLDEN_RULES_SYNC_HASH_CHECK}} |
| `docs/ENTROPY_LOG.md` | 有期限繞過與技術債 | {{ENTROPY_LOG_TRUTH_SOURCE}} | {{ENTROPY_LOG_MAPPING_MODE}} | {{ENTROPY_LOG_SYNC_HASH_CHECK}} |
| `docs/loops/LOOP_PORTFOLIO.md` | needs_loop=true 時的迴圈組合、自治階梯與批准狀態 | {{LOOP_PORTFOLIO_TRUTH_SOURCE}} | {{LOOP_PORTFOLIO_MAPPING_MODE}} | {{LOOP_PORTFOLIO_SYNC_HASH_CHECK}} |
| `docs/loops/LOOP-NNN.md` | needs_loop=true 時每支迴圈的行為、預算與人類 gate | {{LOOP_SPEC_TRUTH_SOURCE}} | {{LOOP_SPEC_MAPPING_MODE}} | {{LOOP_SPEC_SYNC_HASH_CHECK}} |
| `docs/loops/STATE-NNN.md` | needs_loop=true 時 cursor、checkpoint、lease 與 CAS 狀態 | {{LOOP_STATE_TRUTH_SOURCE}} | {{LOOP_STATE_MAPPING_MODE}} | {{LOOP_STATE_SYNC_HASH_CHECK}} |

最後三列只在 `needs_loop=true` 保留；否則刪除。`.spec-work` 是被 `.gitignore` 排除的續作工作區，不是秘密保管庫：禁止放入憑證、token、私鑰、未遮罩 production data 或其他不應落盤內容。

### 19.3 狀態機

{{TASK_STATUS_VALUES_TRANSITIONS_ENTRY_EXIT_AND_BLOCKED_RULES}}

### 19.4 交棒格式

- current_outcome：{{HANDOFF_CURRENT_OUTCOME}}
- completed_with_evidence：{{HANDOFF_COMPLETED_EVIDENCE}}
- active_decisions：{{HANDOFF_ACTIVE_DECISIONS}}
- changed_files：{{HANDOFF_CHANGED_FILES}}
- tests_and_results：{{HANDOFF_TEST_RESULTS}}
- risks_and_open_items：{{HANDOFF_RISKS}}
- exact_next_action：{{HANDOFF_NEXT_ACTION}}
- stop_or_approval_needed：{{HANDOFF_APPROVAL}}

### 19.5 中斷與續作

{{CHECKPOINT_FREQUENCY_SCOPE_FINGERPRINT_STALE_MARKING_AND_RESUME_SEQUENCE}}

---

## 20. 週期性工程建議

### 20.1 是否需要週期工作

- 判定：{{LOOP_NEED_DECISION}}
- 理由：{{LOOP_NEED_REASON}}
- 不適用時的重新啟用條件：{{LOOP_REENABLE_TRIGGER}}

| 判準 | 結果 | 證據 |
|---|---|---|
| 工作反覆再生 | {{LOOP_REPEATS_RESULT}} | {{LOOP_REPEATS_EVIDENCE}} |
| 單次不足以維持成果 | {{LOOP_ONE_SHOT_INSUFFICIENT_RESULT}} | {{LOOP_ONE_SHOT_EVIDENCE}} |
| 控制器跨工作階段自行執行、驗證與推進 | {{LOOP_AUTONOMOUS_CLOSURE_RESULT}} | {{LOOP_AUTONOMOUS_CLOSURE_EVIDENCE}} |

三項中至少兩項明確為 true 就令 `needs_loop=true` 並建立受治理 LOOP；少於兩項時才降級為 NEEDS_SCHEDULE、pipeline step 或人工清單。未知不是 true，必須先訪談或以保守 false 記錄證據。

若 needs_schedule=true，先列非自主工作，不得借用 loop 權限：

| ID | 類型 | 觸發／時區 | 由誰執行 | 固定步驟或通知 | 冪等／去重 | 證據 | 失敗／漏跑處理 | NFR | TEST |
|---|---|---|---|---|---|---|---|---|---|
| OPS-{{SCHEDULE_NUMBER}} | {{SCHEDULE_KIND}} | {{SCHEDULE_TRIGGER_TIMEZONE}} | {{SCHEDULE_OWNER}} | {{SCHEDULE_ACTION_OR_NOTICE}} | {{SCHEDULE_IDEMPOTENCY_DEDUP}} | {{SCHEDULE_EVIDENCE}} | {{SCHEDULE_FAILURE_CATCHUP_OVERLAP}} | {{SCHEDULE_NFR_IDS}} | {{SCHEDULE_TEST_IDS}} |

### 20.2 迴圈組合

| ID | 目的 | 非目標 | owner | 關聯 OPS／RISK | 發現來源／信任 | 觸發／cadence | 漏跑／重疊 | 前置 | 狀態／cursor／checkpoint | writer／CAS／lease | 去重／idempotency／reopen | 允許動作 | 禁止動作 | 驗證 | 預算／上限 | 人類 gate | circuit breaker | 觀測／指標 | 升級 | 停止／退役 | 降級／人工 fallback | NFR | TEST |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| LOOP-{{LOOP_NUMBER}} | {{LOOP_PURPOSE}} | {{LOOP_NON_GOALS}} | {{LOOP_OWNER}} | {{LOOP_RELATED_OPS_RISK_IDS}} | {{LOOP_DISCOVERY_SOURCE_TRUST}} | {{LOOP_TRIGGER_CADENCE_TIMEZONE}} | {{LOOP_CATCHUP_OVERLAP}} | {{LOOP_PRECONDITIONS}} | {{LOOP_STATE_CURSOR_CHECKPOINT}} | {{LOOP_WRITER_CAS_LEASE}} | {{LOOP_DEDUP_IDEMPOTENCY_REOPEN}} | {{LOOP_ALLOWED_ACTIONS}} | {{LOOP_PROHIBITED_ACTIONS}} | {{LOOP_VERIFICATION}} | {{LOOP_BUDGET_LIMIT}} | {{LOOP_HUMAN_GATE_TIMEOUT}} | {{LOOP_CIRCUIT_BREAKER}} | {{LOOP_OBSERVABILITY_METRICS}} | {{LOOP_ESCALATION}} | {{LOOP_STOP_RETIRE}} | {{LOOP_DEGRADE_MANUAL_FALLBACK}} | {{LOOP_NFR_IDS}} | {{LOOP_TEST_IDS}} |

### 20.3 狀態與去重

{{LOOP_CURSOR_CHECKPOINT_IDEMPOTENCY_DEDUP_RETRY_AND_STALE_RULES}}

### 20.4 自治階梯

| 階段 | 自治範圍 | 強制 gate | 升級證據 | 降級／停用條件 |
|---|---|---|---|---|
| {{AUTONOMY_LEVEL}} | {{AUTONOMY_SCOPE}} | {{AUTONOMY_GATES}} | {{AUTONOMY_PROMOTION_EVIDENCE}} | {{AUTONOMY_DEMOTION}} |

### 20.5 排程器或子代理不可用時

{{LOOP_MANUAL_RESTART_DIRECTORY_ISOLATION_AND_HUMAN_MERGE_FALLBACK}}

---

## 21. 追溯矩陣

### 21.1 正向追溯

| GOAL | UC | FR／NFR | DOM | MOD | DATA／API／EVT | UI／SEC／OPS | TEST | SLICE | SRC |
|---|---|---|---|---|---|---|---|---|---|
| GOAL-{{TRACE_GOAL}} | {{TRACE_UC}} | {{TRACE_REQUIREMENTS}} | {{TRACE_DOM}} | {{TRACE_MOD}} | {{TRACE_CONTRACTS}} | {{TRACE_CROSSCUTTING}} | {{TRACE_TESTS}} | {{TRACE_SLICES}} | {{TRACE_SOURCES}} |

### 21.2 反向追溯與孤兒檢查

| 項目 | 消費者／來源 | 孤兒檢查結果 | 處置 |
|---|---|---|---|
| {{TRACE_ITEM}} | {{TRACE_CONSUMER_OR_ORIGIN}} | {{TRACE_ORPHAN_RESULT}} | {{TRACE_ACTION}} |

### 21.3 覆蓋摘要

- GOAL 有 TEST 與 SLICE 的比例：{{GOAL_COVERAGE}}
- FR／NFR 有驗收與證據的比例：{{REQUIREMENT_COVERAGE}}
- SEC／UI／OPS 有測試的比例：{{CROSSCUTTING_COVERAGE}}
- 孤立測試、模組、介面或來源：{{ORPHANS_OR_VERIFIED_NONE}}

---

## 22. 風險、決策與開放項

### 22.1 風險

| ID | 風險 | 可能性 | 影響 | 早期訊號 | 預防 | 應變 | 負責人 | 狀態 |
|---|---|---|---|---|---|---|---|---|
| RISK-{{RISK_NUMBER}} | {{RISK_DESCRIPTION}} | {{RISK_LIKELIHOOD}} | {{RISK_IMPACT}} | {{RISK_SIGNAL}} | {{RISK_PREVENTION}} | {{RISK_CONTINGENCY}} | {{RISK_OWNER}} | {{RISK_STATUS}} |

### 22.2 決策紀錄

#### ADR-{{ADR_DETAIL_NUMBER}} {{ADR_DETAIL_TITLE}}

- 狀態／日期／決策者：{{ADR_STATUS_DATE_OWNER}}
- 背景與決策驅動：{{ADR_CONTEXT_DRIVERS}}
- 選項：{{ADR_OPTIONS}}
- 決定：{{ADR_DECISION}}
- 理由與證據：{{ADR_REASON_EVIDENCE}}
- 正面／負面後果：{{ADR_CONSEQUENCES}}
- 推翻條件：{{ADR_REVERSAL_CONDITION}}
- 關聯 ID：{{ADR_RELATIONS}}

### 22.3 開放項

正式發布不得保留阻塞實作的開放項。

| 項目 | 為何不阻塞 | 可接受風險 | 負責人 | 到期／決策點 | 未解決時處置 |
|---|---|---|---|---|---|
| {{OPEN_ITEM_OR_VERIFIED_NONE}} | {{OPEN_NON_BLOCKING_REASON}} | {{OPEN_ACCEPTED_RISK}} | {{OPEN_OWNER}} | {{OPEN_DEADLINE}} | {{OPEN_FALLBACK}} |

### 22.4 反方審查 findings

High/Critical 必須修正並由相關工作與驗證證據關閉。Medium 若保留，必須有真實使用者接受、控制措施、負責人、期限與重開條件。

| FND ID | 嚴重度 | 受影響 ID | 重現／理由 | 必要變更 | 修正工作／驗證 | 接受決策 | 控制／負責人／期限 | 狀態 |
|---|---|---|---|---|---|---|---|---|
| FND-{{FINDING_NUMBER}} | {{FINDING_SEVERITY}} | {{FINDING_IDS}} | {{FINDING_REASON}} | {{FINDING_CHANGE}} | {{FINDING_RESOLUTION_WORK_AND_VERIFICATION}} | {{FINDING_USER_ACCEPTANCE_OR_NONE}} | {{FINDING_CONTROLS_OWNER_EXPIRY_REOPEN}} | {{FINDING_STATUS}} |

---

## 23. 完成定義與最終驗收

### 23.1 專案完成定義

| 類別 | 通過條件 | 證據 | 批准者／自動 gate |
|---|---|---|---|
| 功能 | {{DOD_FUNCTIONAL}} | {{DOD_FUNCTIONAL_EVIDENCE}} | {{DOD_FUNCTIONAL_APPROVER}} |
| 品質 | {{DOD_QUALITY}} | {{DOD_QUALITY_EVIDENCE}} | {{DOD_QUALITY_APPROVER}} |
| 安全／隱私 | {{DOD_SECURITY}} | {{DOD_SECURITY_EVIDENCE}} | {{DOD_SECURITY_APPROVER}} |
| UX／無障礙 | {{DOD_UX}} | {{DOD_UX_EVIDENCE}} | {{DOD_UX_APPROVER}} |
| 營運／回復 | {{DOD_OPERATIONS}} | {{DOD_OPERATIONS_EVIDENCE}} | {{DOD_OPERATIONS_APPROVER}} |
| 文件／交接 | {{DOD_GOVERNANCE}} | {{DOD_GOVERNANCE_EVIDENCE}} | {{DOD_GOVERNANCE_APPROVER}} |
| 供應鏈／授權 | {{DOD_SUPPLY_CHAIN}} | {{DOD_SUPPLY_CHAIN_EVIDENCE}} | {{DOD_SUPPLY_CHAIN_APPROVER}} |

### 23.2 最終驗收流程

1. 讀取 `.spec-work/release/PROGRAM_SPEC.md` 一次，建立唯一 bytes snapshot 與 SHA-256；不再以共享路徑重讀作發布內容。
2. 將同一份 bytes 寫入專案內私有、無 symlink／junction／mount ancestor 的驗證目錄。
3. 對私有 snapshot 執行 frontmatter、26 章、逐 ID 契約、來源、追溯、單檔與人工 gate，記錄 validator 版本與 validated SHA-256。
4. 在 `.spec-work` 寫入 durable prepare journal、前一份 state 與前一公開檔備份，再以同一份 bytes 原子替換 `PROGRAM_SPEC.md`；state commit 失敗要 rollback，process-kill 後由下一次讀取 reconciliation，不得留下「有公開檔但 state 非 ready」。
5. state commit 後再讀一次公開檔，核對 snapshot、validated、published、ready state、public output 五個 SHA-256 與 file identity；不一致就回復上一 revision 並 fail-visible。
6. 確認專案根、`.spec-work`、release、staged file、驗證 artifact、輸出及其所有 ancestor 沒有 symlink、junction、reparse point、hardlink（`st_nlink > 1`）或專案內 mount；任何檢查失敗都不得提交 ready。

### 23.3 不得宣告完成的條件

{{COMPLETION_BLOCKERS}}

### 23.4 交付與保固

{{DELIVERY_ARTIFACTS_RELEASE_NOTES_SUPPORT_WARRANTY_AND_OWNERSHIP_TRANSFER}}

---

## 24. 給實作代理的完整執行指令

你是 {{IMPLEMENTATION_AGENT_ROLE}}。你的目標是依本規格建立 {{PROJECT_NAME}}，直到第 23 章所有適用 gate 有可重現證據為止。不得以「程式可啟動」取代需求、品質、安全、體驗、營運與交接驗收。

### 24.0 執行與交接原則

實作者必須核對規格 revision、scope fingerprint 與目前 SLICE，依關聯 ID 讀取必要原文，不得用失真摘要取代規格。每個工作單元保存目標、依賴、檔案範圍、實際命令、驗證結果、未解風險與下一步；能力不足、規格矛盾、權限缺失或驗證失敗時停止受影響分支並如實交接。這份規格不假設特定 CLI、代理品牌或外部協作系統。

### 24.1 開始前

1. 先依第 0.6 節建立分段閱讀與雜湊紀錄，讀取 frontmatter、第 0、1、18、21、24 章，再為第一個 SLICE 載入所有關聯章節與 ID；不要求一次塞入全部內容，但實作前不得漏讀相依契約。
2. 檢查可用工具、執行環境、網路、權限、版本控制及外部服務；缺失時記錄真實降級，不得假裝能力存在。
3. 依第 8、25 章重驗高揮發來源、版本、支援與授權；若結果推翻 ADR，停止受影響分支並提出變更紀錄。
4. 建立第 19 章的唯一入口、外接記憶、任務、決策、索引、測試、批准與交接紀錄。
5. 在寫產品程式碼前，先由本規格投影出 `docs/features/NNN-*/spec.md`、`plan.md`、`tasks.md`，執行 spec↔plan↔tasks 一致性檢查，列出未決問題並取得使用者 `APPROVED-NNN`；未批准或範圍改變時只可研究與規劃，不可實作或暗自擴張。
6. 執行基線命令及結構／一致性檢查並保存結果：{{BASELINE_COMMANDS_AND_EVIDENCE}}。檢查失敗必須指出不變量、檔案／行號與修復步驟，不得刪除或放寬檢查求綠。
7. 確認工作樹既有變更的擁有者；不得覆蓋或清除不屬於本切片的變更。

### 24.2 每個垂直切片

1. 按第 18 章依賴順序領取一個可獨立驗證的 SLICE。
2. 重述 outcome、檔案邊界、禁止事項、風險與完成證據。
3. 先建立會因缺少目標行為而失敗的 TEST，執行並保存 Red 證據。
4. 只做讓該切片通過的最小完整實作；不得私自增加需求或跨越模組邊界。
5. 執行該切片測試、契約測試及必要的整合／端到端／人工走查，保存 Green 證據。
6. 由獨立審查視角檢查規格符合、失敗路徑、安全、資料、UX、效能與可維護性。
7. 只有測試維持 Green 時才能整理結構；大範圍重構另立切片。
8. 更新介面契約、遷移、可觀測性、治理索引、追溯矩陣與交接。
9. 記錄命令、輸出摘要、變更檔、殘餘風險及下一步。

### 24.3 停止與升級

遇到以下情況，停止受影響分支而非整體假裝完成：

- 規格互相矛盾、缺少會改變產品方向的決策，或 scope fingerprint 已改變。
- 需要不可逆資料操作、真實外部發布、費用、憑證、法律接受或超出授權的動作。
- 官方查證推翻選型、授權不相容、Critical／High 安全問題或無可靠回復方式。
- 基線或既有測試失敗且原因不屬於目前切片。
- 無法產生第 17、23 章要求的證據。

升級紀錄必須包含：{{ESCALATION_RECORD_SCHEMA}}。

### 24.4 修改規格

只有 {{SPEC_CHANGE_AUTHORITY}} 可批准需求、範圍或重要 ADR 變更。變更時：

1. 保留原決策與原因。
2. 增加 revision 與變更紀錄。
3. 標示受影響 ID、來源、測試與切片為 stale。
4. 從最早受影響 gate 重跑。
5. 重新產生追溯與完成證據。

### 24.5 完成報告格式

- delivered_outcomes：{{COMPLETION_REPORT_OUTCOMES}}
- requirements_and_slices：{{COMPLETION_REPORT_TRACE}}
- changed_files：{{COMPLETION_REPORT_FILES}}
- commands_and_results：{{COMPLETION_REPORT_COMMANDS}}
- migrations_and_deployments：{{COMPLETION_REPORT_DEPLOYMENT}}
- security_privacy_accessibility：{{COMPLETION_REPORT_CROSSCUTTING}}
- evidence_locations：{{COMPLETION_REPORT_EVIDENCE}}
- residual_risks：{{COMPLETION_REPORT_RISKS}}
- rollback_and_support：{{COMPLETION_REPORT_ROLLBACK}}
- exact_next_action_or_complete：{{COMPLETION_REPORT_NEXT}}

---

## 25. 來源與查證紀錄

### 25.1 來源規則

`online_current`：每個會隨時間改變或影響重要決策的主張都必須連到本次查證的第一手來源。連結需直達官方文件、正式規格、原始研究、法規原文、供應商版本／授權頁或上游發布紀錄，不可只連搜尋結果、摘要或二手文章。

ready 發布時 `online_current` 的機械上限固定為 0 天；`generated_at` 使用含秒與時區的 RFC 3339，`research_as_of`／SRC 查證日使用 canonical `YYYY-MM-DD`。較長的研究快取只能協助發現待查入口，必須於發布當日重驗後才可進入來源登錄。

`offline_accepted`：明載「未於本次查證」、`research_as_of=not-current`、使用者接受 UDEC 及恢復網路後阻塞重驗 gate。來源列若保留，只是待查入口，查證日填 `not-current`，限制欄再次聲明未於本次查證；不得宣稱最新或目前支援。High/Critical 專案不可用此模式發布。

### 25.2 來源登錄

| ID | 標題 | 發布者 | 直接 URL | 查證日 | 版本／日期／狀態 | 支持主張 | 限制／適用範圍 | 關聯 ADR／NFR／SEC／UI |
|---|---|---|---|---|---|---|---|---|
| SRC-{{SRC_NUMBER}} | {{SRC_TITLE}} | {{SRC_PUBLISHER}} | {{SRC_DIRECT_URL}} | {{SRC_VERIFIED_DATE}} | {{SRC_VERSION_STATUS}} | {{SRC_SUPPORTED_CLAIM}} | {{SRC_LIMITATIONS}} | {{SRC_RELATIONS}} |

### 25.3 來源新鮮度與重驗

| 主張／來源 | 揮發性 | 最長允許年齡 | 下次重驗時機 | 負責角色 | 失效處置 |
|---|---|---|---|---|---|
| {{VOLATILE_SOURCE_CLAIM}} | {{SOURCE_VOLATILITY}} | {{SOURCE_MAX_AGE}} | {{SOURCE_RECHECK_TRIGGER}} | {{SOURCE_OWNER}} | {{SOURCE_STALE_ACTION}} |

### 25.4 查證限制與推論

{{SOURCE_ACCESS_LIMITATIONS_INFERENCES_AND_CONFIDENCE_OR_VERIFIED_NONE}}

### 25.5 發布檢查摘要

- 所有高揮發技術、版本、授權、法規與支援聲明已於 {{FINAL_RESEARCH_DATE}} 重驗。
- 所有來源均有直接 URL、支持主張、限制與關聯 ID：{{SOURCE_COMPLETENESS_RESULT}}。
- 無法查證內容沒有被寫成事實：{{UNVERIFIED_CLAIM_RESULT}}。
- 文件中無雙大括號、待辦標記、阻塞開放項或孤立 ID：{{FINAL_PLACEHOLDER_AND_TRACE_RESULT}}。
- 單一公開成果與 checksum：{{FINAL_OUTPUT_PATH_AND_CHECKSUM}}。
- release attempt、snapshot size/SHA-256、validator 版本、validated SHA-256、published SHA-256 與路徑 identity：{{IMMUTABLE_RELEASE_RECORD}}。
