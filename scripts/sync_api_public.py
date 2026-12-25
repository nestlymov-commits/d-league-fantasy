#!/usr/bin/env python3
"""將 docs/ 同步至 api/public/（不納入 Git），供 Cloud Run --no-build 部署託管前端靜態檔。"""

from __future__ import annotations

import shutil
import sys
from pathlib import Path


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    src = root / "docs"
    dst = root / "api" / "public"

    if not src.is_dir():
        print(f"[ERROR] 找不到來源目錄：{src}", file=sys.stderr)
        return 1

    if dst.exists():
        shutil.rmtree(dst)

    shutil.copytree(src, dst)

    files = [p for p in dst.rglob("*") if p.is_file()]
    total_bytes = sum(p.stat().st_size for p in files)
    total_mb = total_bytes / (1024 * 1024)
    print(f"已同步 {len(files)} 個檔案至 api/public/（共 {total_mb:.2f} MB）。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
