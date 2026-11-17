# 人生流｜基礎版

手機優先、用網頁連結分享的單人人生模擬遊戲。

## 結構

```
content/        遊戲內容（YAML 資料檔）── 新增卡片只改這裡
src/engine/     規則引擎（純邏輯，不碰畫面）
src/ui/         手機畫面、合成音效、分享圖卡
scripts/        終端機工具
tests/          引擎單元測試
docs/           內容撰寫說明
```

## 指令

```bash
npm install          # 第一次使用
npm run check        # 檢查資料檔
npm run life -- 小明 abc   # 在終端機跑一條人生（名字、種子）
npm test             # 引擎單元測試
npm run sim          # 模擬 1000 條人生，報告存到 reports/模擬報告.md
npm run dev          # 開發伺服器（會印出區網網址，手機連同一個 Wi-Fi 可直接開）
npm run build        # 建置靜態網站到 dist/
```

需要 Node 23.6 以上（直接執行 TypeScript）。npm 快取放在本資料夾的 `.cache/`。

新增內容請看 [docs/內容撰寫說明.md](docs/內容撰寫說明.md)。

## 部署

推送到 `main` 會自動檢查內容、跑測試、建置，並部署到 GitHub Pages（設定在 `.github/workflows/deploy.yml`）。
