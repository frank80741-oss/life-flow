// 人生流 M7 主畫面：開始畫面 → 一局（每幀 advance 引擎、把事件變成動畫和文字）→ 簡單結局。
// 網址加 ?fast=10 可以 10 倍速、?seed=xxx 固定這一局、?dream=D05 跳過開始畫面（自己測試用）。
import './style.css';
import { LAYER_NAME, RING, ageOf, cardWeight, choose, createGame, drain, expenseMonthly, passiveMonthly, pickCat, myTurnDone, nextBeat, oppTurn, results, roll, sell, tileAt } from '../engine/index.ts';
import type { Delta, GameEvent, GameState, Layer, Player, Tile } from '../engine/index.ts';
import { browserContent } from './content.ts';
import type { CardSpec } from '../engine/index.ts';
import { Board, TILE_COLOR } from './board.ts';
import { backHTML, cardHTML, deltaChips, revealHTML, clockText, esc, f1, heavenHTML, legendHTML, meHTML, minisHTML, money, pickHTML, rulesHTML, sgMoney, sg, sheetHTML, TILE_LABEL } from './hud.ts';
import { bell, isMuted, setMuted, thud, tick, unlockAudio } from './sound.ts';

const params = new URLSearchParams(location.search);
// 12/08 起上線牌組＝改編卡（content/cards/改編-*.yaml）。開發伺服器若有本機原卡（/__orig-cards.json，現在是 0 張）才會混進來；網址加 ?mine 只用 repo 裡的卡
// 12/08 Louis 定：試玩版用同樣速度只玩 10 分鐘（22→38 歲）；網址加 ?full 玩完整 70 歲
const FULL = params.has('full');
const END_AGE = FULL ? 70 : 38;
const withEnd = (c: ReturnType<typeof browserContent>) => ({ ...c, config: { ...c.config, time: { ...c.config.time, endAge: END_AGE } } });
let content = withEnd(browserContent());
async function loadDeck() {
  if (!import.meta.env.DEV || params.has('mine')) return;
  try {
    const r = await fetch('/__orig-cards.json', { cache: 'no-store' });
    const orig = r.ok ? ((await r.json()) as CardSpec[]) : [];
    if (orig.length) content = withEnd(browserContent(orig));
  } catch { /* 拿不到就用原創卡 */ }
}
const FAST = Math.max(0.1, Number(params.get('fast') ?? 1) || 1);
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// 骰子每一面 3×3 的點
const PIPS: Record<number, number[]> = {
  1: [0, 0, 0, 0, 1, 0, 0, 0, 0], 2: [1, 0, 0, 0, 0, 0, 0, 0, 1], 3: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  4: [1, 0, 1, 0, 0, 0, 1, 0, 1], 5: [1, 0, 1, 0, 1, 0, 1, 0, 1], 6: [1, 0, 1, 1, 0, 1, 1, 0, 1],
};
const app = $('app');
app.innerHTML = `
  <canvas id="cv" aria-label="3D 棋盤：鏡頭跟著你，看你這一層的路"></canvas>
  <div class="fx" id="fx"></div>
  <div class="top" id="top" hidden>
    <div class="agebar glass">
      <span class="age tnum" id="age">22 <small>歲</small></span>
      <span class="life" aria-label="人生進度 22 到 ${END_AGE} 歲"><i id="lifeFill"></i></span>
      <button class="era" id="era" type="button">景氣</button>
      <button class="era" id="legendBtn" type="button" aria-expanded="false">說明</button>
    </div>
    <div class="legend glass" id="legend" hidden></div>
    <div class="minis" id="minis"></div>
    <div class="heaven" id="heaven"></div>
  </div>
  <div class="bottom" id="bottom" hidden>
    <div class="rollrow">
      <div class="toast" id="toast" role="status"></div>
      <button class="roll" id="roll" type="button" aria-label="擲骰子"><span class="dice" id="dice"><span class="cube" id="cube">${[1, 2, 3, 4, 5, 6].map((n) => `<span class="face f${n}">${PIPS[n]!.map((on) => `<i${on ? ' class="on"' : ''}></i>`).join('')}</span>`).join('')}</span></span><span class="beat"><i></i></span><b class="dnum" id="dnum" aria-live="polite"></b></button>
    </div>
    <button class="me glass" id="me" type="button" aria-label="打開我的財報"></button>
  </div>
  <button class="backbtn" id="back" type="button" hidden>回到我身上</button>
  <section class="sheet" id="sheet" aria-label="我的財報" aria-hidden="true">
    <div class="sh-head"><div class="handle"></div>
      <div class="sh-title"><h3>我的財報</h3><span class="clock tnum" data-clock></span><button class="x" id="closeSheet" type="button" aria-label="關掉財報">✕</button></div></div>
    <div class="tabs" role="tablist">
      <button role="tab" data-tab="pl" aria-selected="true">收支</button>
      <button role="tab" data-tab="bs" aria-selected="false">資產負債</button>
      <button role="tab" data-tab="cf" aria-selected="false">現金流</button>
      <button role="tab" data-tab="dream" aria-selected="false">夢想</button>
    </div>
    <div class="panes" id="panes"></div>
  </section>
  <div class="reveal" id="reveal" hidden><div class="rdeal" id="rdeal"><div class="rcard" id="rcard"></div></div></div>
  <div class="cardwrap" id="card" hidden><div class="gcard" role="dialog" aria-label="卡片" id="gcard"></div></div>
  <div class="screen" id="screen"></div>`;

