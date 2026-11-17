// 編譯後的內容（引擎實際使用的形狀）與遊戲過程中的場景。
import type { Condition, EvalState } from './expr.ts';

export type Effects = ReadonlyArray<readonly [stat: string, delta: number]>;
export type Text = (s: EvalState) => string;

export interface StatDef {
  id: string;
  name: string;
  start: number;
  min: number;
  max: number;
  show: boolean;
}

export interface Stage {
  id: string;
  until: number;
  background?: string;
  chord?: number[];
}

export interface Birth {
  year: number;
  text: string;
  weight: number;
}
export interface Home {
  id: string;
  text: string;
  short: string;
  effects: Effects;
  weight: number;
}
export interface Job {
  id: string;
  name: string;
  effects: Effects;
  weight: number;
  when?: Condition;
}

export type Beat =
  | { kind: 'slot'; id: string; from: number; to: number }
  | { kind: 'fate'; age: number };

export interface Lock {
  when: Condition;
  reason: Text;
}
export interface Option {
  label: Text;
  effects: Effects;
  flags: string[];
  story: Text;
  locks: Lock[];
}
export interface Card {
  id: string;
  slots: string[];
  age?: number;
  icon: string;
  when?: Condition;
  weight: number;
  group?: string;
  seconds?: number;
  text: Text;
  /** 猶豫時命運替你選的選項（從 0 算）。 */
  default: number;
  options: Option[];
}

export interface Fate {
  id: string;
  kind: 'luck' | 'causal';
  from?: string;
  when?: Condition;
  weight: number;
  text: Text;
  effects: Effects;
  flags: string[];
}

export interface Era {
  year: number;
  icon: string;
  kid?: Text;
  adult?: Text;
  effects: Effects;
  when?: Condition;
}
export interface Moment {
  age: number;
  icon: string;
  text: Text;
  button: string;
  when?: Condition;
}
export interface Snippet {
  age: number;
  text: Text;
  when?: Condition;
  /** 大於 0 時，這句話有機會被結局選為關鍵時刻。 */
  ending: number;
}

export interface EndingDef {
  chapters: { title: string; from: number; to: number }[];
  perChapter: number;
  agePrefix: string;
  weights: Record<EndingWeight, number>;
  lockedSuffix: string[];
  hesitatedSuffix: string[];
  thresholds: { high: number; mid: number };
  finalLines: { stat: string; high: string; mid: string; low: string }[];
  closing: string;
  identity: { stat: string; text: string }[];
  headline: string;
  ghost: { from: number; to: number; lead: string; body: string };
  questions: { text: string; when?: Condition; weight: number }[];
  shareText: string;
}

export const ENDING_WEIGHTS = [
  'choice',
  'causedFate',
  'hesitated',
  'locked',
  'flag',
  'jitter',
  'fateCausal',
  'fateLuck',
  'moment',
  'eraKid',
  'eraAdultEffect',
  'eraAdult',
] as const;
export type EndingWeight = (typeof ENDING_WEIGHTS)[number];

export interface Config {
  endAge: number;
  thinkSeconds: number;
  adultAge: number;
  minEraAge: number;
  causalRatio: number;
  interludeMaxChild: number;
  interludeMaxAdult: number;
}

export interface Content {
  config: Config;
  stages: Stage[];
  stats: StatDef[];
  births: Birth[];
  homes: Home[];
  jobs: Job[];
  timeline: Beat[];
  cards: Card[];
  fates: Fate[];
  eras: Era[];
  moments: Moment[];
  snippets: Snippet[];
  ending: EndingDef;
}

// ───────── 遊戲過程 ─────────

export interface ChoiceLog {
  cardId: string;
  option: number;
  age: number;
  label: string;
  alts: string[];
  flags: string[];
  hesitated: boolean;
  /** 其他選項都被鎖住，只剩這一條路。 */
  forced: boolean;
  lockedCount: number;
  story: string;
}
export interface FateLog {
  id: string;
  age: number;
  text: string;
  causal: boolean;
  from?: string;
}
export interface EraLog {
  age: number;
  year: number;
  text: string;
  icon: string;
  kid: boolean;
  hasEffect: boolean;
}
export interface MomentLog {
  age: number;
  text: string;
}
export interface SnippetLog {
  age: number;
  text: string;
  ending: number;
}

export interface GameState {
  name: string;
  seed: string;
  born: number;
  home: Home;
  job: Job;
  age: number;
  stats: Record<string, number>;
  flags: Record<string, number>;
  seen: Set<string>;
  groups: Set<string>;
  log: ChoiceLog[];
  fates: FateLog[];
  eras: EraLog[];
  moments: MomentLog[];
  snippets: SnippetLog[];
  hesitated: number;
  locked: number;
  /** 沒有任何候選卡而被跳過的槽位（給模擬報告用）。 */
  skippedSlots: string[];
}

export type InterludeBeat =
  | { kind: 'snippet'; age: number; text: string }
  | { kind: 'era'; age: number; year: number; icon: string; text: string }
  | { kind: 'moment'; age: number; year: number; icon: string; text: string; button: string };

export interface BirthScene {
  type: 'birth';
  name: string;
  year: number;
  yearText: string;
  homeText: string;
  jobName: string;
}
export interface InterludeScene {
  type: 'interlude';
  fromAge: number;
  toAge: number;
  born: number;
  beats: InterludeBeat[];
}
export interface ChoiceScene {
  type: 'choice';
  cardId: string;
  age: number;
  year: number;
  icon: string;
  text: string;
  seconds: number;
  options: { label: string; locked?: string }[];
  /** 時鐘走完時要送出的選項。 */
  defaultOption: number;
  progress: number;
}
export interface FateScene {
  type: 'fate';
  age: number;
  year: number;
  text: string;
  causal: boolean;
  progress: number;
}
export interface EndingScene {
  type: 'ending';
  name: string;
  born: number;
  endAge: number;
  chapters: { title: string; fromAge: number; fromYear: number; toYear: number; lines: string[] }[];
  finalLines: string[];
  closing: string;
  ghost: { lead: string; body: string } | null;
  headline: string;
  identity: string;
  homeShort: string;
  jobName: string;
  stats: { id: string; name: string; value: number; min: number; max: number }[];
  question: string;
  shareText: string;
  timeline: { age: number; kind: 'choice' | 'fate' | 'era' }[];
}
export type Scene = BirthScene | InterludeScene | ChoiceScene | FateScene | EndingScene;
