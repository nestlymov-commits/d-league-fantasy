"""Sync data/league-data.json to docs/data/ for both HTTP fetch and file:// fallback."""
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "league-data.json"
DST_DIR = ROOT / "docs" / "data"
DST_JSON = DST_DIR / "league-data.json"
DST_JS = DST_DIR / "league-data.js"


def main() -> None:
    DST_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(SRC, DST_JSON)
    raw = SRC.read_text(encoding="utf-8")
    DST_JS.write_text(
        "// Auto-generated from data/league-data.json for offline/file:// fallback.\n"
        f"window.__DLEAGUE_DATA__ = {raw};\n",
        encoding="utf-8",
    )
    print(f"Synced {SRC} -> {DST_JSON} and {DST_JS}")


if __name__ == "__main__":
    main()
