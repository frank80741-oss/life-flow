// 模擬測試：自動跑很多條人生，檢查題庫的健康狀況。
//   npm run sim                 跑 1000 條
//   npm run sim -- 5000 abc     跑 5000 條，種子 abc（同樣的參數會得到同樣的報告）
// 報告印在終端機，也會存一份到 reports/模擬報告.md。
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ContentError, createGame, createRng } from '../src/engine/index.ts';
import type { Content } from '../src/engine/index.ts';
import { loadContent } from './lib/loadContent.ts';

const N = Number(process.argv[2] ?? 1000);
const SEED = process.argv[3] ?? 'sim';
/** 模擬玩家猶豫（讓時鐘走完）的機率。 */
const HESITATE = 0.15;

let content: Content;
try {
  content = loadContent();
} catch (e) {
  if (!(e instanceof ContentError)) throw e;
  console.error(`✗ ${e.message}`);
  process.exit(1);
}

const inc = (m: Map<string, number>, k: string, by = 1) => m.set(k, (m.get(k) ?? 0) + by);
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : '—');

interface Life {
  cards: string[];
  born: number;
  home: string;
  job: string;
}
const lives: Life[] = [];
const cardShown = new Map<string, number>();
const cardLocked = new Map<string, number>();
const lockShown = new Map<string, number>(); // 「卡片id#選項」→ 被鎖的次數
const fateShown = new Map<string, number>();
const skipped = new Map<string, number>();
const emptyChapters = new Map<string, number>();
const questions = new Map<string, number>();
const identities = new Map<string, number>();
let choices = 0;
let withLock = 0;
let forced = 0;
let hesitations = 0;
let fates = 0;
let causal = 0;
let livesWithAllChapters = 0;
let noGhost = 0;
const causalPerLife = new Map<number, number>();
const choicesPerLife = new Map<number, number>();
const locksPerLife = new Map<number, number>();

for (let i = 0; i < N; i++) {
  const game = createGame(content, { name: '模擬', seed: `${SEED}-${i}` });
  const player = createRng(`${SEED}-player-${i}`);
  while (game.scene.type !== 'ending') {
    const s = game.scene;
    if (s.type !== 'choice') {
      game.advance();
      continue;
    }
    choices++;
    inc(cardShown, s.cardId);
    const locked = s.options.flatMap((o, k) => (o.locked ? [k] : []));
    if (locked.length) {
      withLock++;
      inc(cardLocked, s.cardId);
      for (const k of locked) inc(lockShown, `${s.cardId}#${k}`);
      if (locked.length === s.options.length - 1) forced++;
    }
    const open = s.options.flatMap((o, k) => (o.locked ? [] : [k]));
    const hesitated = player.next() < HESITATE;
    if (hesitated) hesitations++;
    game.advance({ option: hesitated ? s.defaultOption : player.pick(open), hesitated });
  }
  const st = game.state;
  const end = game.scene;
  inc(locksPerLife as Map<any, number>, Math.min(st.locked, 5) as any);
  lives.push({ cards: st.log.map((l) => l.cardId), born: st.born, home: st.home.id, job: st.job.id });
  inc(choicesPerLife as Map<any, number>, st.log.length as any);
  for (const s of st.skippedSlots) inc(skipped, s);
  for (const f of st.fates) inc(fateShown, f.id);
  fates += st.fates.length;
  const c = st.fates.filter((f) => f.causal).length;
  causal += c;
  inc(causalPerLife as Map<any, number>, c as any);
  const have = new Set(end.chapters.map((ch) => ch.title));
  let complete = true;
  for (const ch of content.ending.chapters) {
    if (!have.has(ch.title)) {
      inc(emptyChapters, ch.title);
      complete = false;
    }
  }
  if (complete) livesWithAllChapters++;
  if (!end.ghost) noGhost++;
  inc(questions, end.question);
  inc(identities, end.identity);
}

