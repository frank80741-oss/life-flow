// npm run check：檢查 content/ 資料
import { loadContent } from './lib/loadContent.ts';
import { validate } from '../src/engine/validate.ts';

const c = loadContent(process.argv.includes('--orig') ? 'orig' : 'mine');
const problems = validate(c);
const count = (t: string) => c.cards.filter((x) => x.tile === t).length;
console.log(`卡片 ${c.cards.length} 張（機會 ${count('opp')}、大機會 ${count('big')}、人生 ${count('life')}、休息 ${count('rest')}、逆境 ${count('adv')}、地獄逆境 ${count('hadv')}、出口 ${count('exit')}、行情 ${count('mkt')}、覺察 ${count('aware')}）`);
console.log(`職業 ${c.jobs.length}、夢想 ${c.dreams.length}、角色 ${c.characters.length - 1}＋你、時代事件 ${c.eras.length}`);
if (problems.length) { console.log('\n問題：'); problems.forEach((p) => console.log('  ✗ ' + p)); process.exit(1); }
console.log('✓ 內容沒有問題');
