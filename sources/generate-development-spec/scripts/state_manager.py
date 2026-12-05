#!/usr/bin/env python3
"""管理規格工作的可續作狀態、局部失效與單檔發布閘門。

只使用 Python 標準函式庫。所有狀態更新都經過具 owner、PID、建立時間與
TTL 的互斥鎖，並以同目錄暫存檔 + fsync + os.replace 原子寫入。
"""

from __future__ import annotations

import argparse
import hashlib
import ipaddress
import io
import json
import os
import re
import shutil
import socket
import stat
import sys
import tempfile
import time
import uuid
from contextlib import contextmanager, redirect_stderr, redirect_stdout
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Iterator
from urllib.parse import urlparse


SCHEMA_VERSION = "4.2"
DEFAULT_STATE = Path(".spec-work/spec-state.json")
FIXED_OUTPUT = "PROGRAM_SPEC.md"
DEFAULT_LOCK_TIMEOUT_SECONDS = 8.0
DEFAULT_LOCK_TTL_SECONDS = 120.0
MAX_EVIDENCE_AGE_DAYS = 30
MAX_STATE_BYTES = 16 * 1024 * 1024
CANONICAL_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
RFC3339_DATETIME_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$"
)
DNS_NAME_RE = re.compile(
    r"(?=.{1,253}\Z)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+"
    r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?",
    re.IGNORECASE,
)
RESEARCH_MODES = ("online_current", "offline_accepted")
SOURCE_AUTHORITIES = ("official_source", "primary_source", "secondary_source")
BASIS_AUTHORITIES = (
    "project_artifact",
    "user",
    "agent_inference",
    "architecture_review",
    *SOURCE_AUTHORITIES,
)

STAGES = (
    "intake",
    "research",
    "discovery",
    "architecture",
    "modeling",
    "review",
    "validation",
    "ready",
)
GATES = tuple(f"G{i}" for i in range(7))
ROLES = tuple(f"ROLE-{i:02d}" for i in range(1, 13))
REQUIREMENT_ANSWER_FLAGS = (
    "PROBLEM_AND_OUTCOME",
    "USERS_AND_SCENARIOS",
    "SCOPE_AND_NON_GOALS",
    "DOMAIN_AND_RULES",
    "DATA_AND_LIFECYCLE",
    "INTERFACES_AND_INTEGRATIONS",
    "EXPERIENCE_AND_ACCESSIBILITY",
    "SECURITY_AND_PRIVACY",
    "DELIVERY_AND_OPERATIONS",
    "ACCEPTANCE_AND_SUCCESS",
)
LOOP_CONDITION_FLAGS = (
    "LOOP_RECURRING_WORK",
    "LOOP_SINGLE_RUN_INSUFFICIENT",
    "LOOP_AUTONOMOUS_CROSS_SESSION",
)
ROUTING_FLAGS = (
    "CURRENT_RESEARCH",
    "EXISTING_SYSTEM",
    "HAS_UI",
    "HAS_DATA",
    "HAS_API",
    "SENSITIVE",
    "HIGH_SCALE",
    "NEEDS_SCHEDULE",
    *LOOP_CONDITION_FLAGS,
    "NEEDS_LOOP",
    "HIGH_RISK",
)
DIMENSION_SUPPORT_VALUES = tuple(
    f"{name}={value}"
    for name in REQUIREMENT_ANSWER_FLAGS
    for value in ("true", "false")
)
ROUTE_SUPPORT_VALUES = tuple(
    f"{name}={value}" for name in ROUTING_FLAGS for value in ("true", "false")
)
CLASSIFIABLE_ROUTING_FLAGS = (
    "EXISTING_SYSTEM",
    "HAS_UI",
    "HAS_DATA",
    "HAS_API",
    "SENSITIVE",
    "HIGH_SCALE",
    "NEEDS_SCHEDULE",
    *LOOP_CONDITION_FLAGS,
)
WORK_UNIT_STATUSES = (
    "planned",
    "ready",
    "in_progress",
    "partial",
    "blocked",
    "completed",
    "invalidated",
    "cancelled",
)
HANDOFF_STATUSES = ("completed", "partial", "blocked", "invalidated")
SEVERITIES = ("low", "medium", "high", "critical")
USER_RECORD_KIND_RE = re.compile(r"^(?:note|custom\.[a-z0-9][a-z0-9_.-]{0,63})$")


def derive_needs_loop(flags: dict[str, bool]) -> bool:
    """唯一 Loop 衍生規則：三項判準至少兩項為 true。"""

    return sum(bool(flags[name]) for name in LOOP_CONDITION_FLAGS) >= 2


class StateError(RuntimeError):
    """狀態格式或轉移不合法。"""


def configure_utf8_streams() -> None:
    """讓 Windows 主控台與管線穩定輸出 UTF-8。"""

    for stream_name in ("stdout", "stderr"):
        stream = getattr(sys, stream_name, None)
        reconfigure = getattr(stream, "reconfigure", None)
        if callable(reconfigure):
            try:
                reconfigure(encoding="utf-8", errors="replace")
            except (OSError, ValueError):
                pass


def now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().replace(microsecond=0).isoformat()


def parse_canonical_date(value: str, label: str) -> date:
    if CANONICAL_DATE_RE.fullmatch(value) is None:
        raise StateError(f"{label} 必須是 canonical YYYY-MM-DD")
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise StateError(f"{label} 不是合法日期") from exc


def parse_rfc3339_datetime(value: str, label: str) -> datetime:
    if RFC3339_DATETIME_RE.fullmatch(value) is None:
        raise StateError(f"{label} 必須是含秒與時區的 RFC 3339 date-time")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise StateError(f"{label} 不是合法 date-time") from exc
    if parsed.utcoffset() is None:
        raise StateError(f"{label} 必須包含時區")
    return parsed


def parse_official_domain(value: str, label: str = "official_domain") -> str:
    """驗證可作 hostname 邊界的 canonical DNS 名稱，不接受 public-suffix 單標籤或 IP。"""

    domain = value.casefold().strip().rstrip(".")
    if DNS_NAME_RE.fullmatch(domain) is None:
        raise StateError(f"{label} 必須是至少兩個 label 的 canonical DNS hostname")
    try:
        ipaddress.ip_address(domain)
    except ValueError:
        return domain
    raise StateError(f"{label} 不可使用 IP 位址冒充官方發布網域")


def _reject_json_constant(value: str) -> None:
    raise ValueError(f"JSON 不允許非有限數值 {value}")


def strict_json_loads(raw: str) -> Any:
    return json.loads(raw, parse_constant=_reject_json_constant)


def assert_finite_json(value: Any, path: str = "$") -> None:
    if isinstance(value, float) and not (float("-inf") < value < float("inf")):
        raise StateError(f"{path} 含 JSON 不允許的 NaN/Infinity")
    if isinstance(value, dict):
        for key, child in value.items():
            assert_finite_json(child, f"{path}.{key}")
    elif isinstance(value, list):
        for index, child in enumerate(value):
            assert_finite_json(child, f"{path}[{index}]")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def canonical_hash(value: Any) -> str:
    assert_finite_json(value)
    encoded = json.dumps(
        value,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
        allow_nan=False,
    ).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _decision_projection(items: list[dict[str, Any]], id_key: str) -> list[dict[str, Any]]:
    volatile = {"recorded_at", "updated_at", "superseded_at"}
    return [
        {
            key: item[key]
            for key in sorted(item)
            if key not in volatile
        }
        for item in items
        if item.get("status") not in {"retracted", "superseded", "rejected", "invalidated"}
    ]


def scope_fingerprint_payload(state: dict[str, Any]) -> dict[str, Any]:
    """只納入會改變需求模型或選型語意的穩定資料。"""

    project = state["project"]
    scope = state["scope_model"]
    return {
        "project": {
            "name": project["name"],
            "root": project["root"],
            "output": project["output"],
            "output_contract": project["output_contract"],
            "implementation_mode": project["implementation_mode"],
            "risk_level": project["risk_level"],
            "research_mode": project["research_mode"],
            "research_acceptance_ref": project["research_acceptance_ref"],
        },
        "scope_model": {
            "objective": scope["objective"],
            "in_scope": scope["in_scope"],
            "out_of_scope": scope["out_of_scope"],
            "requirement_answer_flags": scope["requirement_answer_flags"],
            "answer_basis_ids": scope["answer_basis_ids"],
        },
        "routing_flags": state["routing_flags"],
        "facts": _decision_projection(state["facts"], "fact_id"),
        "user_decisions": _decision_projection(state["user_decisions"], "decision_id"),
        "assumptions": _decision_projection(state["assumptions"], "assumption_id"),
        "architecture_decisions": _decision_projection(
            state["architecture_decisions"], "decision_id"
        ),
    }


def refresh_scope_fingerprint(state: dict[str, Any]) -> None:
    state["scope_fingerprint"] = canonical_hash(scope_fingerprint_payload(state))


def _object_schema(
    required: list[str], properties: dict[str, Any], *, additional: bool = False
) -> dict[str, Any]:
    return {
        "type": "object",
        "required": required,
        "properties": properties,
        "additionalProperties": additional,
    }


def _string_list(*, unique: bool = True, min_items: int | None = None) -> dict[str, Any]:
    result: dict[str, Any] = {"type": "array", "items": {"type": "string"}}
    if unique:
        result["uniqueItems"] = True
    if min_items is not None:
        result["minItems"] = min_items
    return result


def get_json_schema() -> dict[str, Any]:
    """回傳與 assets/spec-state.schema.json 相同的可攜 JSON Schema。"""

    timestamp = {"type": "string", "format": "date-time"}
    id_pattern = lambda pattern: {"type": "string", "pattern": pattern}  # noqa: E731
    verification = _object_schema(
        ["status", "summary", "evidence_ids", "verification_ids", "checked_at"],
        {
            "status": {"enum": ["pending", "passed", "failed", "stale"]},
            "summary": {"type": "string"},
            # evidence_ids 僅連結研究 EVD；完成證明必須放 verification_ids。
            "evidence_ids": _string_list(),
            "verification_ids": _string_list(),
            "checked_at": {"type": "string"},
        },
    )
    decision_common = {
        "summary": {"type": "string", "minLength": 1},
        "status": {"type": "string", "minLength": 1},
        "source_ids": _string_list(),
        "affected_ids": _string_list(),
        "authority": {"enum": list(BASIS_AUTHORITIES)},
        "recorded_by": {"type": "string", "minLength": 1},
        "scope_revision": {"type": "integer", "minimum": 1},
        "relevant_dimensions": {
            "type": "array",
            "items": {"enum": list(DIMENSION_SUPPORT_VALUES)},
            "uniqueItems": True,
        },
        "relevant_flags": {
            "type": "array",
            "items": {"enum": list(ROUTE_SUPPORT_VALUES)},
            "uniqueItems": True,
        },
        "recorded_at": timestamp,
        "updated_at": timestamp,
    }
    gap = _object_schema(
        [
            "gap_id",
            "summary",
            "severity",
            "status",
            "owner",
            "resolution_condition",
            "affected_ids",
            "opened_at",
        ],
        {
            "gap_id": id_pattern(r"^GAP-[0-9]{4,}$"),
            "summary": {"type": "string", "minLength": 1},
            "severity": {"enum": list(SEVERITIES)},
            "status": {"enum": ["open", "resolved"]},
            "owner": {"type": "string", "minLength": 1},
            "resolution_condition": {"type": "string"},
            "affected_ids": _string_list(),
            "opened_at": timestamp,
            "resolved_at": {"type": "string"},
            "resolution": {"type": "string"},
        },
    )
    record_schema = _object_schema(
        ["record_id", "revision", "at", "actor", "kind", "summary", "payload"],
        {
            "record_id": id_pattern(r"^REC-[0-9]{6,}$"),
            "revision": {"type": "integer", "minimum": 1},
            "at": timestamp,
            "actor": {"type": "string", "minLength": 1},
            "kind": {"type": "string", "minLength": 1},
            "summary": {"type": "string", "minLength": 1},
            "payload": {"type": "object"},
        },
    )
    verification_record = _object_schema(
        [
            "verification_id",
            "work_unit_id",
            "kind",
            "command",
            "exit_code",
            "summary",
            "artifact_path",
            "artifact_sha256",
            "manual_accepted",
            "scope_revision",
            "scope_fingerprint",
            "affected_ids",
            "status",
            "recorded_by",
            "recorded_at",
        ],
        {
            "verification_id": id_pattern(r"^VER-[0-9]{4,}$"),
            "work_unit_id": id_pattern(r"^WU-[0-9]{3,}$"),
            "kind": {"enum": ["command", "inspection", "manual"]},
            "command": {"type": "string"},
            "exit_code": {"type": ["integer", "null"]},
            "summary": {"type": "string", "minLength": 1},
            "artifact_path": {"type": "string"},
            "artifact_sha256": {
                "type": "string",
                "pattern": r"^$|^[0-9a-f]{64}$",
            },
            "manual_accepted": {"type": "boolean"},
            "scope_revision": {"type": "integer", "minimum": 1},
            "scope_fingerprint": id_pattern(r"^[0-9a-f]{64}$"),
            "affected_ids": _string_list(min_items=1),
            "status": {"enum": ["passed", "failed", "invalidated"]},
            "recorded_by": {"type": "string", "minLength": 1},
            "recorded_at": timestamp,
        },
    )
    verification_record["allOf"] = [
        {
            "if": {
                "required": ["kind"],
                "properties": {"kind": {"const": "command"}},
            },
            "then": {
                "properties": {
                    "command": {"type": "string", "minLength": 1},
                    "exit_code": {"type": "integer"},
                    "manual_accepted": {"const": False},
                }
            },
        },
        {
            "if": {
                "required": ["kind"],
                "properties": {"kind": {"const": "inspection"}},
            },
            "then": {
                "properties": {
                    "command": {"const": ""},
                    "exit_code": {"const": None},
                    "manual_accepted": {"const": False},
                    "recorded_by": {"enum": list(ROLES)},
                }
            },
        },
        {
            "if": {
                "required": ["kind"],
                "properties": {"kind": {"const": "manual"}},
            },
            "then": {
                "properties": {
                    "command": {"const": ""},
                    "exit_code": {"const": None},
                    "manual_accepted": {"const": True},
                    "recorded_by": {"const": "user"},
                    "status": {"enum": ["passed", "invalidated"]},
                }
            },
        },
    ]
    schema = {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": "https://local.invalid/generate-development-spec/spec-state.schema.json",
        "title": "完整程式規格工作狀態",
        "description": "支援跨工作階段續作、局部失效、證據新鮮度與單檔發布的內部狀態。",
        "type": "object",
        "required": [
            "schema_version",
            "revision",
            "state_revision",
            "created_at",
            "updated_at",
            "project",
            "scope_revision",
            "scope_model",
            "scope_fingerprint",
            "routing_flags",
            "stage",
            "status",
            "stage_gate_status",
            "next_action",
            "facts",
            "user_decisions",
            "assumptions",
            "architecture_decisions",
            "blocking_gaps",
            "non_blocking_gaps",
            "work_units",
            "completed_work_units",
            "invalidated_work_units",
            "evidence_records",
            "verification_records",
            "handoffs",
            "review_findings",
            "trace_summary",
            "draft_checksum",
            "published_checksum",
            "last_validation",
            "scope_revisions",
            "records",
        ],
        "properties": {
            "schema_version": {"const": SCHEMA_VERSION},
            "revision": {"type": "integer", "minimum": 1},
            "state_revision": {"type": "integer", "minimum": 1},
            "created_at": timestamp,
            "updated_at": timestamp,
            "project": _object_schema(
                [
                    "name",
                    "root",
                    "output",
                    "output_contract",
                    "implementation_mode",
                    "risk_level",
                    "research_mode",
                    "research_acceptance_ref",
                ],
                {
                    "name": {"type": "string", "minLength": 1},
                    "root": {"type": "string", "minLength": 1},
                    "output": {"const": FIXED_OUTPUT},
                    "output_contract": {"const": "single_file"},
                    "implementation_mode": {
                        "enum": ["greenfield", "brownfield", "migration", "integration"]
                    },
                    "risk_level": {"enum": list(SEVERITIES)},
                    "research_mode": {"enum": list(RESEARCH_MODES)},
                    "research_acceptance_ref": {
                        "type": "string",
                        "pattern": r"^none$|^UDEC-[0-9]{3,}$",
                    },
                },
            ),
            "scope_revision": {"type": "integer", "minimum": 1},
            "scope_model": _object_schema(
                [
                    "objective",
                    "in_scope",
                    "out_of_scope",
                    "requirement_answer_flags",
                    "answer_basis_ids",
                ],
                {
                    "objective": {"type": "string", "minLength": 1},
                    "in_scope": _string_list(),
                    "out_of_scope": _string_list(),
                    "requirement_answer_flags": _object_schema(
                        list(REQUIREMENT_ANSWER_FLAGS),
                        {name: {"type": "boolean"} for name in REQUIREMENT_ANSWER_FLAGS},
                    ),
                    "answer_basis_ids": _object_schema(
                        list(REQUIREMENT_ANSWER_FLAGS),
                        {name: _string_list() for name in REQUIREMENT_ANSWER_FLAGS},
                    ),
                },
            ),
            "scope_fingerprint": id_pattern(r"^[0-9a-f]{64}$"),
            "routing_flags": _object_schema(
                list(ROUTING_FLAGS),
                {name: {"type": "boolean"} for name in ROUTING_FLAGS},
            ),
            "stage": {"enum": list(STAGES)},
            "status": {"enum": ["active", "blocked", "ready"]},
            "stage_gate_status": _object_schema(
                list(GATES),
                {gate: {"enum": ["pending", "passed", "failed"]} for gate in GATES},
            ),
            "next_action": {"type": "string", "minLength": 1},
            "facts": {
                "type": "array",
                "items": _object_schema(
                    ["fact_id", *decision_common.keys()],
                    {"fact_id": id_pattern(r"^FACT-[0-9]{3,}$"), **decision_common},
                ),
            },
            "user_decisions": {
                "type": "array",
                "items": _object_schema(
                    ["decision_id", "rationale", *decision_common.keys()],
                    {
                        "decision_id": id_pattern(r"^UDEC-[0-9]{3,}$"),
                        "rationale": {"type": "string"},
                        **decision_common,
                    },
                ),
            },
            "assumptions": {
                "type": "array",
                "items": _object_schema(
                    ["assumption_id", "basis", "risk", "verify_by", *decision_common.keys()],
                    {
                        "assumption_id": id_pattern(r"^ASM-[0-9]{3,}$"),
                        "basis": {"type": "string"},
                        "risk": {"const": "low"},
                        "verify_by": {"type": "string"},
                        **decision_common,
                    },
                ),
            },
            "architecture_decisions": {
                "type": "array",
                "items": _object_schema(
                    [
                        "decision_id",
                        "rationale",
                        "alternatives",
                        "consequences",
                        "revisit_when",
                        *decision_common.keys(),
                    ],
                    {
                        "decision_id": id_pattern(r"^ADR-[0-9]{3,}$"),
                        "rationale": {"type": "string"},
                        "alternatives": _string_list(),
                        "consequences": _string_list(),
                        "revisit_when": {"type": "string"},
                        **decision_common,
                    },
                ),
            },
            "blocking_gaps": {"type": "array", "items": gap},
            "non_blocking_gaps": {"type": "array", "items": gap},
            "work_units": {
                "type": "array",
                "items": _object_schema(
                    [
                        "work_unit_id",
                        "owner_role",
                        "objective",
                        "dependencies",
                        "status",
                        "input_revision",
                        "input_fingerprint",
                        "verification",
                        "invalidated_by",
                        "affected_ids",
                        "created_at",
                        "updated_at",
                    ],
                    {
                        "work_unit_id": id_pattern(r"^WU-[0-9]{3,}$"),
                        "owner_role": {"enum": list(ROLES)},
                        "objective": {"type": "string", "minLength": 1},
                        "dependencies": _string_list(),
                        "status": {"enum": list(WORK_UNIT_STATUSES)},
                        "input_revision": {"type": "integer", "minimum": 1},
                        "input_fingerprint": id_pattern(r"^[0-9a-f]{64}$"),
                        "verification": verification,
                        "invalidated_by": _string_list(),
                        "affected_ids": _string_list(),
                        "created_at": timestamp,
                        "updated_at": timestamp,
                    },
                ),
            },
            "completed_work_units": _string_list(),
            "invalidated_work_units": _string_list(),
            "evidence_records": {
                "type": "array",
                "items": _object_schema(
                    [
                        "evidence_id",
                        "source_id",
                        "claim",
                        "url",
                        "checked_at",
                        "version",
                        "confidence",
                        "freshness",
                        "limitations",
                        "affected_decision_ids",
                        "affected_ids",
                        "authority",
                        "recorded_by",
                        "scope_revision",
                        "relevant_dimensions",
                        "relevant_flags",
                        "status",
                        "replacement_of",
                        "replacement_id",
                        "superseded_at",
                        "recorded_at",
                    ],
                    {
                        "evidence_id": id_pattern(r"^EVD-[0-9]{4,}$"),
                        "source_id": id_pattern(r"^SRC-[0-9]{3,}$"),
                        "claim": {"type": "string", "minLength": 1},
                        "url": {"type": "string", "minLength": 1},
                        "checked_at": {"type": "string", "format": "date"},
                        "version": {"type": "string"},
                        "confidence": {"enum": ["low", "medium", "high"]},
                        "freshness": _object_schema(
                            ["status", "fresh_until", "revalidate_when"],
                            {
                                "status": {"enum": ["current", "stale", "revalidate", "invalidated"]},
                                "fresh_until": {"type": "string"},
                                "revalidate_when": {"type": "string"},
                            },
                        ),
                        "limitations": _string_list(),
                        "affected_decision_ids": _string_list(),
                        "affected_ids": _string_list(),
                        "authority": {"enum": list(SOURCE_AUTHORITIES)},
                        "recorded_by": {"type": "string", "minLength": 1},
                        "scope_revision": {"type": "integer", "minimum": 1},
                        "relevant_dimensions": {
                            "type": "array",
                            "items": {"enum": list(DIMENSION_SUPPORT_VALUES)},
                            "uniqueItems": True,
                        },
                        "relevant_flags": {
                            "type": "array",
                            "items": {"enum": list(ROUTE_SUPPORT_VALUES)},
                            "uniqueItems": True,
                        },
                        "status": {"enum": ["active", "superseded"]},
                        "replacement_of": {"type": "string"},
                        "replacement_id": {"type": "string"},
                        "superseded_at": {"type": "string"},
                        "recorded_at": timestamp,
                    },
                ),
            },
            "verification_records": {
                "type": "array",
                "items": verification_record,
            },
            "handoffs": {
                "type": "array",
                "items": _object_schema(
                    [
                        "handoff_id",
                        "handoff_version",
                        "work_unit_id",
                        "from_role",
                        "to_role",
                        "status",
                        "scope_fingerprint",
                        "decision_revision",
                        "objective",
                        "conclusions",
                        "evidence_ids",
                        "decisions",
                        "affected_ids",
                        "artifacts",
                        "finding_ids",
                        "unresolved",
                        "next_action",
                        "verification",
                        "created_at",
                    ],
                    {
                        "handoff_id": id_pattern(r"^HO-[0-9]{4,}$"),
                        "handoff_version": {"const": "1.0"},
                        "work_unit_id": id_pattern(r"^WU-[0-9]{3,}$"),
                        "from_role": {"enum": list(ROLES)},
                        "to_role": {"type": "string", "minLength": 1},
                        "status": {"enum": list(HANDOFF_STATUSES)},
                        "scope_fingerprint": id_pattern(r"^[0-9a-f]{64}$"),
                        "decision_revision": {"type": "integer", "minimum": 1},
                        "objective": {"type": "string", "minLength": 1},
                        "conclusions": _string_list(unique=False),
                        "evidence_ids": _string_list(),
                        "decisions": {
                            "type": "array",
                            "items": _object_schema(
                                ["id", "result"],
                                {"id": {"type": "string"}, "result": {"type": "string"}},
                            ),
                        },
                        "affected_ids": _string_list(),
                        "artifacts": {
                            "type": "array",
                            "items": _object_schema(
                                ["path", "purpose"],
                                {"path": {"type": "string"}, "purpose": {"type": "string"}},
                            ),
                        },
                        "finding_ids": _string_list(),
                        "unresolved": {
                            "type": "array",
                            "items": _object_schema(
                                ["question", "blocking", "owner"],
                                {
                                    "question": {"type": "string"},
                                    "blocking": {"type": "boolean"},
                                    "owner": {"type": "string"},
                                },
                            ),
                        },
                        "next_action": {"type": "string", "minLength": 1},
                        "verification": {"type": "string"},
                        "created_at": timestamp,
                    },
                ),
            },
            "review_findings": {
                "type": "array",
                "items": _object_schema(
                    [
                        "finding_id",
                        "summary",
                        "severity",
                        "affected_ids",
                        "rationale",
                        "required_change",
                        "verification",
                        "resolution_evidence_ids",
                        "resolution_verification_ids",
                        "resolution_work_unit",
                        "verified_change",
                        "acceptance_decision_id",
                        "controls",
                        "expires_at",
                        "status",
                        "opened_at",
                    ],
                    {
                        "finding_id": id_pattern(r"^FND-[0-9]{3,}$"),
                        "summary": {"type": "string", "minLength": 1},
                        "severity": {"enum": list(SEVERITIES)},
                        "affected_ids": _string_list(),
                        "rationale": {"type": "string"},
                        "required_change": {"type": "string"},
                        "verification": {"type": "string"},
                        "resolution_evidence_ids": _string_list(),
                        "resolution_verification_ids": _string_list(),
                        "resolution_work_unit": {"type": "string"},
                        "verified_change": {"type": "string"},
                        "acceptance_decision_id": {"type": "string"},
                        "controls": _string_list(),
                        "expires_at": {"type": "string"},
                        "status": {"enum": ["open", "resolved", "accepted_risk"]},
                        "opened_at": timestamp,
                        "resolved_at": {"type": "string"},
                        "resolution": {"type": "string"},
                    },
                ),
            },
            "trace_summary": _object_schema(
                [
                    "goal_count",
                    "requirement_count",
                    "test_count",
                    "slice_count",
                    "fully_traced",
                    "untraced_ids",
                    "evidence",
                    "updated_at",
                ],
                {
                    "goal_count": {"type": "integer", "minimum": 0},
                    "requirement_count": {"type": "integer", "minimum": 0},
                    "test_count": {"type": "integer", "minimum": 0},
                    "slice_count": {"type": "integer", "minimum": 0},
                    "fully_traced": {"type": "boolean"},
                    "untraced_ids": _string_list(),
                    "evidence": {"type": "string"},
                    "updated_at": {"type": "string"},
                },
            ),
            "draft_checksum": {"type": "string", "pattern": r"^$|^[0-9a-f]{64}$"},
            "published_checksum": {"type": "string", "pattern": r"^$|^[0-9a-f]{64}$"},
            "last_validation": _object_schema(
                [
                    "status",
                    "at",
                    "release_attempt_id",
                    "spec_path",
                    "spec_checksum",
                    "snapshot_size_bytes",
                    "staged_file_identity",
                    "release_directory_identity",
                    "validator",
                    "validated_snapshot_sha256",
                    "published_sha256",
                    "published_file_identity",
                    "published_at",
                    "errors",
                    "warnings",
                ],
                {
                    "status": {"enum": ["not_run", "passed", "failed"]},
                    "at": {"type": "string"},
                    "release_attempt_id": {"type": "string", "pattern": r"^$|^REL-[0-9]{6,}$"},
                    "spec_path": {"type": "string"},
                    "spec_checksum": {"type": "string", "pattern": r"^$|^[0-9a-f]{64}$"},
                    "snapshot_size_bytes": {"type": "integer", "minimum": 0},
                    "staged_file_identity": {"type": "string"},
                    "release_directory_identity": {"type": "string"},
                    "validator": {"type": "string"},
                    "validated_snapshot_sha256": {"type": "string", "pattern": r"^$|^[0-9a-f]{64}$"},
                    "published_sha256": {"type": "string", "pattern": r"^$|^[0-9a-f]{64}$"},
                    "published_file_identity": {"type": "string"},
                    "published_at": {"type": "string"},
                    "errors": _string_list(unique=False),
                    "warnings": _string_list(unique=False),
                },
            ),
            "scope_revisions": {
                "type": "array",
                "items": _object_schema(
                    [
                        "scope_revision",
                        "revision_id",
                        "at",
                        "reason",
                        "scope_fingerprint",
                        "affected_work_units",
                        "affected_decision_ids",
                    ],
                    {
                        "scope_revision": {"type": "integer", "minimum": 1},
                        "revision_id": id_pattern(r"^SCOPE-[0-9]{3,}$"),
                        "at": timestamp,
                        "reason": {"type": "string", "minLength": 1},
                        "scope_fingerprint": id_pattern(r"^[0-9a-f]{64}$"),
                        "affected_work_units": _string_list(),
                        "affected_decision_ids": _string_list(),
                    },
                ),
            },
            "records": {"type": "array", "items": record_schema},
        },
        "additionalProperties": False,
    }
    schema["allOf"] = [
        {
            "if": {
                "required": ["status"],
                "properties": {"status": {"const": "ready"}},
            },
            "then": {
                "properties": {
                    "stage": {"const": "ready"},
                    "stage_gate_status": {
                        "required": list(GATES),
                        "properties": {gate: {"const": "passed"} for gate in GATES},
                    },
                    "draft_checksum": {"type": "string", "pattern": r"^[0-9a-f]{64}$"},
                    "published_checksum": {"type": "string", "pattern": r"^[0-9a-f]{64}$"},
                    "last_validation": {
                        "required": [
                            "status",
                            "spec_checksum",
                            "validated_snapshot_sha256",
                            "published_sha256",
                            "published_file_identity",
                            "published_at",
                        ],
                        "properties": {
                            "status": {"const": "passed"},
                            "spec_checksum": {"type": "string", "pattern": r"^[0-9a-f]{64}$"},
                            "validated_snapshot_sha256": {"type": "string", "pattern": r"^[0-9a-f]{64}$"},
                            "published_sha256": {"type": "string", "pattern": r"^[0-9a-f]{64}$"},
                            "published_file_identity": {"type": "string", "minLength": 1},
                            "published_at": {"type": "string", "format": "date-time"},
                        },
                    },
                }
            },
        }
    ]
    return schema


