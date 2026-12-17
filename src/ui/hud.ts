// HUD 的 HTML：同齡人小卡、你的大卡、往天堂條、財報四頁、卡片。只放數字和情境，不加警告或建議（12/03）。
import {
  LAYER_NAME, ageOf, assetIncome, canChoose, debtYearly, dreamMet, expenseMonthly, livingMonthly, metric, passiveMonthly,
  salaryMonthly, sellValue, cashflowMonthly,
} from '../engine/index.ts';
import type { CardSpec, Delta, GameState, OppCat, Player, Tile } from '../engine/index.ts';
import { OPP_CAT_NAME } from '../engine/index.ts';
import { TILE_COLOR, TILE_ICON } from './board.ts';

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export const f1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '').replace(/^-0$/, '0');
export const sg = (v: number) => (v >= 0 ? '+' : '−') + f1(Math.abs(v));
/** 金額（單位萬）：未滿 1 萬寫「6,000 元」，1 萬以上寫「2.5 萬」（12/08 Louis：「付 0.6 萬」改「付 6000 元」） */
export const money = (v: number) => (Math.abs(v) < 1 ? `${Math.round(Math.abs(v) * 10000).toLocaleString('en-US')} 元` : `${f1(Math.abs(v))} 萬`);
export const sgMoney = (v: number) => (v >= 0 ? '+' : '−') + money(v);
export const pct = (v: number) => `${Math.round(v * 100)}%`;
const avChar = (p: Player) => (p.isHuman ? '你' : p.name.slice(-1));
const color = (p: Player) => (p.isHuman ? '#FF5E5E' : p.color);
const layerTag = (p: Player) => (p.alive ? `<span class="lyr L-${p.layer}">${LAYER_NAME[p.layer]}</span>` : '<span class="lyr L-dead">倒下</span>');

/** 你是誰：已婚、孩子幾歲、有沒有自己的房子（12/04 敘事有感：遊戲要記得你是誰） */
export function lifeTags(p: Player, age: number): string[] {
  const out: string[] = [];
  if (p.flags.has('married')) out.push('已婚');
  const born = p.story.find((b) => b.key === 'flag:child');
  if (born) out.push(`孩子 ${Math.max(0, Math.floor(age - born.age))} 歲`);
  if (p.assets.some((a) => a.kind === 'home')) out.push('有房');
  if (!p.employed && !p.retired) out.push('失業中');
  return out;
}
/** 一件事前後身上的數字差多少 */
export function deltaChips(d?: Delta): string[] {
  if (!d) return [];
  const out: string[] = [];
  if (Math.abs(d.cash) >= 0.05) out.push(`現金 ${sgMoney(d.cash)}`);
  if (Math.abs(d.flow) >= 0.05) out.push(`每月 ${sgMoney(d.flow)}`);
  if (Math.abs(d.energy) >= 0.05) out.push(`精力 ${sg(d.energy)}`);
  return out;
}

export function clockText(s: GameState) {
  const age = ageOf(s), a = Math.floor(age), mo = Math.floor((age - a) * 12);
  return `${a} 歲 ${mo} 個月`;
}

export function minisHTML(s: GameState, peek: number, extra: Record<number, string> = {}) {
  const cap = s.content.config.energy.cap, age = ageOf(s);
  // 12/17 Louis：資訊太多 → 同齡人平常只露名字和職業，點一下才看精力、月現金流
  return s.players.slice(1).map((p) => `<button type="button" class="mini glass${peek === p.id ? ' peek' : ''}${p.alive ? '' : ' dead'}" data-peek="${p.id}" aria-label="看${esc(p.name)}">
    <span class="who"><span class="av" style="background:${color(p)}">${esc(avChar(p))}</span><span class="nm">${esc(p.name)}</span>${layerTag(p)}</span>
    ${peek === p.id ? `<span class="bar"><i style="width:${Math.max(0, (p.energy / cap) * 100)}%"></i></span>
    <span class="row tnum"><span>精力 ${f1(p.energy)}</span><span>${sg(cashflowMonthly(p, age, s.settings.pension))}萬/月</span></span>
    <span class="st">${esc([p.job.name, p.status, ...lifeTags(p, age)].join('・'))}</span>` : `<span class="st">${esc(p.job.name)}</span>`}${extra[p.id] ?? ''}</button>`).join('');
}