const muteBtn = $('mute');
muteBtn.hidden = false;
const showMute = () => { muteBtn.textContent = isMuted() ? '🔇' : '🔊'; muteBtn.setAttribute('aria-label', isMuted() ? '打開聲音' : '靜音'); };
showMute();
muteBtn.addEventListener('click', () => { setMuted(!isMuted()); showMute(); });
document.addEventListener('pointerdown', unlockAudio, { once: true });

/* ---------- 開始畫面 ---------- */
let s: GameState | undefined;
let board: Board | undefined;
function startScreen() {
  const jobs = content.jobs;
  const job = jobs[Math.floor(Math.random() * jobs.length)]!;
  let dreamId = '';
  const el = $('screen');
  el.hidden = false;
  el.innerHTML = `<h1>人生流</h1><p class="tag">起點不能選。但這一生，用你的名字來活。</p>
    <div class="box"><h2>你出社會的樣子</h2><div class="job">${esc(job.name)}</div><div>${esc(job.intro)}</div>
      <div class="k tnum">月薪 ${money(job.salary)}・生活費 ${money(job.living)}・現金 ${money(job.cash)}・精力 ${job.energy}</div></div>
    <details class="box how"><summary>第一次玩？先看怎麼玩（30 秒）</summary>${rulesHTML(END_AGE)}</details>
    <div class="box"><h2>這一生想完成的夢想</h2><div class="dreams">${content.dreams.map((d) => `<button type="button" data-dream="${d.id}" aria-pressed="false">${'★'.repeat(d.star)} ${esc(d.name)}<small>${d.conds.map((c) => esc(c.label)).join('・')}</small></button>`).join('')}</div></div>
    <button class="start" id="go" type="button" disabled>開始這一生</button>
    <p class="tag" style="font-size:12px">${FULL ? '22 歲到 70 歲，大約 30 分鐘。' : '試玩版：22 歲玩到 38 歲，大約 10 分鐘。'}輪流走，不趕時間。</p>`;
  el.querySelectorAll<HTMLButtonElement>('[data-dream]').forEach((b) => b.addEventListener('click', () => {
    dreamId = b.dataset.dream!;
    el.querySelectorAll('[data-dream]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $<HTMLButtonElement>('go').disabled = false;
  }));
  $('go').addEventListener('click', () => {
    const d = content.dreams.find((x) => x.id === dreamId)!;
    begin(job.id, d.id, d.star);
  });
}

/* ---------- 一局 ---------- */
let tab = 'pl', sheetOpen = false, peek = 0, shownCard = '';
const more = new Set<string>();   // 財報哪幾頁打開了明細
let disp: number[] = [];   // 畫面上的棋子要走到第幾格（事件累加）
function begin(jobId: string, dreamId: string, star: number) {
  unlockAudio();
  const seed = params.get('seed') ?? Math.random().toString(36).slice(2, 10);
  s = createGame(content, { seed, humanJobId: jobId, humanDreamId: dreamId, star, settings: { turnBased: true } });
  const g = s;
  board = new Board($<HTMLCanvasElement>('cv'), (l: Layer, pos: number) => tileAt(g, l, pos), s.players);
  if (params.has('debug')) Object.assign(window, { __s: s, __board: board, __reveal: reveal, __oppSay: oppSay, __heavyFx: heavyFx, __whisper: whisper });
  disp = s.players.map(() => 0);
  makeTags();
  resize();
  $('screen').hidden = true;
  $('top').hidden = false;
  $('bottom').hidden = false;
  nextBeat(s);   // 輪流走：第一拍開始
  for (const e of drain(s)) onEvent(e);
  hud(true);
  toast(`${esc(s.players[0]!.job.name)}，22 歲。輪流走：你先，點右下角的骰子。`, 4000);
}

function resize() { board?.resize(app.clientWidth, app.clientHeight); }
new ResizeObserver(resize).observe(app);

/* ---------- 文字：提示列、浮字、長者、時代事件 ---------- */
const toastQ: { html: string; ms: number }[] = [];
let toastUntil = 0;
function toast(html: string, ms = 2800) { toastQ.push({ html, ms }); if (toastQ.length > 4) toastQ.shift(); }
function toastFrame(now: number) {
  if (now < toastUntil) return;
  const el = $('toast');
  const next = toastQ.shift();
  if (!next) { el.classList.remove('on'); return; }
  el.innerHTML = next.html; el.classList.add('on');
  toastUntil = now + next.ms;
}
function float(pid: number, text: string, big = false) {
  if (!board) return;
  const p = board.screenOf(pid, app.clientWidth, app.clientHeight);
  if (!p.vis) return;
  const el = document.createElement('div');
  el.className = `float tnum${big ? ' big' : ''}`;
  el.textContent = text;
  el.style.left = `${Math.max(100, Math.min(app.clientWidth - 100, p.x))}px`; el.style.top = `${p.y}px`;   // 靠邊不要被切掉
  $('fx').appendChild(el);
  setTimeout(() => el.remove(), 3300);
}
const bubble = document.createElement('div');
bubble.className = 'bubble';
$('fx').appendChild(bubble);
let bubbleUntil = 0;
function say(text: string, ms = 4200) { bubble.innerHTML = `<b>長者：</b>${esc(text)}`; bubble.classList.add('on'); bubbleUntil = performance.now() + ms; board?.elderSpeak(ms); }
function banner(title: string, text: string) {
  const el = document.createElement('div');
  el.className = 'banner';
  el.innerHTML = `<b>${esc(title)}</b><span>${esc(text)}</span>`;
  $('fx').appendChild(el);
  setTimeout(() => el.remove(), 6100);
}
/** 同齡人小卡上的「這一年存下多少」小標：小卡每 0.25 秒重畫，用負的動畫延遲接著播 */
const deltas = new Map<number, { text: string; t0: number }>();
function delta(pid: number, text: string) { deltas.set(pid, { text, t0: performance.now() }); }
function deltaHTML(now: number) {
  const out: Record<number, string> = {};
  for (const [pid, d] of deltas) {
    const el = (now - d.t0) / 1000;
    if (el > 2.6) { deltas.delete(pid); continue; }
    out[pid] = `<span class="delta tnum" style="animation-delay:-${el.toFixed(2)}s">${esc(d.text)}</span>`;
  }
  return out;
}

/* ---------- 骰子：就放在右下角，點它就原地滾一滾、停在點數上；棋子等骰子停了才走 ---------- */
const DICE_MS = 850;
const FACE_ROT: Record<number, [number, number]> = { 1: [0, 0], 2: [90, 0], 3: [0, -90], 4: [0, 90], 5: [-90, 0], 6: [0, 180] };
let spinX = 0, spinY = 0;   // 停下來的那一面（正對你）；平常再斜一點，看得出是一顆骰子
let diceTilt = 0;
function rollDice(n: number) {
  const el = $('dice'), cube = $('cube'), num = $('dnum');
  const [fx, fy] = FACE_ROT[n]!;
  // 12/08 Louis：看不懂骰到幾點 → 停的時候正對你（只看得到一面），旁邊再跳出大大的數字
  spinX = Math.ceil(spinX / 360) * 360 + 720 + fx;
  spinY = Math.ceil(spinY / 360) * 360 + 360 + fy;
  cube.style.transform = `rotateX(${spinX}deg) rotateY(${spinY}deg)`;
  el.classList.remove('toss'); void el.offsetWidth; el.classList.add('toss');
  num.classList.remove('on'); num.textContent = '';
  clearTimeout(diceTilt);
  window.setTimeout(() => { num.textContent = `${n}`; num.setAttribute('aria-label', `骰到 ${n}，走 ${n} 步`); void num.offsetWidth; num.classList.add('on'); }, DICE_MS - 150);
  diceTilt = window.setTimeout(() => { cube.style.transform = `rotateX(${spinX - 18}deg) rotateY(${spinY + 24}deg)`; }, DICE_MS + 1700);
}
const lastTile = new Map<number, Tile>();
/** 不用選的牌：從牌堆抽一張、翻過來，停幾秒（點一下或擲骰就收起來）。*/
let revealFlip = 0, revealHide = 0;
/** instant：不發牌、直接是正面（選完卡的結果、以前的決定回來了） */
function reveal(t: Tile | undefined, title: string, text: string, label?: string, delta?: Delta, opt: { instant?: boolean; band?: string; heavy?: boolean } = {}) {
  const d = $('rdeal'), c = $('rcard');
  $('reveal').classList.toggle('heavy', !!opt.heavy);
  c.classList.remove('open');
  c.innerHTML = `<div class="rside rback">${backHTML(t)}</div><div class="rside rfront gcard">${revealHTML(t, title, text, label, delta, opt.band)}</div>`;
  $('reveal').hidden = false;
  clearTimeout(revealFlip); clearTimeout(revealHide);
  const flipAt = opt.instant ? 0 : 520;
  if (opt.instant) { d.classList.remove('deal'); c.style.transition = 'none'; c.classList.add('open'); void c.offsetWidth; c.style.transition = ''; }
  else { d.classList.remove('deal'); void d.offsetWidth; d.classList.add('deal'); revealFlip = window.setTimeout(() => c.classList.add('open'), flipAt); }
  revealHide = window.setTimeout(hideReveal, flipAt + Math.max(opt.heavy ? 4200 : 2400, (opt.heavy ? 9000 : 6400) / FAST));   // 大事停久一點
}
function hideReveal() { $('reveal').hidden = true; dim(false); }

/* ---------- 輕重分級（12/04 Louis：大事才停下來給震撼，小事飄過去） ---------- */
/** 人生大事：棋盤變暗、低音、手機震動（iPhone 的瀏覽器不支援震動，只有變暗和聲音） */
function heavyFx() {
  dim(true);
  thud();
  try { navigator.vibrate?.([70, 50, 160]); } catch { /* 不支援就算了 */ }
}
function dim(on: boolean) { app.classList.toggle('hv', on); }
/** 小事：畫面下方滑出一條，幾秒後自己消失，不翻牌、不擋人 */
const whispers: HTMLElement[] = [];
function whisper(t: Tile | undefined, title: string, text: string, chips: string[]) {
  const el = document.createElement('div');
  el.className = 'whisper';
  el.innerHTML = `<b>${esc(title)}</b>${text ? `<span>${esc(text)}</span>` : ''}${chips.length ? `<i class="tnum">${chips.map(esc).join('・')}</i>` : ''}`;
  el.style.setProperty('--c', t === 'mkt' ? '#3C7FC9' : t === 'storm' ? '#7A8889' : '#9B7BD1');
  $('fx').appendChild(el);
  whispers.push(el);
  while (whispers.length > 2) whispers.shift()!.remove();
  whispers.forEach((w, i) => w.style.setProperty('--k', String(whispers.length - 1 - i)));
  setTimeout(() => { el.remove(); const i = whispers.indexOf(el); if (i >= 0) whispers.splice(i, 1); }, Math.max(3200, 4200 / Math.sqrt(FAST)));
}
$('reveal').addEventListener('pointerdown', hideReveal);

/* ---------- 互動感：同齡人名牌、別層的人、他們冒出來的一句話（12/03） ---------- */
const tags = new Map<number, { el: HTMLElement; say: HTMLElement; until: number }>();
function makeTags() {
  const g = s!;
  for (const p of g.players.slice(1)) {
    const el = document.createElement('div');
    el.className = 'ptag';
    el.innerHTML = `<i style="background:${p.color}">${esc(p.name.slice(-1))}</i><span></span>`;
    const say = document.createElement('div');
    say.className = 'osay';
    $('fx').append(el, say);
    tags.set(p.id, { el, say, until: 0 });
  }
}
let sayGap = 0;   // 同齡人說話的間隔，不要同時一堆人講
const lastMeet = new Map<number, number>();
/** 同齡人說一句話：上面一行先寫為什麼（接了哪張卡、掉進地獄…），下面才是他的話 */
function oppSay(pid: number, key: string, why: string, force = false) {
  const g = s!, p = g.players[pid]!, t = tags.get(pid);
  const lines = g.content.characters.find((c) => c.id === p.charId)?.lines?.[key];
  const now = performance.now();
  if (!t || !lines?.length || !p.alive || (!force && now < sayGap)) return;
  const line = lines[Math.floor(Math.random() * lines.length)]!;
  t.say.innerHTML = `<small><b style="color:${p.color}">${esc(p.name)}</b>${esc(why)}</small>「${esc(line)}」`;
  t.until = now + 3600;
  sayGap = now + 2600;
}
function tagsFrame(now: number) {
  if (!board) return;
  for (const [pid, t] of tags) {
    const q = board.screenOf(pid, app.clientWidth, app.clientHeight);
    t.el.hidden = !q.vis;
    t.el.classList.toggle('ghost', !!q.other);
    t.el.style.left = `${q.x}px`; t.el.style.top = `${q.y}px`;
    t.el.querySelector('span')!.textContent = q.other === 'heaven' ? '↑天堂' : q.other === 'hell' ? '↓地獄' : q.other ? '人間' : '';
    const on = now < t.until && q.vis;
    t.say.classList.toggle('on', on);
    if (on) { t.say.style.left = `${Math.max(92, Math.min(app.clientWidth - 92, q.x))}px`; t.say.style.top = `${q.y - 20}px`; }   // 靠邊的人，話不要被切掉
  }
}
/** 離天堂的比例（被動收入 ÷ 支出）：每年結算時看誰超過誰 */
const ahead = new Map<number, boolean>();
let settled = false;
function heavenRatio(pid: number) { const g = s!, p = g.players[pid]!, e = expenseMonthly(p, ageOf(g)); return e > 0 ? passiveMonthly(p) / e : 0; }
function overtakes() {
  const g = s!;
  if (!g.players[0]!.alive) return;
  const mine = heavenRatio(0);
  for (const p of g.players.slice(1)) {
    if (!p.alive) continue;
    const now = heavenRatio(p.id) > mine, was = ahead.get(p.id);
    if (was !== undefined && was !== now && Math.abs(heavenRatio(p.id) - mine) > 0.02) oppSay(p.id, now ? 'ahead' : 'behind', now ? '離天堂的進度超過你' : '被你超過了');
    ahead.set(p.id, now);
  }
}

let lastNag = -1e9;
/* ---------- 輪流走（12/17 Louis 定）：你走完、畫面演完，對手才一位一位走；整輪走完時間才往前一拍 ---------- */
let turnAt = 0;
function turnFrame(now: number) {
  const g = s!, b = board!;
  if (g.over || now < turnAt || !myTurnDone(g)) return;
  if (!$('card').hidden || !$('reveal').hidden || !b.idle()) return;   // 等你看完、棋子走完
  if (g.oppQueue.length) {
    const pid = oppTurn(g);
    if (pid === null) return;
    const evs = drain(g);
    for (const e of evs) onEvent(e);
    const shown = oppNote(pid, evs, now);
    turnAt = now + (shown ? 1500 : 650) / FAST;
    return;
  }
  nextBeat(g);
  for (const e of drain(g)) onEvent(e);
  if (settled) { settled = false; overtakes(); }
  turnAt = now + 350 / FAST;
}
/** 對手這一輪做了什麼：擲到幾點、走到哪、選了什麼，寫在他頭上（讓你看得到他在做決策） */
function oppNote(pid: number, evs: GameEvent[], now: number): boolean {
  const g = s!, p = g.players[pid]!, t = tags.get(pid);
  const rollEv = evs.find((e) => e.kind === 'roll') as Extract<GameEvent, { kind: 'roll' }> | undefined;
  const landEv = evs.find((e) => e.kind === 'land') as Extract<GameEvent, { kind: 'land' }> | undefined;
  const card = [...evs].reverse().find((e) => e.kind === 'card' && e.pid === pid) as Extract<GameEvent, { kind: 'card' }> | undefined;
  if (!t || !p.alive) return false;
  const n = rollEv?.rolls.find((r) => r.pid === pid)?.n;
  let what = landEv ? `走到「${TILE_LABEL[landEv.tile] ?? ''}」` : '';
  let shown = false;
  if (card) {
    if (card.auto) what = `「${card.title}」`;
    else { const pick = (card.label ?? '').split('，')[0] ?? ''; what = `「${card.title}」→ ${pick}`; shown = true; }
    if (card.auto && card.weight !== 'light') shown = true;
  }
  t.say.innerHTML = `<small><b style="color:${p.color}">${esc(p.name)}</b>擲到 ${n ?? '?'}</small>${esc(what)}`;
  t.until = now + (shown ? 2400 : 1200) / FAST;
  return shown;
}
/* ---------- 事件 → 動畫 ---------- */
function onEvent(e: GameEvent) {
  const g = s!, b = board!;
  const name = (pid: number) => g.players[pid]!.name;
  switch (e.kind) {
    case 'roll': {
      const mine = e.rolls.find((r) => r.pid === 0);
      if (e.missed) {
        // 12/08 Louis：原本每拍都跳、太吵。只在真的忘了擲（沒有牌在看）時講，30 秒內最多一次
        const now = performance.now();
        if (!g.players[0]!.pending && $('card').hidden && now - lastNag > 30000) { lastNag = now; toast('你忘記擲骰子了哦！', 2200); }
      } else if (mine) { tick(); rollDice(mine.n); for (const r of e.rolls) b.delay(r.pid, DICE_MS); }
      for (const r of e.rolls) { disp[r.pid] = (disp[r.pid] ?? 0) + r.n; b.hop(r.pid, disp[r.pid]!); }
      break;
    }
    case 'land': {
      lastTile.set(e.pid, e.tile);
      const me = g.players[0]!;
      // 同一層、踩到你那一格：打個招呼（每人兩年最多一次）
      if (e.pid !== 0 && e.layer === me.layer && ((e.pos - me.pos) % RING + RING) % RING === 0 && e.age - (lastMeet.get(e.pid) ?? 0) > 2) {
        lastMeet.set(e.pid, e.age);
        b.after(e.pid, () => oppSay(e.pid, 'meet', '走到你這一格'));
      }
      break;
    }
    case 'card':
      if (e.pid === 0 && e.auto) {
        const t = lastTile.get(0);
        const chips = [...(e.label ?? '').split('，').filter(Boolean), ...deltaChips(e.delta)];
        if (e.weight === 'light') {
          // 小事：行情跟你無關就不講；其他飄一行字
          if (!(t === 'mkt' && chips.join() === '你手上沒有，不受影響')) b.after(0, () => whisper(t, e.title, t === 'mkt' ? '' : e.text, chips.filter((x) => x !== '你手上沒有，不受影響')));
        } else if (e.weight === 'heavy') {
          b.after(0, () => { heavyFx(); setTimeout(() => reveal(t, e.title, e.text, e.label, e.delta, { heavy: true }), 650); });
          b.delay(0, 2600);   // 大事：先暗下來、停一下，再翻牌、再掉進谷底
        } else {
          b.after(0, () => reveal(t, e.title, e.text, e.label, e.delta));
          b.delay(0, 1300);   // 先看到牌，再掉進地獄、再走下一步
        }
      }
      else if (e.pid === 0) {
        // 選完：翻成結果——發生了什麼（場景），身上變了多少（12/04 敘事有感）
        const [pickLabel = '', ...notes] = (e.label ?? '').split('，');
        const quiet = !e.after && !notes.length && !deltaChips(e.delta).length;
        if (quiet) { toast(`你選了：${esc(pickLabel)}`, 2400); dim(false); }
        else reveal(lastTile.get(0), e.title, e.after ?? `你選了：${pickLabel}`, notes.join('，'), e.delta, { instant: true, band: `你選了：${pickLabel}`, heavy: e.weight === 'heavy' });
        if (e.weight !== 'heavy') dim(false);
      }
      else if (e.auto) {
        const t = lastTile.get(e.pid);
        if (t === 'adv' || t === 'radv' || t === 'hadv' || t === 'exit') b.after(e.pid, () => float(e.pid, e.title));
      } else {
        const card = g.content.cards.find((c) => c.id === e.cardId);
        const opt = e.option !== undefined ? card?.options?.[e.option] : undefined;
        const bought = !!opt && !(opt.tags ?? []).includes('pass') && (card?.tile === 'opp' || card?.tile === 'big');
        // 整圈都看得到，對手每張卡都浮字會太吵：只講他接下來的機會（逆境、出口在上面浮字）
        if (bought) b.after(e.pid, () => oppSay(e.pid, 'buy', `接了「${e.title}」`));
      }
      break;
    case 'echo':
      // 以前的決定，現在有了結果
      if (e.pid === 0) b.after(0, () => reveal('life', e.cause, e.text ?? '', undefined, e.delta, { instant: true, band: `↩ 當初的「${e.cause}」` }));
      break;
    case 'story':
      // 同齡人的人生大事（自己的寫在結局的時間線）
      if (e.pid !== 0 && /^(flag:married|flag:child|asset:home)$/.test(e.key)) toast(`${esc(name(e.pid))}：${esc(e.text)}`, 2600);
      break;
    case 'dodge':
      if (e.pid === 0) b.after(0, () => reveal(lastTile.get(0), '差一點', e.text));
      break;
    case 'layer':
      b.changeLayer(e.pid, e.to);
      if (e.pid === 0) b.after(0, () => toast(`${e.to === 'heaven' ? '飛上天堂' : e.to === 'hell' ? '掉進地獄' : '回到人間'}：${esc(e.why)}`, 3600));
      else if (e.to === 'earth') toast(`${esc(name(e.pid))} 回到${LAYER_NAME.earth}`, 2200);
      else b.after(e.pid, () => oppSay(e.pid, e.to, e.to === 'heaven' ? '飛上天堂了' : `掉進地獄（${e.why}）`, true));
      break;
    case 'settle':
      if (e.pid === 0) {
        const r = e.record;
        b.after(0, () => {
          float(0, `${e.age} 歲｜這一年存下 ${sgMoney(r.saved)}`, true);
          toast(`${e.age} 歲：這一年存下 <b>${sg(r.saved)} 萬</b>｜精力 ${sg(e.energyDelta)}（細項在財報）`, 3600);
        });
      } else delta(e.pid, sgMoney(e.record.saved));
      settled = true;
      break;
    case 'loan':
      if (e.pid === 0) toast(`現金不夠付，自動借了 ${money(e.amount)}緊急信貸（年利率 ${Math.round(g.content.config.money.emergencyLoanRate * 100)}%）`, 4200);
      break;
    case 'era':
      banner(e.title, e.text);
      thud(); try { navigator.vibrate?.([70, 50, 160]); } catch { /* */ }
      break;
    case 'elder':
      if (e.key === 'fiveYears') bell(2);
      b.after(0, () => say(e.text));
      break;
    case 'retire':
      if (e.pid === 0) toast('退休了。薪水改領退休金。', 3600);
      break;
    case 'dream':
      if (e.pid === 0) b.after(0, () => { banner('圓夢了！', content.dreams.find((d) => d.id === e.dreamId)?.name ?? ''); float(0, '圓夢！', true); });
      else { toast(`${esc(name(e.pid))} 圓夢了`, 2600); b.after(e.pid, () => oppSay(e.pid, 'dream', '圓夢了', true)); }
      break;
    case 'death':
      b.fade(e.pid);
      if (e.pid !== 0) toast(`${esc(name(e.pid))} 過勞倒下了（${esc(e.cause)}）`, 3600);
      else b.after(0, () => ending(`${Math.floor(e.age)} 歲，你過勞倒下了。`, e.cause));
      break;
    case 'sell':
      if (e.pid === 0) toast(`賣掉${esc(e.name)}，拿到 ${money(e.cash)}`, 2800);
      break;
    case 'end':
      ending(FULL ? '70 歲，這一生走完了。' : `10 分鐘到了，你 ${END_AGE} 歲。`, FULL ? undefined : '試玩版先玩到這裡，完整版會一路活到 70 歲。');
      break;
    default:
  }
}

/* ---------- HUD ---------- */
let lastHud = 0, cardCache = '';
function hud(force = false) {
  const g = s!, me = g.players[0]!, now = performance.now();
  if (!force && now - lastHud < 250) return;
  lastHud = now;
  const age = ageOf(g);
  $('age').innerHTML = `${Math.floor(age)} <small>歲</small>`;
  $('lifeFill').style.width = `${((age - 22) / (END_AGE - 22)) * 100}%`;
  const mh = minisHTML(g, peek, deltaHTML(now));
  if ($('minis').innerHTML !== mh) $('minis').innerHTML = mh;
  { const hh = heavenHTML(g, me); $('heaven').innerHTML = hh; $('heaven').style.display = hh ? '' : 'none'; }
  $('me').innerHTML = meHTML(g, me);
  if (me.pending && !$('card').hidden && !drawing) {
    const ch = pendingHTML(g, me);
    if (ch !== cardCache) { cardCache = ch; $('gcard').innerHTML = ch; }
  }
  document.querySelectorAll('[data-clock]').forEach((el) => { el.textContent = clockText(g); });
  if (sheetOpen) {
    const panes = $('panes'), top = panes.scrollTop;
    panes.innerHTML = `<div class="pane">${sheetHTML(g, me, tab, more)}</div>`;
    panes.scrollTop = top;
  }
  const eq = g.world.equity ?? 0;
  $('era').textContent = `景氣 ${eq > 0.15 ? '好' : eq < -0.15 ? '差' : '普通'}`;   // 大盤每年大約 ±0.33（12/04 改成一段一段的景氣）
}
function rollUI() {
  const g = s!, me = g.players[0]!, btn = $<HTMLButtonElement>('roll');
  btn.disabled = !(g.rollOpen && !me.pending && me.alive && !g.over);
  const bpy = g.content.config.time.beatsPerYear;
  const prev = g.content.config.time.startAge + (g.beat - 1) / bpy;
  btn.querySelector<HTMLElement>('.beat i')!.style.width = `${Math.min(1, Math.max(0, (ageOf(g) - prev) * bpy)) * 100}%`;
}

/* ---------- 財報、卡片、小卡 ---------- */
function openSheet(t?: string) {
  if (t) tab = t;
  sheetOpen = true;
  document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-selected', String((b as HTMLElement).dataset.tab === tab)));
  $('sheet').classList.add('on'); $('sheet').setAttribute('aria-hidden', 'false');
  hud(true);
}
function closeSheet() { sheetOpen = false; $('sheet').classList.remove('on'); $('sheet').setAttribute('aria-hidden', 'true'); }
$('me').addEventListener('click', () => openSheet());
$('closeSheet').addEventListener('click', closeSheet);
document.querySelectorAll<HTMLElement>('.tabs button').forEach((b) => b.addEventListener('click', () => openSheet(b.dataset.tab)));
// 財報每 0.25 秒重畫，按鈕用 pointerdown 才不會按到一半被換掉
$('panes').addEventListener('pointerdown', (ev) => {
  const btn = (ev.target as HTMLElement).closest<HTMLElement>('[data-sell]');
  if (btn && s) { sell(s, 0, Number(btn.dataset.sell)); hud(true); }
  const m = (ev.target as HTMLElement).closest<HTMLElement>('[data-more]');
  if (m) { const k = m.dataset.more!; if (more.has(k)) more.delete(k); else more.add(k); hud(true); }
});
$('roll').addEventListener('click', () => { hideReveal(); if (s && roll(s)) rollUI(); });
$('legendBtn').addEventListener('click', () => {
  const el = $('legend'), open = el.hidden;
  el.innerHTML = legendHTML(END_AGE);
  el.hidden = !open;
  $('legendBtn').setAttribute('aria-expanded', String(open));
});
$('legend').addEventListener('click', () => { $('legend').hidden = true; $('legendBtn').setAttribute('aria-expanded', 'false'); });
$('era').addEventListener('click', () => {
  if (!s) return;
  const w = s.world, pc = (v = 0) => (v > 0.15 ? '熱' : v < -0.15 ? '冷' : '持平');
  toast(`世界動態｜股市 ${pc(w.equity)}｜房市 ${pc(w.property)}（每歲結算時反映在資產市值）`, 4200);
});
$('minis').addEventListener('pointerdown', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-peek]');
  if (!b || !board) return;
  const pid = Number(b.dataset.peek);
  peek = peek === pid ? 0 : pid;
  board.lookAt(peek);
  $('back').hidden = peek === 0;
  hud(true);
});
$('back').addEventListener('click', () => { peek = 0; board?.lookAt(0); $('back').hidden = true; hud(true); });

