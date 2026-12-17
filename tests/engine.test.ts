import { describe, expect, it } from 'vitest';
import { loadContent } from '../scripts/lib/loadContent.ts';
import {
  createGame, advance, drain, roll, choose, canChoose, sell, repay, runToEnd, results, makeClock, validate,
  oppTurn, nextBeat, myTurnDone, autoResolve, passiveMonthly, expenseMonthly, salaryMonthly, tileAt, previewOption, snapshot, cashflowMonthly, ageOf, pickCat, ringOf,
} from '../src/engine/index.ts';
import type { CardSpec, Content } from '../src/engine/index.ts';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

const base = loadContent();
/** 測試用的固定卡（O04、S03、F02⋯⋯）：12/08 起上線牌組換成改編卡，舊原創初稿不在牌組裡，但測引擎還是用它們 */
const cardsDir = join(import.meta.dirname, '..', 'content', 'cards');
const raw: CardSpec[] = readdirSync(cardsDir).filter((f) => f.endsWith('.yaml')).flatMap((f) => parse(readFileSync(join(cardsDir, f), 'utf8')) ?? []);
/** 只會踩到「早睡一週」的世界：沒有隨機收支，方便算帳 */
function quiet(): Content {
  const c = structuredClone(base);
  c.config.board.earth = { aware: 1 };
  c.config.board.heaven = { aware: 1 };
  c.config.board.hell = { aware: 1 };
  c.cards = raw.filter((x) => x.id === 'W03');
  c.config.eras.enabled = false;
  c.config.difficulty.levels = { normal: { name: '中等', adv: 0, storm: 0 } };
  for (const k of Object.keys(c.config.market) as (keyof typeof c.config.market)[]) c.config.market[k] = { drift: 0, vol: 0 };
  return c;
}

describe('內容', () => {
  it('資料檔沒有問題', () => expect(validate(base)).toEqual([]));
});

describe('時鐘', () => {
  for (const speed of ['even', 'accel'] as const) {
    it(`${speed}：總長 30 分鐘、年紀換算來回一致`, () => {
      const c = makeClock(base.config.time, speed);
      expect(c.total).toBeCloseTo(1800, 5);
      for (const a of [22, 30.5, 47.25, 69.9]) expect(c.ageAt(c.timeAt(a))).toBeCloseTo(a, 6);
    });
  }
  it('漸快：年輕時一年比較長', () => {
    const c = makeClock(base.config.time, 'accel');
    expect(c.yearSeconds(22)).toBeGreaterThan(c.yearSeconds(60));
  });
});

describe('整局', () => {
  it('同一個種子跑出同一局', () => {
    const a = createGame(base, { seed: 'same', allAI: true }); runToEnd(a);
    const b = createGame(base, { seed: 'same', allAI: true }); runToEnd(b);
    expect(results(a)).toEqual(results(b));
  });
  it('全電腦一局跑得完，一歲 4 拍', () => {
    const s = createGame(base, { seed: 'full', allAI: true });
    runToEnd(s);
    const rolls = s.log.filter((e) => e.kind === 'roll');
    expect(s.over).toBe(true);
    expect(rolls.length).toBe(48 * 4);
    expect(new Set(s.players.map((p) => p.job.id)).size).toBe(4);   // 四人職業不重複
  });
});

describe('每歲結算', () => {
  it('現金＋＝月薪×12＋被動−生活費−還款', () => {
    const s = createGame(quiet(), { seed: 'calc', allAI: true, humanJobId: 'pt' });
    const p = s.players[0]!;
    const before = p.cash;
    const expect23 = (salaryMonthly(p, 22, 0.3) + passiveMonthly(p) - expenseMonthly(p, 22)) * 12;
    advance(s, s.clock.timeAt(23) + 0.01);
    const rec = p.history[0]!;
    expect(rec.age).toBe(22);
    expect(rec.saved).toBeCloseTo(expect23, 1);
    expect(p.cash).toBeCloseTo(before + rec.saved, 1);
  });
  it('現金不夠付，自動借 10% 信貸', () => {
    const s = createGame(quiet(), { seed: 'loan', allAI: true });
    const p = s.players[1]!;
    p.cash = -50;
    advance(s, s.clock.timeAt(23) + 0.01);
    expect(p.cash).toBe(0);
    expect(p.debts.some((d) => d.name === '緊急信貸' && d.rate === 0.1)).toBe(true);
  });
  it('被動收入蓋過支出就飛上天堂', () => {
    const s = createGame(quiet(), { seed: 'fly', allAI: true });
    const p = s.players[2]!;
    p.assets.push({ uid: 999, name: '測試收租', kind: 'property', value: 100, income: 50, workload: 0, active: false, boughtAge: 22, cost: 100, withdraw: 0 });
    advance(s, s.clock.timeAt(23) + 0.01);
    expect(p.layer).toBe('heaven');
  });
});