export function heavenHTML(s: GameState, p: Player) {
  const age = ageOf(s), pas = passiveMonthly(p), e = expenseMonthly(p, age), r = e > 0 ? pas / e : 0;
  if (pas <= 0 && p.layer !== 'heaven') return '';   // 12/17 Louis：還沒有被動收入就先不放這條，等有了再出現
  return `<span>↑ <b>天堂</b></span><span class="bar"><i style="width:${Math.min(100, r * 100)}%"></i></span><span class="tnum">被動 ${f1(pas)}／支出 ${f1(e)} 萬・<b>${pct(r)}</b></span>`;
}

export function meHTML(s: GameState, p: Player) {
  const age = ageOf(s), cap = s.content.config.energy.cap;
  const d = s.content.dreams.find((x) => x.id === p.dreamId)!;
  const met = dreamMet(p, d.conds, age);
  const cf = cashflowMonthly(p, age, s.settings.pension);
  const tags = lifeTags(p, age);
  return `<span class="who"><span class="av" style="background:#FF5E5E">你</span><span class="nm">你・${esc(p.job.name)}・${Math.floor(age)} 歲${tags.length ? `<small class="k">・${esc(tags.join('・'))}</small>` : ''}</span>${layerTag(p)}</span>
    <span class="bar"><i style="width:${Math.max(0, (p.energy / cap) * 100)}%"></i></span>
    <span class="trio tnum">
      <span><span class="k">現金</span><span class="big">${f1(p.cash)} 萬</span></span>
      <span><span class="k">月現金流</span><span class="big">${sg(cf)} 萬</span></span>
      <span><span class="k">精力</span><span class="big">${f1(p.energy)}<small class="k">／${cap}</small></span></span>
    </span>
    <span class="dreamrow"><span class="k">夢想</span><b>${'★'.repeat(d.star)} ${esc(d.name)}</b><span class="dots">${d.conds.map((_, i) => `<i class="${i < met ? 'ok' : ''}"></i>`).join('')}</span><span class="k">${p.dreamDoneAge !== undefined ? '圓夢了' : `${met}/${d.conds.length}`}</span><span class="open">財報 ›</span></span>`;
}

/* ---------- 財報 ---------- */
type Row = { n: string; s?: string; v: string; cls?: string; extra?: string };
const rows = (list: Row[]) => list.map((r) => `<tr class="${r.cls ?? ''}"><td>${esc(r.n)}${r.s ? `<small>${esc(r.s)}</small>` : ''}${r.extra ?? ''}</td><td>${r.v}</td></tr>`).join('');

const moreBtn = (key: string, more: Set<string>) => `<button type="button" class="more" data-more="${key}" aria-expanded="${more.has(key)}">${more.has(key) ? '收起 ▴' : key === 'bs' ? '負債明細・賣資產 ▾' : '看明細 ▾'}</button>`;

