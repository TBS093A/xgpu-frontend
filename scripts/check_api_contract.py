#!/usr/bin/env python3
"""Check the frontend's API calls against the backend's committed OpenAPI document.

    python3 scripts/check_api_contract.py --openapi openapi.json [--src src] [--json out.json]

The backend commits `application_v2/openapi.json` and keeps it equal to the app in its tests.
This script reads every `client.<verb>(...)` and `postOnce(...)` call under `src/` and resolves
its path. It expands string literals, template literals, path helpers defined in the same file
(`const projectPath = (id) => `/projects/${id}``) and `<resource>.itemPath(id)` of a
`createResource('/base')`. It then looks each (METHOD, path) up in the OpenAPI paths.

- A call whose path resolves but has no matching operation is an ERROR (exit 1), unless it is
  listed with a reason in `api-contract-exceptions.json`.
- A call whose path cannot be resolved statically (a function parameter, say) is reported as
  unchecked. These are expected in the generic helpers of `services/resource.js`.
- A `createResource('/base')` needs `GET /base`. Its other generic CRUD verbs (POST, GET/PUT/DELETE
  on `/base/{id}`) are only reported when the backend lacks them, because the UI calls those
  through generic hooks that cannot be traced statically.

A `${...}` segment matches any segment of the OpenAPI path (a parameter or a fixed name). A fixed
segment of the call matches the same fixed segment or a parameter.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

HTTP_VERBS = ("get", "post", "put", "patch", "delete")
# The methods createResource() returns, and the operation each one calls.
CRUD = {
    "list": ("GET", ""),
    "create": ("POST", ""),
    "get": ("GET", "/{}"),
    "update": ("PUT", "/{}"),
    "remove": ("DELETE", "/{}"),
}

CALL_RE = re.compile(r"\bclient\s*\.\s*(get|post|put|patch|delete)\s*\(")
POST_ONCE_RE = re.compile(r"\bpostOnce\s*\(")
RESOURCE_RE = re.compile(r"\bcreate(?:List)?Resource\s*\(\s*(['\"`])([^'\"`]+)\1")
# What a createResource(...) result is assigned to: `const name =` or `const { a, ...name } =`.
ASSIGN_RE = re.compile(r"\b(?:const|let)\s+(\w+|\{[^{}]*\})\s*=\s*$")
HELPER_RE = re.compile(
    r"\bconst\s+(\w+)\s*=\s*\([^)]*\)\s*=>\s*(`(?:[^`\\]|\\.)*`|'[^']*'|\"[^\"]*\")", re.S
)
STRING_CONST_RE = re.compile(r"\bconst\s+(\w+)\s*=\s*('[^']*'|\"[^\"]*\")\s*;")
BLOCK_COMMENT_RE = re.compile(r"/\*.*?\*/", re.S)
LINE_COMMENT_RE = re.compile(r"^\s*//.*$", re.M)


@dataclass
class Call:
    file: str
    line: int
    method: str
    expr: str
    path: str | None = None  # normalized, `{}` for dynamic segments; None when unresolved
    matched: str | None = None


@dataclass
class Report:
    checked: list[Call] = field(default_factory=list)
    errors: list[Call] = field(default_factory=list)
    unresolved: list[Call] = field(default_factory=list)
    excepted: list[Call] = field(default_factory=list)
    resource_errors: list[str] = field(default_factory=list)
    resource_info: list[str] = field(default_factory=list)
    used_exceptions: set[str] = field(default_factory=set)


def strip_comments(text: str) -> str:
    # Keep line numbers: replace comments with the same number of newlines.
    text = BLOCK_COMMENT_RE.sub(lambda m: "\n" * m.group(0).count("\n"), text)
    return LINE_COMMENT_RE.sub("", text)


def first_argument(text: str, start: int) -> str:
    """The source of the first argument of a call whose `(` ends at `start`."""
    depth, i, quote = 0, start, None
    while i < len(text):
        ch = text[i]
        if quote:
            if ch == "\\":
                i += 2
                continue
            if ch == quote:
                quote = None
            elif quote == "`" and ch == "$" and text[i + 1 : i + 2] == "{":
                # Template interpolation: skip to its closing brace.
                j, inner = i + 2, 1
                while j < len(text) and inner:
                    inner += {"{": 1, "}": -1}.get(text[j], 0)
                    j += 1
                i = j
                continue
        elif ch in "'\"`":
            quote = ch
        elif ch in "([{":
            depth += 1
        elif ch in ")]}":
            if depth == 0:
                break
            depth -= 1
        elif ch == "," and depth == 0:
            break
        i += 1
    return text[start:i].strip()


def normalize(path: str) -> str:
    path = path.split("?", 1)[0]
    path = re.sub(r"\{[^}]*\}", "{}", path)
    path = re.sub(r"/+", "/", path)
    return path[:-1] if len(path) > 1 and path.endswith("/") else path


class Resolver:
    """Resolves path expressions of one file to normalized paths."""

    def __init__(self, text: str):
        # name -> base path, for `<name>.itemPath(id)`; plus every resource with the CRUD methods
        # it keeps (a destructured `const { create, ...rest } =` drops `create`).
        self.resources: dict[str, str] = {}
        self.declared: list[tuple[str, str, list[str]]] = []
        for m in RESOURCE_RE.finditer(text):
            base = normalize(m.group(2))
            name, kept = "(inline)", list(CRUD)
            a = ASSIGN_RE.search(text[max(0, m.start() - 200) : m.start()])
            if a and a.group(1).startswith("{"):
                parts = [p.strip() for p in a.group(1)[1:-1].split(",") if p.strip()]
                rest = [p[3:] for p in parts if p.startswith("...")]
                name = rest[0] if rest else "(destructured)"
                kept = [verb for verb in CRUD if verb not in parts]
            elif a:
                name = a.group(1)
            if name.isidentifier():
                self.resources[name] = base
            self.declared.append((name, base, kept))
        self.helpers = {m.group(1): m.group(2) for m in HELPER_RE.finditer(text)}
        self.constants = {m.group(1): m.group(2)[1:-1] for m in STRING_CONST_RE.finditer(text)}

    def resolve(self, expr: str, depth: int = 0) -> str | None:
        expr = expr.strip()
        if depth > 5 or not expr:
            return None
        if expr[0] in "'\"" and expr[-1] == expr[0]:
            return normalize(expr[1:-1])
        if expr[0] == "`" and expr[-1] == "`":
            return self._template(expr[1:-1], depth)
        if expr in self.constants:
            return normalize(self.constants[expr])
        m = re.fullmatch(r"(\w+)\.itemPath\s*\(.*\)", expr, re.S)
        if m and m.group(1) in self.resources:
            return self.resources[m.group(1)] + "/{}"
        m = re.fullmatch(r"(\w+)\.path", expr)
        if m and m.group(1) in self.resources:
            return self.resources[m.group(1)]
        m = re.fullmatch(r"(\w+)\s*\(.*\)", expr, re.S)
        if m and m.group(1) in self.helpers:
            return self.resolve(self.helpers[m.group(1)], depth + 1)
        return None

    def _template(self, body: str, depth: int) -> str | None:
        out, i = [], 0
        while i < len(body):
            if body.startswith("${", i):
                j, inner = i + 2, 1
                while j < len(body) and inner:
                    inner += {"{": 1, "}": -1}.get(body[j], 0)
                    j += 1
                inner_expr = body[i + 2 : j - 1]
                resolved = self.resolve(inner_expr, depth + 1)
                # At the start, an unresolved expression is a base we cannot know.
                if resolved is None and not out:
                    return None
                out.append(resolved if resolved is not None and resolved.startswith("/") else "{}")
                i = j
            else:
                out.append(body[i])
                i += 1
        path = "".join(out)
        return normalize(path) if path.startswith("/") else None


class Contract:
    def __init__(self, openapi: dict):
        self.operations: dict[str, set[str]] = {}
        for raw, item in openapi.get("paths", {}).items():
            methods = {m.upper() for m in item if m in HTTP_VERBS}
            self.operations[normalize(raw)] = methods

    def match(self, method: str, path: str) -> str | None:
        """The OpenAPI path that serves (method, path), preferring the most literal one."""
        segs = path.strip("/").split("/")
        best, best_score = None, -1
        for candidate, methods in self.operations.items():
            if method not in methods:
                continue
            csegs = candidate.strip("/").split("/")
            if len(csegs) != len(segs):
                continue
            score = 0
            for call_seg, api_seg in zip(segs, csegs):
                if call_seg == api_seg:
                    score += 2
                elif call_seg == "{}" or api_seg == "{}":
                    score += 1 if api_seg == "{}" else 0
                else:
                    break
            else:
                if score > best_score:
                    best, best_score = candidate, score
        return best


def scan(src: Path, contract: Contract, exceptions: dict[str, str]) -> Report:
    report = Report()
    for file in sorted(p for p in src.rglob("*") if p.suffix in (".js", ".jsx", ".ts", ".tsx")):
        if "node_modules" in file.parts:
            continue
        text = strip_comments(file.read_text(encoding="utf-8", errors="replace"))
        rel = file.relative_to(src.parent).as_posix()
        resolver = Resolver(text)
        found: list[tuple[int, str, str]] = []
        for m in CALL_RE.finditer(text):
            found.append((m.start(), m.group(1).upper(), first_argument(text, m.end())))
        for m in POST_ONCE_RE.finditer(text):
            # Skip the definition `export const postOnce = (path, ...) =>`.
            if re.search(r"(const|function)\s+$", text[max(0, m.start() - 20) : m.start()]):
                continue
            found.append((m.start(), "POST", first_argument(text, m.end())))
        for pos, method, expr in sorted(found):
            call = Call(rel, text.count("\n", 0, pos) + 1, method, expr, resolver.resolve(expr))
            if call.path is None:
                report.unresolved.append(call)
                continue
            report.checked.append(call)
            call.matched = contract.match(method, call.path)
            if call.matched is None:
                key = f"{method} {call.path}"
                if key in exceptions:
                    report.excepted.append(call)
                    report.used_exceptions.add(key)
                else:
                    report.errors.append(call)

        for name, base, kept in resolver.declared:
            where = f"{rel}: createResource('{base}') as `{name}`"
            if contract.match("GET", base) is None:
                if f"GET {base}" in exceptions:
                    report.used_exceptions.add(f"GET {base}")
                else:
                    report.resource_errors.append(f"{where}: the backend has no GET {base}")
            ops = [CRUD[verb] for verb in kept if verb != "list"]
            missing = [f"{m} {base}{s}" for m, s in ops if contract.match(m, base + s) is None]
            if missing:
                report.resource_info.append(f"{where}: no backend route for {', '.join(missing)}")
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--openapi", required=True, type=Path)
    parser.add_argument("--src", default=Path("src"), type=Path)
    parser.add_argument("--exceptions", default=Path("api-contract-exceptions.json"), type=Path)
    parser.add_argument("--json", type=Path, help="write the report here as JSON")
    args = parser.parse_args()

    contract = Contract(json.loads(args.openapi.read_text(encoding="utf-8")))
    exceptions = (
        json.loads(args.exceptions.read_text(encoding="utf-8")) if args.exceptions.exists() else {}
    )
    report = scan(args.src, contract, exceptions)

    def fmt(c: Call) -> str:
        return f"  {c.file}:{c.line}  {c.method} {c.path or c.expr}"

    print(
        f"API contract: {len(report.checked)} calls checked against {len(contract.operations)} "
        f"backend paths, {len(report.unresolved)} not resolvable statically."
    )
    if report.errors or report.resource_errors:
        print("\nERROR: calls with no matching backend operation:")
        for c in report.errors:
            print(fmt(c))
        for line in report.resource_errors:
            print(f"  {line}")
    if report.excepted:
        print("\nAllowed by api-contract-exceptions.json:")
        for c in report.excepted:
            print(f"{fmt(c)}  ({exceptions[f'{c.method} {c.path}']})")
    if report.resource_info:
        print("\nGeneric CRUD verbs without a backend route (fine unless the UI uses them):")
        for line in report.resource_info:
            print(f"  {line}")
    if report.unresolved:
        print("\nNot resolvable statically (not checked):")
        for c in report.unresolved:
            print(fmt(c))

    stale = sorted(set(exceptions) - report.used_exceptions)
    if stale:
        print("\nERROR: exceptions that no longer match any call (remove them):")
        for key in stale:
            print(f"  {key}")

    if args.json:
        args.json.write_text(
            json.dumps(
                {
                    "checked": len(report.checked),
                    "errors": [fmt(c).strip() for c in report.errors] + report.resource_errors,
                    "unresolved": len(report.unresolved),
                    "stale_exceptions": stale,
                },
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )
    return 1 if report.errors or report.resource_errors or stale else 0


if __name__ == "__main__":
    sys.exit(main())
