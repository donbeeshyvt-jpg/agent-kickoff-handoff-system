#!/usr/bin/env python3
"""對單一完整程式規格書執行可重複的機械驗證。"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
import tempfile
from collections import Counter
from datetime import date, datetime, timedelta
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlsplit


def configure_stdio() -> None:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")


configure_stdio()

REQUIRED_FRONTMATTER = (
    "spec_schema_version",
    "project_name",
    "spec_revision",
    "supersedes",
    "spec_status",
    "generated_at",
    "research_mode",
    "research_as_of",
    "research_acceptance_ref",
    "language",
    "output_contract",
    "implementation_mode",
    "ui_scope",
    "interaction_modes",
    "has_data",
    "has_api",
    "needs_schedule",
    "needs_loop",
    "sensitive",
    "high_scale",
    "existing_system",
    "risk_level",
    "scope_fingerprint",
)
EXPECTED_SECTIONS = {
    0: "文件使用契約",
    1: "決策摘要",
    2: "問題、目標與成功標準",
    3: "範圍、非目標、假設與限制",
    4: "利害關係人、角色與核心情境",
    5: "詞彙、領域規則與狀態模型",
    6: "功能需求與驗收範例",
    7: "非功能需求與服務目標",
    8: "研究快照與技術選型",
    9: "系統上下文與架構",
    10: "模組、邊界與目錄藍圖",
    11: "資料設計、遷移與生命週期",
    12: "介面、API、事件與錯誤契約",
    13: "使用者體驗與視覺系統",
    14: "安全、隱私與威脅模型",
    15: "可觀測性、可靠性與營運",
    16: "建置、環境、部署與供應鏈",
    17: "測試策略與證據",
    18: "實作順序與垂直切片工單",
    19: "多角色協作與續作協定",
    20: "週期性工程建議",
    21: "追溯矩陣",
    22: "風險、決策與開放項",
    23: "完成定義與最終驗收",
    24: "給實作代理的完整執行指令",
    25: "來源與查證紀錄",
}
PREFIX_SECTIONS = {
    "GOAL": {2},
    "ACT": {4},
    "UC": {4},
    "DOM": {5},
    "ASM": {3},
    "FR": {6},
    "NFR": {7},
    "ADR": {1, 8, 9, 22},
    "MOD": {10},
    "DATA": {11},
    "API": {12},
    "EVT": {12},
    "CLI": {12},
    "UI": {13},
    "SEC": {14},
    "OPS": {15, 16, 20},
    "TEST": {17},
    "SLICE": {18},
    "FLOW": {10},
    "ASSET": {10, 11, 13, 16},
    "ROLE": {19},
    "WU": {19},
    "FND": {22},
    "QG": {17, 23},
    "REQUEST": {19, 22, 24},
    "APPROVED": {19, 22, 24},
    "TASK": {18, 19},
    "LOOP": {20},
    "RISK": {22},
    "SRC": {25},
}
CORE_PREFIXES = ("GOAL", "ACT", "UC", "DOM", "FR", "NFR", "MOD", "TEST", "SLICE", "SRC")
STANDARD_PREFIXES = tuple(prefix for prefix in PREFIX_SECTIONS if prefix != "ROLE")
PREFIX_ALTERNATION = "|".join(sorted(PREFIX_SECTIONS, key=len, reverse=True))
STANDARD_PREFIX_ALTERNATION = "|".join(sorted(STANDARD_PREFIXES, key=len, reverse=True))
RAW_ID_RE = re.compile(rf"\b(?:{PREFIX_ALTERNATION})-\d+\b")
ID_RE = re.compile(
    rf"\b(?:(?:{STANDARD_PREFIX_ALTERNATION})-(?!0+\b)\d{{3,}}|ROLE-(?:0[1-9]|1[0-2]))\b"
)
STANDARD_SHORT_ID_RE = re.compile(rf"\b(?:{STANDARD_PREFIX_ALTERNATION})-\d{{1,2}}\b")
ROLE_TOKEN_RE = re.compile(r"\bROLE-\d+\b")
# 主章契約只接受 H2；小節如「### 0.1」與「## 0.1」不得被誤判成第 0 章。
HEADING_RE = re.compile(
    r"^##[ \t]+(?:第[ \t]*)?(\d{1,2})(?:(?:[、:：-][ \t]*)|(?:[.．][ \t]+)|[ \t]+)(.+?)[ \t]*$"
)
URL_RE = re.compile(r"https://[^\s)>\]}]+", re.IGNORECASE)
DATE_RE = re.compile(r"\b(20\d{2}-\d{2}-\d{2})\b")
CANONICAL_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
RFC3339_DATETIME_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$"
)
CHECKED_DATE_RE = re.compile(r"查證(?:日|日期)?\s*[:：]\s*(20\d{2}-\d{2}-\d{2})")
PLACEHOLDER_PATTERNS = (
    ("TEMPLATE_CONTROL", re.compile(r"TEMPLATE_CONTROL", re.IGNORECASE)),
    ("PLACEHOLDER_EN", re.compile(r"(?im)^\s*(?:[-*+]\s*)?(?:TODO|TBD|FIXME|XXX)(?:\s*[:：-]|\s*$)")),
    (
        "PLACEHOLDER_ZH",
        re.compile(
            r"(?im)(?:^\s*(?:[-*+]\s*)?|(?<=\|)\s*)"
            r"(?:待補(?:充|完)?|待確認|尚待決定|之後再說|先略|未完成)"
            r"(?=\s*(?:\||$))"
        ),
    ),
    ("PLACEHOLDER_BRACES", re.compile(r"\{\{[^{}\n]+\}\}|\[\[(?:填寫|待補|placeholder)[^\]]*\]\]", re.IGNORECASE)),
    ("PLACEHOLDER_ANGLE", re.compile(r"<(?:請填|填寫|placeholder|project-name)[^>]*>", re.IGNORECASE)),
    ("PLACEHOLDER_QUESTION", re.compile(r"\?\?\?+|＿{3,}|_{4,}")),
)

LOOP_CRITERIA = (
    "工作反覆再生",
    "單次不足以維持成果",
    "控制器跨工作階段自行執行、驗證與推進",
)
# `online_current` 的 ready 規格必須在驗證當日重驗。這個上限只保留給
# 非 ready 的診斷／草稿 API，不能用來放寬發布契約。
MAX_RESEARCH_AGE_DAYS = 30
INTERACTION_MODE_TOKENS = {
    "web",
    "mobile",
    "desktop",
    "cli",
    "tui",
    "voice",
    "embedded",
    "keyboard",
    "touch",
}
PRIMARY_INTERACTION_MODES = {
    "web",
    "mobile",
    "desktop",
    "cli",
    "tui",
    "voice",
    "embedded",
}

CLI_MODE_RE = re.compile(
    r"(?:\bCLI\b|\bterminal\b|\bconsole\b|\bcommand[\s_-]*line\b|命令列)",
    re.IGNORECASE,
)
CLI_REQUIRED_FIELDS = (
    "command",
    "subcommands",
    "arguments",
    "options",
    "config_precedence",
    "stdout",
    "stderr",
    "exit_codes",
    "cancellation_signals",
    "partial_results",
    "machine_schema",
    "schema_version",
    "deterministic_order",
    "atomic_output",
    "existing_output_cleanup",
    "path",
    "encoding",
    "symlink_junction_boundary",
    "case_reserved_long_paths",
    "offline",
    "tty_pipe_color",
    "windows",
    "macos",
    "linux",
    "nfr",
    "tests",
)

# 這些前綴另有逐 ID 結構化契約驗證；同一 ID 可合理出現在畫面地圖、
# 詳細標題與驗收表。通用 primary 檢查只確認至少一個合法定義位置，
# 重複／衝突的 canonical 契約列交給 validate_structured_contract 拒絕。
STRUCTURED_PRIMARY_PREFIXES = {"UI", "SEC", "LOOP"}

ROLE_TABLE_SCHEMA = {
    "id": ("角色", "ROLE", "ROLE ID", "ID"),
    "responsibility": ("責任", "responsibility"),
    "inputs": ("輸入", "inputs"),
    "outputs": ("產出", "outputs"),
    "authority": ("可決定", "authority"),
    "escalation": ("必須升級", "escalation"),
    "verification": ("驗證", "verification"),
}

TRACE_HEADER_ALIASES = {
    "goal": ("GOAL", "目標"),
    "requirement": ("FR/NFR", "FR／NFR", "需求", "需求 ID"),
    "test": ("TEST", "測試"),
    "slice": ("SLICE", "切片"),
}

ROLE_EXPECTED_CAPABILITIES = {
    "ROLE-01": ("意圖", "intent"),
    "ROLE-02": ("任務架構", "任務拆解", "task architecture", "decomposition"),
    "ROLE-03": ("排程", "路由", "scheduling", "routing"),
    "ROLE-04": ("研究治理", "研究", "research governance"),
    "ROLE-05": ("領域", "domain research"),
    "ROLE-06": ("方案", "策略", "solution strategy"),
    "ROLE-07": ("實作", "規格整合", "implementation"),
    "ROLE-08": ("反方", "紅隊", "adversarial", "red team"),
    "ROLE-09": ("除錯", "debug"),
    "ROLE-10": ("驗收", "驗證", "verification"),
    "ROLE-11": ("綜合", "發布", "synthesis"),
    "ROLE-12": ("記憶", "交接", "memory"),
}

BASE_GOVERNANCE_PATHS = (
    "AGENTS.md",
    "docs/00_AI_CONTEXT_INDEX.md",
    "docs/PROJECT_VISION.md",
    "docs/INTENT_TRACE.md",
    "docs/CONVERSATION_LOG.md",
    "docs/HANDOFF.md",
    "docs/TASKS.md",
    "docs/REQUIREMENTS.md",
    "docs/ARCHITECTURE.md",
    "docs/DEV_LOG.md",
    "docs/features/NNN-*/spec.md",
    "docs/features/NNN-*/plan.md",
    "docs/features/NNN-*/tasks.md",
    "docs/DECISION_LOG.md",
    "docs/CODE_INDEX.md",
    "docs/TEST_REPORT.md",
    "docs/SELF_CHECK.md",
    "docs/REQUEST_LOG.md",
    "docs/GOLDEN_RULES.md",
    "docs/ENTROPY_LOG.md",
)
LOOP_GOVERNANCE_PATHS = (
    "docs/loops/LOOP_PORTFOLIO.md",
    "docs/loops/LOOP-NNN.md",
    "docs/loops/STATE-NNN.md",
)

GOVERNANCE_TABLE_SCHEMA = {
    "path": ("固定交換路徑", "canonical path", "path"),
    "purpose": ("用途/契約", "用途／契約", "purpose/contract"),
    "truth_source": ("唯一真相來源", "source of truth"),
    "mode": ("映射模式", "mapping mode"),
    "validation": ("同步驗證/hash", "同步驗證／hash", "sync validation/hash"),
}

SECRET_PATTERNS = (
    (
        "SECRET_PRIVATE_KEY",
        "PEM／OpenSSH 私鑰",
        re.compile(
            r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY(?: BLOCK)?-----",
            re.IGNORECASE,
        ),
    ),
    ("SECRET_TOKEN", "GitHub token", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{36,}\b")),
    ("SECRET_TOKEN", "AWS access key", re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b")),
    ("SECRET_TOKEN", "Google API key", re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b")),
    ("SECRET_TOKEN", "Slack token", re.compile(r"\bxox[baprs]-[0-9A-Za-z-]{20,}\b")),
    ("SECRET_TOKEN", "Stripe live secret", re.compile(r"\bsk_live_[0-9A-Za-z]{16,}\b")),
    ("SECRET_TOKEN", "OpenAI API key", re.compile(r"\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b")),
)

# 結構化條件契約的欄名是規格 schema；別名只處理中英文與全半形差異，
# 不以全文關鍵字推測欄位存在。
LOOP_TABLE_SCHEMA = {
    "id": ("ID", "LOOP ID"),
    "purpose": ("目的", "purpose"),
    "non_goals": ("非目標", "non-goals"),
    "owner": ("owner", "負責人"),
    "related": ("關聯 OPS/RISK", "關聯 OPS／RISK", "related OPS/RISK"),
    "discovery_trust": ("發現來源/信任", "發現來源／信任", "discovery source/trust"),
    "trigger": ("觸發/cadence", "觸發／cadence", "trigger/cadence"),
    "catchup_overlap": ("漏跑/重疊", "漏跑／重疊", "catchup/overlap"),
    "preconditions": ("前置", "preconditions"),
    "state": ("狀態/cursor/checkpoint", "狀態／cursor／checkpoint", "state/cursor/checkpoint"),
    "writer": ("writer/CAS/lease", "writer／CAS／lease"),
    "dedup": ("去重/idempotency/reopen", "去重／idempotency／reopen", "dedup/idempotency/reopen"),
    "action": ("允許動作", "allowed actions"),
    "prohibited": ("禁止動作", "prohibited actions"),
    "verification": ("驗證", "verification"),
    "budget": ("預算/上限", "預算／上限", "budget/limit"),
    "human_gate": ("人類 gate", "人工 gate", "human gate"),
    "circuit_breaker": ("circuit breaker", "熔斷"),
    "observability": ("觀測/指標", "觀測／指標", "observability/metrics"),
    "escalation": ("升級", "escalation"),
    "stop_retire": ("停止/退役", "停止／退役", "stop/retire"),
    "degrade_manual": ("降級/人工 fallback", "降級／人工 fallback", "degrade/manual fallback"),
    "nfr": ("NFR", "NFR ID"),
    "test": ("TEST", "TEST ID"),
}

SCHEDULE_TABLE_SCHEMA = {
    "id": ("ID", "OPS ID"),
    "kind": ("類型", "kind"),
    "trigger": ("觸發/時區", "觸發／時區", "trigger/timezone"),
    "owner": ("由誰執行", "owner"),
    "action": ("固定步驟或通知", "steps/notification"),
    "idempotency": ("冪等/去重", "冪等／去重", "idempotency/dedup"),
    "evidence": ("證據", "evidence"),
    "failure": ("失敗/漏跑處理", "失敗／漏跑處理", "failure/missed-run"),
    "nfr": ("NFR", "NFR ID"),
    "test": ("TEST", "TEST ID"),
}

UI_TABLE_SCHEMA = {
    "id": ("UI ID", "ID"),
    "flow": ("流程/資訊架構/導覽", "流程／資訊架構／導覽", "flow/ia/navigation"),
    "tokens": ("設計 token", "design tokens"),
    "responsive": ("響應式/斷點", "響應式／斷點", "responsive/breakpoints"),
    "keyboard": ("鍵盤/焦點", "鍵盤／焦點", "keyboard/focus"),
    "contrast": ("對比", "contrast"),
    "semantics": ("語意/aria/輔助科技", "語意／aria／輔助科技", "semantics/aria/at"),
    "loading": ("載入", "loading"),
    "empty": ("空狀態", "empty"),
    "error": ("錯誤狀態", "error"),
    "disabled": ("停用", "disabled"),
    "nfr": ("NFR", "NFR ID"),
    "test": ("TEST", "TEST ID"),
}

SENSITIVE_TABLE_SCHEMA = {
    "id": ("SEC ID", "ID"),
    "classification": ("資料/資產分級", "資料／資產分級", "data/asset classification"),
    "purpose": ("處理目的", "purpose"),
    "threat": ("威脅/濫用", "威脅／濫用", "threat/abuse"),
    "control": ("控制", "controls"),
    "lifecycle": ("保留/刪除", "保留／刪除", "retention/deletion"),
    "authorization": ("授權/拒絕", "授權／拒絕", "authorization/denial"),
    "residual": ("殘餘風險", "residual risk"),
    "nfr": ("NFR", "NFR ID"),
    "test": ("TEST", "TEST ID"),
}

SCALE_TABLE_SCHEMA = {
    "id": ("NFR ID", "ID"),
    "metric": ("指標", "metric"),
    "threshold": ("數值門檻", "numeric threshold"),
    "load": ("負載/環境", "負載／環境", "load/environment"),
    "window": ("百分位/窗口", "百分位／窗口", "percentile/window"),
    "capacity": ("容量/成長", "容量／成長", "capacity/growth"),
    "degradation": ("降級/停止", "降級／停止", "degradation/stop"),
    "evidence": ("量測/證據", "量測／證據", "measurement/evidence"),
    "test": ("TEST", "TEST ID"),
}

EXISTING_TABLE_SCHEMA = {
    "id": ("ADR ID", "ID"),
    "current": ("現況基線", "current baseline"),
    "consumer": ("消費者/依賴", "消費者／依賴", "consumers/dependencies"),
    "compatibility": ("相容策略", "compatibility"),
    "migration": ("遷移/切換", "遷移／切換", "migration/cutover"),
    "recovery": ("回復/回滾", "回復／回滾", "recovery/rollback"),
    "nfr": ("NFR", "NFR ID"),
    "test": ("TEST", "TEST ID"),
}


def issue(code: str, message: str, line: int | None = None, section: int | None = None) -> dict[str, Any]:
    value: dict[str, Any] = {"code": code, "message": message}
    if line is not None:
        value["line"] = line
    if section is not None:
        value["section"] = section
    return value


def parse_scalar(raw: str) -> Any:
    value = raw.strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
        return value[1:-1]
    lower = value.lower()
    if lower in {"true", "false"}:
        return lower == "true"
    if lower in {"null", "~"}:
        return None
    return value


def parse_frontmatter(text: str) -> tuple[dict[str, Any], int, list[dict[str, Any]]]:
    errors: list[dict[str, Any]] = []
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        return {}, 0, [issue("FM_MISSING", "檔案必須以 YAML frontmatter 開始", 1)]
    end = next((index for index in range(1, len(lines)) if lines[index].strip() == "---"), None)
    if end is None:
        return {}, 0, [issue("FM_UNCLOSED", "frontmatter 缺少結束分隔線", 1)]
    values: dict[str, Any] = {}
    for index, line in enumerate(lines[1:end], 2):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if ":" not in line or line.startswith((" ", "\t", "-")):
            errors.append(issue("FM_UNSUPPORTED", "frontmatter 只允許單層 key: value", index))
            continue
        key, raw = line.split(":", 1)
        key = key.strip()
        if not re.fullmatch(r"[a-z][a-z0-9_]*", key):
            errors.append(issue("FM_KEY", f"frontmatter 鍵名不合法：{key}", index))
            continue
        if key in values:
            errors.append(issue("FM_DUPLICATE", f"frontmatter 鍵重複：{key}", index))
            continue
        values[key] = parse_scalar(raw)
    return values, end + 1, errors


def _mask_preserving_newlines(value: str) -> str:
    """以空白遮蔽不可作為契約的內容，同時保留位移與行號。"""

    return "".join("\n" if character == "\n" else "\r" if character == "\r" else " " for character in value)


def normative_markdown_view(text: str) -> str:
    """建立具規範效力的 Markdown 視圖。

    fenced／indented code 與 HTML comment 在渲染結果中不是規格正文，不能用來
    滿足章節、ID、表格、追溯或治理契約。遮蔽後仍保留每個字元與換行位置，
    因此錯誤行號可對回原始檔。
    """

    # 先遮蔽註解；否則註解內的假 fence 可能錯誤改變 fence parser 狀態。
    masked = re.sub(
        r"<!--[\s\S]*?(?:-->|\Z)",
        lambda match: _mask_preserving_newlines(match.group(0)),
        text,
    )
    output: list[str] = []
    fence_character = ""
    fence_length = 0
    opener_re = re.compile(r"^( {0,3})(`{3,}|~{3,})([^\r\n]*)(\r?\n)?$")
    for line in masked.splitlines(keepends=True):
        if fence_character:
            closing = re.match(
                rf"^ {{0,3}}{re.escape(fence_character)}{{{fence_length},}}[ \t]*(?:\r?\n)?$",
                line,
            )
            output.append(_mask_preserving_newlines(line))
            if closing:
                fence_character = ""
                fence_length = 0
            continue

        opener = opener_re.match(line)
        if opener:
            marker = opener.group(2)
            info = opener.group(3)
            # CommonMark 的 backtick info string 不可再含 backtick；不合法者是正文。
            if marker[0] == "~" or "`" not in info:
                fence_character = marker[0]
                fence_length = len(marker)
                output.append(_mask_preserving_newlines(line))
                continue
        # 頂層四空白／tab 行是 indented code；本規格的正式表格與標題禁止縮排。
        if re.match(r"^(?: {4,}|\t)", line) and line.strip():
            output.append(_mask_preserving_newlines(line))
            continue
        output.append(line)
    return "".join(output)


def parse_sections(text: str, body_start_line: int) -> tuple[dict[int, dict[str, Any]], list[int]]:
    lines = text.splitlines()
    headings: list[tuple[int, int, str]] = []
    for index in range(body_start_line, len(lines)):
        line = lines[index]
        match = HEADING_RE.match(line)
        if match:
            headings.append((index, int(match.group(1)), match.group(2).strip()))
    sections: dict[int, dict[str, Any]] = {}
    order: list[int] = []
    for offset, (line_index, number, title) in enumerate(headings):
        end = headings[offset + 1][0] if offset + 1 < len(headings) else len(lines)
        content = "\n".join(lines[line_index + 1 : end]).strip()
        if number not in sections:
            sections[number] = {
                "title": title,
                "content": content,
                "line": line_index + 1,
                "end_line": end,
            }
        order.append(number)
    return sections, order


def parse_date(value: Any, field: str, errors: list[dict[str, Any]]) -> date | None:
    raw = str(value)
    if CANONICAL_DATE_RE.fullmatch(raw) is None:
        errors.append(issue("FM_DATE", f"{field} 必須是 canonical YYYY-MM-DD"))
        return None
    try:
        return date.fromisoformat(raw)
    except (TypeError, ValueError):
        errors.append(issue("FM_DATE", f"{field} 必須是 YYYY-MM-DD"))
        return None


def parse_datetime(value: Any, errors: list[dict[str, Any]]) -> datetime | None:
    raw = str(value)
    if RFC3339_DATETIME_RE.fullmatch(raw) is None:
        errors.append(issue("FM_DATETIME", "generated_at 必須是含秒與時區的 RFC 3339 日期時間"))
        return None
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except (TypeError, ValueError):
        errors.append(issue("FM_DATETIME", "generated_at 必須是含時區的 ISO 8601 日期時間"))
        return None
    if parsed.tzinfo is None:
        errors.append(issue("FM_TIMEZONE", "generated_at 必須包含時區"))
    return parsed


def ids_by_prefix(content: str) -> dict[str, set[str]]:
    result: dict[str, set[str]] = {}
    for identifier in ID_RE.findall(content):
        result.setdefault(identifier.split("-", 1)[0], set()).add(identifier)
    return result


def context_for_id(content: str, identifier: str) -> str:
    """只回傳實際含該 ID 的列，禁止從相鄰追溯列借用端點。"""

    # 不可使用單純子字串比對：`FR-001` 也是 `NFR-001` 的子字串，
    # 會讓功能需求錯借非功能需求列上的 TEST／SLICE 端點。
    return "\n".join(
        line for line in content.splitlines() if identifier in ID_RE.findall(line)
    )


def primary_definition_counts(content: str, identifier: str) -> tuple[int, int, int]:
    """只承認責任章節的表格首欄或精確詳細標題為 primary definition。"""

    table_rows = 0
    heading_rows = 0
    plain_rows = 0
    for line in content.splitlines():
        cells = parse_table_cells(line)
        first_cell = re.sub(r"[`*_\s]", "", cells[0]) if cells else ""
        if cells and not is_table_separator(cells) and first_cell == identifier:
            table_rows += 1
            continue
        if re.match(
            rf"^#{{3,6}}\s+(?:(?:\d+(?:\.\d+){{1,5}})\s+)?{re.escape(identifier)}(?:\s|[—–:：]|$)",
            line,
        ):
            heading_rows += 1
            continue
        # 行首自然語言仍只是 reference；否則「FR-001 相關項目」即可偽裝定義。
    return table_rows, heading_rows, plain_rows


def contains_any(text: str, words: tuple[str, ...]) -> bool:
    lower = text.lower()
    return any(word.lower() in lower for word in words)


def declares_not_applicable(content: str) -> bool:
    """只辨識章節結論，避免把規範用語或說明文字中的「不適用」誤當結論。"""

    patterns = (
        r"(?m)^\s*本章(?:目前)?\s*不適用(?:\s|[，。；:：]|$)",
        r"(?m)^\s*(?:[-*+]\s*)?(?:判定|適用性|適用狀態|UI\s*範圍)\s*[:：]\s*不適用(?:\s|[，。；]|$)",
        r"(?m)^\s*不適用\s*(?:[。；]|$)",
    )
    return any(re.search(pattern, content, re.IGNORECASE) for pattern in patterns)


def parse_table_cells(line: str) -> list[str] | None:
    """解析不含多行儲存格的 Markdown 表格列，保留欄位內的 Markdown 連結。"""

    stripped = line.strip()
    if not stripped.startswith("|") or not stripped.endswith("|"):
        return None
    cells = re.split(r"(?<!\\)\|", stripped[1:-1])
    return [cell.replace(r"\|", "|").strip() for cell in cells]


def is_table_separator(cells: list[str] | None) -> bool:
    return bool(cells) and all(re.fullmatch(r":?-{3,}:?", cell.replace(" ", "")) for cell in cells)


def normalize_contract_token(value: str) -> str:
    """將契約欄名正規化；只供精確 schema alias 比對，不做模糊關鍵字搜尋。"""

    return re.sub(r"[^0-9a-z\u3400-\u9fff]+", "", value.casefold())


def markdown_tables(content: str) -> list[dict[str, Any]]:
    """解析單行儲存格 Markdown 表格，保留表頭、資料列與相對行號。"""

    lines = content.splitlines()
    tables: list[dict[str, Any]] = []
    index = 0
    while index + 1 < len(lines):
        headers = parse_table_cells(lines[index])
        separator = parse_table_cells(lines[index + 1])
        if not headers or not is_table_separator(separator) or len(headers) != len(separator or []):
            index += 1
            continue
        rows: list[dict[str, Any]] = []
        cursor = index + 2
        while cursor < len(lines):
            cells = parse_table_cells(lines[cursor])
            if cells is None or len(cells) != len(headers):
                break
            if not is_table_separator(cells):
                rows.append({"cells": cells, "line": cursor + 1})
            cursor += 1
        tables.append({"headers": headers, "rows": rows, "line": index + 1})
        index = max(cursor, index + 1)
    return tables


def schema_column_indices(headers: list[str], schema: dict[str, tuple[str, ...]]) -> dict[str, list[int]]:
    normalized_headers = [normalize_contract_token(header) for header in headers]
    result: dict[str, list[int]] = {}
    for key, aliases in schema.items():
        normalized_aliases = {normalize_contract_token(alias) for alias in aliases}
        result[key] = [
            index for index, header in enumerate(normalized_headers) if header in normalized_aliases
        ]
    return result


def contract_table_candidates(
    content: str,
    schema: dict[str, tuple[str, ...]],
    signature_keys: tuple[str, ...],
    minimum_signature_matches: int = 2,
) -> list[dict[str, Any]]:
    """找出具契約表簽章的表格；缺欄表仍會被選中並由呼叫端拒絕。"""

    candidates: list[dict[str, Any]] = []
    for table in markdown_tables(content):
        indices = schema_column_indices(table["headers"], schema)
        matched = sum(bool(indices[key]) for key in signature_keys)
        if matched >= minimum_signature_matches:
            candidates.append({**table, "indices": indices})
    return candidates


def contract_rows(
    candidates: list[dict[str, Any]], schema: dict[str, tuple[str, ...]]
) -> tuple[list[dict[str, Any]], set[str], set[str]]:
    """回傳完整欄位映射，以及缺欄與重複欄名。"""

    output: list[dict[str, Any]] = []
    missing_columns: set[str] = set()
    duplicate_columns: set[str] = set()
    for table in candidates:
        indices = table["indices"]
        local_missing: set[str] = set()
        local_duplicate: set[str] = set()
        for key in schema:
            if not indices[key]:
                local_missing.add(key)
            elif len(indices[key]) > 1:
                local_duplicate.add(key)
        missing_columns.update(local_missing)
        duplicate_columns.update(local_duplicate)
        if local_missing or local_duplicate:
            # 不讓殘缺表的資料列混入看似完整的契約集合。
            continue
        for raw_row in table["rows"]:
            mapping = {
                key: raw_row["cells"][indices[key][0]].strip()
                for key in schema
            }
            output.append({"values": mapping, "line": raw_row["line"]})
    return output, missing_columns, duplicate_columns


def validate_structured_contract(
    content: str,
    schema: dict[str, tuple[str, ...]],
    signature_keys: tuple[str, ...],
    code_prefix: str,
    id_prefix: str,
    definitions: dict[str, set[str]],
    section: int,
    required_ids: set[str] | None = None,
) -> tuple[dict[str, dict[str, str]], list[dict[str, Any]]]:
    """驗證具固定欄位的橫向契約表，包含 ID 唯一性與 NFR/TEST 關聯。"""

    found_errors: list[dict[str, Any]] = []
    candidates = contract_table_candidates(content, schema, signature_keys)
    if not candidates:
        return {}, [issue(f"{code_prefix}_CONTRACT_TABLE", f"第 {section} 章缺少 {code_prefix} 結構化契約表", section=section)]
    rows, missing_columns, duplicate_columns = contract_rows(candidates, schema)
    for key in sorted(missing_columns):
        found_errors.append(
            issue(
                f"{code_prefix}_CONTRACT_COLUMN",
                f"{code_prefix} 契約表缺少固定欄位：{key}",
                section=section,
            )
        )
    for key in sorted(duplicate_columns):
        found_errors.append(
            issue(
                f"{code_prefix}_CONTRACT_COLUMN_DUPLICATE",
                f"{code_prefix} 契約表欄位重複：{key}",
                section=section,
            )
        )
    if not rows and not missing_columns and not duplicate_columns:
        found_errors.append(issue(f"{code_prefix}_CONTRACT_ROW", f"{code_prefix} 契約表沒有資料列", section=section))

    by_id: dict[str, dict[str, str]] = {}
    for row in rows:
        values = row["values"]
        for key, value in values.items():
            if len(re.sub(r"[`*_\s]", "", value)) < 2:
                found_errors.append(
                    issue(
                        f"{code_prefix}_CONTRACT_VALUE",
                        f"{code_prefix} 契約列的 {key} 不可空白或只有符號",
                        row["line"],
                        section,
                    )
                )
        identifier = values.get("id", "")
        identifier_pattern = (
            r"ROLE-(?:0[1-9]|1[0-2])"
            if id_prefix == "ROLE"
            else rf"{re.escape(id_prefix)}-(?!0+\b)\d{{3,}}"
        )
        if not re.fullmatch(identifier_pattern, identifier):
            found_errors.append(
                issue(
                    f"{code_prefix}_CONTRACT_ID",
                    f"{code_prefix} 契約首欄必須是有效 {id_prefix}-NNN：{identifier or '空白'}",
                    row["line"],
                    section,
                )
            )
            continue
        if identifier in by_id:
            conflict = by_id[identifier] != values
            found_errors.append(
                issue(
                    f"{code_prefix}_CONTRACT_CONFLICT" if conflict else f"{code_prefix}_CONTRACT_DUPLICATE",
                    f"{identifier} 有{'互相衝突' if conflict else '重複'}的結構化契約列",
                    row["line"],
                    section,
                )
            )
            continue
        by_id[identifier] = values
        if identifier not in definitions.get(id_prefix, set()):
            found_errors.append(
                issue(
                    f"{code_prefix}_CONTRACT_UNDEFINED",
                    f"{identifier} 不在 {id_prefix} 責任章節定義集合",
                    row["line"],
                    section,
                )
            )
        for relation_key, relation_prefix in (("nfr", "NFR"), ("test", "TEST")):
            if relation_key not in schema:
                continue
            relation_value = values.get(relation_key, "")
            relation_ids = set(re.findall(rf"\b{relation_prefix}-(?!0+\b)\d{{3,}}\b", relation_value))
            if not relation_ids:
                found_errors.append(
                    issue(
                        f"{code_prefix}_CONTRACT_RELATION",
                        f"{identifier} 的 {relation_key} 欄必須引用 {relation_prefix}-NNN",
                        row["line"],
                        section,
                    )
                )
            undefined = sorted(relation_ids - definitions.get(relation_prefix, set()))
            if undefined:
                found_errors.append(
                    issue(
                        f"{code_prefix}_CONTRACT_RELATION_UNDEFINED",
                        f"{identifier} 引用未定義 {relation_prefix}：{', '.join(undefined)}",
                        row["line"],
                        section,
                    )
                )
    if required_ids is not None:
        missing_ids = sorted(required_ids - set(by_id))
        extra_ids = sorted(set(by_id) - required_ids)
        if missing_ids:
            found_errors.append(
                issue(
                    f"{code_prefix}_CONTRACT_MISSING",
                    f"缺少逐 ID 契約：{', '.join(missing_ids)}",
                    section=section,
                )
            )
        if extra_ids:
            found_errors.append(
                issue(
                    f"{code_prefix}_CONTRACT_EXTRA",
                    f"契約表含不屬於此條件集合的 ID：{', '.join(extra_ids)}",
                    section=section,
                )
            )
    return by_id, found_errors


def cli_contract_blocks(content: str) -> list[dict[str, Any]]:
    """解析每個 CLI-NNN 標題下的固定 `欄位 | 契約` 垂直表。"""

    heading_re = re.compile(r"(?m)^#{3,6}\s+(CLI-\d{3,})\b[^\n]*$")
    matches = list(heading_re.finditer(content))
    blocks: list[dict[str, Any]] = []
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(content)
        block = content[match.end() : end]
        field_tables: list[dict[str, Any]] = []
        for table in markdown_tables(block):
            normalized = [normalize_contract_token(header) for header in table["headers"]]
            if normalized == ["field", "contract"] or normalized == ["欄位", "契約"]:
                field_tables.append(table)
        blocks.append(
            {
                "identifier": match.group(1),
                "tables": field_tables,
                "line": content.count("\n", 0, match.start()) + 1,
            }
        )
    return blocks


def text_outside_fences(text: str) -> str:
    """向後相容別名；所有正文檢查共用同一 normative view。"""

    return normative_markdown_view(text)


class _ResourceTargetParser(HTMLParser):
    """擷取 quoted 與 unquoted HTML 資源屬性。"""

    RESOURCE_ATTRIBUTES = {
        "href",
        "src",
        "srcset",
        "poster",
        "data",
        "action",
        "formaction",
        "background",
    }

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.targets: list[str] = []

    def handle_starttag(self, _tag: str, attrs: list[tuple[str, str | None]]) -> None:
        for attribute, value in attrs:
            if attribute.casefold() not in self.RESOURCE_ATTRIBUTES or value is None:
                continue
            if attribute.casefold() == "srcset":
                self.targets.extend(
                    part.strip().split(maxsplit=1)[0]
                    for part in value.split(",")
                    if part.strip()
                )
            else:
                self.targets.append(value.strip())

    handle_startendtag = handle_starttag


def extract_link_targets(text: str) -> list[str]:
    """擷取 Markdown、HTML 資源屬性與相對 autolink 的目標。"""

    text = text_outside_fences(text)
    targets = re.findall(r"!?\[[^\]\n]*\]\(([^)\n]+)\)", text)
    targets.extend(re.findall(r"(?m)^\s*\[[^\]\n]+\]:\s*(\S+)", text))
    parser = _ResourceTargetParser()
    try:
        parser.feed(text)
    except (ValueError, TypeError):
        # HTMLParser 對破損 HTML 仍通常可恢復；真正的 URL 會由其他 extractor 檢查。
        pass
    targets.extend(parser.targets)
    for raw in re.findall(r"<([^<>\s]+)>", text):
        candidate = raw.strip()
        if candidate.startswith(("#", "/", "./", "../")) or re.search(r"[./:@]", candidate):
            targets.append(candidate)
    targets.extend(re.findall(r"(?is)\burl\(\s*['\"]?([^)'\"\s]+)", text))
    return targets


def valid_https_url(value: str) -> bool:
    try:
        parsed = urlsplit(value)
    except ValueError:
        return False
    return parsed.scheme.casefold() == "https" and bool(parsed.hostname)


def trace_matrix_rows(content: str) -> list[dict[str, Any]]:
    """只接受具需求、目標、測試與切片欄的 canonical trace table。"""

    rows: list[dict[str, Any]] = []
    requirement_aliases = {normalize_contract_token(value) for value in TRACE_HEADER_ALIASES["requirement"]}
    goal_aliases = {normalize_contract_token(value) for value in TRACE_HEADER_ALIASES["goal"]}
    test_aliases = {normalize_contract_token(value) for value in TRACE_HEADER_ALIASES["test"]}
    slice_aliases = {normalize_contract_token(value) for value in TRACE_HEADER_ALIASES["slice"]}
    for table in markdown_tables(content):
        headers = [normalize_contract_token(value) for value in table["headers"]]
        if not (
            any(value in requirement_aliases for value in headers)
            and any(value in goal_aliases for value in headers)
            and any(value in test_aliases for value in headers)
            and any(value in slice_aliases for value in headers)
        ):
            continue
        for raw_row in table["rows"]:
            identifiers = set(ID_RE.findall(" | ".join(raw_row["cells"])))
            if identifiers:
                rows.append({"ids": identifiers, "line": raw_row["line"]})
    return rows


def source_registry_rows(content: str) -> list[dict[str, Any]]:
    """找出第 25 章的來源登錄表；欄名可加空白或全半形斜線。"""

    lines = content.splitlines()
    output: list[dict[str, Any]] = []
    index = 0
    while index + 2 < len(lines):
        headers = parse_table_cells(lines[index])
        separator = parse_table_cells(lines[index + 1])
        if not headers or not is_table_separator(separator) or len(headers) != len(separator or []):
            index += 1
            continue
        normalized = [re.sub(r"[\s／/]", "", header).upper() for header in headers]
        id_positions = [position for position, header in enumerate(normalized) if header in {"ID", "來源ID"}]
        if len(id_positions) != 1 or not any("查證日" in header for header in normalized):
            index += 1
            continue
        cursor = index + 2
        while cursor < len(lines):
            cells = parse_table_cells(lines[cursor])
            if cells is None or len(cells) != len(headers):
                break
            mapping = {normalized[position]: cells[position] for position in range(len(headers))}
            joined = " | ".join(cells)
            raw_identifier = re.sub(r"[`*_\s]", "", cells[id_positions[0]])
            if re.fullmatch(r"SRC-(?!0+\b)\d{3,}", raw_identifier):
                output.append({"identifier": raw_identifier, "cells": mapping, "raw": joined, "line_offset": cursor + 1})
            cursor += 1
        index = max(cursor, index + 1)
    return output


def cell_by_header(cells: dict[str, str], predicate: Any) -> str:
    for header, value in cells.items():
        if predicate(header):
            return value
    return ""


def loop_criterion_rows(
    content: str,
) -> tuple[dict[str, tuple[bool | None, str]], set[str], set[str]]:
    """解析三判準表，並回報重複列及互相衝突的結果。"""

    result: dict[str, tuple[bool | None, str]] = {}
    duplicates: set[str] = set()
    conflicts: set[str] = set()
    for line in content.splitlines():
        cells = parse_table_cells(line)
        if not cells or len(cells) < 3 or is_table_separator(cells):
            continue
        criterion = next((item for item in LOOP_CRITERIA if item in cells[0]), None)
        if criterion is None:
            continue
        raw = re.sub(r"[`*_\s]", "", cells[1]).casefold()
        if raw in {"true", "是", "符合", "成立"}:
            value: bool | None = True
        elif raw in {"false", "否", "不符合", "不成立"}:
            value = False
        else:
            value = None
        row = (value, cells[2].strip())
        if criterion in result:
            duplicates.add(criterion)
            if result[criterion][0] != value or result[criterion][1] != row[1]:
                conflicts.add(criterion)
            continue
        result[criterion] = row
    return result, duplicates, conflicts


def validate_file(
    path: Path | str,
    strict_current: bool = False,
    max_age_days: int = 30,
    public_dir: Path | str | None = None,
    today: date | None = None,
) -> dict[str, Any]:
    spec_path = Path(path).resolve()
    errors: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []
    stats: dict[str, Any] = {"path": str(spec_path)}
    if not spec_path.is_file():
        return {
            "valid": False,
            "errors": [issue("FILE_MISSING", f"找不到規格檔：{spec_path}")],
            "warnings": [],
            "stats": stats,
        }
    if spec_path.suffix.lower() != ".md":
        errors.append(issue("FILE_TYPE", "公開規格必須是 Markdown 單檔"))
    try:
        raw_text = spec_path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        return {
            "valid": False,
            "errors": [issue("FILE_ENCODING", "規格必須使用 UTF-8")],
            "warnings": [],
            "stats": stats,
        }
    stats.update({"bytes": spec_path.stat().st_size, "lines": len(raw_text.splitlines())})
    if "\x00" in raw_text:
        errors.append(issue("FILE_BINARY", "規格含有 NUL，疑似不是純文字"))
    text = normative_markdown_view(raw_text)
    if spec_path.name != "PROGRAM_SPEC.md":
        errors.append(issue("FILE_NAME", "公開規格檔名固定為 PROGRAM_SPEC.md"))
    if max_age_days < 0 or max_age_days > MAX_RESEARCH_AGE_DAYS:
        errors.append(
            issue(
                "AGE_POLICY",
                f"--max-age-days 必須介於 0 與政策上限 {MAX_RESEARCH_AGE_DAYS}",
            )
        )

    frontmatter, body_start, fm_errors = parse_frontmatter(text)
    errors.extend(fm_errors)
    for key in REQUIRED_FRONTMATTER:
        if key not in frontmatter or frontmatter[key] in {None, ""}:
            errors.append(issue("FM_REQUIRED", f"frontmatter 缺少 {key}"))
    for field in (
        "has_data",
        "has_api",
        "needs_schedule",
        "needs_loop",
        "sensitive",
        "high_scale",
        "existing_system",
    ):
        if field in frontmatter and not isinstance(frontmatter[field], bool):
            errors.append(issue("FM_BOOLEAN", f"{field} 必須使用未加引號的 true 或 false"))
    enum_rules = {
        "spec_status": {"ready_for_implementation"},
        "language": {"zh-TW"},
        "output_contract": {"single_file"},
        "implementation_mode": {"greenfield", "brownfield", "migration", "integration"},
        "ui_scope": {"none", "web", "mobile", "desktop", "multi"},
        "research_mode": {"online_current", "offline_accepted"},
        "risk_level": {"low", "medium", "high", "critical"},
    }
    for field, choices in enum_rules.items():
        if field in frontmatter and frontmatter[field] not in choices:
            errors.append(issue("FM_ENUM", f"{field} 不合法；允許值：{', '.join(sorted(choices))}"))
    if frontmatter.get("spec_schema_version") != "1.1":
        errors.append(issue("FM_SCHEMA", "spec_schema_version 必須是 1.1"))
    revision_raw = frontmatter.get("spec_revision")
    supersedes_raw = frontmatter.get("supersedes")
    revision = int(revision_raw) if re.fullmatch(r"[1-9]\d*", str(revision_raw or "")) else None
    if revision is None:
        errors.append(issue("FM_REVISION", "spec_revision 必須是從 1 起算的整數字串"))
    if supersedes_raw != "none" and not re.fullmatch(r"[1-9]\d*", str(supersedes_raw or "")):
        errors.append(issue("FM_SUPERSEDES", "supersedes 必須是 none 或較早的正整數 revision"))
    elif revision is not None and supersedes_raw != "none" and int(str(supersedes_raw)) >= revision:
        errors.append(issue("FM_SUPERSEDES", "supersedes 必須小於 spec_revision"))
    interaction_modes = frontmatter.get("interaction_modes")
    interaction_tokens: set[str] = set()
    if not isinstance(interaction_modes, str) or len(interaction_modes.strip()) < 2:
        errors.append(issue("FM_INTERACTION", "interaction_modes 必須明確列出互動方式"))
    else:
        raw_tokens = [token.strip().casefold() for token in interaction_modes.split(",")]
        if any(not token for token in raw_tokens) or len(raw_tokens) != len(set(raw_tokens)):
            errors.append(issue("FM_INTERACTION", "interaction_modes 不可空白或重複"))
        interaction_tokens = set(raw_tokens)
        invalid_tokens = sorted(interaction_tokens - INTERACTION_MODE_TOKENS)
        if invalid_tokens:
            errors.append(
                issue(
                    "FM_INTERACTION_ENUM",
                    "interaction_modes 只接受 canonical token；不接受 terminal/command-line 等別名："
                    + ", ".join(invalid_tokens),
                )
            )
        if not (interaction_tokens & PRIMARY_INTERACTION_MODES):
            errors.append(
                issue(
                    "FM_INTERACTION_PRIMARY",
                    "interaction_modes 至少需要一個主要 surface；keyboard/touch 只能作修飾 token",
                )
            )
    scope_fingerprint = frontmatter.get("scope_fingerprint")
    if not re.fullmatch(r"[0-9a-f]{64}", str(scope_fingerprint or "")):
        errors.append(issue("FM_SCOPE_FINGERPRINT", "scope_fingerprint 必須是 64 位小寫 SHA-256"))
    expected_existing_system = frontmatter.get("implementation_mode") in {
        "brownfield",
        "migration",
        "integration",
    }
    if isinstance(frontmatter.get("existing_system"), bool) and frontmatter.get("existing_system") != expected_existing_system:
        errors.append(
            issue(
                "FM_EXISTING_SYSTEM",
                "existing_system 必須與 implementation_mode 一致：greenfield=false，其餘模式=true",
            )
        )
    ui_scope = frontmatter.get("ui_scope")
    visual_tokens = interaction_tokens & {"web", "mobile", "desktop", "tui", "embedded"}
    if ui_scope == "none" and visual_tokens:
        errors.append(issue("FM_UI_SCOPE", "ui_scope=none 不得同時宣告視覺 interaction mode"))
    if ui_scope != "none" and not visual_tokens:
        errors.append(issue("FM_UI_SCOPE", "視覺 ui_scope 必須有對應 canonical interaction mode"))
    if ui_scope in {"web", "mobile", "desktop"} and ui_scope not in interaction_tokens:
        errors.append(issue("FM_UI_SCOPE", f"ui_scope={ui_scope} 必須出現在 interaction_modes"))
    reference_today = today or date.today()
    generated_at = parse_datetime(frontmatter.get("generated_at"), errors)
    if generated_at is not None and generated_at.date() > reference_today:
        errors.append(issue("FM_GENERATED_FUTURE", "generated_at 不可晚於驗證日"))
    research_mode = frontmatter.get("research_mode")
    ready_online = (
        frontmatter.get("spec_status") == "ready_for_implementation"
        and research_mode == "online_current"
    )
    effective_strict_current = strict_current or ready_online
    effective_max_age_days = 0 if ready_online else max_age_days
    stats["effective_max_age_days"] = effective_max_age_days
    research_date: date | None = None
    if research_mode == "online_current":
        if frontmatter.get("research_acceptance_ref") != "none":
            errors.append(issue("FM_RESEARCH_ACCEPTANCE", "online_current 的 research_acceptance_ref 必須是 none"))
        research_date = parse_date(frontmatter.get("research_as_of"), "research_as_of", errors)
        if research_date:
            age = (reference_today - research_date).days
            stats["research_age_days"] = age
            if age < 0:
                errors.append(issue("RESEARCH_FUTURE", "research_as_of 不可晚於驗證日"))
            elif age > effective_max_age_days:
                target = errors if effective_strict_current else warnings
                target.append(issue("RESEARCH_STALE", f"研究快照已 {age} 天，超過 {effective_max_age_days} 天上限"))
    elif research_mode == "offline_accepted":
        if frontmatter.get("research_as_of") != "not-current":
            errors.append(issue("FM_RESEARCH_OFFLINE", "offline_accepted 的 research_as_of 必須是 not-current"))
        if not re.fullmatch(r"UDEC-[0-9]{3,}", str(frontmatter.get("research_acceptance_ref", ""))):
            errors.append(issue("FM_RESEARCH_ACCEPTANCE", "offline_accepted 必須引用 UDEC-NNN"))
        if frontmatter.get("risk_level") in {"high", "critical"}:
            errors.append(issue("OFFLINE_HIGH_RISK", "high/critical 規格不可使用 offline_accepted 發布"))
        if strict_current:
            errors.append(issue("OFFLINE_STRICT_CONFLICT", "offline_accepted 不可宣稱 strict-current"))

    if frontmatter.get("spec_status") == "ready_for_implementation" and public_dir is None:
        errors.append(
            issue(
                "PUBLIC_DIR_REQUIRED",
                "ready 規格必須明確提供 release public_dir，避免漏驗第二份公開成果",
            )
        )
    if public_dir:
        directory = Path(public_dir).resolve()
        if not directory.is_dir():
            errors.append(issue("PUBLIC_DIR", f"公開成果目錄不存在：{directory}"))
        else:
            release_entries = sorted(directory.iterdir(), key=lambda candidate: candidate.name.casefold())
            valid_single_file = (
                len(release_entries) == 1
                and release_entries[0].is_file()
                and not release_entries[0].is_symlink()
                and release_entries[0].resolve() == spec_path
                and spec_path.parent == directory
            )
            if not valid_single_file:
                names = ", ".join(
                    f"{candidate.name}{'/' if candidate.is_dir() else ''}"
                    for candidate in release_entries
                ) or "無"
                errors.append(
                    issue(
                        "PUBLIC_FILE_COUNT",
                        f"release 目錄只能有一個一般檔案 PROGRAM_SPEC.md，不得有附件、隱藏檔或子目錄；目前為：{names}",
                    )
                )

    sections, order = parse_sections(text, body_start)
    raw_lines = raw_text.splitlines()
    raw_section_content = {
        number: "\n".join(raw_lines[data["line"] : data["end_line"]])
        for number, data in sections.items()
    }
    stats["section_count"] = len(set(order) & set(EXPECTED_SECTIONS))
    counts = Counter(order)
    for number in EXPECTED_SECTIONS:
        if number not in sections:
            errors.append(issue("SECTION_MISSING", f"缺少第 {number} 章：{EXPECTED_SECTIONS[number]}"))
        elif counts[number] > 1:
            errors.append(issue("SECTION_DUPLICATE", f"第 {number} 章重複出現", sections[number]["line"], number))
    observed = [number for number in order if number in EXPECTED_SECTIONS]
    if observed and observed != sorted(observed):
        errors.append(issue("SECTION_ORDER", "必要章節未依 0 至 25 排列"))
    for number, data in sections.items():
        if number not in EXPECTED_SECTIONS:
            continue
        content = data["content"]
        if len(re.sub(r"\s+", "", content)) < 12:
            errors.append(issue("SECTION_EMPTY", f"第 {number} 章內容不足", data["line"], number))
        if declares_not_applicable(content):
            if "理由" not in content:
                errors.append(issue("NA_REASON", f"第 {number} 章標示不適用但沒有理由", data["line"], number))
            if not contains_any(content, ("重新啟用", "啟用條件", "恢復適用", "適用條件")):
                errors.append(issue("NA_REENABLE", f"第 {number} 章標示不適用但沒有重新啟用條件", data["line"], number))

    for code, pattern in PLACEHOLDER_PATTERNS:
        for match in pattern.finditer(text):
            line_no = text.count("\n", 0, match.start()) + 1
            errors.append(issue(code, f"發現未完成標記：{match.group(0)[:60]}", line_no))
    if re.search(r"TEMPLATE_CONTROL", raw_text, re.IGNORECASE):
        errors.append(issue("TEMPLATE_CONTROL", "模板控制註解不得出現在正式規格"))
    for raw_target in extract_link_targets(text):
        target = unquote(html.unescape(raw_target.strip().strip("<>"))).split(maxsplit=1)[0]
        lowered_target = target.casefold()
        if target.startswith("#"):
            continue
        if lowered_target.startswith("https://"):
            if not valid_https_url(target):
                errors.append(issue("INVALID_HTTPS_URL", f"HTTPS 連結缺少合法 hostname：{target[:100]}"))
            continue
        errors.append(issue("LOCAL_ATTACHMENT", f"單檔規格不可依賴本機或非 HTTPS 附件連結：{target[:100]}"))
    if re.search(r"(?im)^\s*[-*+]\s+\[\s\]\s+", text):
        errors.append(issue("UNCHECKED_ITEM", "發現未完成核取項目"))
    for code, label, pattern in SECRET_PATTERNS:
        for match in pattern.finditer(raw_text):
            errors.append(
                issue(
                    code,
                    f"單檔規格不得包含疑似真實 {label}；只描述 secret reference／redaction 契約",
                    raw_text.count("\n", 0, match.start()) + 1,
                )
            )
    for match in RAW_ID_RE.finditer(text):
        identifier = match.group(0)
        if ID_RE.fullmatch(identifier):
            continue
        if identifier.startswith("ROLE-"):
            code = "ID_ROLE_RANGE"
            message = f"角色識別字只允許 ROLE-01 至 ROLE-12：{identifier}"
        elif identifier.rsplit("-", 1)[1].startswith("0") and int(identifier.rsplit("-", 1)[1]) == 0:
            code = "ID_VALUE"
            message = f"識別字序號不可為零：{identifier}"
        else:
            code = "ID_WIDTH"
            message = f"識別字至少使用三位數且不可發布後重編：{identifier}"
        errors.append(issue(code, message, text.count("\n", 0, match.start()) + 1))

    all_ids = ids_by_prefix(text)
    definitions: dict[str, set[str]] = {}
    for prefix, allowed_sections in PREFIX_SECTIONS.items():
        mentioned: set[str] = set()
        for number in allowed_sections:
            if number in sections:
                mentioned |= ids_by_prefix(sections[number]["content"]).get(prefix, set())
        found: set[str] = set()
        for identifier in sorted(mentioned):
            table_rows = heading_rows = plain_rows = 0
            for number in allowed_sections:
                if number not in sections:
                    continue
                counts_for_section = primary_definition_counts(sections[number]["content"], identifier)
                table_rows += counts_for_section[0]
                heading_rows += counts_for_section[1]
                plain_rows += counts_for_section[2]
            if table_rows + heading_rows + plain_rows == 0:
                errors.append(
                    issue(
                        "ID_PRIMARY_DEFINITION",
                        f"{identifier} 只被提及，沒有表格首欄、詳細標題或行首主要定義",
                    )
                )
                continue
            found.add(identifier)
            if prefix in {"FR", "CLI"} and heading_rows != 1:
                errors.append(
                    issue(
                        "ID_DETAIL_DEFINITION",
                        f"{identifier} 必須有且只有一個詳細標題 primary definition",
                    )
                )
            # 有精確詳細標題時，其他首欄表格列視為摘要／索引 reference；
            # 沒有詳細標題時才由唯一 canonical 首欄表格列擁有 primary。
            # UI／SEC／LOOP 的 canonical 重複另由固定 schema 驗證，避免把
            # 合法的畫面地圖、威脅摘要或追溯投影誤判成第二個定義。
            duplicate_primary = heading_rows > 1 or plain_rows > 1
            if heading_rows == 0 and prefix not in STRUCTURED_PRIMARY_PREFIXES:
                duplicate_primary = duplicate_primary or table_rows > 1
            if duplicate_primary:
                errors.append(
                    issue(
                        "ID_DUPLICATE_DEFINITION",
                        f"{identifier} 有重複的主要定義列或標題（table={table_rows}, heading={heading_rows}, plain={plain_rows}）",
                    )
                )
        definitions[prefix] = found
    stats["id_counts"] = {prefix: len(values) for prefix, values in sorted(definitions.items()) if values}
    expected_roles = {f"ROLE-{number:02d}" for number in range(1, 13)}
    observed_roles = definitions.get("ROLE", set())
    if observed_roles != expected_roles:
        missing_roles = sorted(expected_roles - observed_roles)
        unexpected_roles = sorted(observed_roles - expected_roles)
        details = []
        if missing_roles:
            details.append("缺少 " + ", ".join(missing_roles))
        if unexpected_roles:
            details.append("多出 " + ", ".join(unexpected_roles))
        errors.append(
            issue(
                "ROLE_SET",
                "第 19 章必須完整定義 ROLE-01 至 ROLE-12，不可只列部分角色：" + "；".join(details),
                section=19,
            )
        )
    role_contracts, role_contract_errors = validate_structured_contract(
        sections.get(19, {}).get("content", ""),
        ROLE_TABLE_SCHEMA,
        ("id", "responsibility", "inputs"),
        "ROLE",
        "ROLE",
        definitions,
        19,
        required_ids=expected_roles,
    )
    errors.extend(role_contract_errors)
    for identifier, values in sorted(role_contracts.items()):
        responsibility = values.get("responsibility", "")
        if not contains_any(responsibility, ROLE_EXPECTED_CAPABILITIES[identifier]):
            errors.append(
                issue(
                    "ROLE_CAPABILITY",
                    f"{identifier} 責任語意未對齊固定 Agent OS capability："
                    + "／".join(ROLE_EXPECTED_CAPABILITIES[identifier]),
                    section=19,
                )
            )
    for prefix in CORE_PREFIXES:
        if prefix == "SRC" and research_mode == "offline_accepted":
            continue
        if not definitions.get(prefix):
            errors.append(issue("ID_REQUIRED", f"缺少 {prefix}- 識別項目"))
    has_data = frontmatter.get("has_data") is True
    has_api = frontmatter.get("has_api") is True
    needs_schedule = frontmatter.get("needs_schedule") is True
    needs_loop = frontmatter.get("needs_loop") is True
    sensitive = frontmatter.get("sensitive") is True
    high_scale = frontmatter.get("high_scale") is True
    existing_system = frontmatter.get("existing_system") is True
    data_content = sections.get(11, {}).get("content", "")
    if has_data and not definitions.get("DATA"):
        errors.append(issue("DATA_REQUIRED", "has_data=true 但第 11 章沒有 DATA- 識別項目", section=11))
    if not has_data:
        if definitions.get("DATA"):
            errors.append(issue("DATA_CONFLICT", "has_data=false 卻定義了 DATA- 項目", section=11))
        if not declares_not_applicable(data_content):
            errors.append(issue("DATA_NONE", "has_data=false 時，第 11 章必須說明不適用、理由與重新啟用條件", section=11))
    if has_api and not (definitions.get("API") or definitions.get("EVT")):
        errors.append(issue("INTERFACE_REQUIRED", "has_api=true 但第 12 章沒有 API- 或 EVT- 識別項目", section=12))
    if not has_api and (definitions.get("API") or definitions.get("EVT")):
        errors.append(issue("INTERFACE_CONFLICT", "has_api=false 卻定義了 API- 或 EVT- 項目", section=12))
    for prefix, used in all_ids.items():
        orphaned = sorted(used - definitions.get(prefix, set()))
        if orphaned:
            errors.append(issue("ID_ORPHAN", f"{prefix} 有引用但未在責任章節定義：{', '.join(orphaned[:12])}"))

    trace = sections.get(21, {}).get("content", "")
    trace_rows = trace_matrix_rows(trace)
    if not trace_rows:
        errors.append(
            issue(
                "TRACE_TABLE_REQUIRED",
                "第 21 章必須有包含需求、目標、測試與切片欄的 canonical trace table",
                section=21,
            )
        )
    trace_ids = set().union(*(row["ids"] for row in trace_rows)) if trace_rows else set()
    undefined_trace_ids = sorted(
        identifier
        for identifier in trace_ids
        if identifier not in definitions.get(identifier.split("-", 1)[0], set())
    )
    if undefined_trace_ids:
        errors.append(
            issue(
                "TRACE_ENDPOINT_UNDEFINED",
                f"追溯矩陣引用未定義端點：{', '.join(undefined_trace_ids[:20])}",
                section=21,
            )
        )
    for prefix in ("GOAL", "FR", "NFR", "TEST", "SLICE"):
        missing = sorted(definitions.get(prefix, set()) - trace_ids)
        if missing:
            errors.append(issue("TRACE_MISSING", f"追溯矩陣缺少：{', '.join(missing[:15])}", section=21))
    rows_by_id = {
        identifier: [row["ids"] for row in trace_rows if identifier in row["ids"]]
        for identifier in trace_ids
    }

    def row_has_prefix(row: set[str], prefix: str) -> bool:
        return any(value.startswith(prefix + "-") for value in row)

    def row_has_any_prefix(row: set[str], prefixes: tuple[str, ...]) -> bool:
        return any(row_has_prefix(row, prefix) for prefix in prefixes)

    for identifier in sorted(definitions.get("FR", set())):
        candidate_rows = rows_by_id.get(identifier, [])
        required_single = ("GOAL", "DOM", "MOD", "TEST", "SLICE")
        complete = any(
            all(row_has_prefix(row, prefix) for prefix in required_single)
            and (not has_data or row_has_prefix(row, "DATA"))
            and (not has_api or row_has_any_prefix(row, ("API", "EVT")))
            for row in candidate_rows
        )
        if not complete:
            errors.append(
                issue(
                    "TRACE_FR_CHAIN",
                    f"{identifier} 必須在同一 canonical trace row 連到 GOAL、DOM、MOD、TEST、SLICE"
                    + ("、DATA" if has_data else "")
                    + ("、API/EVT" if has_api else ""),
                    section=21,
                )
            )
    for identifier in sorted(definitions.get("NFR", set())):
        candidate_rows = rows_by_id.get(identifier, [])
        if not any(
            row_has_prefix(row, "GOAL")
            and row_has_prefix(row, "TEST")
            and row_has_prefix(row, "SLICE")
            for row in candidate_rows
        ):
            errors.append(
                issue(
                    "TRACE_NFR_CHAIN",
                    f"{identifier} 必須在同一 canonical trace row 連到 GOAL、TEST、SLICE",
                    section=21,
                )
            )
    for prefix in ("GOAL", "TEST", "SLICE"):
        for identifier in sorted(definitions.get(prefix, set())):
            candidate_rows = rows_by_id.get(identifier, [])
            if not any(row_has_any_prefix(row, ("FR", "NFR")) for row in candidate_rows):
                errors.append(
                    issue(
                        "TRACE_REVERSE_EDGE",
                        f"{identifier} 只被提及，沒有連到 FR/NFR 的實際 trace edge",
                        section=21,
                    )
                )

    loop_content = sections.get(20, {}).get("content", "")
    criterion_rows, duplicate_criteria, conflicting_criteria = loop_criterion_rows(loop_content)
    for criterion in sorted(duplicate_criteria):
        errors.append(issue("LOOP_CRITERION_DUPLICATE", f"Loop 判準重複：{criterion}", section=20))
    for criterion in sorted(conflicting_criteria):
        errors.append(issue("LOOP_CRITERION_CONFLICT", f"Loop 判準結果互相衝突：{criterion}", section=20))
    for criterion in LOOP_CRITERIA:
        if criterion not in criterion_rows:
            errors.append(issue("LOOP_CRITERION_MISSING", f"第 20 章缺少判準列：{criterion}", section=20))
            continue
        result, evidence = criterion_rows[criterion]
        if result is None:
            errors.append(issue("LOOP_CRITERION_VALUE", f"{criterion} 的結果只接受 true 或 false", section=20))
        if len(re.sub(r"\s+", "", evidence)) < 6:
            errors.append(issue("LOOP_CRITERION_EVIDENCE", f"{criterion} 缺少具體證據", section=20))
    known_results = [criterion_rows[item][0] for item in LOOP_CRITERIA if item in criterion_rows]
    true_loop_count = sum(value is True for value in known_results)
    loop_triggered = len(known_results) == len(LOOP_CRITERIA) and true_loop_count >= 2
    if needs_loop:
        if not definitions.get("LOOP"):
            errors.append(issue("LOOP_REQUIRED", "needs_loop=true 但第 20 章沒有 LOOP- 項目", section=20))
        if not loop_triggered:
            errors.append(issue("LOOP_MISMATCH", "needs_loop=true 需要三項 loop 判準至少兩項為 true", section=20))
        loop_contracts, loop_errors = validate_structured_contract(
            loop_content,
            LOOP_TABLE_SCHEMA,
            ("id", "purpose", "trigger"),
            "LOOP",
            "LOOP",
            definitions,
            20,
            required_ids=definitions.get("LOOP", set()),
        )
        errors.extend(loop_errors)
        for identifier, values in loop_contracts.items():
            related = values.get("related", "")
            for relation_prefix in ("OPS", "RISK"):
                relation_ids = set(
                    re.findall(rf"\b{relation_prefix}-(?!0+\b)\d{{3,}}\b", related)
                )
                if not relation_ids:
                    errors.append(
                        issue(
                            "LOOP_CONTRACT_RELATION",
                            f"{identifier} 的關聯 OPS/RISK 必須含 {relation_prefix}-NNN",
                            section=20,
                        )
                    )
                    continue
                undefined = sorted(relation_ids - definitions.get(relation_prefix, set()))
                if undefined:
                    errors.append(
                        issue(
                            "LOOP_CONTRACT_RELATION_UNDEFINED",
                            f"{identifier} 引用未定義 {relation_prefix}：{', '.join(undefined)}",
                            section=20,
                        )
                    )
    else:
        if definitions.get("LOOP"):
            errors.append(issue("LOOP_CONFLICT", "needs_loop=false 時不得建立 LOOP- 項目", section=20))
        if loop_triggered:
            errors.append(issue("LOOP_MISMATCH", "三項 loop 判準已有至少兩項為 true，但 needs_loop=false", section=20))
    schedule_ids = ids_by_prefix(loop_content).get("OPS", set())
    if needs_schedule:
        if not schedule_ids:
            errors.append(issue("SCHEDULE_REQUIRED", "needs_schedule=true 但第 20 章沒有 OPS- 排程或人工工作項目", section=20))
        else:
            _schedule_contracts, schedule_errors = validate_structured_contract(
                loop_content,
                SCHEDULE_TABLE_SCHEMA,
                ("kind", "failure", "idempotency"),
                "SCHEDULE",
                "OPS",
                definitions,
                20,
                required_ids=schedule_ids,
            )
            errors.extend(schedule_errors)

    source_content = sections.get(25, {}).get("content", "")
    source_ids = sorted(definitions.get("SRC", set()))
    processed_sources: set[str] = set()
    checked_dates: list[date] = []
    if research_mode == "offline_accepted":
        offline_context = sections.get(8, {}).get("content", "") + "\n" + source_content
        if "未於本次查證" not in offline_context or not contains_any(
            offline_context, ("恢復網路後重驗", "恢復連線後重驗", "開工前阻塞重驗")
        ):
            errors.append(
                issue(
                    "OFFLINE_DISCLOSURE",
                    "offline_accepted 必須明載未於本次查證及恢復網路後的阻塞重驗 gate",
                    section=25,
                )
            )

    def validate_source_date(identifier: str, raw_date: str) -> None:
        if CANONICAL_DATE_RE.fullmatch(raw_date) is None:
            errors.append(issue("SOURCE_DATE", f"{identifier} 查證日必須是 canonical YYYY-MM-DD", section=25))
            return
        try:
            checked_date = date.fromisoformat(raw_date)
            checked_dates.append(checked_date)
            age = (reference_today - checked_date).days
            if age < 0:
                errors.append(issue("SOURCE_FUTURE", f"{identifier} 查證日晚於驗證日", section=25))
            elif age > effective_max_age_days:
                target = errors if effective_strict_current else warnings
                target.append(issue("SOURCE_STALE", f"{identifier} 查證已超過 {effective_max_age_days} 天", section=25))
            if research_date is not None and checked_date > research_date:
                errors.append(issue("SOURCE_AFTER_SNAPSHOT", f"{identifier} 查證日晚於 research_as_of", section=25))
        except ValueError:
            errors.append(issue("SOURCE_DATE", f"{identifier} 查證日不合法", section=25))

    # 首選解析模板使用的來源登錄表；一列即是一筆完整 SRC 證據。
    for registry_row in source_registry_rows(source_content):
        identifier = registry_row["identifier"]
        if identifier in processed_sources:
            errors.append(issue("SOURCE_DUPLICATE", f"{identifier} 在來源登錄表重複", section=25))
            continue
        processed_sources.add(identifier)
        cells = registry_row["cells"]
        title_cell = cell_by_header(cells, lambda header: header in {"標題", "TITLE"})
        publisher_cell = cell_by_header(cells, lambda header: header in {"發布者", "PUBLISHER"})
        url_cell = cell_by_header(cells, lambda header: "URL" in header)
        checked_cell = cell_by_header(cells, lambda header: "查證日" in header)
        version_cell = cell_by_header(cells, lambda header: "版本" in header or "狀態" in header or header in {"VERSION", "STATUS"})
        claim_cell = cell_by_header(cells, lambda header: "支持主張" in header or header == "主張")
        limit_cell = cell_by_header(cells, lambda header: "限制" in header)
        relation_cell = cell_by_header(cells, lambda header: "關聯" in header or header in {"RELATED", "RELATIONS"})
        for field_name, value in (
            ("標題", title_cell),
            ("發布者", publisher_cell),
            ("版本／狀態", version_cell),
            ("支持主張", claim_cell),
            ("限制／適用範圍", limit_cell),
            ("關聯", relation_cell),
        ):
            if not re.sub(r"[`*_\s]", "", value):
                errors.append(issue("SOURCE_FIELD", f"{identifier} 缺少完整 {field_name} 欄", section=25))
        urls = URL_RE.findall(url_cell)
        if not urls:
            errors.append(issue("SOURCE_URL", f"{identifier} 缺少 https 原始來源 URL", section=25))
        for url in urls:
            if contains_any(url, ("google.com/search", "bing.com/search", "search.yahoo.com")):
                errors.append(issue("SOURCE_SEARCH_URL", f"{identifier} 不可引用搜尋結果頁", section=25))
            if not valid_https_url(url):
                errors.append(issue("SOURCE_URL", f"{identifier} URL 缺少合法 HTTPS hostname", section=25))
        checked_match = DATE_RE.search(checked_cell)
        if research_mode == "offline_accepted":
            if checked_cell.strip().casefold() not in {"not-current", "未於本次查證"}:
                errors.append(issue("SOURCE_OFFLINE_STATUS", f"{identifier} 離線來源必須標示 not-current／未於本次查證", section=25))
            if "未於本次查證" not in limit_cell and "not-current" not in limit_cell.casefold():
                errors.append(issue("SOURCE_OFFLINE_LIMIT", f"{identifier} 限制欄必須聲明未於本次查證", section=25))
        elif not checked_match or checked_cell.strip() != checked_match.group(1):
            errors.append(issue("SOURCE_CHECKED_AT", f"{identifier} 的查證日欄必須是 YYYY-MM-DD", section=25))
        else:
            validate_source_date(identifier, checked_match.group(1))
        if len(re.sub(r"\s+", "", claim_cell)) < 4:
            errors.append(issue("SOURCE_CLAIM", f"{identifier} 的支持主張欄不可空白", section=25))
        if len(re.sub(r"\s+", "", limit_cell)) < 4:
            errors.append(issue("SOURCE_LIMIT", f"{identifier} 的限制／適用範圍欄不可空白", section=25))
        relation_ids = set(ID_RE.findall(relation_cell))
        if not relation_ids:
            errors.append(issue("SOURCE_RELATION", f"{identifier} 必須關聯至少一個已定義 ID", section=25))
        undefined_relations = sorted(
            value
            for value in relation_ids
            if value not in definitions.get(value.split("-", 1)[0], set())
        )
        if undefined_relations:
            errors.append(
                issue(
                    "SOURCE_RELATION_UNDEFINED",
                    f"{identifier} 關聯未定義 ID：{', '.join(undefined_relations)}",
                    section=25,
                )
            )

    # 兼容以 H3～H6 或項目符號分隔的逐筆來源區塊。
    block_pattern = re.compile(r"(?m)^(?:#{3,6}[ \t]+|[-*+][ \t]+)(SRC-\d{3,})\b")
    block_positions = [(match.start(), match.group(1)) for match in block_pattern.finditer(source_content)]
    for index, (start, identifier) in enumerate(block_positions):
        if identifier in processed_sources:
            continue
        processed_sources.add(identifier)
        end = block_positions[index + 1][0] if index + 1 < len(block_positions) else len(source_content)
        block = source_content[start:end]
        urls = URL_RE.findall(block)
        if not urls:
            errors.append(issue("SOURCE_URL", f"{identifier} 缺少 https 原始來源 URL", section=25))
        for url in urls:
            if contains_any(url, ("google.com/search", "bing.com/search", "search.yahoo.com")):
                errors.append(issue("SOURCE_SEARCH_URL", f"{identifier} 不可引用搜尋結果頁", section=25))
        checked = CHECKED_DATE_RE.search(block)
        if research_mode == "offline_accepted":
            if not contains_any(block, ("未於本次查證", "not-current")):
                errors.append(issue("SOURCE_OFFLINE_STATUS", f"{identifier} 離線來源缺少未查證狀態", section=25))
        elif not checked:
            errors.append(issue("SOURCE_CHECKED_AT", f"{identifier} 缺少「查證日：YYYY-MM-DD」", section=25))
        else:
            validate_source_date(identifier, checked.group(1))
        if not contains_any(block, ("支持主張", "支持的主張", "主張")):
            errors.append(issue("SOURCE_CLAIM", f"{identifier} 沒有說明支持的主張", section=25))
        if "限制" not in block:
            errors.append(issue("SOURCE_LIMIT", f"{identifier} 沒有說明證據限制", section=25))

    missing_source_records = sorted(set(source_ids) - processed_sources)
    if missing_source_records:
        errors.append(issue("SOURCE_RECORD_MISSING", f"來源章節缺少完整登錄列或獨立區塊：{', '.join(missing_source_records)}", section=25))
    stats["source_count"] = len(source_ids)
    if research_date and checked_dates and max(checked_dates) != research_date:
        errors.append(
            issue(
                "SOURCE_RESEARCH_DATE",
                "online_current 必須至少有一筆來源在 research_as_of 當日重驗，且不得晚於快照",
            )
        )

    # 圖表本來就位於 fence；只有 diagram 統計讀 raw section，契約檢查一律讀 normative view。
    mermaid_counts = {
        number: len(
            re.findall(
                r"(?is)(?:^|\n) {0,3}```+mermaid[^\n]*\n.*?\n {0,3}```+\s*(?=\n|$)|"
                r"(?:^|\n) {0,3}~~~+mermaid[^\n]*\n.*?\n {0,3}~~~+\s*(?=\n|$)",
                raw_section_content.get(number, ""),
            )
        )
        for number in (5, 9, 11, 12, 16)
    }
    total_mermaid = sum(mermaid_counts.values())
    stats["mermaid_count"] = total_mermaid
    if total_mermaid < 3:
        warnings.append(issue("DIAGRAM_COUNT", "建議至少提供上下文或容器、資料流與狀態等三類 Mermaid 圖"))
    if mermaid_counts[9] < 1:
        warnings.append(issue("DIAGRAM_ARCH", "第 9 章缺少可機械辨識的架構圖", section=9))
    if mermaid_counts[5] < 1:
        warnings.append(issue("DIAGRAM_STATE", "第 5 章缺少可機械辨識的狀態模型圖", section=5))
    if (has_data or has_api) and mermaid_counts[11] + mermaid_counts[12] < 1:
        warnings.append(issue("DIAGRAM_DATA", "第 11 或 12 章缺少可機械辨識的資料流圖", section=11))

    cli_content = sections.get(12, {}).get("content", "")
    cli_definitions = definitions.get("CLI", set())
    body_declares_cli = bool(CLI_MODE_RE.search(cli_content))
    if body_declares_cli and "cli" not in interaction_tokens:
        errors.append(
            issue(
                "CLI_FRONTMATTER_CONFLICT",
                "第 12 章宣告 CLI／命令列介面，但 interaction_modes 未含 canonical cli token",
                section=12,
            )
        )
    if "cli" in interaction_tokens:
        if not cli_definitions:
            errors.append(issue("CLI_REQUIRED", "interaction_modes 含 cli 但沒有 CLI-NNN 定義", section=12))
        blocks = cli_contract_blocks(cli_content)
        seen_cli: set[str] = set()
        required_field_tokens = {
            normalize_contract_token(field): field for field in CLI_REQUIRED_FIELDS
        }
        for block in blocks:
            identifier = block["identifier"]
            if identifier in seen_cli:
                errors.append(issue("CLI_CONTRACT_DUPLICATE", f"{identifier} 契約區塊重複", block["line"], 12))
                continue
            seen_cli.add(identifier)
            if len(block["tables"]) != 1:
                errors.append(issue("CLI_CONTRACT_TABLE", f"{identifier} 必須恰有一個 `欄位 | 契約` 表", block["line"], 12))
                continue
            field_values: dict[str, str] = {}
            for row in block["tables"][0]["rows"]:
                field_token = normalize_contract_token(row["cells"][0])
                canonical = required_field_tokens.get(field_token)
                if canonical is None:
                    errors.append(issue("CLI_CONTRACT_FIELD_UNKNOWN", f"{identifier} 含未知欄位：{row['cells'][0]}", row["line"], 12))
                    continue
                if canonical in field_values:
                    errors.append(issue("CLI_CONTRACT_FIELD_DUPLICATE", f"{identifier} 欄位重複：{canonical}", row["line"], 12))
                    continue
                field_values[canonical] = row["cells"][1].strip()
            missing_fields = [field for field in CLI_REQUIRED_FIELDS if field not in field_values]
            if missing_fields:
                errors.append(issue("CLI_CONTRACT_FIELD_MISSING", f"{identifier} 缺少：{', '.join(missing_fields)}", block["line"], 12))
            empty_fields = [
                field for field, value in field_values.items()
                if len(re.sub(r"[`*_\s]", "", value)) < 2
            ]
            if empty_fields:
                errors.append(issue("CLI_CONTRACT_VALUE", f"{identifier} 欄位內容不足：{', '.join(empty_fields)}", block["line"], 12))
            for field, prefix in (("nfr", "NFR"), ("tests", "TEST")):
                value = field_values.get(field, "")
                relation_ids = set(re.findall(rf"\b{prefix}-\d{{3,}}\b", value))
                if not relation_ids:
                    errors.append(issue("CLI_CONTRACT_RELATION", f"{identifier}.{field} 必須引用 {prefix}-NNN", block["line"], 12))
                undefined = relation_ids - definitions.get(prefix, set())
                if undefined:
                    errors.append(issue("CLI_CONTRACT_RELATION_UNDEFINED", f"{identifier}.{field} 引用未定義端點：{', '.join(sorted(undefined))}", block["line"], 12))
        if seen_cli != cli_definitions:
            errors.append(
                issue(
                    "CLI_CONTRACT_SET",
                    f"CLI 定義與完整契約不一致；缺少={sorted(cli_definitions - seen_cli)}，多出={sorted(seen_cli - cli_definitions)}",
                    section=12,
                )
            )
    elif cli_definitions:
        errors.append(issue("CLI_CONFLICT", "interaction_modes 不含 cli 卻定義 CLI-NNN", section=12))

    ui_scope = frontmatter.get("ui_scope")
    ui_content = sections.get(13, {}).get("content", "")
    if ui_scope == "none":
        if not declares_not_applicable(ui_content):
            errors.append(issue("UI_NONE", "ui_scope=none 時，第 13 章必須以理由說明不適用", section=13))
        if not contains_any(ui_content, ("重新啟用", "啟用條件", "恢復適用", "適用條件")):
            errors.append(issue("UI_NONE_REENABLE", "ui_scope=none 時，第 13 章必須說明重新啟用條件", section=13))
        if definitions.get("UI"):
            errors.append(issue("UI_NONE_CONFLICT", "ui_scope=none 時不得定義 UI-NNN", section=13))
    elif ui_scope in {"web", "mobile", "desktop", "multi"}:
        if not definitions.get("UI"):
            errors.append(issue("UI_ID", "有介面範圍但第 13 章沒有 UI- 識別項目", section=13))
        _ui_contracts, ui_errors = validate_structured_contract(
            ui_content,
            UI_TABLE_SCHEMA,
            ("id", "tokens", "responsive"),
            "UI",
            "UI",
            definitions,
            13,
            required_ids=definitions.get("UI", set()),
        )
        errors.extend(ui_errors)
        for identifier in sorted(definitions.get("UI", set())):
            if not any(
                row_has_prefix(row, "TEST")
                for row in rows_by_id.get(identifier, [])
            ):
                errors.append(issue("TRACE_UI_TEST", f"{identifier} 未追溯到 TEST-", section=21))

    if sensitive:
        if not definitions.get("SEC"):
            errors.append(issue("SENSITIVE_ID", "sensitive=true 但沒有 SEC-NNN 定義", section=14))
        _sensitive_contracts, sensitive_errors = validate_structured_contract(
            sections.get(14, {}).get("content", ""),
            SENSITIVE_TABLE_SCHEMA,
            ("id", "classification", "control"),
            "SENSITIVE",
            "SEC",
            definitions,
            14,
            required_ids=definitions.get("SEC", set()),
        )
        errors.extend(sensitive_errors)

    if high_scale:
        scale_contracts, scale_errors = validate_structured_contract(
            sections.get(7, {}).get("content", ""),
            SCALE_TABLE_SCHEMA,
            ("id", "threshold", "load"),
            "SCALE",
            "NFR",
            definitions,
            7,
        )
        errors.extend(scale_errors)
        if not scale_contracts:
            errors.append(issue("SCALE_CONTRACT_REQUIRED", "high_scale=true 需要至少一個結構化容量 NFR", section=7))
        for identifier, values in scale_contracts.items():
            threshold = values.get("threshold", "")
            if not re.search(r"\d", threshold) or not re.search(r"[A-Za-z%％]|毫秒|秒|分鐘|每秒|GB|TB|MB", threshold):
                errors.append(issue("SCALE_THRESHOLD", f"{identifier} 數值門檻必須含數字與單位", section=7))

    if existing_system:
        existing_contracts, existing_errors = validate_structured_contract(
            sections.get(8, {}).get("content", ""),
            EXISTING_TABLE_SCHEMA,
            ("id", "current", "compatibility"),
            "EXISTING",
            "ADR",
            definitions,
            8,
        )
        errors.extend(existing_errors)
        if not existing_contracts:
            errors.append(issue("EXISTING_CONTRACT_REQUIRED", "existing_system=true 需要現況、相容、切換與回復契約", section=8))

    governance_content = sections.get(19, {}).get("content", "")
    governance_candidates = contract_table_candidates(
        governance_content,
        GOVERNANCE_TABLE_SCHEMA,
        ("path", "truth_source", "mode"),
    )
    governance_rows, governance_missing, governance_duplicate_columns = contract_rows(
        governance_candidates,
        GOVERNANCE_TABLE_SCHEMA,
    )
    if not governance_candidates:
        errors.append(
            issue(
                "GOVERNANCE_CONTRACT_TABLE",
                "第 19 章缺少 canonical path／truth source／mapping mode 治理表",
                section=19,
            )
        )
    for key in sorted(governance_missing):
        errors.append(issue("GOVERNANCE_CONTRACT_COLUMN", f"治理表缺少固定欄位：{key}", section=19))
    for key in sorted(governance_duplicate_columns):
        errors.append(issue("GOVERNANCE_CONTRACT_COLUMN_DUPLICATE", f"治理表欄位重複：{key}", section=19))
    governance_by_path: dict[str, dict[str, str]] = {}
    for row in governance_rows:
        values = row["values"]
        path = values["path"].strip().strip("`").strip()
        if path in governance_by_path:
            errors.append(issue("GOVERNANCE_PATH_DUPLICATE", f"治理路徑重複：{path}", row["line"], 19))
            continue
        governance_by_path[path] = values
        for key, value in values.items():
            if len(re.sub(r"[`*_\s]", "", value)) < 2:
                errors.append(issue("GOVERNANCE_CONTRACT_VALUE", f"{path or '空路徑'} 的 {key} 不可空白", row["line"], 19))
        truth_source = values["truth_source"].strip().strip("`").strip()
        mode = normalize_contract_token(values["mode"])
        editable_modes = {"editablesource", "可編輯真相來源"}
        projection_modes = {"readonlyprojection", "唯讀投影", "唯讀轉接"}
        if mode not in editable_modes | projection_modes:
            errors.append(
                issue(
                    "GOVERNANCE_MAPPING_MODE",
                    f"{path} mapping mode 只接受 editable-source 或 read-only-projection",
                    row["line"],
                    19,
                )
            )
        elif mode in editable_modes and truth_source != path:
            errors.append(issue("GOVERNANCE_TRUTH_SOURCE", f"{path} 為 editable-source 時 truth source 必須是自身", row["line"], 19))
        elif mode in projection_modes:
            if truth_source == path:
                errors.append(issue("GOVERNANCE_TRUTH_SOURCE", f"{path} 的唯讀投影必須指向另一個既有唯一真相來源", row["line"], 19))
            if not contains_any(values["validation"], ("sha", "hash", "checksum", "雜湊", "CI", "一致性")):
                errors.append(issue("GOVERNANCE_PROJECTION_VALIDATION", f"{path} 的唯讀投影缺少 hash／CI 同步驗證", row["line"], 19))

    required_governance_paths = set(BASE_GOVERNANCE_PATHS)
    if needs_loop:
        required_governance_paths.update(LOOP_GOVERNANCE_PATHS)
    missing_governance_paths = sorted(required_governance_paths - set(governance_by_path))
    for path in missing_governance_paths:
        errors.append(issue("GOVERNANCE_PATH", f"第 19 章缺少 canonical 多代理治理路徑：{path}", section=19))
    if not existing_system:
        projected = sorted(
            path
            for path, values in governance_by_path.items()
            if normalize_contract_token(values["mode"]) in {"readonlyprojection", "唯讀投影", "唯讀轉接"}
        )
        if projected:
            errors.append(issue("GOVERNANCE_GREENFIELD_PROJECTION", f"greenfield 不得宣稱既有 truth source 投影：{', '.join(projected)}", section=19))
    agents_contract = governance_by_path.get("AGENTS.md", {}).get("purpose", "")
    if "唯一入口" not in agents_contract:
        errors.append(issue("GOVERNANCE_ENTRYPOINT", "AGENTS.md 的 canonical 治理列必須明定唯一入口", section=19))
    request_contract = governance_by_path.get("docs/REQUEST_LOG.md", {}).get("purpose", "")
    if "APPROVED-NNN" not in request_contract:
        errors.append(issue("GOVERNANCE_APPROVAL", "REQUEST_LOG canonical 列必須明定 APPROVED-NNN 人類批准契約", section=19))
    if not (re.search(r"\bEVD\b", governance_content) and re.search(r"\bVER\b", governance_content)):
        errors.append(
            issue(
                "GOVERNANCE_EVIDENCE",
                "第 19 章必須分離外部研究 EVD 與實際工作驗證 VER",
                section=19,
            )
        )

    if contains_any(text, ("另見附件", "請參閱另一份規格", "內容位於外部檔案")):
        errors.append(issue("SINGLE_FILE_EXTERNAL", "必要規格內容不可委派給另一份公開成果"))

    stats["error_count"] = len(errors)
    stats["warning_count"] = len(warnings)
    return {"valid": not errors, "errors": errors, "warnings": warnings, "stats": stats}


def print_human(report: dict[str, Any]) -> None:
    status = "通過" if report["valid"] else "未通過"
    print(f"規格驗證：{status}")
    for label, key in (("錯誤", "errors"), ("警告", "warnings")):
        items = report[key]
        if not items:
            continue
        print(f"\n{label}（{len(items)}）")
        for item in items:
            location = []
            if "line" in item:
                location.append(f"行 {item['line']}")
            if "section" in item:
                location.append(f"第 {item['section']} 章")
            suffix = f" [{'；'.join(location)}]" if location else ""
            print(f"- {item['code']}: {item['message']}{suffix}")
    print("\n統計")
    print(json.dumps(report["stats"], ensure_ascii=False, indent=2))


def self_test_spec(today: str, *, web: bool) -> str:
    has_data = web
    has_api = web
    needs_loop = web
    frontmatter = f"""---