const pendingKey = (me: Player) => (!me.pending ? '' : 'pick' in me.pending ? `pick:${me.pending.pick.join()}` : me.pending.card.id);
function pendingHTML(g: GameState, me: Player) {
  const pd = me.pending!;
  return 'pick' in pd ? pickHTML(pd.pick, pd.tile) : cardHTML(g, me, pd.card);
}
let drawing = false;   // 牌背翻過來之前，hud 不要重畫卡片
function cardFrame() {
  const g = s!, me = g.players[0]!;
  const key = pendingKey(me);
  if (!key) {
    if (shownCard) { shownCard = ''; $('card').hidden = true; }
    return;
  }
  if (key === shownCard) return;
  const flip = shownCard.startsWith('pick:');   // 三選一之後翻出來的牌：馬上換，不用等棋子
  shownCard = key;
  const front = () => {
    if (pendingKey(me) !== key) return;
    drawing = false;
    cardCache = pendingHTML(g, me);
    $('gcard').innerHTML = cardCache;
    $('gcard').classList.remove('back');
    $('gcard').classList.add('flip');
    hud(true);
  };
  const show = () => {
    if (pendingKey(me) !== key) return;
    closeSheet(); hideReveal();
    const heavy = 'card' in me.pending! && cardWeight(me.pending.card) === 'heavy';
    $('card').classList.toggle('heavy', heavy);
    if (heavy) heavyFx();
    $('card').hidden = false;
    if (flip) { $('gcard').classList.remove('flip'); void $('gcard').offsetWidth; front(); return; }
    // 先從牌堆抽一張牌背出來，再翻面
    const pd = me.pending!;
    drawing = true;
    $('gcard').classList.remove('flip');
    $('gcard').innerHTML = backHTML('pick' in pd ? pd.tile : pd.card.tile);
    $('gcard').classList.remove('back'); void $('gcard').offsetWidth; $('gcard').classList.add('back');
    window.setTimeout(front, 650);
  };
  if (flip) show(); else board!.after(0, show);
}
// 卡片每 0.25 秒重畫（時間照走、數字會變），用 pointerdown 才不會按到一半被換掉
$('gcard').addEventListener('pointerdown', (ev) => {
  const pk = (ev.target as HTMLElement).closest<HTMLElement>('[data-pick]');
  if (pk && s) { pickCat(s, Number(pk.dataset.pick)); cardFrame(); return; }
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-opt]');
  if (!b || b.disabled || !s) return;
  if (choose(s, Number(b.dataset.opt))) { $('card').hidden = true; shownCard = ''; hud(true); }
});