def _json_type_matches(value: Any, expected: str) -> bool:
    """實作本狀態 schema 使用到的 JSON type 判斷，不把 bool 當 integer。"""

    return {
        "object": isinstance(value, dict),
        "array": isinstance(value, list),
        "string": isinstance(value, str),
        "integer": isinstance(value, int) and not isinstance(value, bool),
        "boolean": isinstance(value, bool),
        "null": value is None,
    }.get(expected, False)


def _schema_validation_errors(
    value: Any, schema: dict[str, Any], path: str = "$"
) -> list[str]:
    """驗證 get_json_schema 使用的 draft 2020-12 子集合，保持零第三方相依。"""

    errors: list[str] = []
    expected_types = schema.get("type")
    if expected_types is not None:
        candidates = [expected_types] if isinstance(expected_types, str) else expected_types
        if not any(_json_type_matches(value, item) for item in candidates):
            errors.append(f"{path} 型別必須是 {' 或 '.join(candidates)}")
            return errors
    if "const" in schema and value != schema["const"]:
        errors.append(f"{path} 必須等於 {schema['const']!r}")
    if "enum" in schema and value not in schema["enum"]:
        errors.append(f"{path} 不在允許值內")

    if isinstance(value, dict):
        required = schema.get("required", [])
        missing = [name for name in required if name not in value]
        if missing:
            errors.append(f"{path} 缺少必要欄位：{', '.join(missing)}")
        properties = schema.get("properties", {})
        if schema.get("additionalProperties") is False:
            unknown = sorted(set(value) - set(properties))
            if unknown:
                errors.append(f"{path} 含未知欄位：{', '.join(unknown)}")
        for name, child_schema in properties.items():
            if name in value:
                errors.extend(
                    _schema_validation_errors(value[name], child_schema, f"{path}.{name}")
                )

    if isinstance(value, list):
        minimum_items = schema.get("minItems")
        if isinstance(minimum_items, int) and len(value) < minimum_items:
            errors.append(f"{path} 至少需要 {minimum_items} 項")
        if schema.get("uniqueItems"):
            serialized = [
                json.dumps(item, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)
                for item in value
            ]
            if len(serialized) != len(set(serialized)):
                errors.append(f"{path} 不得有重複項目")
        item_schema = schema.get("items")
        if isinstance(item_schema, dict):
            for index, item in enumerate(value):
                errors.extend(
                    _schema_validation_errors(item, item_schema, f"{path}[{index}]")
                )

    if isinstance(value, str):
        minimum_length = schema.get("minLength")
        if isinstance(minimum_length, int) and len(value) < minimum_length:
            errors.append(f"{path} 長度不得小於 {minimum_length}")
        pattern = schema.get("pattern")
        if pattern and re.search(pattern, value) is None:
            errors.append(f"{path} 不符合格式 {pattern}")
        try:
            if schema.get("format") == "date":
                parse_canonical_date(value, path)
            elif schema.get("format") == "date-time":
                parse_rfc3339_datetime(value, path)
        except (ValueError, StateError):
            errors.append(f"{path} 不是合法的 {schema['format']}")

    minimum = schema.get("minimum")
    if minimum is not None and isinstance(value, (int, float)) and not isinstance(value, bool):
        if value < minimum:
            errors.append(f"{path} 不得小於 {minimum}")

    for index, child_schema in enumerate(schema.get("allOf", [])):
        errors.extend(_schema_validation_errors(value, child_schema, f"{path}.allOf[{index}]"))
    condition = schema.get("if")
    if isinstance(condition, dict):
        branch = schema.get("then") if not _schema_validation_errors(value, condition, path) else schema.get("else")
        if isinstance(branch, dict):
            errors.extend(_schema_validation_errors(value, branch, path))
    return errors


def atomic_write_json(path: Path, value: dict[str, Any]) -> None:
    """在同一目錄完成 durable temporary write 後原子替換。"""

    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary_name = tempfile.mkstemp(
        prefix=f".{path.name}.", suffix=".tmp", dir=path.parent
    )
    temporary = Path(temporary_name)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as handle:
            json.dump(
                value,
                handle,
                ensure_ascii=False,
                indent=2,
                sort_keys=False,
                allow_nan=False,
            )
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
        try:
            directory_fd = os.open(str(path.parent), os.O_RDONLY)
        except OSError:
            directory_fd = None
        if directory_fd is not None:
            try:
                os.fsync(directory_fd)
            except OSError:
                pass
            finally:
                os.close(directory_fd)
    except BaseException:
        try:
            temporary.unlink()
        except FileNotFoundError:
            pass
        raise


def atomic_write_bytes(path: Path, payload: bytes) -> None:
    """把已驗證的同一份 bytes 原子發布，不重新編碼或重讀草稿。"""

    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary_name = tempfile.mkstemp(
        prefix=f".{path.name}.", suffix=".tmp", dir=path.parent
    )
    temporary = Path(temporary_name)
    try:
        with os.fdopen(descriptor, "wb") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
        try:
            directory_fd = os.open(str(path.parent), os.O_RDONLY)
        except OSError:
            directory_fd = None
        if directory_fd is not None:
            try:
                os.fsync(directory_fd)
            except OSError:
                pass
            finally:
                os.close(directory_fd)
    except BaseException:
        try:
            temporary.unlink()
        except FileNotFoundError:
            pass
        raise


def ensure_private_work_gitignore(project_root: Path) -> None:
    work_root = project_root.resolve() / ".spec-work"
    work_root.mkdir(parents=True, exist_ok=True)
    ignore_path = work_root / ".gitignore"
    required = b"*\n!.gitignore\n"
    if ignore_path.exists():
        current = ignore_path.read_bytes()
        if current != required:
            raise StateError(
                ".spec-work/.gitignore 已存在但未完整忽略私有狀態；請人工保留 `*` 與 `!.gitignore`"
            )
        return
    atomic_write_bytes(ignore_path, required)


def _absolute_without_resolving(path: Path) -> Path:
    """轉成絕對路徑但保留連結節點，供解析前邊界檢查。"""

    return Path(os.path.abspath(os.fspath(path)))


def _is_relative_to(path: Path, parent: Path) -> bool:
    try:
        path.relative_to(parent)
        return True
    except ValueError:
        return False


def _is_link_or_reparse(path: Path) -> bool:
    """同時辨識 POSIX symlink 與 Windows junction/reparse point。"""

    try:
        metadata = os.lstat(path)
    except FileNotFoundError:
        return False
    attributes = getattr(metadata, "st_file_attributes", 0)
    reparse_flag = getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
    return stat.S_ISLNK(metadata.st_mode) or bool(attributes & reparse_flag)


def path_identity(path: Path) -> str:
    """產生只供稽核比對的檔案系統身分摘要；安全性仍以 snapshot bytes 為準。"""

    metadata = os.lstat(path)
    return ":".join(
        str(value)
        for value in (
            metadata.st_dev,
            metadata.st_ino,
            metadata.st_mode,
            metadata.st_size,
            metadata.st_mtime_ns,
        )
    )


def assert_secure_project_path(
    project_root: Path,
    candidate: Path,
    label: str,
    *,
    require_exists: bool = False,
) -> Path:
    """拒絕越界與 root 以下任何 symlink/reparse ancestor。

    先做不解析連結的詞彙邊界，再做解析後邊界；兩者都必須位於同一
    project root。只巡覽 root 至 candidate，不碰專案外祖先。
    """

    root_lexical = _absolute_without_resolving(project_root)
    candidate_lexical = _absolute_without_resolving(candidate)
    if not _is_relative_to(candidate_lexical, root_lexical):
        raise StateError(f"{label} 解析前不在 project root：{candidate_lexical}")
    if not root_lexical.is_dir():
        raise StateError(f"project root 不存在或不是目錄：{root_lexical}")
    try:
        root_resolved = root_lexical.resolve(strict=True)
    except OSError as exc:
        raise StateError(f"無法解析 project root：{exc}") from exc
    candidate_resolved = candidate_lexical.resolve(strict=False)
    if not _is_relative_to(candidate_resolved, root_resolved):
        raise StateError(f"{label} 解析後逃出 project root：{candidate_resolved}")

    current = root_lexical
    relative_parts = candidate_lexical.relative_to(root_lexical).parts
    for part in ("", *relative_parts):
        if part:
            current = current / part
        if os.path.lexists(current) and _is_link_or_reparse(current):
            raise StateError(f"{label} 含 symlink/reparse 節點：{current}")
        if current != root_lexical and os.path.lexists(current) and os.path.ismount(current):
            raise StateError(f"{label} 含 project root 內的 mount point：{current}")
    if require_exists and not os.path.lexists(candidate_lexical):
        raise StateError(f"{label} 不存在：{candidate_lexical}")

    # 巡覽後再解析一次，避免檢查途中祖先被替換。
    resolved_after = candidate_lexical.resolve(strict=False)
    if not _is_relative_to(resolved_after, root_resolved):
        raise StateError(f"{label} 再解析後逃出 project root：{resolved_after}")
    return candidate_lexical


def read_regular_single_link(
    source: Path,
    label: str,
    *,
    max_bytes: int | None = None,
) -> bytes:
    """以 no-follow fd 讀取單一連結 regular file，並拒絕讀取期間替換。"""

    before = os.lstat(source)
    if not stat.S_ISREG(before.st_mode) or _is_link_or_reparse(source):
        raise StateError(f"{label} 必須是非連結 regular file：{source}")
    if before.st_nlink != 1:
        raise StateError(f"{label} 不得是 hardlink（st_nlink={before.st_nlink}）：{source}")
    if max_bytes is not None and before.st_size > max_bytes:
        raise StateError(f"{label} 超過 {max_bytes} bytes 上限")
    flags = os.O_RDONLY | getattr(os, "O_BINARY", 0)
    nofollow = getattr(os, "O_NOFOLLOW", 0)
    descriptor = os.open(source, flags | nofollow)
    try:
        opened = os.fstat(descriptor)
        if not stat.S_ISREG(opened.st_mode) or opened.st_nlink != 1:
            raise StateError(f"{label} 開啟後不再是單一連結 regular file：{source}")
        if max_bytes is not None and opened.st_size > max_bytes:
            raise StateError(f"{label} 超過 {max_bytes} bytes 上限")
        chunks: list[bytes] = []
        total = 0
        while True:
            chunk = os.read(descriptor, 1024 * 1024)
            if not chunk:
                break
            total += len(chunk)
            if max_bytes is not None and total > max_bytes:
                raise StateError(f"{label} 在讀取期間超過 {max_bytes} bytes 上限")
            chunks.append(chunk)
    finally:
        os.close(descriptor)
    after = os.lstat(source)
    before_identity = (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_nlink)
    opened_identity = (opened.st_dev, opened.st_ino, opened.st_size, opened.st_mtime_ns, opened.st_nlink)
    after_identity = (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_nlink)
    if before_identity != opened_identity or opened_identity != after_identity:
        raise StateError(f"{label} 在 snapshot 讀取期間被替換或修改")
    return b"".join(chunks)


def read_secure_snapshot(
    project_root: Path,
    source: Path,
    label: str = "待發布規格",
    *,
    max_bytes: int | None = None,
) -> bytes:
    """從專案邊界內的非連結 regular file 讀一次 immutable bytes。"""

    source = assert_secure_project_path(
        project_root, source, label, require_exists=True
    )
    payload = read_regular_single_link(source, label, max_bytes=max_bytes)
    assert_secure_project_path(project_root, source, label, require_exists=True)
    return payload


def release_transaction_paths(project_root: Path) -> tuple[Path, Path, Path]:
    work_root = project_root.resolve() / ".spec-work"
    return (
        work_root / ".release-transaction.json",
        work_root / ".release-previous-state.json",
        work_root / ".release-previous-output.bin",
    )


def cleanup_release_transaction(project_root: Path) -> None:
    for candidate in reversed(release_transaction_paths(project_root)):
        if not os.path.lexists(candidate):
            continue
        assert_secure_project_path(
            project_root, candidate, "release transaction 私有檔", require_exists=True
        )
        if _is_link_or_reparse(candidate) or not candidate.is_file():
            raise StateError(f"release transaction 私有檔被替換：{candidate}")
        if os.lstat(candidate).st_nlink != 1:
            raise StateError(f"release transaction 私有檔不得是 hardlink：{candidate}")
        candidate.unlink()


def reconcile_release_transaction(state_path: Path, state: dict[str, Any]) -> dict[str, Any]:
    """從 process-kill／斷電留下的 prepare journal 恢復一致狀態。"""

    project = state.get("project")
    if not isinstance(project, dict) or not isinstance(project.get("root"), str):
        return state
    project_root = Path(project["root"])
    assert_secure_project_path(
        project_root, state_path, "release transaction state", require_exists=True
    )
    journal_path, state_backup_path, output_backup_path = release_transaction_paths(project_root)
    if not os.path.lexists(journal_path):
        return state
    try:
        journal_bytes = read_secure_snapshot(
            project_root,
            journal_path,
            "release transaction journal",
            max_bytes=64 * 1024,
        )
        journal = strict_json_loads(journal_bytes.decode("utf-8"))
    except (OSError, UnicodeDecodeError, ValueError, json.JSONDecodeError) as exc:
        raise StateError(f"release transaction journal 損壞，拒絕猜測恢復：{exc}") from exc
    required = {"transaction_version", "state_path", "previous_revision", "target_sha256", "output_existed"}
    if not isinstance(journal, dict) or not required.issubset(journal):
        raise StateError("release transaction journal 欄位不完整")
    transaction_version = journal["transaction_version"]
    if transaction_version not in {"1.0", "1.1"} or Path(journal["state_path"]).resolve() != state_path.resolve():
        raise StateError("release transaction journal 不屬於目前 state")
    target_digest = journal["target_sha256"]
    if re.fullmatch(r"[0-9a-f]{64}", str(target_digest)) is None:
        raise StateError("release transaction target_sha256 不合法")
    if not isinstance(journal["previous_revision"], int) or journal["previous_revision"] < 1:
        raise StateError("release transaction previous_revision 不合法")
    if not isinstance(journal["output_existed"], bool):
        raise StateError("release transaction output_existed 必須是 boolean")
    if transaction_version == "1.1" and not {
        "previous_state_sha256",
        "previous_output_sha256",
    }.issubset(journal):
        raise StateError("release transaction 1.1 缺少 backup hashes")
    output_path = project_root / FIXED_OUTPUT
    committed = False
    if state.get("status") == "ready" and state.get("published_checksum") == target_digest:
        try:
            committed = (
                hashlib.sha256(read_secure_snapshot(project_root, output_path)).hexdigest()
                == target_digest
            )
        except (OSError, StateError):
            committed = False
    if committed:
        cleanup_release_transaction(project_root)
        return state

    if not os.path.lexists(state_backup_path):
        raise StateError("release transaction 缺少 previous state backup，需人工恢復")
    previous_state_bytes = read_secure_snapshot(
        project_root,
        state_backup_path,
        "release previous state backup",
        max_bytes=MAX_STATE_BYTES,
    )
    if transaction_version == "1.1" and hashlib.sha256(previous_state_bytes).hexdigest() != journal["previous_state_sha256"]:
        raise StateError("release previous state backup hash 不一致")
    try:
        restored = strict_json_loads(previous_state_bytes.decode("utf-8"))
    except (UnicodeDecodeError, ValueError, json.JSONDecodeError) as exc:
        raise StateError(f"previous state backup 損壞：{exc}") from exc
    if not isinstance(restored, dict):
        raise StateError("previous state backup 不是 object")
    validate_state_shape(restored)
    if restored["revision"] != journal["previous_revision"]:
        raise StateError("previous state backup revision 與 journal 不一致")
    if Path(restored["project"]["root"]).resolve() != project_root.resolve():
        raise StateError("previous state backup project root 與 journal 不一致")
    if journal["output_existed"]:
        if not os.path.lexists(output_backup_path):
            raise StateError("release transaction 缺少 previous output backup，需人工恢復")
        previous_output_bytes = read_secure_snapshot(
            project_root,
            output_backup_path,
            "release previous output backup",
        )
        if transaction_version == "1.1" and hashlib.sha256(previous_output_bytes).hexdigest() != journal["previous_output_sha256"]:
            raise StateError("release previous output backup hash 不一致")
        assert_secure_project_path(project_root, output_path, "reconcile 公開輸出")
        atomic_write_bytes(output_path, previous_output_bytes)
    elif transaction_version == "1.1" and journal["previous_output_sha256"]:
        raise StateError("output_existed=false 時 previous_output_sha256 必須為空")
    elif os.path.lexists(output_path):
        assert_secure_project_path(project_root, output_path, "reconcile 公開輸出", require_exists=True)
        if _is_link_or_reparse(output_path) or not output_path.is_file():
            raise StateError("reconcile 拒絕刪除被替換的公開輸出")
        output_path.unlink()
    atomic_write_bytes(state_path, previous_state_bytes)
    cleanup_release_transaction(project_root)
    return restored


@contextmanager
def private_ready_snapshot(project_root: Path, payload: bytes) -> Iterator[tuple[Path, Path]]:
    """建立 project 內私有驗證副本，結束時只刪除本函式建立的兩個節點。"""

    work_root = assert_secure_project_path(
        project_root, project_root / ".spec-work", ".spec-work"
    )
    work_root.mkdir(parents=True, exist_ok=True)
    assert_secure_project_path(project_root, work_root, ".spec-work", require_exists=True)
    snapshot_dir = Path(tempfile.mkdtemp(prefix=".ready-snapshot-", dir=work_root))
    snapshot_path = snapshot_dir / FIXED_OUTPUT
    try:
        assert_secure_project_path(project_root, snapshot_dir, "私有 snapshot 目錄", require_exists=True)
        descriptor = os.open(
            snapshot_path,
            os.O_CREAT | os.O_EXCL | os.O_WRONLY | getattr(os, "O_BINARY", 0),
            0o600,
        )
        try:
            view = memoryview(payload)
            while view:
                written = os.write(descriptor, view)
                view = view[written:]
            os.fsync(descriptor)
        finally:
            os.close(descriptor)
        assert_secure_project_path(project_root, snapshot_path, "私有 snapshot", require_exists=True)
        yield snapshot_path, snapshot_dir
    finally:
        # 不用遞迴刪除，避免意外擴張刪除範圍；validator 不得建立其他成果。
        try:
            if os.path.lexists(snapshot_path) and not _is_link_or_reparse(snapshot_path):
                snapshot_path.unlink()
            snapshot_dir.rmdir()
        except FileNotFoundError:
            pass


def _process_alive(pid: int) -> bool | None:
    if pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except OSError:
        return None
    return True


def _read_lock(lock_path: Path) -> tuple[bytes, dict[str, Any] | None, float]:
    try:
        raw = lock_path.read_bytes()
        stat = lock_path.stat()
    except FileNotFoundError:
        return b"", None, 0.0
    try:
        parsed = json.loads(raw.decode("utf-8"))
        if not isinstance(parsed, dict):
            parsed = None
    except (UnicodeDecodeError, json.JSONDecodeError):
        parsed = None
    return raw, parsed, stat.st_mtime


def _safely_recover_stale_lock(lock_path: Path, default_ttl: float) -> bool:
    """只回收已超時且能合理確認 owner 不再存活的同一份鎖。"""

    raw, metadata, modified_at = _read_lock(lock_path)
    if not raw:
        return True
    now_epoch = time.time()
    ttl = default_ttl
    created_epoch = modified_at
    safe_to_recover = False
    if metadata:
        try:
            ttl = max(float(metadata.get("ttl_seconds", default_ttl)), 1.0)
            created_epoch = float(metadata.get("created_epoch", modified_at))
        except (TypeError, ValueError):
            ttl = default_ttl
            created_epoch = modified_at
        if now_epoch - created_epoch <= ttl:
            return False
        host = str(metadata.get("host", ""))
        try:
            pid = int(metadata.get("pid", 0))
        except (TypeError, ValueError):
            pid = 0
        if host == socket.gethostname():
            safe_to_recover = _process_alive(pid) is False
    else:
        # 損壞的鎖沒有 owner 可查；只有遠超 TTL 才依檔案時間回收。
        safe_to_recover = now_epoch - modified_at > default_ttl * 2
    if not safe_to_recover:
        return False
    try:
        if lock_path.read_bytes() != raw:
            return False
        lock_path.unlink()
        return True
    except FileNotFoundError:
        return True
    except OSError:
        return False


