#!/usr/bin/env python3
"""依工作階段與路由條件查詢內建知識，並在讀取前驗證完整性。"""

from __future__ import annotations

import argparse
import hashlib
import json
import sqlite3
import sys
from pathlib import Path
from typing import Any, Iterable


def configure_stdio() -> None:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")


configure_stdio()

SCRIPT_DIR = Path(__file__).resolve().parent
SKILL_ROOT = SCRIPT_DIR.parent
DEFAULT_DB = SKILL_ROOT / "assets" / "knowledge.db"
DEFAULT_MANIFEST = SKILL_ROOT / "assets" / "knowledge-manifest.json"
SUPPORTED_SCHEMA_MAJOR = 1
ROUTING_FLAGS = (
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
)
TYPE_TO_TABLE = {
    "knowledge": "knowledge_item",
    "question": "discovery_question",
    "role": "role_definition",
    "section": "output_section",
    "gate": "quality_gate",
    "source": "research_source",
    "trace": "trace_rule",
    "ui": "ui_rule",
    "relation": "item_relation",
}
TYPE_CHOICES = tuple(TYPE_TO_TABLE)
REQUIRED_TABLES = {"metadata", *TYPE_TO_TABLE.values()}
JSON_SUFFIX = "_json"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def open_readonly(path: Path) -> sqlite3.Connection:
    if not path.is_file():
        raise RuntimeError(f"找不到知識庫：{path}；請先執行 build_knowledge_db.py")
    connection = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA query_only = ON")
    return connection


def load_manifest(path: Path) -> dict[str, Any]:
    if not path.is_file():
        raise RuntimeError(f"找不到知識庫 manifest：{path}")
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"manifest 不是合法 JSON：{exc}") from exc
    if not isinstance(value, dict):
        raise RuntimeError("manifest 根節點必須是 object")
    return value


def verify_store(db_path: Path, manifest_path: Path) -> dict[str, Any]:
    manifest = load_manifest(manifest_path)
    actual_hash = sha256_file(db_path) if db_path.is_file() else ""
    errors: list[str] = []
    if manifest.get("database_file") != db_path.name:
        errors.append("manifest database_file 與資料庫檔名不符")
    if manifest.get("database_sha256") != actual_hash:
        errors.append("knowledge.db SHA-256 與 manifest 不符")
    connection = open_readonly(db_path)
    try:
        integrity = connection.execute("PRAGMA integrity_check").fetchone()[0]
        if integrity != "ok":
            errors.append(f"integrity_check={integrity}")
        tables = {
            row[0]
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
            )
        }
        missing = sorted(REQUIRED_TABLES - tables)
        if missing:
            errors.append(f"缺少資料表：{', '.join(missing)}")
        metadata = dict(connection.execute("SELECT key, value FROM metadata")) if "metadata" in tables else {}
        schema_version = metadata.get("schema_version", "")
        try:
            schema_major = int(schema_version.split(".", 1)[0])
        except (ValueError, IndexError):
            schema_major = -1
        if schema_major != SUPPORTED_SCHEMA_MAJOR:
            errors.append(
                f"reader 只支援 schema major {SUPPORTED_SCHEMA_MAJOR}，資料庫是 {schema_version or '未知'}"
            )
        if manifest.get("schema_version") != schema_version:
            errors.append("manifest 與 metadata 的 schema_version 不符")
        if manifest.get("knowledge_version") != metadata.get("knowledge_version"):
            errors.append("manifest 與 metadata 的 knowledge_version 不符")
        if manifest.get("source_digest") != metadata.get("source_digest"):
            errors.append("manifest 與 metadata 的 source_digest 不符")
        actual_counts = {
            table: int(connection.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0])
            for table in REQUIRED_TABLES if table in tables
        }
        if manifest.get("row_counts") != actual_counts:
            errors.append("manifest row_counts 與資料庫不符")
    finally:
        connection.close()
    return {
        "valid": not errors,
        "errors": errors,
        "schema_version": metadata.get("schema_version"),
        "knowledge_version": metadata.get("knowledge_version"),
        "source_digest": metadata.get("source_digest"),
        "database_sha256": actual_hash,
        "row_counts": actual_counts,
    }


def parse_json_columns(row: sqlite3.Row) -> dict[str, Any]:
    item: dict[str, Any] = {}
    for key in row.keys():
        value = row[key]
        if key.endswith(JSON_SUFFIX):
            try:
                item[key[:-5]] = json.loads(value)
            except (TypeError, json.JSONDecodeError) as exc:
                raise RuntimeError(f"{key} 含無效 JSON") from exc
        else:
            item[key] = value
    return item


