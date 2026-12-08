// 12/04 Louis：遊戲裡的卡全部換成以前 Notion 上的財富流卡（機會、大機會、結婚、覺察、逆流、行情）。
// 原卡照抄實體財富流，只能在本機測試：檔案在 參考/原卡測試/cards.json（由 參考/原卡測試/轉換.cjs 產生，不進 repo），
// 畫面只有開發伺服器拿得到，打包不會帶進去。財富流沒有的格子（休息／年終、地獄出口）照舊用原創卡。
import type { CardSpec, OppCat, Tile } from './types.ts';

/** 原卡的分類 → 機會格三選一的類別（大機會「項目」多是事業，歸企業） */
const ORIG_CAT: Record<string, OppCat> = { 企業: 'biz', 副業: 'side', 金融: 'fin', 房地產: 'estate', 項目: 'biz' };
/** 逆流卡分兩級（12/04 敘事有感）：小事（sev: light）只在人間的風雨格；大事掉進地獄的逆境、天堂的逆境、地獄裡的逆境。
 *  沒分級的舊卡四種格子都放 */
const ADV_TILES: Tile[] = ['storm', 'adv', 'radv', 'hadv'];
const tilesFor = (sev?: string): Tile[] => (sev === 'light' ? ['storm'] : sev === 'heavy' ? ['adv', 'radv', 'hadv'] : ADV_TILES);
/** 財富流沒有、要留原創卡的格子。人生格也留：原卡的人生格只有結婚和生小孩，結婚後就沒卡了（12/04 敘事修正） */
const KEEP_MINE: Tile[] = ['rest', 'exit', 'life'];

type OrigCard = CardSpec & { src?: string };
/** 牌組：原創的休息、出口、人生格＋改編卡（adapted）＋還沒改編的原卡（只在開發伺服器有）。
 *  12/08 起上線版也走這裡（orig 是空的）：舊的原創初稿只留休息、出口、人生格，其他由改編卡取代。 */
export function origDeck(mine: CardSpec[], orig: OrigCard[] = []): CardSpec[] {
  const out: CardSpec[] = mine.filter((c) => KEEP_MINE.includes(c.tile) && !c.adapted);
  for (const c of [...mine.filter((x) => x.adapted), ...orig]) {
    if (c.tile === 'opp' || c.tile === 'big') out.push({ ...c, cat: c.cat ?? ORIG_CAT[(c as OrigCard).src ?? ''] ?? 'biz' });
    else if (c.tile === 'adv') for (const t of tilesFor(c.sev)) out.push({ ...c, id: t === 'adv' ? c.id : `${c.id}-${t}`, tile: t });
    else out.push(c);
  }
  return out;
}
