// 人生流 M7 引擎的資料形狀。單位：萬元；salary、living、income 都是每月。
import type { Rng } from './rng.ts';
import type { Clock } from './clock.ts';

export type Layer = 'heaven' | 'earth' | 'hell';
export type Tile = 'opp' | 'mkt' | 'aware' | 'life' | 'rest' | 'adv' | 'storm' | 'radv' | 'hadv' | 'big' | 'exit';
export type Weight = 'light' | 'mid' | 'heavy';
export type AssetKind = 'fund' | 'stock' | 'bond' | 'property' | 'home' | 'business' | 'side' | 'car';

/* ---------- 內容（content/ 讀進來的樣子） ---------- */

export interface DebtSpec { name?: string; principal: number; years: number; rate: number }
export interface AssetSpec {
  name: string; kind: AssetKind; value: number; income: number;
  workload?: number; active?: boolean; vol?: number; debt?: DebtSpec;
  /** 這項資產自己的年漲幅（沒寫就用 config.market） */
  drift?: number;
}
export type Effect =
  | { cash: number }
  | { cashPct: number }
  /** 現金加減「幾個月的支出」（逆境用：有預備金的人撐得住） */
  | { cashMonths: number }
  /** 全部身家（現金、每項資產的市值和收入、每筆負債）都變成 1＋pct 倍；離婚分一半＝-0.5 */
  | { wealthPct: number }
  | { energy: number }
  | { asset: AssetSpec }
  | { debt: DebtSpec }
  | { salaryPct: { v: number; years?: number } }
  | { living: { v: number; years?: number } }
  | { load: { v: number; years?: number } }
  /** 市值變 1＋pct 倍；income 有寫的話，每月收入也變 1＋income 倍（行情卡：租金、配息變化） */
  | { market: { kinds: AssetKind[]; pct: number; income?: number; /** 只動這個名字的資產（例：借貸平台倒了不該連定存一起歸零） */ name?: string } }
  /** 銀行貸款利率加減（行情卡：升息、降息），不會低於 0 */
  | { debtRate: number }
  | { unemployed: true }
  | { exit: true }
  | { flag: string }
  | { restRoll: true }
  | { bonus: true }
  /** 幾年後才發生；text＝那時候畫面上說的一句話（12/04 敘事有感：後果會回來） */
  | { delay: { years: number; then: Effect[]; text?: string } }
  | { chance: { p: number; then: Effect[]; else?: Effect[] } };

export interface OptionSpec {
  label: string;
  cost?: { cash?: number; energy?: number };
  effects?: Effect[];
  tags?: string[];
  /** 選了之後的場景（一句話，誰、發生什麼）。沒寫就只顯示數字變化 */
  after?: string;
  /** 寫進「這一生的故事」的那一句（例：和大學同學結婚）；沒寫就用引擎預設（結婚了、買了自己住的房子⋯⋯） */
  story?: string;
}
/** 機會卡的類別：踩到機會格先三選一（副業／金融／企業／房地產） */
export type OppCat = 'side' | 'fin' | 'biz' | 'estate';
export const OPP_CATS: readonly OppCat[] = ['side', 'fin', 'biz', 'estate'];
export const OPP_CAT_NAME: Record<OppCat, string> = { side: '副業', fin: '金融', biz: '企業', estate: '房地產' };
export interface CardSpec {
  id: string; tile: Tile; title: string; text: string;
  cat?: OppCat;
  ages?: [number, number];
  needs?: string[];
  /** 頻率（12/04 Louis：卡片重複太高）：once＝一生只會發生一次；cooldown＝發生後幾年內不會再來（沒寫用格子的預設） */
  once?: boolean;
  cooldown?: number;
  /** 輕重（12/04 Louis：大事才停下來給震撼）：light 小事飄一行字、mid 翻牌、heavy 人生大事（變暗、停頓、震動）。沒寫看 cardWeight 的預設 */
  weight?: Weight;
  options?: OptionSpec[];
  effects?: Effect[];
  /** 逆境的輕重（12/04）：light 小事只在人間風雨格；heavy 大事放逆境、天堂逆境、地獄逆境。沒寫四種都放 */
  sev?: 'light' | 'heavy';
  /** 12/08 改編卡（財富流原卡改名字、數字、文字）：開發版換成原卡時也留下來，取代對應的原卡 */
  adapted?: boolean;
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
  /** 同齡人在畫面上說的話：buy／heaven／hell／dream／ahead／behind／meet */
  lines?: Partial<Record<string, string[]>>;
}
export interface EraSpec {
  id: string; age: number; title: string; text: string;
  /** 這一年的大盤（股市 equity、房市 property，0＝普通、±2＝很熱／很冷）：之後幾年的行情消息跟著走 */
  world?: { equity?: number; property?: number };
  effects: { all?: Effect[]; jobs?: Record<string, Effect[]>; noProperty?: Effect[] };
}