def normalize_row(kind: str, raw: dict[str, Any]) -> dict[str, Any]:
    item: dict[str, Any] = {"type": kind, **raw}
    if kind == "knowledge":
        item["body"] = raw["guidance"]
    elif kind == "question":
        item.update(title=raw["question"], body=raw["why_now"], domain=raw["dimension"], phase="discovery")
    elif kind == "role":
        item.update(title=raw["name"], body=raw["purpose"], phase="collaboration")
    elif kind == "section":
        item.update(title=f"{raw['section_order']}. {raw['title']}", body=raw["purpose"], phase="modeling")
    elif kind == "gate":
        item.update(title=raw["name"], body=raw["condition"])
    elif kind == "source":
        item.update(body=raw["claim_scope"], phase="research")
    elif kind == "trace":
        item.update(title=f"{raw['from_type']} → {raw['to_type']}", body=raw["rationale"], phase="validation")
    elif kind == "ui":
        item.update(title=raw["category"], body=raw["guidance"], domain="ui", phase="modeling")
    elif kind == "relation":
        identifier = f"{raw['from_id']}->{raw['to_id']}:{raw['relation_type']}"
        item.update(id=identifier, title=f"{raw['from_id']} → {raw['to_id']}", body=raw["relation_type"], phase="modeling", priority=0, flags=[])
    item.setdefault("flags", [])
    item.setdefault("tags", [])
    item.setdefault("priority", 0)
    item.setdefault("applies_when", "always")
    return item