spec_schema_version: "1.1"
project_name: "驗證器自測"
spec_revision: "1"
supersedes: "none"
spec_status: "ready_for_implementation"
generated_at: "{today}T12:00:00+08:00"
research_mode: "online_current"
research_as_of: "{today}"
research_acceptance_ref: "none"
language: "zh-TW"
output_contract: "single_file"
implementation_mode: "greenfield"
ui_scope: "{'web' if web else 'none'}"
interaction_modes: "{'web,keyboard,touch' if web else 'cli,keyboard'}"
has_data: {str(has_data).lower()}
has_api: {str(has_api).lower()}
needs_schedule: false
needs_loop: {str(needs_loop).lower()}
sensitive: {str(web).lower()}
high_scale: {str(web).lower()}
existing_system: false
risk_level: "medium"
scope_fingerprint: "{'a' * 64}"
---

# 驗證器自測完整程式規格書
"""
    role_labels = {
        "ROLE-01": "意圖解碼",
        "ROLE-02": "任務架構與拆解",
        "ROLE-03": "規劃排程與路由",
        "ROLE-04": "研究總管與研究治理",
        "ROLE-05": "領域透鏡研究",
        "ROLE-06": "方案提案與策略",
        "ROLE-07": "最小變更實作與規格整合",
        "ROLE-08": "紅隊反方驗證",
        "ROLE-09": "系統化除錯",
        "ROLE-10": "驗收實證與證據驗證",
        "ROLE-11": "綜合編織與發布",
        "ROLE-12": "記憶技能策展與交接",
    }
    role_rows = "\n".join(
        f"| {identifier} | {label} | scope、依據與前序交棒 | 可驗證契約與證據 | 僅限本角色責任邊界 | 遇到矛盾或權限不足即升級 | 由不同角色依 VER 驗證 |"
        for identifier, label in role_labels.items()
    )
    governance_paths = list(BASE_GOVERNANCE_PATHS) + (list(LOOP_GOVERNANCE_PATHS) if web else [])
    governance_rows = []
    for path in governance_paths:
        purpose = "canonical 協作記憶"
        if path == "AGENTS.md":
            purpose = "所有代理唯一入口"
        elif path == "docs/REQUEST_LOG.md":
            purpose = "真實使用者 APPROVED-NNN 批准"
        governance_rows.append(
            f"| `{path}` | {purpose} | `{path}` | editable-source | SHA-256 與 CI 一致性檢查 |"
        )
    sections: dict[int, str] = {
        0: "唯一公開成果是 PROGRAM_SPEC.md；依分段索引讀取並以 scope fingerprint 判斷版本一致性。",
        1: "### ADR-001 模組化架構\n\n選用可離線執行的模組化架構，因為部署邊界明確且能以命令重現。",
        2: "### GOAL-001 端到端成果\n\n讓操作者完成一次端到端任務，成功門檻是固定案例全部通過且無未解錯誤。",
        3: "### ASM-001 執行環境\n\n假設本機有受支援的 Python；依據是執行環境盤點，若版本改變就重新驗證。",
        4: "### ACT-001 主要操作者\n\n執行並檢查任務結果。\n\n### UC-001 完整任務\n\n描述輸入、處理、成功結果、錯誤與中斷恢復。",
        5: "### DOM-001 任務狀態\n\n規定任務只能從 ready 進入 running，再到 completed 或 failed。\n\n~~~mermaid\nstateDiagram-v2\n  ready --> running\n  running --> completed\n  running --> failed\n~~~",
        6: "### FR-001 可重現結果\n\n接受合法輸入後產生可重現結果；無效輸入必須拒絕、給原因且不留下部分變更。",
        7: "### NFR-001 可重現驗證\n\n固定測試案例在受支援環境全部通過，量測命令與門檻記在 TEST-001。",
        8: "研究比較針對 ADR-001 檢查相容性、維護成本、失敗模式與推翻條件，證據由 SRC-001 支持。",
        9: "系統以單一入口協調核心模組與外部邊界。\n\n~~~mermaid\nflowchart LR\n  U[操作者] --> M[核心模組]\n  M --> O[可驗證結果]\n~~~",
        10: "### MOD-001 核心模組\n\n擁有輸入驗證、核心規則與結果輸出；目錄邊界禁止其他模組繞過公開契約。",
        12: """### CLI-001 規格工具命令

