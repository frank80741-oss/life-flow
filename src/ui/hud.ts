// HUD 的 HTML：同齡人小卡、你的大卡、往天堂條、財報四頁、卡片。只放數字和情境，不加警告或建議（12/03）。
import {
  LAYER_NAME, ageOf, assetIncome, canChoose, debtYearly, dreamMet, expenseMonthly, livingMonthly, metric, passiveMonthly,
  previewOption, salaryMonthly, sellValue, snapshot, cashflowMonthly,
} from '../engine/index.ts';
import type { CardSpec, GameState, Player, Tile } from '../engine/index.ts';
import { TILE_COLOR } from './board.ts';

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export const f1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '').replace(/^-0$/, '0');
export const sg = (v: number) => (v >= 0 ? '+' : '−') + f1(Math.abs(v));
export const pct = (v: number) => `${Math.round(v * 100)}%`;
const avChar = (p: Player) => (p.isHuman ? '你' : p.name.slice(-1));
const color = (p: Player) => (p.isHuman ? '#FF5E5E' : p.color);
const layerTag = (p: Player) => (p.alive ? `<span class="lyr L-${p.layer}">${LAYER_NAME[p.layer]}</span>` : '<span class="lyr L-dead">倒下</span>');

export function clockText(s: GameState) {
  const age = ageOf(s), a = Math.floor(age), mo = Math.floor((age - a) * 12);
  return `時間照走・${a} 歲 ${mo} 個月`;
}

export function minisHTML(s: GameState, peek: number, extra: Record<number, string> = {}) {
  const cap = s.content.config.energy.cap, age = ageOf(s);
  return s.players.slice(1).map((p) => `<button type="button" class="mini glass${peek === p.id ? ' peek' : ''}${p.alive ? '' : ' dead'}" data-peek="${p.id}" aria-label="看${esc(p.name)}">
    <span class="who"><span class="av" style="background:${color(p)}">${esc(avChar(p))}</span><span class="nm">${esc(p.name)}</span>${layerTag(p)}</span>
    <span class="bar"><i style="width:${Math.max(0, (p.energy / cap) * 100)}%"></i></span>
    <span class="row tnum"><span>精力 ${f1(p.energy)}</span><span>${sg(cashflowMonthly(p, age, s.settings.pension))}萬/月</span></span>
    <span class="st">${esc(p.job.name)}・${esc(p.status)}</span>${extra[p.id] ?? ''}</button>`).join('');
}

export function heavenHTML(s: GameState, p: Player) {
  const age = ageOf(s), pas = passiveMonthly(p), e = expenseMonthly(p, age), r = e > 0 ? pas / e : 0;
  return `<span>↑ <b>天堂</b></span><span class="bar"><i style="width:${Math.min(100, r * 100)}%"></i></span><span class="tnum">被動 ${f1(pas)}／支出 ${f1(e)} 萬・<b>${pct(r)}</b></span>`;
}

