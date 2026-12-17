// 人生流 M7 遊戲引擎：純邏輯，不碰畫面。
// 時間用「遊戲秒數」推進（advance），時間到了就發生：每歲結算 → 時代事件 → 長者 → 節拍（擲骰）。
// 玩家（isHuman）要自己按 roll() 擲骰、用 choose() 選卡；電腦同齡人自動。
import { createRng } from './rng.ts';
import { makeClock } from './clock.ts';
import { decide, deltaIncome, pickCategory } from './ai.ts';
import {
  activeMods, cashflowMonthly, debtYearly, expenseMonthly, isFree, livingMonthly, metric, passiveMonthly,
  activeMonthly, regenFor, salaryMonthly, sellValue, strained, withdrawFor, yearlyLoad,
} from './finance.ts';
import type {
  Asset, CardSpec, CharacterSpec, Content, Delta, Effect, Weight, GameEvent, GameState, JobSpec, Layer, OppCat, Player, Settings, Tile, YearRecord,
} from './types.ts';
import { OPP_CATS } from './types.ts';

const r2 = (v: number) => Math.round(v * 100) / 100;
const LAYER_NAME: Record<Layer, string> = { heaven: '天堂', earth: '人間', hell: '地獄' };
export { LAYER_NAME };

export interface NewGameOptions {
  seed: string;
  settings?: Partial<Settings>;
  /** 夢想星級，四人同一星 */
  star?: number;
  humanDreamId?: string;
  humanJobId?: string;
  /** true＝四個都是電腦（模擬用，「你」用預設個性） */
  allAI?: boolean;
}

export function defaultSettings(c: Content): Settings {
  return {
    speed: 'even', autoRoll: false, turnBased: false, eras: c.config.eras.enabled,
    pension: c.config.retire.pension, youngAdversityHalf: c.config.board.youngAdversityHalf,
    difficulty: c.config.difficulty.default,
  };
}

/* ---------- 開局 ---------- */

function pickJobs(content: Content, chars: CharacterSpec[], rng: ReturnType<typeof createRng>, humanJobId?: string): JobSpec[] {
  const jobs = content.jobs;
  const taken = new Set<string>();
  const human = humanJobId ? jobs.find((j) => j.id === humanJobId)! : rng.pick(jobs);
  taken.add(human.id);
  const out = [human];
  for (const ch of chars) {
    const free = jobs.filter((j) => !taken.has(j.id));
    const likely = free.filter((j) => ch.likelyJobs.includes(j.id));
    const others = free.filter((j) => !ch.likelyJobs.includes(j.id));
    const j = rng.weighted(free, (x) => (likely.includes(x) ? 25 : 25 / Math.max(1, others.length)));
    taken.add(j.id);
    out.push(j);
  }
  return out;
}

function makePlayer(s: GameState, id: number, ch: CharacterSpec, job: JobSpec, isHuman: boolean, dreamId: string): Player {
  const assets: Asset[] = [];
  const idMap = new Map<string, number>();
  for (const a of job.assets) {
    const uid = ++s.uid;
    idMap.set(a.id, uid);
    assets.push({ uid, name: a.name, kind: a.kind, value: a.value, income: a.income, workload: 0, active: false, boughtAge: 22, cost: a.value, withdraw: withdrawFor(a.kind, undefined, s.content.config) });
  }
  const debts = job.debts.map((d) => ({
    uid: ++s.uid, name: d.name, principal: d.principal, annualPrincipal: d.annualPrincipal, rate: d.rate,
    assetUid: d.assetId ? idMap.get(d.assetId) : undefined,
    consumer: !/學貸|就學/.test(d.name) && (!d.assetId || d.assetId === 'car'),
  }));
  return {
    id, name: isHuman ? '你' : ch.name, isHuman, charId: ch.id, traits: ch.traits, color: ch.color, job,
    baseSalary: job.salary, living: job.living, cash: job.cash, energy: job.energy, layer: 'earth', pos: 0,
    assets, debts, mods: [], delayed: [], flags: new Set(), story: [], employed: true, retired: false, alive: true,
    dreamId, hellBeats: 0, yearUnemployed: 0, yearOps: [], yearStartCash: job.cash, history: [], decisions: [],
    seenTiles: new Set(), seen: new Map(), pending: null,
    stats: { adversities: 0, storms: 0, noBuffer: 0, rests: 0, bonuses: 0, heavenBeats: 0, hellBeats: 0, falls: 0, flights: 0, dodged: 0, emergencyLoans: 0, sold: 0 },
    status: '剛出社會',
  };
}

export function createGame(content: Content, opts: NewGameOptions): GameState {
  const settings = { ...defaultSettings(content), ...opts.settings };
  const rng = createRng(opts.seed);
  const cfg = content.config;
  const s: GameState = {
    seed: opts.seed, content, settings, t: 0, beat: 0,
    nextSettleAge: cfg.time.startAge + 1, nextElderAge: cfg.time.startAge + cfg.elder.everyYears - (cfg.time.startAge % cfg.elder.everyYears),
    warned60: false, erasDone: new Set(), eraPlan: [], players: [], rollOpen: false, oppQueue: [], world: {},
    events: [], log: [], over: false, uid: 0, rng, clock: makeClock(cfg.time, settings.speed),
  };
  // 時代事件：每個年紀抽一個
  const byAge = new Map<number, typeof content.eras>();
  for (const e of content.eras) byAge.set(e.age, [...(byAge.get(e.age) ?? []), e]);
  s.eraPlan = [...byAge.values()].map((list) => rng.pick(list)).sort((a, b) => a.age - b.age);

  const pool = content.characters.filter((c) => c.id !== 'you');
  const chars: CharacterSpec[] = [];
  const left = [...pool];
  for (let i = 0; i < 3; i++) chars.push(left.splice(Math.floor(rng.next() * left.length), 1)[0]!);
  const you = content.characters.find((c) => c.id === 'you')!;
  const jobs = pickJobs(content, chars, rng, opts.humanJobId);
  const star = opts.star ?? 1;
  const dreams = content.dreams.filter((d) => d.star === star);
  if (!dreams.length) throw new Error(`沒有 ${star} 星的夢想`);
  const humanDream = opts.humanDreamId ?? rng.pick(dreams).id;
  s.players.push(makePlayer(s, 0, you, jobs[0]!, !opts.allAI, humanDream));
  chars.forEach((ch, i) => s.players.push(makePlayer(s, i + 1, ch, jobs[i + 1]!, false, rng.pick(dreams).id)));
  drawWorld(s);
  s.players.forEach((p) => refresh(s, p));
  return s;
}

