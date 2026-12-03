# 人生流｜M7 可玩原型

手機優先的網頁遊戲：你和 3 個電腦同齡人一起從 22 歲活到 70 歲，30 分鐘一局。財商核心＋人生選擇，三層世界（天堂／人間／地獄）。
設計文件在本機的 `參考/`（不進 repo）：`人生流_核心玩法_v1.md`。舊的基礎版保存在 tag `basic-v0.5.0`。

## 結構

```
content/        遊戲資料：config.yaml 數值、jobs.json 12 職業、dreams.yaml 夢想、characters.yaml 6 個同齡人、
                cards/ 卡片（格式看 cards/README.md）、events.yaml 時代事件與長者台詞
src/engine/     遊戲引擎（純邏輯，不碰畫面）：時鐘、棋盤、財務、每歲結算、換層、夢想、電腦決策
src/ui/         手機畫面：board.ts 3D 棋盤（three.js）｜hud.ts 小卡、財報、卡片｜main.ts 開始→一局→結局｜content.ts 讀 content/
scripts/        終端機工具
tests/          引擎測試
```

## 指令

```bash
npm install          # 第一次使用
npm run check        # 檢查 content/ 資料
npm run life -- 42   # 在終端機跑一局（種子 42），加 --detail 看每張卡
npm run sim -- 1000  # 全電腦跑 1000 局，報告存到 reports/模擬報告.md（最上面是目標對照表）
npm run sim -- 400 --quiet --set energy.deathBelow=0   # 暫時改設定試參數，只印目標表
npm run sim -- 1000 --diff hard                       # 人生風雨難度：easy／normal／hard
npm test             # 引擎測試
npm run typecheck    # 型別檢查
npm run dev          # 開發伺服器（手機連同一個 Wi-Fi 可直接開）
                     # 網址參數（自己測試用）：?fast=10 十倍速｜?seed=abc 固定這一局｜?dream=D05 跳過開始畫面｜?debug 在主控台留 __s、__board
```

需要 Node 23.6 以上（直接執行 TypeScript）。

## 部署

推送到 `main` 會自動部署到 GitHub Pages（公開網址）。**M7 期間只在本機跑，推上 main 前先問 Louis。**
