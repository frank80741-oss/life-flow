// npm run sim -- [局數] [選項]：全電腦跑很多局，看平衡（M8 校準用）。報告存到 reports/
//   --orig            用財富流原卡（只在本機；畫面開發版預設這樣）
//   --diff hard       人生風雨難度（easy／normal／hard，預設照 config）
//   --set a.b.c=值    暫時改 config 試參數，可以寫很多個（例：--set energy.deathBelow=0）
//   --quiet           只印目標對照表，不存報告（試參數用）
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deckFromArgs, loadContent } from './lib/loadContent.ts';
import { advance, ageOf, autoResolve, createGame, results, roll, specIncome } from '../src/engine/index.ts';
import type { CardSpec, Config, Effect } from '../src/engine/index.ts';

const argv = process.argv.slice(2);
const flag = (k: string) => argv.includes(k);
const val = (k: string) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
const deck = deckFromArgs(argv), orig = deck !== 'mine', quiet = flag('--quiet');
const sets = argv.flatMap((a, i) => (argv[i - 1] === '--set' ? [a] : []));
const N = Number(argv.find((a, i) => /^\d+$/.test(a) && !['--set', '--diff'].includes(argv[i - 1] ?? '')) ?? 1000);
const c = loadContent(deck);
for (const kv of sets) {
  const [path, raw] = kv.split('=') as [string, string];
  const keys = path.split('.');
  let o: Record<string, unknown> = c.config as unknown as Record<string, unknown>;
  for (const k of keys.slice(0, -1)) o = o[k] as Record<string, unknown>;
  let v: unknown = raw;
  try { v = JSON.parse(raw); } catch { /* 字串 */ }
  o[keys.at(-1)!] = v;
}
const diff = val('--diff') ?? c.config.difficulty.default;

type Row = ReturnType<typeof results>[number];
const rows: Row[] = [];
let eAll = 0, eFull = 0, yAll = 0, yFull = 0;
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const s = createGame(c, { seed: `sim-${i}`, allAI: true, star: i % 2 ? 2 : 1, settings: { difficulty: diff } });
  // 12/04 Louis：「精力太多、太容易拿到」→ 量精力滿格的時間（全部、年輕時 22–35 歲）
  while (!s.over) {
    advance(s, 1); autoResolve(s); if (s.rollOpen) roll(s);
    const young = ageOf(s) < 35;
    for (const p of s.players) if (p.alive) {
      const full = p.energy >= s.content.config.energy.cap - 0.5;
      eAll++; if (full) eFull++;
      if (young) { yAll++; if (full) yFull++; }
    }
  }
  rows.push(...results(s));
}
const ms = Date.now() - t0;
const pctN = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const pct = (a: number, b: number) => pctN(a, b) + '%';
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : 0);
const med = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)]! : 0; };

/* ---------- 機會卡報酬：每年現金流 ÷ 自備現金（貸款月付算支出） ---------- */
function yearlyCash(effects: Effect[] | undefined, cfg: Config): number {
  let y = 0;
  for (const e of effects ?? []) {
    if ('asset' in e) {
      y += specIncome(e.asset, cfg) * 12;
      if (e.asset.debt) y -= e.asset.debt.principal / e.asset.debt.years + e.asset.debt.principal * e.asset.debt.rate;
    }
    if ('chance' in e) y += e.chance.p * yearlyCash(e.chance.then, cfg) + (1 - e.chance.p) * yearlyCash(e.chance.else, cfg);
  }
  return y;
}
function rois(tile: string): number[] {
  return c.cards.filter((x: CardSpec) => x.tile === tile).flatMap((x) => (x.options ?? [])
    .filter((o) => (o.tags ?? []).includes('invest') && (o.cost?.cash ?? 0) > 0)
    .map((o) => yearlyCash(o.effects, c.config) / o.cost!.cash!));
}
const roiOpp = rois('opp'), roiBig = rois('big');
const r1 = (v: number) => Math.round(v * 1000) / 10;

/* ---------- 目標對照（12/03 Louis 定） ---------- */
const done = rows.filter((r) => r.dreamDoneAge !== undefined);
const dead = rows.filter((r) => !r.alive);
// 12/08：職業差只看「你」（id 0，職業隨機抽、個性一樣）。電腦對手的職業跟個性綁在一起（小雨＝穩健、多半是教師／行員／警察），
// 全部一起算會把「個性差」當成「職業差」
const byJob = new Map<string, Row[]>();
for (const r of rows.filter((x) => x.id === 0)) byJob.set(r.job, [...(byJob.get(r.job) ?? []), r]);
const jobRates = [...byJob.values()].map((g) => pctN(g.filter((r) => r.dreamDoneAge !== undefined).length, g.length));
const decisions = avg(rows.map((r) => r.decisions));
const tgt = (name: string, v: number, lo: number, hi: number, show: string) =>
  `| ${name} | ${show} | ${lo === -Infinity ? `≤ ${hi}` : hi === Infinity ? `≥ ${lo}` : `${lo}–${hi}`} | ${v >= lo && v <= hi ? '✅' : '❌'} |`;
