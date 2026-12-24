"""Cross-platform Antigravity SessionStart Hook: Safe Git Auto-Sync for D-League Fantasy.

Runs automatically once when a new conversation session starts on either Windows laptop
or Linux cloud environments:
  - Only runs when the current branch is `main`
  - Uses `git pull --rebase --autostash origin main` with GIT_TERMINAL_PROMPT=0 and a 10s timeout
  - Never hangs, never leaves a broken rebase state (auto-aborts on conflict), and always exits 0
  - Emits strict protojson `SessionStart` output (`injectSteps[].systemMessage`) so the agent
    knows whether the workspace is already up to date or needs a manual sync.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path


def emit(message: str | None = None) -> None:
    if not message:
        sys.stdout.write("{}\n")
    else:
        payload = {
            "injectSteps": [
                {
                    "systemMessage": {
                        "systemMessage": message,
                    }
                }
            ]
        }
        sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def run_git(repo_root: Path, args: list[str], timeout: int = 10) -> subprocess.CompletedProcess[str]:
    env = os.environ.copy()
    env["GIT_TERMINAL_PROMPT"] = "0"
    env["GCM_INTERACTIVE"] = "never"
    return subprocess.run(
        ["git", *args],
        cwd=str(repo_root),
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
        check=False,
    )


def main() -> None:
    # Consume stdin payload cleanly (Antigravity SessionStart metadata)
    try:
        if not sys.stdin.isatty():
            sys.stdin.read()
    except Exception:
        pass

    repo_root = Path(__file__).resolve().parent.parent.parent
    if not (repo_root / ".git").exists():
        emit()
        return

    try:
        br = run_git(repo_root, ["rev-parse", "--abbrev-ref", "HEAD"], timeout=5)
        branch = (br.stdout or "").strip()
        if br.returncode != 0 or branch != "main":
            emit(f"[Auto-Sync] 目前分支為 `{branch or 'unknown'}`（非 main），已略過自動 pull。")
            return

        before_sha = (run_git(repo_root, ["rev-parse", "--short", "HEAD"], timeout=5).stdout or "").strip()
        pull = run_git(repo_root, ["pull", "--rebase", "--autostash", "origin", "main"], timeout=10)

        if pull.returncode == 0:
            after_sha = (run_git(repo_root, ["rev-parse", "--short", "HEAD"], timeout=5).stdout or "").strip()
            last_time = (run_git(repo_root, ["log", "-1", "--format=%ci"], timeout=5).stdout or "").strip()[:16]
            if before_sha and after_sha and before_sha != after_sha:
                emit(f"[Auto-Sync] 已自動從 origin/main 同步更新：{before_sha} → {after_sha}（最新提交：{last_time}）。")
            else:
                emit(f"[Auto-Sync] 已確認與 origin/main 同步於最新進度（{after_sha}｜{last_time}）。")
            return

        # If rebase stopped mid-way, safely abort so workspace is never left broken
        if (repo_root / ".git" / "rebase-merge").exists() or (repo_root / ".git" / "rebase-apply").exists():
            run_git(repo_root, ["rebase", "--abort"], timeout=5)

        err_line = (pull.stderr or pull.stdout or "unknown error").strip().splitlines()
        short_err = err_line[-1][:140] if err_line else "network or permission restricted"
        emit(
            f"[Auto-Sync] 開場自動同步未完成（{short_err}）。"
            "若本次任務需修改程式碼、資料或查閱最新戰況，請先執行 `git pull --rebase --autostash origin main`。"
        )
    except Exception as exc:
        emit(
            f"[Auto-Sync] 開場自動同步略過（{str(exc)[:120]}）。"
            "開始修改前請先確認 `git status` 並視需要執行 `git pull --rebase --autostash origin main`。"
        )


if __name__ == "__main__":
    main()
