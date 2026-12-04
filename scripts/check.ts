// npm run check：檢查 content/ 資料
import { deckFromArgs, loadContent } from './lib/loadContent.ts';
import { storyCheck, validate } from '../src/engine/validate.ts';
import { boardWeights, createGame } from '../src/engine/index.ts';
import type { Layer, Tile } from '../src/engine/index.ts';

const c = loadContent(deckFromArgs(process.argv));
const problems = validate(c);
const count = (t: string) => c.cards.filter((x) => x.tile === t).length;
console.log(`卡片 ${c.cards.length} 張（機會 ${count('opp')}、大機會 ${count('big')}、人生 ${count('life')}、休息 ${count('rest')}、逆境 ${count('adv')}、地獄逆境 ${count('hadv')}、出口 ${count('exit')}、行情 ${count('mkt')}、覺察 ${count('aware')}）`);
console.log(`職業 ${c.jobs.length}、夢想 ${c.dreams.length}、角色 ${c.characters.length - 1}＋你、時代事件 ${c.eras.length}`);
// 格子制度表：config.yaml 的 board＋difficulty 換算成百分比
const NAME: Record<string, string> = { opp: '機會（選）', big: '大機會（選）', life: '人生（選）', rest: '休息／年終（選）', mkt: '行情', aware: '覺察', storm: '小風雨', adv: '逆境', exit: '出口' };
const s = createGame(c, { seed: 'check', allAI: true });
const layers: [Layer, string][] = [['heaven', '天堂'], ['earth', '人間'], ['hell', '地獄']];
const pctOf = layers.map(([l]) => { const w = boardWeights(s, l); const t = Object.values(w).reduce((a, b) => a + (b ?? 0), 0); return Object.fromEntries(Object.entries(w).map(([k, v]) => [k, ((v ?? 0) / t) * 100])); });
const tiles = Object.keys(NAME) as Tile[];
console.log(`\n格子制度（人生風雨：${c.config.difficulty.levels[s.settings.difficulty]?.name}）`);
console.log(['格子', ...layers.map(([, n]) => n)].join('\t'));
for (const t of tiles) if (pctOf.some((p) => p[t])) console.log([NAME[t], ...pctOf.map((p) => (p[t] ? p[t].toFixed(1) + '%' : '—'))].join('\t'));
console.log(['要選的合計', ...pctOf.map((p) => ((p.opp ?? 0) + (p.big ?? 0) + (p.life ?? 0) + (p.rest ?? 0)).toFixed(0) + '%')].join('\t'));
const story = storyCheck(c);
if (story.length) { console.log(`\n敘事檢查（${story.length} 張）：`); story.forEach((p) => console.log('  △ ' + p)); }
else console.log('\n✓ 敘事檢查：前提、年紀、文字都沒問題');
if (problems.length) { console.log('\n問題：'); problems.forEach((p) => console.log('  ✗ ' + p)); process.exit(1); }
console.log('✓ 內容沒有問題');