export function sheetHTML(s: GameState, p: Player, tab: string, more: Set<string> = new Set()) {
  const age = ageOf(s), pension = s.settings.pension;
  const pas = passiveMonthly(p), e = expenseMonthly(p, age), sal = salaryMonthly(p, age, pension);
  const act = p.assets.filter((a) => a.active).reduce((t, a) => t + assetIncome(a), 0);
  const cf = cashflowMonthly(p, age, pension);
  if (tab === 'pl') {
    const inc = sal + pas + act;
    return `<div class="sum tnum"><div><span>每月收入</span><b>${f1(inc)}</b></div><div><span>每月支出</span><b>${f1(e)}</b></div><div><span>每月結餘</span><b>${sg(cf)}</b></div></div>
    <div class="goal"><div class="row"><b>離天堂（財富自由）</b><span class="tnum">${pct(e > 0 ? pas / e : 0)}</span></div><span class="bar"><i style="width:${Math.min(100, e > 0 ? (pas / e) * 100 : 0)}%"></i></span><span>被動收入 ${f1(pas)} 萬蓋過每月支出 ${f1(e)} 萬，就飛上天堂。</span></div>
    ${moreBtn('pl', more)}${more.has('pl') ? `<table class="ledger"><thead><tr><th>收入（萬/月）</th><th></th></tr></thead><tbody>${rows([
      { n: p.retired ? '退休金' : '薪水', s: p.retired ? '' : p.employed ? p.job.name : '失業中', v: f1(sal) },
      ...p.assets.filter((a) => assetIncome(a) > 0).map((a) => ({ n: a.name, s: a.active ? '副業（要自己顧）' : a.withdraw && a.value * a.withdraw / 12 > a.income ? '被動收入（4% 提領）' : '被動收入', v: f1(assetIncome(a)) })),
      { n: '收入合計', v: f1(inc), cls: 'tot' }])}</tbody></table>
    <table class="ledger"><thead><tr><th>支出（萬/月）</th><th></th></tr></thead><tbody>${rows([
      { n: '生活費', v: f1(livingMonthly(p, age)) },
      ...p.debts.map((d) => ({ n: `${d.name}月付`, s: `年利率 ${f1(d.rate * 100)}%`, v: f1(debtYearly(d) / 12) })),
      { n: '支出合計', v: f1(e), cls: 'tot' }])}</tbody></table>` : ''}`;
  }
  if (tab === 'bs') {
    const A = metric(p, 'netWorth', age) + p.debts.reduce((t, d) => t + d.principal, 0);
    const D = p.debts.reduce((t, d) => t + d.principal, 0);
    return `<div class="sum tnum"><div><span>資產</span><b>${f1(A)}</b></div><div><span>負債</span><b>${f1(D)}</b></div><div><span>淨資產</span><b>${f1(A - D)}</b></div></div>
    <table class="ledger"><thead><tr><th>你有的東西（萬）</th><th></th></tr></thead><tbody>${rows([
      { n: '現金', v: f1(p.cash) },
      ...p.assets.map((a) => {
        const got = sellValue(p, a, s.content.config);
        const can = p.alive && p.cash + got >= 0;
        return { n: a.name, s: assetIncome(a) > 0 ? `每月 +${f1(assetIncome(a))}` : '', v: f1(a.value),
          extra: can && more.has('bs') ? `<br><button type="button" class="sellbtn" data-sell="${a.uid}">賣掉，拿到 ${money(got)}</button>` : '' };
      })])}</tbody></table>
    ${moreBtn('bs', more)}${more.has('bs') ? `<table class="ledger"><thead><tr><th>負債（萬）</th><th></th></tr></thead><tbody>${rows([
      ...p.debts.map((d) => ({ n: d.name, s: `每月付 ${money(debtYearly(d) / 12)}`, v: f1(d.principal) })),
      { n: '負債合計', v: f1(D), cls: 'tot' }])}</tbody></table>
    <p class="note">房子、基金、股份是市值，沒賣掉就不是現金。賣掉照市值九折，綁在上面的貸款先還清。</p>` : ''}`;
  }
  if (tab === 'cf') {
    const L = p.history.at(-1);
    const hist = p.history.slice(-12);
    const max = Math.max(10, ...hist.map((h) => Math.abs(h.saved))), W = 300, H = 100, bw = W / Math.max(6, hist.length);
    const bars = hist.map((h, i) => {
      const bh = Math.max(2, (Math.abs(h.saved) / max) * (H - 32)), x = i * bw + 3, y = H - 16 - bh, last = i === hist.length - 1;
      return `<rect x="${x}" y="${y}" width="${bw - 6}" height="${bh}" rx="2" fill="${h.saved < 0 ? '#A9B4B5' : last ? '#2E9A5B' : '#9CCFB0'}"/>
        <text x="${x + (bw - 6) / 2}" y="${H - 3}" font-size="9" text-anchor="middle" fill="#5B6A6C">${h.age}</text>
        ${last ? `<text x="${x + (bw - 6) / 2}" y="${y - 3}" font-size="9" text-anchor="middle" fill="#1E2A2D" font-weight="700">${f1(h.saved)}</text>` : ''}`;
    }).join('');
    const chart = L ? `<div class="chart"><div class="row"><b style="font-size:12px">每年存下多少（萬）</b><span class="note">最近 ${hist.length} 年</span></div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="每年存下的金額長條圖"><line x1="0" x2="${W}" y1="${H - 16}" y2="${H - 16}" stroke="#D5DCDD"/>${bars}</svg></div>` : '<p class="note">還沒過完第一年。</p>';
    return `${chart}${L ? `<div class="sum tnum"><div><span>${L.age} 歲存下</span><b>${sg(L.saved)}</b></div><div><span>現在現金</span><b>${f1(p.cash)}</b></div></div>` : ''}
    ${moreBtn('cf', more)}${more.has('cf') ? `<table class="ledger"><thead><tr><th>${Math.floor(age)} 歲到現在（萬）</th><th></th></tr></thead><tbody>${rows([
      { n: '年初現金', v: f1(p.yearStartCash) },
      ...p.yearOps.map((o) => ({ n: o.label, v: sg(o.v) })),
      { n: '現在現金', v: f1(p.cash), cls: 'tot' }])}</tbody></table>
    <p class="note">薪水、被動收入、生活費和還款，每滿一歲結算一次。</p>
    ${L ? `<table class="ledger"><thead><tr><th>上一年：${L.age} 歲（萬）</th><th></th></tr></thead><tbody>${rows([
      { n: '年初現金', v: f1(L.startCash) },
      { n: '薪水', v: sg(L.salary) }, { n: '被動收入', s: '租金、配息、分紅', v: sg(L.passive) },
      ...(L.active ? [{ n: '副業', v: sg(L.active) }] : []),
      { n: '生活費', v: sg(-L.living) }, { n: '貸款還款', s: '利息＋本金', v: sg(-L.debtPay) },
      { n: '這一年存下', v: sg(L.saved), cls: 'tot' },
      ...L.ops.map((o) => ({ n: o.label, v: sg(o.v) })),
      { n: '年底現金', v: f1(L.endCash), cls: 'tot' }])}</tbody></table>` : ''}` : ''}`;
  }
  // 夢想
  const d = s.content.dreams.find((x) => x.id === p.dreamId)!;
  const met = dreamMet(p, d.conds, age);
  return `<div class="goal"><div class="row"><b>${'★'.repeat(d.star)} ${esc(d.name)}</b><span>${p.dreamDoneAge !== undefined ? `${Math.floor(p.dreamDoneAge)} 歲圓夢` : `${met}/${d.conds.length}`}</span></div><span>條件同時達到就圓夢，不管你在哪一層。</span></div>
    <div class="cond">${d.conds.map((c) => {
      const v = metric(p, c.m, age), goal = c.ref ? metric(p, c.ref, age) * (c.times ?? 1) : c.v!;
      const ok = dreamMet(p, [c], age) === 1;
      const ratio = c.op === '==' || c.op === '<=' ? (ok ? 1 : 0) : goal > 0 ? Math.min(1, Math.max(0, v / goal)) : ok ? 1 : 0;
      return `<div class="row"><span>${ok ? '✅' : '⬜'} ${esc(c.label)}</span><span class="tnum">${f1(v)}／${f1(goal)}</span></div><span class="bar"><i style="width:${ratio * 100}%;background:${ok ? '#2E9A5B' : '#F2B53C'}"></i></span>`;
    }).join('')}</div>
    <table class="ledger"><thead><tr><th>同齡人的夢想</th><th></th></tr></thead><tbody>${rows(s.players.slice(1).map((q) => {
      const qd = s.content.dreams.find((x) => x.id === q.dreamId)!;
      return { n: q.name, s: `${q.job.name}・${qd.name}`, v: q.dreamDoneAge !== undefined ? `${Math.floor(q.dreamDoneAge)} 歲圓夢` : `${dreamMet(q, qd.conds, age)}/${qd.conds.length}` };
    }))}</tbody></table>
    <p class="note">只比自己有沒有圓夢，不排名次。</p>`;
}

