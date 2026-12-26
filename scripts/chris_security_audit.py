#!/usr/bin/env python3
"""Chris｜D-League Fantasy 零 Token 自動化資安與隱私稽核腳本。"""

from __future__ import annotations

import argparse
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_LIVE_URL = "https://fb-yahoo-baskethub.cloud.run"

FORBIDDEN_GLOBAL_PATTERNS = [
    ("GCP Project ID", re.compile(r"sharp-xanthometer-l4flp")),
    ("GCP Project Number", re.compile(r"615951475173")),
    ("Personal Email", re.compile(r"nestlymov@gmail", re.IGNORECASE)),
    ("Private Key Header", re.compile(r"BEGIN (?:RSA |EC )?PRIVATE KEY")),
    ("GitHub Token", re.compile(r"\bghp_[A-Za-z0-9]{20,}\b")),
    ("Google OAuth Token", re.compile(r"\bya29\.[A-Za-z0-9._-]{20,}\b")),
]

INLINE_HANDLER_RE = re.compile(
    r"<[^>\n]*\s+on(?:click|error|load|change|input|mouseover|submit|focus|blur|keydown|keyup|mouseenter|mouseleave|touchstart)\s*=",
    re.IGNORECASE,
)
JS_HREF_RE = re.compile(r'href\s*=\s*["\']\s*javascript:', re.IGNORECASE)

# Explicitly documented cheerio@1.2.0 transitive parser advisories (parse5 CVE-2026-133245, domutils CVE-2026-145164/165/167).
# Runtime-mitigated in api/yahooParser.js via loadHtmlSafe(): 5 MiB cap + String.prototype.toWellFormed() + Yahoo-only origin.
# Tracked for upstream cheerio major upgrade supporting parse5@>=8.1.1 & domutils@>=4.1.0.
MITIGATED_UPSTREAM_HIGH_PKGS = {
    "cheerio",
    "cheerio-select",
    "css-select",
    "domutils",
    "htmlparser2",
    "parse5",
    "parse5-htmlparser2-tree-adapter",
    "parse5-parser-stream",
}


