#!/usr/bin/env python3
"""建立原創、正規化且可離線查詢的規格知識索引。"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sqlite3
import sys
import tempfile
from pathlib import Path
from typing import Any, Iterable


def configure_stdio() -> None:
    """Windows 傳統碼頁下仍固定輸出 UTF-8。"""

    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")


configure_stdio()

SCHEMA_VERSION = "1.0.0"
KNOWLEDGE_VERSION = "1.4.1"
GENERATOR_VERSION = "1.4.1"
LICENSE_EXPRESSION = "MIT"
SCRIPT_DIR = Path(__file__).resolve().parent
SKILL_ROOT = SCRIPT_DIR.parent
DEFAULT_DB = SKILL_ROOT / "assets" / "knowledge.db"
DEFAULT_MANIFEST = SKILL_ROOT / "assets" / "knowledge-manifest.json"
DATA_TABLES = (
    "knowledge_item",
    "discovery_question",
    "role_definition",
    "output_section",
    "quality_gate",
    "research_source",
    "trace_rule",
    "ui_rule",
    "item_relation",
)
ALL_TABLES = ("metadata",) + DATA_TABLES
ROUTING_FLAGS = {
    "CURRENT_RESEARCH",
    "HAS_UI",
    "HAS_DATA",
    "HAS_API",
    "SENSITIVE",
    "HIGH_SCALE",
    "NEEDS_SCHEDULE",
    "NEEDS_LOOP",
    "HIGH_RISK",
    "EXISTING_SYSTEM",
}


DOMAINS = (
    ("discovery", "需求探索", "釐清成果、邊界、限制與阻塞未知"),
    ("research", "當下研究", "查證會變動的技術、標準、版本與授權"),
    ("product", "產品成果", "把需求連到可觀察價值與成功門檻"),
    ("domain", "領域模型", "詞彙、規則、不變量與狀態轉移"),
    ("architecture", "架構", "系統邊界、模組責任與取捨"),
    ("data", "資料", "資料契約、生命週期、遷移與品質"),
    ("interface", "介面", "同步、非同步與外部整合契約"),
    ("security", "安全", "威脅、權限、祕密與濫用控制"),
    ("privacy", "隱私", "資料最小化、目的限制與主體權利"),
    ("quality", "品質屬性", "可量測的效能、可用性與可維護性"),
    ("testing", "測試", "測試接縫、證據與失敗重現"),
    ("operations", "營運", "可觀測性、故障處置、備援與復原"),
    ("delivery", "交付", "建置、環境、部署、回滾與供應鏈"),
    ("collaboration", "協作續作", "角色責任、交棒、紀錄與一致性"),
    ("ui", "介面體驗", "流程、視覺、無障礙、狀態與內容"),
    ("recurring", "持續工作", "受控重複工作的觸發、狀態與人工閘門"),
)

PHASES = (
    ("intake", 0, "任務契約"),
    ("research", 1, "新鮮度探測"),
    ("discovery", 2, "批判式訪談"),
    ("architecture", 3, "候選架構"),
    ("modeling", 4, "規格建模"),
    ("review", 5, "反方審查"),
    ("validation", 6, "驗證發布"),
)


KNOWLEDGE_TOPICS: dict[str, list[tuple[str, str, str, str, str, tuple[str, ...]]]] = {
    "discovery": [
        ("先定義改變", "先寫出使用者或組織要觀察到的改變，再討論功能清單。", "功能容易膨脹；成果能約束範圍。", "intake", "always", ("outcome", "scope")),
        ("單題決策訪談", "每輪只詢問一個會改變範圍、風險或驗收的決策，並附首選理由。", "降低回答負擔，也讓變更可逐筆追蹤。", "discovery", "blocking_gaps_exist", ("question", "decision")),
        ("可查證不轉問", "版本、授權、標準與公開相容性應自行查證，不把研究工作轉嫁給使用者。", "使用者通常不是外部事實的最佳證據。", "research", "current_research", ("evidence", "freshness")),
        ("預設必須可逆", "未回答項目只能採低風險、可逆且有驗證時點的預設。", "沉默不等於同意不可逆決策。", "discovery", "non_blocking_gap", ("assumption", "reversibility")),
        ("依據必須對題", "路由或完整性回答只能引用明載相同 support target 的事實、使用者決策、假設、架構決策或研究證據。", "只檢查 ID 存在會讓同一筆無關依據支持所有結論。", "discovery", "always", ("basis", "relevance", "provenance")),
        ("使用者授權可追溯", "涉及離線降級、風險接受或不可逆選擇的決策記錄真實 authority、確認參照與適用範圍。", "代理建立一筆名為使用者決策的資料不等於取得使用者同意。", "discovery", "high_risk", ("authority", "user_decision", "approval")),
    ],
    "research": [
        ("主張導向查證", "每次搜尋先寫出要支持或推翻的具體主張，再選來源。", "來源數量不能取代證據與主張的關係。", "research", "always", ("claim", "source")),
        ("第一手優先", "依序查標準發布者、官方文件、維護者儲存庫、註冊表與原始研究。", "轉述文章可能過期或省略限制。", "research", "external_claim", ("primary", "official")),
        ("版本與日期分離", "分別記錄嚴格 YYYY-MM-DD 查證日、RFC 3339 事件時間、文件發布日、軟體版本與適用範圍；online_current ready 當日以 max-age 0 重驗。", "單一日期或寬鬆解析無法表達證據新鮮度，也會讓舊快取冒充當下查證。", "research", "versioned_dependency", ("version", "date", "strict_current")),
        ("來源 authority 與 hostname", "每筆 EVD 明示 official_source、primary_source 或 secondary_source；official_source 必須另記至少兩個 DNS label 的 official_domain，並精確等於 HTTPS hostname，拒絕父網域捷徑、單一頂級 suffix 與 IP。", "URL 含有 official 字樣或任意 HTTPS 並不能證明發布者權威。", "research", "external_claim", ("authority", "hostname", "official")),
        ("負面證據", "除了支援理由，也記錄不相容、棄用、授權與退出成本。", "只找支持資料會放大確認偏誤。", "review", "candidate_comparison", ("counterevidence", "exit")),
        ("研究與驗收證據分離", "EVD 只證明外部主張；命令、測試、人工檢查與產物另以 VER 記錄並連到工作與受影響 ID。", "官方網頁不能證明本機工作已完成或測試已通過。", "validation", "always", ("evidence", "verification", "work_unit")),
        ("離線模式明示", "無法當次查證時使用 offline_accepted，標示 not-current、使用者接受參照與待重驗來源；不得沿用最新主張。", "把日期改成今天或偽造 EVD 會隱藏真正的不確定性。", "research", "offline", ("offline", "freshness", "acceptance")),
    ],
    "product": [
        ("成功門檻量化", "為每個目標指定指標、基準、目標值、期限與證據擁有者。", "沒有門檻就無法判斷專案是否完成。", "discovery", "always", ("goal", "metric")),
        ("非目標保護", "把看似合理但本期不做的能力列成非目標，並說明重新評估條件。", "清楚排除能防止相鄰需求侵入。", "discovery", "always", ("non_goal", "scope")),
        ("核心情境端到端", "以觸發、角色、價值、結果與失敗描述核心情境。", "端到端情境能揭露跨模組斷點。", "modeling", "always", ("use_case", "flow")),
        ("價值與成本同行", "重大能力同時估計開發、營運、遷移與退出成本。", "建置成本只是總成本的一部分。", "architecture", "candidate_comparison", ("cost", "value")),
    ],
    "domain": [
        ("統一詞彙", "同一概念只保留一個正式名稱，別名與禁用詞另列。", "名稱漂移會造成資料與介面契約分裂。", "modeling", "always", ("glossary", "naming")),
        ("不變量優先", "先寫任何狀態都不可破壞的規則，再分配到模組與資料層。", "不變量是邊界設計與測試的共同基準。", "modeling", "has_domain_rules", ("invariant", "boundary")),
        ("完整狀態轉移", "每個狀態列出進入、離開、權限、逾時、重試與終止規則。", "只畫正常路徑會遺漏卡死與越權。", "modeling", "stateful_flow", ("state", "transition")),
        ("時間語意明確", "區分事件發生時間、接收時間、有效時間與顯示時區。", "時間混用會破壞排序、稽核與重播。", "modeling", "time_sensitive", ("time", "event")),
    ],
    "architecture": [
        ("先能力後產品", "先寫需要的能力與品質，再比較能滿足它們的元件。", "先選工具容易讓需求配合工具。", "architecture", "always", ("capability", "selection")),
        ("邊界擁有資料", "模組只能透過公開契約改變其他邊界擁有的狀態。", "隱性共享資料會擴大變更半徑。", "modeling", "multi_module", ("module", "ownership")),
        ("深模組", "公開介面保持小而穩定，複雜性封裝在責任清楚的內部。", "大量薄包裝只把複雜性推給呼叫端。", "architecture", "multi_module", ("interface", "complexity")),
        ("決策推翻條件", "重要選型必須列出在何種規模、限制或證據下重新決策。", "決策需要可更新，不應變成永久教條。", "architecture", "hard_to_reverse", ("decision", "revisit")),
    ],
    "data": [
        ("生命週期全程", "對每類資料定義建立、讀取、修改、封存、刪除與備份清除。", "只定義資料表不足以處理隱私與營運。", "modeling", "has_data", ("lifecycle", "retention")),
        ("遷移可重跑", "遷移需有前置檢查、批次策略、冪等、驗證與回復路徑。", "一次性腳本在中斷後最容易造成半套狀態。", "modeling", "migration", ("migration", "idempotency")),
        ("資料品質門檻", "定義完整性、唯一性、時效性與一致性的量測與處置。", "資料錯誤需要能被發現而非靠使用者回報。", "modeling", "has_data", ("quality", "measurement")),
        ("敏感資料分級", "依敏感度決定收集、加密、存取、留存、遮罩與稽核。", "所有資料套同一控制會過度或不足。", "modeling", "sensitive", ("classification", "privacy")),
    ],
    "interface": [
        ("契約先於實作", "先定義輸入、輸出、錯誤、權限、版本與冪等，再指定內部做法。", "穩定外部行為可讓實作自由演進。", "modeling", "has_api", ("contract", "compatibility")),
        ("錯誤可行動", "錯誤應含穩定類型、使用者可理解訊息、追蹤識別與可否重試。", "只有文字訊息無法可靠自動處理。", "modeling", "has_api", ("error", "retry")),
        ("事件可演進", "事件含識別、版本、時間、來源、關聯鍵與向後相容規則。", "事件一旦被多方消費就難以同步升級。", "modeling", "has_events", ("event", "versioning")),
        ("外部故障預算", "為逾時、限流、部分回應、重試、熔斷與人工補償定義界線。", "外部服務不可靠是正常營運條件。", "review", "external_integration", ("failure", "resilience")),
        ("命令列是公開契約", "CLI 明定 command、subcommand、參數、option、設定優先序、stdout、stderr 與穩定 exit code。", "腳本與人員會依賴串流和結束碼，文字說明不能取代機器契約。", "modeling", "cli", ("cli", "exit_code", "streams")),
        ("取消保留可判斷結果", "定義 SIGINT、SIGTERM 與平台等效訊號的停止點、清理、部分結果與第二次強制中止。", "未定義取消會留下損壞檔、未知副作用或無法判斷的結果。", "modeling", "cli", ("cli", "cancellation", "partial_result")),
        ("機器輸出可演進", "JSON 或其他機器輸出固定 schema ID、版本、欄位、排序、未知欄位與相容政策。", "穩定排序與版本能讓重現、diff 與下游自動化可信。", "modeling", "cli", ("cli", "schema", "determinism")),
        ("跨平台檔案語意", "CLI 規格列路徑編碼、大小寫、保留名稱、長路徑、symlink、原子寫入、既有檔與離線差異。", "同一指令在不同檔案系統可能產生不同安全與正確性結果。", "validation", "cli", ("cli", "path", "atomic_write")),
    ],
    "security": [
        ("拒絕路徑同等設計", "每個受保護操作都描述未登入、權限不足、資源不存在與風險升高時的行為。", "只寫成功授權會留下資訊洩漏與繞過。", "modeling", "always", ("authorization", "denial")),
        ("最小權限", "人員、服務、工作與部署環境只取得完成責任所需的最小權限。", "縮小憑證誤用與攻擊後的影響範圍。", "architecture", "always", ("least_privilege", "identity")),
        ("祕密不進成果", "規格只描述祕密的來源、輪替與注入方式，不含真值或可用憑證。", "文件與版本庫不是祕密儲存區。", "validation", "always", ("secret", "redaction")),
        ("濫用情境", "從攻擊者、誤用者與被入侵元件角度列出資產、入口與控制。", "功能正確不代表面對惡意輸入仍安全。", "review", "high_risk", ("threat", "abuse")),
        ("父層連結同樣受控", "輸出、暫存與發布路徑的每個 ancestor 都拒絕 symlink、junction 或其他 reparse point，且 lexical 與 resolved 路徑皆位於專案根。", "只檢查最末檔案會讓父目錄連結把寫入導向專案外。", "validation", "always", ("path", "symlink", "containment")),
    ],
    "privacy": [
        ("目的限制", "每項個人資料都要連到明確目的、合法依據與停止使用條件。", "無目的收集會增加法規與信任風險。", "discovery", "personal_data", ("purpose", "lawful_basis")),
        ("資料最小化", "只收集完成情境所需欄位，推導值不重複長期保存。", "未收集的資料不會外洩。", "architecture", "personal_data", ("minimization", "collection")),
        ("主體請求流程", "定義查閱、更正、刪除、匯出與限制處理的驗證和時限。", "權利需要可執行流程而非政策句子。", "modeling", "personal_data", ("rights", "workflow")),
        ("日誌去識別", "觀測資料避免直接識別內容，必要欄位採遮罩、雜湊或短期留存。", "診斷管線常成為未治理的資料副本。", "modeling", "sensitive", ("logging", "redaction")),
    ],
    "quality": [
        ("條件化服務目標", "品質門檻必須包含負載、環境、觀測窗口、分位數與失敗處置。", "單寫快速或穩定無法測試。", "modeling", "always", ("slo", "threshold")),
        ("容量模型", "從使用者數、請求率、物件大小、成長率與尖峰倍數推導容量。", "沒有假設的容量數字不可驗證。", "architecture", "high_scale", ("capacity", "load")),
        ("可維護性證據", "以變更半徑、模組依賴、建置時間與測試回饋時間衡量維護成本。", "可維護性也能形成具體門檻。", "modeling", "always", ("maintainability", "feedback")),
        ("降級優先順序", "先保留安全與核心資料正確，再決定哪些非核心能力可關閉。", "故障時的價值排序應在事故前決定。", "architecture", "reliability_target", ("degradation", "priority")),
    ],
    "testing": [
        ("外部行為測試", "測試優先鎖定公開行為與領域不變量，避免綁死內部步驟。", "實作重整時仍能保留可信證據。", "modeling", "always", ("behavior", "contract")),
        ("測試接縫預先定義", "時間、亂數、網路、檔案與外部服務要有可控制接縫。", "不可控制的依賴會產生不穩定測試。", "architecture", "external_effects", ("seam", "determinism")),
        ("先失敗再實作", "每個垂直切片先建立能因缺少能力而失敗的驗證，再做最小實作。", "先看到有效失敗能證明測試真正覆蓋需求。", "modeling", "always", ("red_green", "slice")),
        ("證據可重現", "測試項目需列命令、資料、環境、預期輸出與證據保存位置。", "只說已測試無法交接或稽核。", "validation", "always", ("command", "evidence")),
        ("驗證關聯不可借用", "完成工作或關閉 finding 的 VER 必須明載對應 WU、FND、受影響 ID 與必要變更摘要。", "存在一筆通過的無關測試不能證明另一項修正。", "validation", "always", ("verification", "finding", "trace")),
        ("中風險保留需核准", "Medium finding 若不修正，必須有使用者接受決策、控制措施、負責人與到期或重評日期。", "把 open medium 靜默帶入發布會累積無人承擔的風險。", "review", "always", ("medium", "risk_acceptance", "expiry")),
        ("三種驗證權限分離", "command 保存真實命令與 exit code；inspection 由不同於 WU owner 的角色執行；manual 只保存真實使用者簽署。", "若把內容走查、機械執行與使用者接受混成同一人工欄位，代理會被迫偽造命令或冒充授權。", "validation", "always", ("verification", "inspection", "authority")),
    ],
    "operations": [
        ("可觀測訊號連需求", "每個核心情境指定事件、指標或追蹤，並連到品質門檻。", "大量日誌不等於能回答營運問題。", "modeling", "always", ("telemetry", "slo")),
        ("告警必須可行動", "每個告警含觸發、抑制、負責人、診斷入口與暫解步驟。", "沒有行動路徑的告警只會累積噪音。", "modeling", "operated_service", ("alert", "runbook")),
        ("復原演練", "備份規格同時定義還原命令、驗證樣本、時間目標與演練頻率。", "無還原驗證的備份不能算可用。", "review", "has_data", ("backup", "restore")),
        ("事故後可續作", "交接保留時間線、影響、已驗證假設、暫解、根因證據與後續工作。", "事故跨工作階段時不能只依賴聊天記憶。", "modeling", "high_risk", ("incident", "handoff")),
    ],
    "delivery": [
        ("環境差異顯式化", "列出每個環境的設定來源、不可變項、資料隔離與晉級規則。", "隱藏環境差異會造成只在正式環境失敗。", "modeling", "deployed_system", ("environment", "config")),
        ("部署可回復", "每種變更定義前置檢查、健康判斷、停止條件與回滾或向前修復。", "部署成功不等於服務能安全持續運作。", "modeling", "deployed_system", ("deployment", "rollback")),
        ("產物可追溯", "建置產物連到來源修訂、依賴清單、建置環境與驗證結果。", "無法追溯就難以判斷受影響版本。", "modeling", "always", ("artifact", "provenance")),
        ("依賴退出策略", "關鍵依賴記錄替代方案、資料匯出、相容層與停用成本。", "維護停止或授權改變時需要可行退路。", "architecture", "critical_dependency", ("dependency", "exit")),
        ("不可變快照發布", "發布 gate 先讀取唯一 bytes 快照，所有解析與驗證只針對私有不可變副本，最後原子發布同一份 bytes。", "對共享路徑先後重讀仍可能遭 ABA 競態換回未驗證內容。", "validation", "always", ("snapshot", "toctou", "atomic_publish")),
    ],
    "collaboration": [
        ("單一續作入口", "實作專案應提供一個入口，指向現況、交接、任務、決策與程式碼索引。", "新代理不應靠掃描整庫重建脈絡。", "modeling", "always", ("entrypoint", "continuity")),
        ("相容治理檔案契約", "多代理實作規格逐路徑明定 AGENTS.md 唯一入口、docs 的 context／vision／requirements／architecture／intent／conversation／handoff／tasks／decision／dev log／code index／test／self-check／request／golden rules／entropy，以及 features 下的 spec、plan、tasks；Loop 啟用時另有 loops 三件套。每列都有唯一真相來源、映射模式與同步 hash，非小修改碼前取得 APPROVED-NNN。", "只有角色名稱或路徑清單而沒有真相來源、批准與機械 drift gate，不能保證跨工具或跨 session 接手。", "modeling", "always", ("governance", "approval", "docs_as_memory")),
        ("交接保存可驗證結果", "每次交接記錄目前 scope、完成工作、變更檔、驗證命令與結果、未解風險及下一步；接手者先核對規格 revision 與受影響 ID。", "只留自由摘要會遺失範圍與失敗證據，讓後續實作者誤用過期結果。", "modeling", "always", ("handoff", "evidence", "resume")),
        ("交棒不存隱藏推理", "只保存結論、證據、風險、產物、未決事項與下一步。", "可驗證資訊比不可檢查的思考過程更可攜。", "modeling", "always", ("handoff", "evidence")),
        ("責任視角分離", "方案設計、實作驗證與反方審查由不同責任視角執行。", "角色分離降低同一假設一路未被挑戰。", "review", "high_risk", ("role", "independence")),
        ("變更同步索引", "行為改變時同步更新契約、任務、測試證據與交接狀態。", "文件漂移會讓續作系統失去可信度。", "validation", "always", ("consistency", "change")),
    ],
    "ui": [
        ("流程先於畫面", "先完成任務流程、資訊優先序與狀態，再建立視覺語言。", "漂亮畫面不能修補錯誤的互動模型。", "modeling", "has_ui", ("flow", "information_architecture")),
        ("語意元件優先", "先選具有正確原生語意的控制，再補充必要的輔助屬性。", "自製互動元件容易漏掉鍵盤與狀態語意。", "modeling", "has_ui", ("semantics", "accessibility")),
        ("所有狀態可辨識", "每個互動畫面定義載入、空白、成功、錯誤、停用與離線狀態。", "只設計理想狀態會讓真實故障沒有出口。", "modeling", "has_ui", ("state", "feedback")),
        ("動效有減量模式", "動效需說明目的、時長、打斷行為與偏好減少動態時的替代。", "動效是功能與無障礙決策，不只是裝飾。", "modeling", "motion", ("motion", "preference")),
    ],
    "recurring": [
        ("重複工作判準", "工作會重複、單次完成不足以維持成果、跨工作階段自行驗證推進三項至少兩項有直接證據成立，才啟用 NEEDS_LOOP；未知不算 true，時間到由人處理則使用 NEEDS_SCHEDULE。", "逐項記錄並採二取三可涵蓋從 L1 report-only 出生的受治理 Loop，同時避免將提醒或一般排程誤設為自治流程。", "discovery", "recurring_candidate", ("routing", "loop", "schedule")),
        ("狀態是唯一真相", "持續工作必須有可讀狀態、游標、上次證據、預算與下一動作。", "沒有持久狀態就無法安全重啟。", "modeling", "needs_loop", ("state", "resume")),
        ("人工閘門", "發布、刪除、付費、權限、外部訊息與不可逆遷移都需明確批准。", "持續執行不會擴大原先授權。", "architecture", "needs_loop", ("approval", "safety")),
        ("停損與降級", "定義連續失敗、成本、時間與品質門檻，達標後停止或降級人工清單。", "無人值守流程也必須能安全停止。", "modeling", "needs_loop", ("budget", "stop")),
        ("每個閉環各自完整", "每個 LOOP ID 都要逐欄定義非目標、owner、信任來源、漏跑與重疊、前置、writer/CAS/lease、去重與 reopen、允許／禁止動作、驗證、分期預算、人工閘門、電路中斷、觀測、升級、退出與人工降級。", "章節出現一串關鍵字不能證明每支閉環都有控制。", "validation", "needs_loop", ("loop_contract", "structured", "per_id")),
    ],
}


DISCOVERY_QUESTIONS = (
    ("product", "系統完成後，哪個可觀察結果最能證明投資成功？", "它決定優先序與完成門檻。", "選一個核心成果與兩個護欄指標。", "以最重要使用者的端到端成功率作核心指標。", 1, "always"),
    ("product", "首要使用者是誰，他目前用什麼方式完成同一工作？", "替代流程決定採用阻力與遷移需求。", "先聚焦單一首要角色，再列次要角色。", "以頻率最高且痛點最明確的角色為首要。", 1, "always"),
    ("discovery", "本期明確不做哪些相鄰能力？", "非目標能防止範圍在設計時失控。", "至少排除三個看似合理的相鄰功能。", "不做非核心自動化、進階客製與未驗證整合。", 1, "always"),
    ("discovery", "有哪些期限、預算、平台或人力限制不可改變？", "硬限制會直接淘汰部分架構候選。", "區分真正固定與只是偏好的限制。", "未證實為硬限制者標成可協商假設。", 1, "always"),
    ("domain", "哪三條領域規則即使故障或併發也不能被破壞？", "不變量決定交易邊界與測試。", "用可判真假的句子描述規則。", "先保護所有權、唯一性與不可逆狀態。", 1, "has_domain_rules"),
    ("domain", "核心物件有哪些狀態，誰能觸發每次轉移？", "狀態與權限若分開設計容易產生漏洞。", "逐一列正常、取消、逾時與失敗狀態。", "無法證明的轉移預設拒絕。", 1, "stateful_flow"),
    ("data", "系統會收集、推導或傳送哪些敏感資料？", "資料分類影響架構、安全與法規。", "逐類說明目的、位置、對象與留存。", "不收集非核心敏感欄位。", 1, "has_data"),
    ("data", "資料最長可保留多久，刪除要涵蓋哪些副本？", "主庫刪除不代表備份、快取與日誌已清除。", "按資料類型設定期限與清除證據。", "採最短可運作期限，備份依輪替週期清除。", 1, "has_data"),
    ("data", "既有資料需要如何遷移、驗證與回復？", "遷移通常是最不可逆的部分。", "要求可重跑批次、對帳與停止條件。", "先影子讀取與小批次，再逐步切換。", 1, "migration"),
    ("interface", "哪些外部系統是核心路徑，它們的失敗會造成什麼影響？", "相依故障決定逾時、重試與降級。", "逐一標示同步性、配額、責任與替代路徑。", "核心寫入不依賴無法補償的外部同步成功。", 1, "external_integration"),
    ("interface", "介面需要對哪些既有消費者保持相容？", "相容承諾會限制資料與 API 演進。", "列出消費者、版本、淘汰窗口與測試。", "未知消費者存在時保持向後相容。", 1, "existing_system"),
    ("security", "哪些操作錯一次會造成金錢、權利、隱私或不可逆損失？", "高影響操作需要更強驗證與人工閘門。", "列出資產、攻擊者、誤用與回復方式。", "預設高影響操作需重新驗證與完整稽核。", 1, "always"),
    ("security", "角色與資源的授權規則是什麼？", "只列角色名稱不足以防止跨資源存取。", "以角色、動作、資源範圍與條件寫矩陣。", "未明示允許即拒絕。", 1, "always"),
    ("privacy", "個人資料處理適用哪個司法管轄與組織政策？", "義務依使用者、營運地與資料類型變化。", "由使用者確認適用範圍，再查官方法源。", "未確認前阻塞涉及權利與留存的定案。", 1, "personal_data"),
    ("quality", "尖峰吞吐、同時使用量與資料成長的可信區間為何？", "容量假設會改變儲存與部署設計。", "給基準、尖峰倍數、成長率與測量來源。", "採保守可水平擴張的初始值並安排壓測校正。", 0, "high_scale"),
    ("quality", "使用者可接受的延遲、錯誤率與不可用時間是多少？", "品質需要量測門檻才能驗收。", "依核心與非核心路徑分別設定。", "先以業務影響反推，不套用任意業界數字。", 1, "operated_service"),
    ("operations", "故障時哪些能力必須保留，哪些可以降級？", "降級順序需在壓力發生前決定。", "優先保護安全、正確性與核心讀寫。", "先停用裝飾性與可延後能力。", 1, "operated_service"),
    ("operations", "誰接收告警，多久內回應，沒有值班時如何處理？", "營運責任會影響可用性承諾。", "把告警路徑與服務目標一起決定。", "無值班能力時降低承諾並設人工營運時段。", 1, "operated_service"),
    ("operations", "資料與服務的復原時間、可容忍資料損失是多少？", "它決定備份、複寫與演練成本。", "按核心資料與可重建資料分級。", "未知時先阻塞不可逆資料設計。", 1, "has_data"),
    ("delivery", "部署目標、環境數量與發布權限如何分配？", "部署能力決定自動化與回滾設計。", "列出環境、晉級規則、批准者與祕密來源。", "至少隔離開發與正式環境。", 1, "deployed_system"),
    ("delivery", "正式發布能否使用漸進式切換或功能旗標？", "漸進交付能縮小錯誤影響，但增加治理成本。", "只有能觀測與快速關閉時才使用旗標。", "高風險變更採小比例逐步擴大。", 0, "high_risk"),
    ("testing", "哪些輸出可作為完成證據，誰能重現？", "驗收若無證據會退化成主觀判斷。", "每個目標至少對應一個自動或明確人工證據。", "優先使用可重複命令與保存的量測。", 1, "always"),
    ("testing", "哪些時間、網路或外部依賴需要測試替身？", "不可控制依賴會使測試不穩定。", "先定義接縫，不預設完整模擬所有外部服務。", "對故障語意建立最小契約替身。", 0, "external_effects"),
    ("ui", "使用者完成核心任務的最短可理解流程是什麼？", "流程決定頁面與導覽，不應由元件拼湊反推。", "先畫步驟與決策，再談視覺。", "首版優先單一路徑與清楚返回點。", 1, "has_ui"),
    ("ui", "需要支援哪些裝置、輸入方式、語言與輔助科技？", "體驗限制影響版面、元件與測試矩陣。", "以真實使用情境定義最低支援。", "網頁預設支援鍵盤、觸控與常見螢幕閱讀器。", 1, "has_ui"),
    ("ui", "品牌語氣、視覺約束與不可使用的呈現有哪些？", "視覺決策需符合情境與信任需求。", "提供可描述的特質與禁用模式，不只給形容詞。", "缺品牌時採中性、高可讀與低動效基線。", 0, "has_ui"),
    ("ui", "錯誤、空白、等待與部分成功時要如何引導下一步？", "非理想狀態通常佔真實使用的大部分。", "每個狀態都提供原因、影響與可行動出口。", "不讓使用者在未知狀態重複提交。", 1, "has_ui"),
    ("collaboration", "實作將由哪些人或代理接力，現有治理入口在哪裡？", "交接方式會改變工單與紀錄粒度。", "指定唯一入口與最小必讀文件。", "沒有既有治理時在首個切片建立。", 0, "multi_session"),
    ("collaboration", "哪些決策必須由人批准，誰有權批准？", "自動化與角色分工不能擴大授權。", "列出發布、刪除、付費、權限與外部訊息閘門。", "不可逆或外部影響預設需人工批准。", 1, "high_risk"),
    ("recurring", "這項工作是時間到由人操作，還是要自行執行、驗證並推進？", "兩者需要完全不同的狀態與治理。", "只有後者且具跨階段狀態才啟用持續工作。", "資訊不足時先採人工提醒。", 0, "recurring_candidate"),
    ("recurring", "持續工作每輪的預算、停止條件與人工檢查點是什麼？", "無界執行會累積成本與錯誤。", "限制時間、嘗試、外部變更與未通過品質。", "任何高風險變更前停止等待批准。", 1, "needs_loop"),
    ("discovery", "若新資訊推翻目前方向，最早要重跑哪個階段？", "局部失效能避免全部重做或錯誤沿用。", "把決策連到受影響工作單元與證據。", "從最早受影響的未通過閘門重跑。", 0, "always"),
)


ROLES = (
    ("intent_decoder", "意圖解碼者", "把原始要求轉成可驗收成果、限制、風險、可逆性與路由旗標。", "always", "使用者要求；既有入口；已知限制", "任務契約；scope fingerprint；阻塞缺口", "結論；證據；缺口；next_action"),
    ("task_architect", "任務架構師", "以批判式逐題訪談封閉未知，並拆成 MECE、可委派、可驗證的工作單元與依賴圖。", "needs_plan_or_material_gap", "任務契約；事實；UDEC；未決事項", "需求契約；WU DAG；問題與安全預設", "問題；回答；依賴；完成條件"),
    ("planning_scheduler", "規劃排程者", "依依賴、資源、批准與風險安排角色路由、平行工作、排程與 Loop 降級。", "multi_step_or_schedule_or_loop", "WU DAG；路由旗標；能力探測", "dispatch；gate 順序；next_action；降級", "工作單元；角色；觸發；預算；接手條件"),
    ("research_lead", "研究總管", "設計研究矩陣、authority、來源優先序、交叉查證與停止條件並收斂結果。", "current_or_uncertain_claim", "待查主張；候選；風險；比較維度", "研究計畫；SRC/EVD 覆蓋；衝突處置", "主張；來源層級；查證日；限制；信心"),
    ("domain_lens_researcher", "領域透鏡研究員", "按產品、技術、資料、API、安全、UI、維運、成本授權等透鏡取得一手證據並建立模型。", "always_one_or_more", "研究矩陣；訪談；現況；限制", "GOAL；ACT；UC；DOM；FR；條件模型", "透鏡；事實；反證；例外；未知"),
    ("solution_proposer", "方案提案者", "提出二至四個實質不同候選並以限制、品質、成本、故障與退出路徑比較。", "architecture_or_strategy_choice", "領域模型；證據；現況；品質目標", "候選比較；ADR；MOD；推翻條件", "選擇；淘汰理由；風險；後果"),
    ("minimal_change_implementer", "最小變更實作者", "只在批准的內部草稿、狀態或工具範圍套用最小完整修改並保持 ID 與追溯。", "draft_or_contract_change", "accepted ADR；WU；固定檔案範圍；驗收", "規格增量；受影響 ID；命令；交棒", "變更；理由；檔案；回復；驗證"),
    ("red_team_validator", "紅隊驗證者", "把主張預設為未證實，獨立尋找反例、矛盾、攻擊、漂移與過度設計。", "high_risk_or_final_review", "完整草稿；證據；追溯；驗證報告", "分級 finding；重現；必要修正；信心", "嚴重度；受影響 ID；反證；修正；再驗證"),
    ("systematic_debugger", "系統化除錯者", "對失效契約先重現、隔離、找根因，再做最小修復與相鄰回歸。", "verification_or_program_failure", "失敗輸入；預期/實際；日誌；環境", "reproducer；根因；修復；回歸；殘餘風險", "失敗；根因；修改；測試；限制"),
    ("acceptance_evidence_verifier", "驗收實證者", "把需求與風險轉成真實命令、inspection、量測、雜湊與逐層 gate。", "every_completed_unit_and_release", "契約；產物；TEST；風險", "VER；測試矩陣；追溯；PASS/NEEDS WORK", "命令；環境；輸出；雜湊；判定"),
    ("synthesis_weaver", "綜合編織者", "在紅隊與驗收通過後整合唯一、無衝突、來源就地的完整規格並受控發布。", "integration_and_release", "所有交棒；決策；來源；findings；VER", "PROGRAM_SPEC；發布 identity；限制與未決", "結論；證據；雜湊；發布；剩餘事項"),
    ("memory_skill_curator", "記憶技能策展人", "維護唯一狀態、checkpoint、交棒、索引、可重用程序與中斷後下一步。", "checkpoint_handoff_or_interruption", "狀態；批准；決策；驗證；identity", "state revision；handoff；next_action；記憶分型", "狀態；交接；來源；驗證；續作"),
)


SECTION_TITLES = (
    "文件使用契約", "決策摘要", "問題、目標與成功標準", "範圍、非目標、假設與限制",
    "利害關係人、角色與核心情境", "詞彙、領域規則與狀態模型", "功能需求與驗收範例",
    "非功能需求與服務目標", "研究快照與技術選型", "系統上下文與架構", "模組、邊界與目錄藍圖",
    "資料設計、遷移與生命週期", "介面、API、事件與錯誤契約", "使用者體驗與視覺系統",
    "安全、隱私與威脅模型", "可觀測性、可靠性與營運", "建置、環境、部署與供應鏈",
    "測試策略與證據", "實作順序與垂直切片工單", "多角色協作與續作協定", "週期性工程建議",
    "追溯矩陣", "風險、決策與開放項", "完成定義與最終驗收", "給實作代理的完整執行指令",
    "來源與查證紀錄",
)

SECTION_PURPOSES = (
    "規定唯一成果、適用對象、閱讀順序與變更方式。",
    "讓決策者快速掌握選擇、代價與不可逆事項。",
    "把問題連到可量測目標與成功證據。",
    "固定邊界並揭露假設、限制與排除項。",
    "描述所有行為者及最重要的端到端情境。",
    "建立共同語言、不變量、狀態與時間語意。",
    "以外部可觀察行為和例子定義功能。",
    "把品質願望轉成門檻、負載與量測方法。",
    "保存本次證據、候選比較與選擇理由。",
    "說明系統邊界、信任邊界、容器與資料方向。",
    "固定責任、相依規則、公開契約與目錄位置。",
    "定義資料模型、所有權、品質、留存與遷移。",
    "定義同步與非同步契約、版本、錯誤和外部故障。",
    "定義流程、視覺規則、狀態、無障礙與體驗證據。",
    "以威脅和資料目的推導控制與驗證。",
    "定義訊號、服務目標、告警、事故與復原。",
    "說明可重現建置、環境、發布、回滾與產物追溯。",
    "建立測試層次、接縫、命令、資料與證據。",
    "把工作切成可獨立展示、驗證與回復的增量。",
    "讓不同人或代理跨工作階段無損續作。",
    "判斷哪些重複工作需要受控持續執行。",
    "建立雙向的目標、需求、設計、測試與切片關係。",
    "集中管理決策、風險、處置與非阻塞開放項。",
    "列出整體通過條件、證據位置與簽核責任。",
    "提供不需猜測的實作順序、停止條件與紀錄規則。",
    "逐筆保存原始來源、查證日、支持主張與限制。",
)

SECTION_CONTENT = (
    "讀者；唯一檔案；狀態；ID 穩定性；規格變更程序",
    "選定方案；關鍵 ADR；主要風險；成本；推翻條件",
    "問題證據；GOAL；指標；基準；目標；證據擁有者",
    "in-scope；out-of-scope；ASM；硬限制；重新評估條件",
    "ACT；UC；觸發；主要、替代與失敗流程",
    "詞彙；DOM；狀態機；不變量；時間與併發語意",
    "FR；價值；前置；流程；權限；資料影響；驗收例",
    "NFR；負載；門檻；觀測窗口；測量命令；失敗處置",
    "候選方案；評分；證據；ADR；淘汰理由；版本策略",
    "上下文圖；容器或部署圖；信任邊界；協定；故障域",
    "MOD；目錄樹；責任；允許與禁止相依；測試；擁有者",
    "DATA；schema；生命週期；分類；遷移；備份清除；對帳",
    "API；EVT；認證；冪等；分頁；版本；錯誤；重試；限流",
    "UI；資訊架構；流程；token；響應式；狀態；無障礙；內容",
    "資產；威脅；SEC；隱私目的；權限；祕密；稽核；剩餘風險",
    "OPS；指標；追蹤；日誌；SLO；告警；runbook；RTO；RPO",
    "版本鎖定；設定；環境；CI；產物；依賴清單；部署；回滾",
    "TEST；層次；接縫；fixture；命令；覆蓋；非功能證據",
    "SLICE；依賴；檔案範圍；步驟理由；測試；觀測；回復；交棒",
    "單一入口；任務；決策；對話摘要；交接；索引；一致性檢查",
    "LOOP 或不適用理由；觸發；狀態；預算；人工閘門；停止條件",
    "每個 GOAL、FR、NFR、MOD、DATA/API/EVT、TEST、SLICE 的雙向連結",
    "ADR；RISK；機率；影響；控制；擁有者；期限；開放項",
    "逐層驗收；命令；輸出；人工簽核；發布與回復條件",
    "閱讀順序；SLICE 順序；先失敗驗證；變更同步；停止；交棒；閘門",
    "SRC；發布者；直接 URL；查證日；版本；支持主張；限制；關聯 ID",
)


GATE_CHECKS: dict[str, tuple[tuple[str, str, str, int, str], ...]] = {
    "intake": (
        ("唯一公開成果已明確", "任務契約中的輸出路徑與 single_file 聲明", "critical", 1, "always"),
        ("實作型態已分類", "greenfield、brownfield、migration 或 integration", "high", 1, "always"),
        ("高風險與不可逆部分已標示", "風險等級與可逆性摘要", "high", 0, "always"),
        ("範圍指紋已保存", "scope_fingerprint", "medium", 1, "always"),
        ("下一步可由新工作階段直接執行", "next_action 與阻塞缺口", "high", 1, "always"),
    ),
    "research": (
        ("高揮發主張有第一手查證路徑", "來源索引與待查主張", "high", 0, "current_research"),
        ("每筆證據有查證日與支持主張", "evidence records", "high", 1, "current_research"),
        ("版本、日期與適用範圍分開記錄", "證據欄位", "medium", 1, "versioned_dependency"),
        ("來源限制與反證已記錄", "候選比較的限制欄", "medium", 0, "candidate_comparison"),
        ("無網路時沒有宣稱最新", "阻塞紀錄或使用者明確降級同意", "critical", 0, "offline"),
        ("研究模式與接受參照一致", "research_mode、research_as_of 與 user authority UDEC", "critical", 1, "always"),
    ),
    "discovery": (
        ("阻塞缺口為零", "blocking_gaps 無 open", "critical", 1, "always"),
        ("每個回答已形成不可重編紀錄", "revision 與 records", "high", 1, "always"),
        ("事實、選擇、推論與決策已分離", "完整性矩陣", "high", 0, "always"),
        ("成功標準可量測", "GOAL 的指標、門檻與證據", "high", 0, "always"),
        ("非目標與重新評估條件已列出", "範圍章節", "medium", 0, "always"),
        ("每個路由與回答依據對應同一 support target", "basis relevance 與 provenance", "critical", 1, "always"),
    ),
    "architecture": (
        ("至少兩個可行候選已比較", "候選能力與取捨表", "high", 0, "always"),
        ("選定方案連到限制與證據", "ADR 與 SRC 關係", "high", 1, "always"),
        ("淘汰理由可被推翻", "替代方案與推翻條件", "medium", 0, "always"),
        ("沒有無需求消費者的元件", "MOD 到 FR/NFR 追溯", "high", 1, "always"),
        ("退出與遷移成本已估計", "關鍵依賴退出策略", "medium", 0, "critical_dependency"),
    ),
    "modeling": (
        ("所有核心需求有穩定 ID", "FR 與 NFR 清單", "critical", 1, "always"),
        ("狀態包含失敗、權限與重試", "DOM 狀態轉移", "high", 0, "stateful_flow"),
        ("每個品質目標可量測", "NFR 的門檻與命令", "high", 0, "always"),
        ("每個切片可獨立展示與回復", "SLICE 工單", "high", 0, "always"),
        ("條件章節正確啟用或說明不適用", "路由旗標與章節內容", "high", 1, "always"),
    ),
    "review": (
        ("重大矛盾與高風險 finding 歸零", "finding 狀態", "critical", 1, "always"),
        ("權限拒絕與資料濫用已走查", "SEC 測試與發現", "high", 0, "always"),
        ("部分故障、重試與回復已演練", "失敗情境與 TEST", "high", 0, "external_effects"),
        ("過度設計與隱含成本已檢查", "刪減項與總成本", "medium", 0, "always"),
        ("修正後重新檢查相依章節", "finding resolution 與 revision", "high", 1, "always"),
        ("Medium 保留有使用者接受、控制與期限", "UDEC、mitigation、owner、expires_at", "high", 1, "always"),
    ),
    "validation": (
        ("26 章與 frontmatter 完整", "驗證器報告", "critical", 1, "always"),
        ("沒有 placeholder 或未完成核取", "驗證器報告", "critical", 1, "always"),
        ("追溯鏈無孤立核心 ID", "第 21 章與驗證器報告", "critical", 1, "always"),
        ("本次來源於 ready 當日重驗", "research_as_of、active EVD 與逐筆 SRC 查證日完全等於當日", "critical", 1, "current_research"),
        ("只有一份公開規格且已記錄雜湊", "single_file、輸出路徑與 sha256", "critical", 1, "always"),
        ("所有 gate 驗證同一份不可變 bytes", "snapshot、validator、published、ready state 與 public output 五方 checksum", "critical", 1, "always"),
        ("發布交易可調和與回滾", "durable journal、前一版 state/output 備份、failure rollback 與 process-kill reconciliation", "critical", 1, "always"),
        ("輸出與暫存路徑沒有連結 ancestor", "project root containment、reparse-point walk 與 hard-link count=1", "critical", 1, "always"),
        ("完成工作引用相關 VER 而非研究 EVD", "WU、VER、affected IDs 與輸出摘要", "critical", 1, "always"),
        ("VER 方法與執行權限一致", "command exit code、獨立 inspection reviewer 或 user manual 簽署", "critical", 1, "always"),
        ("CLI 與 Loop 逐 ID 結構化欄位完整", "CLI-NNN／LOOP-NNN contract parser", "high", 1, "always"),
        ("治理路徑有唯一真相與同步 hash", "第 19 章固定路徑表、greenfield/brownfield projection 規則與 Loop 條件列", "critical", 1, "always"),
        ("實作指令可直接接手", "第 24 章包含第一工作、依賴、檔案範圍、驗證、失敗停止、批准與交接欄位", "critical", 1, "always"),
    ),
}


RESEARCH_SOURCES = (
    ("interface", "OpenAPI Initiative", "HTTP API 描述規格", "https://spec.openapis.org/oas/latest.html", "medium", "執行時確認最新發布版與工具支援矩陣。", "HTTP API 契約格式與相容語意"),
    ("interface", "AsyncAPI Initiative", "訊息導向介面規格", "https://www.asyncapi.com/docs/reference/specification/latest", "medium", "執行時確認最新規格版本與協定綁定。", "非同步訊息與頻道契約"),
    ("data", "JSON Schema", "JSON Schema 規格入口", "https://json-schema.org/specification", "medium", "執行時確認目前 draft 與實作相容性。", "JSON 資料驗證與詞彙"),
    ("interface", "RFC Editor", "HTTP Semantics", "https://www.rfc-editor.org/rfc/rfc9110.html", "low", "執行時確認是否已有取代文件與目標協定適用性。", "HTTP 方法、狀態與快取語意"),
    ("interface", "RFC Editor", "Problem Details for HTTP APIs", "https://www.rfc-editor.org/rfc/rfc9457.html", "low", "執行時確認勘誤與用戶端支援。", "機器可讀 HTTP 錯誤格式"),
    ("security", "OWASP Foundation", "應用程式安全驗證標準", "https://owasp.org/www-project-application-security-verification-standard/", "medium", "執行時確認穩定版本並在需求 ID 中標版本。", "應用安全控制與驗證層級"),
    ("security", "OWASP Foundation", "API 安全風險索引", "https://owasp.org/www-project-api-security/", "medium", "執行時確認最新版風險分類與目標 API 適用性。", "API 濫用與控制檢查"),
    ("delivery", "NIST", "安全軟體開發框架", "https://csrc.nist.gov/projects/ssdf", "medium", "執行時確認發布版本與組織適用範圍。", "安全開發與治理實務"),
    ("delivery", "SLSA", "軟體產物供應鏈層級", "https://slsa.dev/spec/", "medium", "執行時確認核准版本與來源、建置軌適用性。", "來源與建置產物完整性"),
    ("delivery", "CycloneDX", "軟體物料與供應鏈規格", "https://cyclonedx.org/specification/overview/", "medium", "執行時確認目前版本與所需物件支援。", "元件、服務與漏洞物料交換"),
    ("delivery", "SPDX", "軟體資料交換規格", "https://spdx.dev/use/specifications/", "medium", "執行時確認目前版本、授權清單與工具相容性。", "授權、元件與產物中繼資料"),
    ("operations", "OpenTelemetry", "可觀測性規格", "https://opentelemetry.io/docs/specs/", "high", "執行時確認各訊號成熟度與協定版本。", "追蹤、指標、日誌與傳輸語意"),
    ("ui", "W3C", "Web Content Accessibility Guidelines", "https://www.w3.org/TR/WCAG22/", "low", "執行時確認最新建議版本與適用符合等級。", "網頁無障礙成功準則"),
    ("ui", "W3C", "ARIA Authoring Practices Guide", "https://www.w3.org/WAI/ARIA/apg/", "medium", "執行時區分非規範範例與正式規範，並以真實輔助科技測試。", "互動模式、鍵盤與語意參考"),
    ("ui", "W3C", "CSS Color 規格", "https://www.w3.org/TR/css-color-4/", "medium", "執行時確認瀏覽器支援與降級策略。", "色彩空間、語法與轉換"),
    ("ui", "Design Tokens Community Group", "Design Tokens Format Module 2025.10", "https://www.designtokens.org/TR/2025.10/format/", "high", "執行時確認是否已有後續 Community Group Report、狀態與工具採用程度；不可宣稱是 W3C Standard。", "設計 token 交換格式與目前報告狀態"),
    ("ui", "Web Platform Baseline", "瀏覽器功能可用性", "https://web-platform-dx.github.io/web-features/", "high", "執行時依目標日期與瀏覽器重新查證功能狀態。", "跨瀏覽器功能支援"),
    ("data", "Unicode Consortium", "共同語系資料儲存庫", "https://cldr.unicode.org/", "medium", "執行時確認版本、語系範圍與執行環境資料。", "日期、數字、語言與區域格式"),
    ("privacy", "全國法規資料庫", "臺灣法規官方入口", "https://law.moj.gov.tw/", "high", "僅在司法管轄確認後查正式條文、施行日與主管機關解釋。", "臺灣法規現況索引"),
    ("security", "CISA", "Secure by Design", "https://www.cisa.gov/securebydesign", "medium", "執行時確認最新指引並轉成專案可驗證控制。", "產品預設安全與責任原則"),
)


TRACE_RULES = (
    ("GOAL", "FR", 1, "每個目標至少由一項功能需求提供可觀察能力。", "always", "error"),
    ("GOAL", "NFR", 1, "每個核心目標至少有品質護欄。", "always", "error"),
    ("ACT", "UC", 1, "每個角色至少參與一個情境，否則移除或說明。", "always", "warning"),
    ("UC", "FR", 1, "每個核心情境由至少一項功能需求實現。", "always", "error"),
    ("FR", "DOM", 1, "功能需連到約束它的領域規則。", "always", "error"),
    ("FR", "MOD", 1, "功能需有明確責任模組。", "always", "error"),
    ("FR", "DATA_API_EVT", 1, "功能需連到資料或介面契約之一。", "always", "error"),
    ("FR", "TEST", 1, "功能至少有一個可失敗驗證。", "always", "error"),
    ("FR", "SLICE", 1, "功能需排入至少一個垂直切片。", "always", "error"),
    ("NFR", "TEST", 1, "品質門檻需有量測或驗證。", "always", "error"),
    ("NFR", "OPS", 1, "運行期品質需連到觀測與處置。", "operated_service", "error"),
    ("ADR", "SRC", 1, "外部技術選型需有本次來源支持。", "external_choice", "error"),
    ("MOD", "TEST", 1, "每個重要模組至少有契約或整合測試。", "always", "warning"),
    ("DATA", "SEC", 1, "敏感或持久資料需連到安全控制。", "has_data", "error"),
    ("API", "SEC", 1, "受保護介面需連到認證與授權控制。", "has_api", "error"),
    ("EVT", "TEST", 1, "事件需有相容、重送與亂序測試。", "has_events", "error"),
    ("UI", "FR", 1, "畫面或流程必須服務明確能力。", "has_ui", "error"),
    ("UI", "TEST", 1, "每個核心互動需有自動或人工驗收。", "has_ui", "error"),
    ("SEC", "TEST", 1, "安全控制需有正向與拒絕路徑驗證。", "always", "error"),
    ("OPS", "TEST", 1, "告警、復原與回滾需有演練證據。", "operated_service", "warning"),
    ("RISK", "SEC_OPS_ADR", 1, "每個高風險需連到控制、營運處置或決策。", "high_risk", "error"),
    ("SLICE", "TEST", 1, "每個切片都要有完成證據。", "always", "error"),
    ("LOOP", "RISK", 1, "持續工作需揭露成本、權限與失敗風險。", "needs_loop", "error"),
)


UI_RULE_GROUPS: dict[str, tuple[tuple[str, str, str, str, str], ...]] = {
    "information_architecture": (
        ("以使用者任務而非組織部門分組主要導覽。", "使用者通常按目的尋找，不知道內部組織。", "樹狀測試或任務尋找成功率", "high", "has_ui"),
        ("同一內容只能有一個主要歸屬，其他入口以連結導向。", "重複來源會造成版本漂移。", "內容擁有者與導覽地圖", "medium", "has_ui"),
        ("重要操作在主要情境中不依賴隱藏手勢。", "不可發現操作會提高錯誤與支援成本。", "可用性走查", "high", "has_ui"),
        ("頁面標題與導覽位置要能回答目前在哪裡。", "方向感是返回與復原的基礎。", "螢幕閱讀器與視覺走查", "high", "has_ui"),
    ),
    "flow": (
        ("核心流程顯示目前步驟、剩餘步驟與可返回範圍。", "長流程需要預期與控制感。", "任務完成走查", "medium", "multi_step"),
        ("提交前顯示不可逆影響與資料範圍。", "確認應傳達後果，不只是再問一次。", "高風險操作驗收", "critical", "high_risk_action"),
        ("中斷後恢復到最近安全檢查點。", "網路或工作階段中斷不應迫使重做。", "中斷復原測試", "high", "long_flow"),
        ("返回操作不得默默遺失使用者已輸入內容。", "意外資料損失會破壞信任。", "返回與重新整理測試", "high", "forms"),
    ),
    "visual_tokens": (
        ("顏色、字體、間距、圓角、陰影與動效以語意 token 表達。", "語意層能支援主題與一致變更。", "token 清單與元件對照", "medium", "has_ui"),
        ("狀態不可只靠顏色區分。", "色覺差異與單色情境會失去訊息。", "灰階與色覺模擬", "high", "has_ui"),
        ("文字層級以有限尺度建立，不為單頁任意新增尺寸。", "有限尺度能維持掃讀節奏。", "視覺回歸與 token 稽核", "medium", "has_ui"),
        ("互動焦點外觀是獨立語意 token，不被一般外框覆蓋。", "焦點必須在各主題和背景可見。", "鍵盤焦點截圖", "high", "has_ui"),
    ),
    "responsive": (
        ("斷點由內容失效點決定，不以特定裝置品牌命名。", "內容與裝置市場都會改變。", "連續視窗寬度走查", "medium", "responsive_ui"),
        ("窄畫面優先保留核心任務與主要狀態。", "隱藏核心資訊會使行動失去脈絡。", "窄寬任務測試", "high", "responsive_ui"),
        ("觸控目標保留足夠尺寸與間距，避免相鄰誤觸。", "精細指向不能假設所有使用者都有。", "觸控裝置人工測試", "high", "touch"),
        ("放大文字或瀏覽器縮放後不遮蔽操作。", "縮放是常見無障礙使用方式。", "文字放大與縮放測試", "high", "web_ui"),
    ),
    "accessibility": (
        ("互動流程可只用鍵盤完成，焦點順序符合視覺與語意順序。", "鍵盤也是輔助科技的基礎。", "鍵盤端到端測試", "critical", "has_ui"),
        ("優先使用原生語意；補充屬性不可改寫已正確的原生角色。", "原生控制通常具較完整互通性。", "語意樹檢查", "high", "web_ui"),
        ("所有輸入有可程式判定的名稱、說明與錯誤關聯。", "鄰近文字不一定會被輔助科技連結。", "表單語意與螢幕閱讀器測試", "critical", "forms"),
        ("對比、焦點、狀態與重新流動依本次查證標準驗收。", "標準與實作支援可能變動。", "對比量測與人工走查", "high", "has_ui"),
    ),
    "states": (
        ("載入狀態說明正在等待的工作，長等待提供取消或離開。", "無限旋轉圖示不能傳達進度或出口。", "延遲注入測試", "high", "async_ui"),
        ("空狀態區分尚無資料、篩選無結果與權限不可見。", "不同原因需要不同下一步。", "三類空狀態截圖", "high", "data_ui"),
        ("錯誤訊息指出影響、可否重試與安全下一步，不暴露內部細節。", "可行動且不洩密的錯誤能降低重複操作。", "錯誤注入與內容審查", "critical", "has_ui"),
        ("部分成功要明列已完成與未完成項目，避免整批重送。", "模糊結果可能造成重複副作用。", "部分故障情境測試", "critical", "batch_action"),
    ),
    "content": (
        ("按鈕以動詞與具體結果命名，避免只寫確認。", "具體名稱能減少高風險誤按。", "內容清單走查", "medium", "has_ui"),
        ("錯誤內容不責怪使用者，並把技術追蹤碼與可讀訊息分離。", "技術細節與修復指引服務不同讀者。", "錯誤內容審查", "medium", "has_ui"),
        ("日期、時間、數字與單位依語系格式化並保留必要時區。", "格式誤解可能造成錯誤決策。", "多語系快照測試", "high", "localized_ui"),
        ("重要狀態使用短句直接說明，不依賴隱喻或行話。", "清楚內容可降低認知負擔。", "可讀性與領域詞彙審查", "medium", "has_ui"),
    ),
    "motion": (
        ("每個動效需有方向提示、狀態回饋或關係維持等明確目的。", "無目的動效增加干擾與效能成本。", "動效清冊與目的", "medium", "motion"),
        ("支援減少動態偏好，移除非必要位移與縮放。", "部分使用者會因大幅動態不適。", "偏好媒體查詢測試", "high", "motion"),
        ("可互動內容不在動效未完成前被鎖住，除非安全需要。", "動畫不應成為任務延遲。", "慢速動畫測試", "medium", "motion"),
        ("背景影片、自動輪播與持續動畫提供暫停。", "持續變動會妨礙閱讀與操作。", "暫停控制測試", "high", "continuous_motion"),
    ),
    "performance": (
        ("為核心流程設定真實裝置與網路條件下的體驗預算。", "實驗室高速環境不能代表使用者。", "指定環境效能測試", "high", "web_ui"),
        ("延後非核心視覺資源，不延後核心控制的可操作性。", "可見不等於可用，互動應優先。", "載入瀑布與互動時間", "high", "web_ui"),
        ("大型清單定義分頁或虛擬化門檻及鍵盤行為。", "效能最佳化不能破壞可定位與焦點。", "大資料量與鍵盤測試", "high", "large_list"),
        ("圖片提供正確尺寸、比例與替代內容策略。", "避免版面位移、頻寬浪費與資訊遺失。", "資源與無障礙稽核", "medium", "image_content"),
    ),
    "validation": (
        ("每個核心流程至少有正常、錯誤、權限拒絕與中斷恢復案例。", "多數體驗缺陷發生在非理想路徑。", "情境測試矩陣", "critical", "has_ui"),
        ("自動無障礙檢查只能當底線，仍需鍵盤與輔助科技人工測試。", "自動工具無法判斷完整互動語意。", "自動報告與人工紀錄", "high", "has_ui"),
        ("視覺回歸固定字型、視窗、資料與動效，並審查有意變更。", "不穩定基線會讓真實差異被噪音掩蓋。", "可重現截圖與批准紀錄", "medium", "visual_regression"),
        ("體驗驗收連到 UI、FR 與 TEST ID。", "獨立設計清單無法證明產品需求完成。", "追溯矩陣", "high", "has_ui"),
    ),
    "localization": (
        ("版面預留文字伸縮與不同書寫方向，不以固定字數截斷重要內容。", "翻譯長度與方向會改變版面。", "偽在地化測試", "medium", "localized_ui"),
        ("排序、搜尋與大小寫處理依語系需求定義。", "簡單字碼比較不等於使用者預期。", "語系資料測試", "high", "localized_ui"),
        ("翻譯字串保留完整句意，避免以程式片段拼接。", "語序與文法無法由片段通用組合。", "字串目錄審查", "medium", "localized_ui"),
        ("語言切換後保留安全狀態並明確處理未翻譯內容。", "切換不應遺失工作或混合未知語言。", "語言切換情境測試", "medium", "localized_ui"),
    ),
    "privacy": (
        ("敏感輸入旁說明用途、必要性與保存方式。", "使用者應在提供資料前理解後果。", "表單內容與資料政策對照", "high", "sensitive_ui"),
        ("遮罩顯示保留辨識所需最少資訊，揭露需明確操作。", "預設暴露完整資料會增加旁觀風險。", "敏感畫面走查", "high", "sensitive_ui"),
        ("分析與追蹤在體驗規格中列出事件目的和敏感欄位禁令。", "前端遙測常形成額外個資副本。", "事件 schema 審查", "critical", "analytics"),
        ("共享或匯出前預覽資料範圍、接收者與撤回限制。", "外部傳送通常不可完全復原。", "共享流程驗收", "critical", "data_export"),
    ),
}


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def atomic_write_json(path: Path, value: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as handle:
            json.dump(value, handle, ensure_ascii=False, indent=2, sort_keys=True)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    except BaseException:
        try:
            os.unlink(temporary)
        except FileNotFoundError:
            pass
        raise


SCHEMA_SQL = """
PRAGMA foreign_keys = ON;
CREATE TABLE metadata (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
) STRICT;
CREATE TABLE knowledge_item (
    id TEXT PRIMARY KEY,
    phase TEXT NOT NULL,
    domain TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    guidance TEXT NOT NULL,
    rationale TEXT NOT NULL,
    applies_when TEXT NOT NULL,
    avoid TEXT NOT NULL DEFAULT '',
    flags_json TEXT NOT NULL CHECK(json_valid(flags_json)),
    tags_json TEXT NOT NULL CHECK(json_valid(tags_json)),
    priority INTEGER NOT NULL CHECK(priority >= 0),
    runtime_check INTEGER NOT NULL CHECK(runtime_check IN (0, 1))
) STRICT;
CREATE TABLE discovery_question (
    id TEXT PRIMARY KEY,
    dimension TEXT NOT NULL,
    question TEXT NOT NULL,
    why_now TEXT NOT NULL,
    recommendation TEXT NOT NULL,
    options_json TEXT NOT NULL CHECK(json_valid(options_json)),
    safe_default TEXT NOT NULL,
    blocking_rule TEXT NOT NULL,
    ask_when TEXT NOT NULL,
    facts_to_research TEXT NOT NULL,
    flags_json TEXT NOT NULL CHECK(json_valid(flags_json)),
    tags_json TEXT NOT NULL CHECK(json_valid(tags_json)),
    priority INTEGER NOT NULL CHECK(priority >= 0)
) STRICT;
CREATE TABLE role_definition (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    purpose TEXT NOT NULL,
    activates_when TEXT NOT NULL,
    inputs_json TEXT NOT NULL CHECK(json_valid(inputs_json)),
    outputs_json TEXT NOT NULL CHECK(json_valid(outputs_json)),
    prohibitions_json TEXT NOT NULL CHECK(json_valid(prohibitions_json)),
    handoff_fields_json TEXT NOT NULL CHECK(json_valid(handoff_fields_json)),
    flags_json TEXT NOT NULL CHECK(json_valid(flags_json)),
    priority INTEGER NOT NULL CHECK(priority >= 0)
) STRICT;
CREATE TABLE output_section (
    id TEXT PRIMARY KEY,
    section_order INTEGER NOT NULL UNIQUE CHECK(section_order BETWEEN 0 AND 25),
    title TEXT NOT NULL UNIQUE,
    purpose TEXT NOT NULL,
    required INTEGER NOT NULL CHECK(required IN (0, 1)),
    activates_when TEXT NOT NULL,
    required_content_json TEXT NOT NULL CHECK(json_valid(required_content_json)),
    not_applicable_rule TEXT NOT NULL,
    owner_roles_json TEXT NOT NULL CHECK(json_valid(owner_roles_json)),
    validation_json TEXT NOT NULL CHECK(json_valid(validation_json)),
    flags_json TEXT NOT NULL CHECK(json_valid(flags_json)),
    priority INTEGER NOT NULL CHECK(priority >= 0)
) STRICT;
CREATE TABLE quality_gate (
    id TEXT PRIMARY KEY,
    phase TEXT NOT NULL,
    name TEXT NOT NULL,
    condition TEXT NOT NULL,
    evidence TEXT NOT NULL,
    severity TEXT NOT NULL CHECK(severity IN ('error', 'warning', 'advisory')),
    remediation TEXT NOT NULL,
    automated INTEGER NOT NULL CHECK(automated IN (0, 1)),
    flags_json TEXT NOT NULL CHECK(json_valid(flags_json)),
    tags_json TEXT NOT NULL CHECK(json_valid(tags_json)),
    priority INTEGER NOT NULL CHECK(priority >= 0)
) STRICT;
CREATE TABLE research_source (
    id TEXT PRIMARY KEY,
    domain TEXT NOT NULL,
    title TEXT NOT NULL,
    publisher TEXT NOT NULL,
    canonical_url TEXT NOT NULL UNIQUE CHECK(canonical_url LIKE 'https://%'),
    claim_scope TEXT NOT NULL,
    cannot_support TEXT NOT NULL,
    volatility TEXT NOT NULL CHECK(volatility IN ('low', 'medium', 'high')),
    refresh_rule TEXT NOT NULL,
    verification_steps TEXT NOT NULL,
    flags_json TEXT NOT NULL CHECK(json_valid(flags_json)),
    tags_json TEXT NOT NULL CHECK(json_valid(tags_json)),
    priority INTEGER NOT NULL CHECK(priority >= 0),
    runtime_check INTEGER NOT NULL CHECK(runtime_check = 1)
) STRICT;
CREATE TABLE trace_rule (
    id TEXT PRIMARY KEY,
    from_type TEXT NOT NULL,
    to_type TEXT NOT NULL,
    cardinality TEXT NOT NULL,
    applies_when TEXT NOT NULL,
    rationale TEXT NOT NULL,
    validation TEXT NOT NULL,
    severity TEXT NOT NULL CHECK(severity IN ('error', 'warning')),
    flags_json TEXT NOT NULL CHECK(json_valid(flags_json)),
    priority INTEGER NOT NULL CHECK(priority >= 0)
) STRICT;
CREATE TABLE ui_rule (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    platform TEXT NOT NULL CHECK(platform IN ('web', 'mobile', 'desktop', 'multi', 'any')),
    applies_when TEXT NOT NULL,
    guidance TEXT NOT NULL,
    rationale TEXT NOT NULL,
    states_json TEXT NOT NULL CHECK(json_valid(states_json)),
    evidence TEXT NOT NULL,
    standard_source_ids_json TEXT NOT NULL CHECK(json_valid(standard_source_ids_json)),
    flags_json TEXT NOT NULL CHECK(json_valid(flags_json)),
    tags_json TEXT NOT NULL CHECK(json_valid(tags_json)),
    priority INTEGER NOT NULL CHECK(priority >= 0)
) STRICT;
CREATE TABLE item_relation (
    from_id TEXT NOT NULL,
    to_id TEXT NOT NULL,
    relation_type TEXT NOT NULL,
    applies_when TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    PRIMARY KEY(from_id, to_id, relation_type)
) STRICT;
CREATE INDEX idx_knowledge_phase_domain ON knowledge_item(phase, domain, priority DESC, id);
CREATE INDEX idx_question_dimension ON discovery_question(dimension, priority DESC, id);
CREATE INDEX idx_gate_phase ON quality_gate(phase, priority DESC, id);
CREATE INDEX idx_source_domain ON research_source(domain, priority DESC, id);
CREATE INDEX idx_ui_category_platform ON ui_rule(category, platform, priority DESC, id);
CREATE INDEX idx_output_order ON output_section(section_order);
CREATE INDEX idx_relation_from ON item_relation(from_id, sort_order);
CREATE INDEX idx_relation_to ON item_relation(to_id, sort_order);
"""


EXPECTED_COLUMNS = {
    "metadata": ("key", "value"),
    "knowledge_item": ("id", "phase", "domain", "kind", "title", "guidance", "rationale", "applies_when", "avoid", "flags_json", "tags_json", "priority", "runtime_check"),
    "discovery_question": ("id", "dimension", "question", "why_now", "recommendation", "options_json", "safe_default", "blocking_rule", "ask_when", "facts_to_research", "flags_json", "tags_json", "priority"),
    "role_definition": ("id", "name", "purpose", "activates_when", "inputs_json", "outputs_json", "prohibitions_json", "handoff_fields_json", "flags_json", "priority"),
    "output_section": ("id", "section_order", "title", "purpose", "required", "activates_when", "required_content_json", "not_applicable_rule", "owner_roles_json", "validation_json", "flags_json", "priority"),
    "quality_gate": ("id", "phase", "name", "condition", "evidence", "severity", "remediation", "automated", "flags_json", "tags_json", "priority"),
    "research_source": ("id", "domain", "title", "publisher", "canonical_url", "claim_scope", "cannot_support", "volatility", "refresh_rule", "verification_steps", "flags_json", "tags_json", "priority", "runtime_check"),
    "trace_rule": ("id", "from_type", "to_type", "cardinality", "applies_when", "rationale", "validation", "severity", "flags_json", "priority"),
    "ui_rule": ("id", "category", "platform", "applies_when", "guidance", "rationale", "states_json", "evidence", "standard_source_ids_json", "flags_json", "tags_json", "priority"),
    "item_relation": ("from_id", "to_id", "relation_type", "applies_when", "sort_order"),
}

JSON_COLUMNS = {
    "knowledge_item": ("flags_json", "tags_json"),
    "discovery_question": ("options_json", "flags_json", "tags_json"),
    "role_definition": ("inputs_json", "outputs_json", "prohibitions_json", "handoff_fields_json", "flags_json"),
    "output_section": ("required_content_json", "owner_roles_json", "validation_json", "flags_json"),
    "quality_gate": ("flags_json", "tags_json"),
    "research_source": ("flags_json", "tags_json"),
    "trace_rule": ("flags_json",),
    "ui_rule": ("states_json", "standard_source_ids_json", "flags_json", "tags_json"),
}

FLAG_HINTS = {
    "HAS_UI": ("has_ui", "visual", "motion", "localized_ui", "sensitive_ui", "analytics", "data_export"),
    "HAS_DATA": ("has_data", "migration", "backup", "restore"),
    "HAS_API": ("has_api", "has_events", "external_integration"),
    "SENSITIVE": ("sensitive", "personal_data", "privacy"),
    "HIGH_SCALE": ("high_scale", "capacity"),
    "NEEDS_SCHEDULE": ("needs_schedule",),
    "NEEDS_LOOP": ("needs_loop",),
    "HIGH_RISK": ("high_risk", "critical_dependency"),
    "EXISTING_SYSTEM": ("existing_system", "brownfield", "migration"),
}

BANNED_SUBSTRING_HASHES = (
    (12, "6e5bf02ab2dd79c9cd4b317d521e6c284d3e751bb26f76ca4654bbdd3bd05e0b"),
    (11, "147cd7699380507cd7ca62ddbea85da932e382ad630377b199c1657465802290"),
    (13, "1f71ab92888e2dcafdd57b01ce3bea331702fa1ee1b82b6c02cf80e80fd320b0"),
    (9, "8f04397f36c27c1b3fb4065d03396e03ad122e38ef8258659d68d71b496c4e8b"),
    (14, "2cd9952cdee557fd47578bfb2d7134954a1cf5612393e50e259e4c40ae2f34e6"),
    (19, "d026f5f4987904ca9638ac4b5e6ce1209adc6a6eb6cca9ff782ca9deb90b0cd1"),
    (22, "eae93e87dd6070eb694b240c58e95ece67845f21f196975a19a8c38ce13db20b"),
)


def json_array(values: Iterable[Any]) -> str:
    normalized = sorted({str(value).strip() for value in values if str(value).strip()})
    return json.dumps(normalized, ensure_ascii=False, separators=(",", ":"))


def split_values(value: str) -> list[str]:
    return [item.strip() for item in re.split(r"[；;]", value) if item.strip()]


def flags_for(applies_when: str, domain: str = "") -> list[str]:
    haystack = f"{applies_when} {domain}".casefold()
    flags = {
        flag
        for flag, hints in FLAG_HINTS.items()
        if any(hint.casefold() in haystack for hint in hints)
    }
    if domain == "ui":
        flags.add("HAS_UI")
    return sorted(flags)


def banned_fingerprint(text: str) -> str:
    """以不可逆指紋攔截來源專屬字串，不把原名稱帶入獨立技能。"""

    folded = text.casefold()
    for width, expected in BANNED_SUBSTRING_HASHES:
        for offset in range(0, max(0, len(folded) - width + 1)):
            candidate = folded[offset : offset + width]
            if hashlib.sha256(candidate.encode("utf-8")).hexdigest() == expected:
                return expected
    return ""


def section_owners(number: int) -> list[str]:
    if number == 0:
        return ["ROLE-01", "ROLE-11", "ROLE-12"]
    if number == 19:
        return ["ROLE-03", "ROLE-11", "ROLE-12"]
    if number == 20:
        return ["ROLE-03", "ROLE-10", "ROLE-12"]
    if number == 21:
        return ["ROLE-10", "ROLE-11", "ROLE-12"]
    if number == 24:
        return ["ROLE-02", "ROLE-03", "ROLE-11"]
    if number == 25:
        return ["ROLE-04", "ROLE-05", "ROLE-11"]
    if number in {1, 2, 3, 4}:
        return ["ROLE-01", "ROLE-02", "ROLE-05"]
    if number in {5, 6}:
        return ["ROLE-05", "ROLE-10"]
    if number == 8:
        return ["ROLE-04", "ROLE-05", "ROLE-06", "ROLE-08"]
    if number == 22:
        return ["ROLE-06", "ROLE-08", "ROLE-11"]
    if number in {9, 10}:
        return ["ROLE-06", "ROLE-07", "ROLE-10"]
    if number in {11, 12, 14}:
        return ["ROLE-05", "ROLE-07", "ROLE-10"]
    if number == 13:
        return ["ROLE-05", "ROLE-07", "ROLE-10"]
    if number in {15, 16}:
        return ["ROLE-05", "ROLE-06", "ROLE-10"]
    if number in {7, 17, 23}:
        return ["ROLE-10", "ROLE-11"]
    if number == 18:
        return ["ROLE-02", "ROLE-03", "ROLE-07", "ROLE-10"]
    return ["ROLE-11", "ROLE-12"]


def severity_for_gate(seed_severity: str) -> str:
    return "error" if seed_severity in {"critical", "high"} else "warning" if seed_severity == "medium" else "advisory"


def build_rows() -> dict[str, list[tuple[Any, ...]]]:
    rows: dict[str, list[tuple[Any, ...]]] = {table: [] for table in DATA_TABLES}

    for domain in sorted(KNOWLEDGE_TOPICS):
        for sequence, (title, guidance, rationale, phase, applies_when, tags) in enumerate(KNOWLEDGE_TOPICS[domain], 1):
            rows["knowledge_item"].append(
                (
                    f"KI-{domain.upper()}-{sequence:03d}",
                    phase,
                    domain,
                    "principle",
                    title,
                    guidance,
                    rationale,
                    applies_when,
                    "不得把此通則當成免除專案證據與適用性判斷的固定答案。",
                    json_array(flags_for(applies_when, domain)),
                    json_array(tags),
                    100 - sequence,
                    0,
                )
            )

    dimension_counts: dict[str, int] = {}
    question_ids: list[tuple[str, str]] = []
    for global_order, (dimension, question, why_now, recommendation, safe_default, blocking, ask_when) in enumerate(DISCOVERY_QUESTIONS, 1):
        dimension_counts[dimension] = dimension_counts.get(dimension, 0) + 1
        identifier = f"DQ-{dimension.upper()}-{dimension_counts[dimension]:03d}"
        question_ids.append((identifier, dimension))
        blocking_rule = (
            "若未回答會改變範圍、授權、不可逆架構或安全邊界，必須停止並等待使用者決定。"
            if blocking
            else "未回答時只可採用已明示的可逆安全預設，並在規格中標記假設與重啟條件。"
        )
        rows["discovery_question"].append(
            (
                identifier,
                dimension,
                question,
                why_now,
                recommendation,
                json_array([]),
                safe_default,
                blocking_rule,
                ask_when,
                "先查既有專案、官方文件與已提供資料；能自行證實的事不得反問使用者。",
                json_array(flags_for(ask_when, dimension)),
                json_array((dimension, "decision")),
                200 - global_order,
            )
        )

    for index, (_alias, name, purpose, activates, inputs, outputs, handoff) in enumerate(ROLES, 1):
        rows["role_definition"].append(
            (
                f"ROLE-{index:02d}",
                name,
                purpose,
                activates,
                json_array(split_values(inputs)),
                json_array(split_values(outputs)),
                json_array(("不得保存或要求隱藏推理", "不得擴大使用者授權", "不得以角色意見取代證據與驗證")),
                json_array(split_values(handoff)),
                json_array(flags_for(activates)),
                130 - index,
            )
        )

    for number, title in enumerate(SECTION_TITLES):
        activates = "always"
        if number == 11:
            activates = "has_data_or_explain_not_applicable"
        elif number == 12:
            activates = "has_api_event_or_local_interface_contract"
        elif number == 13:
            activates = "has_ui_or_explain_not_applicable"
        elif number == 20:
            activates = "needs_schedule_or_needs_loop_or_explain_not_applicable"
        rows["output_section"].append(
            (
                f"OS-{number:02d}",
                number,
                title,
                SECTION_PURPOSES[number],
                1,
                activates,
                json_array(split_values(SECTION_CONTENT[number])),
                "章節必須保留；不適用時寫明專案事實、理由、重新啟用條件與受影響 ID，不得留白。",
                json_array(section_owners(number)),
                json_array(("章節存在且不空白", "ID 與追溯一致", "條件內容具理由與可驗收門檻")),
                json_array(flags_for(activates)),
                200 - number,
            )
        )

    phase_counts: dict[str, int] = {}
    for phase in sorted(GATE_CHECKS):
        for condition, evidence, seed_severity, automated, applies_when in GATE_CHECKS[phase]:
            phase_counts[phase] = phase_counts.get(phase, 0) + 1
            identifier = f"QG-{phase.upper()}-{phase_counts[phase]:03d}"
            rows["quality_gate"].append(
                (
                    identifier,
                    phase,
                    condition.rstrip("。")[:48],
                    condition,
                    evidence,
                    severity_for_gate(seed_severity),
                    f"回到 {phase} 階段最早受影響的工作單元修正，重新產生證據後再判定。",
                    int(bool(automated)),
                    json_array(flags_for(applies_when)),
                    json_array((phase, "gate")),
                    200 - phase_counts[phase],
                )
            )

    source_counts: dict[str, int] = {}
    for domain, publisher, title, url, volatility, refresh_rule, claim_scope in RESEARCH_SOURCES:
        source_counts[domain] = source_counts.get(domain, 0) + 1
        identifier = f"RS-{domain.upper()}-{source_counts[domain]:03d}"
        rows["research_source"].append(
            (
                identifier,
                domain,
                title,
                publisher,
                url,
                claim_scope,
                "不能單獨證明專案適用性、執行環境相容性、成本、安全性或來源未明示的推論。",
                volatility,
                refresh_rule,
                f"開啟官方入口，確認狀態、版本、發布或更新日期與適用範圍；{refresh_rule}",
                json_array(flags_for("runtime_check", domain)),
                json_array((domain, "official", "runtime-check")),
                200 - source_counts[domain],
                1,
            )
        )

    trace_counts: dict[tuple[str, str], int] = {}
    for from_type, to_type, minimum, rationale, applies_when, severity in TRACE_RULES:
        pair = (from_type, to_type)
        trace_counts[pair] = trace_counts.get(pair, 0) + 1
        rows["trace_rule"].append(
            (
                f"TR-{from_type}-{to_type}-{trace_counts[pair]:03d}",
                from_type,
                to_type,
                "one_or_more" if minimum >= 1 else "zero_or_more",
                applies_when,
                rationale,
                f"對每個適用的 {from_type}-NNN，至少解析並驗證 {minimum} 個已定義的 {to_type}-NNN 關聯。",
                severity,
                json_array(flags_for(applies_when)),
                200 - len(rows["trace_rule"]),
            )
        )

    ui_source_ids = [row[0] for row in rows["research_source"] if row[1] == "ui"]
    for category in sorted(UI_RULE_GROUPS):
        for sequence, (guidance, rationale, evidence, _seed_severity, applies_when) in enumerate(UI_RULE_GROUPS[category], 1):
            platform = "web" if category in {"accessibility", "responsive", "performance"} else "any"
            states = ("default", "loading", "empty", "error", "disabled") if category in {"flow", "interaction", "validation"} else ("default",)
            standard_ids = ui_source_ids if category in {"accessibility", "tokens", "color", "motion"} else []
            rows["ui_rule"].append(
                (
                    f"UIR-{category.upper()}-{sequence:03d}",
                    category,
                    platform,
                    applies_when,
                    guidance,
                    rationale,
                    json_array(states),
                    evidence,
                    json_array(standard_ids),
                    json_array(flags_for(applies_when, "ui")),
                    json_array((category, "ui")),
                    200 - sequence,
                )
            )

    dimension_to_section = {
        "product": "OS-02", "discovery": "OS-03", "research": "OS-08",
        "domain": "OS-05", "architecture": "OS-09", "data": "OS-11",
        "interface": "OS-12", "security": "OS-14", "privacy": "OS-14",
        "quality": "OS-07", "testing": "OS-17", "operations": "OS-15",
        "delivery": "OS-16", "collaboration": "OS-19", "ui": "OS-13",
        "recurring": "OS-20",
    }
    for order, (question_id, dimension) in enumerate(question_ids, 1):
        rows["item_relation"].append(
            (question_id, dimension_to_section.get(dimension, "OS-03"), "activates", "always", order)
        )

    for table in DATA_TABLES:
        rows[table] = sorted(rows[table], key=lambda row: tuple(str(value) for value in row))
    return rows


def compute_source_digest(rows: dict[str, list[tuple[Any, ...]]]) -> str:
    payload = {
        "generator_version": GENERATOR_VERSION,
        "knowledge_version": KNOWLEDGE_VERSION,
        "schema_version": SCHEMA_VERSION,
        "schema_columns": EXPECTED_COLUMNS,
        "schema_sql_sha256": hashlib.sha256(SCHEMA_SQL.encode("utf-8")).hexdigest(),
        "tables": rows,
    }
    canonical = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def insert_many(connection: sqlite3.Connection, table: str, rows: Iterable[tuple[Any, ...]]) -> None:
    columns = EXPECTED_COLUMNS[table]
    placeholders = ",".join("?" for _ in columns)
    connection.executemany(
        f'INSERT INTO "{table}" ({",".join(columns)}) VALUES ({placeholders})',
        list(rows),
    )


def populate(connection: sqlite3.Connection) -> tuple[dict[str, int], str]:
    rows = build_rows()
    source_digest = compute_source_digest(rows)
    metadata = {
        "schema_version": SCHEMA_VERSION,
        "knowledge_version": KNOWLEDGE_VERSION,
        "content_language": "zh-TW",
        "generator_version": GENERATOR_VERSION,
        "source_digest": source_digest,
        "license_expression": LICENSE_EXPRESSION,
        "build_mode": "deterministic",
    }
    insert_many(connection, "metadata", sorted(metadata.items()))
    for table in DATA_TABLES:
        insert_many(connection, table, rows[table])
    counts = {
        table: int(connection.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0])
        for table in ALL_TABLES
    }
    return counts, source_digest


def verify_json_arrays(connection: sqlite3.Connection, errors: list[str]) -> None:
    for table, columns in JSON_COLUMNS.items():
        for column in columns:
            for identifier, raw in connection.execute(f'SELECT id, "{column}" FROM "{table}"'):
                try:
                    value = json.loads(raw)
                except json.JSONDecodeError:
                    errors.append(f"{table}.{column} 的 {identifier} 不是合法 JSON")
                    continue
                if not isinstance(value, list):
                    errors.append(f"{table}.{column} 的 {identifier} 必須是 array")
                else:
                    canonical_items = [
                        json.dumps(item, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
                        for item in value
                    ]
                    if canonical_items != sorted(set(canonical_items)):
                        errors.append(f"{table}.{column} 的 {identifier} 必須排序且去重")


def verify_database(db_path: Path, manifest_path: Path | None = None) -> dict[str, Any]:
    if not db_path.is_file():
        raise RuntimeError(f"找不到知識庫：{db_path}")
    errors: list[str] = []
    connection = sqlite3.connect(db_path.resolve().as_uri() + "?mode=ro", uri=True)
    try:
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA query_only = ON")
        integrity = connection.execute("PRAGMA integrity_check").fetchone()[0]
        if integrity != "ok":
            errors.append(f"integrity_check={integrity}")
        foreign_key_errors = connection.execute("PRAGMA foreign_key_check").fetchall()
        if foreign_key_errors:
            errors.append(f"foreign_key_check={len(foreign_key_errors)}")
        tables = {
            row[0]
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
            )
        }
        missing = sorted(set(ALL_TABLES) - tables)
        extra = sorted(tables - set(ALL_TABLES))
        if missing:
            errors.append(f"缺少資料表：{', '.join(missing)}")
        if extra:
            errors.append(f"出現契約外資料表：{', '.join(extra)}")
        for table, expected in EXPECTED_COLUMNS.items():
            if table not in tables:
                continue
            actual = tuple(row[1] for row in connection.execute(f'PRAGMA table_info("{table}")'))
            if actual != expected:
                errors.append(f"{table} 欄位不符：{actual}")
        counts = {
            table: int(connection.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0])
            for table in ALL_TABLES if table in tables
        }
        metadata = dict(connection.execute("SELECT key, value FROM metadata")) if "metadata" in tables else {}
        expected_metadata = {
            "schema_version", "knowledge_version", "content_language", "generator_version",
            "source_digest", "license_expression", "build_mode",
        }
        if set(metadata) != expected_metadata:
            errors.append(f"metadata 鍵不符：{sorted(set(metadata) ^ expected_metadata)}")
        if metadata.get("schema_version") != SCHEMA_VERSION:
            errors.append("schema_version 不符")
        if metadata.get("knowledge_version") != KNOWLEDGE_VERSION:
            errors.append("knowledge_version 不符")
        if metadata.get("content_language") != "zh-TW":
            errors.append("content_language 必須是 zh-TW")
        if metadata.get("build_mode") != "deterministic":
            errors.append("build_mode 必須是 deterministic")
        if int(connection.execute("PRAGMA user_version").fetchone()[0]) != 10000:
            errors.append("PRAGMA user_version 不符")
        if sum(counts.get(table, 0) for table in DATA_TABLES) < 250:
            errors.append("知識資料少於 250 筆")
        if "role_definition" in tables:
            role_ids = [row[0] for row in connection.execute("SELECT id FROM role_definition ORDER BY id")]
            if role_ids != [f"ROLE-{number:02d}" for number in range(1, 13)]:
                errors.append("角色 ID 必須完整涵蓋 ROLE-01 至 ROLE-12")
        if "output_section" in tables:
            sections = list(connection.execute("SELECT id, section_order FROM output_section ORDER BY section_order"))
            if [(row[0], row[1]) for row in sections] != [(f"OS-{number:02d}", number) for number in range(26)]:
                errors.append("輸出章節必須完整涵蓋 OS-00 至 OS-25")
        if "research_source" in tables:
            invalid_sources = connection.execute(
                "SELECT id FROM research_source WHERE canonical_url NOT LIKE 'https://%' OR runtime_check <> 1 "
                "OR canonical_url LIKE '%google.com/search%' OR canonical_url LIKE '%bing.com/search%'"
            ).fetchall()
            if invalid_sources:
                errors.append(f"研究來源入口或 runtime_check 不合法：{len(invalid_sources)}")
        if set(JSON_COLUMNS) <= tables:
            verify_json_arrays(connection, errors)
        identifiers: set[str] = set()
        for table in DATA_TABLES:
            if table not in tables or table == "item_relation":
                continue
            for row in connection.execute(f'SELECT id FROM "{table}"'):
                if row[0] in identifiers:
                    errors.append(f"跨表 ID 重複：{row[0]}")
                identifiers.add(row[0])
        if "item_relation" in tables:
            for relation in connection.execute("SELECT from_id, to_id FROM item_relation"):
                if relation[0] not in identifiers or relation[1] not in identifiers:
                    errors.append(f"關係端點不存在：{relation[0]} -> {relation[1]}")
        text_parts: list[str] = []
        for table in DATA_TABLES:
            if table not in tables:
                continue
            columns = [row[1] for row in connection.execute(f'PRAGMA table_info("{table}")') if row[2] == "TEXT"]
            for column in columns:
                text_parts.extend(str(row[0]) for row in connection.execute(f'SELECT "{column}" FROM "{table}"'))
        joined_text = "\n".join(text_parts)
        matched_fingerprint = next((value for part in text_parts if (value := banned_fingerprint(part))), "")
        if matched_fingerprint:
            errors.append(f"資料庫含來源專案痕跡指紋：{matched_fingerprint[:12]}")
        if re.search(r"(?i)\b[A-Z]:[\\/]", joined_text):
            errors.append("資料庫含絕對機器路徑")
        if "{{" in joined_text or "}}" in joined_text:
            errors.append("資料庫含未替換模板標記")
    finally:
        connection.close()

    database_sha256 = sha256_file(db_path)
    if manifest_path is not None:
        if not manifest_path.is_file():
            errors.append(f"找不到 manifest：{manifest_path}")
        else:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            required_manifest = {
                "schema_version", "knowledge_version", "database_file", "database_sha256",
                "source_digest", "row_counts",
            }
            missing_manifest = required_manifest - set(manifest)
            if missing_manifest:
                errors.append(f"manifest 缺少欄位：{sorted(missing_manifest)}")
            if manifest.get("schema_version") != SCHEMA_VERSION:
                errors.append("manifest schema_version 不符")
            if manifest.get("knowledge_version") != KNOWLEDGE_VERSION:
                errors.append("manifest knowledge_version 不符")
            if manifest.get("database_file") != db_path.name:
                errors.append("manifest database_file 不符")
            if manifest.get("database_sha256") != database_sha256:
                errors.append("manifest database_sha256 不符")
            if manifest.get("source_digest") != metadata.get("source_digest"):
                errors.append("manifest source_digest 不符")
            if manifest.get("row_counts") != counts:
                errors.append("manifest row_counts 不符")
    return {
        "valid": not errors,
        "errors": errors,
        "schema_version": metadata.get("schema_version"),
        "knowledge_version": metadata.get("knowledge_version"),
        "source_digest": metadata.get("source_digest"),
        "row_counts": counts,
        "content_total": sum(counts.get(table, 0) for table in DATA_TABLES),
        "database_sha256": database_sha256,
    }


def build_database(db_path: Path, manifest_path: Path) -> dict[str, Any]:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary_name = tempfile.mkstemp(prefix=".knowledge.", suffix=".db.tmp", dir=db_path.parent)
    os.close(descriptor)
    temporary = Path(temporary_name)
    try:
        connection = sqlite3.connect(temporary)
        try:
            connection.execute("PRAGMA page_size = 4096")
            connection.execute("PRAGMA auto_vacuum = NONE")
            connection.execute("PRAGMA journal_mode = DELETE")
            connection.execute("PRAGMA synchronous = FULL")
            connection.execute("PRAGMA application_id = 1397769539")
            connection.executescript(SCHEMA_SQL)
            counts, source_digest = populate(connection)
            connection.execute("PRAGMA user_version = 10000")
            connection.commit()
            connection.execute("VACUUM")
            connection.commit()
        finally:
            connection.close()
        with temporary.open("r+b") as handle:
            os.fsync(handle.fileno())
        preliminary = verify_database(temporary)
        if not preliminary["valid"]:
            raise RuntimeError("；".join(preliminary["errors"]))
        os.replace(temporary, db_path)
        manifest = {
            "schema_version": SCHEMA_VERSION,
            "knowledge_version": KNOWLEDGE_VERSION,
            "database_file": db_path.name,
            "database_sha256": sha256_file(db_path),
            "source_digest": source_digest,
            "row_counts": counts,
        }
        atomic_write_json(manifest_path, manifest)
        result = verify_database(db_path, manifest_path)
        if not result["valid"]:
            raise RuntimeError("；".join(result["errors"]))
        return result
    finally:
        try:
            temporary.unlink()
        except FileNotFoundError:
            pass


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="建立或驗證原創規格知識 SQLite")
    parser.add_argument("--output", type=Path, default=DEFAULT_DB, help="知識庫輸出路徑")
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST, help="manifest 輸出路徑")
    parser.add_argument("--check", action="store_true", help="只驗證現有知識庫與 manifest")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        db_path = args.output.resolve()
        manifest_path = args.manifest.resolve()
        result = verify_database(db_path, manifest_path) if args.check else build_database(db_path, manifest_path)
        print(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True))
        return 0 if result["valid"] else 1
    except (OSError, sqlite3.Error, RuntimeError, ValueError, json.JSONDecodeError) as exc:
        print(f"錯誤：{exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