describe('玩家操作', () => {
  it('你沒按擲骰，下一拍對手照走、你那拍沒了', () => {
    const s = createGame(base, { seed: 'manual' });
    advance(s, 0.01);
    expect(s.rollOpen).toBe(true);
    const myPos = s.players[0]!.pos;
    advance(s, s.clock.timeAt(22.25));
    const missed = drain(s).filter((e) => e.kind === 'roll' && e.missed);
    expect(missed.length).toBe(1);
    expect(s.players[0]!.pos).toBe(myPos);
    expect(s.players.slice(1).every((p) => p.pos > 0)).toBe(true);
  });
  it('按擲骰：四人一起走', () => {
    const s = createGame(base, { seed: 'press' });
    advance(s, 0.01);
    expect(roll(s)).toBe(true);
    expect(s.players.every((p) => p.pos > 0)).toBe(true);
    expect(roll(s)).toBe(false);   // 同一拍不能擲兩次
  });
  it('現金不夠的選項不能選', () => {
    const s = createGame(base, { seed: 'card' });
    const me = s.players[0]!;
    me.pending = { card: raw.find((c) => c.id === 'O04')! };
    me.cash = 10;
    expect(canChoose(s, 0).ok).toBe(false);
    expect(choose(s, 0)).toBe(false);
    expect(choose(s, 1)).toBe(true);
    expect(me.pending).toBe(null);
  });
  it('機會格：先三選一類別，再翻那一類的卡', () => {
    const s = createGame(base, { seed: 'pick' });
    const me = s.players[0]!;
    me.pending = { pick: ['side', 'fin', 'estate'], tile: 'opp' };
    expect(choose(s, 0)).toBe(false);   // 還沒翻牌不能選選項
    expect(pickCat(s, 2)).toBe(true);
    expect((me.pending as { card?: { cat?: string } } | null)?.card?.cat).toBe('estate');
    expect(pickCat(s, 0)).toBe(false);
  });
  it('機會卡都有類別，人間四類都有卡', () => {
    const opp = base.cards.filter((c) => c.tile === 'opp');
    expect(opp.every((c) => c.cat)).toBe(true);
    for (const k of ['side', 'fin', 'biz', 'estate']) expect(opp.filter((c) => c.cat === k).length).toBeGreaterThanOrEqual(3);
  });
  it('賣資產：市值 9 折，先還清綁的貸款', () => {
    const s = createGame(quiet(), { seed: 'sell', humanJobId: 'doctor' });
    const me = s.players[0]!;
    const home = me.assets.find((a) => a.kind === 'home')!;
    const loan = me.debts.find((d) => d.assetUid === home.uid)!.principal;
    const cash = me.cash;
    expect(sell(s, 0, home.uid)).toBe(true);
    expect(me.cash).toBeCloseTo(cash + home.value * 0.9 - loan, 2);
    expect(me.debts.some((d) => d.assetUid === home.uid)).toBe(false);
  });
  it('提前還款', () => {
    const s = createGame(quiet(), { seed: 'repay', humanJobId: 'pt' });
    const me = s.players[0]!;
    const d = me.debts[0]!;
    me.cash = 100;
    expect(repay(s, 0, d.uid)).toBe(true);
    expect(me.debts.length).toBe(0);
    expect(me.cash).toBeCloseTo(100 - 24, 2);
  });
});

