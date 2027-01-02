#!/usr/bin/env python3
"""D-League / BasketHub 集中維運中控室：零 Token 每日／每週巡檢與公開匿名防呆腳本。"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from chris_security_audit import FORBIDDEN_GLOBAL_PATTERNS  # noqa: E402

TST = timezone(timedelta(hours=8))

KEY_WORKFLOWS = [
    "Chris Daily Security & Privacy Watch",
    "Security SAST, Secrets & OSV Scan",
    "TONY Frontend E2E & Data Quality Gate",
    "Monthly Owen x Maya Health & Budget Audit",
    "Multi-League Public Yahoo Canary",
    "Weekly Ops (Pre-Build Reports & Rollover Archive)",
    "Sync Yahoo Fantasy D-League Data",
]

GENERIC_ANONYMITY_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    (
        "Generic Email",
        re.compile(
            r"\b[A-Za-z0-9._%+-]+@(?!users\.noreply\.github\.com\b|noreply\.github\.com\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"
        ),
    ),
    ("Google API Key", re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b")),
    ("GitHub Fine-Grained Token", re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}\b")),
    ("API Secret Key (sk-)", re.compile(r"\bsk-[A-Za-z0-9]{20,}\b")),
    ("Bearer Token", re.compile(r"\bBearer\s+[A-Za-z0-9._-]{20,}\b")),
    ("Owner Team Identity", re.compile(r"(?:站長(?:的)?球隊|站長隊伍|我(?:的)?球隊是)")),
]

OPS_KEY_RE = re.compile(r"<!--\s*ops-key:([^>\s]+)\s*-->")


def run_cmd(cmd: list[str], timeout: int = 120) -> subprocess.CompletedProcess[str]:
    """Run subprocess safely without shell interpretation."""
    return subprocess.run(
        cmd,
        cwd=ROOT,
        capture_output=True,
        text=True,
        shell=False,
        timeout=timeout,
    )


def check_anonymity_text(text: str) -> list[str]:
    hits: list[str] = []
    for label, pat in FORBIDDEN_GLOBAL_PATTERNS:
        if pat.search(text):
            hits.append(label)
    for label, pat in GENERIC_ANONYMITY_PATTERNS:
        if pat.search(text):
            hits.append(label)
    return hits


def run_anonymity_cli(target: str) -> int:
    if target == "-":
        text = sys.stdin.read()
    else:
        p = Path(target)
        if not p.is_file():
            print(f"ANONYMITY_ERROR: file not found: {target}", file=sys.stderr)
            return 2
        text = p.read_text(encoding="utf-8", errors="ignore")

    hits = check_anonymity_text(text)
    if hits:
        print("ANONYMITY_CHECK_FAILED")
        for label in sorted(set(hits)):
            print(f"  - Matched sensitive rule: {label}")
        return 1
    print("ANONYMITY_CHECK_PASSED")
    return 0


def parse_iso_utc(value: str) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def collect_git_info() -> dict[str, Any]:
    head_res = run_cmd(["git", "rev-parse", "--short", "HEAD"], timeout=15)
    log_res = run_cmd(["git", "log", "--since=24 hours ago", "--oneline"], timeout=15)
    commits = [line.strip() for line in log_res.stdout.splitlines() if line.strip()]
    return {
        "head": head_res.stdout.strip() if head_res.returncode == 0 else "unknown",
        "commits24hCount": len(commits),
        "commits24h": commits[:10],
    }


def collect_chris_check(skip_live: bool) -> dict[str, Any]:
    cmd = [sys.executable, str(SCRIPTS_DIR / "chris_security_audit.py"), "--intel"]
    if not skip_live:
        cmd.append("--live")
    try:
        res = run_cmd(cmd, timeout=90)
    except (subprocess.TimeoutExpired, OSError) as exc:
        return {"ok": False, "passed": False, "alerts": [f"exec_error: {exc}"], "failures": [str(exc)]}

    out = f"{res.stdout}\n{res.stderr}"
    lines = [ln.strip() for ln in out.splitlines() if ln.strip()]
    alerts = [ln for ln in lines if "[WARN]" in ln or "[NOTICE]" in ln]
    failures = [ln for ln in lines if ln.startswith("- ") or "CHRIS_SECURITY_FAILED" in ln]
    passed = res.returncode == 0 and "CHRIS_SECURITY_PASSED" in out
    intel_alerts = [ln for ln in alerts if "[CISA_KEV]" in ln or "[UPSTREAM_FIX]" in ln]
    return {
        "ok": passed,
        "passed": passed,
        "intelAlerts": intel_alerts,
        "warnings": [ln for ln in alerts if ln not in intel_alerts][:6],
        "failures": failures[:8],
    }


def collect_audit_data() -> dict[str, Any]:
    try:
        res = run_cmd([sys.executable, str(SCRIPTS_DIR / "audit_data.py"), "--strict"], timeout=60)
    except (subprocess.TimeoutExpired, OSError) as exc:
        return {"ok": False, "summary": f"exec_error: {exc}"}

    out = f"{res.stdout}\n{res.stderr}"
    ok = res.returncode == 0 and "STRICT_AUDIT_PASSED" in out
    tail = [ln.strip() for ln in out.splitlines() if ln.strip()][-6:]
    return {"ok": ok, "summary": "STRICT_AUDIT_PASSED" if ok else "STRICT_AUDIT_FAILED", "tail": [] if ok else tail}


def collect_workflows() -> dict[str, Any]:
    try:
        res = run_cmd(
            [
                "gh",
                "run",
                "list",
                "--limit",
                "40",
                "--json",
                "workflowName,conclusion,status,createdAt,url,headBranch",
            ],
            timeout=30,
        )
    except (subprocess.TimeoutExpired, OSError) as exc:
        return {"ok": False, "error": str(exc), "failed": [], "stale": [], "keyLatest": {}}

    if res.returncode != 0:
        return {
            "ok": False,
            "error": (res.stderr or res.stdout).strip()[:200],
            "failed": [],
            "stale": [],
            "keyLatest": {},
        }

    try:
        runs = json.loads(res.stdout or "[]")
    except json.JSONDecodeError as exc:
        return {"ok": False, "error": f"json_error: {exc}", "failed": [], "stale": [], "keyLatest": {}}

    latest_by_wf: dict[str, dict[str, Any]] = {}
    for run in runs:
        wf = str(run.get("workflowName") or "")
        if not wf or wf in latest_by_wf:
            continue
        latest_by_wf[wf] = run

    failed: list[dict[str, str]] = []
    for wf, run in sorted(latest_by_wf.items()):
        conclusion = run.get("conclusion")
        status = run.get("status")
        if status == "completed" and conclusion not in ("success", "skipped", None):
            failed.append(
                {
                    "workflow": wf,
                    "conclusion": str(conclusion),
                    "createdAt": str(run.get("createdAt") or ""),
                    "url": str(run.get("url") or ""),
                }
            )

    stale: list[str] = []
    sync_wf = latest_by_wf.get("Sync Yahoo Fantasy D-League Data")
    if sync_wf:
        ts = parse_iso_utc(str(sync_wf.get("createdAt") or ""))
        if ts is not None:
            age_h = (datetime.now(timezone.utc) - ts).total_seconds() / 3600.0
            if age_h > 36.0:
                stale.append(f"Sync Yahoo Fantasy D-League Data ({age_h:.1f}h old)")

    key_latest: dict[str, str] = {}
    for wf in KEY_WORKFLOWS:
        r = latest_by_wf.get(wf)
        if r:
            key_latest[wf] = str(r.get("conclusion") or r.get("status") or "unknown")
        else:
            key_latest[wf] = "no_recent_run"

    return {
        "ok": len(failed) == 0 and len(stale) == 0,
        "error": "",
        "failed": failed,
        "stale": stale,
        "keyLatest": key_latest,
    }


def _line_indicates_monthly_failure(line: str) -> bool:
    if re.search(r"(?:⚠️|❌)", line):
        return True
    cleaned_budget = re.sub(r"\b(?:0|NO|NOT)\s+OVER\s+BUDGET\b", "", line, flags=re.IGNORECASE)
    if re.search(r"\bOVER\s+BUDGET\b", cleaned_budget, re.IGNORECASE):
        return True
    cleaned = re.sub(
        r"\b(?:0\s+FAIL(?:S|ED|URES?)?|FAIL(?:S|ED|URES?)?\s*[:=]\s*0|NO\s+FAIL(?:S|ED|URES?)?)\b",
        "",
        line,
        flags=re.IGNORECASE,
    )
    return bool(re.search(r"(?:^|[\s（(\[:：*|`、；;])FAIL(?:ED)?(?:$|[\s）)\],.*:：|;`。！!])", cleaned, re.IGNORECASE))


def collect_monthly_health() -> dict[str, Any]:
    report_path = ROOT / "reports" / "monthly-health.md"
    if not report_path.is_file():
        return {"present": False, "ok": True, "summary": "reports/monthly-health.md 尚未產出（每月 1 號執行）"}
    text = report_path.read_text(encoding="utf-8", errors="ignore")
    lines = text.splitlines()
    over_budget = any(_line_indicates_monthly_failure(ln) for ln in lines)
    budget_line = ""
    for line in lines:
        if "Gzip 體積" in line:
            budget_line = line.strip()
            break
    if not budget_line:
        for line in lines:
            if "Owen" in line and not line.lstrip().startswith("#"):
                budget_line = line.strip()
                break
    return {
        "present": True,
        "ok": not over_budget,
        "summary": budget_line or ("OVER BUDGET / FAIL" if over_budget else "OK"),
    }


def collect_ops_issues_and_prs() -> dict[str, Any]:
    buckets: dict[str, list[dict[str, Any]]] = {
        "ops:auto-fix": [],
        "ops:ready-review": [],
        "ops:needs-decision": [],
        "ops:blocked": [],
        "ops:other": [],
    }
    err_msg = ""
    try:
        res_i = run_cmd(
            [
                "gh",
                "issue",
                "list",
                "--state",
                "open",
                "--limit",
                "50",
                "--json",
                "number,title,labels,url,updatedAt,body",
            ],
            timeout=30,
        )
        if res_i.returncode == 0:
            for item in json.loads(res_i.stdout or "[]"):
                labels = [lb.get("name", "") for lb in (item.get("labels") or [])]
                ops_labels = [lb for lb in labels if lb.startswith("ops:")]
                if not ops_labels:
                    continue
                body = str(item.get("body") or "")
                m = OPS_KEY_RE.search(body)
                rec = {
                    "number": item.get("number"),
                    "title": item.get("title"),
                    "labels": ops_labels,
                    "url": item.get("url"),
                    "updatedAt": item.get("updatedAt"),
                    "opsKey": m.group(1) if m else "",
                }
                placed = False
                for key in ("ops:needs-decision", "ops:ready-review", "ops:blocked", "ops:auto-fix"):
                    if key in ops_labels:
                        buckets[key].append(rec)
                        placed = True
                        break
                if not placed:
                    buckets["ops:other"].append(rec)
        else:
            err_msg = (res_i.stderr or res_i.stdout).strip()[:200]
    except (subprocess.TimeoutExpired, OSError, json.JSONDecodeError) as exc:
        err_msg = str(exc)

    open_ops_prs: list[dict[str, Any]] = []
    try:
        res_p = run_cmd(
            [
                "gh",
                "pr",
                "list",
                "--state",
                "open",
                "--limit",
                "20",
                "--json",
                "number,title,headRefName,labels,url,isDraft",
            ],
            timeout=30,
        )
        if res_p.returncode == 0:
            for pr in json.loads(res_p.stdout or "[]"):
                branch = str(pr.get("headRefName") or "")
                labels = [lb.get("name", "") for lb in (pr.get("labels") or [])]
                if branch.startswith("ops/") or any(lb.startswith("ops:") for lb in labels):
                    open_ops_prs.append(
                        {
                            "number": pr.get("number"),
                            "title": pr.get("title"),
                            "branch": branch,
                            "labels": labels,
                            "url": pr.get("url"),
                            "isDraft": bool(pr.get("isDraft")),
                        }
                    )
    except (subprocess.TimeoutExpired, OSError, json.JSONDecodeError):
        pass

    total_issues = sum(len(v) for v in buckets.values())
    return {
        "ok": not err_msg,
        "error": err_msg,
        "totalIssues": total_issues,
        "buckets": buckets,
        "openOpsPrs": open_ops_prs,
    }


def collect_weekly_ops() -> dict[str, Any]:
    try:
        res = run_cmd([sys.executable, str(SCRIPTS_DIR / "weekly_ops.py"), "--mode", "status"], timeout=60)
        lines = [ln.strip() for ln in f"{res.stdout}\n{res.stderr}".splitlines() if ln.strip()]
        ok = res.returncode == 0
    except (subprocess.TimeoutExpired, OSError) as exc:
        lines = [f"exec_error: {exc}"]
        ok = False

    gsheets_bin = shutil.which("gsheets")
    return {
        "ok": ok,
        "gsheetsAvailable": bool(gsheets_bin),
        "tail": lines[:12],
    }


def format_markdown(report: dict[str, Any]) -> str:
    lines: list[str] = [
        f"OPS_STATUS={report['status']}",
        f"TIME_TST={report['timeTst']} | MODE={report['mode']} | HEAD={report['git']['head']} | COMMITS_24H={report['git']['commits24hCount']}",
    ]

    chris = report["chris"]
    lines.append(
        f"- Chris 資安: {'PASS' if chris['ok'] else 'FAIL'}"
        + (f" | 威脅情資警報={len(chris['intelAlerts'])}" if chris.get("intelAlerts") else "")
    )
    for alert in chris.get("intelAlerts", [])[:4]:
        lines.append(f"  - {alert[:160]}")
    for fail in chris.get("failures", [])[:4]:
        lines.append(f"  - {fail[:160]}")

    audit = report["auditData"]
    lines.append(f"- TONY 數據稽核: {audit['summary']}")
    for t in audit.get("tail", [])[:3]:
        lines.append(f"  - {t[:160]}")

    wf = report["workflows"]
    if wf["error"]:
        lines.append(f"- GitHub Actions: ERROR ({wf['error'][:120]})")
    else:
        lines.append(
            f"- GitHub Actions: {'OK' if wf['ok'] else 'ATTENTION'} (失敗={len(wf['failed'])}, 過期={len(wf['stale'])})"
        )
        for item in wf["failed"][:5]:
            lines.append(f"  - 失敗: {item['workflow']} ({item['conclusion']}) {item['url']}")
        for s in wf["stale"]:
            lines.append(f"  - 過期: {s}")
        for name in ("Monthly Owen x Maya Health & Budget Audit", "Multi-League Public Yahoo Canary"):
            state = wf["keyLatest"].get(name, "unknown")
            if state not in ("success", "skipped", "no_recent_run"):
                lines.append(f"  - 關注: {name} = {state}")

    mh = report["monthlyHealth"]
    if mh["present"] or not mh["ok"]:
        lines.append(f"- Owen×Maya 月檢報告: {'OK' if mh['ok'] else 'OVER_BUDGET'} ({mh['summary'][:120]})")

    ops = report["opsBacklog"]
    if not ops["ok"]:
        lines.append(f"- Ops Issues 查詢失敗: {ops['error'][:120]}")
    else:
        lines.append(f"- Ops 待辦: Issues={ops['totalIssues']} | Open PRs={len(ops['openOpsPrs'])}")
        for bucket in ("ops:needs-decision", "ops:ready-review", "ops:blocked", "ops:auto-fix"):
            items = ops["buckets"][bucket]
            for it in items[:5]:
                key_note = f" [{it['opsKey']}]" if it["opsKey"] else ""
                lines.append(f"  - {bucket} #{it['number']}: {it['title'][:80]}{key_note} {it['url']}")
        for pr in ops["openOpsPrs"][:5]:
            lines.append(f"  - PR #{pr['number']} ({pr['branch']}): {pr['title'][:80]} {pr['url']}")

    if report["git"]["commits24hCount"] > 0:
        lines.append("- 近 24h Commit:")
        for c in report["git"]["commits24h"][:5]:
            lines.append(f"  - {c[:120]}")

    if "weeklyOps" in report:
        wo = report["weeklyOps"]
        lines.append(
            f"- Weekly Ops: {'OK' if wo['ok'] else 'FAIL'} | gsheets CLI={'已偵測' if wo['gsheetsAvailable'] else '未安裝'}"
        )
        for ln in wo["tail"][:6]:
            lines.append(f"  - {ln[:140]}")

    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Zero-token daily/weekly ops check and anonymity guard")
    parser.add_argument("--mode", choices=["daily", "weekly"], default="daily", help="Check mode")
    parser.add_argument("--skip-live", action="store_true", help="Skip live HTTP check in chris_security_audit.py")
    parser.add_argument("--json", action="store_true", help="Emit JSON output")
    parser.add_argument(
        "--check-anonymity",
        metavar="FILE",
        help="Validate text file (or '-' for stdin) contains no sensitive or identity leaks",
    )
    args = parser.parse_args()

    if args.check_anonymity is not None:
        return run_anonymity_cli(args.check_anonymity)

    report: dict[str, Any] = {
        "timeTst": datetime.now(TST).strftime("%Y-%m-%d %H:%M"),
        "mode": args.mode,
        "git": collect_git_info(),
        "chris": collect_chris_check(skip_live=args.skip_live),
        "auditData": collect_audit_data(),
        "workflows": collect_workflows(),
        "monthlyHealth": collect_monthly_health(),
        "opsBacklog": collect_ops_issues_and_prs(),
    }

    if args.mode == "weekly":
        report["weeklyOps"] = collect_weekly_ops()

    all_green = (
        report["chris"]["ok"]
        and len(report["chris"].get("intelAlerts", [])) == 0
        and report["auditData"]["ok"]
        and report["workflows"]["ok"]
        and report["monthlyHealth"]["ok"]
        and report["opsBacklog"]["ok"]
        and report["opsBacklog"]["totalIssues"] == 0
        and len(report["opsBacklog"]["openOpsPrs"]) == 0
        and (report.get("weeklyOps", {}).get("ok", True))
    )
    report["status"] = "ALL_GREEN" if all_green else "ACTION_REQUIRED"

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(format_markdown(report))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
