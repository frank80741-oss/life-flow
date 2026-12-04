// npm run life -- [種子] [--detail]：在終端機跑一局（四個都是電腦），印出四人的一生
import { deckFromArgs, loadContent } from './lib/loadContent.ts';
import {
  createGame, advance, drain, autoResolve, roll, ageOf, results, LAYER_NAME,
  passiveMonthly, expenseMonthly, netWorth, cashflowMonthly,
} from '../src/engine/index.ts';

const args = process.argv.slice(2);
const seed = args.find((a) => !a.startsWith('--')) ?? String(Date.now());
const detail = args.includes('--detail');
const c = loadContent(deckFromArgs(args));
const s = createGame(c, { seed, allAI: true });
const f = (v: number) => (Math.round(v * 10) / 10).toLocaleString('zh-TW');
const name = (pid: number) => s.players[pid]!.name;
const dreamName = (id: string) => c.dreams.find((d) => d.id === id)!.name;

console.log(`\n人生流｜種子 ${seed}\n`);
for (const p of s.players) console.log(`  ${p.name.padEnd(3, '　')}${p.job.name}（月薪 ${f(p.baseSalary)}、現金 ${f(p.cash)}、精力 ${p.energy}）夢想：${dreamName(p.dreamId)}`);
console.log(`  時代事件：${s.eraPlan.map((e) => `${e.age} 歲 ${e.title}`).join('、')}\n`);

const snap = (A: number) => {
  console.log(`── ${A} 歲 ──`);
  for (const p of s.players) {
    if (!p.alive) { console.log(`  ${p.name}　（${Math.floor(p.deathAge!)} 歲過勞倒下）`); continue; }
    console.log(`  ${p.name.padEnd(3, '　')}${LAYER_NAME[p.layer]}｜現金 ${f(p.cash)}｜月現金流 ${f(cashflowMonthly(p, A, s.settings.pension))}｜被動 ${f(passiveMonthly(p))}／支出 ${f(expenseMonthly(p, A))}｜淨資產 ${f(netWorth(p))}｜精力 ${f(p.energy)}｜${p.status}`);
  }
};

let lastSnap = 22;
while (!s.over) {
  advance(s, 1);
  autoResolve(s);
  if (s.rollOpen) roll(s);
  for (const e of drain(s)) {
    const a = Math.floor(e.age);
    if (e.kind === 'era') console.log(`\n★ ${a} 歲 時代事件：${e.title}｜${e.text}\n`);
    if (e.kind === 'layer') console.log(`  ${a} 歲 ${name(e.pid)} ${LAYER_NAME[e.from]} → ${LAYER_NAME[e.to]}（${e.why}）`);
    if (e.kind === 'dream') console.log(`  ✨ ${a} 歲 ${name(e.pid)} 圓夢：${dreamName(e.dreamId)}`);
    if (e.kind === 'death') console.log(`  ✝ ${a} 歲 ${name(e.pid)} 倒下了（${e.cause}）`);
    if (e.kind === 'loan') console.log(`  ${a} 歲 ${name(e.pid)} 現金不夠，自動借了 ${f(e.amount)} 萬信貸`);
    if (e.kind === 'elder') console.log(`  長者（${a} 歲）：${e.text}`);
    if (detail && e.kind === 'card' && !e.auto) console.log(`    ${a} 歲 ${name(e.pid)}｜${e.title} → ${e.label}`);
    if (detail && e.kind === 'card' && e.auto) console.log(`    ${a} 歲 ${name(e.pid)}｜${e.title}${e.label ? '（' + e.label + '）' : ''}`);
    if (detail && e.kind === 'echo') console.log(`    ${a} 歲 ${name(e.pid)}｜↩ ${e.cause}：${e.text ?? '（後續）'}`);
    if (e.kind === 'settle' && e.pid === 0 && e.age % 5 === 0 && e.age !== lastSnap) { lastSnap = e.age; snap(e.age); }
  }
}

console.log('\n══ 結局 ══');
for (const r of results(s)) {
  const dream = r.dreamDoneAge !== undefined ? `圓夢（${Math.floor(r.dreamDoneAge)} 歲）` : `沒圓夢（${r.dreamMet}/${r.dreamTotal}）`;
  const life = r.alive ? '活到 70 歲' : `${Math.floor(r.deathAge!)} 歲倒下`;
  console.log(`  ${r.name.padEnd(3, '　')}${r.job}｜${r.dream}：${dream}｜${life}｜淨資產 ${f(r.netWorth)}｜被動 ${f(r.passive)}/月｜決策 ${r.decisions} 次、逆境 ${r.stats.adversities}、躲過 ${r.stats.dodged}、天堂 ${r.stats.heavenBeats} 拍、地獄 ${r.stats.hellBeats} 拍、休假 ${r.stats.rests}／年終 ${r.stats.bonuses}、緊急信貸 ${r.stats.emergencyLoans}`);
}
console.log('\n══ 這一生的故事 ══');
for (const p of s.players) console.log(`  ${p.name}：${p.story.map((b) => `${b.age} ${b.text}`).join('／') || '（平平淡淡）'}`);
console.log('');
