// 終端機工具用：從 content/ 讀資料（畫面那邊由 Vite 直接 import）。
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import type { Content } from '../../src/engine/types.ts';
import { origDeck } from '../../src/engine/deck.ts';

const root = join(import.meta.dirname, '..', '..', 'content');
const y = (f: string) => parse(readFileSync(join(root, f), 'utf8'));

/** deck：'mine' 原創卡；'orig' 財富流原卡（只在本機：參考/原卡測試/cards.json；12/04 起畫面開發版預設這個），休息、出口仍用原創卡 */
export type Deck = 'mine' | 'orig';
export function deckFromArgs(args: string[]): Deck { return args.includes('--orig') ? 'orig' : 'mine'; }
export function loadContent(deck: Deck = 'mine'): Content {
  let cards = readdirSync(join(root, 'cards')).filter((f) => f.endsWith('.yaml')).sort().flatMap((f) => y(join('cards', f)) ?? []);
  // 12/08 原卡全部改編完：兩種都用改編牌組；--orig 只是再加上還沒改編的原卡（現在是 0 張）
  const origFile = join(root, '..', '參考', '原卡測試', 'cards.json');
  const orig = deck !== 'mine' && existsSync(origFile) ? JSON.parse(readFileSync(origFile, 'utf8')) : [];
  cards = origDeck(cards, orig);
  const ev = y('events.yaml');
  return {
    config: y('config.yaml'),
    jobs: JSON.parse(readFileSync(join(root, 'jobs.json'), 'utf8')).jobs,
    dreams: y('dreams.yaml'),
    characters: y('characters.yaml'),
    cards,
    eras: ev.eras,
    elder: ev.elder,
  };
}