/* ---------- 小工具 ---------- */

export function ageOf(s: GameState): number { return s.clock.ageAt(s.t); }
function emit(s: GameState, e: GameEvent) { s.events.push(e); s.log.push(e); }
export function drain(s: GameState): GameEvent[] { const e = s.events; s.events = []; return e; }
const human = (s: GameState) => s.players.find((p) => p.isHuman);

function addCash(p: Player, v: number, label: string) {
  if (!v) return;
  p.cash = r2(p.cash + v);
  p.yearOps.push({ label, v: r2(v) });
}
function setEnergy(s: GameState, p: Player, v: number) {
  p.energy = Math.min(s.content.config.energy.cap, r2(v));
}
/* ---------- 敘事有感（12/04 Louis：每個行為都要有感，不是只跳一行「−1000 元」） ----------
 * ① 前後差多少（Delta）：現金、精力、每月現金流，畫面用來演出
 * ② 這一生的故事（StoryBeat）：結婚、有了孩子、買房、跌進谷底⋯⋯結局排成時間線，同齡人的大事也看得到
 * ③ 後果會回來：delay 到期發 echo（「兩年前報名的在職專班，今年畢業了」） */
type Snap = { cash: number; energy: number; flow: number };
function snap(s: GameState, p: Player): Snap { return { cash: p.cash, energy: p.energy, flow: cashflowMonthly(p, ageOf(s), s.settings.pension) }; }
function diff(s: GameState, p: Player, a: Snap): Delta { const b = snap(s, p); return { cash: r2(b.cash - a.cash), energy: r2(b.energy - a.energy), flow: r2(b.flow - a.flow) }; }
const moved = (d: Delta) => Math.abs(d.cash) >= 0.05 || Math.abs(d.energy) >= 0.05 || Math.abs(d.flow) >= 0.05;
/** 選項自己寫的故事（OptionSpec.story）：下一個里程碑用這句話代替預設 */
let storyOverride: string | undefined;
function mark(s: GameState, p: Player, key: string, text: string) {
  if (storyOverride) { text = storyOverride; storyOverride = undefined; }
  const last = p.story.at(-1);
  if (last && last.text === text && ageOf(s) - last.age < 1) return;
  const beat = { age: Math.floor(ageOf(s)), key, text };
  p.story.push(beat);
  emit(s, { kind: 'story', age: ageOf(s), pid: p.id, key, text });
}
const FLAG_STORY: Record<string, string> = { married: '結婚了', child: '有了第一個孩子', childSchool: '孩子上小學了' };
const FIRST_ASSET: Partial<Record<string, (n: string) => string>> = {
  home: () => '買了自己住的房子', property: (n) => `買了第一間出租房：${n}`, business: (n) => `第一次投資事業：${n}`,
  side: (n) => `開始做副業：${n}`, stock: (n) => `開始投資股票：${n}`, fund: (n) => `開始投資：${n}`, bond: (n) => `開始買債券：${n}`, car: () => '買了車',
};

function checkDeath(s: GameState, p: Player, cause: string) {
  if (p.alive && p.energy < s.content.config.energy.deathBelow) {
    mark(s, p, 'death', `${cause}，倒下了`);
    p.alive = false; p.deathAge = ageOf(s); p.deathCause = cause; p.pending = null; p.status = '過勞倒下';
    const age = ageOf(s);
    p.deathSelf = cause === '長期透支，過勞' || p.decisions.some((d) => d.strain && d.age >= age - 2);
    emit(s, { kind: 'death', age: ageOf(s), pid: p.id, cause });
  }
}

/** 這一層格子的比重；人間的逆境格、小風雨格看人生風雨難度 */
export function boardWeights(s: GameState, layer: Layer): Partial<Record<Tile, number>> {
  const w = { ...s.content.config.board[layer] };
  if (layer === 'earth') {
    const lv = s.content.config.difficulty.levels[s.settings.difficulty];
    if (!lv) throw new Error(`沒有這個難度：${s.settings.difficulty}`);
    w.adv = lv.adv; w.storm = lv.storm;
  }
  return w;
}

/** 每一層是一圈 24 格（12/03 Louis 定：改環狀，大家永遠在同一圈上，看得到彼此）。 */
export const RING = 24;
export interface Ring { tiles: Tile[]; advChance: number }
const ringCache = new WeakMap<GameState, Partial<Record<Layer, Ring>>>();

/** 照格子比例分 24 格（最大餘數法）再用種子洗牌。
 *  人間、天堂的逆境太少、分不到一格：併進「風雨格」，踩到時再擲機率變逆境，整體機率跟原本的比例一樣。 */
export function ringOf(s: GameState, layer: Layer): Ring {
  let c = ringCache.get(s);
  if (!c) { c = {}; ringCache.set(s, c); }
  const hit = c[layer];
  if (hit) return hit;
  const w = { ...boardWeights(s, layer) };
  const total = Object.values(w).reduce((a, v) => a + (v ?? 0), 0);
  let advRate = 0;
  if (layer !== 'hell' && w.adv) {
    advRate = w.adv / total;
    w.storm = (w.storm ?? 0) + w.adv;
    delete w.adv;
  }
  const entries = (Object.entries(w) as [Tile, number][]).filter(([, v]) => v > 0);
  const raw = entries.map(([t, v]) => ({ t, x: (v / total) * RING }));
  const n = raw.map((r) => ({ t: r.t, k: Math.floor(r.x), rem: r.x - Math.floor(r.x) }));
  if (advRate > 0) { const st = n.find((r) => r.t === 'storm')!; if (st.k === 0) { st.k = 1; st.rem = -1; } }
  let left = RING - n.reduce((a, r) => a + r.k, 0);
  for (const r of [...n].sort((a, b) => b.rem - a.rem)) { if (left <= 0) break; r.k++; left--; }
  while (left < 0) { const big = n.reduce((a, b) => (b.k > a.k ? b : a)); big.k--; left++; }
  const pool: Tile[] = n.flatMap((r) => Array<Tile>(r.k).fill(r.t));
  // 洗牌：試幾次，挑相鄰同色最少的（用自己的亂數，不動遊戲的亂數）
  const rng = createRng(`${s.seed}|ring|${layer}`);
  let best = pool, bestBad = Infinity;
  for (let k = 0; k < 40; k++) {
    const a = [...pool];
    for (let i = a.length - 1; i > 0; i--) { const j = rng.int(0, i); [a[i], a[j]] = [a[j]!, a[i]!]; }
    const bad = a.filter((t, i) => t === a[(i + 1) % a.length]).length;
    if (bad < bestBad) { best = a; bestBad = bad; }
    if (bad === 0) break;
  }
  const stormSlots = best.filter((t) => t === 'storm').length;
  const ring = { tiles: best, advChance: stormSlots ? Math.min(1, advRate / (stormSlots / RING)) : 0 };
  c[layer] = ring;
  return ring;
}