/* ---------- 結局（M7 簡單版） ---------- */
/** 這一生的故事：一條時間線（12/04 敘事有感；Louis 試玩後用三句話講出這一生） */
function storyOf(g: GameState, p: Player) {
  const beats = p.story.map((b) => ({ age: b.age, text: b.text }));
  // 12/08：以前的決定回來了（回響）也寫進來
  for (const e of g.log) if (e.kind === 'echo' && e.pid === p.id && e.text) beats.push({ age: Math.floor(e.age), text: e.text });
  return beats.sort((a, b) => a.age - b.age);
}
function storyHTML(g: GameState, p: Player) {
  const beats = storyOf(g, p);
  if (!beats.length) return '<p class="tag">日子平平淡淡地過去了。</p>';
  return `<ol class="tl">${beats.map((b) => `<li><span class="tnum">${b.age}</span>${esc(b.text)}</li>`).join('')}</ol>`;
}
let ended = false;
function ending(title: string, cause?: string) {
  if (ended || !s) return;
  ended = true;
  closeSheet();
  $('card').hidden = true;
  const rs = results(s);
  const el = $('screen');
  el.hidden = false;
  el.innerHTML = `<h1 style="font-size:24px;letter-spacing:.04em">${esc(title)}</h1>${cause ? `<p class="tag">${esc(cause)}</p>` : ''}
    <div class="box"><table class="res"><thead><tr><th></th><th>夢想</th><th>淨資產</th><th>結局</th></tr></thead><tbody>
    ${rs.map((r) => `<tr><td><b>${esc(r.name)}</b><small>${esc(r.job)}</small></td>
      <td>${esc(r.dream)}<small>${r.dreamDoneAge !== undefined ? `${Math.floor(r.dreamDoneAge)} 歲圓夢` : `${r.dreamMet}/${r.dreamTotal}`}</small></td>
      <td class="tnum">${f1(r.netWorth)} 萬</td>
      <td>${r.alive ? `${LAYER_NAME[r.layer]}` : `${Math.floor(r.deathAge ?? 0)} 歲倒下`}<small>選了 ${r.decisions} 次卡</small></td></tr>`).join('')}
    </tbody></table></div>
    <div class="box story"><h2>這些年發生的事</h2>${storyHTML(s, s.players[0]!)}</div>
    <div class="box share"><h2>玩完了，幫忙回饋</h2><p class="tag">按下面的按鈕複製這一局，貼到 LINE 給邀請你的人，再回答 3 個問題。</p>
      <button class="share-btn" id="share" type="button">複製這一局＋3 個問題</button><textarea id="shareTxt" readonly hidden></textarea></div>
    <button class="start" id="again" type="button">再活一次</button>`;
  $('again').addEventListener('click', () => location.reload());
  const txt = shareText(title, rs[0]!, storyOf(s, s.players[0]!), s.seed);
  $('share').addEventListener('click', () => {
    const done = () => { $('share').textContent = '複製好了，貼到 LINE 就可以'; };
    const manual = () => { const ta = $<HTMLTextAreaElement>('shareTxt'); ta.value = txt; ta.hidden = false; ta.focus(); ta.select(); $('share').textContent = '請長按下面的文字複製'; };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(txt).then(done, manual); else manual();
  });
}
/** 試玩回饋（12/08）：這一局的摘要＋3 題，朋友貼回 LINE */
function shareText(title: string, r: ReturnType<typeof results>[number], beats: { age: number; text: string }[], seed: string) {
  const end = r.alive ? LAYER_NAME[r.layer] : `${Math.floor(r.deathAge ?? 0)} 歲倒下`;
  const dream = r.dreamDoneAge !== undefined ? `${Math.floor(r.dreamDoneAge)} 歲圓夢` : `沒圓夢（${r.dreamMet}/${r.dreamTotal}）`;
  return [
    `【人生流試玩】${title}`,
    `${r.job}｜夢想：${r.dream}，${dream}｜淨資產 ${f1(r.netWorth)} 萬｜${end}｜選了 ${r.decisions} 次卡`,
    beats.length ? `這些年：${beats.map((b) => `${b.age} 歲 ${b.text}`).join('／')}` : '這些年：日子平平淡淡地過去了。',
    `（局號 ${seed}）`,
    '',
    '① 有沒有卡住、看不懂、或畫面出錯的地方？在哪裡？',
    '答：',
    '② 用一句話說，你覺得這個遊戲在講什麼？',
    '答：',
    '③ 還想再玩一局嗎？（想／還好／不想）為什麼？',
    '答：',
  ].join('\n');
}

