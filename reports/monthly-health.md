# 月度 Owen × Maya 架構與體驗健檢報告

- 產生時間：2027-01-01 10:46 (TST)
- **Owen 核心首屏 Gzip 體積**：**241.6 KB** / 預算 400 KB（✅ PASS）
- **Maya 手機 390px E2E**：✅ `e2e_smoke_test.py` 通過（零水平溢位）

## 核心檔案體積明細
| 檔案 | Raw (KB) | Gzip (KB) |
| :--- | ---: | ---: |
| `docs/app.js` | 616.3 | 152.1 |
| `docs/styles.css` | 64.7 | 11.9 |
| `docs/index.html` | 10.4 | 3.1 |
| `docs/js/roster-utils.js` | 4.6 | 1.5 |
| `docs/js/share-codec.js` | 2.8 | 1.0 |
| `docs/js/dvp-momentum.js` | 6.3 | 2.0 |
| `docs/js/start-sit-engine.js` | 9.6 | 3.2 |
| `docs/data/league-data.json` | 321.6 | 39.3 |
| `docs/data/pregame-status.json` | 114.9 | 23.3 |
| `docs/data/nba-dvp.json` | 25.1 | 4.4 |

## 預測回測趨勢（`eval-log.json`）
- 已累積結算回測週數：**0** 筆（基準快照週次：[10]）
