# Helldivers 2 專案 AI 協作規則（AGENTS.md）

本檔案為 `D:\antigravity\helldiver 2` 工作區的常駐規則，所有在本專案協助開發與研究的 AI 均須遵守。

---

## 1. 節省額度與大檔案讀取限制（嚴格遵守）
- **禁止整份讀取大型資料檔或打包檔**，包含但不限於：
  - `data/bundle.js`
  - `data/weapons.json`
  - `data/enemies.json`
  - `data/stratagems.json`、`data/throwables.json`（未來新增之大型資料檔）
  - 暫存資料夾內之大型 Wiki 原始下載 JSON / HTML
- **正確查詢方式**：
  - 確認欄位結構：只讀取檔案**前 30～50 行**（例如使用 `StartLine`/`EndLine`）。
  - 查詢特定武器、敵人、統計數字或驗證資料：一律使用 **PowerShell 單行指令或小腳本**篩選並只輸出精簡結果。
- **資料抓取一律腳本化**：從 `helldivers.wiki.gg` 或其他來源抓取多筆資料時，一律撰寫並執行 `scripts/*.ps1` 在本地完成解析與輸出，**不要**把大量原始網頁內容讀進對話上下文人工抄寫。

---

## 2. 資料分離與版本更新原則
- **自動同步檔 vs 人工維護檔必須分離**：
  - 自動抓取檔：`data/weapons.json`、`data/enemies.json`、`data/stratagems.json`、`data/throwables.json`（可隨時重跑爬蟲腳本覆蓋更新）。
  - 人工維護檔：`data/stratagem_tags.json`（功能性戰術標籤，如煙霧脫戰、噴射背包機動、哨戒斷後）、`data/zh_names.json`（繁體中文譯名對照表）、`data/armor_chains.json`（破甲解鎖對照表）、`data/rating_overrides.json`（評分微調覆寫）。**爬蟲腳本禁止覆蓋人工維護檔。**
- **MediaWiki API 禮儀**：呼叫 `helldivers.wiki.gg` API 時，請帶上自訂 `User-Agent`（例如 `HD2CalcResearch/1.0`）並在多批次請求間加入短暫延遲（~0.8s），避免觸發 `ratelimited`；圖片網址優先使用直接規則 `https://helldivers.wiki.gg/images/<Filename>` 減少不必要 API 呼叫。
- **離線打包同步**：每次更新任何 `data/*.json` 後，記得執行 `scripts/sync_bundle.ps1` 重新產生 `data/bundle.js`，確保本機雙擊 `index.html` 可離線正常運作。

---

## 3. 開發、備份與溝通習慣
- **重大更新前先做快照備份（嚴格遵守）**：每次進行明顯功能更新、計算引擎重構、或大規模資料改動前，AI 須主動執行 `scripts/backup_snapshot.ps1 -Tag "<簡短描述>"`，將核心程式碼與設定檔（不含大型 `assets/images/` 與可重生的 `bundle.js`）壓縮備份至 `backups/` 資料夾；**禁止主動刪除歷史備份**。
- 使用**繁體中文**溝通與撰寫介面文字、註解。
- 測試回報之零星 Bug 若使用者要求先暫存，統一記錄於 [bugs/BUGS.md](./bugs/BUGS.md)（可放截圖於 `bugs/` 資料夾，`deploy_github.ps1` 不會上傳該資料夾），待使用者指示再批次修復與推送。
- 動工新功能前，先查閱 [PLAN.md](./PLAN.md) 確認已定案的設計規格（例如：配裝模擬以八維雷達圖呈現打法定位，不做無意義的單一總分排名）。
- 未經使用者明確指令，不主動進行大規模網路抓取或重構，以免消耗額度。
