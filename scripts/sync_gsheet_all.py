"""1-Click Full 8-Tab Sync for D-League Dedicated Google Sheet CMS.

Strictly restricted to the project's dedicated spreadsheet ID:
  1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA

Syncs all 8 tabs from local verified data/:
  1. 歷屆名人堂        (from data/league-data.json)
  2. 交易與選秀權      (from data/league-data.json)
  3. Keeper代價表     (from data/league-data.json)
  4. 規章與FAQ        (from data/league-data.json)
  5. 本季Keeper總表    (from data/league-data.json)
  6. 歷屆Keeper檔案    (from data/league-data.json)
  7. 全NBA球員名單     (from data/all-nba-players.csv)
  8. 球員生涯歷季數據  (from data/player-career-history.csv)

Usage:
  python scripts/sync_gsheet_all.py                                # Auto-detect SA env var or gsheets CLI
  python scripts/sync_gsheet_all.py --dry-run                      # Build payloads & verify counts only
  python scripts/sync_gsheet_all.py --auth service-account         # Use GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON
  python scripts/sync_gsheet_all.py --auth cli --skip-if-no-auth   # Gracefully skip if CLI unavailable
"""
from __future__ import annotations

import argparse
import base64
import csv
import json
import os
import shutil
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SPREADSHEET_ID = "1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA"
SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets"


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _col_letter(n: int) -> str:
    """Convert 1-based column count to A1 column letters (e.g. 25 -> Y, 27 -> AA)."""
    out = ""
    while n > 0:
        n, rem = divmod(n - 1, 26)
        out = chr(65 + rem) + out
    return out or "A"


def _urlopen_json(req: urllib.request.Request, timeout: int, ctx: str) -> dict:
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="ignore")[:300]
        raise RuntimeError(f"{ctx} HTTP {exc.code}: {err_body}") from exc


