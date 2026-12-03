import { describe, expect, it } from 'vitest';
import { loadContent } from '../scripts/lib/loadContent.ts';
import {
  createGame, advance, drain, roll, choose, canChoose, sell, repay, runToEnd, results, makeClock, validate,
  passiveMonthly, expenseMonthly, salaryMonthly, tileAt, previewOption, snapshot, cashflowMonthly, ageOf,
} from '../src/engine/index.ts';
import type { Content } from '../src/engine/index.ts';

const base = loadContent();
/** 只會踩到「早睡一週」的世界：沒有隨機收支，方便算帳 */
function quiet(): Content {
  const c = structuredClone(base);
  c.config.board.earth = { aware: 1 };
  c.config.board.heaven = { aware: 1 };
  c.config.board.hell = { aware: 1 };
  c.cards = c.cards.filter((x) => x.id === 'W03');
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
    me.pending = { card: base.cards.find((c) => c.id === 'O04')! };
    me.cash = 10;
    expect(canChoose(s, 0).ok).toBe(false);
    expect(choose(s, 0)).toBe(false);
    expect(choose(s, 1)).toBe(true);
    expect(me.pending).toBe(null);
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
    c.cards = base.cards.filter((x) => x.id === 'S03');   // 冷氣壞了：1 個月支出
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
  it('人生風雨難度只換人間的逆境格比重', () => {
    const c = structuredClone(base);
    c.config.difficulty.levels = { ...c.config.difficulty.levels, easy: { name: '簡單', adv: 0.4, storm: 4.6 }, hard: { name: '困難', adv: 1.6, storm: 3.4 } };
    const s = createGame(c, { seed: 'diff', allAI: true, settings: { difficulty: 'hard' } });
    const n = Array.from({ length: 4000 }, (_, i) => tileAt(s, 'earth', i)).filter((t) => t === 'adv').length;
    const e = createGame(c, { seed: 'diff', allAI: true, settings: { difficulty: 'easy' } });
    const m = Array.from({ length: 4000 }, (_, i) => tileAt(e, 'earth', i)).filter((t) => t === 'adv').length;
    expect(n).toBeGreaterThan(m * 2);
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
    c.cards = base.cards.filter((x) => x.id === 'F02');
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
    const card = base.cards.find((x) => x.id === 'O04')!;
    const now = snapshot(s, p), pv = previewOption(s, p, card.options![0]!);
    const loan = (480 / 30 + 480 * 0.022) / 12;
    expect(now.cashflow).toBeCloseTo(cashflowMonthly(p, ageOf(s), s.settings.pension), 2);
    expect(pv.cash).toBeCloseTo(380, 2);
    expect(pv.cashflow).toBeCloseTo(now.cashflow + 1.6 - loan, 2);
    expect(pv.energy).toBe(p.energy - 2);
    expect(pv.heaven).toBeCloseTo(1.6 / (expenseMonthly(p, ageOf(s)) + loan), 3);
  });
});
