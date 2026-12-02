// 終端機工具用：從 content/ 讀資料（畫面那邊由 Vite 直接 import）。
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import type { Content } from '../../src/engine/types.ts';

const root = join(import.meta.dirname, '..', '..', 'content');
const y = (f: string) => parse(readFileSync(join(root, f), 'utf8'));

export function loadContent(): Content {
  const cards = readdirSync(join(root, 'cards')).filter((f) => f.endsWith('.yaml')).sort().flatMap((f) => y(join('cards', f)) ?? []);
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