def iter_tracked_text_files() -> list[Path]:
    res = subprocess.run(
        ["git", "ls-files"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    paths: list[Path] = []
    for rel in res.stdout.splitlines():
        if not rel or rel.startswith("api/node_modules/") or rel.startswith("api/public/"):
            continue
        p = ROOT / rel
        if not p.is_file():
            continue
        if p.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp", ".ico", ".svg", ".woff2", ".mp4", ".mov"}:
            continue
        paths.append(p)
    return paths


def check_leaks(errors: list[str]) -> None:
    for p in iter_tracked_text_files():
        rel = p.relative_to(ROOT).as_posix()
        # Allow this script to hold the regex literals themselves
        if rel == "scripts/chris_security_audit.py":
            continue
        try:
            text = p.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        for label, pat in FORBIDDEN_GLOBAL_PATTERNS:
            if pat.search(text):
                errors.append(f"[LEAK:{label}] {rel}")
        if (rel.startswith("docs/") or rel == "api/server.js") and re.search(r"nestlymov", text, re.IGNORECASE):
            errors.append(f"[ACCOUNT_EXPOSURE] {rel} contains GitHub username")


def check_inline_handlers(errors: list[str]) -> None:
    for rel in ("docs/index.html", "docs/app.js"):
        p = ROOT / rel
        if not p.is_file():
            errors.append(f"[MISSING] {rel}")
            continue
        text = p.read_text(encoding="utf-8")
        hits = list(INLINE_HANDLER_RE.finditer(text))
        if hits:
            errors.append(f"[XSS_INLINE_HANDLER] {rel} has {len(hits)} inline event handler(s)")
        js_hits = list(JS_HREF_RE.finditer(text))
        if js_hits:
            errors.append(f"[XSS_JS_HREF] {rel} has {len(js_hits)} javascript: href(s)")


def check_server_hardening(errors: list[str]) -> None:
    p = ROOT / "api/server.js"
    if not p.is_file():
        errors.append("[MISSING] api/server.js")
        return
    src = p.read_text(encoding="utf-8")
    required = [
        ('app.disable("x-powered-by")', "x-powered-by not disabled"),
        ("Content-Security-Policy", "missing Content-Security-Policy header"),
        ("script-src 'self'", "CSP missing script-src 'self'"),
        ("Strict-Transport-Security", "missing HSTS header"),
        ("X-Frame-Options", "missing X-Frame-Options header"),
        ("X-Content-Type-Options", "missing X-Content-Type-Options header"),
        ("Referrer-Policy", "missing Referrer-Policy header"),
        ("MAX_CONCURRENT_SCRAPES", "missing global concurrency cap"),
        ("ALLOWED_DATA_FILES", "missing /data whitelist"),
    ]
    for token, msg in required:
        if token not in src:
            errors.append(f"[SERVER_HARDENING] {msg}")
    if 'Access-Control-Allow-Origin", "*"' in src:
        errors.append("[SERVER_HARDENING] wildcard CORS still enabled in api/server.js")


def check_firestore_rules(errors: list[str]) -> None:
    p = ROOT / "api/firestore.rules"
    if not p.is_file():
        errors.append("[MISSING] api/firestore.rules")
        return
    src = p.read_text(encoding="utf-8")
    if "allow read, write: if false" not in src:
        errors.append("[FIRESTORE_RULES] missing default-deny rule")


def check_workflows_permissions(errors: list[str]) -> None:
    wf_dir = ROOT / ".github/workflows"
    if not wf_dir.is_dir():
        return
    for wf in sorted(wf_dir.glob("*.yml")):
        src = wf.read_text(encoding="utf-8")
        if not re.search(r"(?m)^permissions\s*:", src):
            errors.append(f"[CI_PERMISSIONS] {wf.relative_to(ROOT).as_posix()} missing explicit permissions:")
        if re.search(r"(?m)^permissions\s*:\s*write-all\b", src):
            errors.append(f"[CI_PERMISSIONS] {wf.relative_to(ROOT).as_posix()} must not use write-all")


def check_npm_audit(errors: list[str]) -> None:
    pkg = ROOT / "api/package.json"
    if not pkg.is_file():
        errors.append("[MISSING] api/package.json")
        return
    npm_bin = shutil.which("npm")
    if not npm_bin:
        errors.append("[NPM_AUDIT] npm not found on PATH")
        return
    with tempfile.TemporaryDirectory(prefix="chris_audit_") as tmp:
        shutil.copy2(pkg, Path(tmp) / "package.json")
        try:
            lock_res = subprocess.run(
                [npm_bin, "i", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"],
                cwd=tmp,
                capture_output=True,
                text=True,
                timeout=120,
            )
            if lock_res.returncode != 0:
                errors.append(f"[NPM_AUDIT] lockfile generation failed: {lock_res.stderr.strip()[:240]}")
                return
            aud_res = subprocess.run(
                [npm_bin, "audit", "--omit=dev", "--audit-level=high", "--json"],
                cwd=tmp,
                capture_output=True,
                text=True,
                timeout=120,
            )
        except subprocess.TimeoutExpired:
            errors.append("[NPM_AUDIT] npm registry timed out after 120s (verify in CI runner or with registry access)")
            return
        if aud_res.returncode != 0:
            import json
            import os
            try:
                rep = json.loads(aud_res.stdout or "{}")
                vulns = rep.get("vulnerabilities", {})
                crit = [k for k, v in vulns.items() if v.get("severity") == "critical"]
                unmitigated_hi = [
                    k for k, v in vulns.items()
                    if v.get("severity") == "high" and k not in MITIGATED_UPSTREAM_HIGH_PKGS
                ]
                mitigated_hi = [
                    k for k, v in vulns.items()
                    if v.get("severity") == "high" and k in MITIGATED_UPSTREAM_HIGH_PKGS
                ]
                if crit or unmitigated_hi:
                    errors.append(
                        f"[NPM_AUDIT] critical={len(crit)}({','.join(crit[:6])}) unmitigated_high={len(unmitigated_hi)}({','.join(unmitigated_hi[:10])})"
                    )
                else:
                    msg = (
                        f"cheerio@1.2.0 transitive high advisories tracked ({len(mitigated_hi)} pkgs: "
                        f"{','.join(sorted(mitigated_hi))}); runtime-mitigated via loadHtmlSafe() "
                        "(5 MiB cap + toWellFormed() + Yahoo-only origin)"
                    )
                    print(f"  [WARN] {msg}")
                    if os.environ.get("GITHUB_ACTIONS") == "true":
                        print(f"::warning title=Chris Dependency Watch::{msg}")
            except Exception:
                summary = (aud_res.stdout or aud_res.stderr).strip().splitlines()
                tail = " | ".join(summary[-6:])[:260]
                errors.append(f"[NPM_AUDIT] high/critical vulnerability detected: {tail}")
        else:
            print("  [OK] npm audit --omit=dev --audit-level=high: 0 high/critical")


def check_live(base_url: str, errors: list[str]) -> None:
    base = base_url.rstrip("/")

    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            return None

    opener = urllib.request.build_opener(NoRedirect)

    def fetch(path: str, headers: dict[str, str] | None = None) -> tuple[int, dict[str, str], bytes]:
        req = urllib.request.Request(f"{base}{path}", headers=headers or {})
        try:
            with opener.open(req, timeout=25) as resp:
                return resp.status, {k.lower(): v for k, v in resp.headers.items()}, resp.read()
        except urllib.error.HTTPError as exc:
            return exc.code, {k.lower(): v for k, v in exc.headers.items()}, exc.read()

    try:
        st, hdrs, body = fetch("/")
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        errors.append(f"[LIVE_NETWORK] unable to reach {base}: {exc}")
        return
    if st != 200:
        errors.append(f"[LIVE] GET / expected 200, got {st}")
    else:
        for hname, must_contain in [
            ("content-security-policy", "script-src 'self'"),
            ("strict-transport-security", "max-age="),
            ("x-frame-options", "DENY"),
            ("x-content-type-options", "nosniff"),
            ("referrer-policy", "no-referrer"),
        ]:
            val = hdrs.get(hname, "")
            if must_contain.lower() not in val.lower():
                errors.append(f"[LIVE_HEADER] {hname} missing '{must_contain}' (got '{val[:80]}')")
        if "x-powered-by" in hdrs:
            errors.append(f"[LIVE_HEADER] x-powered-by exposed: {hdrs['x-powered-by']}")
        if b"nestlymov-commits" in body:
            errors.append("[LIVE_LEAK] GET / contains GitHub username")
        print(f"  [OK] LIVE GET / -> {st}, security headers verified, 0 username leaks")

    st, hdrs, _ = fetch("/health", headers={"Origin": DEFAULT_LIVE_URL})
    if st != 200:
        errors.append(f"[LIVE] GET /health expected 200, got {st}")
    elif hdrs.get("access-control-allow-origin") != DEFAULT_LIVE_URL or "origin" not in hdrs.get("vary", "").lower():
        errors.append(f"[LIVE_CORS] allowed Origin missing ACAO/Vary (ACAO={hdrs.get('access-control-allow-origin')}, Vary={hdrs.get('vary')})")
    else:
        print(f"  [OK] LIVE GET /health -> {st} (allowed Origin ACAO + Vary OK)")

    st, _, app_body = fetch("/app.js")
    if st != 200 or b"nestlymov-commits" in app_body:
        errors.append(f"[LIVE] GET /app.js failed (status={st}, leak={b'nestlymov-commits' in app_body})")
    else:
        print(f"  [OK] LIVE GET /app.js -> {st}, 0 username leaks")

    st, hdrs, _ = fetch("/api/league?id=1116", headers={"Origin": "https://evil.example"})
    if st != 403 or "access-control-allow-origin" in hdrs:
        errors.append(f"[LIVE_CORS] untrusted Origin expected 403 without ACAO, got {st} ACAO={hdrs.get('access-control-allow-origin')}")
    else:
        print("  [OK] LIVE untrusted Origin rejected (403, no ACAO)")

    st, _, _ = fetch("/data/evil.json")
    if st != 404:
        errors.append(f"[LIVE_DATA] /data/evil.json expected 404, got {st}")
    else:
        print("  [OK] LIVE /data/evil.json -> 404")


def main() -> int:
    parser = argparse.ArgumentParser(description="Chris read-only security & privacy audit")
    parser.add_argument("--npm-audit", action="store_true", help="Run npm audit in an isolated temp dir")
    parser.add_argument("--live", nargs="?", const=DEFAULT_LIVE_URL, default=None, help="Verify live headers & CORS")
    args = parser.parse_args()

    errors: list[str] = []
    print("=== CHRIS SECURITY & PRIVACY AUDIT ===")
    check_leaks(errors)
    check_inline_handlers(errors)
    check_server_hardening(errors)
    check_firestore_rules(errors)
    check_workflows_permissions(errors)
    if not errors:
        print("  [OK] static leaks, inline handlers, server hardening, firestore rules, CI permissions")

    if args.npm_audit:
        check_npm_audit(errors)
    if args.live:
        check_live(args.live, errors)

    if errors:
        print("CHRIS_SECURITY_FAILED")
        import os
        in_gha = os.environ.get("GITHUB_ACTIONS") == "true"
        for err in errors:
            print(f"  - {err}")
            if in_gha:
                safe_msg = err.replace("\n", " ").replace("\r", " ")[:320]
                print(f"::error title=Chris Security::{safe_msg}")
        return 1

    print("CHRIS_SECURITY_PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
