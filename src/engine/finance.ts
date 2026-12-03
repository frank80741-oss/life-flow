// 財務：收支、資產負債、每歲結算要用的數字。單位：萬元；回傳「每月」的都寫 Monthly。
import type { Asset, AssetSpec, Config, Debt, Player } from './types.ts';

const r1 = (v: number) => Math.round(v * 100) / 100;

export function activeMods(p: Player, kind: 'salaryPct' | 'living' | 'load', age: number): number {
  return p.mods.filter((m) => m.kind === kind && (m.untilAge === undefined || age < m.untilAge)).reduce((a, m) => a + m.v, 0);
}

/** 現在的月薪（含加減薪）；失業＝0；退休＝退休金 */
export function salaryMonthly(p: Player, age: number, pension: number): number {
  if (p.retired) return r1(p.baseSalary * pension);
  if (!p.employed) return 0;
  return r1(p.baseSalary * Math.max(0, 1 + activeMods(p, 'salaryPct', age)));
}
/** 這種資產要不要照 4% 提領算（自訂波動的私人股份不算，賣不掉） */
export function withdrawFor(kind: string, vol: number | undefined, cfg: Config): number {
  return vol === undefined && cfg.money.withdrawKinds.includes(kind as never) ? cfg.money.withdrawRate : 0;
}
/** 一項資產每月帶來的錢：配息，或 4% 提領（取高的） */
export function assetIncome(a: Pick<Asset, 'income' | 'value' | 'withdraw'>): number {
  return Math.max(a.income, (a.value * a.withdraw) / 12);
}
/** 卡片上還沒買的資產，每月會帶來多少 */
export function specIncome(a: AssetSpec, cfg?: Config): number {
  return assetIncome({ income: a.income, value: a.value, withdraw: cfg ? withdrawFor(a.kind, a.vol, cfg) : 0 });
}
/** 被動收入：不用自己顧的資產帶來的錢 */
export function passiveMonthly(p: Player): number {
  return r1(p.assets.filter((a) => !a.active).reduce((s, a) => s + assetIncome(a), 0));
}
/** 副業收入：要自己做的（算收入，但不算被動） */
export function activeMonthly(p: Player): number {
  return r1(p.assets.filter((a) => a.active).reduce((s, a) => s + assetIncome(a), 0));
}
export function livingMonthly(p: Player, age: number): number {
  return r1(Math.max(0, p.living + activeMods(p, 'living', age)));
}
export function debtYearly(d: Debt): number {
  return Math.min(d.annualPrincipal, d.principal) + d.principal * d.rate;
}
export function debtMonthly(p: Player): number {
  return r1(p.debts.reduce((s, d) => s + debtYearly(d), 0) / 12);
}
/** 每月總支出＝生活費＋貸款月付（財富流的算法） */
export function expenseMonthly(p: Player, age: number): number {
  return r1(livingMonthly(p, age) + debtMonthly(p));
}
export function cashflowMonthly(p: Player, age: number, pension: number): number {
  return r1(salaryMonthly(p, age, pension) + passiveMonthly(p) + activeMonthly(p) - expenseMonthly(p, age));
}
export function assetsTotal(p: Player): number {
  return r1(p.cash + p.assets.reduce((s, a) => s + a.value, 0));
}
export function debtTotal(p: Player): number {
  return r1(p.debts.reduce((s, d) => s + d.principal, 0));
}
export function netWorth(p: Player): number {
  return r1(assetsTotal(p) - debtTotal(p));
}
export function sumKind(p: Player, kinds: string[]): number {
  return r1(p.assets.filter((a) => kinds.includes(a.kind)).reduce((s, a) => s + a.value, 0));
}
/** 財富自由（天堂）：被動收入蓋過每月支出 */
export function isFree(p: Player, age: number): boolean {
  const e = expenseMonthly(p, age);
  return passiveMonthly(p) > e && e > 0;
}
export function freedomRatio(p: Player, age: number): number {
  const e = expenseMonthly(p, age);
  return e > 0 ? passiveMonthly(p) / e : 0;
}

/** 夢想條件看的指標 */
export function metric(p: Player, m: string, age: number): number {
  switch (m) {
    case 'cash': return p.cash;
    case 'passiveYear': return passiveMonthly(p) * 12;
    case 'expenseYear': return expenseMonthly(p, age) * 12;
    case 'netWorth': return netWorth(p);
    case 'energy': return p.energy;
    case 'age': return age;
    case 'business': return sumKind(p, ['business']);
    case 'property': return sumKind(p, ['property', 'home']);
    case 'financial': return sumKind(p, ['fund', 'stock', 'bond']);
    case 'debt': return debtTotal(p);
    case 'consumerDebt': return r1(p.debts.filter((d) => d.consumer).reduce((s, d) => s + d.principal, 0));
    default: throw new Error(`不認得的指標：${m}`);
  }
}

/** 賣掉一項資產：市值打折，先還清綁在它上面的貸款 */
export function sellValue(p: Player, a: Asset, cfg: Config): number {
  const linked = p.debts.filter((d) => d.assetUid === a.uid).reduce((s, d) => s + d.principal, 0);
  return r1(a.value * cfg.money.sellRatio - linked);
}

export function regenFor(age: number, cfg: Config): number {
  const band = cfg.energy.regen.find((b) => age >= b.from && age <= b.to);
  return band ? band.gain : 0;
}

/** 每年精力負荷：主工作＋資產要顧的＋暫時的加減 */
export function yearlyLoad(p: Player, age: number, cfg: Config): number {
  return (p.employed && !p.retired && age < cfg.retire.age ? cfg.energy.jobLoad : 0)
    + p.assets.reduce((t, a) => t + a.workload, 0) + activeMods(p, 'load', age);
}
/** 照現在的負荷，下次結算精力會淨增減多少（畫面的精力警告用） */
export function energyForecast(p: Player, age: number, cfg: Config, extraLoad = 0): number {
  return regenFor(Math.floor(age), cfg) - yearlyLoad(p, age, cfg) - extraLoad;
}
/** 精力撐不到下次結算（低於這個就算「硬接」，卡片要亮紅字） */
export const STRAIN_BELOW = 3;
export function strained(p: Player, age: number, cfg: Config): boolean {
  return p.energy + Math.min(0, energyForecast(p, age, cfg)) < STRAIN_BELOW;
}
