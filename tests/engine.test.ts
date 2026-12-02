import { describe, expect, it } from 'vitest';
import { loadContent } from '../scripts/lib/loadContent.ts';
import {
  createGame, advance, drain, roll, choose, canChoose, sell, repay, runToEnd, results, makeClock, validate,
  passiveMonthly, expenseMonthly, salaryMonthly,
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
    p.assets.push({ uid: 999, name: '測試收租', kind: 'property', value: 100, income: 50, workload: 0, active: false, boughtAge: 22, cost: 100 });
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