| 欄位 | 契約 |
|---|---|
| command | spec-tool |
| subcommands | run、validate |
| arguments | 輸入路徑為必要位置參數 |
| options | --output 與 --format 有固定預設 |
| config_precedence | option 高於環境變數、設定檔與內建預設 |
| stdout | 只輸出穩定結果 |
| stderr | 只輸出診斷與進度 |
| exit_codes | 0 成功、2 輸入錯誤、3 執行失敗 |
| cancellation_signals | SIGINT 與平台等效取消會安全停止 |
| partial_results | 取消時輸出帶 incomplete=true 的部分結果 |
| machine_schema | JSON object 固定必要欄位 |
| schema_version | schema_version=1 |
| deterministic_order | 所有陣列依 canonical key 穩定排序 |
| atomic_output | 同目錄暫存後原子替換 |
| existing_output_cleanup | 既有檔明確覆寫，失敗清除暫存 |
| path | 路徑正規化且限制允許根 |
| encoding | UTF-8 與 Unicode 正規化 |
| symlink_junction_boundary | symlink、junction 與 ancestor 不得逃出根 |
| case_reserved_long_paths | 定義大小寫、保留名稱與長路徑差異 |
| offline | 完全離線可執行且不外傳資料 |
| tty_pipe_color | pipe 關閉色彩，TTY 才顯示進度 |
| windows | Windows fixture 驗證 junction 與保留名稱 |
| macos | macOS fixture 驗證 Unicode 與大小寫差異 |
| linux | Linux fixture 驗證 symlink 與權限拒絕 |
| nfr | NFR-001 |
| tests | TEST-001 |""",
        14: "### SEC-001 基本安全控制\n\n以最小權限處理輸入，不記錄祕密；惡意路徑以拒絕和稽核證據驗收。",
        15: "### OPS-001 執行觀測與人工處置\n\n每次執行記錄結果、耗時與錯誤類型；失敗可由相同輸入重現，且不發送外部訊息。",
        16: "建置固定依賴版本與產物雜湊；發布前執行測試、掃描、清單驗證與回滾演練。",
        17: "### TEST-001 端到端驗證\n\n先建立失敗測試，再做最小實作使其通過，獨立審查後保持所有測試為綠燈。",
        18: "### SLICE-001 最小垂直切片\n\n從輸入到可觀察結果完成 FR-001；驗證包含正常、錯誤、權限拒絕與恢復路徑。",
        19: f"""### 19.1 完整角色責任

