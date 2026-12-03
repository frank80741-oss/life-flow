# 卡片資料格式（M7 草稿）

> 這批卡是 Claude 寫的**原創初稿**，數字先求引擎跑得動。W3 會整理到 Notion 給 Louis 審，審完再改回這裡。
> 不照抄實體財富流、現金流的卡片內容與名稱（核心玩法 §12）。

單位：萬元；`income` 是每月。

```yaml
- id: O01            # 唯一代號：O 機會、L 人生、A 逆境、S 小風雨、H 地獄逆境、M 行情、W 覺察、R 休息、B 大機會、X 出口
  tile: opp          # opp 機會｜life 人生｜adv 逆境（人間，掉進地獄）｜storm 小風雨（人間，留在人間）｜hadv 地獄裡的逆境｜mkt 行情｜aware 覺察（可以只有 text）｜rest 休息／年終｜big 大機會｜exit 出口
  ages: [22, 64]     # 可選：幾歲到幾歲會抽到
  needs: [employed]  # 可選：employed、unemployed、has:home、!has:home、flag:X、!flag:X、cash>=100
  title: 標題
  text: 一兩句情境
  options:           # 要玩家選的卡；沒有 options 就是自動結算，用 effects
    - label: 按鈕文字
      cost: { cash: 10, energy: 1 }
      effects: [ ... ]
      tags: [invest]   # 給電腦判斷用：invest 投資、pass 不接、rest 休假、bonus 拚年終、fun 享受、safe 保守、career 事業、care 照顧家人
```

效果（`effects` 每一項一個動作）：

| 動作 | 寫法 | 意思 |
|---|---|---|
| 現金 | `{ cash: -5 }` | 加減現金 |
| 現金比例 | `{ cashPct: -0.2 }` | 現金少 20%（逆境不要用：會懲罰有存錢的人） |
| 幾個月支出 | `{ cashMonths: -3 }` | 現金少 3 個月的總支出（逆境用這個） |
| 精力 | `{ energy: -3 }` | 加減精力 |
| 資產 | `{ asset: { name, kind, value, income, workload, active, vol, drift, debt: { principal, years, rate } } }` | 買進一項資產，可附一筆貸款；drift＝這項資產自己的年漲幅。fund、stock 照 4% 提領算收入 |
| 負債 | `{ debt: { name, principal, years, rate } }` | 新增一筆貸款，錢進現金 |
| 加減薪 | `{ salaryPct: { v: 0.15, years: 2 } }` | 沒寫 years 就是永久 |
| 生活費 | `{ living: { v: 0.3, years: 3 } }` | 每月生活費加減 |
| 精力負荷 | `{ load: { v: 1, years: 5 } }` | 每年多扣幾點精力 |
| 自己的投資漲跌 | `{ market: { kinds: [fund, stock], pct: 0.15 } }` | |
| 失業 | `{ unemployed: true }` | 停薪，離開地獄時恢復 |
| 離開地獄 | `{ exit: true }` | |
| 旗標 | `{ flag: insured }` | 記一件事（例如有保險） |
| 休假骰 | `{ restRoll: true }` | 擲一顆骰，點數＝加幾點精力 |
| 拚年終 | `{ bonus: true }` | 現金＋1.5 個月薪水、精力 −2 |
| 之後才發生 | `{ delay: { years: 2, then: [ ... ] } }` | |
| 機率 | `{ chance: { p: 0.3, then: [ ... ], else: [ ... ] } }` | |

資產種類 `kind`：fund 基金、stock 股票、bond 債券、property 出租房地產、home 自住房、business 生意、side 副業（收入不算被動）、car 車。

**寫卡原則（12/03 Louis 定）**：遊戲中不提醒、不引導。`text`、`label` 只寫情境和代價，不寫優劣、不解釋為什麼、不暗示哪個比較好（劇中人物的說法可以，例如同事推銷）。教訓留到結局復盤。