def fetch_rows(connection: sqlite3.Connection, selected_types: Iterable[str]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for kind in selected_types:
        table = TYPE_TO_TABLE[kind]
        order = "sort_order, from_id, to_id" if kind == "relation" else "priority DESC, id"
        if kind == "section":
            order = "section_order"
        for raw in connection.execute(f'SELECT * FROM "{table}" ORDER BY {order}'):
            rows.append(normalize_row(kind, parse_json_columns(raw)))
    return rows


def searchable_text(row: dict[str, Any]) -> str:
    values: list[str] = []
    for value in row.values():
        if value is None:
            continue
        if isinstance(value, list):
            values.extend(str(item) for item in value)
        elif isinstance(value, (str, int, float, bool)):
            values.append(str(value))
    return "\n".join(values).casefold()


def normalized_flags(values: Iterable[str]) -> set[str]:
    return {value.strip().upper().replace("-", "_") for value in values if value.strip()}


def filter_rows(
    rows: list[dict[str, Any]],
    *,
    domain: str | None,
    phase: str | None,
    platform: str | None,
    dimension: str | None,
    search: str | None,
    tags: set[str],
    active_flags: set[str],
    limit: int,
) -> list[dict[str, Any]]:
    terms = [term.casefold() for term in (search or "").split() if term]
    candidates: list[tuple[int, dict[str, Any]]] = []
    for row in rows:
        row_domain = str(row.get("domain", ""))
        if domain and row_domain.casefold() != domain.casefold():
            continue
        if phase and str(row.get("phase", "")).casefold() != phase.casefold():
            continue
        if platform:
            row_platform = str(row.get("platform", ""))
            if row_platform and row_platform not in {"any", "multi", platform}:
                continue
        if dimension and str(row.get("dimension", "")).casefold() != dimension.casefold():
            continue
        row_flags = normalized_flags(str(value) for value in row.get("flags", []))
        if active_flags and row_flags and not row_flags.issubset(active_flags):
            continue
        row_tags = {str(value).casefold() for value in row.get("tags", [])}
        if tags and not tags.issubset(row_tags):
            continue
        haystack = searchable_text(row)
        if terms and not all(term in haystack for term in terms):
            continue
        specificity = len(row_flags)
        specificity += 2 if domain and row_domain else 0
        specificity += 2 if phase and row.get("phase") else 0
        candidates.append((specificity, row))
    candidates.sort(key=lambda pair: (-pair[0], -int(pair[1].get("priority", 0)), str(pair[1]["id"])))
    return [row for _, row in candidates[:limit]]


def available_domains(connection: sqlite3.Connection) -> list[dict[str, Any]]:
    counts: dict[str, int] = {}
    queries = (
        "SELECT domain FROM knowledge_item",
        "SELECT dimension FROM discovery_question",
        "SELECT domain FROM research_source",
    )
    for query in queries:
        for row in connection.execute(query):
            counts[row[0]] = counts.get(row[0], 0) + 1
    counts["ui"] = counts.get("ui", 0) + int(connection.execute("SELECT COUNT(*) FROM ui_rule").fetchone()[0])
    return [{"domain": domain, "item_count": counts[domain]} for domain in sorted(counts)]


def public_row(row: dict[str, Any]) -> dict[str, Any]:
    hidden = {"guidance", "question", "why_now", "name", "purpose", "condition", "claim_scope", "rationale"}
    return {key: value for key, value in row.items() if key not in hidden and value is not None}


def markdown_rows(rows: list[dict[str, Any]], version: str, filters: dict[str, Any], domains: list[dict[str, Any]]) -> str:
    lines = [
        "# 知識庫查詢結果",
        "",
        f"- 知識版本：{version or '未知'}",
        f"- 結果筆數：{len(rows)}",
        "- 搜尋模式：Unicode casefold 後的 AND 子字串比對",
        "- 來源規則：外部入口只提供查證方向；本次技術、版本、標準與法規主張仍須重新查證。",
    ]
    if not rows:
        lines.extend(
            [
                "",
                "沒有符合條件的項目；系統未放寬任何 filter。",
                "",
                f"- 實際條件：{json.dumps(filters, ensure_ascii=False, sort_keys=True)}",
                f"- 可用領域：{'、'.join(item['domain'] for item in domains)}",
            ]
        )
        return "\n".join(lines) + "\n"
    for row in rows:
        lines.extend(["", f"## {row['id']}｜{row['title']}", "", f"- 類型：{row['type']}"])
        for key, label in (("domain", "領域"), ("phase", "階段"), ("platform", "平台"), ("applies_when", "適用條件")):
            if row.get(key):
                lines.append(f"- {label}：{row[key]}")
        if row.get("flags"):
            lines.append(f"- 路由旗標：{'、'.join(row['flags'])}")
        lines.extend(["", str(row.get("body", ""))])
        details = public_row(row)
        excluded = {"type", "id", "title", "body", "domain", "phase", "platform", "applies_when", "priority", "flags", "tags"}
        for key in sorted(set(details) - excluded):
            value = details[key]
            rendered = "、".join(str(item) for item in value) if isinstance(value, list) else str(value)
            lines.append(f"- {key}：{rendered}")
    return "\n".join(lines) + "\n"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="查詢完整程式規格知識庫")
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--manifest", type=Path, help="預設使用資料庫同目錄的 knowledge-manifest.json")
    parser.add_argument("--domain", help="只保留指定領域")
    parser.add_argument("--phase", help="只保留指定工作階段")
    parser.add_argument("--platform", choices=["web", "mobile", "desktop", "multi"], help="UI 平台")
    parser.add_argument("--dimension", help="只保留指定訪談維度")
    parser.add_argument("--type", action="append", choices=TYPE_CHOICES, help="可重複指定資料類型")
    parser.add_argument("--search", help="以空白分隔的 AND 關鍵字")
    parser.add_argument("--tag", action="append", default=[], help="必須同時具有的 tag，可重複")
    parser.add_argument("--condition", action="append", choices=ROUTING_FLAGS, default=[], help="目前為真的路由旗標，可重複")
    parser.add_argument("--limit", type=int, default=40)
    parser.add_argument("--format", choices=["markdown", "json"], default="markdown")
    parser.add_argument("--list-domains", action="store_true")
    parser.add_argument("--check", action="store_true", help="驗證資料庫與 manifest 後退出")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.limit < 1 or args.limit > 500:
        print("錯誤：--limit 必須介於 1 與 500", file=sys.stderr)
        return 2
    db_path = args.db.resolve()
    manifest_path = args.manifest.resolve() if args.manifest else db_path.with_name(DEFAULT_MANIFEST.name)
    try:
        report = verify_store(db_path, manifest_path)
        if args.check:
            print(json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True))
            return 0 if report["valid"] else 1
        if not report["valid"]:
            raise RuntimeError("；".join(report["errors"]))
        connection = open_readonly(db_path)
        try:
            domains = available_domains(connection)
            if args.list_domains:
                if args.format == "json":
                    print(json.dumps({"domains": domains}, ensure_ascii=False, indent=2, sort_keys=True))
                else:
                    print("# 可用領域\n")
                    for item in domains:
                        print(f"- {item['domain']}：{item['item_count']} 筆")
                return 0
            selected = tuple(args.type or TYPE_CHOICES)
            rows = fetch_rows(connection, selected)
        finally:
            connection.close()
        filters = {
            "types": list(selected),
            "domain": args.domain,
            "phase": args.phase,
            "platform": args.platform,
            "dimension": args.dimension,
            "search": args.search,
            "tags": args.tag,
            "conditions": args.condition,
            "limit": args.limit,
        }
        filtered = filter_rows(
            rows,
            domain=args.domain,
            phase=args.phase,
            platform=args.platform,
            dimension=args.dimension,
            search=args.search,
            tags={tag.casefold() for tag in args.tag},
            active_flags=normalized_flags(args.condition),
            limit=args.limit,
        )
        if args.format == "json":
            print(
                json.dumps(
                    {
                        "knowledge_version": report["knowledge_version"],
                        "runtime_revalidation_required": True,
                        "search_mode": "unicode-casefold-substring-and",
                        "filters": filters,
                        "count": len(filtered),
                        "available_domains": domains if not filtered else [],
                        "results": [public_row(row) for row in filtered],
                    },
                    ensure_ascii=False,
                    indent=2,
                    sort_keys=True,
                )
            )
        else:
            print(markdown_rows(filtered, str(report["knowledge_version"]), filters, domains), end="")
        return 0
    except (OSError, RuntimeError, sqlite3.Error, ValueError) as exc:
        print(f"錯誤：{exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