// ── 兩條人生的題目重疊率：抽樣配對 ──
const overlap = (a: Life, b: Life) => {
  const set = new Set(a.cards);
  return b.cards.filter((x) => set.has(x)).length / Math.max(a.cards.length, b.cards.length, 1);
};
const groups = { all: [0, 0], sameStart: [0, 0], sameEra: [0, 0], diffEra: [0, 0] };
let maxOverlap = 0;
const PAIRS_PER_LIFE = Math.min(60, N - 1);
for (let i = 0; i < N; i++) {
  for (let d = 1; d <= PAIRS_PER_LIFE; d++) {
    const a = lives[i]!;
    const b = lives[(i + d) % N]!;
    const o = overlap(a, b);
    maxOverlap = Math.max(maxOverlap, o);
    const add = (g: number[]) => {
      g[0]! += o;
      g[1]!++;
    };
    add(groups.all);
    if (a.born === b.born) add(groups.sameEra);
    else add(groups.diffEra);
    if (a.born === b.born && a.home === b.home && a.job === b.job) add(groups.sameStart);
  }
}
const avg = (g: number[]) => (g[1] ? `${((g[0]! / g[1]!) * 100).toFixed(1)}%` : '—');

// ── 整理報告 ──
const out: string[] = [];
const p = (s = '') => out.push(s);
const problems: string[] = [];
const notes: string[] = [];

const slotIds = content.timeline.flatMap((b) => (b.kind === 'slot' ? [b.id] : []));
const fateBeats = content.timeline.filter((b) => b.kind === 'fate').length;
const neverCards = content.cards.filter((c) => !cardShown.has(c.id));
const neverFates = content.fates.filter((f) => !fateShown.has(f.id));
const lockDefs = content.cards.flatMap((c) =>
  c.options.flatMap((o, k) => (o.locks.length ? [{ card: c.id, k, key: `${c.id}#${k}` }] : [])),
);
const neverLocks = lockDefs.filter((l) => !lockShown.has(l.key));
const causalRatio = fates ? causal / fates : 0;

if (skipped.size) problems.push(`有槽位抽不到卡而被跳過：${[...skipped].map(([s, n]) => `${s}（${n} 次）`).join('、')}`);
if (emptyChapters.size) problems.push(`有結局章節是空的：${[...emptyChapters].map(([t, n]) => `${t}（${n} 條人生）`).join('、')}`);
if (neverCards.length) problems.push(`有卡片一次都沒出現：${neverCards.map((c) => c.id).join('、')}`);
if (Math.abs(causalRatio - content.config.causalRatio) > 0.05) {
  problems.push(`命運中「自己種的因」佔 ${pct(causal, fates)}，偏離設定的 ${content.config.causalRatio * 100}% 超過 5 個百分點`);
}
if (neverFates.length) notes.push(`有命運事件一次都沒出現：${neverFates.map((f) => f.id).join('、')}`);
if (neverLocks.length) notes.push(`有鎖一次都沒觸發：${neverLocks.map((l) => `${l.card} 第 ${l.k + 1} 個選項`).join('、')}`);
if (noGhost) notes.push(`有 ${noGhost} 條人生沒有「沒走的路」可以顯示`);