/** 第 pos 步踩在這一層圈上的哪一格（pos 一直往上加，繞圈） */
export function tileAt(s: GameState, layer: Layer, pos: number): Tile {
  const t = ringOf(s, layer).tiles;
  return t[((pos % RING) + RING) % RING]!;
}

function needsOk(s: GameState, p: Player, needs: string[] | undefined): boolean {
  for (const n of needs ?? []) {
    const neg = n.startsWith('!'), k = neg ? n.slice(1) : n;
    let ok: boolean;
    if (k === 'employed') ok = p.employed && !p.retired;
    else if (k === 'unemployed') ok = !p.employed;
    else if (k.startsWith('has:')) ok = p.assets.some((a) => a.kind === k.slice(4));
    else if (k.startsWith('flag:')) ok = p.flags.has(k.slice(5));
    else if (k.startsWith('cash>=')) ok = p.cash >= Number(k.slice(6));
    else if (k.startsWith('layer:')) ok = p.layer === k.slice(6);   // 只在某一層發生（例：在地獄裡喘口氣）
    else throw new Error(`不認得的 needs：${n}`);
    if (neg ? ok : !ok) return false;
  }
  return true;
}

function eligible(s: GameState, p: Player, tile: Tile, cat?: OppCat): CardSpec[] {
  const age = ageOf(s);
  return s.content.cards.filter((c) => c.tile === tile && (!cat || c.cat === cat) && (!c.ages || (age >= c.ages[0] && age < c.ages[1] + 1)) && needsOk(s, p, c.needs));
}

/** 行情卡跟著大盤走：股市熱的時候多半抽到「上漲」，冷的時候多半「下跌」（12/04：不要一生聽 27 次亂跳的漲跌） */
function mktWeight(s: GameState, c: CardSpec): number {
  let score = 0;
  for (const e of c.effects ?? []) {
    const v = 'market' in e ? e.market.pct || e.market.income || 0 : 0;   // 漲跌，或租金、配息變多變少
    if (!('market' in e) || !v) continue;
    const k = e.market.kinds;
    const z = k.some((x) => x === 'property' || x === 'home') ? s.world.property ?? 0 : k.some((x) => x === 'stock' || x === 'fund' || x === 'bond') ? s.world.equity ?? 0 : 0;
    score += Math.sign(v) * z;
  }
  return Math.exp(4 * Math.max(-1, Math.min(1, score)));
}

/** 接續你人生的事件比較常來（12/04 敘事有感：遊戲要記得你是誰）。
 *  卡片要「已婚」「有小孩」「有車」「有出租房」才會出現的，抽中的機會是一般卡的 3 倍：結婚後會聊到孩子、有車的人會遇到車的事 */
const FOLLOW_TILES: Tile[] = ['life', 'storm', 'aware'];   // 大逆境不加重：不然有出租房的人一直遇到失火
function followWeight(c: CardSpec): number {
  return 1 + 2 * (c.needs ?? []).filter((n) => n.startsWith('flag:') || n.startsWith('has:')).length;
}

/* ---------- 輕重（12/04 Louis：每件事都停下來就沒有一件重要。大事才停、才震撼） ----------
 * light：行情、覺察、小風雨 → 畫面下方飄一行字，不翻牌、不停
 * mid：機會、人生、休息、出口 → 翻牌
 * heavy：掉進谷底的逆境、結婚、生小孩、買自己住的房子 → 畫面變暗、停頓、低音、震動 */
const LIGHT_TILES: Tile[] = ['mkt', 'aware', 'storm'];
const HEAVY_TILES: Tile[] = ['adv', 'radv', 'hadv'];
export function cardWeight(c: CardSpec): Weight {
  if (c.weight) return c.weight;
  if (HEAVY_TILES.includes(c.tile)) return 'heavy';
  const big = allEffectsOf(c).some((e) => ('flag' in e && (e.flag === 'married' || e.flag === 'child')) || ('asset' in e && e.asset.kind === 'home'));
  if (big) return 'heavy';
  return LIGHT_TILES.includes(c.tile) ? 'light' : 'mid';
}
function allEffectsOf(c: CardSpec): Effect[] {
  const out: Effect[] = [];
  const walk = (l?: Effect[]) => { for (const e of l ?? []) { out.push(e); if ('delay' in e) walk(e.delay.then); if ('chance' in e) { walk(e.chance.then); walk(e.chance.else); } } };
  walk(c.effects); for (const o of c.options ?? []) walk(o.effects);
  return out;
}

/* ---------- 卡片頻率（12/04 Louis：卡片重複太高） ----------
 * 一生平均翻 127 張（不含行情），原本將近一半是看過的。同一件事一直發生，人生就不像人生。
 * 規則：同一張卡（用標題認，原卡很多張標題一樣）發生過，幾年內不會再來；once 的一生只有一次。
 * 沒有新的可以抽：這一格就平靜地走過去（覺察、人生、機會）。逆境、出口、休息一定要有事 → 抽最久以前那張。 */
const COOLDOWN: Partial<Record<Tile, number>> = { aware: 20, life: 12, opp: 10, big: 10, storm: 8, adv: 10, radv: 10, hadv: 10, rest: 3 };
const MUST_DRAW: Tile[] = ['adv', 'radv', 'hadv', 'exit', 'rest'];
function fresh(s: GameState, p: Player, c: CardSpec): boolean {
  const last = p.seen.get(c.title);
  if (last === undefined) return true;
  if (c.once) return false;
  return ageOf(s) - last >= (c.cooldown ?? COOLDOWN[c.tile] ?? 0);
}
/** 這一格現在抽得到的卡（年紀、前提、頻率都過） */
function available(s: GameState, p: Player, tile: Tile, cat?: OppCat): CardSpec[] {
  return eligible(s, p, tile, cat).filter((c) => fresh(s, p, c));
}

function drawCard(s: GameState, p: Player, tile: Tile, cat?: OppCat): CardSpec | undefined {
  let list = available(s, p, tile, cat);
  if (!list.length && MUST_DRAW.includes(tile)) {
    const all = eligible(s, p, tile, cat);
    const oldest = Math.min(...all.map((c) => p.seen.get(c.title) ?? -1));
    list = all.filter((c) => (p.seen.get(c.title) ?? -1) === oldest);
  }
  const card = !list.length ? undefined : s.rng.weighted(list, (c) => (tile === 'mkt' ? mktWeight(s, c) : 1) * (FOLLOW_TILES.includes(tile) ? followWeight(c) : 1));
  if (card) p.seen.set(card.title, ageOf(s));
  return card;
}