describe('平衡第一輪（12/03）', () => {
  it('ETF 照 4% 提領：配息不到 4% 也領 4%，多領的從市值扣', () => {
    const s = createGame(quiet(), { seed: 'w4', allAI: true });
    const p = s.players[1]!;
    p.assets = [{ uid: 998, name: '測試 ETF', kind: 'fund', value: 120, income: 0.12, workload: 0, active: false, boughtAge: 22, cost: 120, withdraw: 0.04 }];
    expect(passiveMonthly(p)).toBeCloseTo(0.4, 5);   // 120 × 4% ÷ 12
    advance(s, s.clock.timeAt(23) + 0.01);
    expect(p.assets[0]!.value).toBeCloseTo(120 - (4.8 - 1.44), 2);
  });
  it('小風雨留在人間；錢不夠付只能硬撐，精力多扣 1（記給復盤）', () => {
    const c = quiet();
    c.config.board.earth = {};
    c.config.difficulty.levels = { normal: { name: '中等', adv: 0, storm: 1 } };
    c.cards = raw.filter((x) => x.id === 'S03');   // 冷氣壞了：1 個月支出
    const s = createGame(c, { seed: 'storm', allAI: true });
    const p = s.players[0]!;
    p.cash = 0;
    const e = p.energy;
    advance(s, 0.01);
    expect(p.layer).toBe('earth');
    expect(p.cash).toBeLessThan(0);
    expect(p.energy).toBe(e - 1);
    expect(p.stats.noBuffer).toBe(1);
  });
  it('人生風雨難度只換人間的逆境機率', () => {
    const c = structuredClone(base);
    c.config.difficulty.levels = { ...c.config.difficulty.levels, easy: { name: '簡單', adv: 0.4, storm: 4.6 }, hard: { name: '困難', adv: 1.6, storm: 3.4 } };
    const s = createGame(c, { seed: 'diff', allAI: true, settings: { difficulty: 'hard' } });
    const e = createGame(c, { seed: 'diff', allAI: true, settings: { difficulty: 'easy' } });
    expect(ringOf(s, 'earth').advChance).toBeGreaterThan(ringOf(e, 'earth').advChance * 2);
  });
  it('環狀棋盤：每層 24 格、照比例分、繞圈', () => {
    const s = createGame(base, { seed: 'ring', allAI: true });
    for (const l of ['earth', 'heaven', 'hell'] as const) {
      const r = ringOf(s, l);
      expect(r.tiles.length).toBe(24);
      expect(tileAt(s, l, 3)).toBe(tileAt(s, l, 3 + 24 * 5));
    }
    expect(ringOf(s, 'heaven').tiles).toContain('storm');   // 天堂的逆境藏在風雨格
    expect(ringOf(s, 'heaven').tiles).toContain('big');
    expect(ringOf(s, 'hell').tiles).toContain('exit');
    expect(ringOf(s, 'earth').tiles).not.toContain('adv');
    expect(ringOf(s, 'hell').tiles).toContain('adv');
  });
  it('長者每 5 年只報時（五年又過去了），60 歲加一句時間不多了', () => {
    const s = createGame(quiet(), { seed: 'elder', allAI: true });
    runToEnd(s);
    const said = s.log.filter((e) => e.kind === 'elder').map((e) => (e as { key: string }).key);
    expect(new Set(said)).toEqual(new Set(['fiveYears', 'warn60']));
    expect(said.filter((k) => k === 'fiveYears').length).toBe(9);   // 25、30…65 歲
  });
  it('天堂也有逆境：抽有錢人的問題卡，掉進地獄；離婚財產對半分', () => {
    const c = quiet();
    c.config.board.heaven = { adv: 1 };
    c.cards = raw.filter((x) => x.id === 'F02');
    const s = createGame(c, { seed: 'rich', allAI: true, settings: { youngAdversityHalf: false } });
    const p = s.players[0]!;
    p.layer = 'heaven'; p.cash = 1000;
    p.assets.push({ uid: 997, name: '測試收租', kind: 'property', value: 2000, income: 50, workload: 0, active: false, boughtAge: 22, cost: 2000, withdraw: 0 });
    advance(s, 0.01);
    expect(p.layer).toBe('hell');
    expect(p.cash).toBeCloseTo(500, 1);
    expect(p.assets.at(-1)!.value).toBeCloseTo(1000, 1);
  });
  it('卡片的「接了之後你的財報」：現金扣頭期款、月現金流加租金扣房貸、精力扣掉', () => {
    const s = createGame(quiet(), { seed: 'pv', allAI: true });
    const p = s.players[0]!;
    p.cash = 500;
    const card = raw.find((x) => x.id === 'O04')!;
    const now = snapshot(s, p), pv = previewOption(s, p, card.options![0]!);
    const loan = (480 / 30 + 480 * 0.022) / 12;
    expect(now.cashflow).toBeCloseTo(cashflowMonthly(p, ageOf(s), s.settings.pension), 2);
    expect(pv.cash).toBeCloseTo(380, 2);
    expect(pv.cashflow).toBeCloseTo(now.cashflow + 1.6 - loan, 2);
    expect(pv.energy).toBe(p.energy - 2);
    expect(pv.heaven).toBeCloseTo(1.6 / (expenseMonthly(p, ageOf(s)) + loan), 3);
  });
});

