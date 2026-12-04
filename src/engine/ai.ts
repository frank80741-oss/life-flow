// 電腦同齡人怎麼選卡：看數字（現金、精力、報酬率）＋個性（敢冒險、愛休假、愛花錢…）。
// 模擬時「你」也用這套，個性用 characters.yaml 的 you。
import type { CardSpec, Config, Content, Effect, OptionSpec, Player } from './types.ts';
import type { Rng } from './rng.ts';
import { activeMods, expenseMonthly, regenFor, salaryMonthly, specIncome } from './finance.ts';

/** 這個選項大概會讓每月收入變多少（扣掉新貸款月付） */
export function deltaIncome(p: Player, effects: Effect[] | undefined, age: number, pension: number, cfg?: Config): number {
  let d = 0;
  for (const e of effects ?? []) {
    if ('asset' in e) {
      d += specIncome(e.asset, cfg);
      if (e.asset.debt) d -= (e.asset.debt.principal / e.asset.debt.years + e.asset.debt.principal * e.asset.debt.rate) / 12;
    } else if ('salaryPct' in e) d += e.salaryPct.v * salaryMonthly(p, age, pension);
    else if ('living' in e) d -= e.living.v;
    else if ('debt' in e) d -= (e.debt.principal / e.debt.years + e.debt.principal * e.debt.rate) / 12;
    else if ('delay' in e) d += deltaIncome(p, e.delay.then, age, pension, cfg) * 0.7;
    else if ('chance' in e) d += e.chance.p * deltaIncome(p, e.chance.then, age, pension, cfg);
  }
  return d;
}

function energyHit(o: OptionSpec): number {
  let v = o.cost?.energy ?? 0;
  for (const e of o.effects ?? []) if ('energy' in e && e.energy < 0) v -= e.energy;
  for (const e of o.effects ?? []) if ('bonus' in e) v += 2;
  return v;
}
function workload(o: OptionSpec): number {
  let v = 0;
  for (const e of o.effects ?? []) {
    if ('asset' in e) v += e.asset.workload ?? 0;
    if ('load' in e) v += e.load.v;
  }
  return v;
}
/** 期望的資產價值（有機率的用期望值） */
function valueGain(effects: Effect[] | undefined): number {
  let v = 0;
  for (const e of effects ?? []) {
    if ('asset' in e) v += e.asset.value - (e.asset.debt?.principal ?? 0);
    if ('chance' in e) v += e.chance.p * valueGain(e.chance.then) + (1 - e.chance.p) * valueGain(e.chance.else);
  }
  return v;
}

/** 機會格三選一：電腦依各類卡的張數抽（等於從全部機會卡裡隨機一張，模擬數字跟沒分類時一樣）。
 *  試過「挑最想要的類別」：電腦會一直挑副業（便宜、看起來報酬高），倒下暴增，所以不用。 */
export function pickCategory(offer: CardSpec[][], rng: Rng): number {
  const idx = offer.map((_, i) => i);
  return rng.weighted(idx, (i) => offer[i]!.length);
}

export function decide(p: Player, card: CardSpec, age: number, content: Content, pension: number, rng: Rng): number {
  const opts = card.options ?? [];
  let best = -1, bestU = -Infinity;
  utilities(p, card, age, content, pension).forEach((u0, i) => {
    if (u0 === -Infinity) return;
    const u = u0 + rng.gauss() * 0.3;
    if (u > bestU) { bestU = u; best = i; }
  });
  if (best < 0) {
    // 全部都不行：選最便宜、精力扣最少的那個
    const pass = opts.findIndex((o) => (o.tags ?? []).includes('pass'));
    if (pass >= 0) return pass;
    let cheapest = 0, c = Infinity;
    opts.forEach((o, i) => { const k = (o.cost?.cash ?? 0) + energyHit(o) * 5; if (k < c && (o.cost?.cash ?? 0) <= p.cash) { c = k; cheapest = i; } });
    return cheapest;
  }
  return best;
}

/** 每個選項有多想要（不含隨機；付不起、精力撐不住＝-Infinity） */
function utilities(p: Player, card: CardSpec, age: number, content: Content, pension: number): number[] {
  const T = p.traits;
  const floor = T.energyFloor ?? content.config.ai.energyFloor;
  const exp = expenseMonthly(p, age);
  const opts = card.options ?? [];
  const cfg = content.config;
  // 照現在的負荷，明年精力會淨增多少（5 年後的回補會變少，用比較保守的那個）
  const load = (p.employed && !p.retired ? cfg.energy.jobLoad : 0) + p.assets.reduce((t, a) => t + a.workload, 0) + activeMods(p, 'load', age);
  const yearlyNet = Math.min(regenFor(age, cfg), regenFor(age + 5, cfg)) - load;
  return opts.map((o) => {
    const tags = o.tags ?? [];
    const cashCost = o.cost?.cash ?? 0;
    if (cashCost > p.cash) return -Infinity;                         // 付不起
    const eHit = energyHit(o);
    if (eHit > 0 && p.energy - eHit < floor) return -Infinity;        // 精力撐不住
    let u = 0;
    const dInc = deltaIncome(p, o.effects, age, pension, cfg);
    const roi = cashCost > 0 ? (dInc * 12) / cashCost : dInc > 0 ? 0.3 : 0;
    const vg = valueGain(o.effects);
    if (tags.includes('pass')) u += (1 - T.take) * 0.6;
    if (tags.includes('invest')) {
      u += (T.take - 0.35) + roi * 8 * (0.6 + T.risk);
      if (cashCost > 0) u += ((vg - cashCost) / cashCost) * 0.8 * T.risk;
      if (T.roiMin !== undefined && roi < T.roiMin && !tags.includes('risky')) u -= 1.5;
    }
    if (tags.includes('risky')) u += (T.risk - 0.55) * 2.5;
    if (tags.includes('leverage')) u += (T.leverage - 0.5) * 1.5;
    if (tags.includes('safe')) u += (0.5 - T.risk) * 0.6;
    if (tags.includes('career')) u += T.take * 0.8 + T.risk * 0.3 - 0.4 + dInc * 0.3;
    if (tags.includes('fun')) u += T.spend * 1.2 - 0.3;
    if (tags.includes('care')) u += 0.3 + (p.charId === 'de' ? 0.8 : 0);
    if (tags.includes('rest')) u += T.restBias * 2 + (p.energy < 12 ? 1.5 : 0);
    if (tags.includes('bonus')) u += (1 - T.restBias) * 2 - (p.energy < floor + 3 ? 2 : 0);
    // 預備金：花完剩不到想留的月數
    if (cashCost > 0 && p.cash - cashCost < T.buffer * exp) u -= (1 - T.risk) * 1.2 + T.buffer / 8;
    // 每年都要扣精力的東西
    const w = workload(o);
    u -= w * 0.35 * (1 - T.take);
    if (w > 0 && yearlyNet - w < 0) u -= (1.5 + (w - yearlyNet)) * (1 - T.risk * 0.5);
    if (eHit > 0) u -= (eHit / Math.max(4, p.energy)) * (1 - T.take);
    return u;
  });
}