/* ---------- 卡片 ---------- */
export const TILE_LABEL: Partial<Record<Tile, string>> = { opp: '機會', big: '大機會', life: '人生', rest: '休息／衝刺', exit: '出口', adv: '逆境', radv: '逆境', hadv: '逆境', storm: '風雨', aware: '覺察', mkt: '行情' };
const TILE_INFO: [Tile, string][] = [
  ['opp', '投資機會。先挑一類（副業、金融、企業、房地產），再翻一張牌'],
  ['life', '人生大事：進修、升遷、結婚、生小孩……要你選'],
  ['rest', '告一段落：休息回精力，還是衝刺拿獎金'],
  ['mkt', '市場消息：股市、房市漲跌，影響你手上的資產'],
  ['aware', '生活裡的一個提醒，停下來想一下'],
  ['storm', '生病、東西壞了，花一點錢或精力；偶爾是大逆境，掉進地獄'],
  ['adv', '地獄才有：更難熬的日子，扣錢、扣精力'],
  ['big', '天堂才有：金額大、報酬高'],
  ['exit', '地獄才有：踩到就回人間'],
];
/** 怎麼玩（12/08：給第一次玩的朋友；只講規則，不教怎麼選） */
const RULES = (end: number) => [
  end >= 70 ? '輪流走：你先走，再換三位同齡人。時間只在大家都走完才往前，你可以慢慢看。22 歲到 70 歲大約 30 分鐘。' : `輪流走：你先走，再換三位同齡人，你可以慢慢看。試玩版從 22 歲玩到 ${end} 歲，大約 10 分鐘。`,
  '輪到你時，點右下角的骰子往前走。你選完，同齡人才一位一位走，頭上會寫他做了什麼。',
  '踩到格子就翻一張牌：有的直接發生，有的要你選。還沒選之前，你不會往前走。',
  '看三個數字：現金（付不出來會自動借高利信貸）、月現金流（每個月多了還是少了）、精力（做事要花，透支太多會過勞倒下）。',
  '三層世界：被動收入蓋過支出，就飛上天堂；遇到大逆境會掉進地獄，撐過去或踩到出口就回人間。',
  '開局選一個夢想，條件全部達到就圓夢。點下面的「財報」看進度。',
];
export function rulesHTML(end = 70) { return `<ol class="rules">${RULES(end).map((r) => `<li>${esc(r)}</li>`).join('')}</ol>`; }
/** 格子圖例：顏色對應什麼格子（只說明格子，不教怎麼選） */
export function legendHTML(end = 70) {
  return `<h3>怎麼玩</h3>${rulesHTML(end)}<h3>格子是什麼</h3><ul>${TILE_INFO.map(([t, d]) => `<li><i style="background:${TILE_COLOR[t]}">${TILE_ICON[t] ?? ''}</i><b>${TILE_LABEL[t]}</b><span>${esc(d)}</span></li>`).join('')}</ul>`;
}

