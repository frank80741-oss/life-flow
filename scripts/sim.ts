// npm run sim -- [局數]：全電腦跑很多局，看平衡（M8 校準用）。報告存到 reports/模擬報告.md
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadContent } from './lib/loadContent.ts';
import { createGame, runToEnd, results } from '../src/engine/index.ts';

const orig = process.argv.includes('--orig');
const N = Number(process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 1000);
const c = loadContent(orig ? 'orig' : 'mine');
type Row = ReturnType<typeof results>[number];
const rows: Row[] = [];
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const s = createGame(c, { seed: `sim-${i}`, allAI: true, star: i % 2 ? 2 : 1 });
  runToEnd(s);
  rows.push(...results(s));
}
const ms = Date.now() - t0;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0) + '%';
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : 0);
const med = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); return a.length ? Math.round(a[Math.floor(a.length / 2)]!) : 0; };

function table(key: (r: Row) => string, title: string, label: (k: string) => string = (k) => k) {
  const groups = new Map<string, Row[]>();
  for (const r of rows) groups.set(key(r), [...(groups.get(key(r)) ?? []), r]);
  const lines = [`### ${title}`, '', '| | 人次 | 圓夢 | 圓夢平均歲 | 倒下 | 進過天堂 | 進過地獄 | 淨資產中位數 | 天堂拍 | 地獄拍 | 緊急信貸 |', '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|'];
  for (const [k, g] of [...groups.entries()].sort()) {
    const done = g.filter((r) => r.dreamDoneAge !== undefined);
    lines.push(`| ${label(k)} | ${g.length} | ${pct(done.length, g.length)} | ${avg(done.map((r) => r.dreamDoneAge!))} | ${pct(g.filter((r) => !r.alive).length, g.length)} | ${pct(g.filter((r) => r.stats.flights > 0).length, g.length)} | ${pct(g.filter((r) => r.stats.falls > 0).length, g.length)} | ${med(g.map((r) => r.netWorth))} | ${avg(g.map((r) => r.stats.heavenBeats))} | ${avg(g.map((r) => r.stats.hellBeats))} | ${avg(g.map((r) => r.stats.emergencyLoans))} |`);
  }
  return lines.join('\n');
}
const names: Record<string, string> = Object.fromEntries(c.characters.map((x) => [x.id, `${x.name}（${x.type}）`]));
const deaths = new Map<string, number>();
for (const r of rows) if (!r.alive) deaths.set(r.deathCause!, (deaths.get(r.deathCause!) ?? 0) + 1);
const report = [
  `# 人生流 M7 模擬報告${orig ? '（財富流原卡）' : '（原創卡）'}`, '',
  orig ? '> 卡片：財富流線上版 v0.16.1 原卡 209 張（只在本機測試，不能上線）＋原創的休息、出口、地獄逆境、行情卡' : '> 卡片：原創初稿 47 張', '',
  `> ${new Date().toLocaleDateString('sv-SE')}｜${N} 局 × 4 人＝${rows.length} 人次｜全部電腦（「你」用預設個性）｜奇數局 ★★ 夢想、偶數局 ★｜跑了 ${(ms / 1000).toFixed(1)} 秒`,
  '> 數字只看電腦策略，不等於真人難度。', '',
  table((r) => r.charId, '依個性', (k) => names[k] ?? k), '',
  table((r) => r.job, '依職業'), '',
  table((r) => r.dream, '依夢想'), '',
  '### 倒下的原因（前 10）', '', ...[...deaths.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `- ${k}：${v}`), '',
  `平均每人決策 ${avg(rows.map((r) => r.decisions))} 次、逆境 ${avg(rows.map((r) => r.stats.adversities))} 次、躲過 ${avg(rows.map((r) => r.stats.dodged))} 次、休假 ${avg(rows.map((r) => r.stats.rests))}／年終 ${avg(rows.map((r) => r.stats.bonuses))}、賣資產 ${avg(rows.map((r) => r.stats.sold))} 次`,
].join('\n');
mkdirSync(join(import.meta.dirname, '..', 'reports'), { recursive: true });
writeFileSync(join(import.meta.dirname, '..', 'reports', orig ? '模擬報告_原卡.md' : '模擬報告.md'), report + '\n');
console.log(report);