export interface Config {
  time: { startAge: number; endAge: number; secondsPerYear: number; accel: { from: number; to: number }; beatsPerYear: number };
  energy: { cap: number; deathBelow: number; regen: { from: number; to: number; gain: number }[]; jobLoad: number; restDie: number };
  money: {
    emergencyLoanRate: number; emergencyLoanYears: number; sellRatio: number; bonusMonths: number; bonusEnergy: number;
    /** 4% 提領：這些種類每年領「配息」或「市值×比例」較高的那個，多領的從市值扣 */
    withdrawRate: number; withdrawKinds: AssetKind[];
    /** 生活費每年變高多少（0.01＝1%） */
    livingGrowth?: number;
  };
  retire: { age: number; pension: number };
  market: Record<AssetKind, { drift: number; vol: number }>;
  board: {
    earth: Partial<Record<Tile, number>>; heaven: Partial<Record<Tile, number>>; hell: Partial<Record<Tile, number>>;
    youngAdversityHalf: boolean; hellMaxBeats: number;
  };
  /** 人生風雨：只換人間的逆境格（掉地獄）和小風雨格（留在人間）的比重 */
  difficulty: { default: string; levels: Record<string, { name: string; adv: number; storm: number }> };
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
  /** 長者在遊戲中說的話：fiveYears 每 5 年、warn60 60 歲。只提醒時間，不依狀態給回饋 */
  elder: Record<string, string[]>;
}

/* ---------- 遊戲中的狀態 ---------- */

export interface Asset {
  uid: number; name: string; kind: AssetKind; value: number; income: number;
  workload: number; active: boolean; vol?: number; drift?: number; boughtAge: number; cost: number;
  /** 4% 提領的比例；0＝只領配息 */
  withdraw: number;
}
export interface Debt {
  uid: number; name: string; principal: number; annualPrincipal: number; rate: number; assetUid?: number; consumer: boolean;
}
/** 一件事前後，身上的數字差多少（畫面上用來讓人「有感」） */
export interface Delta { cash: number; energy: number; flow: number }
/** 這一生的故事：結婚、生小孩、買房、掉進谷底⋯⋯結局時排成一條時間線 */
export interface StoryBeat { age: number; key: string; text: string }

export interface Mod { kind: 'salaryPct' | 'living' | 'load'; v: number; untilAge?: number }
export interface Pending { age: number; then: Effect[]; cause: string; text?: string }

export interface YearRecord {
  age: number; startCash: number; salary: number; passive: number; active: number;
  living: number; debtPay: number; saved: number; ops: { label: string; v: number }[]; endCash: number;
}
export interface Decision {
  age: number; cardId: string; title: string; option: number; label: string; tags: string[];
  cashCost: number; energyCost: number; deltaIncome: number;
  /** 硬接：要花精力，接完精力撐不到下次結算（畫面的紅字警告也用這個） */
  strain: boolean;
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
  story: StoryBeat[];
  employed: boolean;
  retired: boolean;
  alive: boolean;
  deathAge?: number;
  deathCause?: string;
  /** 倒下前兩年內有硬接，或長期透支＝自己造成的 */
  deathSelf?: boolean;
  dreamId: string;
  dreamDoneAge?: number;
  hellBeats: number;       // 這次在地獄待了幾拍
  yearUnemployed: number;  // 這一年失業了幾年（0–1）
  yearOps: { label: string; v: number }[];
  yearStartCash: number;
  history: YearRecord[];
  decisions: Decision[];
  seenTiles: Set<string>;
  /** 每張卡（用標題認）上次出現在幾歲：卡片頻率用（12/04 重複修正） */
  seen: Map<string, number>;
  pending: { card: CardSpec } | { pick: OppCat[]; tile: Tile } | null;   // 只有玩家會有：等你選類別（pick）或選項（card）
  stats: {
    adversities: number; storms: number; noBuffer: number; rests: number; bonuses: number; heavenBeats: number; hellBeats: number;
    falls: number; flights: number; dodged: number; emergencyLoans: number; sold: number;
  };
  status: string;          // 一句近況
}

export type GameEvent =
  | { kind: 'roll'; age: number; rolls: { pid: number; n: number }[]; missed: boolean }
  | { kind: 'land'; age: number; pid: number; tile: Tile; layer: Layer; pos: number }
  | { kind: 'card'; age: number; pid: number; cardId: string; title: string; text: string; auto: boolean; option?: number; label?: string; after?: string; delta?: Delta; weight: Weight }
  /** 以前的決定，現在有了結果（delay 到期） */
  | { kind: 'echo'; age: number; pid: number; cause: string; text?: string; delta: Delta }
  /** 人生的里程碑（結婚、有了孩子、買房⋯⋯） */
  | { kind: 'story'; age: number; pid: number; key: string; text: string }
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
  /** 輪流走（12/17 Louis 定）：你擲骰、落地、選完，對手才一位一位走；時間只在整輪走完才往前一拍 */
  turnBased: boolean;
  eras: boolean;
  pension: number;
  youngAdversityHalf: boolean;
  /** 人生風雨：easy／normal／hard */
  difficulty: string;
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
  /** 輪流走：這一拍還沒輪到的對手（照座位順序） */
  oppQueue: number[];
  world: Record<string, number>;   // 今年的市場報酬（fund/stock/property…）
  events: GameEvent[];             // 從上次 drain 之後發生的事
  log: GameEvent[];                // 整局紀錄
  over: boolean;
  uid: number;
  rng: Rng;
  clock: Clock;
}