/* ---------- 抽卡：每一格都先出一張牌背，翻過來才看到發生什麼（12/04 Louis：每一步都要有存在感） ---------- */
const tileColor = (t?: Tile) => (t ? TILE_COLOR[t === 'radv' || t === 'hadv' ? 'adv' : t] : undefined) ?? '#7A8889';
/** 牌面插圖（12/08 基礎美術）：照標題挑一個圖，挑不到就用格子／類別的圖示。先後有差：前面的先比對 */
const ART: [RegExp, string][] = [
  [/好幾週沒休息|連續加班/, '😵'], [/離婚|分手|吵架/, '💔'], [/伴郎|婚禮|婚紗/, '💐'], [/結婚|紀念日|另一半/, '💍'],
  [/住院|重病|大病|肺炎|醫生|醫院|義診|牙醫|長照|日照中心|傷病/, '🏥'], [/生小孩|孩子|幼兒|托嬰|安親|零用錢/, '🧒'],
  [/受傷|身體跟不上/, '🩹'], [/車禍|車子|洗車|汽車|計程車|車業/, '🚗'], [/詐騙|冒充|偷刷/, '🎭'], [/錢包|證件/, '👛'],
  [/國稅局|報稅|查帳|查核|罰單/, '🧾'], [/失火/, '🔥'], [/裁員|降職|減薪/, '📦'],
  [/倒了|下跌|變少|變冷|物價|漲房租|出了狀況/, '📉'], [/上漲|變多|變熱|降息|好消息/, '📈'],
  [/朋友推薦|股份|私募|基金|黃金|定存|連動債|借貸|金控/, '💹'],
  [/健身|運動|太極/, '🏃'], [/進修|學習|專班|補習|家教|日語|語言/, '📚'],
  [/升遷|主管|考核|獵頭|簡報|任務|專案|案子|工作/, '💼'],
  [/房|公寓|透天|宿舍|店面|旅社|都更|大樓/, '🏠'], [/咖啡|早午餐|豆花|麵館|壽司|火鍋|便當|滷味|小酒館|麵包/, '🍜'],
  [/旅|度假|露營|溫泉|峇里島|朝聖|離島|導覽/, '✈️'],
  [/看展|作品|插畫|設計|logo|剪片|修圖|攝影|電影|有聲書|直播|電子報|主持|分享/, '🎨'],
  [/休息|喘口氣|告一段落|忙完|上線/, '☕'],
  [/正念|專注|感受|煩惱|對自己好|一件事|優先順序|拆解|目標|想做的事|第一步|承諾|說清楚|慶祝/, '🧘'],
  [/朋友|合拍|一起玩|聊/, '🫶'],
];
function artHTML(title: string, color: string, fallback: string) {
  const ic = ART.find(([re]) => re.test(title))?.[1] ?? fallback;
  return `<div class="art" style="--c:${color}" aria-hidden="true"><span>${ic}</span></div>`;
}
/** 牌背：格子的顏色和圖案 */
export function backHTML(t?: Tile) {
  return `<div class="cback" style="--c:${tileColor(t)}"><span class="ic">${t ? TILE_ICON[t] ?? '🂠' : '🂠'}</span><b>${t ? TILE_LABEL[t] ?? '' : ''}</b><small>人生流</small></div>`;
}
/** 不用選的牌翻過來：發生什麼事、你的數字變了多少 */
export function revealHTML(t: Tile | undefined, title: string, text: string, label?: string, delta?: Delta, band?: string) {
  const chips = [...(label ?? '').split('，').map((x) => x.trim()).filter(Boolean), ...deltaChips(delta)];
  return `<div class="band" style="background:${tileColor(t)}"><span>${band ? esc(band) : `${t ? TILE_ICON[t] ?? '' : ''} ${t ? TILE_LABEL[t] ?? '' : ''}`}</span></div>
    ${artHTML(title, tileColor(t), (t && TILE_ICON[t]) || '✨')}
    <div class="gbody"><h3>${esc(title)}</h3><p>${esc(text)}</p>${chips.length ? `<div class="chips">${chips.map((c) => `<span>${esc(c)}</span>`).join('')}</div>` : ''}<small class="tap">點一下收起來</small></div>`;
}