| 角色 | 責任 | 輸入 | 產出 | 可決定 | 必須升級 | 驗證 |
|---|---|---|---|---|---|---|
{role_rows}

### 19.2 canonical 多代理治理

| 固定交換路徑 | 用途／契約 | 唯一真相來源 | 映射模式 | 同步驗證／hash |
|---|---|---|---|---|
{chr(10).join(governance_rows)}

外部研究使用 EVD，實際工作驗證使用 VER；兩者不可互相冒充。inspection reviewer 不得是 WU owner，manual 只由使用者簽署。

### WU-001 可續作工作

保存目標、依賴、證據、交棒欄位與可直接執行的下一步。""",
        22: "### RISK-001 環境漂移\n\n環境差異可能造成結果漂移；緩解方式是固定版本並在每個發布閘門重驗。",
        23: "### QG-001 發布閘門\n\n要求需求、測試、切片與來源完全追溯，且所有 error gate 通過才可發布。",
        24: """### 24.1 開始前

核對規格 revision、scope fingerprint 與目前 SLICE，載入所有關聯 ID。第一個工作單元要列出目標、依賴、檔案範圍、驗證命令、失敗停止條件、批准與交接欄位；規格矛盾、能力不足或驗證失敗時停止受影響分支，不假設特定 CLI 或代理品牌。""",
        25: f"""| ID | 標題 | 發布者 | 直接 URL | 查證日 | 版本 | 支持主張 | 限制／適用範圍 | 關聯 |
