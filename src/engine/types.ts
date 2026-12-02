// 人生流 M7 引擎的資料形狀。單位：萬元；salary、living、income 都是每月。
import type { Rng } from './rng.ts';
import type { Clock } from './clock.ts';

export type Layer = 'heaven' | 'earth' | 'hell';
export type Tile = 'opp' | 'mkt' | 'aware' | 'life' | 'rest' | 'adv' | 'hadv' | 'big' | 'exit';
export type AssetKind = 'fund' | 'stock' | 'bond' | 'property' | 'home' | 'business' | 'side' | 'car';

/* ---------- 內容（content/ 讀進來的樣子） ---------- */

export interface DebtSpec { name?: string; principal: number; years: number; rate: number }
export interface AssetSpec {
  name: string; kind: AssetKind; value: number; income: number;
  workload?: number; active?: boolean; vol?: number; debt?: DebtSpec;
}
export type Effect =
  | { cash: number }
  | { cashPct: number }
  | { energy: number }
  | { asset: AssetSpec }
  | { debt: DebtSpec }
  | { salaryPct: { v: number; years?: number } }
  | { living: { v: number; years?: number } }
  | { load: { v: number; years?: number } }
  | { market: { kinds: AssetKind[]; pct: number } }
  | { unemployed: true }
  | { exit: true }
  | { flag: string }
  | { restRoll: true }
  | { bonus: true }
  | { delay: { years: number; then: Effect[] } }
  | { chance: { p: number; then: Effect[]; else?: Effect[] } };

export interface OptionSpec {
  label: string;
  cost?: { cash?: number; energy?: number };
  effects?: Effect[];
  tags?: string[];
}
export interface CardSpec {
  id: string; tile: Tile; title: string; text: string;
  ages?: [number, number];
  needs?: string[];
  options?: OptionSpec[];
  effects?: Effect[];
}

export interface JobSpec {
  id: string; name: string; sector: string; salary: number; living: number; cash: number; energy: number;
  assets: { id: string; name: string; kind: AssetKind; value: number; income: number }[];
  debts: { id: string; name: string; principal: number; annualPrincipal: number; rate: number; assetId?: string }[];
  intro: string;
}
export interface DreamCond { label: string; m: string; op: '>=' | '>' | '<=' | '=='; v?: number; ref?: string; times?: number }
export interface DreamSpec { id: string; name: string; star: number; conds: DreamCond[] }
export interface Traits {
  risk: number; take: number; restBias: number; leverage: number; spend: number; buffer: number;
  energyFloor?: number; roiMin?: number;
}
export interface CharacterSpec {
  id: string; name: string; gender: string; type: string; color: string; likelyJobs: string[]; traits: Traits; line: string;
}
export interface EraSpec {
  id: string; age: number; title: string; text: string;
  effects: { all?: Effect[]; jobs?: Record<string, Effect[]>; noProperty?: Effect[] };
}

export interface Config {
  time: { startAge: number; endAge: number; secondsPerYear: number; accel: { from: number; to: number }; beatsPerYear: number };
  energy: { cap: number; deathBelow: number; regen: { from: number; to: number; gain: number }[]; jobLoad: number; restDie: number };
  money: { emergencyLoanRate: number; emergencyLoanYears: number; sellRatio: number; bonusMonths: number; bonusEnergy: number };
  retire: { age: number; pension: number };
  market: Record<AssetKind, { drift: number; vol: number }>;
  board: {
    earth: Partial<Record<Tile, number>>; heaven: Partial<Record<Tile, number>>; hell: Partial<Record<Tile, number>>;
    youngAdversityHalf: boolean; hellMaxBeats: number;
  };
  eras: { enabled: boolean };
  elder: { everyYears: number; warnAge: number };
  ai: { energyFloor: number };
}

export interface Content {
  config: Config;
  jobs: JobSpec[];
  dreams: DreamSpec[];
  characters: CharacterSpec[];
  cards: CardSpec[];
  eras: EraSpec[];
  elder: Record<string, string[]> & { firstTile: Record<string, string> };
}

/* ---------- 遊戲中的狀態 ---------- */

