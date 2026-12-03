// 檢查內容資料：卡片格式、夢想指標、職業代號。回傳問題清單（空的＝沒問題）。
import type { Content, Effect } from './types.ts';

const TILES = ['opp', 'mkt', 'aware', 'life', 'rest', 'adv', 'storm', 'radv', 'hadv', 'big', 'exit'];
const KINDS = ['fund', 'stock', 'bond', 'property', 'home', 'business', 'side', 'car'];
const METRICS = ['cash', 'passiveYear', 'expenseYear', 'netWorth', 'energy', 'age', 'business', 'property', 'financial', 'debt', 'consumerDebt'];
const EFFECT_KEYS = ['cash', 'cashPct', 'cashMonths', 'wealthPct', 'energy', 'asset', 'debt', 'salaryPct', 'living', 'load', 'market', 'unemployed', 'exit', 'flag', 'restRoll', 'bonus', 'delay', 'chance'];

function checkEffects(list: Effect[] | undefined, where: string, out: string[]) {
  for (const e of list ?? []) {
    const keys = Object.keys(e);
    if (keys.length !== 1 || !EFFECT_KEYS.includes(keys[0]!)) { out.push(`${where}：看不懂的效果 ${JSON.stringify(e)}`); continue; }
    if ('asset' in e) {
      if (!KINDS.includes(e.asset.kind)) out.push(`${where}：資產種類 ${e.asset.kind} 不認得`);
      if (!(e.asset.value >= 0) || !(e.asset.income >= 0)) out.push(`${where}：資產要有 value 和 income`);
      if (e.asset.debt && !(e.asset.debt.years > 0)) out.push(`${where}：貸款要寫 years`);
    }
    if ('market' in e) for (const k of e.market.kinds) if (!KINDS.includes(k)) out.push(`${where}：market 種類 ${k} 不認得`);
    if ('delay' in e) checkEffects(e.delay.then, where, out);
    if ('chance' in e) { checkEffects(e.chance.then, where, out); checkEffects(e.chance.else, where, out); }
  }
}

export function validate(c: Content): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  for (const card of c.cards) {
    const w = `卡片 ${card.id}`;
    if (ids.has(card.id)) out.push(`${w}：代號重複`);
    ids.add(card.id);
    if (!TILES.includes(card.tile)) out.push(`${w}：格子 ${card.tile} 不認得`);
    if (!card.title || !card.text) out.push(`${w}：缺標題或內文`);
    if (['opp', 'rest', 'big'].includes(card.tile) && !card.options?.length) out.push(`${w}：這種格子要有 options`);
    if (['adv', 'storm', 'radv', 'hadv', 'exit', 'mkt'].includes(card.tile) && !card.effects?.length) out.push(`${w}：這種格子要有 effects`);
    if (card.tile !== 'aware' && !card.options?.length && !card.effects?.length) out.push(`${w}：要有 options 或 effects`);   // 覺察可以只跳一行字
    card.options?.forEach((o, i) => checkEffects(o.effects, `${w} 選項 ${i + 1}`, out));
    checkEffects(card.effects, w, out);
  }
  for (const t of TILES)
    if (!c.cards.some((x) => x.tile === t)) out.push(`格子 ${t} 沒有任何卡`);
  for (const d of c.dreams) for (const k of d.conds) {
    if (!METRICS.includes(k.m)) out.push(`夢想 ${d.id}：指標 ${k.m} 不認得`);
    if (k.ref && !METRICS.includes(k.ref)) out.push(`夢想 ${d.id}：指標 ${k.ref} 不認得`);
    if (k.ref === undefined && k.v === undefined) out.push(`夢想 ${d.id}：${k.label} 沒有門檻`);
  }
  const jobIds = new Set(c.jobs.map((j) => j.id));
  for (const ch of c.characters) for (const j of ch.likelyJobs) if (!jobIds.has(j)) out.push(`角色 ${ch.id}：職業 ${j} 不認得`);
  for (const e of c.eras) {
    checkEffects(e.effects.all, `時代事件 ${e.id}`, out);
    checkEffects(e.effects.noProperty, `時代事件 ${e.id}`, out);
    for (const [j, list] of Object.entries(e.effects.jobs ?? {})) {
      if (!jobIds.has(j)) out.push(`時代事件 ${e.id}：職業 ${j} 不認得`);
      checkEffects(list, `時代事件 ${e.id}`, out);
    }
  }
  const d = c.config.difficulty;
  if (!d?.levels?.[d.default]) out.push(`難度：預設 ${d?.default} 不在 levels 裡`);
  if (c.characters.filter((x) => x.id !== 'you').length < 3) out.push('角色池至少要 3 人');
  if (!c.characters.some((x) => x.id === 'you')) out.push('缺少「你」的預設個性（id: you）');
  return out;
}
