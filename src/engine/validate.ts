// 檢查內容資料：卡片格式、夢想指標、職業代號。回傳問題清單（空的＝沒問題）。
import type { CardSpec, Content, Effect } from './types.ts';
import { OPP_CATS } from './types.ts';

const TILES = ['opp', 'mkt', 'aware', 'life', 'rest', 'adv', 'storm', 'radv', 'hadv', 'big', 'exit'];
const KINDS = ['fund', 'stock', 'bond', 'property', 'home', 'business', 'side', 'car'];
const METRICS = ['cash', 'passiveYear', 'expenseYear', 'netWorth', 'energy', 'age', 'business', 'property', 'financial', 'debt', 'consumerDebt'];
const EFFECT_KEYS = ['cash', 'cashPct', 'cashMonths', 'wealthPct', 'energy', 'asset', 'debt', 'salaryPct', 'living', 'load', 'market', 'debtRate', 'unemployed', 'exit', 'flag', 'restRoll', 'bonus', 'delay', 'chance'];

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

/* ---------- 敘事檢查（12/04 Louis：人生流的核心是敘事，事件要合人生邏輯） ----------
 * 卡片內文提到某件事，就要有對應的前提，不然會出現「沒結婚卻被問生小孩」「沒車卻撞車」。
 * 卡片自己會給這個狀態的（例如結婚卡給 married），不用前提。 */
const STORY_RULES: { re: RegExp; need: string[]; gives?: (c: CardSpec) => boolean; what: string }[] = [
  { re: /(?<![他她])(孩子|小孩)|兒子|女兒/, need: ['flag:child', 'flag:childSchool'], gives: (c) => setsFlag(c, 'child'), what: '提到孩子，要先有小孩（needs flag:child 或 flag:childSchool）' },
  { re: /另一半|伴侶|老公(?!寓)|老婆|配偶|結婚紀念/, need: ['flag:married'], gives: (c) => setsFlag(c, 'married'), what: '提到伴侶，要先結婚（needs flag:married）' },
  { re: /車子|開車|撞車|計程車|修車/, need: ['has:car'], gives: (c) => givesKind(c, 'car') && !/進廠|修/.test(c.title), what: '提到車，要先有車（needs has:car）' },
  { re: /新工作/, need: ['flag:newJob'], gives: (c) => setsFlag(c, 'newJob'), what: '提到新工作，要換過工作（needs flag:newJob）' },
  { re: /房東|房租要漲/, need: ['!has:home'], what: '提到房東，要是租屋的人（needs !has:home）' },
  { re: /出租的房|房客|租客|代管/, need: ['has:property'], gives: (c) => givesKind(c, 'property'), what: '提到出租的房子，要先有房產（needs has:property）' },
  { re: /裁員|減薪|降職|升遷|(?<!財務)主管(找|問)你|你的主管/, need: ['employed'], what: '提到職場，要有在上班（needs employed）' },
];
/** 系統話：卡片文字只寫情境，數字和操作說明由畫面顯示 */
const SYSTEM_TALK = /自動記錄|請查看|面板|部位|精力\s*[+＋\-−]\s*\d|※|\b[A-Z]{1,2}\d{2}\b/;

function allEffects(c: CardSpec): Effect[] {
  const out: Effect[] = [];
  const walk = (l?: Effect[]) => { for (const e of l ?? []) { out.push(e); if ('delay' in e) walk(e.delay.then); if ('chance' in e) { walk(e.chance.then); walk(e.chance.else); } } };
  walk(c.effects); for (const o of c.options ?? []) walk(o.effects);
  return out;
}
const setsFlag = (c: CardSpec, f: string) => allEffects(c).some((e) => 'flag' in e && e.flag === f);
const givesKind = (c: CardSpec, k: string) => allEffects(c).some((e) => 'asset' in e && e.asset.kind === k);

/** 回傳敘事上的問題（不擋 npm run check，只列出來） */
export function storyCheck(c: Content): string[] {
  const out: string[] = [];
  for (const card of c.cards) {
    const words = card.title + card.text;
    for (const r of STORY_RULES) {
      if (!r.re.test(words) || r.gives?.(card)) continue;
      if (!r.need.some((n) => card.needs?.includes(n))) out.push(`${card.id}「${card.title}」：${r.what}`);
    }
    if (/爸媽|父母|家人/.test(words) && /住院|生病|重病|照顧|看護/.test(words) && !(card.ages && card.ages[0] >= 30)) out.push(`${card.id}「${card.title}」：爸媽生病住院，年紀要 30 歲以後（ages）`);
    if (SYSTEM_TALK.test(words)) out.push(`${card.id}「${card.title}」：文字有系統話或代號（自動記錄、請查看、精力 +1、C23⋯⋯）`);
  }
  return out;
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
    if (card.weight && !['light', 'mid', 'heavy'].includes(card.weight)) out.push(`${w}：weight 只能是 light／mid／heavy`);
    if (['opp', 'big'].includes(card.tile) && !(card.cat && OPP_CATS.includes(card.cat))) out.push(`${w}：機會卡要有 cat（side／fin／biz／estate）`);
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