/* ---------- 效果 ---------- */

function applyEffects(s: GameState, p: Player, effects: Effect[] | undefined, label: string, adversity = false): string[] {
  const notes: string[] = [];
  const cfg = s.content.config, age = ageOf(s);
  const soften = (v: number) => (adversity && v < 0 && p.flags.has('insured') ? v / 2 : v);
  for (const e of effects ?? []) {
    if ('cash' in e) addCash(p, soften(e.cash), label);
    else if ('cashPct' in e) { if (p.cash > 0) addCash(p, soften(p.cash * e.cashPct), label); }
    else if ('cashMonths' in e) addCash(p, soften(r2(e.cashMonths * expenseMonthly(p, age))), label);
    else if ('wealthPct' in e) {
      const k = 1 + soften(e.wealthPct);
      if (p.cash > 0) addCash(p, r2(p.cash * (k - 1)), label);
      for (const a of p.assets) { a.value = r2(a.value * k); a.income = r2(a.income * k); }
      for (const d of p.debts) { d.principal = r2(d.principal * k); d.annualPrincipal = r2(d.annualPrincipal * k); }
    }
    else if ('energy' in e) setEnergy(s, p, p.energy + e.energy);
    else if ('asset' in e) {
      const a = e.asset, uid = ++s.uid;
      const first = !p.assets.some((x) => x.kind === a.kind) && FIRST_ASSET[a.kind];
      if (first) mark(s, p, `asset:${a.kind}`, first(a.name));
      p.assets.push({ uid, name: a.name, kind: a.kind, value: a.value, income: a.income, workload: a.workload ?? 0, active: !!a.active, vol: a.vol, drift: a.drift, boughtAge: age, cost: a.value, withdraw: withdrawFor(a.kind, a.vol, cfg) });
      if (a.debt) p.debts.push({ uid: ++s.uid, name: a.debt.name ?? `${a.name}貸款`, principal: a.debt.principal, annualPrincipal: r2(a.debt.principal / a.debt.years), rate: a.debt.rate, assetUid: uid, consumer: a.kind === 'car' });
    } else if ('debt' in e) {
      p.debts.push({ uid: ++s.uid, name: e.debt.name ?? '貸款', principal: e.debt.principal, annualPrincipal: r2(e.debt.principal / e.debt.years), rate: e.debt.rate, consumer: true });
    } else if ('salaryPct' in e) p.mods.push({ kind: 'salaryPct', v: e.salaryPct.v, untilAge: e.salaryPct.years ? age + e.salaryPct.years : undefined });
    else if ('living' in e) p.mods.push({ kind: 'living', v: e.living.v, untilAge: e.living.years ? age + e.living.years : undefined });
    else if ('load' in e) p.mods.push({ kind: 'load', v: e.load.v, untilAge: e.load.years ? age + e.load.years : undefined });
    else if ('market' in e) {
      // 12/04 Louis：「漲 10% 很好，所以我的股票是漲多少？」→ 一項一項寫出你手上的東西變多少錢
      const hit = p.assets.filter((a) => e.market.kinds.includes(a.kind) && (!e.market.name || a.name === e.market.name));
      const pc = (v: number) => `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}%`;
      const wan = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v) < 1 ? `${Math.round(Math.abs(v) * 10000).toLocaleString('en-US')} 元` : `${Math.round(Math.abs(v) * 10) / 10} 萬`}`;
      const lines: string[] = [];
      for (const a of hit) {
        const v0 = a.value, i0 = a.income;
        a.value = r2(Math.max(0, a.value * (1 + e.market.pct)));
        if (e.market.income) a.income = r2(Math.max(0, a.income * (1 + e.market.income)));
        if (e.market.pct) lines.push(`「${a.name}」${pc(e.market.pct)}（${wan(a.value - v0)}）`);
        if (e.market.income && i0 > 0) lines.push(`「${a.name}」每月 ${wan(a.income - i0)}`);
      }
      if (!hit.length) notes.push('你手上沒有，不受影響');
      else notes.push(...(lines.length > 3 ? [...lines.slice(0, 2), `還有 ${lines.length - 2} 項也一樣`] : lines));
    } else if ('debtRate' in e) {
      for (const d of p.debts) if (!d.consumer) d.rate = Math.max(0, Math.round((d.rate + e.debtRate) * 10000) / 10000);
    } else if ('unemployed' in e) { if (!p.retired && p.employed) { p.employed = false; mark(s, p, 'unemployed', '失業了'); } }
    else if ('exit' in e) leaveHell(s, p, '走出谷底');
    else if ('flag' in e) { if (!p.flags.has(e.flag) && FLAG_STORY[e.flag]) mark(s, p, `flag:${e.flag}`, FLAG_STORY[e.flag]!); p.flags.add(e.flag); }
    else if ('restRoll' in e) {
      const d = s.rng.int(1, cfg.energy.restDie);
      setEnergy(s, p, p.energy + d); p.stats.rests++; notes.push(`擲到 ${d}，精力 +${d}`);
    } else if ('bonus' in e) {
      const b = r2(salaryMonthly(p, age, s.settings.pension) * cfg.money.bonusMonths);
      addCash(p, b, '獎金'); setEnergy(s, p, p.energy + cfg.money.bonusEnergy); p.stats.bonuses++; notes.push(`獎金 +${b < 1 ? `${Math.round(b * 10000).toLocaleString('en-US')} 元` : `${Math.round(b * 10) / 10} 萬`}`);
    } else if ('delay' in e) p.delayed.push({ age: age + e.delay.years, then: e.delay.then, cause: label, text: e.delay.text });
    else if ('chance' in e) {
      const hit = s.rng.chance(e.chance.p);
      notes.push(hit ? '結果：成了' : '結果：沒成');
      notes.push(...applyEffects(s, p, hit ? e.chance.then : e.chance.else, label, adversity));
    }
  }
  return notes;
}

/** 逆境、地獄逆境、小風雨：保險減半；現金因此見底＝沒有餘裕，只能硬撐（精力再 −1）。
 *  畫面只說發生了什麼，不說為什麼（不引導）；原因記在 stats.noBuffer，留給結局復盤 */
function adversity(s: GameState, p: Player, effects: Effect[] | undefined, label: string): string[] {
  const before = p.cash;
  const notes = applyEffects(s, p, effects, label, true);
  if (before >= 0 && p.cash < 0) {
    setEnergy(s, p, p.energy - 1);
    p.stats.noBuffer++;
    notes.push('只能硬撐（精力 −1）');
  }
  return notes;
}

/* ---------- 換層 ---------- */

function setLayer(s: GameState, p: Player, to: Layer, why: string) {
  if (p.layer === to) return;
  const from = p.layer;
  p.layer = to;
  mark(s, p, `layer:${to}`, to === 'hell' ? `跌進谷底：${why}` : to === 'heaven' ? '財富自由，飛上天堂' : from === 'hell' ? '走出谷底' : '被動收入不夠了，回到人間');
  if (to === 'hell') { p.hellBeats = 0; p.stats.falls++; }
  if (to === 'heaven') p.stats.flights++;
  emit(s, { kind: 'layer', age: ageOf(s), pid: p.id, from, to, why });
}
function leaveHell(s: GameState, p: Player, why: string) {
  if (p.layer !== 'hell') return;
  if (!p.employed && !p.retired) { p.employed = true; p.flags.add('newJob'); mark(s, p, 'job', '重新找到工作'); }   // 回人間恢復原薪
  p.hellBeats = 0;
  setLayer(s, p, 'earth', why);
}

/** 每次數字變了就檢查：天堂、夢想、近況 */
function refresh(s: GameState, p: Player) {
  if (!p.alive) return;
  const age = ageOf(s);
  if (p.layer === 'earth' && isFree(p, age)) setLayer(s, p, 'heaven', '被動收入蓋過支出，財富自由');
  else if (p.layer === 'heaven' && !isFree(p, age)) setLayer(s, p, 'earth', '被動收入不夠付支出了');
  const d = s.content.dreams.find((x) => x.id === p.dreamId);
  if (d && p.dreamDoneAge === undefined && dreamMet(p, d.conds, age) === d.conds.length) {
    p.dreamDoneAge = age;
    mark(s, p, 'dream', `圓夢：${d.name}`);
    emit(s, { kind: 'dream', age, pid: p.id, dreamId: d.id });
  }
  p.status = statusOf(s, p);
}

export function dreamMet(p: Player, conds: Content['dreams'][number]['conds'], age: number): number {
  return conds.filter((c) => {
    const a = metric(p, c.m, age);
    const b = c.ref ? metric(p, c.ref, age) * (c.times ?? 1) : c.v!;
    return c.op === '>=' ? a >= b : c.op === '>' ? a > b : c.op === '<=' ? a <= b : Math.abs(a - b) < 0.005;
  }).length;
}

function statusOf(s: GameState, p: Player): string {
  const age = ageOf(s);
  if (!p.alive) return '過勞倒下';
  if (p.layer === 'hell') return p.employed ? '在谷底撐著' : '失業中・停薪';
  if (p.energy < 8) return '快累垮了';
  if (p.cash < expenseMonthly(p, age)) return '缺錢';
  if (p.dreamDoneAge !== undefined) return '圓夢了';
  if (p.layer === 'heaven') return '財富自由';
  if (p.retired) return '退休了';
  return '走在人間';
}

/* ---------- 擲骰與落地 ---------- */

function move(s: GameState, ps: Player[], missed: boolean) {
  const rolls = ps.map((p) => ({ pid: p.id, n: s.rng.int(1, 6) }));
  emit(s, { kind: 'roll', age: ageOf(s), rolls, missed });
  for (const r of rolls) {
    const p = s.players[r.pid]!;
    p.pos += r.n;
    land(s, p);
  }
}

function land(s: GameState, p: Player) {
  const age = ageOf(s);
  let tile = tileAt(s, p.layer, p.pos);
  // 風雨格：偶爾是大逆境（人間、天堂的逆境併在這裡）
  if (tile === 'storm' && p.layer !== 'hell' && s.rng.chance(ringOf(s, p.layer).advChance)) tile = 'adv';
  if (p.layer === 'hell' && tile === 'adv') tile = 'hadv';
  if (p.layer === 'heaven' && tile === 'adv') tile = 'radv';   // 天堂的逆境：有錢人的問題，一樣掉進地獄
  emit(s, { kind: 'land', age, pid: p.id, tile, layer: p.layer, pos: p.pos });
  if (tile === 'adv' || tile === 'radv') {
    if (s.settings.youngAdversityHalf && age < 30 && s.rng.chance(0.5)) {
      p.stats.dodged++;
      emit(s, { kind: 'dodge', age, pid: p.id, text: '差一點就出事了，還好年輕，撐過去了。' });
      return;
    }
    const card = drawCard(s, p, tile);
    if (card) {
      const b = snap(s, p);
      const notes = adversity(s, p, card.effects, card.title);
      emit(s, { kind: 'card', age, pid: p.id, cardId: card.id, title: card.title, text: card.text, auto: true, label: notes.join('，') || undefined, delta: diff(s, p, b), weight: cardWeight(card) });
    }
    p.stats.adversities++;
    setLayer(s, p, 'hell', card ? card.title : '逆境');
    checkDeath(s, p, card?.title ?? '逆境');
    refresh(s, p);
    return;
  }
  if (tile === 'opp' || tile === 'big') {
    // 機會格：先從有卡的類別裡隨機給三個，選一個再翻牌（跟舊版一樣）
    const pool = OPP_CATS.filter((c) => available(s, p, tile, c).length > 0);
    const offer: OppCat[] = [];
    while (pool.length && offer.length < 3) offer.push(pool.splice(s.rng.int(0, pool.length - 1), 1)[0]!);
    offer.sort((a, b) => OPP_CATS.indexOf(a) - OPP_CATS.indexOf(b));
    if (offer.length > 1) {
      if (p.isHuman) { p.pending = { pick: offer, tile }; return; }
      const i = pickCategory(offer.map((c) => available(s, p, tile, c)), s.rng);
      return offerCard(s, p, drawCard(s, p, tile, offer[i]));
    }
  }
  offerCard(s, p, drawCard(s, p, tile));
}

function offerCard(s: GameState, p: Player, card: CardSpec | undefined) {
  const age = ageOf(s);
  if (!card) return;
  const tile = card.tile;
  if (!card.options?.length) {
    const hit = tile === 'hadv' || tile === 'storm';
    const b = snap(s, p);
    const notes = hit ? adversity(s, p, card.effects, card.title) : applyEffects(s, p, card.effects, card.title);
    if (tile === 'hadv') p.stats.adversities++;
    if (tile === 'storm') p.stats.storms++;
    emit(s, { kind: 'card', age, pid: p.id, cardId: card.id, title: card.title, text: card.text, auto: true, label: notes.join('，') || undefined, delta: diff(s, p, b), weight: cardWeight(card) });
    checkDeath(s, p, card.title);
    refresh(s, p);
    return;
  }
  if (p.isHuman) { p.pending = { card }; return; }
  applyOption(s, p, card, decide(p, card, age, s.content, s.settings.pension, s.rng));
}

function applyOption(s: GameState, p: Player, card: CardSpec, i: number) {
  const age = ageOf(s);
  const o = card.options![i]!;
  const cashCost = o.cost?.cash ?? 0, energyCost = o.cost?.energy ?? 0;
  const dInc = deltaIncome(p, o.effects, age, s.settings.pension, s.content.config);
  const cfg = s.content.config, e0 = p.energy, load0 = yearlyLoad(p, age, cfg);
  const b = snap(s, p);
  if (cashCost) addCash(p, -cashCost, card.title);
  if (energyCost) setEnergy(s, p, p.energy - energyCost);
  storyOverride = o.story;
  const notes = applyEffects(s, p, o.effects, card.title);
  if (storyOverride) mark(s, p, `card:${card.id}`, storyOverride);   // 選項有寫故事、但效果沒觸發里程碑：照樣記下來
  storyOverride = undefined;
  // 硬接：這個選項花了精力（當下或每年），接完撐不到下次結算
  const demanding = p.energy < e0 || yearlyLoad(p, age, cfg) > load0;
  const strain = demanding && strained(p, age, cfg);
  p.decisions.push({ age, cardId: card.id, title: card.title, option: i, label: o.label, tags: o.tags ?? [], cashCost, energyCost, deltaIncome: r2(dInc), strain });
  emit(s, { kind: 'card', age, pid: p.id, cardId: card.id, title: card.title, text: card.text, auto: false, option: i, label: [o.label, ...notes].join('，'), after: o.after, delta: diff(s, p, b), weight: cardWeight(card) });
  checkDeath(s, p, `${card.title}（${o.label}）`);
  refresh(s, p);
}

/* ---------- 玩家操作 ---------- */

/** 玩家按擲骰：這一拍四人一起走 */
export function roll(s: GameState): boolean {
  const me = human(s);
  if (!me || !s.rollOpen || me.pending || !me.alive || s.over) return false;
  s.rollOpen = false;
  if (s.settings.turnBased) {
    move(s, [me], false);   // 輪流走：先只有你走，對手等你選完再一位一位走
    s.oppQueue = s.players.filter((p) => p.alive && !p.isHuman).map((p) => p.id);
    return true;
  }
  move(s, s.players.filter((p) => p.alive), false);
  return true;
}

/** 輪流走：你這一拍的事（擲骰、選卡）都做完了嗎？沒做完對手不動 */
export function myTurnDone(s: GameState): boolean {
  const me = human(s);
  return !me || !me.alive || (!s.rollOpen && !me.pending);
}

/** 輪流走：輪到下一位對手，擲骰、落地、自己決定。回傳他是誰；還沒輪到（你還沒選完）或都走完了回 null */
export function oppTurn(s: GameState): number | null {
  if (!s.settings.turnBased || s.over || !myTurnDone(s)) return null;
  while (s.oppQueue.length) {
    const p = s.players[s.oppQueue.shift()!]!;
    if (!p.alive) continue;
    move(s, [p], false);
    return p.id;
  }
  return null;
}

/** 輪流走：這一拍的人都走完了，時間往前一拍（結算、時代事件、下一拍開始都在這裡發生） */
export function nextBeat(s: GameState): boolean {
  if (!s.settings.turnBased || s.over || !myTurnDone(s) || s.oppQueue.length) return false;
  const cfg = s.content.config;
  const beatAge = cfg.time.startAge + s.beat / cfg.time.beatsPerYear;
  const at = beatAge >= cfg.time.endAge ? s.clock.total : s.clock.timeAt(beatAge);
  advance(s, Math.max(0, at - s.t) + 1e-6);
  return true;
}

export function canChoose(s: GameState, i: number): { ok: boolean; why?: string } {
  const me = human(s);
  const o = me?.pending && 'card' in me.pending ? me.pending.card.options?.[i] : undefined;
  if (!me || !o) return { ok: false, why: '沒有這個選項' };
  if ((o.cost?.cash ?? 0) > me.cash) return { ok: false, why: '現金不夠' };
  return { ok: true };
}

/** 玩家選卡片上的選項 */
export function choose(s: GameState, i: number): boolean {
  const me = human(s);
  if (!me?.pending || !('card' in me.pending) || !canChoose(s, i).ok) return false;
  const card = me.pending.card;
  me.pending = null;
  applyOption(s, me, card, i);
  return true;
}

/** 機會格：玩家選第 i 個類別，翻出那一類的一張卡 */
export function pickCat(s: GameState, i: number): boolean {
  const me = human(s);
  if (!me?.pending || !('pick' in me.pending)) return false;
  const cat = me.pending.pick[i];
  if (!cat) return false;
  const tile = me.pending.tile;
  me.pending = null;
  offerCard(s, me, drawCard(s, me, tile, cat));
  return true;
}

/** 模擬用：玩家的待選（類別或選項）交給電腦決定 */
export function autoResolve(s: GameState) {
  const me = human(s);
  if (me?.pending && 'pick' in me.pending) {
    const { pick, tile } = me.pending;
    pickCat(s, pickCategory(pick.map((c) => available(s, me, tile, c)), s.rng));
  }
  if (me?.pending && 'card' in me.pending) choose(s, decide(me, me.pending.card, ageOf(s), s.content, s.settings.pension, s.rng));
}

/** 隨時賣資產：市值打折，先還清綁在上面的貸款 */
export function sell(s: GameState, pid: number, assetUid: number): boolean {
  const p = s.players[pid];
  const a = p?.assets.find((x) => x.uid === assetUid);
  if (!p || !a || !p.alive) return false;
  const got = sellValue(p, a, s.content.config);
  if (p.cash + got < 0) return false;   // 賣了還不夠還貸款
  p.assets = p.assets.filter((x) => x !== a);
  p.debts = p.debts.filter((d) => d.assetUid !== a.uid);
  if (a.kind === 'home') p.mods.push({ kind: 'living', v: 1.2 });   // 沒房住要付房租 🧪
  addCash(p, got, `賣掉${a.name}`);
  p.stats.sold++;
  emit(s, { kind: 'sell', age: ageOf(s), pid, name: a.name, cash: got });
  refresh(s, p);
  return true;
}

/** 提前還款（不還完也可以） */
export function repay(s: GameState, pid: number, debtUid: number, amount?: number): boolean {
  const p = s.players[pid];
  const d = p?.debts.find((x) => x.uid === debtUid);
  if (!p || !d || !p.alive) return false;
  const pay = r2(Math.min(amount ?? d.principal, d.principal, p.cash));
  if (pay <= 0) return false;
  d.principal = r2(d.principal - pay);
  if (d.principal <= 0.005) p.debts = p.debts.filter((x) => x !== d);
  else d.annualPrincipal = Math.min(d.annualPrincipal, d.principal);
  addCash(p, -pay, `提前還${d.name}`);
  refresh(s, p);
  return true;
}

/** 電腦每歲結算後整理一下：精力撐不住就賣掉累人的資產；錢夠就提前還貴的債 */
function housekeeping(s: GameState, p: Player, A: number) {
  const cfg = s.content.config;
  const floor = p.traits.energyFloor ?? cfg.ai.energyFloor;
  const load = () => (p.employed && !p.retired && A < cfg.retire.age ? cfg.energy.jobLoad : 0) + p.assets.reduce((t, a) => t + a.workload, 0) + activeMods(p, 'load', A);
  for (let guard = 0; guard < 5; guard++) {
    if (p.energy + regenFor(A, cfg) - load() >= floor) break;
    const heavy = [...p.assets].filter((a) => a.workload > 0).sort((a, b) => b.workload - a.workload || a.income - b.income)[0];
    if (!heavy || !sell(s, p.id, heavy.uid)) break;
  }
  const exp = expenseMonthly(p, A);
  const d = s.content.dreams.find((x) => x.id === p.dreamId);
  const wantsZero = !!d?.conds.some((c) => c.m === 'debt' && c.op === '==' && c.v === 0);
  const targets = [...p.debts].filter((x) => x.rate >= 0.05 || wantsZero).sort((a, b) => b.rate - a.rate || a.principal - b.principal);
  for (const debt of targets) {
    const spare = p.cash - p.traits.buffer * exp;
    if (spare >= debt.principal) repay(s, p.id, debt.uid);
    else if (wantsZero && spare > 20) repay(s, p.id, debt.uid, r2(spare));
  }
}

/* ---------- 定時發生的事 ---------- */

/** 大盤：今年好，明年多半也還不錯（一段一段的景氣，而不是每年亂跳）。
 *  z(t) = φ·z(t−1) + (1−φ)·ε：每年的波動變小，但很多年加起來的起伏跟每年獨立抽一樣（不改長期的貧富差距） */
const WORLD_PHI = 0.8;   // 景氣大約 5 年轉一次
function drawWorld(s: GameState) {
  const ar = (prev = 0) => r2(WORLD_PHI * prev + (1 - WORLD_PHI) * s.rng.gauss() * 1.0);
  s.world = { equity: ar(s.world.equity), property: ar(s.world.property) };
}

function settle(s: GameState, A: number) {
  const cfg = s.content.config;
  const y = A - 1;
  for (const p of s.players) {
    if (!p.alive) continue;
    const salary = p.retired
      ? p.baseSalary * s.settings.pension * 12
      : p.baseSalary * Math.max(0, 1 + activeMods(p, 'salaryPct', y)) * 12 * Math.max(0, 1 - p.yearUnemployed);
    const passive = passiveMonthly(p) * 12, active = activeMonthly(p) * 12, living = livingMonthly(p, y) * 12;
    let debtPay = 0;
    for (const d of p.debts) {
      debtPay += debtYearly(d);
      d.principal = r2(Math.max(0, d.principal - Math.min(d.annualPrincipal, d.principal)));
    }
    p.debts = p.debts.filter((d) => d.principal > 0.005);
    const saved = r2(salary + passive + active - living - debtPay);
    const startCash = p.yearStartCash;
    p.cash = r2(p.cash + saved);
    const rec: YearRecord = {
      age: y, startCash, salary: r2(salary), passive: r2(passive), active: r2(active), living: r2(living),
      debtPay: r2(debtPay), saved, ops: p.yearOps, endCash: p.cash,
    };
    p.history.push(rec);
    if (p.cash < 0) {
      const amt = r2(-p.cash);
      p.debts.push({ uid: ++s.uid, name: '緊急信貸', principal: amt, annualPrincipal: r2(amt / cfg.money.emergencyLoanYears), rate: cfg.money.emergencyLoanRate, consumer: true });
      p.cash = 0; p.stats.emergencyLoans++;
      if (p.stats.emergencyLoans === 1) mark(s, p, 'loan', '第一次借了緊急信貸');
      emit(s, { kind: 'loan', age: A, pid: p.id, amount: amt });
    }
    p.yearOps = []; p.yearUnemployed = 0; p.yearStartCash = p.cash;
    if (cfg.money.livingGrowth) p.living = r2(p.living * (1 + cfg.money.livingGrowth));   // 物價和生活水準慢慢變高
    // 市場：四人共用同一個大盤，生意各看各的。4% 提領多領的部分先從市值扣
    for (const a of p.assets) {
      if (a.withdraw > 0) a.value = r2(Math.max(0, a.value - Math.max(0, a.value * a.withdraw - a.income * 12)));
      const m = cfg.market[a.kind];
      const z = a.vol !== undefined || a.kind === 'business' ? s.rng.gauss()
        : a.kind === 'property' || a.kind === 'home' ? s.world.property! : s.world.equity!;
      a.value = r2(Math.max(0, a.value * (1 + (a.drift ?? m.drift) + (a.vol ?? m.vol) * z)));
    }
    // 精力
    const load = (p.employed && !p.retired ? cfg.energy.jobLoad : 0) + p.assets.reduce((t, a) => t + a.workload, 0) + activeMods(p, 'load', y);
    const delta = regenFor(y, cfg) - load;
    setEnergy(s, p, p.energy + delta);
    emit(s, { kind: 'settle', age: A, pid: p.id, record: rec, energyDelta: delta });
    checkDeath(s, p, '長期透支，過勞');
    if (!p.alive) continue;
    p.mods = p.mods.filter((m) => m.untilAge === undefined || m.untilAge > A);
    const due = p.delayed.filter((d) => d.age <= A);
    p.delayed = p.delayed.filter((d) => d.age > A);
    for (const d of due) {
      const b = snap(s, p);
      applyEffects(s, p, d.then, d.cause);
      const delta = diff(s, p, b);
      // 同一句回響一生只講一次（同一張卡抽到兩次時，第二次只結算數字）
      const said = !!d.text && s.log.some((e) => e.kind === 'echo' && e.pid === p.id && e.text === d.text);
      const text = said ? undefined : d.text;
      if (text || moved(delta)) emit(s, { kind: 'echo', age: A, pid: p.id, cause: d.cause, text, delta });
    }
    if (A >= cfg.retire.age && !p.retired) {
      p.retired = true;
      mark(s, p, 'retire', '退休了');
      emit(s, { kind: 'retire', age: A, pid: p.id });
    }
    if (!p.isHuman) housekeeping(s, p, A);
    refresh(s, p);
  }
  drawWorld(s);
}

function era(s: GameState, e: GameState['eraPlan'][number]) {
  emit(s, { kind: 'era', age: ageOf(s), id: e.id, title: e.title, text: e.text });
  if (e.world) s.world = { ...s.world, ...e.world };   // 時代事件定下這幾年的景氣
  for (const p of s.players) {
    if (!p.alive) continue;
    applyEffects(s, p, e.effects.all, e.title);
    applyEffects(s, p, e.effects.jobs?.[p.job.id], e.title);
    if (!p.assets.some((a) => a.kind === 'property' || a.kind === 'home')) applyEffects(s, p, e.effects.noProperty, e.title);
    checkDeath(s, p, e.title);
    refresh(s, p);
  }
}

/** 每 5 年敲鐘：「五年又過去了。」60 歲再加一句「時間不多了。」只提醒時間，不看玩家狀態（12/03 Louis 定） */
function elder(s: GameState, A: number) {
  const p = s.players[0]!;
  if (!p.alive) return;
  const lines = s.content.elder;
  emit(s, { kind: 'elder', age: A, key: 'fiveYears', text: s.rng.pick(lines.fiveYears!) });
  if (A >= s.content.config.elder.warnAge && !s.warned60) {
    s.warned60 = true;
    emit(s, { kind: 'elder', age: A, key: 'warn60', text: s.rng.pick(lines.warn60!) });
  }
}

function onBeat(s: GameState) {
  const bpy = s.content.config.time.beatsPerYear;
  // 上一拍你沒按：對手照走，你那一拍沒了（輪流走沒有這回事：不按時間就不走）
  if (s.rollOpen && !s.settings.turnBased) {
    s.rollOpen = false;
    move(s, s.players.filter((p) => p.alive && !p.isHuman), true);
  }
  for (const p of s.players) {
    if (!p.alive) continue;
    if (!p.employed && !p.retired) p.yearUnemployed = Math.min(1, p.yearUnemployed + 1 / bpy);
    if (p.layer === 'hell') {
      p.hellBeats++; p.stats.hellBeats++;
      if (p.hellBeats >= s.content.config.board.hellMaxBeats) { leaveHell(s, p, '撐過最難的時候了'); refresh(s, p); }
    }
    if (p.layer === 'heaven') p.stats.heavenBeats++;
  }
  const me = human(s);
  if (s.settings.turnBased) {
    s.oppQueue = [];
    if (me && me.alive && !s.settings.autoRoll) s.rollOpen = true;
    else {
      move(s, s.players.filter((p) => p.alive && p.isHuman && !p.pending), false);
      s.oppQueue = s.players.filter((p) => p.alive && !p.isHuman).map((p) => p.id);
    }
    s.beat++;
    return;
  }
  if (me && me.alive && !s.settings.autoRoll) s.rollOpen = true;
  else move(s, s.players.filter((p) => p.alive && !(p.isHuman && p.pending)), false);
  s.beat++;
}

/** 讓遊戲時間往前走 dt 秒，期間該發生的事依序發生 */
export function advance(s: GameState, dt: number) {
  if (s.over) return;
  const cfg = s.content.config, c = s.clock;
  const target = Math.min(s.t + dt, c.total);
  for (;;) {
    const beatAge = cfg.time.startAge + s.beat / cfg.time.beatsPerYear;
    const cands: { at: number; run: () => void }[] = [];
    if (s.nextSettleAge <= cfg.time.endAge) {
      const A = s.nextSettleAge;
      cands.push({ at: c.timeAt(A) - 1e-6, run: () => { s.t = Math.max(s.t, c.timeAt(A)); settle(s, A); s.nextSettleAge++; } });
    }
    const era = s.settings.eras ? s.eraPlan.find((e) => !s.erasDone.has(e.id)) : undefined;
    if (era) cands.push({ at: c.timeAt(era.age) - 5e-7, run: () => { s.t = Math.max(s.t, c.timeAt(era.age)); s.erasDone.add(era.id); eraRun(s, era); } });
    if (s.nextElderAge < cfg.time.endAge) {
      const A = s.nextElderAge;
      cands.push({ at: c.timeAt(A) - 2e-7, run: () => { s.t = Math.max(s.t, c.timeAt(A)); elder(s, A); s.nextElderAge += cfg.elder.everyYears; } });
    }
    if (beatAge < cfg.time.endAge) cands.push({ at: c.timeAt(beatAge), run: () => { s.t = Math.max(s.t, c.timeAt(beatAge)); onBeat(s); } });
    cands.sort((a, b) => a.at - b.at);
    const next = cands[0];
    if (!next || next.at > target) break;
    next.run();
  }
  s.t = target;
  if (s.t >= c.total && !s.over) {
    s.over = true; s.rollOpen = false;
    emit(s, { kind: 'end', age: cfg.time.endAge });
  }
}
const eraRun = era;

/** 模擬用：一口氣跑完整局（全部電腦） */
export function runToEnd(s: GameState, step = 1) {
  while (!s.over) {
    advance(s, step);
    const me = human(s);
    autoResolve(s);
    if (s.rollOpen) roll(s);
  }
}

/* ---------- 結局用 ---------- */

export function results(s: GameState) {
  const age = ageOf(s);
  return s.players.map((p) => {
    const d = s.content.dreams.find((x) => x.id === p.dreamId)!;
    return {
      id: p.id, name: p.name, charId: p.charId, job: p.job.name, jobId: p.job.id, dream: d.name, dreamId: d.id,
      dreamDoneAge: p.dreamDoneAge, dreamMet: dreamMet(p, d.conds, age), dreamTotal: d.conds.length,
      alive: p.alive, deathAge: p.deathAge, deathCause: p.deathCause, deathSelf: p.deathSelf,
      netWorth: r2(metric(p, 'netWorth', age)), cash: p.cash, passive: passiveMonthly(p), energy: p.energy, layer: p.layer,
      decisions: p.decisions.length, stats: p.stats,
    };
  });
}