@contextmanager
def file_lock(
    path: Path,
    *,
    owner: str,
    timeout_seconds: float = DEFAULT_LOCK_TIMEOUT_SECONDS,
    ttl_seconds: float = DEFAULT_LOCK_TTL_SECONDS,
) -> Iterator[None]:
    lock_path = path.with_suffix(path.suffix + ".lock")
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    deadline = time.monotonic() + timeout_seconds
    token = uuid.uuid4().hex
    metadata = {
        "lock_version": "1.0",
        "owner": owner,
        "pid": os.getpid(),
        "host": socket.gethostname(),
        "created_at": now_iso(),
        "created_epoch": time.time(),
        "ttl_seconds": ttl_seconds,
        "state_path": str(path),
        "token": token,
    }
    encoded = (json.dumps(metadata, ensure_ascii=False, sort_keys=True) + "\n").encode("utf-8")
    while True:
        try:
            descriptor = os.open(str(lock_path), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            try:
                os.write(descriptor, encoded)
                os.fsync(descriptor)
            finally:
                os.close(descriptor)
            break
        except FileExistsError:
            if _safely_recover_stale_lock(lock_path, ttl_seconds):
                continue
            if time.monotonic() >= deadline:
                _raw, current, _mtime = _read_lock(lock_path)
                detail = ""
                if current:
                    detail = (
                        f" (owner={current.get('owner')}, pid={current.get('pid')}, "
                        f"created_at={current.get('created_at')}, ttl={current.get('ttl_seconds')})"
                    )
                raise StateError(f"狀態正被其他程序更新，鎖定逾時：{lock_path}{detail}")
            time.sleep(0.08)
    try:
        yield
    finally:
        raw, current, _mtime = _read_lock(lock_path)
        if raw and current and current.get("token") == token:
            try:
                if lock_path.read_bytes() == raw:
                    lock_path.unlink()
            except FileNotFoundError:
                pass


def parse_json_object(raw: str, label: str = "payload") -> dict[str, Any]:
    try:
        value = strict_json_loads(raw)
    except (json.JSONDecodeError, ValueError) as exc:
        raise StateError(f"{label} 不是有效 JSON object：{exc}") from exc
    if not isinstance(value, dict):
        raise StateError(f"{label} 必須是 JSON object")
    return value


def parse_bool(raw: str) -> bool:
    return raw == "true"


def active_basis_ids(state: dict[str, Any]) -> set[str]:
    """回傳可支持分類或需求封閉的目前有效依據 ID。"""

    active: set[str] = set()
    active.update(item["fact_id"] for item in state["facts"] if item["status"] == "active")
    active.update(
        item["decision_id"]
        for item in state["user_decisions"]
        if item["status"] == "accepted"
    )
    active.update(
        item["assumption_id"]
        for item in state["assumptions"]
        if item["status"] in {"accepted", "verified"} and item.get("risk") == "low"
    )
    active.update(
        item["decision_id"]
        for item in state["architecture_decisions"]
        if item["status"] == "accepted"
    )
    active.update(
        item["evidence_id"]
        for item in state["evidence_records"]
        if item.get("status", "active") == "active"
        and item.get("freshness", {}).get("status") == "current"
    )
    return active


def basis_record(state: dict[str, Any], identifier: str) -> dict[str, Any] | None:
    for collection, key in (
        ("facts", "fact_id"),
        ("user_decisions", "decision_id"),
        ("assumptions", "assumption_id"),
        ("architecture_decisions", "decision_id"),
        ("evidence_records", "evidence_id"),
    ):
        for item in state[collection]:
            if item[key] == identifier:
                return item
    return None


def require_active_basis(
    state: dict[str, Any],
    identifiers: list[str],
    label: str,
    *,
    relevant_dimension: str | None = None,
    relevant_flag: str | None = None,
) -> None:
    if not identifiers:
        raise StateError(f"{label} 至少需要一個 FACT/UDEC/ASM/ADR/EVD 依據")
    active = active_basis_ids(state)
    invalid = [identifier for identifier in identifiers if identifier not in active]
    if invalid:
        raise StateError(f"{label} 引用不存在、未接受、已失效或非低風險的依據：{', '.join(invalid)}")
    irrelevant: list[str] = []
    for identifier in identifiers:
        item = basis_record(state, identifier)
        if not item or item.get("scope_revision", 0) > state["scope_revision"]:
            irrelevant.append(identifier)
            continue
        if relevant_dimension and relevant_dimension not in item.get("relevant_dimensions", []):
            irrelevant.append(identifier)
        if relevant_flag and relevant_flag not in item.get("relevant_flags", []):
            irrelevant.append(identifier)
    if irrelevant:
        target = relevant_dimension or relevant_flag or "目前 scope"
        raise StateError(f"{label} 的 basis 與 {target} 無明確關聯：{', '.join(sorted(set(irrelevant)))}")


def _assert_unique_ids(items: list[dict[str, Any]], key: str, pattern: str, label: str) -> None:
    seen: set[str] = set()
    for item in items:
        if not isinstance(item, dict):
            raise StateError(f"{label} 的項目必須是 object")
        value = item.get(key)
        if not isinstance(value, str) or not re.fullmatch(pattern, value):
            raise StateError(f"{label} 含不合法識別字：{value!r}")
        if value in seen:
            raise StateError(f"{label} 含重複識別字：{value}")
        seen.add(value)


def _validate_work_units(state: dict[str, Any]) -> None:
    units = state["work_units"]
    _assert_unique_ids(units, "work_unit_id", r"WU-[0-9]{3,}", "work_units")
    by_id = {unit["work_unit_id"]: unit for unit in units}
    for unit in units:
        role = unit.get("owner_role")
        if role not in ROLES:
            raise StateError(f"{unit['work_unit_id']} owner_role 不合法：{role!r}")
        status = unit.get("status")
        if status not in WORK_UNIT_STATUSES:
            raise StateError(f"{unit['work_unit_id']} status 不合法：{status!r}")
        dependencies = unit.get("dependencies")
        if not isinstance(dependencies, list) or len(dependencies) != len(set(dependencies)):
            raise StateError(f"{unit['work_unit_id']} dependencies 必須是無重複陣列")
        if unit["work_unit_id"] in dependencies:
            raise StateError(f"{unit['work_unit_id']} 不可依賴自己")
        missing = [item for item in dependencies if item not in by_id]
        if missing:
            raise StateError(f"{unit['work_unit_id']} 依賴不存在：{', '.join(missing)}")
        input_revision = unit.get("input_revision")
        if not isinstance(input_revision, int) or not 1 <= input_revision <= state["scope_revision"]:
            raise StateError(f"{unit['work_unit_id']} input_revision 不合法")
        verification = unit.get("verification")
        if not isinstance(verification, dict) or verification.get("status") not in {
            "pending",
            "passed",
            "failed",
            "stale",
        }:
            raise StateError(f"{unit['work_unit_id']} verification 不完整")
        if status == "completed":
            if verification.get("status") != "passed" or not verification.get("summary"):
                raise StateError(f"{unit['work_unit_id']} completed 必須有 passed verification")
            unmet = [
                dep
                for dep in dependencies
                if by_id[dep]["status"] not in {"completed", "cancelled"}
            ]
            if unmet:
                raise StateError(f"{unit['work_unit_id']} 完成但依賴未完成：{', '.join(unmet)}")
        if status == "invalidated" and not unit.get("invalidated_by"):
            raise StateError(f"{unit['work_unit_id']} invalidated 缺少 invalidated_by")

    visiting: set[str] = set()
    visited: set[str] = set()

    def visit(unit_id: str) -> None:
        if unit_id in visiting:
            raise StateError(f"work_units 依賴形成循環：{unit_id}")
        if unit_id in visited:
            return
        visiting.add(unit_id)
        for dependency in by_id[unit_id]["dependencies"]:
            visit(dependency)
        visiting.remove(unit_id)
        visited.add(unit_id)

    for unit_id in by_id:
        visit(unit_id)

    completed = [u["work_unit_id"] for u in units if u["status"] == "completed"]
    invalidated = [u["work_unit_id"] for u in units if u["status"] == "invalidated"]
    if state["completed_work_units"] != completed:
        raise StateError("completed_work_units 必須依 work_units 順序精確反映 completed 狀態")
    if state["invalidated_work_units"] != invalidated:
        raise StateError("invalidated_work_units 必須依 work_units 順序精確反映 invalidated 狀態")


def validate_state_shape(state: dict[str, Any]) -> None:
    if not isinstance(state, dict):
        raise StateError("狀態根節點必須是 object")
    assert_finite_json(state)
    schema = get_json_schema()
    required = set(schema["required"])
    missing = sorted(required - set(state))
    unknown = sorted(set(state) - set(schema["properties"]))
    if missing:
        raise StateError(f"狀態缺少欄位：{', '.join(missing)}")
    if unknown:
        raise StateError(f"狀態含未知欄位：{', '.join(unknown)}")
    schema_errors = _schema_validation_errors(state, schema)
    if schema_errors:
        raise StateError(f"狀態不符合 JSON Schema：{schema_errors[0]}")
    if state.get("schema_version") != SCHEMA_VERSION:
        raise StateError(f"不支援的狀態版本：{state.get('schema_version')!r}")
    if state.get("revision") != state.get("state_revision"):
        raise StateError("revision 與 state_revision 必須一致")
    if not isinstance(state.get("revision"), int) or state["revision"] < 1:
        raise StateError("revision 必須是大於零的整數")
    if state.get("stage") not in STAGES:
        raise StateError(f"不合法的階段：{state.get('stage')!r}")
    if state.get("status") not in {"active", "blocked", "ready"}:
        raise StateError(f"不合法的狀態：{state.get('status')!r}")
    if (state["stage"] == "ready") != (state["status"] == "ready"):
        raise StateError("stage=ready 與 status=ready 必須同時成立，且只能由專用 ready gate 寫入")
    if state["status"] == "ready":
        if any(state["stage_gate_status"].get(gate) != "passed" for gate in GATES):
            raise StateError("ready 狀態必須有 G0-G6 全部 passed")
        validation = state.get("last_validation", {})
        if validation.get("status") != "passed" or validation.get("errors"):
            raise StateError("ready 狀態必須有無 error 的 passed last_validation")
        hashes = (
            state.get("draft_checksum", ""),
            state.get("published_checksum", ""),
            validation.get("spec_checksum", ""),
            validation.get("validated_snapshot_sha256", ""),
            validation.get("published_sha256", ""),
        )
        if any(re.fullmatch(r"[0-9a-f]{64}", value or "") is None for value in hashes):
            raise StateError("ready 狀態的 draft／validated／published SHA-256 必須完整")
        if len(set(hashes)) != 1:
            raise StateError("ready 狀態的 draft／validated／published SHA-256 必須完全一致")
        if not validation.get("published_file_identity") or not validation.get("published_at"):
            raise StateError("ready 狀態缺少 published identity／timestamp")
    elif state.get("stage_gate_status", {}).get("G6") == "passed":
        raise StateError("非 ready 狀態不得保留 G6=passed")
    project = state.get("project")
    if not isinstance(project, dict) or project.get("output") != FIXED_OUTPUT:
        raise StateError(f"唯一公開輸出必須固定為 {FIXED_OUTPUT}")
    if project.get("output_contract") != "single_file":
        raise StateError("output_contract 必須為 single_file")
    if project.get("risk_level") not in SEVERITIES:
        raise StateError(f"risk_level 不合法：{project.get('risk_level')!r}")
    if project.get("implementation_mode") not in {"greenfield", "brownfield", "migration", "integration"}:
        raise StateError(f"implementation_mode 不合法：{project.get('implementation_mode')!r}")
    if project.get("research_mode") not in RESEARCH_MODES:
        raise StateError(f"research_mode 不合法：{project.get('research_mode')!r}")
    flags = state.get("routing_flags")
    if not isinstance(flags, dict) or set(flags) != set(ROUTING_FLAGS):
        raise StateError("routing_flags 欄位不完整")
    if any(not isinstance(flags[name], bool) for name in ROUTING_FLAGS):
        raise StateError("routing_flags 的值必須是布林值")
    loop_derived = derive_needs_loop(flags)
    if flags["NEEDS_LOOP"] != loop_derived:
        raise StateError("NEEDS_LOOP 必須且只能在三項 loop 條件至少兩項為 true 時成立")
    if flags["HIGH_RISK"] != (project["risk_level"] in {"high", "critical"}):
        raise StateError("HIGH_RISK 必須與 project.risk_level=high/critical 完全一致")
    expected_research = "online_current" if flags["CURRENT_RESEARCH"] else "offline_accepted"
    if project["research_mode"] != expected_research:
        raise StateError("project.research_mode 必須與 CURRENT_RESEARCH 完全一致")
    acceptance_ref = project.get("research_acceptance_ref")
    if flags["CURRENT_RESEARCH"] and acceptance_ref != "none":
        raise StateError("online_current 的 research_acceptance_ref 必須是 none")
    if not flags["CURRENT_RESEARCH"] and not re.fullmatch(
        r"UDEC-[0-9]{3,}", str(acceptance_ref)
    ):
        raise StateError("offline_accepted 必須保存 UDEC research_acceptance_ref")
    scope = state.get("scope_model")
    if not isinstance(scope, dict):
        raise StateError("scope_model 必須是 object")
    answers = scope.get("requirement_answer_flags")
    decision_refs = scope.get("answer_basis_ids")
    if not isinstance(answers, dict) or set(answers) != set(REQUIREMENT_ANSWER_FLAGS):
        raise StateError("requirement_answer_flags 欄位不完整")
    if any(not isinstance(answers[name], bool) for name in REQUIREMENT_ANSWER_FLAGS):
        raise StateError("requirement_answer_flags 必須是布林值")
    if not isinstance(decision_refs, dict) or set(decision_refs) != set(REQUIREMENT_ANSWER_FLAGS):
        raise StateError("answer_basis_ids 欄位不完整")
    for name in REQUIREMENT_ANSWER_FLAGS:
        if not isinstance(decision_refs[name], list) or any(
            not isinstance(identifier, str) for identifier in decision_refs[name]
        ):
            raise StateError(f"answer_basis_ids.{name} 必須是字串陣列")
        if answers[name] and not decision_refs[name]:
            raise StateError(f"{name}=true 必須至少有一個可追溯 basis ID")
    gates = state.get("stage_gate_status")
    if not isinstance(gates, dict) or set(gates) != set(GATES):
        raise StateError("stage_gate_status 欄位不完整")
    if any(gates[name] not in {"pending", "passed", "failed"} for name in GATES):
        raise StateError("stage_gate_status 含有不合法狀態")
    collection_specs = (
        ("facts", "fact_id", r"FACT-[0-9]{3,}"),
        ("user_decisions", "decision_id", r"UDEC-[0-9]{3,}"),
        ("assumptions", "assumption_id", r"ASM-[0-9]{3,}"),
        ("architecture_decisions", "decision_id", r"ADR-[0-9]{3,}"),
        ("blocking_gaps", "gap_id", r"GAP-[0-9]{4,}"),
        ("non_blocking_gaps", "gap_id", r"GAP-[0-9]{4,}"),
        ("evidence_records", "evidence_id", r"EVD-[0-9]{4,}"),
        ("verification_records", "verification_id", r"VER-[0-9]{4,}"),
        ("handoffs", "handoff_id", r"HO-[0-9]{4,}"),
        ("review_findings", "finding_id", r"FND-[0-9]{3,}"),
    )
    for collection, key, pattern in collection_specs:
        items = state.get(collection)
        if not isinstance(items, list):
            raise StateError(f"{collection} 必須是陣列")
        _assert_unique_ids(items, key, pattern, collection)
    for collection in (
        "facts",
        "user_decisions",
        "assumptions",
        "architecture_decisions",
        "evidence_records",
    ):
        for item in state[collection]:
            if item.get("authority") not in BASIS_AUTHORITIES:
                raise StateError(f"basis authority 不合法：{item.get('authority')!r}")
            if not isinstance(item.get("recorded_by"), str) or not item["recorded_by"]:
                raise StateError("basis 必須記錄 recorded_by")
            if not isinstance(item.get("scope_revision"), int) or not (
                1 <= item["scope_revision"] <= state["scope_revision"]
            ):
                raise StateError("basis scope_revision 不合法")
            dimensions = item.get("relevant_dimensions")
            relevant_flags = item.get("relevant_flags")
            if not isinstance(dimensions, list) or any(
                value not in DIMENSION_SUPPORT_VALUES for value in dimensions
            ):
                raise StateError("basis relevant_dimensions 不合法")
            if not isinstance(relevant_flags, list) or any(
                value not in ROUTE_SUPPORT_VALUES for value in relevant_flags
            ):
                raise StateError("basis relevant_flags 不合法")
            if collection == "facts" and item.get("status") == "active" and not item.get("source_ids"):
                raise StateError(f"{item['fact_id']} active FACT 必須有 provenance source_ids")
            if collection == "user_decisions" and item.get("status") == "accepted":
                if item.get("authority") != "user" or item.get("recorded_by") != "user":
                    raise StateError(f"{item['decision_id']} accepted UDEC 必須由 user authority 記錄")
                if not item.get("source_ids") or not all(
                    re.fullmatch(r"(?:USER|CONV)-[A-Za-z0-9._:-]+", value)
                    for value in item["source_ids"]
                ):
                    raise StateError(
                        f"{item['decision_id']} accepted UDEC 必須有 USER-/CONV- 確認參照"
                    )
    all_gap_ids = [gap["gap_id"] for name in ("blocking_gaps", "non_blocking_gaps") for gap in state[name]]
    if len(all_gap_ids) != len(set(all_gap_ids)):
        raise StateError("blocking 與 non-blocking gaps 不可共用識別字")
    if not flags["CURRENT_RESEARCH"]:
        accepted_offline = {
            item["decision_id"]
            for item in state["user_decisions"]
            if item["status"] == "accepted"
            and item["authority"] == "user"
            and item["recorded_by"] == "user"
            and "CURRENT_RESEARCH=false" in item["relevant_flags"]
        }
        if project["research_acceptance_ref"] not in accepted_offline:
            raise StateError("offline research_acceptance_ref 必須指向相關且有效的 user UDEC")
    _validate_work_units(state)
    evidence_ids = {item["evidence_id"] for item in state["evidence_records"]}
    for evidence in state["evidence_records"]:
        if evidence.get("status") not in {"active", "superseded"}:
            raise StateError(f"{evidence['evidence_id']} status 不合法")
        if not re.fullmatch(r"SRC-[0-9]{3,}", str(evidence.get("source_id", ""))):
            raise StateError(f"{evidence['evidence_id']} source_id 不合法")
        freshness = evidence.get("freshness")
        if not isinstance(freshness, dict) or freshness.get("status") not in {
            "current",
            "stale",
            "revalidate",
            "invalidated",
        }:
            raise StateError(f"{evidence['evidence_id']} freshness 不完整")
        replacement_of = evidence.get("replacement_of", "")
        replacement_id = evidence.get("replacement_id", "")
        if replacement_of and replacement_of not in evidence_ids:
            raise StateError(f"{evidence['evidence_id']} replacement_of 不存在")
        if evidence["status"] == "superseded":
            if replacement_id not in evidence_ids or not evidence.get("superseded_at"):
                raise StateError(f"{evidence['evidence_id']} superseded 關係不完整")
        elif replacement_id or evidence.get("superseded_at"):
            raise StateError(f"active {evidence['evidence_id']} 不得有 replacement_id/superseded_at")
    work_ids = {unit["work_unit_id"] for unit in state["work_units"]}
    work_by_id = {unit["work_unit_id"]: unit for unit in state["work_units"]}
    verification_ids = {item["verification_id"] for item in state["verification_records"]}
    for verification in state["verification_records"]:
        verification_id = verification["verification_id"]
        if verification.get("work_unit_id") not in work_ids:
            raise StateError(f"{verification_id} 指向不存在的 work unit")
        if verification.get("kind") not in {"command", "inspection", "manual"}:
            raise StateError(f"{verification_id} kind 不合法")
        if verification.get("status") not in {"passed", "failed", "invalidated"}:
            raise StateError(f"{verification_id} status 不合法")
        if not isinstance(verification.get("scope_revision"), int) or not (
            1 <= verification["scope_revision"] <= state["scope_revision"]
        ):
            raise StateError(f"{verification_id} scope_revision 不合法")
        if not verification.get("affected_ids"):
            raise StateError(f"{verification_id} affected_ids 不得為空")
        if not set(verification["affected_ids"]) & set(
            work_by_id[verification["work_unit_id"]]["affected_ids"]
        ):
            raise StateError(f"{verification_id} affected_ids 必須與所屬 work unit 相交")
        if verification.get("kind") == "command":
            if not verification.get("command") or not isinstance(verification.get("exit_code"), int):
                raise StateError(f"{verification_id} command 驗證缺少命令或 exit_code")
            expected_status = "passed" if verification["exit_code"] == 0 else "failed"
            if verification["status"] != "invalidated" and verification["status"] != expected_status:
                raise StateError(f"{verification_id} status 與 exit_code 不一致")
            if verification.get("manual_accepted"):
                raise StateError(f"{verification_id} command 驗證不得標示人工接受")
        elif verification.get("kind") == "inspection":
            if (
                verification.get("command")
                or verification.get("exit_code") is not None
                or verification.get("manual_accepted")
            ):
                raise StateError(f"{verification_id} inspection 不得偽造命令或人工接受")
            reviewer = verification.get("recorded_by")
            owner = work_by_id[verification["work_unit_id"]]["owner_role"]
            if reviewer not in ROLES or reviewer == owner:
                raise StateError(f"{verification_id} inspection 必須由不同於 owner 的 ROLE 執行")
        else:
            if verification.get("command") or verification.get("exit_code") is not None:
                raise StateError(f"{verification_id} manual 驗證不得偽造命令或 exit_code")
            if (
                verification.get("status") not in {"passed", "invalidated"}
                or not verification.get("manual_accepted")
                or verification.get("recorded_by") != "user"
            ):
                raise StateError(f"{verification_id} manual 必須保存 user 明確接受且不可是 failed")
        artifact_path = verification.get("artifact_path", "")
        artifact_sha256 = verification.get("artifact_sha256", "")
        if bool(artifact_path) != bool(artifact_sha256):
            raise StateError(f"{verification_id} artifact_path 與 SHA-256 必須同時存在或同時省略")
    for unit in state["work_units"]:
        referenced = unit.get("verification", {}).get("verification_ids", [])
        missing = [identifier for identifier in referenced if identifier not in verification_ids]
        if missing:
            raise StateError(f"{unit['work_unit_id']} 引用不存在的 VER：{', '.join(missing)}")
        if unit["status"] == "completed":
            valid = [
                item
                for item in state["verification_records"]
                if item["verification_id"] in referenced
                and item["work_unit_id"] == unit["work_unit_id"]
                and item["status"] == "passed"
                and item["scope_revision"] == unit["input_revision"]
                and item["scope_fingerprint"] == unit["input_fingerprint"]
                and bool(set(item["affected_ids"]) & set(unit["affected_ids"]))
            ]
            if not valid:
                raise StateError(f"{unit['work_unit_id']} completed 必須引用本 scope 的有效 VER")
    for handoff in state["handoffs"]:
        if handoff.get("work_unit_id") not in work_ids:
            raise StateError(f"{handoff['handoff_id']} 指向不存在的 work unit")
        if handoff.get("from_role") not in ROLES:
            raise StateError(f"{handoff['handoff_id']} from_role 不合法")
        to_role = handoff.get("to_role")
        if to_role != "user" and to_role not in ROLES:
            raise StateError(f"{handoff['handoff_id']} to_role 必須是 ROLE-NN 或 user")
        missing_evidence = [item for item in handoff.get("evidence_ids", []) if item not in evidence_ids]
        if missing_evidence:
            raise StateError(f"{handoff['handoff_id']} 引用不存在的 evidence：{', '.join(missing_evidence)}")
    work_by_id = {unit["work_unit_id"]: unit for unit in state["work_units"]}
    verification_by_id = {
        item["verification_id"]: item for item in state["verification_records"]
    }
    user_decision_by_id = {
        item["decision_id"]: item for item in state["user_decisions"]
    }
    for finding in state["review_findings"]:
        finding_id = finding["finding_id"]
        affected = set(finding.get("affected_ids", []))
        if not affected:
            raise StateError(f"{finding_id} 必須列出 affected_ids")
        if finding["severity"] in {"medium", "high", "critical"} and (
            not finding.get("rationale") or not finding.get("required_change")
        ):
            raise StateError(f"{finding_id} medium/high/critical 必須有 rationale 與 required_change")
        if finding["status"] == "resolved":
            work_unit_id = finding.get("resolution_work_unit")
            linked_verifications = finding.get("resolution_verification_ids", [])
            if not work_unit_id or not linked_verifications:
                raise StateError(f"{finding_id} 缺少 resolution WU/VER")
            unit = work_by_id.get(work_unit_id)
            if (
                not unit
                or unit["status"] != "completed"
                or finding_id not in unit["affected_ids"]
                or not affected & set(unit["affected_ids"])
            ):
                raise StateError(f"{finding_id} resolution WU 關聯不完整")
            for verification_id in linked_verifications:
                record = verification_by_id.get(verification_id)
                if (
                    not record
                    or record["work_unit_id"] != work_unit_id
                    or record["status"] != "passed"
                    or finding_id not in record["affected_ids"]
                    or not affected & set(record["affected_ids"])
                ):
                    raise StateError(f"{finding_id} 引用無關或未通過的 VER：{verification_id}")
            if finding.get("verified_change") != finding.get("required_change"):
                raise StateError(f"{finding_id} 未逐字驗證 required_change")
        if finding["status"] == "accepted_risk":
            if finding["severity"] != "medium":
                raise StateError(f"{finding_id} 只有 medium 可接受風險保留")
            decision = user_decision_by_id.get(finding.get("acceptance_decision_id"))
            if (
                not decision
                or decision["status"] != "accepted"
                or decision["authority"] != "user"
                or decision["recorded_by"] != "user"
                or finding_id not in decision["affected_ids"]
                or not finding.get("controls")
                or not finding.get("expires_at")
            ):
                raise StateError(f"{finding_id} 接受風險缺少有效 UDEC、控制措施或期限")
    records = state.get("records")
    if not isinstance(records, list):
        raise StateError("records 必須是陣列")
    for expected, record in enumerate(records, 1):
        if record.get("record_id") != f"REC-{expected:06d}":
            raise StateError("records 的識別字必須連續且不可重編")
        if not isinstance(record.get("revision"), int) or record["revision"] > state["revision"]:
            raise StateError(f"{record.get('record_id')} revision 不合法")
    for evidence in state["evidence_records"]:
        if evidence["authority"] != "official_source":
            continue
        evidence_records = [
            record
            for record in records
            if record.get("kind") == "evidence_recorded"
            and evidence["evidence_id"] in record.get("payload", {}).get("created_ids", [])
        ]
        if len(evidence_records) != 1:
            raise StateError(f"{evidence['evidence_id']} official_source 缺少唯一建立事件")
        payload = evidence_records[0]["payload"]
        official_domain = parse_official_domain(
            str(payload.get("official_domain", "")),
            f"{evidence['evidence_id']} official_domain",
        )
        hostname = (urlparse(evidence["url"]).hostname or "").casefold().rstrip(".")
        if payload.get("authority") != "official_source" or hostname != official_domain:
            raise StateError(f"{evidence['evidence_id']} official_source authority provenance 不完整")
    scope_revisions = state.get("scope_revisions")
    if not isinstance(scope_revisions, list) or len(scope_revisions) != state["scope_revision"]:
        raise StateError("scope_revisions 必須從 1 起連續且數量等於 scope_revision")
    for expected, revision in enumerate(scope_revisions, 1):
        if revision.get("scope_revision") != expected or revision.get("revision_id") != f"SCOPE-{expected:03d}":
            raise StateError("scope_revisions 必須連續且不可重編")
    expected_fingerprint = canonical_hash(scope_fingerprint_payload(state))
    if state.get("scope_fingerprint") != expected_fingerprint:
        raise StateError("scope_fingerprint 與目前需求回答旗標、決策及 scope model 不一致")
    if scope_revisions[-1].get("scope_fingerprint") != state["scope_fingerprint"]:
        raise StateError("最後 scope revision 的 fingerprint 必須等於目前 fingerprint")


def load_state(path: Path) -> dict[str, Any]:
    if not os.path.lexists(path):
        raise StateError(f"找不到狀態檔：{path}")
    try:
        state_bytes = read_regular_single_link(
            path,
            "狀態檔",
            max_bytes=MAX_STATE_BYTES,
        )
        state = strict_json_loads(state_bytes.decode("utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError, ValueError) as exc:
        raise StateError(f"無法讀取狀態檔：{exc}") from exc
    if not isinstance(state, dict):
        raise StateError("狀態根節點必須是 object")
    project = state.get("project")
    if not isinstance(project, dict) or not isinstance(project.get("root"), str):
        raise StateError("狀態缺少可驗證 project root")
    assert_secure_project_path(
        Path(project["root"]), path, "狀態檔", require_exists=True
    )
    state = reconcile_release_transaction(path, state)
    validate_state_shape(state)
    if state.get("status") == "ready":
        project_root = Path(state["project"]["root"])
        output_path = resolve_output_path(state)
        snapshot = read_secure_snapshot(project_root, output_path)
        actual = hashlib.sha256(snapshot).hexdigest()
        if actual != state["published_checksum"]:
            raise StateError("ready 狀態記錄的 published checksum 與實際 PROGRAM_SPEC.md 不一致")
    return state


def new_record(
    state: dict[str, Any], actor: str, kind: str, summary: str, payload: dict[str, Any]
) -> dict[str, Any]:
    return {
        "record_id": f"REC-{len(state['records']) + 1:06d}",
        "revision": state["revision"],
        "at": state["updated_at"],
        "actor": actor,
        "kind": kind,
        "summary": summary,
        "payload": payload,
    }


def sync_derived_state(state: dict[str, Any]) -> None:
    flags = state["routing_flags"]
    flags["NEEDS_LOOP"] = derive_needs_loop(flags)
    state["completed_work_units"] = [
        unit["work_unit_id"] for unit in state["work_units"] if unit["status"] == "completed"
    ]
    state["invalidated_work_units"] = [
        unit["work_unit_id"] for unit in state["work_units"] if unit["status"] == "invalidated"
    ]
    if state["status"] != "ready":
        has_open_blocking_gap = any(gap["status"] == "open" for gap in state["blocking_gaps"])
        state["status"] = "blocked" if has_open_blocking_gap else "active"
    refresh_scope_fingerprint(state)
    state["scope_revisions"][-1]["scope_fingerprint"] = state["scope_fingerprint"]


def mutate_state(
    path: Path,
    actor: str,
    kind: str,
    summary: str,
    payload: dict[str, Any],
    mutation: Callable[[dict[str, Any]], None],
    expected_revision: int | None = None,
    *,
    allow_ready: bool = False,
    prepare: Callable[[dict[str, Any]], None] | None = None,
    rollback: Callable[[], None] | None = None,
    rollback_finalize: Callable[[], None] | None = None,
    post_commit: Callable[[], None] | None = None,
) -> dict[str, Any]:
    with file_lock(path, owner=actor):
        state = load_state(path)
        if expected_revision is not None and state["revision"] != expected_revision:
            raise StateError(
                f"修訂衝突：目前 revision={state['revision']}，要求 revision={expected_revision}"
            )
        if state["status"] == "ready" and not allow_ready:
            raise StateError("狀態已發布；若範圍改變，請使用 reopen-scope 建立新修訂")
        original_state = strict_json_loads(
            json.dumps(state, ensure_ascii=False, allow_nan=False)
        )
        entity_collections = (
            ("facts", "fact_id"),
            ("user_decisions", "decision_id"),
            ("assumptions", "assumption_id"),
            ("architecture_decisions", "decision_id"),
            ("blocking_gaps", "gap_id"),
            ("non_blocking_gaps", "gap_id"),
            ("work_units", "work_unit_id"),
            ("evidence_records", "evidence_id"),
            ("verification_records", "verification_id"),
            ("handoffs", "handoff_id"),
            ("review_findings", "finding_id"),
        )
        before_ids = {
            str(item[id_key])
            for collection, id_key in entity_collections
            for item in state.get(collection, [])
        }
        try:
            if prepare is not None:
                prepare(state)
            mutation(state)
            after_ids = {
                str(item[id_key])
                for collection, id_key in entity_collections
                for item in state.get(collection, [])
            }
            record_payload = dict(payload)
            created_ids = sorted(after_ids - before_ids)
            if created_ids:
                record_payload["created_ids"] = created_ids
            state["revision"] += 1
            state["state_revision"] = state["revision"]
            state["updated_at"] = now_iso()
            sync_derived_state(state)
            state["records"].append(new_record(state, actor, kind, summary, record_payload))
            validate_state_shape(state)
            atomic_write_json(path, state)
            if post_commit is not None:
                post_commit()
        except BaseException as exc:
            rollback_error: BaseException | None = None
            if rollback is not None:
                try:
                    rollback()
                except BaseException as rollback_exc:  # pragma: no cover - 只在雙重儲存故障
                    rollback_error = rollback_exc
            # post-commit verifier 失敗時，state 已寫入；在同一鎖內恢復前一 revision。
            if post_commit is not None and os.path.lexists(path):
                try:
                    persisted_bytes = read_secure_snapshot(
                        Path(original_state["project"]["root"]),
                        path,
                        "post-commit state rollback",
                        max_bytes=MAX_STATE_BYTES,
                    )
                    persisted = strict_json_loads(persisted_bytes.decode("utf-8"))
                    if persisted.get("revision") == state.get("revision"):
                        atomic_write_json(path, original_state)
                except BaseException as state_rollback_exc:  # pragma: no cover - 極端雙重故障
                    rollback_error = rollback_error or state_rollback_exc
            if rollback_error is None and rollback_finalize is not None:
                try:
                    rollback_finalize()
                except BaseException as finalize_exc:  # pragma: no cover - 私有檔清理故障
                    rollback_error = finalize_exc
            if rollback_error is not None:
                raise StateError(
                    f"交易失敗且 rollback 也失敗：原始={exc}；rollback={rollback_error}"
                ) from exc
            raise
        return state


def validate_output_argument(output: str) -> str:
    normalized = output.replace("\\", "/")
    if normalized != FIXED_OUTPUT:
        raise StateError(f"--output 固定只能是 {FIXED_OUTPUT}，不可使用其他名稱或路徑")
    return FIXED_OUTPUT


def initial_state(
    project: str,
    output: str,
    implementation_mode: str,
    project_root: Path,
    risk_level: str,
) -> dict[str, Any]:
    timestamp = now_iso()
    output = validate_output_argument(output)
    state: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "revision": 1,
        "state_revision": 1,
        "created_at": timestamp,
        "updated_at": timestamp,
        "project": {
            "name": project,
            "root": str(project_root.resolve()),
            "output": output,
            "output_contract": "single_file",
            "implementation_mode": implementation_mode,
            "risk_level": risk_level,
            "research_mode": "online_current",
            "research_acceptance_ref": "none",
        },
        "scope_revision": 1,
        "scope_model": {
            "objective": f"完成 {project} 的可實作單一程式規格",
            "in_scope": [],
            "out_of_scope": [],
            "requirement_answer_flags": {name: False for name in REQUIREMENT_ANSWER_FLAGS},
            "answer_basis_ids": {name: [] for name in REQUIREMENT_ANSWER_FLAGS},
        },
        "scope_fingerprint": "",
        "routing_flags": {
            name: (
                name == "CURRENT_RESEARCH"
                or (name == "HIGH_RISK" and risk_level in {"high", "critical"})
            )
            for name in ROUTING_FLAGS
        },
        "stage": "intake",
        "status": "active",
        "stage_gate_status": {gate: "pending" for gate in GATES},
        "next_action": "完成任務契約、需求回答旗標與 G0",
        "facts": [],
        "user_decisions": [],
        "assumptions": [],
        "architecture_decisions": [],
        "blocking_gaps": [],
        "non_blocking_gaps": [],
        "work_units": [],
        "completed_work_units": [],
        "invalidated_work_units": [],
        "evidence_records": [],
        "verification_records": [],
        "handoffs": [],
        "review_findings": [],
        "trace_summary": {
            "goal_count": 0,
            "requirement_count": 0,
            "test_count": 0,
            "slice_count": 0,
            "fully_traced": False,
            "untraced_ids": [],
            "evidence": "",
            "updated_at": "",
        },
        "draft_checksum": "",
        "published_checksum": "",
        "last_validation": {
            "status": "not_run",
            "at": "",
            "release_attempt_id": "",
            "spec_path": "",
            "spec_checksum": "",
            "snapshot_size_bytes": 0,
            "staged_file_identity": "",
            "release_directory_identity": "",
            "validator": "validate_spec.py --strict-current",
            "validated_snapshot_sha256": "",
            "published_sha256": "",
            "published_file_identity": "",
            "published_at": "",
            "errors": [],
            "warnings": [],
        },
        "scope_revisions": [
            {
                "scope_revision": 1,
                "revision_id": "SCOPE-001",
                "at": timestamp,
                "reason": "初始化任務契約",
                "scope_fingerprint": "",
                "affected_work_units": [],
                "affected_decision_ids": [],
            }
        ],
        "records": [],
    }
    sync_derived_state(state)
    state["records"].append(
        {
            "record_id": "REC-000001",
            "revision": 1,
            "at": timestamp,
            "actor": "system",
            "kind": "initialized",
            "summary": "建立可續作規格狀態",
            "payload": {
                "implementation_mode": implementation_mode,
                "risk_level": risk_level,
                "research_mode": "online_current",
                "research_acceptance_ref": "none",
                "output": output,
            },
        }
    )
    return state


def next_numeric_id(
    items: list[dict[str, Any]], key: str, prefix: str, width: int = 3
) -> str:
    numbers: list[int] = []
    for item in items:
        value = str(item.get(key, ""))
        if value.startswith(prefix + "-") and value[len(prefix) + 1 :].isdigit():
            numbers.append(int(value[len(prefix) + 1 :]))
    return f"{prefix}-{max(numbers, default=0) + 1:0{width}d}"


def find_item(items: list[dict[str, Any]], key: str, value: str, label: str) -> dict[str, Any]:
    matches = [item for item in items if item.get(key) == value]
    if not matches:
        raise StateError(f"找不到{label}：{value}")
    return matches[0]


def _decision_summary(state: dict[str, Any], decision_id: str) -> str:
    for collection in ("user_decisions", "architecture_decisions"):
        for decision in state[collection]:
            if decision["decision_id"] == decision_id:
                return decision["summary"]
    raise StateError(f"找不到 handoff 引用的決策：{decision_id}")


def _parse_pair(raw: str, label: str, left: str, right: str) -> dict[str, str]:
    if "::" not in raw:
        raise StateError(f"{label} 格式必須是 {left}::{right}")
    first, second = raw.split("::", 1)
    if not first.strip() or not second.strip():
        raise StateError(f"{label} 的兩個欄位都不可空白")
    return {left: first.strip(), right: second.strip()}


def _parse_unresolved(raw: str) -> dict[str, Any]:
    value = parse_json_object(raw, "--unresolved")
    required = {"question", "blocking", "owner"}
    if set(value) != required or not isinstance(value["blocking"], bool):
        raise StateError('--unresolved 必須是 {"question":"...","blocking":true,"owner":"..."}')
    return value


def resolve_output_path(state: dict[str, Any]) -> Path:
    root = Path(state["project"]["root"])
    return assert_secure_project_path(root, root / FIXED_OUTPUT, "發布輸出")


def validate_staged_release_paths(
    state: dict[str, Any], spec_path: Path, release_dir: Path
) -> tuple[Path, Path]:
    """驗證固定 staging 位置與單檔目錄，不解析掉任何連結節點。"""

    root = Path(state["project"]["root"])
    expected_release = _absolute_without_resolving(root / ".spec-work" / "release")
    supplied_release = _absolute_without_resolving(release_dir)
    if supplied_release != expected_release:
        raise StateError(f"release 目錄固定為 {expected_release}")
    release = assert_secure_project_path(
        root, supplied_release, "release 目錄", require_exists=True
    )
    if not release.is_dir():
        raise StateError("release 必須是非連結目錄")
    expected_spec = release / FIXED_OUTPUT
    supplied_spec = _absolute_without_resolving(spec_path)
    if supplied_spec != expected_spec:
        raise StateError(f"待發布規格固定為 {expected_spec}")
    staged = assert_secure_project_path(
        root, supplied_spec, "待發布規格", require_exists=True
    )
    entries = list(release.iterdir())
    if len(entries) != 1 or entries[0].name != FIXED_OUTPUT:
        raise StateError("release 目錄只能含一個 PROGRAM_SPEC.md")
    if _is_link_or_reparse(entries[0]) or not entries[0].is_file():
        raise StateError("release 的 PROGRAM_SPEC.md 必須是非連結 regular file")
    return staged, release


def _evidence_is_expired(evidence: dict[str, Any], today: date) -> bool:
    fresh_until = evidence["freshness"].get("fresh_until", "")
    if not fresh_until:
        return False
    try:
        return parse_canonical_date(fresh_until, "fresh_until") < today
    except StateError:
        return True


def check_ready_requirements(
    state: dict[str, Any],
    spec_path: Path,
    max_age_days: int,
    fail_on_warning: bool,
    release_dir: Path,
) -> tuple[list[str], list[str], dict[str, Any] | None]:
    errors: list[str] = []
    warnings: list[str] = []
    if spec_path.name != FIXED_OUTPUT:
        errors.append(f"發布檔名固定只能是 {FIXED_OUTPUT}")
    if max_age_days < 0 or max_age_days > MAX_EVIDENCE_AGE_DAYS:
        errors.append(f"max_age_days 必須介於 0 與 {MAX_EVIDENCE_AGE_DAYS}")
    if state["routing_flags"]["CURRENT_RESEARCH"] and max_age_days != 0:
        errors.append("online_current ready 的 max_age_days 固定為 0；不可用快取日期宣稱當下最新")
    open_gaps = [gap["gap_id"] for gap in state["blocking_gaps"] if gap["status"] == "open"]
    if open_gaps:
        errors.append(f"仍有阻塞缺口：{', '.join(open_gaps)}")
    open_findings = [
        item["finding_id"]
        for item in state["review_findings"]
        if item["status"] == "open" and item["severity"] in {"medium", "high", "critical"}
    ]
    if open_findings:
        errors.append(f"仍有未處置的 Medium/High/Critical 審查發現：{', '.join(open_findings)}")
    expired_acceptances = []
    for item in state["review_findings"]:
        if item["status"] != "accepted_risk":
            continue
        try:
            if parse_canonical_date(item["expires_at"], "finding expires_at") <= date.today():
                expired_acceptances.append(item["finding_id"])
        except StateError:
            expired_acceptances.append(item["finding_id"])
    if expired_acceptances:
        errors.append(f"風險接受已到期或日期不合法：{', '.join(expired_acceptances)}")
    completed_review_units = [
        unit["work_unit_id"]
        for unit in state["work_units"]
        if unit["owner_role"] == "ROLE-08"
        and unit["status"] == "completed"
        and unit["verification"]["status"] == "passed"
    ]
    if not completed_review_units:
        errors.append("發布前必須有 ROLE-08 完成且驗證通過的獨立反方審查 work unit")
    failed_or_pending = [gate for gate in GATES[:-1] if state["stage_gate_status"][gate] != "passed"]
    if failed_or_pending:
        errors.append(f"發布前閘門尚未通過：{', '.join(failed_or_pending)}")
    if state["stage"] != "validation":
        errors.append("只有 validation 階段可進入 ready")
    unanswered = [
        name
        for name, answered in state["scope_model"]["requirement_answer_flags"].items()
        if not answered
    ]
    if unanswered:
        errors.append(f"仍有未完成的需求回答旗標：{', '.join(unanswered)}")
    active_basis = active_basis_ids(state)
    invalid_answer_basis = sorted(
        {
            identifier
            for name, answered in state["scope_model"]["requirement_answer_flags"].items()
            if answered
            for identifier in state["scope_model"]["answer_basis_ids"][name]
            if identifier not in active_basis
        }
    )
    if invalid_answer_basis:
        errors.append(f"需求回答引用已失效或不存在的依據：{', '.join(invalid_answer_basis)}")
    for name, answered in state["scope_model"]["requirement_answer_flags"].items():
        if not answered:
            continue
        irrelevant = [
            identifier
            for identifier in state["scope_model"]["answer_basis_ids"][name]
            if not (basis_record(state, identifier) or {}).get("relevant_dimensions")
            or f"{name}=true" not in (basis_record(state, identifier) or {}).get("relevant_dimensions", [])
        ]
        if irrelevant:
            errors.append(f"{name} 的 basis 未明確支持該回答維度：{', '.join(irrelevant)}")
    blocking_assumptions = [
        item["assumption_id"]
        for item in state["assumptions"]
        if item["status"] == "proposed"
        and any(term in item.get("verify_by", "") for term in ("規格發布前", "發布前", "立即"))
    ]
    if blocking_assumptions:
        errors.append(f"仍有必須在發布前驗證的假設：{', '.join(blocking_assumptions)}")
    last_scope_change_revision = max(
        (
            record["revision"]
            for record in state["records"]
            if record["kind"] == "scope_reopened"
        ),
        default=1,
    )
    latest_route_records: dict[str, dict[str, Any]] = {}
    for record in state["records"]:
        if record["kind"] != "routing_changed" or record["revision"] < last_scope_change_revision:
            continue
        name = record.get("payload", {}).get("name")
        if name in CLASSIFIABLE_ROUTING_FLAGS:
            latest_route_records[name] = record
    missing_route_classification = [
        name for name in CLASSIFIABLE_ROUTING_FLAGS if name not in latest_route_records
    ]
    if missing_route_classification:
        errors.append(
            "下列路由旗標尚未在目前 scope 以依據分類："
            + ", ".join(missing_route_classification)
        )
    for name, record in latest_route_records.items():
        payload = record["payload"]
        if payload.get("value") != state["routing_flags"][name]:
            errors.append(f"{name} 的最新分類紀錄與 routing_flags 不一致")
        basis_ids = payload.get("basis_ids", [])
        invalid = [identifier for identifier in basis_ids if identifier not in active_basis]
        if not payload.get("reason") or not basis_ids or invalid:
            errors.append(f"{name} 的分類理由或有效 basis 不完整：{', '.join(invalid)}")
        irrelevant = [
            identifier
            for identifier in basis_ids
            if f"{name}={str(bool(payload.get('value'))).lower()}"
            not in (basis_record(state, identifier) or {}).get("relevant_flags", [])
        ]
        if irrelevant:
            errors.append(f"{name} 的分類 basis 未明確支持此旗標：{', '.join(irrelevant)}")
    if not state["routing_flags"]["CURRENT_RESEARCH"]:
        current_record = next(
            (
                record
                for record in reversed(state["records"])
                if record["kind"] == "routing_changed"
                and record.get("payload", {}).get("name") == "CURRENT_RESEARCH"
            ),
            None,
        )
        accepted_decisions = {
            item["decision_id"] for item in state["user_decisions"] if item["status"] == "accepted"
        }
        if not current_record or not set(current_record.get("payload", {}).get("basis_ids", [])) & accepted_decisions:
            errors.append("CURRENT_RESEARCH=false 缺少有效 UDEC 離線決策")
        elif state["project"]["research_acceptance_ref"] not in current_record.get(
            "payload", {}
        ).get("basis_ids", []):
            errors.append("offline research_acceptance_ref 與最新路由紀錄不一致")
    if not state["work_units"]:
        errors.append("至少需要一個可驗證 work unit")
    unfinished = [
        unit["work_unit_id"]
        for unit in state["work_units"]
        if unit["status"] not in {"completed", "cancelled"}
    ]
    if unfinished:
        errors.append(f"仍有未完成或失效 work unit：{', '.join(unfinished)}")
    stale_inputs = [
        unit["work_unit_id"]
        for unit in state["work_units"]
        if unit["status"] != "cancelled"
        and (
            unit["input_revision"] != state["scope_revision"]
            or unit["input_fingerprint"] != state["scope_fingerprint"]
        )
    ]
    if stale_inputs:
        errors.append(f"work unit 仍使用舊 scope 輸入：{', '.join(stale_inputs)}")
    completed_without_verification = [
        unit["work_unit_id"]
        for unit in state["work_units"]
        if unit["status"] == "completed" and not unit["verification"]["verification_ids"]
    ]
    if completed_without_verification:
        errors.append(
            "completed work unit 缺少 VER 執行／驗收證據："
            + ", ".join(completed_without_verification)
        )
    trace = state["trace_summary"]
    if not trace["fully_traced"] or trace["untraced_ids"]:
        errors.append("trace_summary 尚未證明完整雙向追溯")
    if min(
        trace["goal_count"],
        trace["requirement_count"],
        trace["test_count"],
        trace["slice_count"],
    ) < 1:
        errors.append("trace_summary 的 GOAL、需求、TEST、SLICE 數量都必須至少為 1")
    flags = state["routing_flags"]
    derived_loop = derive_needs_loop(flags)
    if flags["NEEDS_LOOP"] != derived_loop:
        errors.append("NEEDS_LOOP 與三項至少兩項判準不一致")
    today = date.today()
    active_evidence = [
        evidence for evidence in state["evidence_records"] if evidence.get("status") == "active"
    ]
    verification_by_id = {
        record["verification_id"]: record for record in state["verification_records"]
    }
    completed_without_current_pass = []
    for unit in state["work_units"]:
        if unit["status"] != "completed":
            continue
        valid_passes = [
            verification_by_id.get(verification_id)
            for verification_id in unit["verification"]["verification_ids"]
        ]
        if not any(
            record
            and record["work_unit_id"] == unit["work_unit_id"]
            and record["status"] == "passed"
            and record["scope_revision"] == unit["input_revision"]
            and record["scope_fingerprint"] == unit["input_fingerprint"]
            and bool(set(record["affected_ids"]) & set(unit["affected_ids"]))
            for record in valid_passes
        ):
            completed_without_current_pass.append(unit["work_unit_id"])
    if completed_without_current_pass:
        errors.append(
            "completed work unit 缺少本 scope 的 passed VER："
            + ", ".join(completed_without_current_pass)
        )
    if flags["CURRENT_RESEARCH"] and not active_evidence:
        errors.append("CURRENT_RESEARCH=true 但沒有本次 evidence record")
    if flags["CURRENT_RESEARCH"] and active_evidence and not any(
        evidence["authority"] in {"official_source", "primary_source"}
        for evidence in active_evidence
    ):
        errors.append("online_current 至少需要一筆明確登錄的 official_source／primary_source EVD")
    if not flags["CURRENT_RESEARCH"] and flags["HIGH_RISK"]:
        errors.append("high/critical 專案不得以 offline_accepted 模式發布 ready 規格")
    stale_evidence: list[str] = []
    if flags["CURRENT_RESEARCH"]:
        for evidence in active_evidence:
            checked_at = parse_canonical_date(evidence["checked_at"], "evidence checked_at")
            freshness = evidence["freshness"]["status"]
            if freshness != "current" or _evidence_is_expired(evidence, today):
                stale_evidence.append(evidence["evidence_id"])
            elif (today - checked_at).days > max_age_days:
                stale_evidence.append(evidence["evidence_id"])
    if stale_evidence:
        errors.append(f"證據已過期、失效或需要重驗：{', '.join(stale_evidence)}")
    if flags["CURRENT_RESEARCH"]:
        active_source_ids = {evidence["source_id"] for evidence in active_evidence}
        for decision in state["architecture_decisions"]:
            if decision["status"] != "accepted":
                continue
            # source_ids 可同時保存 SRC 與 UDEC／FACT 等決策 provenance；
            # online ready 只要求其中的 SRC 子集合具有 current EVD，不能把
            # 使用者決策 ID 誤當成缺少的外部來源。
            decision_source_ids = {
                identifier
                for identifier in decision["source_ids"]
                if identifier.startswith("SRC-")
            }
            if not decision_source_ids:
                errors.append(f"accepted {decision['decision_id']} 沒有 SRC 來源")
                continue
            missing_sources = sorted(decision_source_ids - active_source_ids)
            if missing_sources:
                errors.append(
                    f"{decision['decision_id']} 缺少 current evidence：{', '.join(missing_sources)}"
                )
            if not any(
                decision["decision_id"] in evidence["affected_decision_ids"]
                or decision["decision_id"] in evidence["affected_ids"]
                for evidence in active_evidence
            ):
                errors.append(f"{decision['decision_id']} 沒有 evidence 影響關聯")
    report: dict[str, Any] | None = None
    if not spec_path.is_file():
        errors.append(f"找不到規格檔：{spec_path}")
    else:
        try:
            from validate_spec import ids_by_prefix, parse_frontmatter, validate_file

            report = validate_file(
                spec_path,
                strict_current=flags["CURRENT_RESEARCH"],
                max_age_days=max_age_days,
                public_dir=release_dir,
            )
            errors.extend(item["message"] for item in report["errors"])
            warnings.extend(item["message"] for item in report["warnings"])
            spec_text = spec_path.read_text(encoding="utf-8")
            spec_frontmatter, body_start, _fm_errors = parse_frontmatter(spec_text)
            spec_source_ids = ids_by_prefix(spec_text).get("SRC", set())
            if flags["CURRENT_RESEARCH"]:
                active_source_ids = {evidence["source_id"] for evidence in active_evidence}
                if spec_source_ids != active_source_ids:
                    errors.append(
                        "最終 SRC 與 active evidence source 不一致；"
                        f"只在規格={sorted(spec_source_ids - active_source_ids)}，"
                        f"只在狀態={sorted(active_source_ids - spec_source_ids)}"
                    )
            expected_frontmatter = {
                "project_name": state["project"]["name"],
                "implementation_mode": state["project"]["implementation_mode"],
                "risk_level": state["project"]["risk_level"],
                "scope_fingerprint": state["scope_fingerprint"],
                "research_mode": state["project"]["research_mode"],
                "research_acceptance_ref": state["project"]["research_acceptance_ref"],
                "existing_system": flags["EXISTING_SYSTEM"],
                "has_data": flags["HAS_DATA"],
                "has_api": flags["HAS_API"],
                "sensitive": flags["SENSITIVE"],
                "high_scale": flags["HIGH_SCALE"],
                "needs_schedule": flags["NEEDS_SCHEDULE"],
                "needs_loop": flags["NEEDS_LOOP"],
            }
            for field, expected_value in expected_frontmatter.items():
                if spec_frontmatter.get(field) != expected_value:
                    errors.append(
                        f"規格 frontmatter 的 {field} 與狀態不一致；"
                        f"預期 {expected_value!r}，實際 {spec_frontmatter.get(field)!r}"
                    )
            ui_scope = spec_frontmatter.get("ui_scope")
            if flags["HAS_UI"] and ui_scope == "none":
                errors.append("HAS_UI=true 但規格 ui_scope=none")
            if not flags["HAS_UI"] and ui_scope != "none":
                errors.append("HAS_UI=false 時規格 ui_scope 必須是 none")
            if flags["HIGH_RISK"] and report["warnings"]:
                errors.append("HIGH_RISK=true 時 validator warning 必須歸零")
        except Exception as exc:  # noqa: BLE001 - 發布閘門必須 fail closed
            errors.append(f"規格驗證器執行失敗：{exc}")
    if fail_on_warning and warnings:
        errors.append("已要求警告歸零，但規格仍有警告")
    return errors, warnings, report


def _runnable_units(state: dict[str, Any]) -> list[dict[str, Any]]:
    by_id = {unit["work_unit_id"]: unit for unit in state["work_units"]}
    result: list[dict[str, Any]] = []
    for unit in state["work_units"]:
        if unit["status"] not in {"planned", "ready", "in_progress", "partial"}:
            continue
        if all(by_id[dep]["status"] in {"completed", "cancelled"} for dep in unit["dependencies"]):
            result.append(unit)
    return result


def compact_view(state: dict[str, Any]) -> dict[str, Any]:
    runnable = _runnable_units(state)
    current_scope = state["scope_revision"]
    current_verifications = [
        {
            "verification_id": item["verification_id"],
            "work_unit_id": item["work_unit_id"],
            "kind": item["kind"],
            "status": item["status"],
            "summary": item["summary"],
            "affected_ids": item["affected_ids"],
            "recorded_by": item["recorded_by"],
            "artifact_path": item["artifact_path"],
            "artifact_sha256": item["artifact_sha256"],
        }
        for item in state["verification_records"]
        if item["scope_revision"] == current_scope
    ]
    active_evidence = [
        {
            "evidence_id": item["evidence_id"],
            "source_id": item["source_id"],
            "claim": item["claim"],
            "version": item["version"],
            "freshness": item["freshness"],
            "affected_decision_ids": item["affected_decision_ids"],
            "affected_ids": item["affected_ids"],
            "scope_revision": item["scope_revision"],
        }
        for item in state["evidence_records"]
        if item["status"] == "active"
    ]
    return {
        "project": state["project"],
        "revision": state["revision"],
        "scope_revision": state["scope_revision"],
        "scope_fingerprint": state["scope_fingerprint"],
        "stage": state["stage"],
        "status": state["status"],
        "routing_flags": {key: value for key, value in state["routing_flags"].items() if value},
        "unanswered_requirement_flags": [
            key
            for key, value in state["scope_model"]["requirement_answer_flags"].items()
            if not value
        ],
        "blocking_gaps": [gap for gap in state["blocking_gaps"] if gap["status"] == "open"],
        "non_blocking_gaps": [gap for gap in state["non_blocking_gaps"] if gap["status"] == "open"],
        "active_decisions": {
            "user": _decision_projection(state["user_decisions"], "decision_id"),
            "architecture": _decision_projection(
                state["architecture_decisions"], "decision_id"
            ),
        },
        "work_units": [
            {
                "work_unit_id": unit["work_unit_id"],
                "owner_role": unit["owner_role"],
                "objective": unit["objective"],
                "dependencies": unit["dependencies"],
                "status": unit["status"],
                "input_revision": unit["input_revision"],
                "verification": unit["verification"],
                "affected_ids": unit["affected_ids"],
            }
            for unit in state["work_units"]
        ],
        "completed_work_units": state["completed_work_units"],
        "invalidated_work_units": state["invalidated_work_units"],
        "evidence_records": active_evidence,
        "evidence_record_count": len(state["evidence_records"]),
        "verification_records": current_verifications,
        "verification_record_count": len(state["verification_records"]),
        "next_runnable_work_unit": runnable[0] if runnable else None,
        "stage_gate_status": state["stage_gate_status"],
        "next_action": state["next_action"],
        "last_handoff": state["handoffs"][-1] if state["handoffs"] else None,
        "last_records": state["records"][-8:],
        "draft_checksum": state["draft_checksum"],
        "published_checksum": state["published_checksum"],
        "last_validation": state["last_validation"],
    }


def add_common_mutation_arguments(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--state", type=Path, default=DEFAULT_STATE, help="狀態檔路徑")
    parser.add_argument("--actor", default="spec-agent", help="留下紀錄與取得鎖的責任者")
    parser.add_argument("--expect-revision", type=int, help="樂觀鎖定的預期 revision")


def _add_catalog_arguments(parser: argparse.ArgumentParser, *, rationale: bool = False) -> None:
    parser.add_argument("action", choices=["add", "update"])
    add_common_mutation_arguments(parser)
    parser.add_argument("--id")
    parser.add_argument("--summary")
    if rationale:
        parser.add_argument("--rationale")
    parser.add_argument("--status")
    parser.add_argument("--source-id", action="append")
    parser.add_argument("--affected-id", action="append")
    parser.add_argument("--relevant-dimension", action="append", choices=DIMENSION_SUPPORT_VALUES)
    parser.add_argument("--relevant-flag", action="append", choices=ROUTE_SUPPORT_VALUES)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="管理完整程式規格的可續作狀態")
    sub = parser.add_subparsers(dest="command", required=True)

    init = sub.add_parser("init", help="初始化狀態")
    init.add_argument("--state", type=Path, default=DEFAULT_STATE)
    init.add_argument("--project", required=True)
    init.add_argument("--output", default=FIXED_OUTPUT)
    init.add_argument("--project-root", type=Path, default=Path.cwd())
    init.add_argument(
        "--implementation-mode",
        choices=["greenfield", "brownfield", "migration", "integration"],
        default="greenfield",
    )
    init.add_argument("--risk-level", choices=SEVERITIES, default="medium")

    show = sub.add_parser("show", help="讀取狀態")
    show.add_argument("--state", type=Path, default=DEFAULT_STATE)
    show.add_argument("--compact", action="store_true")

    validate = sub.add_parser("validate-state", help="驗證狀態結構與跨欄位不變量")
    validate.add_argument("--state", type=Path, default=DEFAULT_STATE)

    record = sub.add_parser("record", help="加入不可重編的通用紀錄")
    add_common_mutation_arguments(record)
    record.add_argument("--kind", required=True)
    record.add_argument("--summary", required=True)
    record.add_argument("--payload", default="{}")

    checkpoint = sub.add_parser("checkpoint", help="保存階段、下一步、完成單元與草稿雜湊")
    add_common_mutation_arguments(checkpoint)
    checkpoint.add_argument("--stage", choices=STAGES[:-1])
    checkpoint.add_argument("--next-action")
    checkpoint.add_argument("--complete-unit", action="append", default=[])
    checkpoint.add_argument("--draft", type=Path)
    checkpoint.add_argument("--note", default="保存工作檢查點")

    route = sub.add_parser("route", help="設定條件路由旗標；NEEDS_LOOP 為三條件衍生值")
    add_common_mutation_arguments(route)
    route.add_argument("--name", choices=ROUTING_FLAGS, required=True)
    route.add_argument("--value", choices=["true", "false"], required=True)
    route.add_argument("--reason", required=True, help="分類理由，不可只重述布林值")
    route.add_argument("--basis-id", action="append", required=True, help="有效 FACT/UDEC/ASM/ADR/EVD，可重複")

    answer = sub.add_parser("answer", help="更新需求完整性回答旗標及其決策依據")
    add_common_mutation_arguments(answer)
    answer.add_argument("--name", choices=REQUIREMENT_ANSWER_FLAGS, required=True)
    answer.add_argument("--value", choices=["true", "false"], required=True)
    answer.add_argument("--basis-id", action="append", required=True, help="有效 FACT/UDEC/ASM/ADR/EVD，可重複")
    answer.add_argument("--note", required=True)

    fact = sub.add_parser("fact", help="新增或更新可查證事實")
    _add_catalog_arguments(fact)

    user_decision = sub.add_parser("user-decision", help="新增或更新使用者決策")
    _add_catalog_arguments(user_decision, rationale=True)

    assumption = sub.add_parser("assumption", help="新增或更新低風險假設")
    _add_catalog_arguments(assumption)
    assumption.add_argument("--basis")
    assumption.add_argument("--risk", choices=["low"])
    assumption.add_argument("--verify-by")

    decision = sub.add_parser("decision", help="新增或更新架構決策；未給 --id 時新增")
    add_common_mutation_arguments(decision)
    decision.add_argument("--id")
    decision.add_argument("--summary")
    decision.add_argument("--rationale")
    decision.add_argument(
        "--status", choices=["proposed", "accepted", "rejected", "superseded"]
    )
    decision.add_argument("--source-id", action="append")
    decision.add_argument("--affected-id", action="append")
    decision.add_argument("--relevant-dimension", action="append", choices=DIMENSION_SUPPORT_VALUES)
    decision.add_argument("--relevant-flag", action="append", choices=ROUTE_SUPPORT_VALUES)
    decision.add_argument("--alternative", action="append")
    decision.add_argument("--consequence", action="append")
    decision.add_argument("--revisit-when")

    gap = sub.add_parser("gap", help="新增或解決 blocking/non-blocking 缺口")
    add_common_mutation_arguments(gap)
    gap.add_argument("action", choices=["add", "resolve"])
    gap.add_argument("--id")
    gap.add_argument("--summary")
    gap.add_argument("--severity", choices=SEVERITIES, default="medium")
    gap.add_argument("--blocking", choices=["true", "false"], default="true")
    gap.add_argument("--owner", default="ROLE-02")
    gap.add_argument("--resolution-condition", default="取得可驗證答案")
    gap.add_argument("--affected-id", action="append", default=[])
    gap.add_argument("--resolution")

    work = sub.add_parser("work-unit", help="新增或更新可續作工作單元")
    add_common_mutation_arguments(work)
    work.add_argument("action", choices=["add", "update"])
    work.add_argument("--id")
    work.add_argument("--role", choices=ROLES)
    work.add_argument("--objective")
    work.add_argument("--depends-on", action="append")
    work.add_argument("--affected-id", action="append")
    work.add_argument("--status", choices=WORK_UNIT_STATUSES)
    work.add_argument("--verification-status", choices=["pending", "passed", "failed", "stale"])
    work.add_argument("--verification-summary")
    work.add_argument("--evidence-id", action="append")
    work.add_argument("--verification-id", action="append")
    work.add_argument("--refresh-input", action="store_true")

    evidence = sub.add_parser("evidence", help="記錄含新鮮度、限制與受影響決策的證據")
    add_common_mutation_arguments(evidence)
    evidence.add_argument("--source-id", required=True)
    evidence.add_argument("--claim", required=True)
    evidence.add_argument("--url", required=True)
    evidence.add_argument("--checked-at", default=date.today().isoformat())
    evidence.add_argument("--authority", choices=SOURCE_AUTHORITIES, required=True)
    evidence.add_argument(
        "--official-domain",
        help="authority=official_source 時必填；至少兩個 DNS label，且必須精確等於 URL hostname",
    )
    evidence.add_argument("--version", default="未標示")
    evidence.add_argument("--confidence", choices=["low", "medium", "high"], default="high")
    evidence.add_argument("--fresh-until")
    evidence.add_argument("--max-age-days", type=int, default=0)
    evidence.add_argument("--revalidate-when", default="來源版本、相容性或受影響決策改變")
    evidence.add_argument("--limitation", action="append", default=[])
    evidence.add_argument("--affected-decision", action="append", default=[])
    evidence.add_argument("--affected-id", action="append", default=[])
    evidence.add_argument("--relevant-dimension", action="append", choices=DIMENSION_SUPPORT_VALUES, default=[])
    evidence.add_argument("--relevant-flag", action="append", choices=ROUTE_SUPPORT_VALUES, default=[])
    evidence.add_argument("--replaces", help="以新證據取代的 active EVD-NNNN；舊證據保留為 superseded")

    verification_record = sub.add_parser(
        "verification", help="記錄獨立於研究 EVD 的工作驗證 VER"
    )
    add_common_mutation_arguments(verification_record)
    verification_record.add_argument("--work-unit", required=True)
    verification_record.add_argument(
        "--kind", choices=["command", "inspection", "manual"], required=True
    )
    verification_record.add_argument("--command", dest="procedure_command")
    verification_record.add_argument("--exit-code", type=int)
    verification_record.add_argument("--result", choices=["passed", "failed"])
    verification_record.add_argument("--summary", required=True)
    verification_record.add_argument("--artifact", type=Path)
    verification_record.add_argument("--artifact-sha256")
    verification_record.add_argument("--affected-id", action="append", default=[])
    verification_record.add_argument("--manual-accepted", action="store_true")

    handoff = sub.add_parser("handoff", help="記錄結構化角色交棒")
    add_common_mutation_arguments(handoff)
    handoff.add_argument("--work-unit", required=True)
    handoff.add_argument("--from-role", choices=ROLES, required=True)
    handoff.add_argument("--to-role", required=True)
    handoff.add_argument("--status", choices=HANDOFF_STATUSES, required=True)
    handoff.add_argument("--objective", required=True)
    handoff.add_argument("--conclusion", action="append", default=[])
    handoff.add_argument("--evidence-id", action="append", default=[])
    handoff.add_argument("--decision-id", action="append", default=[])
    handoff.add_argument("--affected-id", action="append", default=[])
    handoff.add_argument("--artifact", action="append", default=[])
    handoff.add_argument("--finding-id", action="append", default=[])
    handoff.add_argument("--unresolved", action="append", default=[])
    handoff.add_argument("--next-action", required=True)
    handoff.add_argument("--verification", required=True)

    finding = sub.add_parser("finding", help="新增或解決反方審查發現")
    add_common_mutation_arguments(finding)
    finding.add_argument("action", choices=["add", "resolve"])
    finding.add_argument("--id")
    finding.add_argument("--summary")
    finding.add_argument("--severity", choices=SEVERITIES, default="medium")
    finding.add_argument("--affected-id", action="append", default=[])
    finding.add_argument("--rationale", default="")
    finding.add_argument("--required-change", default="")
    finding.add_argument("--verification", default="")
    finding.add_argument("--evidence-id", action="append", default=[])
    finding.add_argument("--verification-id", action="append", default=[])
    finding.add_argument("--work-unit")
    finding.add_argument("--resolution")
    finding.add_argument("--verified-change", default="")
    finding.add_argument("--decision-id")
    finding.add_argument("--control", action="append", default=[])
    finding.add_argument("--expires-at")
    finding.add_argument("--accept-risk", action="store_true")

    trace = sub.add_parser("trace", help="更新雙向追溯摘要")
    add_common_mutation_arguments(trace)
    trace.add_argument("--goals", type=int, required=True)
    trace.add_argument("--requirements", type=int, required=True)
    trace.add_argument("--tests", type=int, required=True)
    trace.add_argument("--slices", type=int, required=True)
    trace.add_argument("--fully-traced", choices=["true", "false"], required=True)
    trace.add_argument("--untraced-id", action="append", default=[])
    trace.add_argument("--evidence", required=True)

    reopen = sub.add_parser(
        "reopen-scope", aliases=["revision"], help="建立 scope revision 並局部失效受影響下游"
    )
    add_common_mutation_arguments(reopen)
    reopen.add_argument("--reason", required=True)
    reopen.add_argument("--scope-patch", default="{}")
    reopen.add_argument("--affected-unit", action="append", default=[])
    reopen.add_argument("--affected-decision", action="append", default=[])

    resume = sub.add_parser("resume", help="回傳第一個依賴已完成的可續作工作單元")
    resume.add_argument("--state", type=Path, default=DEFAULT_STATE)

    gate = sub.add_parser("gate", help="更新階段閘門")
    add_common_mutation_arguments(gate)
    gate.add_argument("--id", choices=GATES, required=True)
    gate.add_argument("--status", choices=["pending", "passed", "failed"], required=True)
    gate.add_argument("--evidence", required=True)
    gate.add_argument("--basis-id", action="append", required=True, help="有效 EVD、completed WU、resolved FND、FACT、UDEC 或 ADR")

    ready = sub.add_parser("ready", help="通過狀態與規格閘門後原子標記 ready")
    add_common_mutation_arguments(ready)
    ready.add_argument("--spec", type=Path, required=True)
    ready.add_argument("--max-age-days", type=int, default=0)
    ready.add_argument("--fail-on-warning", action="store_true")
    ready.add_argument("--release-dir", type=Path, required=True, help="固定為專案 .spec-work/release，且只能含 PROGRAM_SPEC.md")

    schema = sub.add_parser("schema", help="輸出狀態 JSON Schema")
    schema.add_argument("--output", type=Path)

    sub.add_parser("self-test", help="執行狀態、續作、失效與發布閘門整合測試")
    return parser


def _catalog_mutation(
    state: dict[str, Any],
    args: argparse.Namespace,
    *,
    collection: str,
    id_key: str,
    prefix: str,
    defaults: dict[str, Any],
) -> str:
    items = state[collection]
    timestamp = now_iso()
    authority_by_collection = {
        "facts": "project_artifact",
        "user_decisions": "user",
        "assumptions": "agent_inference",
    }
    if args.action == "add":
        if args.id:
            raise StateError("add 不接受 --id；識別字由系統穩定配置")
        if not args.summary:
            raise StateError("add 需要 --summary")
        item_id = next_numeric_id(items, id_key, prefix)
        item = {
            id_key: item_id,
            "summary": args.summary,
            "status": args.status or defaults["status"],
            "source_ids": args.source_id or [],
            "affected_ids": args.affected_id or [],
            "authority": authority_by_collection[collection],
            "recorded_by": args.actor.strip() or "spec-agent",
            "scope_revision": state["scope_revision"],
            "relevant_dimensions": args.relevant_dimension or [],
            "relevant_flags": args.relevant_flag or [],
            "recorded_at": timestamp,
            "updated_at": timestamp,
            **{key: value for key, value in defaults.items() if key != "status"},
        }
        items.append(item)
        return item_id
    if not args.id:
        raise StateError("update 需要 --id")
    if any(value == "passed" for value in state["stage_gate_status"].values()) or any(
        unit["status"] == "completed" for unit in state["work_units"]
    ):
        raise StateError(
            "已建立 gate／完成證據後不可原地改寫 basis；請用 reopen-scope 建立新 scope revision"
        )
    item = find_item(items, id_key, args.id, collection)
    if args.summary is not None:
        item["summary"] = args.summary
    if args.status is not None:
        item["status"] = args.status
    if args.source_id is not None:
        item["source_ids"] = args.source_id
    if args.affected_id is not None:
        item["affected_ids"] = args.affected_id
    if args.relevant_dimension is not None:
        item["relevant_dimensions"] = args.relevant_dimension
    if args.relevant_flag is not None:
        item["relevant_flags"] = args.relevant_flag
    item["scope_revision"] = state["scope_revision"]
    item["recorded_by"] = args.actor.strip() or "spec-agent"
    item["updated_at"] = timestamp
    return args.id


def downstream_closure(state: dict[str, Any], roots: list[str]) -> list[str]:
    by_id = {unit["work_unit_id"]: unit for unit in state["work_units"]}
    missing = [root for root in roots if root not in by_id]
    if missing:
        raise StateError(f"找不到受影響 work unit：{', '.join(missing)}")
    affected = set(roots)
    changed = True
    while changed:
        changed = False
        for unit in state["work_units"]:
            if unit["work_unit_id"] not in affected and any(
                dependency in affected for dependency in unit["dependencies"]
            ):
                affected.add(unit["work_unit_id"])
                changed = True
    return [unit["work_unit_id"] for unit in state["work_units"] if unit["work_unit_id"] in affected]


def invalidate_units(state: dict[str, Any], roots: list[str], revision_id: str) -> list[str]:
    affected = downstream_closure(state, roots) if roots else []
    for unit in state["work_units"]:
        if unit["work_unit_id"] not in affected or unit["status"] == "cancelled":
            continue
        unit["status"] = "invalidated"
        if revision_id not in unit["invalidated_by"]:
            unit["invalidated_by"].append(revision_id)
        unit["verification"]["status"] = "stale"
        unit["verification"]["checked_at"] = now_iso()
        unit["updated_at"] = now_iso()
    for verification in state.get("verification_records", []):
        if verification["work_unit_id"] in affected and verification["status"] != "invalidated":
            verification["status"] = "invalidated"
    return [item for item in affected if next(u for u in state["work_units"] if u["work_unit_id"] == item)["status"] != "cancelled"]


def apply_scope_patch(state: dict[str, Any], patch: dict[str, Any]) -> None:
    allowed = {
        "objective",
        "in_scope",
        "out_of_scope",
        "requirement_answer_flags",
        "answer_basis_ids",
        "risk_level",
        "implementation_mode",
    }
    unknown = set(patch) - allowed
    if unknown:
        raise StateError(f"scope patch 含未知欄位：{', '.join(sorted(unknown))}")
    if "objective" in patch:
        if not isinstance(patch["objective"], str) or not patch["objective"].strip():
            raise StateError("scope objective 必須是非空字串")
        state["scope_model"]["objective"] = patch["objective"].strip()
    if "risk_level" in patch:
        if patch["risk_level"] not in SEVERITIES:
            raise StateError(f"risk_level 必須是：{', '.join(SEVERITIES)}")
        state["project"]["risk_level"] = patch["risk_level"]
        state["routing_flags"]["HIGH_RISK"] = patch["risk_level"] in {"high", "critical"}
    if "implementation_mode" in patch:
        allowed_modes = {"greenfield", "brownfield", "migration", "integration"}
        if patch["implementation_mode"] not in allowed_modes:
            raise StateError(f"implementation_mode 必須是：{', '.join(sorted(allowed_modes))}")
        state["project"]["implementation_mode"] = patch["implementation_mode"]
    for key in ("in_scope", "out_of_scope"):
        if key in patch:
            if not isinstance(patch[key], list) or any(not isinstance(item, str) for item in patch[key]):
                raise StateError(f"scope {key} 必須是字串陣列")
            state["scope_model"][key] = list(dict.fromkeys(patch[key]))
    if "requirement_answer_flags" in patch:
        updates = patch["requirement_answer_flags"]
        if not isinstance(updates, dict) or any(
            key not in REQUIREMENT_ANSWER_FLAGS or not isinstance(value, bool)
            for key, value in updates.items()
        ):
            raise StateError("scope requirement_answer_flags patch 不合法")
        state["scope_model"]["requirement_answer_flags"].update(updates)
    if "answer_basis_ids" in patch:
        updates = patch["answer_basis_ids"]
        if not isinstance(updates, dict) or any(
            key not in REQUIREMENT_ANSWER_FLAGS
            or not isinstance(value, list)
            or any(not isinstance(item, str) for item in value)
            for key, value in updates.items()
        ):
            raise StateError("scope answer_basis_ids patch 不合法")
        state["scope_model"]["answer_basis_ids"].update(updates)


def _invoke_self_test(argv: list[str], expected: int = 0) -> str:
    stdout = io.StringIO()
    stderr = io.StringIO()
    with redirect_stdout(stdout), redirect_stderr(stderr):
        code = main(argv)
    if code != expected:
        raise StateError(
            f"self-test 指令回傳 {code}，預期 {expected}：{' '.join(argv)}；"
            f"stdout={stdout.getvalue()!r}；stderr={stderr.getvalue()!r}"
        )
    return stdout.getvalue().strip()


def run_state_self_test() -> int:
    """以真實 CLI 路徑驗證 DAG、CAS、局部失效、續作、鎖與 ready gate。"""

    def assert_invalid_state(candidate: dict[str, Any], label: str) -> None:
        try:
            validate_state_shape(candidate)
        except StateError:
            return
        raise StateError(f"狀態負向測試未拒絕：{label}")

    try:
        if not derive_needs_loop(
            {
                "LOOP_RECURRING_WORK": True,
                "LOOP_SINGLE_RUN_INSUFFICIENT": True,
                "LOOP_AUTONOMOUS_CROSS_SESSION": False,
            }
        ):
            raise StateError("Loop 二取三判準未啟用 NEEDS_LOOP")
        if derive_needs_loop(
            {
                "LOOP_RECURRING_WORK": True,
                "LOOP_SINGLE_RUN_INSUFFICIENT": False,
                "LOOP_AUTONOMOUS_CROSS_SESSION": False,
            }
        ):
            raise StateError("Loop 單一判準不應啟用 NEEDS_LOOP")
        with tempfile.TemporaryDirectory() as directory:
            workspace = Path(directory).resolve()
            root = workspace / "project"
            root.mkdir()
            state_path = root / ".spec-work" / "spec-state.json"
            base = ["--state", str(state_path)]
            _invoke_self_test(
                [
                    "init", *base, "--project", "狀態機自測", "--project-root", str(root),
                    "--output", FIXED_OUTPUT, "--implementation-mode", "greenfield",
                    "--risk-level", "medium",
                ]
            )
            if (root / ".spec-work" / ".gitignore").read_bytes() != b"*\n!.gitignore\n":
                raise StateError("init 未建立私有 .spec-work/.gitignore")
            initial = load_state(state_path)
            initial_fingerprint = initial["scope_fingerprint"]
            parser_rejected_ready = False
            with redirect_stderr(io.StringIO()):
                try:
                    build_parser().parse_args(["checkpoint", *base, "--stage", "ready"])
                except SystemExit as exc:
                    parser_rejected_ready = exc.code == 2
            if not parser_rejected_ready:
                raise StateError("checkpoint 仍可接受 ready，存在發布閘門繞過")
            _invoke_self_test(
                [
                    "init", "--state", str(root / ".spec-work" / "bad-state.json"),
                    "--project", "錯誤輸出", "--project-root", str(root), "--output", "OTHER.md",
                ],
                expected=2,
            )

            risk_state_path = root / ".spec-work" / "risk-state.json"
            _invoke_self_test(
                [
                    "init", "--state", str(risk_state_path), "--project", "風險分級自測",
                    "--project-root", str(root), "--output", FIXED_OUTPUT,
                    "--implementation-mode", "greenfield", "--risk-level", "high",
                ]
            )
            risk_state = load_state(risk_state_path)
            if not risk_state["routing_flags"]["HIGH_RISK"]:
                raise StateError("risk_level=high 未同步 HIGH_RISK")
            _invoke_self_test(
                [
                    "reopen-scope", "--state", str(risk_state_path), "--reason", "風險重分類",
                    "--scope-patch", json.dumps({"risk_level": "medium"}),
                ]
            )
            if load_state(risk_state_path)["routing_flags"]["HIGH_RISK"]:
                raise StateError("risk_level 降級後 HIGH_RISK 未同步")

            offline_state_path = root / ".spec-work" / "offline-state.json"
            offline_base = ["--state", str(offline_state_path)]
            _invoke_self_test(
                [
                    "init", *offline_base, "--project", "離線模式自測",
                    "--project-root", str(root), "--output", FIXED_OUTPUT,
                    "--implementation-mode", "greenfield", "--risk-level", "medium",
                ]
            )
            _invoke_self_test(
                [
                    "user-decision", "add", *offline_base,
                    "--summary", "代理不可偽造離線接受", "--rationale", "負向測試",
                    "--status", "accepted", "--source-id", "USER-MSG-OFFLINE",
                    "--relevant-flag", "CURRENT_RESEARCH=false",
                ],
                expected=2,
            )
            _invoke_self_test(
                [
                    "user-decision", "add", *offline_base, "--actor", "user",
                    "--summary", "接受離線限制", "--rationale", "恢復網路後先重驗",
                    "--status", "accepted", "--source-id", "USER-MSG-OFFLINE",
                    "--relevant-flag", "CURRENT_RESEARCH=false",
                ]
            )
            _invoke_self_test(
                [
                    "route", *offline_base, "--name", "CURRENT_RESEARCH",
                    "--value", "false", "--reason", "使用者明確接受 not-current 模式",
                    "--basis-id", "UDEC-001",
                ]
            )
            offline_state = load_state(offline_state_path)
            if (
                offline_state["project"]["research_mode"] != "offline_accepted"
                or offline_state["project"]["research_acceptance_ref"] != "UDEC-001"
            ):
                raise StateError("offline route 未保存模式與使用者接受參照")
            _invoke_self_test(
                [
                    "gate", *offline_base, "--id", "G1", "--status", "passed",
                    "--evidence", "使用者接受離線限制", "--basis-id", "UDEC-001",
                ]
            )
            _invoke_self_test(
                [
                    "reopen-scope", *offline_base, "--reason", "驗證離線高風險阻塞",
                    "--scope-patch", json.dumps({"risk_level": "high"}),
                ]
            )
            offline_high_errors, _offline_warnings, _offline_report = check_ready_requirements(
                load_state(offline_state_path),
                root / "missing-offline" / FIXED_OUTPUT,
                MAX_EVIDENCE_AGE_DAYS,
                False,
                root / "missing-offline",
            )
            if not any("不得以 offline_accepted" in message for message in offline_high_errors):
                raise StateError("offline high/critical ready gate 未 fail closed")

            fact_args = [
                "fact", "add", *base, "--summary", "自測 brief 已確認需求與路由事實",
                "--status", "active", "--source-id", "USER-BRIEF",
            ]
            for route_name in CLASSIFIABLE_ROUTING_FLAGS:
                fact_args.extend(["--relevant-flag", f"{route_name}=false"])
            _invoke_self_test(fact_args)
            if load_state(state_path)["records"][-1]["payload"].get("created_ids") != ["FACT-001"]:
                raise StateError("新增實體的 mutation 回應未記錄 created_ids")
            user_decision_args = [
                "user-decision", "add", *base, "--actor", "user",
                "--summary", "採用自測 brief 的明示需求",
                "--rationale", "所有需求維度已有可驗證回答", "--status", "accepted",
                "--source-id", "USER-MSG-001",
            ]
            for dimension in REQUIREMENT_ANSWER_FLAGS:
                user_decision_args.extend(["--relevant-dimension", f"{dimension}=true"])
            _invoke_self_test(
                user_decision_args
            )
            _invoke_self_test(
                [
                    "user-decision", "add", *base, "--actor", "user",
                    "--summary", "接受指定 Medium finding 的有期限風險",
                    "--rationale", "自測控制措施與期限完整", "--status", "accepted",
                    "--source-id", "USER-MSG-002", "--affected-id", "FND-002",
                ]
            )

            _invoke_self_test(
                [
                    "answer", *base, "--name", "PROBLEM_AND_OUTCOME", "--value", "true",
                    "--basis-id", "FACT-001", "--note", "無關 basis 應拒絕",
                ],
                expected=2,
            )

            for flag in REQUIREMENT_ANSWER_FLAGS:
                _invoke_self_test(
                    [
                        "answer", *base, "--name", flag, "--value", "true",
                        "--basis-id", "UDEC-001", "--note", "自測已取得可驗證答案",
                    ]
                )

            _invoke_self_test(
                [
                    "decision", *base, "--summary", "採用可離線模組化架構",
                    "--rationale", "符合自測限制且可由單一命令驗證", "--status", "accepted",
                    "--source-id", "SRC-001", "--source-id", "UDEC-001", "--affected-id", "FR-001",
                ]
            )

            work_specs = (
                ("ROLE-02", "建立任務架構與需求契約", None, "FR-001"),
                ("ROLE-06", "比較候選架構並定案", "WU-001", "ADR-001"),
                ("ROLE-05", "建立產品與領域模型", "WU-002", "DOM-001"),
                ("ROLE-10", "建立證據驗收與測試模型", "WU-003", "TEST-001"),
                ("ROLE-08", "獨立反方審查完整規格", "WU-004", "FR-001"),
            )
            for role, objective, dependency, affected_id in work_specs:
                command = [
                    "work-unit", "add", *base, "--role", role,
                    "--objective", objective, "--affected-id", affected_id,
                ]
                if dependency:
                    command.extend(["--depends-on", dependency])
                _invoke_self_test(command)
            resume_first = json.loads(_invoke_self_test(["resume", *base]))
            if resume_first.get("work_unit", {}).get("work_unit_id") != "WU-001":
                raise StateError("resume 未先回傳無依賴的 WU-001")

            current_revision = load_state(state_path)["revision"]
            _invoke_self_test(
                [
                    "record", *base, "--kind", "custom.cas_negative", "--summary", "不得寫入",
                    "--expect-revision", str(current_revision - 1),
                ],
                expected=2,
            )
            if load_state(state_path)["revision"] != current_revision:
                raise StateError("CAS 衝突後 revision 不得改變")
            _invoke_self_test(
                [
                    "record", *base, "--kind", "note", "--summary", "拒絕非有限 JSON",
                    "--payload", '{"metric":NaN,"limit":Infinity}',
                ],
                expected=2,
            )
            _invoke_self_test(
                [
                    "record", *base, "--kind", "scope_reopened", "--summary", "偽造系統事件",
                ],
                expected=2,
            )

            _invoke_self_test(
                [
                    "verification", *base, "--work-unit", "WU-001", "--kind", "command",
                    "--command", "self-test discovery", "--exit-code", "0",
                    "--summary", "訪談封閉驗證通過", "--affected-id", "FR-001",
                ]
            )
            _invoke_self_test(
                ["work-unit", "update", *base, "--id", "WU-001", "--status", "completed"]
            )
            _invoke_self_test(
                [
                    "handoff", *base, "--work-unit", "WU-001", "--from-role", "ROLE-02",
                    "--to-role", "ROLE-03", "--status", "completed", "--objective", "交付需求契約",
                    "--conclusion", "契約可供下游使用", "--next-action", "執行 WU-002",
                    "--verification", "passed verification 已記錄",
                ]
            )
            _invoke_self_test(
                [
                    "work-unit", "update", *base, "--id", "WU-001",
                    "--role", "ROLE-11", "--objective", "偷換已驗證責任",
                ],
                expected=2,
            )
            resume_second = json.loads(_invoke_self_test(["resume", *base]))
            if resume_second.get("work_unit", {}).get("work_unit_id") != "WU-002":
                raise StateError("完成 WU-001 後 resume 未回傳 WU-002")

            before_reopen = load_state(state_path)["scope_fingerprint"]
            _invoke_self_test(
                [
                    "reopen-scope", *base, "--reason", "自測範圍修訂",
                    "--scope-patch", json.dumps({"objective": "驗證修訂後的完整規格"}, ensure_ascii=False),
                    "--affected-unit", "WU-001",
                ]
            )
            reopened = load_state(state_path)
            if reopened["scope_revision"] != 2 or reopened["scope_fingerprint"] == before_reopen:
                raise StateError("reopen-scope 未建立新 revision 或新 fingerprint")
            if reopened["invalidated_work_units"] != [
                "WU-001", "WU-002", "WU-003", "WU-004", "WU-005"
            ]:
                raise StateError("局部失效未沿完整 DAG 傳遞")
            resume_invalidated = json.loads(_invoke_self_test(["resume", *base]))
            if resume_invalidated.get("runnable") is not False or "WU-001" not in resume_invalidated.get("invalidated_work_units", []):
                raise StateError("resume 未明確指出需 refresh 的失效工作單元")
            _invoke_self_test(
                ["work-unit", "update", *base, "--id", "WU-001", "--status", "planned"],
                expected=2,
            )
            affected_by_unit = {
                "WU-001": "FR-001",
                "WU-002": "ADR-001",
                "WU-003": "DOM-001",
                "WU-004": "TEST-001",
                "WU-005": "FR-001",
            }
            for unit_id, affected_id in affected_by_unit.items():
                _invoke_self_test(
                    [
                        "work-unit", "update", *base, "--id", unit_id, "--refresh-input",
                        "--status", "planned",
                    ]
                )
                _invoke_self_test(
                    [
                        "verification", *base, "--work-unit", unit_id, "--kind", "command",
                        "--command", f"self-test {unit_id}", "--exit-code", "0",
                        "--summary", f"{unit_id} 已依新 scope 重驗", "--affected-id", affected_id,
                    ]
                )
                _invoke_self_test(
                    ["work-unit", "update", *base, "--id", unit_id, "--status", "completed"]
                )
            for route_name in CLASSIFIABLE_ROUTING_FLAGS:
                _invoke_self_test(
                    [
                        "route", *base, "--name", route_name, "--value", "false",
                        "--reason", f"自測已確認 {route_name} 不適用",
                        "--basis-id", "FACT-001",
                    ]
                )

            for stage in STAGES[1:7]:
                _invoke_self_test(["checkpoint", *base, "--stage", stage, "--note", f"進入 {stage}"])
            _invoke_self_test(
                [
                    "trace", *base, "--goals", "1", "--requirements", "2", "--tests", "1",
                    "--slices", "1", "--fully-traced", "true", "--evidence", "雙向追溯自測通過",
                ]
            )
            _invoke_self_test(
                [
                    "evidence", *base, "--source-id", "SRC-001", "--claim", "basic date 應拒絕",
                    "--url", "https://example.org/spec", "--checked-at", date.today().isoformat().replace("-", ""),
                    "--authority", "official_source", "--official-domain", "example.org",
                    "--affected-decision", "ADR-001",
                ],
                expected=2,
            )
            _invoke_self_test(
                [
                    "evidence", *base, "--source-id", "SRC-001", "--claim", "任意 HTTPS 不得自動成 official",
                    "--url", "https://example.org/spec", "--checked-at", date.today().isoformat(),
                    "--authority", "official_source", "--affected-decision", "ADR-001",
                ],
                expected=2,
            )
            _invoke_self_test(
                [
                    "evidence", *base, "--source-id", "SRC-001", "--claim", "單一頂級 suffix 不得冒充官方網域",
                    "--url", "https://example.org/spec", "--checked-at", date.today().isoformat(),
                    "--authority", "official_source", "--official-domain", "org",
                    "--affected-decision", "ADR-001",
                ],
                expected=2,
            )
            _invoke_self_test(
                [
                    "evidence", *base, "--source-id", "SRC-001", "--claim", "父網域捷徑不得取代精確 hostname",
                    "--url", "https://docs.example.org/spec", "--checked-at", date.today().isoformat(),
                    "--authority", "official_source", "--official-domain", "example.org",
                    "--affected-decision", "ADR-001",
                ],
                expected=2,
            )
            _invoke_self_test(
                [
                    "evidence", *base, "--source-id", "SRC-001", "--claim", "自測來源支持契約格式",
                    "--url", "https://example.org/spec", "--checked-at", date.today().isoformat(),
                    "--authority", "official_source", "--official-domain", "example.org",
                    "--version", "1", "--limitation", "只用於狀態機整合自測",
                    "--affected-decision", "ADR-001", "--affected-id", "ADR-001",
                ]
            )
            _invoke_self_test(
                [
                    "evidence", *base, "--source-id", "SRC-001", "--claim", "重新查證自測來源支持契約格式",
                    "--url", "https://example.org/spec", "--checked-at", date.today().isoformat(),
                    "--authority", "official_source", "--official-domain", "example.org",
                    "--version", "1", "--limitation", "只用於狀態機整合自測",
                    "--affected-decision", "ADR-001", "--affected-id", "ADR-001",
                    "--replaces", "EVD-0001",
                ]
            )
            evidence_state = load_state(state_path)
            if evidence_state["evidence_records"][0]["status"] != "superseded" or evidence_state["evidence_records"][1]["status"] != "active":
                raise StateError("evidence replacement 未保留歷史並啟用替代證據")
            for unit_id in ("WU-001", "WU-002", "WU-003"):
                _invoke_self_test(
                    ["work-unit", "update", *base, "--id", unit_id, "--evidence-id", "EVD-0002"]
                )

            _invoke_self_test(
                [
                    "work-unit", "add", *base, "--role", "ROLE-03",
                    "--objective", "證明 EVD 不可取代 VER", "--depends-on", "WU-005",
                    "--affected-id", "TASK-001",
                ]
            )
            _invoke_self_test(
                [
                    "work-unit", "update", *base, "--id", "WU-006", "--status", "completed",
                    "--verification-status", "passed", "--verification-summary", "錯誤地只引用研究來源",
                    "--evidence-id", "EVD-0002",
                ],
                expected=2,
            )
            _invoke_self_test(
                [
                    "verification", *base, "--actor", "ROLE-03",
                    "--work-unit", "WU-006", "--kind", "inspection",
                    "--result", "passed", "--summary", "owner 不得自行 inspection",
                    "--affected-id", "TASK-001",
                ],
                expected=2,
            )
            _invoke_self_test(
                [
                    "verification", *base, "--actor", "ROLE-12",
                    "--work-unit", "WU-006", "--kind", "inspection",
                    "--result", "failed", "--summary", "獨立角色先拒絕驗收",
                    "--affected-id", "TASK-001",
                ]
            )
            if load_state(state_path)["verification_records"][-1]["status"] != "failed":
                raise StateError("inspection failed 未保存失敗狀態")
            _invoke_self_test(
                [
                    "verification", *base, "--actor", "ROLE-10",
                    "--work-unit", "WU-006", "--kind", "inspection",
                    "--result", "passed", "--summary", "修正後由獨立角色確認 EVD 不可取代 VER",
                    "--affected-id", "TASK-001",
                ]
            )
            inspection_state = load_state(state_path)
            inspection_record = inspection_state["verification_records"][-1]
            if inspection_record["kind"] != "inspection" or inspection_record["recorded_by"] != "ROLE-10":
                raise StateError("inspection VER 未保存獨立 reviewer role")

            missing_summary = json.loads(json.dumps(inspection_state))
            del missing_summary["verification_records"][-1]["summary"]
            assert_invalid_state(missing_summary, "VER 缺少 nested required summary")
            empty_affected = json.loads(json.dumps(inspection_state))
            empty_affected["verification_records"][-1]["affected_ids"] = []
            assert_invalid_state(empty_affected, "VER affected_ids 為空")
            unrelated_affected = json.loads(json.dumps(inspection_state))
            unrelated_affected["verification_records"][-1]["affected_ids"] = ["UNRELATED-999"]
            assert_invalid_state(unrelated_affected, "passed VER 與 WU affected_ids 無交集")
            forged_inspection = json.loads(json.dumps(inspection_state))
            forged_inspection["verification_records"][-1]["command"] = "偽造命令"
            forged_inspection["verification_records"][-1]["exit_code"] = 0
            assert_invalid_state(forged_inspection, "inspection 偽造 command/exit_code")
            forged_manual = json.loads(json.dumps(inspection_state))
            forged_manual["verification_records"][-1].update(
                {
                    "kind": "manual",
                    "status": "failed",
                    "recorded_by": "spec-agent",
                    "manual_accepted": False,
                }
            )
            assert_invalid_state(forged_manual, "manual 失敗紀錄偽造使用者權限")

            compact = compact_view(inspection_state)
            if (
                not compact.get("work_units")
                or not compact.get("evidence_records")
                or not compact.get("verification_records")
            ):
                raise StateError("compact resume 缺少 WU/EVD/VER 續作證據")
            _invoke_self_test(
                ["work-unit", "update", *base, "--id", "WU-006", "--status", "completed"]
            )

            _invoke_self_test(
                [
                    "finding", "add", *base, "--summary", "高風險輸出錯誤",
                    "--severity", "high", "--affected-id", "FR-001",
                    "--rationale", "可發布未驗證內容", "--required-change", "修正輸出邏輯",
                ]
            )
            _invoke_self_test(
                [
                    "work-unit", "add", *base, "--role", "ROLE-09",
                    "--objective", "建立無關修正證據", "--depends-on", "WU-005",
                    "--affected-id", "MOD-999",
                ]
            )
            _invoke_self_test(
                [
                    "verification", *base, "--work-unit", "WU-007", "--kind", "command",
                    "--command", "self-test unrelated", "--exit-code", "0",
                    "--summary", "無關模組測試通過", "--affected-id", "MOD-999",
                ]
            )
            _invoke_self_test(
                ["work-unit", "update", *base, "--id", "WU-007", "--status", "completed"]
            )
            _invoke_self_test(
                [
                    "finding", "resolve", *base, "--id", "FND-001",
                    "--resolution", "嘗試用無關工作關閉", "--verification", "無關驗證",
                    "--verified-change", "修正輸出邏輯", "--work-unit", "WU-007",
                    "--verification-id", "VER-0009",
                ],
                expected=2,
            )
            _invoke_self_test(
                [
                    "work-unit", "add", *base, "--role", "ROLE-08",
                    "--objective", "反方複驗 FND-001 修正", "--depends-on", "WU-007",
                    "--affected-id", "FND-001", "--affected-id", "FR-001",
                ]
            )
            _invoke_self_test(
                [
                    "verification", *base, "--work-unit", "WU-008", "--kind", "command",
                    "--command", "self-test finding", "--exit-code", "0",
                    "--summary", "輸出修正驗證通過", "--affected-id", "FND-001",
                    "--affected-id", "FR-001",
                ]
            )
            _invoke_self_test(
                ["work-unit", "update", *base, "--id", "WU-008", "--status", "completed"]
            )
            _invoke_self_test(
                [
                    "finding", "resolve", *base, "--id", "FND-001",
                    "--resolution", "已修正並通過關聯驗證", "--verification", "VER 證明修正",
                    "--verified-change", "修正輸出邏輯", "--work-unit", "WU-008",
                    "--verification-id", "VER-0010",
                ]
            )
            _invoke_self_test(
                [
                    "finding", "add", *base, "--summary", "可控制的中風險限制",
                    "--severity", "medium", "--affected-id", "NFR-001",
                    "--rationale", "限制可能影響驗收結果",
                    "--required-change", "建立有期限控制措施或完成修正",
                ]
            )
            expiry = (date.today() + timedelta(days=30)).isoformat()
            _invoke_self_test(
                [
                    "finding", "resolve", *base, "--id", "FND-002",
                    "--resolution", "代理不得自行接受", "--accept-risk",
                    "--decision-id", "UDEC-002", "--control", "限制影響範圍",
                    "--expires-at", expiry,
                ],
                expected=2,
            )
            _invoke_self_test(
                [
                    "finding", "resolve", *base, "--actor", "user", "--id", "FND-002",
                    "--resolution", "使用者接受有期限風險", "--accept-risk",
                    "--decision-id", "UDEC-002", "--control", "限制影響範圍",
                    "--expires-at", expiry,
                ]
            )

            gate_basis = {
                "G0": ["UDEC-001"],
                "G1": ["EVD-0002"],
                "G2": ["WU-001", "VER-0002"],
                "G3": ["WU-002", "VER-0003", "ADR-001", "EVD-0002"],
                "G4": ["WU-003", "VER-0004", "WU-004", "VER-0005"],
                "G5": ["WU-008", "VER-0010"],
            }
            for gate in GATES[:-1]:
                command = [
                    "gate", *base, "--id", gate, "--status", "passed",
                    "--evidence", "自測結構化證據通過",
                ]
                for basis_id in gate_basis[gate]:
                    command.extend(["--basis-id", basis_id])
                _invoke_self_test(
                    command
                )
            _invoke_self_test(
                [
                    "fact", "update", *base, "--id", "FACT-001",
                    "--source-id", "CONV-REPLACED",
                ],
                expected=2,
            )

            current = load_state(state_path)
            from validate_spec import self_test_spec

            spec_text = self_test_spec(date.today().isoformat(), web=False)
            spec_text = spec_text.replace('project_name: "驗證器自測"', 'project_name: "狀態機自測"', 1)
            spec_text = spec_text.replace(
                f'scope_fingerprint: "{"a" * 64}"',
                f'scope_fingerprint: "{current["scope_fingerprint"]}"',
                1,
            )
            release_dir = root / ".spec-work" / "release"
            release_dir.mkdir(parents=True)
            staged_spec = release_dir / FIXED_OUTPUT
            staged_spec.write_text(spec_text, encoding="utf-8", newline="\n")

            immutable_payload = read_secure_snapshot(root, staged_spec)
            with private_ready_snapshot(root, immutable_payload) as (snapshot_path, _snapshot_dir):
                staged_spec.write_text("未通過驗證的替換內容", encoding="utf-8")
                if snapshot_path.read_bytes() != immutable_payload:
                    raise StateError("私有 snapshot 受到共享 staging 內容變更影響")
            staged_spec.write_bytes(immutable_payload)

            symlink_guard = "unavailable"
            outside_dir = workspace / "outside"
            outside_dir.mkdir()
            linked_dir = root / "linked-release"
            try:
                os.symlink(outside_dir, linked_dir, target_is_directory=True)
            except (OSError, NotImplementedError):
                pass
            else:
                try:
                    assert_secure_project_path(
                        root, linked_dir / FIXED_OUTPUT, "symlink ancestor self-test"
                    )
                except StateError:
                    symlink_guard = "passed"
                else:
                    raise StateError("ancestor symlink 未被路徑安全 gate 拒絕")

            hardlink_guard = "unavailable"
            outside_file = workspace / "outside-hardlink.bin"
            inside_hardlink = root / ".spec-work" / "hardlink-artifact.bin"
            outside_file.write_bytes(b"outside")
            try:
                os.link(outside_file, inside_hardlink)
            except (OSError, NotImplementedError):
                pass
            else:
                try:
                    read_secure_snapshot(root, inside_hardlink)
                except StateError:
                    hardlink_guard = "passed"
                else:
                    raise StateError("hardlink 未被 snapshot gate 拒絕")
                finally:
                    inside_hardlink.unlink(missing_ok=True)

            # 注入 state commit 故障：新公開檔必須 rollback，persisted state 不可 ready。
            real_atomic_write_json = globals()["atomic_write_json"]

            def fail_ready_state_commit(path: Path, value: dict[str, Any]) -> None:
                if path == state_path and value.get("status") == "ready":
                    raise OSError("injected state commit failure")
                real_atomic_write_json(path, value)

            globals()["atomic_write_json"] = fail_ready_state_commit
            try:
                _invoke_self_test(
                    [
                        "ready", *base, "--spec", str(staged_spec),
                        "--release-dir", str(release_dir),
                    ],
                    expected=2,
                )
            finally:
                globals()["atomic_write_json"] = real_atomic_write_json
            if (root / FIXED_OUTPUT).exists() or load_state(state_path)["status"] == "ready":
                raise StateError("state commit 故障後留下公開檔或 fake-ready state")
            if any(release_transaction_paths(root)[0].parent.glob(".release-*.json")):
                raise StateError("state commit 故障後留下 release transaction journal")

            def replace_output_after_state_commit(path: Path, value: dict[str, Any]) -> None:
                real_atomic_write_json(path, value)
                if path == state_path and value.get("status") == "ready":
                    atomic_write_bytes(root / FIXED_OUTPUT, b"tampered-after-state-commit")

            globals()["atomic_write_json"] = replace_output_after_state_commit
            try:
                _invoke_self_test(
                    [
                        "ready", *base, "--spec", str(staged_spec),
                        "--release-dir", str(release_dir),
                    ],
                    expected=2,
                )
            finally:
                globals()["atomic_write_json"] = real_atomic_write_json
            if (root / FIXED_OUTPUT).exists() or load_state(state_path)["status"] == "ready":
                raise StateError("post-commit replacement 未觸發 state/output rollback")

            # 模擬程序在公開輸出替換後、state commit 前被強制終止；下一次 load 必須
            # 依 durable journal 回到前一 state/output，而不是留下假 ready。
            before_kill_state = load_state(state_path)
            previous_state_bytes = read_secure_snapshot(
                root, state_path, "process-kill 前一狀態", max_bytes=MAX_STATE_BYTES
            )
            journal_path, state_backup_path, output_backup_path = release_transaction_paths(root)
            if os.path.lexists(output_backup_path):
                output_backup_path.unlink()
            atomic_write_bytes(state_backup_path, previous_state_bytes)
            atomic_write_json(
                journal_path,
                {
                    "transaction_version": "1.1",
                    "state_path": str(state_path),
                    "previous_revision": before_kill_state["revision"],
                    "target_sha256": hashlib.sha256(immutable_payload).hexdigest(),
                    "output_existed": False,
                    "previous_state_sha256": hashlib.sha256(previous_state_bytes).hexdigest(),
                    "previous_output_sha256": "",
                    "prepared_at": now_iso(),
                },
            )
            atomic_write_bytes(root / FIXED_OUTPUT, immutable_payload)
            reconciled = load_state(state_path)
            if (
                reconciled["revision"] != before_kill_state["revision"]
                or reconciled["status"] == "ready"
                or (root / FIXED_OUTPUT).exists()
                or any(os.path.lexists(path) for path in release_transaction_paths(root))
            ):
                raise StateError("process-kill journal reconciliation 未完整恢復 state/output")

            _invoke_self_test(
                [
                    "ready", *base, "--spec", str(staged_spec),
                    "--release-dir", str(release_dir),
                ]
            )
            spec_path = root / FIXED_OUTPUT
            ready_state = load_state(state_path)
            if ready_state["status"] != "ready" or ready_state["published_checksum"] != sha256_file(spec_path):
                raise StateError("ready gate 未發布固定 PROGRAM_SPEC.md 或雜湊不符")
            release_record = ready_state["last_validation"]
            if (
                release_record["status"] != "passed"
                or not release_record["release_attempt_id"]
                or release_record["snapshot_size_bytes"] != len(staged_spec.read_bytes())
                or release_record["validated_snapshot_sha256"] != ready_state["published_checksum"]
                or release_record["published_sha256"] != ready_state["published_checksum"]
                or not release_record["staged_file_identity"]
                or not release_record["release_directory_identity"]
                or not release_record["published_file_identity"]
                or not release_record["published_at"]
            ):
                raise StateError("ready release record 缺少 snapshot、identity 或 published 證據")
            _invoke_self_test(
                [
                    "record", *base, "--actor", "untrusted-agent",
                    "--kind", "scope_reopened", "--summary", "偽造 reopen marker",
                    "--payload", '{"forged":true}',
                ],
                expected=2,
            )

            _invoke_self_test(
                [
                    "reopen-scope", *base, "--reason", "發布後發現新需求",
                    "--scope-patch", json.dumps({"objective": "發布後重新驗證新需求"}, ensure_ascii=False),
                    "--affected-unit", "WU-002",
                ]
            )
            after_publish_reopen = load_state(state_path)
            if after_publish_reopen["stage"] != "discovery" or after_publish_reopen["published_checksum"]:
                raise StateError("發布後 reopen 未回到 discovery 或未清除發布雜湊")
            if any(value != "pending" for value in after_publish_reopen["stage_gate_status"].values()):
                raise StateError("reopen-scope 未重置 G0-G6")
            if any(
                evidence["status"] == "active" and evidence["freshness"]["status"] != "revalidate"
                for evidence in after_publish_reopen["evidence_records"]
            ):
                raise StateError("reopen-scope 未使舊 scope EVD 待重驗")

            lock_path = state_path.with_suffix(state_path.suffix + ".lock")
            stale_lock = {
                "lock_version": "1.0", "owner": "dead-self-test", "pid": 0,
                "host": socket.gethostname(), "created_at": now_iso(),
                "created_epoch": time.time() - 600, "ttl_seconds": 0.01,
                "state_path": str(state_path), "token": "stale-token",
            }
            lock_path.write_text(json.dumps(stale_lock, ensure_ascii=False), encoding="utf-8")
            latest_revision = load_state(state_path)["revision"]
            _invoke_self_test(
                [
                    "record", *base, "--kind", "custom.stale_lock_recovered", "--summary", "回收失效鎖",
                    "--expect-revision", str(latest_revision),
                ]
            )
            if lock_path.exists():
                raise StateError("失效鎖回收後仍殘留 lock 檔")
            _invoke_self_test(["validate-state", *base])
            if list(root.rglob("*.tmp")):
                raise StateError("原子寫入後殘留暫存檔")
            final_state = load_state(state_path)
            result = {
                "self_test": True,
                "schema_version": final_state["schema_version"],
                "initial_fingerprint_changed": initial_fingerprint != final_state["scope_fingerprint"],
                "dag_resume": "passed",
                "optimistic_cas": "passed",
                "scope_invalidation": "passed",
                "refresh_required": "passed",
                "risk_reclassification": "passed",
                "evidence_replacement": "passed",
                "classified_routes": "passed",
                "loop_two_of_three": "passed",
                "answer_basis_enforced": "passed",
                "mixed_decision_basis": "passed",
                "ready_gate": "passed",
                "atomic_spec_publish": "passed",
                "immutable_snapshot_aba": "passed",
                "ancestor_symlink_guard": symlink_guard,
                "hardlink_guard": hardlink_guard,
                "strict_json_numbers": "passed",
                "strict_date_formats": "passed",
                "official_domain_boundary": "passed",
                "reserved_record_kind": "passed",
                "completed_work_semantic_lock": "passed",
                "basis_rewrite_guard": "passed",
                "ready_transaction_rollback": "passed",
                "post_commit_replacement_guard": "passed",
                "process_kill_reconciliation": "passed",
                "private_work_gitignore": "passed",
                "work_verification_separated": "passed",
                "independent_inspection_verification": "passed",
                "nested_schema_runtime_alignment": "passed",
                "related_verification_enforced": "passed",
                "failed_then_passed_verification": "passed",
                "compact_resume_evidence": "passed",
                "finding_relation_enforced": "passed",
                "medium_risk_user_acceptance": "passed",
                "offline_mode_authority": "passed",
                "gate_role_mapping": "passed",
                "ready_bypass_rejected": "passed",
                "post_publish_reopen": "passed",
                "stale_lock_recovery": "passed",
                "atomic_write_cleanup": "passed",
            }
            print(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True))
            return 0
    except (OSError, StateError, json.JSONDecodeError) as exc:
        print(json.dumps({"self_test": False, "error": str(exc)}, ensure_ascii=False, indent=2), file=sys.stderr)
        return 1


def main(argv: list[str] | None = None) -> int:
    configure_utf8_streams()
    args = build_parser().parse_args(argv)
    try:
        if args.command == "schema":
            schema = get_json_schema()
            if args.output:
                atomic_write_json(args.output.resolve(), schema)
                print(f"已寫入狀態 Schema：{args.output.resolve()}")
            else:
                print(json.dumps(schema, ensure_ascii=False, indent=2))
            return 0
        if args.command == "self-test":
            return run_state_self_test()

        state_path: Path = args.state.resolve()
        if args.command == "init":
            project = args.project.strip()
            if not project:
                raise StateError("--project 不可空白")
            validate_output_argument(args.output)
            with file_lock(state_path, owner="initializer"):
                if state_path.exists():
                    raise StateError(f"狀態已存在，不會覆寫：{state_path}")
                state = initial_state(
                    project,
                    args.output,
                    args.implementation_mode,
                    args.project_root,
                    args.risk_level,
                )
                validate_state_shape(state)
                ensure_private_work_gitignore(args.project_root)
                atomic_write_json(state_path, state)
            print(json.dumps(compact_view(state), ensure_ascii=False, indent=2))
            return 0

        if args.command == "show":
            state = load_state(state_path)
            print(json.dumps(compact_view(state) if args.compact else state, ensure_ascii=False, indent=2))
            return 0

        if args.command == "validate-state":
            state = load_state(state_path)
            print(
                json.dumps(
                    {
                        "valid": True,
                        "revision": state["revision"],
                        "scope_revision": state["scope_revision"],
                        "stage": state["stage"],
                        "scope_fingerprint": state["scope_fingerprint"],
                    },
                    ensure_ascii=False,
                )
            )
            return 0

        if args.command == "resume":
            state = load_state(state_path)
            open_gaps = [gap for gap in state["blocking_gaps"] if gap["status"] == "open"]
            runnable = [] if open_gaps else _runnable_units(state)
            next_unit = runnable[0] if runnable else None
            if next_unit:
                result = {
                    "runnable": True,
                    "work_unit": next_unit,
                    "scope_revision": state["scope_revision"],
                    "scope_fingerprint": state["scope_fingerprint"],
                    "next_action": f"執行 {next_unit['work_unit_id']}：{next_unit['objective']}",
                }
            else:
                invalidated = state["invalidated_work_units"]
                result = {
                    "runnable": False,
                    "work_unit": None,
                    "blocking_gaps": open_gaps,
                    "invalidated_work_units": invalidated,
                    "next_action": (
                        "先解決 blocking gap"
                        if open_gaps
                        else (
                            f"先以 work-unit update --refresh-input 重開 {invalidated[0]}"
                            if invalidated
                            else state["next_action"]
                        )
                    ),
                }
            print(json.dumps(result, ensure_ascii=False, indent=2))
            return 0

        expected = args.expect_revision
        actor = args.actor.strip() or "spec-agent"

        if args.command == "record":
            if USER_RECORD_KIND_RE.fullmatch(args.kind) is None:
                raise StateError(
                    "通用 record kind 只允許 `note` 或 `custom.<namespace>`；系統事件名稱保留給專用命令"
                )
            payload = parse_json_object(args.payload)
            state = mutate_state(
                state_path, actor, args.kind, args.summary, payload, lambda _state: None, expected
            )

        elif args.command == "checkpoint":
            draft_digest = ""
            draft_path = ""
            if args.draft:
                candidate = args.draft.resolve()
                if not candidate.is_file():
                    raise StateError(f"找不到草稿檔：{candidate}")
                draft_digest = sha256_file(candidate)
                draft_path = str(candidate)

            def checkpoint_mutation(state: dict[str, Any]) -> None:
                if args.stage:
                    if args.stage == "ready":
                        raise StateError("ready 階段只能由 ready 子命令在完整發布閘門通過後寫入")
                    current = STAGES.index(state["stage"])
                    target = STAGES.index(args.stage)
                    if target < current:
                        raise StateError("checkpoint 不可倒退階段；範圍改變請使用 reopen-scope")
                    if target > current + 1:
                        raise StateError("checkpoint 不可跳過中間階段")
                    state["stage"] = args.stage
                if args.next_action:
                    state["next_action"] = args.next_action
                for unit_id in args.complete_unit:
                    unit = find_item(state["work_units"], "work_unit_id", unit_id, "work unit")
                    if unit["verification"]["status"] != "passed" or not unit["verification"]["summary"]:
                        raise StateError(f"{unit_id} 沒有 passed verification，不可完成")
                    unit["status"] = "completed"
                    unit["updated_at"] = now_iso()
                if draft_digest:
                    state["draft_checksum"] = draft_digest

            state = mutate_state(
                state_path,
                actor,
                "checkpoint",
                args.note,
                {
                    "stage": args.stage,
                    "next_action": args.next_action,
                    "completed": args.complete_unit,
                    "draft_path": draft_path,
                    "draft_checksum": draft_digest,
                },
                checkpoint_mutation,
                expected,
            )

        elif args.command == "route":
            requested = parse_bool(args.value)

            def route_mutation(state: dict[str, Any]) -> None:
                if any(value == "passed" for value in state["stage_gate_status"].values()):
                    raise StateError("gate 通過後變更路由必須使用 reopen-scope")
                require_active_basis(
                    state,
                    args.basis_id,
                    f"路由 {args.name}",
                    relevant_flag=f"{args.name}={str(requested).lower()}",
                )
                if args.name == "CURRENT_RESEARCH" and not requested:
                    accepted_user_decisions = {
                        item["decision_id"]
                        for item in state["user_decisions"]
                        if item["status"] == "accepted"
                        and item.get("authority") == "user"
                        and item.get("recorded_by") == "user"
                        and "CURRENT_RESEARCH=false" in item.get("relevant_flags", [])
                    }
                    if not set(args.basis_id) & accepted_user_decisions:
                        raise StateError("CURRENT_RESEARCH=false 必須引用由 user actor 接受離線限制的 UDEC")
                    state["project"]["research_mode"] = "offline_accepted"
                    state["project"]["research_acceptance_ref"] = next(
                        identifier
                        for identifier in args.basis_id
                        if identifier in accepted_user_decisions
                    )
                elif args.name == "CURRENT_RESEARCH":
                    state["project"]["research_mode"] = "online_current"
                    state["project"]["research_acceptance_ref"] = "none"
                if args.name == "NEEDS_LOOP":
                    derived = derive_needs_loop(state["routing_flags"])
                    if requested != derived:
                        raise StateError("NEEDS_LOOP 不可手動繞過三項至少兩項判準；請逐一設定 LOOP_* 旗標")
                elif args.name == "HIGH_RISK":
                    derived = state["project"]["risk_level"] in {"high", "critical"}
                    if requested != derived:
                        raise StateError(
                            "HIGH_RISK 由 risk_level 衍生；請用 reopen-scope 的 risk_level patch 分級並失效受影響工作"
                        )
                else:
                    state["routing_flags"][args.name] = requested

            state = mutate_state(
                state_path,
                actor,
                "routing_changed",
                args.reason,
                {
                    "name": args.name,
                    "value": requested,
                    "reason": args.reason,
                    "basis_ids": args.basis_id,
                },
                route_mutation,
                expected,
            )

        elif args.command == "answer":
            value = parse_bool(args.value)

            def answer_mutation(state: dict[str, Any]) -> None:
                if any(status == "passed" for status in state["stage_gate_status"].values()):
                    raise StateError("gate 通過後變更需求回答必須使用 reopen-scope")
                require_active_basis(
                    state,
                    args.basis_id,
                    f"需求回答 {args.name}",
                    relevant_dimension=f"{args.name}={str(value).lower()}",
                )
                state["scope_model"]["requirement_answer_flags"][args.name] = value
                state["scope_model"]["answer_basis_ids"][args.name] = args.basis_id

            state = mutate_state(
                state_path,
                actor,
                "requirement_answer_updated",
                args.note,
                {"name": args.name, "value": value, "basis_ids": args.basis_id},
                answer_mutation,
                expected,
            )

        elif args.command in {"fact", "user-decision", "assumption"}:
            holder: dict[str, str] = {}

            def catalog_mutation(state: dict[str, Any]) -> None:
                if args.command == "fact":
                    if args.status and args.status not in {"active", "retracted"}:
                        raise StateError("fact status 只可為 active 或 retracted")
                    holder["id"] = _catalog_mutation(
                        state,
                        args,
                        collection="facts",
                        id_key="fact_id",
                        prefix="FACT",
                        defaults={"status": "active"},
                    )
                elif args.command == "user-decision":
                    if args.status and args.status not in {"accepted", "rejected", "superseded"}:
                        raise StateError("user-decision status 不合法")
                    if args.action == "add" and args.rationale is None:
                        raise StateError("user-decision add 需要 --rationale")
                    requested_status = args.status or ("accepted" if args.action == "add" else None)
                    if requested_status == "accepted" and actor != "user":
                        raise StateError("accepted UDEC 必須由 --actor user 明確記錄")
                    holder["id"] = _catalog_mutation(
                        state,
                        args,
                        collection="user_decisions",
                        id_key="decision_id",
                        prefix="UDEC",
                        defaults={"status": "accepted", "rationale": args.rationale or ""},
                    )
                    item = find_item(state["user_decisions"], "decision_id", holder["id"], "user decision")
                    if args.rationale is not None:
                        item["rationale"] = args.rationale
                else:
                    if args.status and args.status not in {
                        "proposed",
                        "accepted",
                        "verified",
                        "invalidated",
                    }:
                        raise StateError("assumption status 不合法")
                    if args.action == "add" and not args.basis:
                        raise StateError("assumption add 需要 --basis")
                    if args.risk not in {None, "low"}:
                        raise StateError("assumption 只允許 low；較高風險必須轉成 blocking gap 或 UDEC")
                    holder["id"] = _catalog_mutation(
                        state,
                        args,
                        collection="assumptions",
                        id_key="assumption_id",
                        prefix="ASM",
                        defaults={
                            "status": "proposed",
                            "basis": args.basis or "",
                            "risk": args.risk or "low",
                            "verify_by": args.verify_by or "規格發布前",
                        },
                    )
                    item = find_item(state["assumptions"], "assumption_id", holder["id"], "assumption")
                    if args.basis is not None:
                        item["basis"] = args.basis
                    if args.risk is not None:
                        item["risk"] = args.risk
                    if args.verify_by is not None:
                        item["verify_by"] = args.verify_by

            state = mutate_state(
                state_path,
                actor,
                f"{args.command}_{args.action}",
                args.summary or args.id or args.command,
                {"action": args.action, "id": args.id},
                catalog_mutation,
                expected,
            )

        elif args.command == "decision":
            holder: dict[str, str] = {}

            def decision_mutation(state: dict[str, Any]) -> None:
                timestamp = now_iso()
                if args.id:
                    if any(value == "passed" for value in state["stage_gate_status"].values()) or any(
                        unit["status"] == "completed" for unit in state["work_units"]
                    ):
                        raise StateError(
                            "已建立 gate／完成證據後不可原地改寫 ADR；請用 reopen-scope 建立新 revision"
                        )
                    item = find_item(
                        state["architecture_decisions"], "decision_id", args.id, "architecture decision"
                    )
                    holder["id"] = args.id
                    for arg_name, key in (
                        ("summary", "summary"),
                        ("rationale", "rationale"),
                        ("status", "status"),
                        ("revisit_when", "revisit_when"),
                    ):
                        value = getattr(args, arg_name)
                        if value is not None:
                            item[key] = value
                    for arg_name, key in (
                        ("source_id", "source_ids"),
                        ("affected_id", "affected_ids"),
                        ("relevant_dimension", "relevant_dimensions"),
                        ("relevant_flag", "relevant_flags"),
                        ("alternative", "alternatives"),
                        ("consequence", "consequences"),
                    ):
                        value = getattr(args, arg_name)
                        if value is not None:
                            item[key] = value
                    item["scope_revision"] = state["scope_revision"]
                    item["recorded_by"] = actor
                    item["updated_at"] = timestamp
                else:
                    if not args.summary or not args.rationale:
                        raise StateError("新增 decision 需要 --summary 與 --rationale")
                    item_id = next_numeric_id(
                        state["architecture_decisions"], "decision_id", "ADR"
                    )
                    holder["id"] = item_id
                    state["architecture_decisions"].append(
                        {
                            "decision_id": item_id,
                            "summary": args.summary,
                            "rationale": args.rationale,
                            "status": args.status or "accepted",
                            "source_ids": args.source_id or [],
                            "affected_ids": args.affected_id or [],
                            "authority": "architecture_review",
                            "recorded_by": actor,
                            "scope_revision": state["scope_revision"],
                            "relevant_dimensions": args.relevant_dimension or [],
                            "relevant_flags": args.relevant_flag or [],
                            "alternatives": args.alternative or [],
                            "consequences": args.consequence or [],
                            "revisit_when": args.revisit_when or "限制、風險或官方相容性改變",
                            "recorded_at": timestamp,
                            "updated_at": timestamp,
                        }
                    )

            state = mutate_state(
                state_path,
                actor,
                "architecture_decision_updated" if args.id else "architecture_decision_recorded",
                args.summary or args.id or "更新架構決策",
                {"decision_id": args.id, "status": args.status},
                decision_mutation,
                expected,
            )

        elif args.command == "gap":
            if args.action == "add":
                if not args.summary:
                    raise StateError("gap add 需要 --summary")

                def gap_add(state: dict[str, Any]) -> None:
                    all_gaps = state["blocking_gaps"] + state["non_blocking_gaps"]
                    gap_id = next_numeric_id(all_gaps, "gap_id", "GAP", 4)
                    target = "blocking_gaps" if parse_bool(args.blocking) else "non_blocking_gaps"
                    state[target].append(
                        {
                            "gap_id": gap_id,
                            "summary": args.summary,
                            "severity": args.severity,
                            "status": "open",
                            "owner": args.owner,
                            "resolution_condition": args.resolution_condition,
                            "affected_ids": args.affected_id,
                            "opened_at": now_iso(),
                        }
                    )

                state = mutate_state(
                    state_path,
                    actor,
                    "gap_opened",
                    args.summary,
                    {"blocking": parse_bool(args.blocking), "severity": args.severity},
                    gap_add,
                    expected,
                )
            else:
                if not args.id or not args.resolution:
                    raise StateError("gap resolve 需要 --id 與 --resolution")

                def gap_resolve(state: dict[str, Any]) -> None:
                    all_gaps = state["blocking_gaps"] + state["non_blocking_gaps"]
                    item = find_item(all_gaps, "gap_id", args.id, "gap")
                    if item["status"] == "resolved":
                        raise StateError(f"缺口已解決：{args.id}")
                    item.update(status="resolved", resolved_at=now_iso(), resolution=args.resolution)

                state = mutate_state(
                    state_path,
                    actor,
                    "gap_resolved",
                    f"解決 {args.id}",
                    {"gap_id": args.id, "resolution": args.resolution},
                    gap_resolve,
                    expected,
                )

        elif args.command == "work-unit":
            holder: dict[str, str] = {}

            def work_mutation(state: dict[str, Any]) -> None:
                timestamp = now_iso()
                if args.action == "add":
                    if args.id:
                        raise StateError("work-unit add 不接受 --id；由系統配置穩定 ID")
                    if not args.role or not args.objective:
                        raise StateError("work-unit add 需要 --role 與 --objective")
                    if not args.affected_id:
                        raise StateError("work-unit add 至少需要一個 --affected-id")
                    unit_id = next_numeric_id(state["work_units"], "work_unit_id", "WU")
                    holder["id"] = unit_id
                    unit = {
                        "work_unit_id": unit_id,
                        "owner_role": args.role,
                        "objective": args.objective,
                        "dependencies": args.depends_on or [],
                        "status": args.status or "planned",
                        "input_revision": state["scope_revision"],
                        "input_fingerprint": state["scope_fingerprint"],
                        "verification": {
                            "status": args.verification_status or "pending",
                            "summary": args.verification_summary or "",
                            "evidence_ids": args.evidence_id or [],
                            "verification_ids": args.verification_id or [],
                            "checked_at": timestamp if args.verification_status else "",
                        },
                        "invalidated_by": [],
                        "affected_ids": args.affected_id or [],
                        "created_at": timestamp,
                        "updated_at": timestamp,
                    }
                    state["work_units"].append(unit)
                else:
                    if not args.id:
                        raise StateError("work-unit update 需要 --id")
                    unit = find_item(state["work_units"], "work_unit_id", args.id, "work unit")
                    holder["id"] = args.id
                    semantic_changes = {
                        "owner_role": args.role,
                        "objective": args.objective,
                        "dependencies": args.depends_on,
                        "affected_ids": args.affected_id,
                    }
                    changed_semantic_fields = [
                        field
                        for field, value in semantic_changes.items()
                        if value is not None and value != unit[field]
                    ]
                    gate_referenced = any(
                        args.id in record.get("payload", {}).get("basis_ids", [])
                        for record in state["records"]
                        if record.get("kind") == "gate_updated"
                    )
                    protected = (
                        unit["status"] == "completed"
                        or bool(unit["verification"]["verification_ids"])
                        or gate_referenced
                    )
                    if changed_semantic_fields and protected and not args.refresh_input:
                        raise StateError(
                            f"{args.id} 已驗證或被 gate 引用；修改 {', '.join(changed_semantic_fields)} 必須加 --refresh-input"
                        )
                    if changed_semantic_fields and args.refresh_input and args.status == "completed":
                        raise StateError("語意 refresh 不可在同一轉移直接標 completed；必須重新產生 VER")
                    leaving_invalidated = unit["status"] == "invalidated" and args.status not in {
                        None,
                        "invalidated",
                    }
                    if leaving_invalidated and not args.refresh_input:
                        raise StateError("重開 invalidated work unit 必須加 --refresh-input")
                    if args.role is not None:
                        unit["owner_role"] = args.role
                    if args.objective is not None:
                        unit["objective"] = args.objective
                    if args.depends_on is not None:
                        unit["dependencies"] = args.depends_on
                    if args.affected_id is not None:
                        unit["affected_ids"] = args.affected_id
                    if args.refresh_input:
                        for verification in state["verification_records"]:
                            if verification["verification_id"] in unit["verification"]["verification_ids"]:
                                verification["status"] = "invalidated"
                        for handoff in state["handoffs"]:
                            if handoff["work_unit_id"] == args.id:
                                handoff["status"] = "invalidated"
                        unit["input_revision"] = state["scope_revision"]
                        unit["input_fingerprint"] = state["scope_fingerprint"]
                        unit["verification"] = {
                            "status": "pending",
                            "summary": "",
                            "evidence_ids": [],
                            "verification_ids": [],
                            "checked_at": "",
                        }
                        if changed_semantic_fields:
                            unit["status"] = "planned"
                            for gate in ("G2", "G3", "G4", "G5", "G6"):
                                state["stage_gate_status"][gate] = "pending"
                    if args.verification_status is not None:
                        unit["verification"]["status"] = args.verification_status
                        unit["verification"]["checked_at"] = timestamp
                    if args.verification_summary is not None:
                        unit["verification"]["summary"] = args.verification_summary
                    if args.evidence_id is not None:
                        unit["verification"]["evidence_ids"] = args.evidence_id
                    if args.verification_id is not None:
                        unit["verification"]["verification_ids"] = args.verification_id
                    if args.status is not None:
                        unit["status"] = args.status
                    unit["updated_at"] = timestamp

            state = mutate_state(
                state_path,
                actor,
                f"work_unit_{args.action}",
                args.objective or args.id or "更新工作單元",
                {"action": args.action, "id": args.id, "status": args.status},
                work_mutation,
                expected,
            )

        elif args.command == "evidence":
            if not re.fullmatch(r"SRC-[0-9]{3,}", args.source_id):
                raise StateError("--source-id 必須是 SRC-NNN")
            parsed_url = urlparse(args.url)
            if parsed_url.scheme != "https" or not parsed_url.netloc:
                raise StateError("--url 必須是直接 HTTPS 原始來源")
            if parsed_url.netloc.casefold() in {"google.com", "www.google.com", "bing.com", "www.bing.com", "search.yahoo.com"}:
                raise StateError("--url 不可使用搜尋結果頁")
            checked_at = parse_canonical_date(args.checked_at, "--checked-at")
            if checked_at > date.today():
                raise StateError("--checked-at 不可晚於今天")
            hostname = (parsed_url.hostname or "").casefold().rstrip(".")
            official_domain = ""
            if args.authority == "official_source":
                if not args.official_domain:
                    raise StateError("authority=official_source 必須提供 --official-domain，不能由任意 HTTPS 自動授權")
                official_domain = parse_official_domain(args.official_domain, "--official-domain")
                if hostname != official_domain:
                    raise StateError("--official-domain 必須精確等於 URL hostname")
            elif args.official_domain:
                raise StateError("只有 authority=official_source 可提供 --official-domain")
            if args.max_age_days < 0 or args.max_age_days > MAX_EVIDENCE_AGE_DAYS:
                raise StateError(f"--max-age-days 必須介於 0 與 {MAX_EVIDENCE_AGE_DAYS}")
            if not args.affected_decision and not args.affected_id:
                raise StateError("證據至少需要一個 --affected-decision 或 --affected-id")
            fresh_until = args.fresh_until or (checked_at + timedelta(days=args.max_age_days)).isoformat()
            fresh_until_date = parse_canonical_date(fresh_until, "--fresh-until")
            if fresh_until_date < checked_at:
                raise StateError("--fresh-until 不可早於 --checked-at")

            def evidence_add(state: dict[str, Any]) -> None:
                evidence_id = next_numeric_id(
                    state["evidence_records"], "evidence_id", "EVD", 4
                )
                known_decisions = {
                    item["decision_id"]
                    for collection in ("user_decisions", "architecture_decisions")
                    for item in state[collection]
                    if item["status"] == "accepted"
                }
                missing = [item for item in args.affected_decision if item not in known_decisions]
                if missing:
                    raise StateError(f"證據引用不存在或未接受的決策：{', '.join(missing)}")
                if args.replaces:
                    previous = find_item(
                        state["evidence_records"], "evidence_id", args.replaces, "evidence"
                    )
                    if previous.get("status") != "active":
                        raise StateError(f"只能取代 active evidence：{args.replaces}")
                    previous["status"] = "superseded"
                    previous["replacement_id"] = evidence_id
                    previous["superseded_at"] = now_iso()
                state["evidence_records"].append(
                    {
                        "evidence_id": evidence_id,
                        "source_id": args.source_id,
                        "claim": args.claim,
                        "url": args.url,
                        "checked_at": args.checked_at,
                        "version": args.version,
                        "confidence": args.confidence,
                        "freshness": {
                            "status": "current",
                            "fresh_until": fresh_until,
                            "revalidate_when": args.revalidate_when,
                        },
                        "limitations": args.limitation,
                        "affected_decision_ids": args.affected_decision,
                        "affected_ids": args.affected_id,
                        "authority": args.authority,
                        "recorded_by": actor,
                        "scope_revision": state["scope_revision"],
                        "relevant_dimensions": args.relevant_dimension,
                        "relevant_flags": args.relevant_flag,
                        "status": "active",
                        "replacement_of": args.replaces or "",
                        "replacement_id": "",
                        "superseded_at": "",
                        "recorded_at": now_iso(),
                    }
                )

            state = mutate_state(
                state_path,
                actor,
                "evidence_recorded",
                args.claim,
                {
                    "source_id": args.source_id,
                    "checked_at": args.checked_at,
                    "fresh_until": fresh_until,
                    "authority": args.authority,
                    "official_domain": official_domain,
                    "affected_decision_ids": args.affected_decision,
                    "affected_ids": args.affected_id,
                    "replaces": args.replaces,
                },
                evidence_add,
                expected,
            )

        elif args.command == "verification":
            if not args.affected_id:
                raise StateError("verification 至少需要一個 --affected-id")
            if args.kind == "command":
                if not args.procedure_command or args.exit_code is None:
                    raise StateError("command verification 需要 --command 與 --exit-code")
                if args.manual_accepted or args.result:
                    raise StateError("command verification 不可使用 --manual-accepted 或 --result")
            elif args.kind == "inspection":
                if args.procedure_command or args.exit_code is not None or args.manual_accepted:
                    raise StateError("inspection verification 不接受 command、exit-code 或 manual-accepted")
                if actor not in ROLES:
                    raise StateError("inspection verification 必須以 --actor ROLE-NN 記錄")
                if not args.result:
                    raise StateError("inspection verification 必須明示 --result passed 或 failed")
            else:
                if args.procedure_command or args.exit_code is not None or args.result:
                    raise StateError("manual verification 不接受 --command、--exit-code 或 --result")
                if actor != "user" or not args.manual_accepted:
                    raise StateError("manual passed verification 必須由 --actor user 加 --manual-accepted")

            artifact_relative = ""
            artifact_digest = ""

            def verification_add(state: dict[str, Any]) -> None:
                nonlocal artifact_relative, artifact_digest
                unit = find_item(
                    state["work_units"], "work_unit_id", args.work_unit, "work unit"
                )
                unit_affected = set(unit["affected_ids"])
                supplied_affected = set(args.affected_id)
                if not unit_affected & supplied_affected:
                    raise StateError(
                        "VER affected_ids 必須至少一項與所屬 work unit 相交"
                    )
                if args.kind == "inspection" and actor == unit["owner_role"]:
                    raise StateError("inspection 必須由不同於 work unit owner 的 ROLE 執行")
                if args.artifact:
                    root = Path(state["project"]["root"])
                    candidate = (
                        args.artifact
                        if args.artifact.is_absolute()
                        else root / args.artifact
                    )
                    candidate = assert_secure_project_path(
                        root, candidate, "verification artifact", require_exists=True
                    )
                    if not candidate.is_file():
                        raise StateError("verification artifact 必須是 regular file")
                    artifact_relative = candidate.relative_to(root).as_posix()
                    artifact_snapshot = read_secure_snapshot(root, candidate)
                    artifact_digest = hashlib.sha256(artifact_snapshot).hexdigest()
                    if args.artifact_sha256 and args.artifact_sha256 != artifact_digest:
                        raise StateError("--artifact-sha256 與實際產物雜湊不一致")
                elif args.artifact_sha256:
                    raise StateError("--artifact-sha256 必須搭配 --artifact")

                verification_id = next_numeric_id(
                    state["verification_records"], "verification_id", "VER", 4
                )
                status = (
                    args.result
                    if args.kind == "inspection"
                    else "passed"
                    if args.kind == "manual" or args.exit_code == 0
                    else "failed"
                )
                state["verification_records"].append(
                    {
                        "verification_id": verification_id,
                        "work_unit_id": args.work_unit,
                        "kind": args.kind,
                        "command": args.procedure_command or "",
                        "exit_code": args.exit_code,
                        "summary": args.summary,
                        "artifact_path": artifact_relative,
                        "artifact_sha256": artifact_digest,
                        "manual_accepted": bool(args.manual_accepted),
                        "scope_revision": state["scope_revision"],
                        "scope_fingerprint": state["scope_fingerprint"],
                        "affected_ids": list(dict.fromkeys(args.affected_id)),
                        "status": status,
                        "recorded_by": actor,
                        "recorded_at": now_iso(),
                    }
                )
                unit["verification"]["verification_ids"].append(verification_id)
                unit["verification"]["verification_ids"] = list(
                    dict.fromkeys(unit["verification"]["verification_ids"])
                )
                unit["verification"]["status"] = status
                unit["verification"]["summary"] = args.summary
                unit["verification"]["checked_at"] = now_iso()
                unit["updated_at"] = now_iso()

            state = mutate_state(
                state_path,
                actor,
                "verification_recorded",
                args.summary,
                {
                    "work_unit_id": args.work_unit,
                    "kind": args.kind,
                    "affected_ids": args.affected_id,
                },
                verification_add,
                expected,
            )

        elif args.command == "handoff":
            artifacts = [_parse_pair(item, "--artifact", "path", "purpose") for item in args.artifact]
            unresolved = [_parse_unresolved(item) for item in args.unresolved]

            def handoff_add(state: dict[str, Any]) -> None:
                unit = find_item(state["work_units"], "work_unit_id", args.work_unit, "work unit")
                if args.from_role != unit["owner_role"]:
                    raise StateError("handoff from_role 必須等於 work unit owner_role")
                if args.to_role != "user" and args.to_role not in ROLES:
                    raise StateError("--to-role 必須是 ROLE-NN 或 user")
                evidence_ids = {item["evidence_id"] for item in state["evidence_records"]}
                missing_evidence = [item for item in args.evidence_id if item not in evidence_ids]
                if missing_evidence:
                    raise StateError(f"handoff 引用不存在的 evidence：{', '.join(missing_evidence)}")
                finding_ids = {item["finding_id"] for item in state["review_findings"]}
                missing_findings = [item for item in args.finding_id if item not in finding_ids]
                if missing_findings:
                    raise StateError(f"handoff 引用不存在的 finding：{', '.join(missing_findings)}")
                decisions = [
                    {"id": item, "result": _decision_summary(state, item)} for item in args.decision_id
                ]
                handoff_id = next_numeric_id(state["handoffs"], "handoff_id", "HO", 4)
                state["handoffs"].append(
                    {
                        "handoff_id": handoff_id,
                        "handoff_version": "1.0",
                        "work_unit_id": args.work_unit,
                        "from_role": args.from_role,
                        "to_role": args.to_role,
                        "status": args.status,
                        "scope_fingerprint": state["scope_fingerprint"],
                        "decision_revision": state["revision"],
                        "objective": args.objective,
                        "conclusions": args.conclusion,
                        "evidence_ids": args.evidence_id,
                        "decisions": decisions,
                        "affected_ids": args.affected_id,
                        "artifacts": artifacts,
                        "finding_ids": args.finding_id,
                        "unresolved": unresolved,
                        "next_action": args.next_action,
                        "verification": args.verification,
                        "created_at": now_iso(),
                    }
                )
                if args.status == "completed":
                    if unit["verification"]["status"] != "passed":
                        raise StateError("completed handoff 需要 work unit 已通過 verification")
                    unit["status"] = "completed"
                elif args.status in {"partial", "blocked", "invalidated"}:
                    unit["status"] = args.status
                    if args.status == "invalidated" and not unit["invalidated_by"]:
                        unit["invalidated_by"].append(handoff_id)
                unit["updated_at"] = now_iso()
                state["next_action"] = args.next_action

            state = mutate_state(
                state_path,
                actor,
                "handoff_recorded",
                f"{args.work_unit} 由 {args.from_role} 交棒給 {args.to_role}",
                {"work_unit_id": args.work_unit, "status": args.status},
                handoff_add,
                expected,
            )

        elif args.command == "finding":
            if args.action == "add":
                if not args.summary:
                    raise StateError("finding add 需要 --summary")
                if not args.affected_id:
                    raise StateError("finding add 至少需要一個 --affected-id")
                if args.severity in {"medium", "high", "critical"} and (
                    not args.rationale or not args.required_change
                ):
                    raise StateError("medium/high/critical finding 需要 --rationale 與 --required-change")

                def finding_add(state: dict[str, Any]) -> None:
                    finding_id = next_numeric_id(
                        state["review_findings"], "finding_id", "FND"
                    )
                    state["review_findings"].append(
                        {
                            "finding_id": finding_id,
                            "summary": args.summary,
                            "severity": args.severity,
                            "affected_ids": args.affected_id,
                            "rationale": args.rationale,
                            "required_change": args.required_change,
                            "verification": args.verification,
                            "resolution_evidence_ids": [],
                            "resolution_verification_ids": [],
                            "resolution_work_unit": "",
                            "verified_change": "",
                            "acceptance_decision_id": "",
                            "controls": [],
                            "expires_at": "",
                            "status": "open",
                            "opened_at": now_iso(),
                        }
                    )

                state = mutate_state(
                    state_path,
                    actor,
                    "finding_opened",
                    args.summary,
                    {"severity": args.severity, "affected_ids": args.affected_id},
                    finding_add,
                    expected,
                )
            else:
                if not args.id or not args.resolution:
                    raise StateError("finding resolve 需要 --id 與 --resolution")

                def finding_resolve(state: dict[str, Any]) -> None:
                    item = find_item(
                        state["review_findings"], "finding_id", args.id, "review finding"
                    )
                    if item["status"] != "open":
                        raise StateError(f"審查發現已關閉：{args.id}")
                    if args.accept_risk:
                        if item["severity"] != "medium":
                            raise StateError("只有 medium finding 可由使用者接受風險保留")
                        if actor != "user" or not args.decision_id:
                            raise StateError("medium accept-risk 需要 --actor user 與 --decision-id")
                        decision = find_item(
                            state["user_decisions"], "decision_id", args.decision_id, "user decision"
                        )
                        if (
                            decision["status"] != "accepted"
                            or decision["authority"] != "user"
                            or decision["recorded_by"] != "user"
                            or args.id not in decision["affected_ids"]
                        ):
                            raise StateError("風險接受 UDEC 必須由 user 記錄並直接關聯該 finding")
                        if not args.control or not args.expires_at:
                            raise StateError("medium accept-risk 需要控制措施與 --expires-at")
                        expiry = parse_canonical_date(args.expires_at, "--expires-at")
                        if expiry <= date.today():
                            raise StateError("--expires-at 必須晚於今天")
                        item.update(
                            status="accepted_risk",
                            resolved_at=now_iso(),
                            resolution=args.resolution,
                            acceptance_decision_id=args.decision_id,
                            controls=list(dict.fromkeys(args.control)),
                            expires_at=args.expires_at,
                        )
                        return

                    if not args.work_unit or not args.verification_id:
                        raise StateError("finding resolved 需要 resolution WU 與至少一筆 VER")
                    if not args.verification or not args.verified_change:
                        raise StateError("finding resolved 需要 --verification 與 --verified-change")
                    if args.verified_change != item["required_change"]:
                        raise StateError("--verified-change 必須精確等於 finding required_change")
                    active_evidence = {
                        evidence["evidence_id"]
                        for evidence in state["evidence_records"]
                        if evidence.get("status") == "active"
                        and evidence["freshness"]["status"] == "current"
                    }
                    invalid_evidence = [value for value in args.evidence_id if value not in active_evidence]
                    if invalid_evidence:
                        raise StateError(f"finding 引用無效 evidence：{', '.join(invalid_evidence)}")
                    unit = find_item(state["work_units"], "work_unit_id", args.work_unit, "work unit")
                    if unit["status"] != "completed" or unit["verification"]["status"] != "passed":
                        raise StateError("finding resolution work unit 必須 completed 且 verification=passed")
                    finding_affected = set(item["affected_ids"])
                    if args.id not in unit["affected_ids"] or not finding_affected & set(unit["affected_ids"]):
                        raise StateError("resolution WU 必須直接關聯 FND 並與 finding affected_ids 相交")
                    valid_verifications: list[str] = []
                    for verification_id in args.verification_id:
                        record = find_item(
                            state["verification_records"],
                            "verification_id",
                            verification_id,
                            "verification",
                        )
                        if (
                            record["work_unit_id"] != args.work_unit
                            or record["status"] != "passed"
                            or args.id not in record["affected_ids"]
                            or not finding_affected & set(record["affected_ids"])
                            or record["scope_revision"] != state["scope_revision"]
                            or record["scope_fingerprint"] != state["scope_fingerprint"]
                        ):
                            raise StateError(f"{verification_id} 無法證明此 finding 的本 scope 修正")
                        valid_verifications.append(verification_id)
                    item.update(
                        status="resolved",
                        resolved_at=now_iso(),
                        resolution=args.resolution,
                        resolution_evidence_ids=args.evidence_id,
                        resolution_verification_ids=valid_verifications,
                        resolution_work_unit=args.work_unit,
                        verified_change=args.verified_change,
                    )
                    item["verification"] = args.verification

                state = mutate_state(
                    state_path,
                    actor,
                    "finding_resolved",
                    f"解決 {args.id}",
                    {
                        "finding_id": args.id,
                        "resolution": args.resolution,
                        "evidence_ids": args.evidence_id,
                        "verification_ids": args.verification_id,
                        "work_unit": args.work_unit,
                        "accepted_risk_decision": args.decision_id,
                    },
                    finding_resolve,
                    expected,
                )

        elif args.command == "trace":
            counts = (args.goals, args.requirements, args.tests, args.slices)
            if any(value < 0 for value in counts):
                raise StateError("trace 數量不可小於 0")
            fully_traced = parse_bool(args.fully_traced)
            if fully_traced and args.untraced_id:
                raise StateError("fully-traced=true 時不可同時有 --untraced-id")

            def trace_mutation(state: dict[str, Any]) -> None:
                state["trace_summary"] = {
                    "goal_count": args.goals,
                    "requirement_count": args.requirements,
                    "test_count": args.tests,
                    "slice_count": args.slices,
                    "fully_traced": fully_traced,
                    "untraced_ids": args.untraced_id,
                    "evidence": args.evidence,
                    "updated_at": now_iso(),
                }

            state = mutate_state(
                state_path,
                actor,
                "trace_summary_updated",
                args.evidence,
                {
                    "counts": counts,
                    "fully_traced": fully_traced,
                    "untraced_ids": args.untraced_id,
                },
                trace_mutation,
                expected,
            )

        elif args.command in {"reopen-scope", "revision"}:
            patch = parse_json_object(args.scope_patch, "--scope-patch")
            if not patch:
                raise StateError("reopen-scope 必須提供非空 --scope-patch，避免空修訂改變指紋")
            result_holder: dict[str, Any] = {}

            def reopen_mutation(state: dict[str, Any]) -> None:
                old_fingerprint = state["scope_fingerprint"]
                apply_scope_patch(state, patch)
                state["scope_revision"] += 1
                revision_id = f"SCOPE-{state['scope_revision']:03d}"
                # scope fingerprint 是全域契約；語意變更後不可由呼叫者漏列而保留舊 WU。
                all_work_units = [unit["work_unit_id"] for unit in state["work_units"]]
                affected = invalidate_units(state, all_work_units, revision_id)
                for finding in state["review_findings"]:
                    if finding.get("resolution_work_unit") not in affected:
                        continue
                    finding.update(
                        status="open",
                        resolution_evidence_ids=[],
                        resolution_verification_ids=[],
                        resolution_work_unit="",
                        verified_change="",
                        acceptance_decision_id="",
                        controls=[],
                        expires_at="",
                        resolved_at="",
                        resolution="",
                    )
                for evidence in state["evidence_records"]:
                    if evidence.get("status") == "active":
                        evidence["freshness"]["status"] = "revalidate"
                state["scope_revisions"].append(
                    {
                        "scope_revision": state["scope_revision"],
                        "revision_id": revision_id,
                        "at": now_iso(),
                        "reason": args.reason,
                        "scope_fingerprint": "",
                        "affected_work_units": affected,
                        "affected_decision_ids": list(dict.fromkeys(args.affected_decision)),
                    }
                )
                state["status"] = "active"
                if state["stage"] == "ready":
                    state["stage"] = "discovery"
                for gate in GATES:
                    state["stage_gate_status"][gate] = "pending"
                state["published_checksum"] = ""
                state["last_validation"] = {
                    "status": "not_run",
                    "at": "",
                    "release_attempt_id": "",
                    "spec_path": "",
                    "spec_checksum": "",
                    "snapshot_size_bytes": 0,
                    "staged_file_identity": "",
                    "release_directory_identity": "",
                    "validator": "validate_spec.py --strict-current",
                    "validated_snapshot_sha256": "",
                    "published_sha256": "",
                    "published_file_identity": "",
                    "published_at": "",
                    "errors": [],
                    "warnings": [],
                }
                state["next_action"] = (
                    f"重新規劃 {affected[0]} 的 scope revision {state['scope_revision']} 輸入"
                    if affected
                    else "依新 scope revision 更新未完成規格模型"
                )
                result_holder.update(
                    revision_id=revision_id,
                    old_fingerprint=old_fingerprint,
                    affected=affected,
                )

            state = mutate_state(
                state_path,
                actor,
                "scope_reopened",
                args.reason,
                {
                    "scope_patch": patch,
                    "affected_roots": args.affected_unit,
                    "affected_decision_ids": args.affected_decision,
                },
                reopen_mutation,
                expected,
                allow_ready=True,
            )
            if state["scope_fingerprint"] == result_holder["old_fingerprint"]:
                raise StateError("scope patch 未改變 fingerprint；請提供實際語意變更")

        elif args.command == "gate":
            def gate_mutation(state: dict[str, Any]) -> None:
                valid_ids = active_basis_ids(state)
                valid_ids.update(
                    unit["work_unit_id"]
                    for unit in state["work_units"]
                    if unit["status"] == "completed" and unit["verification"]["status"] == "passed"
                )
                valid_ids.update(
                    finding["finding_id"]
                    for finding in state["review_findings"]
                    if finding["status"] == "resolved" and finding["verification"]
                )
                valid_ids.update(
                    record["verification_id"]
                    for record in state["verification_records"]
                    if record["status"] == "passed"
                    and record["scope_revision"] == state["scope_revision"]
                    and record["scope_fingerprint"] == state["scope_fingerprint"]
                )
                invalid = [identifier for identifier in args.basis_id if identifier not in valid_ids]
                if invalid:
                    raise StateError(f"gate 引用無效 basis：{', '.join(invalid)}")
                if args.status == "passed":
                    supplied = set(args.basis_id)

                    def require_role(role: str, label: str) -> None:
                        candidates = [
                            unit
                            for unit in state["work_units"]
                            if unit["owner_role"] == role
                            and unit["status"] == "completed"
                            and unit["verification"]["status"] == "passed"
                        ]
                        selected = [unit for unit in candidates if unit["work_unit_id"] in supplied]
                        if not selected:
                            raise StateError(f"{args.id} passed 必須引用 {role} 的 {label} WU")
                        if not any(
                            set(unit["verification"]["verification_ids"]) & supplied
                            for unit in selected
                        ):
                            raise StateError(f"{args.id} passed 必須同時引用 {role} WU 的 passed VER")

                    if args.id == "G0" and not any(
                        value.startswith(("FACT-", "UDEC-")) for value in args.basis_id
                    ):
                        raise StateError("G0 passed 必須引用任務契約 FACT 或 UDEC")
                    if args.id == "G1":
                        if state["routing_flags"]["CURRENT_RESEARCH"]:
                            supplied_evidence = [
                                evidence
                                for evidence in state["evidence_records"]
                                if evidence["evidence_id"] in supplied
                                and evidence["status"] == "active"
                                and evidence["freshness"]["status"] == "current"
                            ]
                            if not supplied_evidence:
                                raise StateError("online G1 passed 必須引用 current EVD")
                            if not any(
                                evidence["authority"] in {"official_source", "primary_source"}
                                for evidence in supplied_evidence
                            ):
                                raise StateError("online G1 至少需要 official_source 或 primary_source EVD")
                            stale_today = [
                                evidence["evidence_id"]
                                for evidence in supplied_evidence
                                if evidence["checked_at"] != date.today().isoformat()
                            ]
                            if stale_today:
                                raise StateError(
                                    "online G1 必須在當日重驗 supplied EVD：" + ", ".join(stale_today)
                                )
                        elif state["project"]["research_acceptance_ref"] not in supplied:
                            raise StateError("offline G1 passed 必須引用 research_acceptance_ref UDEC")
                    if args.id == "G2":
                        if any(gap["status"] == "open" for gap in state["blocking_gaps"]):
                            raise StateError("G2 不可在 blocking gap 未歸零時通過")
                        if not all(state["scope_model"]["requirement_answer_flags"].values()):
                            raise StateError("G2 不可在需求回答未完成時通過")
                        trusted_user_decisions = [
                            decision
                            for decision in state["user_decisions"]
                            if decision["status"] == "accepted"
                            and decision["authority"] == "user"
                            and decision["recorded_by"] == "user"
                            and decision["source_ids"]
                            and all(
                                re.fullmatch(r"(?:USER|CONV)-[A-Za-z0-9._:-]+", source)
                                for source in decision["source_ids"]
                            )
                        ]
                        dimensions_without_user_authority = [
                            name
                            for name in REQUIREMENT_ANSWER_FLAGS
                            if not any(
                                f"{name}=true" in decision["relevant_dimensions"]
                                for decision in trusted_user_decisions
                            )
                        ]
                        if dimensions_without_user_authority:
                            raise StateError(
                                "G2 每個需求維度都必須由 USER-/CONV- provenance 的 accepted UDEC 支持："
                                + ", ".join(dimensions_without_user_authority)
                            )
                        require_role("ROLE-02", "任務架構與需求契約")
                    if args.id == "G3":
                        require_role("ROLE-06", "架構競案與選型")
                        supplied_adrs = {
                            value for value in args.basis_id if value.startswith("ADR-")
                        }
                        if not supplied_adrs:
                            raise StateError("G3 passed 必須引用 accepted ADR")
                        if state["routing_flags"]["CURRENT_RESEARCH"]:
                            supplied_selection_evidence = [
                                evidence
                                for evidence in state["evidence_records"]
                                if evidence["evidence_id"] in supplied
                                and evidence["status"] == "active"
                                and evidence["freshness"]["status"] == "current"
                                and (
                                    supplied_adrs
                                    & (
                                        set(evidence["affected_decision_ids"])
                                        | set(evidence["affected_ids"])
                                    )
                                )
                            ]
                            if not supplied_selection_evidence:
                                raise StateError(
                                    "online G3 passed 必須引用直接關聯 supplied ADR 的 current EVD"
                                )
                    if args.id == "G4":
                        require_role("ROLE-05", "領域研究與模型")
                        require_role("ROLE-10", "證據驗收與測試設計")
                        flags = state["routing_flags"]
                        if flags["NEEDS_SCHEDULE"] or flags["NEEDS_LOOP"]:
                            require_role("ROLE-03", "排程、路由與持續工程")
                        trace = state["trace_summary"]
                        if not trace["fully_traced"] or trace["untraced_ids"]:
                            raise StateError("G4 passed 前追溯必須完整")
                    if args.id == "G5":
                        require_role("ROLE-08", "獨立反方審查")
                        unresolved = [
                            item["finding_id"]
                            for item in state["review_findings"]
                            if item["status"] == "open"
                            and item["severity"] in {"medium", "high", "critical"}
                        ]
                        if unresolved:
                            raise StateError(
                                "G5 不可在 Medium/High/Critical finding 未處置時通過："
                                + ", ".join(unresolved)
                            )
                state["stage_gate_status"][args.id] = args.status

            state = mutate_state(
                state_path,
                actor,
                "gate_updated",
                f"{args.id}={args.status}",
                {
                    "gate": args.id,
                    "status": args.status,
                    "evidence": args.evidence,
                    "basis_ids": args.basis_id,
                },
                gate_mutation,
                expected,
            )

        elif args.command == "ready":
            current = load_state(state_path)
            project_root = Path(current["project"]["root"])
            spec_path, release_dir = validate_staged_release_paths(
                current, args.spec, args.release_dir
            )
            staged_snapshot = read_secure_snapshot(project_root, spec_path)
            digest = hashlib.sha256(staged_snapshot).hexdigest()
            release_attempt_id = f"REL-{current['revision'] + 1:06d}"
            staged_identity = path_identity(spec_path)
            release_identity = path_identity(release_dir)
            with private_ready_snapshot(project_root, staged_snapshot) as (
                private_spec,
                private_release,
            ):
                errors, warnings, report = check_ready_requirements(
                    current,
                    private_spec,
                    args.max_age_days,
                    args.fail_on_warning,
                    private_release,
                )
                if private_spec.read_bytes() != staged_snapshot:
                    errors.append("私有驗證 snapshot 在驗證期間改變，拒絕發布")
            validation = {
                "status": "failed" if errors else "passed",
                "at": now_iso(),
                "release_attempt_id": release_attempt_id,
                "spec_path": str(spec_path),
                "spec_checksum": digest,
                "snapshot_size_bytes": len(staged_snapshot),
                "staged_file_identity": staged_identity,
                "release_directory_identity": release_identity,
                "validator": (
                    "validate_spec.py --strict-current"
                    if current["routing_flags"]["CURRENT_RESEARCH"]
                    else "validate_spec.py --offline-accepted"
                ),
                "validated_snapshot_sha256": digest,
                "published_sha256": "",
                "published_file_identity": "",
                "published_at": "",
                "errors": errors,
                "warnings": warnings,
            }
            if errors:
                failed_state = mutate_state(
                    state_path,
                    actor,
                    "validation_failed",
                    "PROGRAM_SPEC.md 未通過發布閘門",
                    {"errors": errors, "warnings": warnings, "sha256": digest},
                    lambda state: (
                        state.__setitem__("last_validation", validation),
                        state.__setitem__("draft_checksum", digest),
                    ),
                    expected if expected is not None else current["revision"],
                )
                print(
                    json.dumps(
                        {
                            "ready": False,
                            "revision": failed_state["revision"],
                            "errors": errors,
                            "warnings": warnings,
                            "last_validation": failed_state["last_validation"],
                        },
                        ensure_ascii=False,
                        indent=2,
                    )
                )
                return 1

            release_payload = {
                "release_attempt_id": release_attempt_id,
                "sha256": digest,
                "snapshot_size_bytes": len(staged_snapshot),
                "staged_file_identity": staged_identity,
                "release_directory_identity": release_identity,
                "staged_path": str(spec_path),
                "published_path": str(resolve_output_path(current)),
                "validated_snapshot_sha256": digest,
                "published_sha256": "",
                "published_file_identity": "",
                "published_at": "",
                "validator_stats": (report or {}).get("stats", {}),
            }

            output_path = resolve_output_path(current)
            previous_holder: dict[str, Any] = {"output": None, "existed": False}

            def prepare_release_transaction(locked_state: dict[str, Any]) -> None:
                journal_path, state_backup_path, output_backup_path = release_transaction_paths(
                    project_root
                )
                # load_state 已處理既有 journal；無 journal 的孤兒 backup 可安全清除。
                if not os.path.lexists(journal_path):
                    for orphan in (state_backup_path, output_backup_path):
                        if not os.path.lexists(orphan):
                            continue
                        assert_secure_project_path(
                            project_root, orphan, "孤兒 release backup", require_exists=True
                        )
                        orphan_metadata = os.lstat(orphan)
                        if (
                            _is_link_or_reparse(orphan)
                            or not stat.S_ISREG(orphan_metadata.st_mode)
                            or orphan_metadata.st_nlink != 1
                        ):
                            raise StateError(f"孤兒 release backup 被替換或為 hardlink：{orphan}")
                        orphan.unlink()
                output_existed_now = os.path.lexists(output_path)
                previous_output_now = (
                    read_secure_snapshot(project_root, output_path, "前一公開輸出")
                    if output_existed_now
                    else None
                )
                previous_holder["existed"] = output_existed_now
                previous_holder["output"] = previous_output_now
                previous_state_now = read_secure_snapshot(
                    project_root,
                    state_path,
                    "前一狀態",
                    max_bytes=MAX_STATE_BYTES,
                )
                assert_secure_project_path(project_root, state_backup_path, "state backup 輸出")
                assert_secure_project_path(project_root, output_backup_path, "output backup 輸出")
                assert_secure_project_path(project_root, journal_path, "release journal 輸出")
                atomic_write_bytes(state_backup_path, previous_state_now)
                if previous_output_now is not None:
                    atomic_write_bytes(output_backup_path, previous_output_now)
                atomic_write_json(
                    journal_path,
                    {
                        "transaction_version": "1.1",
                        "state_path": str(state_path),
                        "previous_revision": locked_state["revision"],
                        "target_sha256": digest,
                        "output_existed": output_existed_now,
                        "previous_state_sha256": hashlib.sha256(previous_state_now).hexdigest(),
                        "previous_output_sha256": (
                            hashlib.sha256(previous_output_now).hexdigest()
                            if previous_output_now is not None
                            else ""
                        ),
                        "prepared_at": now_iso(),
                    },
                )

            def rollback_public_output() -> None:
                previous_output = previous_holder.get("output")
                if isinstance(previous_output, bytes):
                    assert_secure_project_path(
                        project_root, output_path, "rollback 發布輸出"
                    )
                    if os.path.lexists(output_path) and os.lstat(output_path).st_nlink != 1:
                        raise StateError("rollback 拒絕覆寫 hardlink 公開輸出")
                    atomic_write_bytes(output_path, previous_output)
                elif os.path.lexists(output_path):
                    assert_secure_project_path(
                        project_root, output_path, "rollback 發布輸出", require_exists=True
                    )
                    if _is_link_or_reparse(output_path):
                        raise StateError("rollback 拒絕刪除被替換成連結的公開輸出")
                    if os.lstat(output_path).st_nlink != 1:
                        raise StateError("rollback 拒絕刪除 hardlink 公開輸出")
                    output_path.unlink()

            def verify_public_commit() -> None:
                committed_snapshot = read_secure_snapshot(project_root, output_path)
                committed_digest = hashlib.sha256(committed_snapshot).hexdigest()
                committed_identity = path_identity(output_path)
                if committed_snapshot != staged_snapshot or committed_digest != digest:
                    raise StateError("state commit 後公開 PROGRAM_SPEC.md 與 validated snapshot 不一致")
                if committed_identity != validation["published_file_identity"]:
                    raise StateError("state commit 後公開 PROGRAM_SPEC.md identity 改變")
                cleanup_release_transaction(project_root)

            def ready_mutation(state: dict[str, Any]) -> None:
                mutation_output_path = resolve_output_path(state)
                assert_secure_project_path(
                    Path(state["project"]["root"]), mutation_output_path, "發布輸出"
                )
                atomic_write_bytes(mutation_output_path, staged_snapshot)
                assert_secure_project_path(
                    Path(state["project"]["root"]),
                    mutation_output_path,
                    "發布輸出",
                    require_exists=True,
                )
                published_snapshot = read_secure_snapshot(
                    Path(state["project"]["root"]), mutation_output_path
                )
                published_digest = hashlib.sha256(published_snapshot).hexdigest()
                if published_snapshot != staged_snapshot or published_digest != digest:
                    raise StateError("原子發布後讀回雜湊不一致")
                validation["published_sha256"] = published_digest
                validation["published_file_identity"] = path_identity(mutation_output_path)
                validation["published_at"] = now_iso()
                release_payload["published_sha256"] = published_digest
                release_payload["published_file_identity"] = validation["published_file_identity"]
                release_payload["published_at"] = validation["published_at"]
                state["stage"] = "ready"
                state["status"] = "ready"
                state["stage_gate_status"]["G6"] = "passed"
                state["next_action"] = "依唯一 PROGRAM_SPEC.md 開始實作"
                state["draft_checksum"] = digest
                state["published_checksum"] = digest
                state["last_validation"] = validation

            state = mutate_state(
                state_path,
                actor,
                "published",
                "單一 PROGRAM_SPEC.md 通過發布閘門並原子發布",
                release_payload,
                ready_mutation,
                expected if expected is not None else current["revision"],
                prepare=prepare_release_transaction,
                rollback=rollback_public_output,
                rollback_finalize=lambda: cleanup_release_transaction(project_root),
                post_commit=verify_public_commit,
            )
        else:  # pragma: no cover - argparse 已限制命令
            raise StateError(f"未知命令：{args.command}")

        print(json.dumps(compact_view(state), ensure_ascii=False, indent=2))
        return 0
    except (OSError, StateError) as exc:
        print(f"錯誤：{exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