|---|---|---|---|---|---|---|---|---|
| SRC-001 | 範例正式規格 | 範例發布者 | https://example.org/spec | {today} | 1 | 支持契約格式與狀態 | 只支持自測協定，不支持專案選型 | ADR-001 |""",
    }
    if web:
        sections[7] += """

| NFR ID | 指標 | 數值門檻 | 負載／環境 | 百分位／窗口 | 容量／成長 | 降級／停止 | 量測／證據 | TEST |
|---|---|---|---|---|---|---|---|---|
| NFR-001 | 端到端延遲 | p95 400 ms | 1000 併發的固定資料集 | p95／15 分鐘 | 每月成長 10% | 超標時停止非核心批次 | 壓測報告與趨勢 | TEST-001 |"""
        sections[11] = "### DATA-001 任務狀態\n\n保存任務狀態並定義建立、讀取、保存、保留、刪除與復原。\n\n~~~mermaid\nflowchart LR\n  I[輸入] --> D[(DATA-001)]\n  D --> R[結果]\n~~~"
        sections[12] = "### API-001 任務介面\n\n定義請求、回應、錯誤、重試、冪等、未知欄位與版本相容。\n\n~~~mermaid\nsequenceDiagram\n  participant C as Client\n  participant A as API\n  C->>A: request\n  A-->>C: response\n~~~"
        sections[13] = """### UI-001 核心任務介面

| UI ID | 流程／資訊架構／導覽 | 設計 token | 響應式／斷點 | 鍵盤／焦點 | 對比 | 語意／aria／輔助科技 | 載入 | 空狀態 | 錯誤狀態 | 停用 | NFR | TEST |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| UI-001 | 從輸入到結果的單一路徑與返回點 | 色彩、字體、間距語意 token | 320px 至寬螢幕的內容斷點 | 邏輯焦點順序與可見焦點 | 文字 4.5:1 | 原生語意、名稱與狀態由螢幕閱讀器驗證 | 顯示進度並可取消 | 說明無資料原因與下一步 | 錯誤含影響、重試與追蹤碼 | 停用時說明原因 | NFR-001 | TEST-001 |"""
        sections[14] = """### SEC-001 敏感資料控制

| SEC ID | 資料／資產分級 | 處理目的 | 威脅／濫用 | 控制 | 保留／刪除 | 授權／拒絕 | 殘餘風險 | NFR | TEST |
|---|---|---|---|---|---|---|---|---|---|
| SEC-001 | 個人識別與祕密分為機密 | 只為完成核心任務與必要安全稽核 | 越權讀取、重放與日誌洩漏 | 最小權限、加密、遮罩與稽核 | 目的完成後 30 天刪除且涵蓋備份輪替 | 伺服端逐資源授權，未明示即拒絕 | 受限管理員仍可能誤用，需定期審查 | NFR-001 | TEST-001 |"""
        sections[20] = """| 判準 | 結果 | 證據 |
|---|---|---|
| 工作反覆再生 | true | 每次實作變更都會重新產生漂移檢查工作 |
| 單次不足以維持成果 | true | 單次檢查無法覆蓋後續持續變更 |
| 控制器跨工作階段自行執行、驗證與推進 | true | 控制器保存游標並在下一輪執行檢查與驗證 |

| ID | 目的 | 非目標 | owner | 關聯 OPS／RISK | 發現來源／信任 | 觸發／cadence | 漏跑／重疊 | 前置 | 狀態／cursor／checkpoint | writer／CAS／lease | 去重／idempotency／reopen | 允許動作 | 禁止動作 | 驗證 | 預算／上限 | 人類 gate | circuit breaker | 觀測／指標 | 升級 | 停止／退役 | 降級／人工 fallback | NFR | TEST |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| LOOP-001 | 維持規格與實作一致 | 不自行合併、發布或改產品方向 | 營運負責人 | OPS-001、RISK-001 | 主分支 commit 與 canonical spec hash，兩者皆受信 | 每次主分支變更後，UTC | 漏跑按 commit cursor 補跑；同 key 不重疊 | spec 與測試基線可讀且 scope 未過期 | 保存 revision、cursor 與原子 checkpoint | 單 writer lease；revision CAS，逾時釋放 | commit+spec hash 作 work key；輸入變更才 reopen；動作冪等 | 唯讀比較並提出修正請求 | 不直接改碼、合併、發布或擴權 | TEST-001 驗證差異、權限與無回歸 | 每輪 10 分鐘／100 檔；每日 60 分鐘 | 修改前需人類批准，逾時轉人工 | 連續 3 次失敗或範圍暴增即停 | 每輪差異數、錯誤率、耗時與預算 | 交給營運負責人，附 run ID、cursor 與 VER | 目標退役或 30 天無價值即停止 | 輸出人工檢查清單與重啟步驟 | NFR-001 | TEST-001 |"""
        sections[21] = """| 需求 | 目標 | 領域 | 模組 | 資料 | 介面 | 測試 | 切片 |
|---|---|---|---|---|---|---|---|
| FR-001 | GOAL-001 | DOM-001 | MOD-001 | DATA-001 | API-001 | TEST-001 | SLICE-001 |
| NFR-001 | GOAL-001 | DOM-001 | MOD-001 | DATA-001 | API-001 | TEST-001 | SLICE-001 |
| UI-001 | GOAL-001 | DOM-001 | MOD-001 | DATA-001 | API-001 | TEST-001 | SLICE-001 |
"""
    else:
        sections[11] = "本章不適用。理由：此 CLI 不保存專案資料，輸入只在程序記憶體存在。重新啟用條件：新增持久化、快取、歷程或復原需求時。"
        sections[13] = "本章不適用。理由：此專案只有 CLI 文字互動，沒有圖形或視覺介面。重新啟用條件：新增 web、mobile、desktop 或 TUI 視覺介面時。"
        sections[20] = """本次不建立自主迴圈；不適用理由是三項必要判準均不成立。重新啟用條件：工作會持續再生且需控制器跨工作階段自行閉環時。

| 判準 | 結果 | 證據 |
|---|---|---|
| 工作反覆再生 | false | 工具建置與驗證完成後不會自行產生新工作 |
| 單次不足以維持成果 | false | 單次交付即可維持本次明定成果 |
| 控制器跨工作階段自行執行、驗證與推進 | false | 執行只由操作者明確啟動且不跨工作階段續跑 |
"""
        sections[21] = """| 需求 | 目標 | 領域 | 模組 | 測試 | 切片 |
|---|---|---|---|---|---|
| FR-001 | GOAL-001 | DOM-001 | MOD-001 | TEST-001 | SLICE-001 |
| NFR-001 | GOAL-001 | DOM-001 | MOD-001 | TEST-001 | SLICE-001 |
"""
    output = frontmatter
    for number, title in EXPECTED_SECTIONS.items():
        output += f"\n## {number}. {title}\n\n{sections[number].strip()}\n"
    return output