def get_service_account_token(sa_json_str: str) -> str:
    """Exchange a Google Service Account JSON (raw text or file path) for an OAuth2 access token using stdlib + openssl."""
    if shutil.which("openssl") is None:
        raise RuntimeError("openssl binary not found on PATH; required for RS256 Service Account JWT signing.")
    raw = sa_json_str.strip()
    if not raw.startswith("{"):
        p = Path(raw)
        if not p.exists():
            raise RuntimeError("GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON is neither raw JSON nor an existing file path.")
        raw = p.read_text(encoding="utf-8")
    sa = json.loads(raw)
    client_email = sa["client_email"]
    private_key = sa["private_key"]
    token_uri = sa.get("token_uri") or "https://oauth2.googleapis.com/token"

    now = int(time.time())
    header = _b64url(json.dumps({"alg": "RS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
    claim = _b64url(
        json.dumps(
            {
                "iss": client_email,
                "scope": SHEETS_SCOPE,
                "aud": token_uri,
                "iat": now,
                "exp": now + 3600,
            },
            separators=(",", ":"),
        ).encode("utf-8")
    )
    signing_input = f"{header}.{claim}".encode("ascii")

    fd, key_path_str = tempfile.mkstemp(prefix="dleague_sa_", suffix=".pem")
    key_path = Path(key_path_str)
    try:
        os.chmod(key_path, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as kf:
            kf.write(private_key)
        res = subprocess.run(
            ["openssl", "dgst", "-sha256", "-sign", str(key_path)],
            input=signing_input,
            capture_output=True,
            check=False,
        )
        if res.returncode != 0:
            raise RuntimeError("openssl failed to sign Google Service Account JWT.")
        signature = _b64url(res.stdout)
    finally:
        key_path.unlink(missing_ok=True)

    assertion = f"{header}.{claim}.{signature}"
    body = urllib.parse.urlencode(
        {"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": assertion}
    ).encode("ascii")
    req = urllib.request.Request(
        token_uri,
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    tok_data = _urlopen_json(req, timeout=20, ctx="Google OAuth2 token exchange")
    access_token = tok_data.get("access_token")
    if not access_token:
        raise RuntimeError("Google OAuth2 token endpoint did not return an access_token.")
    return access_token


def _sheets_api_post(endpoint: str, payload: dict, token: str) -> dict:
    url = f"https://sheets.googleapis.com/v4/spreadsheets/{SPREADSHEET_ID}/values:{endpoint}"
    req = urllib.request.Request(
        url,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    return _urlopen_json(req, timeout=60, ctx=f"Google Sheets API {endpoint}")


def run_batch_rest(ops: list[dict], token: str, label: str) -> None:
    write_ops = [o for o in ops if o.get("op") == "write"]
    summary = ", ".join(f"{o['range'].split('!')[0]}={len(o['data'])}x{len(o['data'][0])}" for o in write_ops)
    # Write values FIRST so a transient API error never leaves tabs wiped blank; then clear only trailing ghost rows.
    value_data = [{"range": o["range"], "values": o["data"]} for o in write_ops]
    _sheets_api_post(
        "batchUpdate",
        {"valueInputOption": "USER_ENTERED", "data": value_data},
        token,
    )
    trailing_clears = []
    for o in write_ops:
        tab_ref = o["range"].split("!")[0]
        rows = o["data"]
        end_col = _col_letter(max((len(r) for r in rows), default=1) + 4)
        start_row = len(rows) + 1
        trailing_clears.append(f"{tab_ref}!A{start_row}:{end_col}{start_row + 500}")
    if trailing_clears:
        _sheets_api_post("batchClear", {"ranges": trailing_clears}, token)
    print(f"  [OK:REST] {label}: {summary}")


def build_league_ops() -> list[dict]:
    d = json.loads((DATA_DIR / "league-data.json").read_text(encoding="utf-8"))
    team_name = {t["id"]: t["name"] for t in d["teams"]}
    lore = d["leagueLore"]

    # 1. 歷屆名人堂
    hof_rows = [["賽季", "總冠軍", "亞軍", "季軍", "例行賽第一", "Yahoo League ID", "聯盟連結", "賽季備註"]]
    for h in lore.get("hallOfFame", []):
        hof_rows.append([
            h.get("season", ""),
            h.get("champion", ""),
            h.get("runnerUp", ""),
            h.get("thirdPlace", ""),
            h.get("regSeasonNo1", ""),
            str(h.get("leagueId", "")),
            h.get("url", ""),
            h.get("note", ""),
        ])

    # 2. 交易與選秀權
    trade_rows = [["日期", "類型", "球隊A", "球隊A獲得", "球隊B", "球隊B獲得", "涉及選秀權", "備註"]]
    for tr in d.get("trades", []):
        trade_rows.append([
            tr.get("date", ""),
            "球員交易" if not tr.get("picksIncluded") else "含選秀權交易",
            team_name.get(tr.get("teamAId"), str(tr.get("teamAId", ""))),
            "、".join(tr.get("teamAReceived", [])),
            team_name.get(tr.get("teamBId"), str(tr.get("teamBId", ""))),
            "、".join(tr.get("teamBReceived", [])),
            "是" if tr.get("picksIncluded") else "否",
            tr.get("note", ""),
        ])
    for pk in d.get("tradedPicks", []):
        trade_rows.append([
            pk.get("date", ""),
            "選秀權異動",
            pk.get("fromTeam", ""),
            pk.get("received", ""),
            pk.get("toTeam", ""),
            pk.get("sent", ""),
            "是",
            pk.get("note", ""),
        ])

    # 3. Keeper代價表
    cost_rows = [["上季球員來源", "下季保留代價", "層級代碼", "補充說明"]]
    notes_map = {
        "banned": "前季第 1 輪選秀球員強制釋出，不可保留",
        "high": "最高保留成本層級",
        "mid": "26-27 修訂新增第 3 輪層級，讓成本曲線更平滑",
        "low": "後段選秀低成本紅利",
        "fa": "留 1 名 FA 放第 10 輪；留 2 名 FA 分別放第 10、11 輪",
    }
    for c in lore.get("keeperCostTable", []):
        cost_rows.append([
            c.get("source", ""),
            c.get("cost", ""),
            c.get("tier", ""),
            notes_map.get(c.get("tier", ""), ""),
        ])

    # 4. 規章與FAQ
    rules_rows = [["分類", "項目／問題", "內容／解答"]]
    rules_rows.append(["版本", "規章最後修訂日", lore.get("rulesUpdatedAt", "")])
    rules_rows.append(["核心", "Keeper 基本上限", lore.get("keeperRulesNote", "")])
    rules_rows.append(["選秀順位", "第 1–6 順位（樂透區）", lore.get("draftOrderRules", {}).get("lottery", "")])
    rules_rows.append(["選秀順位", "第 7–12 順位（季後賽區）", lore.get("draftOrderRules", {}).get("playoff", "")])
    for cl in lore.get("keeperSpecialClauses", []):
        rules_rows.append(["Keeper條款", cl["title"], cl["desc"]])
    ntr = lore.get("ntrRules", {})
    if ntr:
        rules_rows.append(["NTR機制", "機制總覽", ntr.get("summary", "")])
        for i, pt in enumerate(ntr.get("points", []), 1):
            rules_rows.append(["NTR機制", f"規則 {i}", pt])
    disc = lore.get("disciplineRules", {})
    if disc:
        rules_rows.append(["紀律條款", f"{disc.get('title', '')}（{disc.get('effectiveDate', '')}）", "以下判定基準符合任一項即可能觸發聯盟處置"])
        for i, c in enumerate(disc.get("criteria", []), 1):
            rules_rows.append(["紀律判定", f"判定標準 {i}", c])
        for i, p in enumerate(disc.get("penalties", []), 1):
            rules_rows.append(["紀律懲處", f"處置 {i}", p])
    for fq in lore.get("rulesFaq", []):
        rules_rows.append(["FAQ", fq["q"], fq["a"]])

    # 5. 本季Keeper總表
    cur_k_rows = [["所屬球隊", "Keeper 球員", "NBA 球隊", "位置", "本季保留輪次", "順位", "目前 Yahoo Rank", "超值溢價(輪)", "27-28 續留代價"]]
    all_cur_k = []
    for t in d["teams"]:
        for k in t.get("keepers", []):
            all_cur_k.append((t["name"], k))
    all_cur_k.sort(key=lambda x: -(x[1].get("roundSurplus") if x[1].get("roundSurplus") is not None else -99))
    for tname, k in all_cur_k:
        cur_k_rows.append([
            tname,
            k.get("player", ""),
            k.get("nbaTeam", ""),
            k.get("positions", ""),
            f"R{k.get('round', '')}",
            f"#{k.get('pick', '')}",
            f"#{k['currentRank']}" if k.get("currentRank") else "—",
            f"{k['roundSurplus']:+.1f}" if k.get("roundSurplus") is not None else "—",
            k.get("nextSeasonCost", ""),
        ])

    # 6. 歷屆Keeper檔案
    arch_k_rows = [["賽季", "保留球隊", "Keeper 球員", "保留輪次", "順位"]]
    for s in d.get("archivedSeasons", []):
        for k in s.get("keepers", []):
            arch_k_rows.append([
                s["season"],
                k["teamName"],
                k["player"],
                f"R{k['round']}",
                f"#{k['pick']}",
            ])

    return [
        {"op": "write", "range": "'歷屆名人堂'!A1", "data": hof_rows},
        {"op": "write", "range": "'交易與選秀權'!A1", "data": trade_rows},
        {"op": "write", "range": "'Keeper代價表'!A1", "data": cost_rows},
        {"op": "write", "range": "'規章與FAQ'!A1", "data": rules_rows},
        {"op": "write", "range": "'本季Keeper總表'!A1", "data": cur_k_rows},
        {"op": "write", "range": "'歷屆Keeper檔案'!A1", "data": arch_k_rows},
    ]


def load_csv_op(csv_path: Path, tab_name: str) -> dict:
    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.reader(f))
    if len(rows) < 2:
        raise ValueError(f"{csv_path} is unexpectedly empty ({len(rows)} rows)")
    return {"op": "write", "range": f"'{tab_name}'!A1", "data": rows}


def run_batch(ops: list[dict], label: str, dry_run: bool, token: str | None = None, skip_if_no_auth: bool = False) -> bool:
    write_ops = [o for o in ops if o.get("op") == "write"]
    summary = ", ".join(f"{o['range'].split('!')[0]}={len(o['data'])}x{len(o['data'][0])}" for o in write_ops)
    if dry_run:
        print(f"  [DRY-RUN] {label}: {summary}")
        return True
    if token:
        run_batch_rest(ops, token, label)
        return True
    # Prepend range clear before each write inside the same batch so shrinking tabs leave zero ghost rows
    full_ops: list[dict] = []
    for o in ops:
        if o.get("op") == "write":
            tab_ref = o["range"].split("!")[0]
            end_col = _col_letter(max((len(r) for r in o["data"]), default=1) + 4)
            full_ops.append({"op": "clear", "range": f"{tab_ref}!A1:{end_col}"})
        full_ops.append(o)
    with tempfile.NamedTemporaryFile("w", suffix=".json", encoding="utf-8", delete=False) as tf:
        json.dump(full_ops, tf, ensure_ascii=False)
        tmp_path = Path(tf.name)
    try:
        res = subprocess.run(
            ["gsheets", "mutate", "batch", SPREADSHEET_ID, "-f", str(tmp_path)],
            capture_output=True,
            text=True,
            check=False,
        )
        if res.returncode != 0:
            err_msg = (res.stderr or res.stdout or "").strip()
            low_err = err_msg.lower()
            if skip_if_no_auth and any(
                tok in low_err for tok in ("no credentials found", "not logged in", "token expired", "invalid_grant", "401")
            ):
                print(f"[SKIP] gsheets CLI has no active credentials; skipping Sheet sync ({label}).")
                return False
            raise RuntimeError(f"gsheets batch '{label}' failed (rc={res.returncode}): {err_msg}")
        print(f"  [OK:CLI] {label}: {summary}")
        return True
    finally:
        tmp_path.unlink(missing_ok=True)


def main() -> None:
    ap = argparse.ArgumentParser(description="1-Click Sync all 8 D-League Google Sheet tabs.")
    ap.add_argument("--dry-run", action="store_true", help="Validate and print counts without writing to Google Sheets.")
    ap.add_argument("--auth", choices=["auto", "cli", "service-account"], default="auto", help="Auth mode for Google Sheets writes.")
    ap.add_argument("--skip-if-no-auth", action="store_true", help="Exit 0 with [SKIP] when no auth backend is configured.")
    args = ap.parse_args()

    league_ops = build_league_ops()
    all_nba_op = load_csv_op(DATA_DIR / "all-nba-players.csv", "全NBA球員名單")
    career_op = load_csv_op(DATA_DIR / "player-career-history.csv", "球員生涯歷季數據")

    token: str | None = None
    backend = "dry-run"
    if not args.dry_run:
        sa_env = os.environ.get("GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON", "").strip()
        has_cli = shutil.which("gsheets") is not None
        if args.auth == "service-account":
            if not sa_env:
                if args.skip_if_no_auth:
                    print("[SKIP] GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON not configured; skipping Sheet sync.")
                    return
                raise RuntimeError("GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON is required for --auth service-account.")
            token = get_service_account_token(sa_env)
            backend = "service-account"
        elif args.auth == "cli":
            if not has_cli:
                if args.skip_if_no_auth:
                    print("[SKIP] gsheets CLI not found; skipping Sheet sync.")
                    return
                raise RuntimeError("gsheets CLI is required for --auth cli.")
            backend = "cli"
        else:
            if sa_env:
                token = get_service_account_token(sa_env)
                backend = "service-account"
            elif has_cli:
                backend = "cli"
            elif args.skip_if_no_auth:
                print("[SKIP] Neither GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON nor gsheets CLI available; skipping Sheet sync.")
                return
            else:
                raise RuntimeError("No Google Sheets auth available (set GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON or connect gsheets CLI).")

    print(f"Syncing 8 tabs to D-League Sheet ({SPREADSHEET_ID}) backend={backend} dry_run={args.dry_run}...")
    if not run_batch(league_ops, f"Batch 1/3 ({len(league_ops)} League CMS Tabs)", args.dry_run, token=token, skip_if_no_auth=args.skip_if_no_auth):
        return
    run_batch([all_nba_op], f"Batch 2/3 (All {len(all_nba_op['data']) - 1} NBA Players)", args.dry_run, token=token, skip_if_no_auth=args.skip_if_no_auth)
    run_batch([career_op], f"Batch 3/3 ({len(career_op['data']) - 1:,} Career History Rows)", args.dry_run, token=token, skip_if_no_auth=args.skip_if_no_auth)
    print("GSHEET_ALL_8_TABS_SYNC_OK")


if __name__ == "__main__":
    main()
