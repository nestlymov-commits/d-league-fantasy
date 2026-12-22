"""One-time interactive helper to obtain a Yahoo Fantasy OAuth 2.0 Refresh Token.

Usage:
  python scripts/yahoo_oauth_setup.py

Prerequisites:
  1. Create a free app at https://developer.yahoo.com/apps/create/
  2. Set Redirect URI to: oob
  3. Enable API Permission: Fantasy Sports -> Read
  4. Copy Client ID and Client Secret when prompted.

The resulting YAHOO_REFRESH_TOKEN can be saved into GitHub Repository Secrets
so GitHub Actions can auto-sync D-League 24/7 without ever storing secrets in Git.
"""
from __future__ import annotations

import base64
import json
import urllib.parse
import urllib.request
import webbrowser

AUTH_URL = "https://api.login.yahoo.com/oauth2/request_auth"
TOKEN_URL = "https://api.login.yahoo.com/oauth2/get_token"


def main() -> None:
    print("=== D-League Yahoo Fantasy API OAuth 2.0 授權精靈 ===\n")
    client_id = input("請貼上你的 Yahoo Client ID: ").strip()
    client_secret = input("請貼上你的 Yahoo Client Secret: ").strip()
    redirect_uri = input("請輸入 Redirect URI（預設直接按 Enter 使用 oob）: ").strip() or "oob"

    params = urllib.parse.urlencode({
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "fspt-r",
        "language": "zh-hant-tw",
    })
    url = f"{AUTH_URL}?{params}"
    print("\n1. 正在開啟 Yahoo 授權頁面，如果瀏覽器沒自動開，請手動複製下方網址開啟：\n")
    print(url)
    try:
        webbrowser.open(url)
    except Exception:
        pass

    raw_code = input("\n2. 登入並點選「同意」後，請貼上驗證碼 (Code) 或整串跳轉後的網址: ").strip()
    if "code=" in raw_code:
        parsed = urllib.parse.urlparse(raw_code)
        qs = urllib.parse.parse_qs(parsed.query)
        code = (qs.get("code") or [raw_code])[0].strip()
    else:
        code = raw_code

    basic = base64.b64encode(f"{client_id}:{client_secret}".encode("utf-8")).decode("ascii")
    body = urllib.parse.urlencode({
        "grant_type": "authorization_code",
        "redirect_uri": redirect_uri,
        "code": code,
    }).encode("utf-8")

    req = urllib.request.Request(
        TOKEN_URL,
        data=body,
        headers={
            "Authorization": f"Basic {basic}",
            "Content-Type": "application/x-www-form-urlencoded",
        },
        method="POST",
    )

    with urllib.request.urlopen(req, timeout=20) as resp:
        token_data = json.loads(resp.read().decode("utf-8"))

    refresh_token = token_data.get("refresh_token")
    if not refresh_token:
        raise RuntimeError(f"未取得 refresh_token，Yahoo 回傳：{token_data}")

    print("\n✅ 授權成功！請將以下 3 個值新增到 GitHub Repo -> Settings -> Secrets and variables -> Actions：\n")
    print(f"  YAHOO_CLIENT_ID     = {client_id}")
    print(f"  YAHOO_CLIENT_SECRET = {client_secret}")
    print(f"  YAHOO_REFRESH_TOKEN = {refresh_token}")
    print("\n（請勿將以上憑證提交到公開 Git 檔案中！）")


if __name__ == "__main__":
    main()