const CAT_LOOK: Record<OppCat, { icon: string; color: string; desc: string }> = {
  side: { icon: '🛠️', color: '#E8833A', desc: '用下班時間，多賺一份' },
  fin: { icon: '📈', color: '#3C7FC9', desc: '股票、ETF、債券' },
  biz: { icon: '🏪', color: '#8463C9', desc: '入股、合夥、頂店' },
  estate: { icon: '🏠', color: '#2F9A62', desc: '買房出租、車位' },
};
/** 機會格三選一：類別牌背（時間另外填進 data-clock，HTML 不變才不會一直重播發牌動畫） */
export function pickHTML(pick: OppCat[], tile: Tile) {
  return `<div class="band" style="background:${TILE_COLOR[tile] ?? '#4FB477'}"><span>${TILE_LABEL[tile] ?? ''}格・${pick.length === 3 ? '三選一' : `${pick.length} 選 1`}</span><span class="clock tnum" data-clock></span></div>
    <div class="gbody"><div class="picks">${pick.map((c, i) => `<button type="button" class="pk" data-pick="${i}" style="--c:${CAT_LOOK[c].color};--d:${i * 0.09}s"><span class="ic">${CAT_LOOK[c].icon}</span><b>${OPP_CAT_NAME[c]}</b><small>${CAT_LOOK[c].desc}</small></button>`).join('')}</div></div>`;
}