export interface Asset {
  uid: number; name: string; kind: AssetKind; value: number; income: number;
  workload: number; active: boolean; vol?: number; boughtAge: number; cost: number;
}
export interface Debt {
  uid: number; name: string; principal: number; annualPrincipal: number; rate: number; assetUid?: number; consumer: boolean;
}
export interface Mod { kind: 'salaryPct' | 'living' | 'load'; v: number; untilAge?: number }
export interface Pending { age: number; then: Effect[]; cause: string }

export interface YearRecord {
  age: number; startCash: number; salary: number; passive: number; active: number;
  living: number; debtPay: number; saved: number; ops: { label: string; v: number }[]; endCash: number;
}
export interface Decision {
  age: number; cardId: string; title: string; option: number; label: string; tags: string[];
  cashCost: number; energyCost: number; deltaIncome: number;
}

export interface Player {
  id: number;
  name: string;
  isHuman: boolean;
  charId: string;          // 角色池代號；你＝you
  traits: Traits;
  color: string;
  job: JobSpec;
  baseSalary: number;
  living: number;
  cash: number;
  energy: number;
  layer: Layer;
  pos: number;             // 路上第幾格（三層位置對齊）
  assets: Asset[];
  debts: Debt[];
  mods: Mod[];
  delayed: Pending[];
  flags: Set<string>;
  employed: boolean;
  retired: boolean;
  alive: boolean;
  deathAge?: number;
  deathCause?: string;
  dreamId: string;
  dreamDoneAge?: number;
  hellBeats: number;       // 這次在地獄待了幾拍
  yearUnemployed: number;  // 這一年失業了幾年（0–1）
  yearOps: { label: string; v: number }[];
  yearStartCash: number;
  history: YearRecord[];
  decisions: Decision[];
  seenTiles: Set<string>;
  recentCards: string[];
  pending: { card: CardSpec } | null;   // 只有玩家會有（等你選）
  stats: {
    adversities: number; rests: number; bonuses: number; heavenBeats: number; hellBeats: number;
    falls: number; flights: number; dodged: number; emergencyLoans: number; sold: number;
  };
  status: string;          // 一句近況
}

export type GameEvent =
  | { kind: 'roll'; age: number; rolls: { pid: number; n: number }[]; missed: boolean }
  | { kind: 'land'; age: number; pid: number; tile: Tile; layer: Layer; pos: number }
  | { kind: 'card'; age: number; pid: number; cardId: string; title: string; text: string; auto: boolean; option?: number; label?: string }
  | { kind: 'dodge'; age: number; pid: number; text: string }
  | { kind: 'layer'; age: number; pid: number; from: Layer; to: Layer; why: string }
  | { kind: 'settle'; age: number; pid: number; record: YearRecord; energyDelta: number }
  | { kind: 'loan'; age: number; pid: number; amount: number }
  | { kind: 'era'; age: number; id: string; title: string; text: string }
  | { kind: 'elder'; age: number; key: string; text: string }
  | { kind: 'retire'; age: number; pid: number }
  | { kind: 'dream'; age: number; pid: number; dreamId: string }
  | { kind: 'death'; age: number; pid: number; cause: string }
  | { kind: 'sell'; age: number; pid: number; name: string; cash: number }
  | { kind: 'end'; age: number };

export interface Settings {
  speed: 'even' | 'accel';
  autoRoll: boolean;
  eras: boolean;
  pension: number;
  youngAdversityHalf: boolean;
}

export interface GameState {
  seed: string;
  content: Content;
  settings: Settings;
  t: number;               // 已經過幾秒（遊戲時間）
  beat: number;            // 下一拍的編號
  nextSettleAge: number;
  nextElderAge: number;
  warned60: boolean;
  erasDone: Set<string>;
  eraPlan: EraSpec[];
  players: Player[];
  /** 玩家這一拍可以擲骰；對手等你按（或等到下一拍） */
  rollOpen: boolean;
  world: Record<string, number>;   // 今年的市場報酬（fund/stock/property…）
  events: GameEvent[];             // 從上次 drain 之後發生的事
  log: GameEvent[];                // 整局紀錄
  over: boolean;
  uid: number;
  rng: Rng;
  clock: Clock;
}