p(`# 人生流｜模擬報告`);
p();
p(`跑了 ${N} 條人生（種子 \`${SEED}\`；模擬玩家隨機選擇，${HESITATE * 100}% 的機率猶豫到時鐘走完）。`);
p(`題庫：選擇卡 ${content.cards.length} 張、槽位 ${slotIds.length} 個、命運 ${content.fates.length} 則、每局命運 ${fateBeats} 次。`);
p();
p(`## 結論`);
p();
if (problems.length) problems.forEach((x) => p(`- ✗ ${x}`));
else p(`- ✓ 沒有發現必須處理的問題`);
notes.forEach((x) => p(`- △ ${x}`));
p();
p(`## 總覽`);
p();
p(`| 指標 | 結果 |`);
p(`|---|---|`);
p(`| 每局選擇數 | 平均 ${(choices / N).toFixed(1)} 張（${[...choicesPerLife].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k} 張：${v} 局`).join('、')}） |`);
p(`| 兩條人生的題目重疊率（全體） | ${avg(groups.all)} |`);
p(`| 　同年代出生 | ${avg(groups.sameEra)} |`);
p(`| 　不同年代出生 | ${avg(groups.diffEra)} |`);
p(`| 　年代、家庭、職業都相同 | ${avg(groups.sameStart)} |`);
p(`| 　抽樣中最像的兩條人生 | ${(maxOverlap * 100).toFixed(0)}% |`);
p(`| 出現鎖選項的卡 | ${pct(withLock, choices)}（平均每局 ${(withLock / N).toFixed(1)} 張） |`);
p(`| 　每局遇到幾張有鎖的卡 | ${[...locksPerLife].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k === 5 ? '5 張以上' : `${k} 張`}：${pct(v, N)}`).join('、')} |`);
p(`| 只剩一條路可走的卡 | ${pct(forced, choices)}（平均每局 ${(forced / N).toFixed(1)} 張） |`);
p(`| 命運中「自己種的因」 | ${pct(causal, fates)}（設定 ${content.config.causalRatio * 100}%） |`);
p(`| 　每局因果次數分布 | ${[...causalPerLife].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k} 次：${pct(v, N)}`).join('、')} |`);
p(`| 結局每一章都有內容的人生 | ${pct(livesWithAllChapters, N)} |`);
p(`| 模擬玩家猶豫的比例 | ${pct(hesitations, choices)} |`);
p();
p(`## 每個槽位的卡片出現率`);
p();
p(`出現率＝這張卡在多少比例的人生裡出現。同一個槽位裡如果某張卡特別高，代表那個年紀大家都遇到同一題。`);
p();
for (const b of content.timeline) {
  if (b.kind !== 'slot') continue;
  const cards = content.cards
    .filter((c) => c.slots.includes(b.id))
    .sort((x, y) => (cardShown.get(y.id) ?? 0) - (cardShown.get(x.id) ?? 0));
  p(`**${b.id}**（${b.from === b.to ? b.from : `${b.from}–${b.to}`} 歲，${cards.length} 張）`);
  p();
  p(`| 卡片 | 出現率 | 出現時有鎖 |`);
  p(`|---|---|---|`);
  for (const c of cards) {
    const shown = cardShown.get(c.id) ?? 0;
    const hasLock = c.options.some((o) => o.locks.length);
    p(`| ${c.id} | ${pct(shown, N)} | ${hasLock ? pct(cardLocked.get(c.id) ?? 0, shown) : '（沒有鎖）'} |`);
  }
  p();
}
p(`## 鎖選項觸發率`);
p();
p(`觸發率＝這張卡出現時，這個選項被鎖住的比例。`);
p();
p(`| 卡片 | 選項 | 觸發率 |`);
p(`|---|---|---|`);
for (const l of lockDefs.sort((a, b) => (lockShown.get(b.key) ?? 0) / (cardShown.get(b.card) || 1) - (lockShown.get(a.key) ?? 0) / (cardShown.get(a.card) || 1))) {
  p(`| ${l.card} | 第 ${l.k + 1} 個 | ${pct(lockShown.get(l.key) ?? 0, cardShown.get(l.card) ?? 0)} |`);
}
p();
p(`## 命運事件出現率`);
p();
p(`| 事件 | 種類 | 出現率 |`);
p(`|---|---|---|`);
for (const f of [...content.fates].sort((a, b) => (fateShown.get(b.id) ?? 0) - (fateShown.get(a.id) ?? 0))) {
  p(`| ${f.id} | ${f.kind === 'causal' ? `因果（${f.from}）` : '運氣'} | ${pct(fateShown.get(f.id) ?? 0, N)} |`);
}
p();
p(`## 結局`);
p();
p(`| 最後成了 | 比例 |`);
p(`|---|---|`);
for (const [k, v] of [...identities].sort((a, b) => b[1] - a[1])) p(`| ${k} | ${pct(v, N)} |`);
p();
p(`| 教練提問 | 比例 |`);
p(`|---|---|`);
for (const [k, v] of [...questions].sort((a, b) => b[1] - a[1])) p(`| ${k} | ${pct(v, N)} |`);
p();

const dir = join(import.meta.dirname, '../reports');
mkdirSync(dir, { recursive: true });
const file = join(dir, '模擬報告.md');
writeFileSync(file, out.join('\n'));

// 終端機只印結論與總覽，完整內容看檔案。
const cut = out.indexOf('## 每個槽位的卡片出現率');
console.log(out.slice(0, cut).join('\n'));
console.log(`完整報告（每張卡、每個鎖、每則命運）：reports/模擬報告.md`);
if (problems.length) process.exit(1);