/* ---------- 主迴圈 ---------- */
let last = performance.now();
function loop(now: number) {
  const dt = Math.min(0.25, (now - last) / 1000);   // 掉幀時時間照走；切到背景再回來不會一次跳太多
  last = now;
  if (s && board) {
    if (!ended) {
      for (const e of drain(s)) onEvent(e);   // 你擲骰、選卡的結果馬上演出來
      turnFrame(now);
      if (settled) { settled = false; overtakes(); }   // 大家都結算完，看誰超過誰
      cardFrame();
      rollUI();
      hud();
    }
    toastFrame(now);
    tagsFrame(now);
    if (now > bubbleUntil) bubble.classList.remove('on');
    const bp = board.screenOf('elder', app.clientWidth, app.clientHeight);
    bubble.style.left = `${Math.max(150, Math.min(app.clientWidth - 30, bp.x))}px`; bubble.style.top = `${Math.max(205, bp.y)}px`;   // 不要躲到上面的資訊欄後面
    board.frame(now, dt);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
// 測試用：?dream=D05 跳過開始畫面
void loadDeck().then(() => {
  const quick = content.dreams.find((d) => d.id === params.get('dream'));
  if (quick) begin(content.jobs[Math.floor(Math.random() * content.jobs.length)]!.id, quick.id, quick.star);
  else startScreen();
});