/** 選項當下就發生的錢和精力（不含幾年後、機率、資產）：牌面本身的數字 */
function direct(o: NonNullable<CardSpec['options']>[number]) {
  let cash = 0, energy = 0;
  for (const e of o.effects ?? []) { if ('cash' in e) cash += e.cash; if ('energy' in e) energy += e.energy; }
  return [
    cash ? `${cash < 0 ? '付' : '拿到'} ${money(cash)}` : '',
    energy ? `精力 ${energy < 0 ? '−' : '+'}${Math.abs(energy)}` : '',
  ];
}
export function cardHTML(s: GameState, p: Player, card: CardSpec) {
  // 12/04 Louis：卡上只寫抽到什麼卡（牌面本身的數字），不放「接了之後財報會怎樣」——30 分鐘太短，數字太多只會困惑
  const opts = card.options ?? [];
  const face = (o: (typeof opts)[number]) => {
    const a = o.effects?.flatMap((e) => ('asset' in e ? [e.asset] : 'chance' in e ? e.chance.then.flatMap((x) => ('asset' in x ? [x.asset] : [])) : []))[0];
    return [
      // 12/08 Louis：房地產、金融要寫價格 → 有貸款（總價和自付不同）就寫總價；沒貸款的投資，付的就是價格
      a?.debt && a.value > 0 ? `總價 ${money(a.value)}` : '',
      o.cost?.cash ? `${a?.debt ? '自備' : a && a.value > 0 && a.kind !== 'side' ? '買進' : '付'} ${money(o.cost.cash)}` : '',
      a?.debt ? `貸款 ${money(a.debt.principal)}` : '',
      a && a.income > 0 ? `每月 +${money(a.income)}` : '',
      o.cost?.energy ? `精力 ${o.cost.energy > 0 ? '−' : '+'}${Math.abs(o.cost.energy)}` : '',
      // 12/08：人生卡的錢和精力寫在 effects（不是 cost）→ 牌面也要寫出來，第一次玩的人才知道要付什麼
      ...direct(o),
    ].filter(Boolean).join('・');
  };
  return `<div class="band" style="background:${card.cat ? CAT_LOOK[card.cat].color : TILE_COLOR[card.tile] ?? '#4FB477'}"><span>${TILE_LABEL[card.tile] ?? ''}格${card.cat ? `・${CAT_LOOK[card.cat].icon} ${OPP_CAT_NAME[card.cat]}` : ''}</span><span class="clock tnum" data-clock>${clockText(s)}</span></div>
    ${artHTML(card.title, card.cat ? CAT_LOOK[card.cat].color : TILE_COLOR[card.tile] ?? '#4FB477', card.cat ? CAT_LOOK[card.cat].icon : TILE_ICON[card.tile] ?? '✨')}
    <div class="gbody"><h3>${esc(card.title)}</h3><p>${esc(card.text)}</p>
      <div class="acts">${opts.map((o, i) => {
        const c = canChoose(s, i);
        const pass = (o.tags ?? []).includes('pass');
        const sub = [face(o), c.ok ? '' : c.why ?? ''].filter(Boolean).join('｜');
        return `<button type="button" data-opt="${i}" class="${pass ? '' : 'go'}"${c.ok ? '' : ' disabled'}>${esc(o.label)}${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
      }).join('')}</div></div>`;
}