describe('敘事有感（12/04）', () => {
  it('在職專班：選完有場景和數字變化、記進故事；兩年後畢業的結果會回來', () => {
    const c = quiet();
    c.config.board.earth = { life: 1 };
    c.cards = base.cards.filter((x) => x.id === 'L01');
    const s = createGame(c, { seed: 'echo' });
    const p = s.players[0]!;
    p.cash = 100;
    const log: ReturnType<typeof drain> = [];
    let signed = false;
    for (let i = 0; i < 4000 && ageOf(s) < 26; i++) {
      advance(s, 0.5);
      if (p.pending && 'card' in p.pending) choose(s, signed ? 1 : 0), (signed = true);
      if (s.rollOpen) roll(s);
      log.push(...drain(s));
    }
    const card = log.find((e) => e.kind === 'card' && e.pid === 0 && e.option === 0);
    expect(card && card.kind === 'card' && card.after).toBeTruthy();
    expect(card && card.kind === 'card' && card.delta?.cash).toBe(-30);
    expect(p.story.map((b) => b.text)).toContain('報名在職專班');
    const echo = log.find((e) => e.kind === 'echo' && e.pid === 0);
    expect(echo && echo.kind === 'echo' && echo.text).toMatch(/畢業/);
    expect(echo && echo.kind === 'echo' && echo.delta.flow).toBeGreaterThan(0);
  });
  it('同一張卡選了好幾次：同一句回響一生只出現一次（12/08）', () => {
    const c = quiet();
    c.config.board.earth = { life: 1 };
    c.cards = base.cards.filter((x) => x.id === 'L03');
    const s = createGame(c, { seed: 'echo2' });
    s.players[0]!.cash = 100;
    const log: ReturnType<typeof drain> = [];
    for (let i = 0; i < 8000 && ageOf(s) < 45; i++) {
      advance(s, 0.5);
      if (s.players[0]!.pending && 'card' in s.players[0]!.pending) choose(s, 0);
      if (s.rollOpen) roll(s);
      log.push(...drain(s));
    }
    const picks = log.filter((e) => e.kind === 'card' && e.pid === 0 && e.cardId === 'L03').length;
    const echoes = log.filter((e) => e.kind === 'echo' && e.pid === 0 && e.text?.includes('看展'));
    expect(picks).toBeGreaterThan(1);
    expect(echoes.length).toBe(1);
  });
  it('上線牌組：每個「要做的」選項都有選完的場景（12/08）', () => {
    const miss = base.cards.flatMap((k) => (k.options ?? []).filter((o) => !(o.tags ?? []).includes('pass') && !o.after).map((o) => `${k.id}:${o.label}`));
    expect(miss).toEqual([]);
  });
  it('時代事件定下景氣：金融風暴之後股市偏冷', () => {
    const c = structuredClone(base);
    const s = createGame(c, { seed: 'era', allAI: true });
    s.eraPlan = c.eras.filter((e) => e.id === 'E1');
    while (!s.erasDone.has('E1')) { advance(s, 1); drain(s); }
    expect(s.world.equity).toBeLessThan(0);
  });
});

describe('輪流走（12/17）', () => {
  it('你選完之前對手不動；對手一位一位走；走完時間才前進一拍', () => {
    const s = createGame(structuredClone(base), { seed: 'turn', settings: { turnBased: true } });
    expect(nextBeat(s)).toBe(true);          // 第一拍開始
    expect(s.rollOpen).toBe(true);
    expect(oppTurn(s)).toBeNull();            // 你還沒擲
    expect(nextBeat(s)).toBe(false);          // 時間也不走
    const t0 = s.t, pos0 = s.players.map((p) => p.pos);
    roll(s);
    expect(s.players[0]!.pos).toBeGreaterThan(pos0[0]!);
    expect(s.players.slice(1).map((p, i) => p.pos === pos0[i + 1])).toEqual([true, true, true]);
    autoResolve(s);
    expect(myTurnDone(s)).toBe(true);
    const order: number[] = [];
    for (let id = oppTurn(s); id !== null; id = oppTurn(s)) order.push(id);
    expect(order).toEqual([1, 2, 3]);
    expect(s.t).toBe(t0);                     // 整輪走完前時間沒動
    expect(nextBeat(s)).toBe(true);
    expect(s.t).toBeGreaterThan(t0);
    expect(s.rollOpen).toBe(true);
  });
  it('輪流走整局能跑完，結算次數跟即時版一樣', () => {
    const run = (turn: boolean) => {
      const s = createGame(structuredClone(base), { seed: 'full', settings: { turnBased: turn } });
      if (!turn) { runToEnd(s); return s; }
      let guard = 0;
      while (!s.over && guard++ < 5000) {
        nextBeat(s);
        if (s.rollOpen) roll(s);
        autoResolve(s);
        while (oppTurn(s) !== null) { /* 對手一位一位走 */ }
        drain(s);
      }
      return s;
    };
    const a = run(true), b = run(false);
    expect(a.over).toBe(true);
    expect(a.beat).toBe(b.beat);
    expect(results(a).length).toBe(4);
  });
});