export function meHTML(s: GameState, p: Player) {
  const age = ageOf(s), cap = s.content.config.energy.cap;
  const d = s.content.dreams.find((x) => x.id === p.dreamId)!;
  const met = dreamMet(p, d.conds, age);
  const cf = cashflowMonthly(p, age, s.settings.pension);
  return `<span class="who"><span class="av" style="background:#FF5E5E">你</span><span class="nm">你・${esc(p.job.name)}・${Math.floor(age)} 歲</span>${layerTag(p)}</span>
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

export function sheetHTML(s: GameState, p: Player, tab: string) {
  const age = ageOf(s), pension = s.settings.pension;
  const pas = passiveMonthly(p), e = expenseMonthly(p, age), sal = salaryMonthly(p, age, pension);
  const act = p.assets.filter((a) => a.active).reduce((t, a) => t + assetIncome(a), 0);
  const cf = cashflowMonthly(p, age, pension);
  if (tab === 'pl') {
    const inc = sal + pas + act;
    return `<div class="sum tnum"><div><span>每月收入</span><b>${f1(inc)}</b></div><div><span>每月支出</span><b>${f1(e)}</b></div><div><span>每月結餘</span><b>${sg(cf)}</b></div></div>
    <table class="ledger"><thead><tr><th>收入（萬/月）</th><th></th></tr></thead><tbody>${rows([
      { n: p.retired ? '退休金' : '薪水', s: p.retired ? '' : p.employed ? p.job.name : '失業中', v: f1(sal) },
      ...p.assets.filter((a) => assetIncome(a) > 0).map((a) => ({ n: a.name, s: a.active ? '副業（要自己顧）' : a.withdraw && a.value * a.withdraw / 12 > a.income ? '被動收入（4% 提領）' : '被動收入', v: f1(assetIncome(a)) })),
      { n: '收入合計', v: f1(inc), cls: 'tot' }])}</tbody></table>
    <table class="ledger"><thead><tr><th>支出（萬/月）</th><th></th></tr></thead><tbody>${rows([
      { n: '生活費', v: f1(livingMonthly(p, age)) },
      ...p.debts.map((d) => ({ n: `${d.name}月付`, s: `年利率 ${f1(d.rate * 100)}%`, v: f1(debtYearly(d) / 12) })),
      { n: '支出合計', v: f1(e), cls: 'tot' }])}</tbody></table>
    <div class="goal"><div class="row"><b>離天堂（財富自由）</b><span class="tnum">被動 ${f1(pas)} ÷ 支出 ${f1(e)} ＝ ${pct(e > 0 ? pas / e : 0)}</span></div><span class="bar"><i style="width:${Math.min(100, e > 0 ? (pas / e) * 100 : 0)}%"></i></span><span>被動收入蓋過每月支出，就飛上天堂。</span></div>`;
  }
  if (tab === 'bs') {
    const A = metric(p, 'netWorth', age) + p.debts.reduce((t, d) => t + d.principal, 0);
    const D = p.debts.reduce((t, d) => t + d.principal, 0);
    return `<div class="sum tnum"><div><span>資產</span><b>${f1(A)}</b></div><div><span>負債</span><b>${f1(D)}</b></div><div><span>淨資產</span><b>${f1(A - D)}</b></div></div>
    <table class="ledger"><thead><tr><th>資產（萬）</th><th></th></tr></thead><tbody>${rows([
      { n: '現金', v: f1(p.cash) },
      ...p.assets.map((a) => {
        const got = sellValue(p, a, s.content.config);
        const can = p.alive && p.cash + got >= 0;
        return { n: a.name, s: assetIncome(a) > 0 ? `每月帶來 +${f1(assetIncome(a))} 萬` : '', v: f1(a.value),
          extra: can ? `<br><button type="button" class="sellbtn" data-sell="${a.uid}">賣掉，拿到 ${f1(got)} 萬</button>` : '' };
      }),
      { n: '資產合計', v: f1(A), cls: 'tot' }])}</tbody></table>
    <table class="ledger"><thead><tr><th>負債（萬）</th><th></th></tr></thead><tbody>${rows([
      ...p.debts.map((d) => ({ n: d.name, s: `每月付 ${f1(debtYearly(d) / 12)} 萬`, v: f1(d.principal) })),
      { n: '負債合計', v: f1(D), cls: 'tot' }])}</tbody></table>
    <p class="note">房子、基金、股份是市值，沒賣掉就不是現金。賣掉照市值九折，綁在上面的貸款先還清。</p>`;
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
    return `<table class="ledger"><thead><tr><th>${Math.floor(age)} 歲到現在（萬）</th><th></th></tr></thead><tbody>${rows([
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
      { n: '年底現金', v: f1(L.endCash), cls: 'tot' }])}</tbody></table>
    <div class="chart"><div class="row"><b style="font-size:12px">每年存下多少（萬）</b><span class="note">最近 ${hist.length} 年</span></div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="每年存下的金額長條圖"><line x1="0" x2="${W}" y1="${H - 16}" y2="${H - 16}" stroke="#D5DCDD"/>${bars}</svg></div>` : '<p class="note">還沒過完第一年。</p>'}`;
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
const TILE_LABEL: Partial<Record<Tile, string>> = { opp: '機會', big: '大機會', life: '人生', rest: '休息／年終', exit: '出口', adv: '逆境', storm: '小風雨', aware: '覺察', mkt: '行情' };

export function cardHTML(s: GameState, p: Player, card: CardSpec) {
  const opts = card.options ?? [];
  const now = snapshot(s, p);
  const cols = opts.map((o, i) => ({ o, i })).filter((x) => !(x.o.tags ?? []).includes('pass'));
  const pv = cols.map((x) => previewOption(s, p, x.o));
  const short = (t: string) => esc(t.replace(/（.*?）/g, '').slice(0, 7));
  const line = (n: string, cur: string, f: (v: (typeof pv)[number]) => string) => `<tr><td>${n}</td><td>${cur}</td>${pv.map((v) => `<td><b>${f(v)}</b></td>`).join('')}</tr>`;
  const table = cols.length ? `<div class="diff"><table class="ledger"><thead><tr><th>接了之後你的財報</th><th>現在</th>${cols.map((x) => `<th>${short(x.o.label)}</th>`).join('')}</tr></thead><tbody>
    ${line('現金', f1(now.cash), (v) => f1(v.cash))}
    ${line('月現金流', sg(now.cashflow), (v) => sg(v.cashflow))}
    ${line('離天堂', pct(now.heaven), (v) => pct(v.heaven))}
    ${line('精力', f1(now.energy), (v) => (v.energyMax !== undefined ? `${f1(v.energy)}–${f1(v.energyMax)}` : f1(v.energy)))}
  </tbody></table></div>` : '';
  const chips = (o: (typeof opts)[number]) => [o.cost?.cash ? `現金 −${f1(o.cost.cash)} 萬` : '', o.cost?.energy ? `精力 −${o.cost.energy}` : ''].filter(Boolean).join('・');
  return `<div class="band" style="background:${TILE_COLOR[card.tile] ?? '#4FB477'}"><span>${TILE_LABEL[card.tile] ?? ''}格</span><span class="clock tnum" data-clock>${clockText(s)}</span></div>
    <div class="gbody"><h3>${esc(card.title)}</h3><p>${esc(card.text)}</p>${table}
      <div class="acts">${opts.map((o, i) => {
        const c = canChoose(s, i);
        const pass = (o.tags ?? []).includes('pass');
        return `<button type="button" data-opt="${i}" class="${pass ? '' : 'go'}"${c.ok ? '' : ' disabled'}>${esc(o.label)}${chips(o) || !c.ok ? `<small>${esc(c.ok ? chips(o) : c.why ?? '')}</small>` : ''}</button>`;
      }).join('')}</div></div>`;
}
