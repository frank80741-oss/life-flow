// 卡片上的「接了之後你的財報」：只算數字，不評好壞（12/03 不提示原則）。
// 有機率的效果用期望值；休假擲骰給範圍。
import type { Effect, GameState, OptionSpec, Player } from './types.ts';
import { cashflowMonthly, expenseMonthly, passiveMonthly, salaryMonthly, specIncome } from './finance.ts';
import { ageOf } from './game.ts';

export interface Snapshot {
  cash: number;
  /** 每月現金流 */
  cashflow: number;
  /** 被動收入 ÷ 每月支出（0–1 以上） */
  heaven: number;
  energy: number;
  /** 有擲骰時精力的上限（休假） */
  energyMax?: number;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

export function snapshot(s: GameState, p: Player): Snapshot {
  const age = ageOf(s), e = expenseMonthly(p, age);
  return { cash: p.cash, cashflow: cashflowMonthly(p, age, s.settings.pension), heaven: e > 0 ? passiveMonthly(p) / e : 0, energy: p.energy };
}

interface Acc { cash: number; passive: number; active: number; expense: number; salary: number; energy: number; energyMax: number }

function walk(s: GameState, p: Player, effects: Effect[] | undefined, w: number, a: Acc) {
  const cfg = s.content.config, age = ageOf(s);
  for (const e of effects ?? []) {
    if ('cash' in e) a.cash += w * e.cash;
    else if ('cashPct' in e) a.cash += w * Math.max(0, p.cash) * e.cashPct;
    else if ('cashMonths' in e) a.cash += w * e.cashMonths * expenseMonthly(p, age);
    else if ('energy' in e) { a.energy += w * e.energy; a.energyMax += w * e.energy; }
    else if ('asset' in e) {
      const inc = specIncome(e.asset, cfg);
      if (e.asset.active) a.active += w * inc; else a.passive += w * inc;
      if (e.asset.debt) a.expense += w * (e.asset.debt.principal / e.asset.debt.years + e.asset.debt.principal * e.asset.debt.rate) / 12;
    } else if ('debt' in e) a.expense += w * (e.debt.principal / e.debt.years + e.debt.principal * e.debt.rate) / 12;
    else if ('salaryPct' in e) a.salary += w * e.salaryPct.v * salaryMonthly(p, age, s.settings.pension);
    else if ('living' in e) a.expense += w * e.living.v;
    else if ('unemployed' in e) a.salary -= w * salaryMonthly(p, age, s.settings.pension);
    else if ('restRoll' in e) { a.energy += w * 1; a.energyMax += w * cfg.energy.restDie; }
    else if ('bonus' in e) {
      a.cash += w * salaryMonthly(p, age, s.settings.pension) * cfg.money.bonusMonths;
      a.energy += w * cfg.money.bonusEnergy; a.energyMax += w * cfg.money.bonusEnergy;
    } else if ('chance' in e) {
      walk(s, p, e.chance.then, w * e.chance.p, a);
      walk(s, p, e.chance.else, w * (1 - e.chance.p), a);
    }
    // delay、load、flag、market、exit、wealthPct：當下財報看不出來，不列
  }
}

/** 選了這個選項之後，你的財報大概會變成怎樣 */
export function previewOption(s: GameState, p: Player, o: OptionSpec): Snapshot {
  const age = ageOf(s);
  const a: Acc = { cash: -(o.cost?.cash ?? 0), passive: 0, active: 0, expense: 0, salary: 0, energy: -(o.cost?.energy ?? 0), energyMax: -(o.cost?.energy ?? 0) };
  walk(s, p, o.effects, 1, a);
  const passive = passiveMonthly(p) + a.passive;
  const expense = expenseMonthly(p, age) + a.expense;
  const cap = s.content.config.energy.cap;
  const energy = r2(Math.min(cap, p.energy + a.energy)), energyMax = r2(Math.min(cap, p.energy + a.energyMax));
  return {
    cash: r2(p.cash + a.cash),
    cashflow: r2(cashflowMonthly(p, age, s.settings.pension) + a.salary + a.passive + a.active - a.expense),
    heaven: expense > 0 ? passive / expense : 0,
    energy,
    energyMax: energyMax !== energy ? energyMax : undefined,
  };
}
