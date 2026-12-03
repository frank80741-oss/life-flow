// 終端機工具用：從 content/ 讀資料（畫面那邊由 Vite 直接 import）。
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import type { Content } from '../../src/engine/types.ts';

const root = join(import.meta.dirname, '..', '..', 'content');
const y = (f: string) => parse(readFileSync(join(root, f), 'utf8'));

/** deck：'mine' 原創卡；'orig' 財富流原卡（只在本機：參考/原卡測試/cards.json），休息、出口、地獄逆境、行情仍用原創卡 */
export function loadContent(deck: 'mine' | 'orig' = 'mine'): Content {
  let cards = readdirSync(join(root, 'cards')).filter((f) => f.endsWith('.yaml')).sort().flatMap((f) => y(join('cards', f)) ?? []);
  if (deck === 'orig') {
    const orig = JSON.parse(readFileSync(join(root, '..', '參考', '原卡測試', 'cards.json'), 'utf8'));
    cards = [...orig, ...cards.filter((c: { tile: string }) => ['rest', 'exit', 'hadv', 'mkt'].includes(c.tile))];
  }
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