const nHeaven = rows.filter((r) => r.stats.flights > 0).length, nHell = rows.filter((r) => r.stats.falls > 0).length;
const nSelf = dead.filter((r) => r.deathSelf).length;
const gap = Math.max(...jobRates) - Math.min(...jobRates);
const targets = [
  `### 目標對照（人生風雨：${c.config.difficulty.levels[diff]?.name ?? diff}${sets.length ? `｜改了 ${sets.join('、')}` : ''}）`, '',
  '| 指標 | 現在 | 目標 | |', '|---|---:|---:|:-:|',
  tgt('圓夢率 %', pctN(done.length, rows.length), 50, 70, pct(done.length, rows.length)),
  tgt('圓夢平均歲', avg(done.map((r) => r.dreamDoneAge!)), 45, 55, String(avg(done.map((r) => r.dreamDoneAge!)))),
  tgt('進過天堂 %', pctN(nHeaven, rows.length), 50, 70, pct(nHeaven, rows.length)),
  tgt('進過地獄 %', pctN(nHell, rows.length), 50, 70, pct(nHell, rows.length)),
  tgt('一生掉進地獄（次）', avg(rows.map((r) => r.stats.falls)), 1, 3, String(avg(rows.map((r) => r.stats.falls)))),
  tgt('倒下 %', pctN(dead.length, rows.length), 5, 10, pct(dead.length, rows.length)),
  tgt('倒下中自己硬接造成 %', pctN(nSelf, dead.length), 67, 100, dead.length ? pct(nSelf, dead.length) : '—'),
  tgt('職業圓夢率差（只看你，百分點）', gap, -Infinity, 20, `${gap}（${Math.min(...jobRates)}–${Math.max(...jobRates)}%）`),
  tgt('機會卡報酬中位數 %', r1(med(roiOpp)), 8, 12, `${r1(med(roiOpp))}%（${roiOpp.length} 個選項）`),
  tgt('大機會報酬中位數 %', r1(med(roiBig)), 15, 20, `${r1(med(roiBig))}%（${roiBig.length} 個選項）`),
  tgt('每局選卡（次）', decisions, 50, 70, String(decisions)),
  tgt('精力滿格時間 %', pctN(eFull, eAll), 0, 10, `${pct(eFull, eAll)}（22–35 歲 ${pct(yFull, yAll)}）`),
  '',
  `參考：淨資產中位數 ${Math.round(med(rows.map((r) => r.netWorth)))} 萬｜逆境 ${avg(rows.map((r) => r.stats.adversities))} 次、小風雨 ${avg(rows.map((r) => r.stats.storms))} 次、沒預備金硬撐 ${avg(rows.map((r) => r.stats.noBuffer))} 次｜緊急信貸 ${avg(rows.map((r) => r.stats.emergencyLoans))} 次`,
].join('\n');

if (quiet) { console.log(targets); process.exit(0); }

function table(key: (r: Row) => string, title: string, label: (k: string) => string = (k) => k) {
  const groups = new Map<string, Row[]>();
  for (const r of rows) groups.set(key(r), [...(groups.get(key(r)) ?? []), r]);
  const lines = [`### ${title}`, '', '| | 人次 | 圓夢 | 圓夢平均歲 | 倒下 | 進過天堂 | 進過地獄 | 淨資產中位數 | 天堂拍 | 地獄拍 | 緊急信貸 |', '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|'];
  for (const [k, g] of [...groups.entries()].sort()) {
    const d = g.filter((r) => r.dreamDoneAge !== undefined);
    lines.push(`| ${label(k)} | ${g.length} | ${pct(d.length, g.length)} | ${avg(d.map((r) => r.dreamDoneAge!))} | ${pct(g.filter((r) => !r.alive).length, g.length)} | ${pct(g.filter((r) => r.stats.flights > 0).length, g.length)} | ${pct(g.filter((r) => r.stats.falls > 0).length, g.length)} | ${Math.round(med(g.map((r) => r.netWorth)))} | ${avg(g.map((r) => r.stats.heavenBeats))} | ${avg(g.map((r) => r.stats.hellBeats))} | ${avg(g.map((r) => r.stats.emergencyLoans))} |`);
  }
  return lines.join('\n');
}
const names: Record<string, string> = Object.fromEntries(c.characters.map((x) => [x.id, `${x.name}（${x.type}）`]));
const deaths = new Map<string, number>();
for (const r of dead) deaths.set(r.deathCause!, (deaths.get(r.deathCause!) ?? 0) + 1);
const report = [
  `# 人生流 M7 模擬報告${orig ? '（財富流原卡）' : '（原創卡）'}`, '',
  orig ? `> 卡片：Notion 財富流原卡（只在本機測試，不能上線）＋原創的休息、出口卡，共 ${c.cards.length} 張（逆流卡同時用在風雨、逆境格）` : `> 卡片：原創初稿 ${c.cards.length} 張`, '',
  `> ${new Date().toLocaleDateString('sv-SE')}｜${N} 局 × 4 人＝${rows.length} 人次｜全部電腦（「你」用預設個性）｜奇數局 ★★ 夢想、偶數局 ★｜跑了 ${(ms / 1000).toFixed(1)} 秒`,
  '> 數字只看電腦策略，不等於真人難度。', '',
  targets, '',
  table((r) => r.charId, '依個性', (k) => names[k] ?? k), '',
  table((r) => r.job, '依職業'), '',
  table((r) => r.dream, '依夢想'), '',
  '### 倒下的原因（前 10）', '', ...[...deaths.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `- ${k}：${v}`), '',
  `平均每人決策 ${decisions} 次、逆境 ${avg(rows.map((r) => r.stats.adversities))} 次、躲過 ${avg(rows.map((r) => r.stats.dodged))} 次、休假 ${avg(rows.map((r) => r.stats.rests))}／年終 ${avg(rows.map((r) => r.stats.bonuses))}、賣資產 ${avg(rows.map((r) => r.stats.sold))} 次`,
].join('\n');
const file = orig ? '模擬報告_原卡.md' : sets.length || diff !== c.config.difficulty.default ? `模擬報告_${diff}${sets.length ? '_試參數' : ''}.md` : '模擬報告.md';
mkdirSync(join(import.meta.dirname, '..', 'reports'), { recursive: true });
writeFileSync(join(import.meta.dirname, '..', 'reports', file), report + '\n');
console.log(report);
