// 畫面用：Vite 直接 import content/ 的 YAML／JSON（vite.config.ts 的 yaml 外掛），跟終端機的 loadContent 同一份資料。
import type { CardSpec, Content } from '../engine/index.ts';
import { origDeck } from '../engine/index.ts';
import config from '../../content/config.yaml';
import dreams from '../../content/dreams.yaml';
import characters from '../../content/characters.yaml';
import events from '../../content/events.yaml';
import jobs from '../../content/jobs.json';

const cardFiles = import.meta.glob<CardSpec[]>('../../content/cards/*.yaml', { eager: true, import: 'default' });

/** orig：財富流原卡（開發伺服器才拿得到）；有的話全部換成原卡（休息、出口除外） */
export function browserContent(orig?: CardSpec[]): Content {
  const mine = Object.keys(cardFiles).sort().flatMap((k) => cardFiles[k] ?? []);
  // 12/08 原卡全部改編完：上線版也用改編牌組（舊原創初稿只留休息、出口、人生格）
  const cards = origDeck(mine, orig ?? []);
  const ev = events as unknown as { eras: Content['eras']; elder: Content['elder'] };
  return {
    config: config as unknown as Content['config'],
    jobs: (jobs as unknown as { jobs: Content['jobs'] }).jobs,
    dreams: dreams as unknown as Content['dreams'],
    characters: characters as unknown as Content['characters'],
    cards,
    eras: ev.eras,
    elder: ev.elder,
  };
}
