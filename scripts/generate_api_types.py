#!/usr/bin/env python3
"""Generate TypeScript declaration files (.d.ts) from the backend OpenAPI 3.1 snapshot.

Provides static TypeScript types for ``src/services/`` without introducing npm runtime/build
dependencies. Run whenever ``xgpu-backend/application_v2/openapi.json`` changes:

    python3 scripts/generate_api_types.py \
      --openapi ../xgpu-backend/application_v2/openapi.json \
      --output src/services/api.generated.d.ts
"""

from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys
from typing import Any

_IDENT_RE = re.compile(r"[^A-Za-z0-9_]")


def _safe_ident(name: str) -> str:
    cleaned = _IDENT_RE.sub("_", name)
    return f"_{cleaned}" if cleaned and cleaned[0].isdigit() else (cleaned or "UnknownSchema")


def _prop_key(name: str) -> str:
    if re.match(r"^[A-Za-z_$][A-Za-z0-9_$]*$", name):
        return name
    return json.dumps(name)


def schema_to_ts(schema: Any) -> str:
    if not isinstance(schema, dict):
        return "unknown"
    if "$ref" in schema:
        ref = str(schema["$ref"])
        return _safe_ident(ref.rsplit("/", 1)[-1])
    if "enum" in schema and isinstance(schema["enum"], list) and schema["enum"]:
        return " | ".join(json.dumps(v) for v in schema["enum"])
    if "anyOf" in schema and isinstance(schema["anyOf"], list):
        parts = list(dict.fromkeys(schema_to_ts(sub) for sub in schema["anyOf"]))
        return " | ".join(parts) if parts else "unknown"
    if "oneOf" in schema and isinstance(schema["oneOf"], list):
        parts = list(dict.fromkeys(schema_to_ts(sub) for sub in schema["oneOf"]))
        return " | ".join(parts) if parts else "unknown"
    stype = schema.get("type")
    if isinstance(stype, list):
        return " | ".join(dict.fromkeys(schema_to_ts({**schema, "type": t}) for t in stype))
    if stype == "null":
        return "null"
    if stype == "string":
        return "string"
    if stype in ("integer", "number"):
        return "number"
    if stype == "boolean":
        return "boolean"
    if stype == "array":
        inner = schema_to_ts(schema.get("items"))
        return f"({inner})[]" if " | " in inner else f"{inner}[]"
    if stype == "object" or "properties" in schema:
        props = schema.get("properties") or {}
        if not props:
            addl = schema.get("additionalProperties")
            if isinstance(addl, dict):
                return f"Record<string, {schema_to_ts(addl)}>"
            return "Record<string, unknown>"
        required = set(schema.get("required") or [])
        fields = [
            f"{_prop_key(k)}{'' if k in required else '?'}: {schema_to_ts(v)}"
            for k, v in sorted(props.items())
        ]
        return "{ " + "; ".join(fields) + " }"
    return "unknown"


def render_dts(spec: dict[str, Any]) -> str:
    lines = [
        "/* eslint-disable */",
        "// Auto-generated from xgpu-backend/application_v2/openapi.json by scripts/generate_api_types.py.",
        "// Do not edit by hand; regenerate when backend OpenAPI schemas change.",
        "",
    ]
    schemas = (spec.get("components") or {}).get("schemas") or {}
    for name in sorted(schemas):
        schema = schemas[name]
        ident = _safe_ident(name)
        if isinstance(schema, dict) and (schema.get("type") == "object" or "properties" in schema) and not schema.get("enum"):
            props = schema.get("properties") or {}
            required = set(schema.get("required") or [])
            lines.append(f"export interface {ident} {{")
            for prop_name in sorted(props):
                opt = "" if prop_name in required else "?"
                lines.append(f"  {_prop_key(prop_name)}{opt}: {schema_to_ts(props[prop_name])};")
            lines.append("}")
        else:
            lines.append(f"export type {ident} = {schema_to_ts(schema)};")
        lines.append("")

    paths = spec.get("paths") or {}
    lines.append("export type ApiPath =")
    if paths:
        for idx, path in enumerate(sorted(paths)):
            suffix = ";" if idx == len(paths) - 1 else ""
            lines.append(f"  | {json.dumps(path)}{suffix}")
    else:
        lines.append("  never;")
    lines.append("")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Generate TypeScript types from OpenAPI 3.1 JSON")
    parser.add_argument("--openapi", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args(argv)

    spec = json.loads(pathlib.Path(args.openapi).read_text(encoding="utf-8"))
    dts = render_dts(spec)
    out = pathlib.Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(dts, encoding="utf-8")
    print(f"Generated {out} ({len((spec.get('components') or {}).get('schemas') or {})} schemas, {len(spec.get('paths') or {})} paths)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