def duplicate_first_contract_row(content: str, identifier: str) -> str:
    """自測輔助：複製第一個 canonical ID 表格列。"""

    for line in content.splitlines():
        cells = parse_table_cells(line)
        if cells and cells[0] == identifier:
            return content.replace(line, f"{line}\n{line}", 1)
    raise ValueError(f"找不到自測契約列：{identifier}")


def replace_section_body(content: str, number: int, replacement: str) -> str:
    pattern = re.compile(
        rf"(?s)(## {number}\. [^\n]+\n\n).*?(?=\n## {number + 1}\.|\Z)"
    )
    return pattern.sub(lambda match: match.group(1) + replacement.rstrip(), content, count=1)


def wrap_section_body(content: str, number: int, opener: str, closer: str) -> str:
    pattern = re.compile(
        rf"(?s)(## {number}\. [^\n]+\n\n)(.*?)(?=\n## {number + 1}\.|\Z)"
    )
    return pattern.sub(
        lambda match: match.group(1) + opener + "\n" + match.group(2).rstrip() + "\n" + closer,
        content,
        count=1,
    )


def run_self_test() -> int:
    template_path = Path(__file__).resolve().parent.parent / "assets" / "program-spec-template.md"
    if not template_path.is_file():
        print(json.dumps({"self_test": False, "reason": f"找不到完整模板：{template_path}"}, ensure_ascii=False, indent=2))
        return 1
    template = template_path.read_text(encoding="utf-8")
    template_fixture = re.sub(r"\{\{[^{}\n]+\}\}", "已驗證內容", template)
    _, body_start, fm_errors = parse_frontmatter(template_fixture)
    _, template_order = parse_sections(template_fixture, body_start)
    if fm_errors or template_order != list(range(26)):
        print(json.dumps({"self_test": False, "reason": "完整模板的 0 至 25 主章解析失敗", "order": template_order, "errors": fm_errors}, ensure_ascii=False, indent=2))
        return 1
    template_codes = {item["code"] for item in validate_file(template_path)["errors"]}
    if "TEMPLATE_CONTROL" not in template_codes:
        print(json.dumps({"self_test": False, "reason": "未攔截 TEMPLATE_CONTROL"}, ensure_ascii=False, indent=2))
        return 1

    today_value = date.today()
    today = today_value.isoformat()
    cli_spec = self_test_spec(today, web=False)
    web_spec = self_test_spec(today, web=True)
    offline_spec = (
        cli_spec.replace('research_mode: "online_current"', 'research_mode: "offline_accepted"', 1)
        .replace(f'research_as_of: "{today}"', 'research_as_of: "not-current"', 1)
        .replace('research_acceptance_ref: "none"', 'research_acceptance_ref: "UDEC-001"', 1)
        .replace(
            "研究比較針對 ADR-001 檢查相容性、維護成本、失敗模式與推翻條件，證據由 SRC-001 支持。",
            "外部來源未於本次查證，只保存待查入口；恢復網路後重驗是開工前阻塞 gate。ADR-001 不宣稱目前版本或最新支援。",
            1,
        )
        .replace(f"| {today} | 1 |", "| not-current | 1 |", 1)
        .replace(
            "只支持自測協定，不支持專案選型",
            "未於本次查證，只是恢復網路後的待查入口",
            1,
        )
    )
    brownfield_contract = """\n\n### 8.5 既有系統遷移契約\n\n| ADR ID | 現況基線 | 消費者／依賴 | 相容策略 | 遷移／切換 | 回復／回滾 | NFR | TEST |\n|---|---|---|---|---|---|---|---|\n| ADR-001 | 既有 v1 API 與資料結構盤點已凍結 | CLI、自動化腳本與匯出消費者 | 先擴充後收斂，舊讀者保留一版相容窗 | 影子讀取、雙寫驗證、分批切換 | 停止新寫入並切回 v1，保留對帳報告 | NFR-001 | TEST-001 |\n"""
    brownfield_spec = (
        web_spec.replace('implementation_mode: "greenfield"', 'implementation_mode: "migration"', 1)
        .replace("existing_system: false", "existing_system: true", 1)
        .replace("\n## 9. 系統上下文與架構", brownfield_contract + "\n## 9. 系統上下文與架構", 1)
    )
    ui_summary_table = """### 13.0 UI 摘要（不是 canonical 契約）

| UI ID | 元件／模式 | 語意 | 狀態 | 鍵盤／焦點 | 資料與驗證 | 錯誤／恢復 |
|---|---|---|---|---|---|---|
| UI-001 | 工作台 | 主區域 | ready | 依 canonical 契約 | 依 TEST-001 | 可重試 |

"""
    web_with_ui_summary = web_spec.replace(
        "### UI-001 核心任務介面",
        ui_summary_table + "### UI-001 核心任務介面",
        1,
    )
    web_two_of_three = web_spec.replace(
        "| 控制器跨工作階段自行執行、驗證與推進 | true | 控制器保存游標並在下一輪執行檢查與驗證 |",
        "| 控制器跨工作階段自行執行、驗證與推進 | false | 由外部控制器重新啟動，但前兩項仍要求建立受治理 Loop |",
        1,
    )
    cli_with_normative_examples = cli_spec.replace(
        "唯一公開成果是 PROGRAM_SPEC.md；",
        "唯一公開成果是 PROGRAM_SPEC.md；未完成的交易不得發布。\n\n````text\nFR-1 是錯誤格式範例。\n```\n仍在四反引號 fence 中。\n````\n\n<!-- FR-2 也是隱藏範例 -->\n\n",
        1,
    )
    detected: dict[str, list[str]] = {}
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        for name, content in (
            ("valid-cli", cli_spec),
            ("valid-web", web_spec),
            ("valid-offline", offline_spec),
            ("valid-brownfield", brownfield_spec),
            ("valid-ui-summary", web_with_ui_summary),
            ("valid-loop-two-of-three", web_two_of_three),
            ("valid-hidden-examples", cli_with_normative_examples),
        ):
            case_dir = root / name
            case_dir.mkdir()
            path = case_dir / "PROGRAM_SPEC.md"
            path.write_text(content, encoding="utf-8")
            report = validate_file(
                path,
                strict_current=name != "valid-offline",
                public_dir=case_dir,
                today=today_value,
            )
            if not report["valid"]:
                print(json.dumps({"self_test": False, "reason": f"{name} 正向案例未通過", "errors": report["errors"]}, ensure_ascii=False, indent=2))
                return 1

        yesterday = (today_value - timedelta(days=1)).isoformat()
        tomorrow = (today_value + timedelta(days=1)).isoformat()
        role_keyword_bag = re.sub(
            r"(?m)^\| (ROLE-(?:0[1-9]|1[0-2])) \|[^\n]+$",
            lambda match: f"| {match.group(1)} | x | x | x | x | x | x |",
            cli_spec,
        )
        isolated_test = cli_spec.replace(
            "### TEST-001 端到端驗證",
            "### TEST-001 端到端驗證\n\n既有驗證。\n\n### TEST-999 孤立測試",
            1,
        ).replace(
            "## 22. 風險、決策與開放項",
            "孤立端點登錄：TEST-999\n\n## 22. 風險、決策與開放項",
            1,
        )
        private_key_begin = "-----BEGIN " + "PRIVATE KEY-----"
        private_key_end = "-----END " + "PRIVATE KEY-----"
        negative_cases = {
            "quoted_boolean": (cli_spec.replace("has_data: false", 'has_data: "false"', 1), "FM_BOOLEAN"),
            "short_governance_id": (cli_spec.replace("QG-001", "QG-1", 1), "ID_WIDTH"),
            "invalid_role": (cli_spec.replace("ROLE-01", "ROLE-13", 1), "ID_ROLE_RANGE"),
            "incomplete_role_set": (
                re.sub(r"(?m)^\| ROLE-12 \|[^\n]*\n", "", cli_spec, count=1),
                "ROLE_SET",
            ),
            "missing_governance_path": (cli_spec.replace("docs/HANDOFF.md", "docs/HANDOVER.md", 1), "GOVERNANCE_PATH"),
            "broken_approval_contract": (cli_spec.replace("APPROVED-NNN", "APPROVAL-NNN"), "GOVERNANCE_APPROVAL"),
            "placeholder": (cli_spec.replace("唯一公開成果", "待補\n\n唯一公開成果", 1), "PLACEHOLDER_ZH"),
            "loop_mismatch": (cli_spec.replace("needs_loop: false", "needs_loop: true", 1), "LOOP_MISMATCH"),
            "data_mismatch": (cli_spec.replace("has_data: false", "has_data: true", 1), "DATA_REQUIRED"),
            "local_attachment": (cli_spec.replace("唯一公開成果是 PROGRAM_SPEC.md", "唯一公開成果是 PROGRAM_SPEC.md，另見 [API](openapi.yaml)", 1), "LOCAL_ATTACHMENT"),
            "duplicate_definition": (
                cli_spec.replace(
                    "### FR-001 可重現結果",
                    "### FR-001 重複定義\n\n此定義不得通過。\n\n### FR-001 可重現結果",
                    1,
                ),
                "ID_DUPLICATE_DEFINITION",
            ),
            "undefined_trace_endpoint": (cli_spec.replace("| FR-001 | GOAL-001 | DOM-001 |", "| FR-001 | GOAL-001 | DOM-999 |", 1), "TRACE_ENDPOINT_UNDEFINED"),
            "adjacent_trace_leak": (
                cli_spec
                .replace(
                    "接受合法輸入後產生可重現結果；無效輸入必須拒絕、給原因且不留下部分變更。",
                    "接受合法輸入後產生可重現結果；無效輸入必須拒絕、給原因且不留下部分變更。\n\n### FR-002 第二種結果\n\n產生第二種可驗證結果。",
                    1,
                )
                .replace(
                    "| FR-001 | GOAL-001 | DOM-001 | MOD-001 | TEST-001 | SLICE-001 |",
                    "| FR-001 | GOAL-001 | DOM-001 | MOD-001 | 無 | 無 |\n| FR-002 | GOAL-001 | DOM-001 | MOD-001 | TEST-001 | SLICE-001 |",
                    1,
                ),
                "TRACE_FR_CHAIN",
            ),
            "html_local_href": (
                cli_spec.replace("唯一公開成果是 PROGRAM_SPEC.md", '唯一公開成果是 PROGRAM_SPEC.md。<a href="openapi.yaml">API</a>', 1),
                "LOCAL_ATTACHMENT",
            ),
            "html_local_src": (
                cli_spec.replace("唯一公開成果是 PROGRAM_SPEC.md", '唯一公開成果是 PROGRAM_SPEC.md。<img src="../design.png">', 1),
                "LOCAL_ATTACHMENT",
            ),
            "html_local_srcset": (
                cli_spec.replace("唯一公開成果是 PROGRAM_SPEC.md", '唯一公開成果是 PROGRAM_SPEC.md。<img srcset="small.png 1x, https://example.org/large.png 2x">', 1),
                "LOCAL_ATTACHMENT",
            ),
            "css_local_url": (
                cli_spec.replace("唯一公開成果是 PROGRAM_SPEC.md", '唯一公開成果是 PROGRAM_SPEC.md。<div style="background:url(../design.png)">圖</div>', 1),
                "LOCAL_ATTACHMENT",
            ),
            "markdown_reference_local": (
                cli_spec.replace(
                    "唯一公開成果是 PROGRAM_SPEC.md",
                    "唯一公開成果是 PROGRAM_SPEC.md，另見 [API][api]。\n\n[api]: openapi.yaml",
                    1,
                ),
                "LOCAL_ATTACHMENT",
            ),
            "autolink_local": (
                cli_spec.replace(
                    "唯一公開成果是 PROGRAM_SPEC.md",
                    "唯一公開成果是 PROGRAM_SPEC.md。<file:///" + "C" + ":/x.md>",
                    1,
                ),
                "LOCAL_ATTACHMENT",
            ),
            "cli_alias": (
                cli_spec.replace('interaction_modes: "cli,keyboard"', 'interaction_modes: "terminal,keyboard"', 1),
                "FM_INTERACTION_ENUM",
            ),
            "cli_missing_field": (
                cli_spec.replace("| stderr | 只輸出診斷與進度 |\n", "", 1),
                "CLI_CONTRACT_FIELD_MISSING",
            ),
            "loop_duplicate_criterion": (
                web_spec.replace(
                    "| 工作反覆再生 | true | 每次實作變更都會重新產生漂移檢查工作 |",
                    "| 工作反覆再生 | true | 每次實作變更都會重新產生漂移檢查工作 |\n| 工作反覆再生 | false | 衝突的重複列 |",
                    1,
                ),
                "LOOP_CRITERION_DUPLICATE",
            ),
            "loop_duplicate_id": (
                duplicate_first_contract_row(web_spec, "LOOP-001"),
                "LOOP_CONTRACT_DUPLICATE",
            ),
            "loop_keyword_bag": (
                web_spec.replace("| circuit breaker |", "| 熔斷關鍵字 |", 1),
                "LOOP_CONTRACT_COLUMN",
            ),
            "id_reference_only": (
                cli_spec.replace("### GOAL-001 端到端成果", "相關項目 GOAL-001 僅被提及", 1),
                "ID_PRIMARY_DEFINITION",
            ),
            "sensitive_keyword_bag": (
                web_spec.replace("| 資料／資產分級 |", "| 資料分類關鍵字 |", 1),
                "SENSITIVE_CONTRACT_COLUMN",
            ),
            "ui_keyword_bag": (
                web_spec.replace("| 鍵盤／焦點 |", "| 鍵盤焦點關鍵字 |", 1),
                "UI_CONTRACT_COLUMN",
            ),
            "scale_keyword_bag": (
                web_spec.replace("| 數值門檻 |", "| 快速且大量 |", 1),
                "SCALE_CONTRACT_COLUMN",
            ),
            "schedule_keyword_bag": (
                web_spec.replace("needs_schedule: false", "needs_schedule: true", 1).replace(
                    "| ID | 目的 | 非目標 |",
                    "| ID | 類型 | 觸發／時區 | 由誰執行 | 固定步驟或通知 | 冪等關鍵字 | 證據 | 失敗／漏跑處理 | NFR | TEST |\n|---|---|---|---|---|---|---|---|---|---|\n| OPS-002 | 排程 | 每日 UTC | 系統 | 執行檢查 | 冪等 | VER-001 | 轉人工 | NFR-001 | TEST-001 |\n\n| ID | 目的 | 非目標 |",
                    1,
                ),
                "SCHEDULE_CONTRACT_COLUMN",
            ),
            "existing_keyword_bag": (
                brownfield_spec.replace("| 現況基線 |", "| 現況關鍵字 |", 1),
                "EXISTING_CONTRACT_COLUMN",
            ),
            "offline_high_risk": (
                offline_spec.replace('risk_level: "medium"', 'risk_level: "high"', 1),
                "OFFLINE_HIGH_RISK",
            ),
            "offline_without_acceptance": (
                offline_spec.replace('research_acceptance_ref: "UDEC-001"', 'research_acceptance_ref: "none"', 1),
                "FM_RESEARCH_ACCEPTANCE",
            ),
            "fenced_role_contract": (
                wrap_section_body(cli_spec, 19, "````text", "````"),
                "ROLE_SET",
            ),
            "commented_role_contract": (
                wrap_section_body(cli_spec, 19, "<!--", "-->"),
                "ROLE_SET",
            ),
            "commented_source_contract": (
                wrap_section_body(cli_spec, 25, "<!--", "-->"),
                "ID_REQUIRED",
            ),
            "role_keyword_values": (role_keyword_bag, "ROLE_CONTRACT_VALUE"),
            "primary_heading_prose": (
                cli_spec.replace("### FR-001 可重現結果", "### 6.2.1 相關摘要提及 FR-001", 1),
                "ID_PRIMARY_DEFINITION",
            ),
            "isolated_reverse_trace": (isolated_test, "TRACE_MISSING"),
            "modifier_only_interaction": (
                cli_spec.replace('interaction_modes: "cli,keyboard"', 'interaction_modes: "keyboard"', 1),
                "FM_INTERACTION_PRIMARY",
            ),
            "ui_none_with_definition": (
                replace_section_body(
                    cli_spec,
                    13,
                    "本章不適用。理由：沒有視覺介面。重新啟用條件：新增 web 時。\n\n### UI-001 隱藏工作台\n\n此定義與 none 衝突。",
                ),
                "UI_NONE_CONFLICT",
            ),
            "research_one_day_old": (
                cli_spec.replace(today, yesterday),
                "RESEARCH_STALE",
            ),
            "source_after_snapshot": (
                cli_spec.replace(f"| {today} | 1 |", f"| {tomorrow} | 1 |", 1),
                "SOURCE_AFTER_SNAPSHOT",
            ),
            "compact_research_date": (
                cli_spec.replace(f'research_as_of: "{today}"', f'research_as_of: "{today.replace("-", "")}"', 1),
                "FM_DATE",
            ),
            "datetime_without_timezone": (
                cli_spec.replace(f'generated_at: "{today}T12:00:00+08:00"', f'generated_at: "{today}T12:00:00"', 1),
                "FM_DATETIME",
            ),
            "future_generated_date": (
                cli_spec.replace(f'generated_at: "{today}T12:00:00+08:00"', f'generated_at: "{tomorrow}T12:00:00+08:00"', 1),
                "FM_GENERATED_FUTURE",
            ),
            "invalid_https_hostname": (
                cli_spec.replace("唯一公開成果是 PROGRAM_SPEC.md", "唯一公開成果是 [壞連結](https://)", 1),
                "INVALID_HTTPS_URL",
            ),
            "html_unquoted_local_src": (
                cli_spec.replace("唯一公開成果是 PROGRAM_SPEC.md", "唯一公開成果是 PROGRAM_SPEC.md。<img src=../hidden-design.png>", 1),
                "LOCAL_ATTACHMENT",
            ),
            "source_required_fields": (
                cli_spec.replace(
                    f"| SRC-001 | 範例正式規格 | 範例發布者 | https://example.org/spec | {today} | 1 |",
                    f"| SRC-001 |  |  | https://example.org/spec | {today} |  |",
                    1,
                ),
                "SOURCE_FIELD",
            ),
            "private_key_in_fence": (
                cli_spec.replace(
                    "唯一公開成果是 PROGRAM_SPEC.md；",
                    f"唯一公開成果是 PROGRAM_SPEC.md；\n\n```text\n{private_key_begin}\nZXhhbXBsZQ==\n{private_key_end}\n```\n",
                    1,
                ),
                "SECRET_PRIVATE_KEY",
            ),
            "missing_loop_state_contract": (
                web_spec.replace("docs/loops/STATE-NNN.md", "docs/loops/STATE-ALT.md", 1),
                "GOVERNANCE_PATH",
            ),
        }
        for name, (content, expected_code) in negative_cases.items():
            case_dir = root / name
            case_dir.mkdir()
            path = case_dir / "PROGRAM_SPEC.md"
            path.write_text(content, encoding="utf-8")
            codes = sorted({item["code"] for item in validate_file(path, strict_current=True, today=today_value)["errors"]})
            if expected_code not in codes:
                print(json.dumps({"self_test": False, "reason": f"{name} 未攔截 {expected_code}", "codes": codes}, ensure_ascii=False, indent=2))
                return 1
            detected[name] = codes

        filename_dir = root / "wrong-filename"
        filename_dir.mkdir()
        wrong_path = filename_dir / "SPEC.md"
        wrong_path.write_text(cli_spec, encoding="utf-8")
        filename_codes = {item["code"] for item in validate_file(wrong_path, today=today_value)["errors"]}
        if "FILE_NAME" not in filename_codes:
            print(json.dumps({"self_test": False, "reason": "未攔截錯誤檔名"}, ensure_ascii=False, indent=2))
            return 1
        detected["wrong_filename"] = sorted(filename_codes)

        public_dir = root / "two-public-files"
        public_dir.mkdir()
        public_path = public_dir / "PROGRAM_SPEC.md"
        public_path.write_text(cli_spec, encoding="utf-8")
        (public_dir / "openapi.yaml").write_text("openapi: 3.2.0\n", encoding="utf-8")
        public_codes = {item["code"] for item in validate_file(public_path, public_dir=public_dir, today=today_value)["errors"]}
        if "PUBLIC_FILE_COUNT" not in public_codes:
            print(json.dumps({"self_test": False, "reason": "未攔截第二份公開 Markdown"}, ensure_ascii=False, indent=2))
            return 1
        detected["second_public_markdown"] = sorted(public_codes)

        age_dir = root / "age-policy"
        age_dir.mkdir()
        age_path = age_dir / "PROGRAM_SPEC.md"
        age_path.write_text(cli_spec, encoding="utf-8")
        age_codes = {item["code"] for item in validate_file(age_path, max_age_days=31, today=today_value)["errors"]}
        if "AGE_POLICY" not in age_codes:
            print(json.dumps({"self_test": False, "reason": "未攔截放寬研究新鮮度上限"}, ensure_ascii=False, indent=2))
            return 1
        detected["age_policy"] = sorted(age_codes)

    table_fixture = f"""| ID | 標題 | 發布者 | 直接 URL | 查證日 | 版本 | 支持主張 | 限制／適用範圍 | 關聯 |
|---|---|---|---|---|---|---|---|---|
| SRC-001 | 規格 | 發布者 | https://example.org/spec | {today} | 1 | 支持契約格式 | 僅限指定協定 | ADR-001 |
"""
    registry = source_registry_rows(table_fixture)
    if len(registry) != 1 or registry[0]["identifier"] != "SRC-001":
        print(json.dumps({"self_test": False, "reason": "來源登錄表解析失敗", "rows": registry}, ensure_ascii=False, indent=2))
        return 1
    print(json.dumps({"self_test": True, "positive_cases": ["valid-cli", "valid-web", "valid-offline", "valid-brownfield", "valid-ui-summary", "valid-loop-two-of-three", "valid-hidden-examples"], "negative_cases": detected, "template_sections": 26, "template_control": "rejected", "source_registry_table": "parsed"}, ensure_ascii=False, indent=2, sort_keys=True))
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="驗證單一完整程式規格書")
    parser.add_argument("spec", type=Path, nargs="?", help="要驗證的 Markdown 規格")
    parser.add_argument("--strict-current", action="store_true", help="過期研究與來源視為錯誤")
    parser.add_argument("--max-age-days", type=int, default=30, help="允許的研究新鮮度天數")
    parser.add_argument("--public-dir", type=Path, help="檢查同目錄是否有其他 single_file 規格")
    parser.add_argument("--json", action="store_true", help="輸出 JSON 報告")
    parser.add_argument("--fail-on-warning", action="store_true", help="有警告時使用非零結束碼")
    parser.add_argument("--self-test", action="store_true", help="執行內建負向測試")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.self_test:
        return run_self_test()
    if args.spec is None:
        print("錯誤：必須提供規格檔，或使用 --self-test", file=sys.stderr)
        return 2
    if args.max_age_days < 0 or args.max_age_days > MAX_RESEARCH_AGE_DAYS:
        print(f"錯誤：--max-age-days 必須介於 0 與 {MAX_RESEARCH_AGE_DAYS}", file=sys.stderr)
        return 2
    report = validate_file(
        args.spec,
        strict_current=args.strict_current,
        max_age_days=args.max_age_days,
        public_dir=args.public_dir,
    )
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print_human(report)
    if not report["valid"] or (args.fail_on_warning and report["warnings"]):
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
