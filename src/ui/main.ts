// 人生流 M7 主畫面：開始畫面 → 一局（每幀 advance 引擎、把事件變成動畫和文字）→ 簡單結局。
// 網址加 ?fast=10 可以 10 倍速、?seed=xxx 固定這一局、?dream=D05 跳過開始畫面（自己測試用）。
import './style.css';
import { LAYER_NAME, ageOf, choose, createGame, drain, results, roll, sell, tileAt, advance } from '../engine/index.ts';
import type { GameEvent, GameState, Layer } from '../engine/index.ts';
import { browserContent } from './content.ts';
import { Board } from './board.ts';
import { cardHTML, clockText, esc, f1, heavenHTML, meHTML, minisHTML, sg, sheetHTML } from './hud.ts';
import { bell, isMuted, setMuted, tick, unlockAudio } from './sound.ts';

const content = browserContent();
const params = new URLSearchParams(location.search);
const FAST = Math.max(0.1, Number(params.get('fast') ?? 1) || 1);
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const app = $('app');
app.innerHTML = `
  <canvas id="cv" aria-label="3D 棋盤：鏡頭跟著你，看你這一層的路"></canvas>
  <div class="fx" id="fx"></div>
  <div class="top" id="top" hidden>
    <div class="agebar glass">
      <span class="age tnum" id="age">22 <small>歲</small></span>
      <span class="life" aria-label="人生進度 22 到 70 歲"><i id="lifeFill"></i></span>
      <button class="era" id="era" type="button">景氣</button>
    </div>
    <div class="minis" id="minis"></div>
    <div class="heaven" id="heaven"></div>
  </div>
  <div class="bottom" id="bottom" hidden>
    <div class="rollrow">
      <div class="toast" id="toast" role="status"></div>
      <button class="roll" id="roll" type="button" aria-label="擲骰"><span><em>🎲</em>擲骰</span></button>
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
      <div class="k tnum">月薪 ${f1(job.salary)} 萬・生活費 ${f1(job.living)} 萬・現金 ${f1(job.cash)} 萬・精力 ${job.energy}</div></div>
    <div class="box"><h2>這一生想完成的夢想</h2><div class="dreams">${content.dreams.map((d) => `<button type="button" data-dream="${d.id}" aria-pressed="false">${'★'.repeat(d.star)} ${esc(d.name)}<small>${d.conds.map((c) => esc(c.label)).join('・')}</small></button>`).join('')}</div></div>
    <button class="start" id="go" type="button" disabled>開始這一生</button>
    <p class="tag" style="font-size:12px">22 歲到 70 歲，大約 30 分鐘。時間不會停。</p>`;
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
let disp: number[] = [];   // 畫面上的棋子要走到第幾格（事件累加）
function begin(jobId: string, dreamId: string, star: number) {
  unlockAudio();
  const seed = params.get('seed') ?? Math.random().toString(36).slice(2, 10);
  s = createGame(content, { seed, humanJobId: jobId, humanDreamId: dreamId, star });
  const g = s;
  board = new Board($<HTMLCanvasElement>('cv'), (l: Layer, pos: number) => tileAt(g, l, pos), s.players);
  if (params.has('debug')) Object.assign(window, { __s: s, __board: board });
  disp = s.players.map(() => 0);
  resize();
  $('screen').hidden = true;
  $('top').hidden = false;
  $('bottom').hidden = false;
  hud(true);
  toast(`${esc(s.players[0]!.job.name)}，22 歲。按骰子往前走。`, 4000);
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
  el.style.left = `${p.x}px`; el.style.top = `${p.y}px`;
  $('fx').appendChild(el);
  setTimeout(() => el.remove(), 3300);
}
const bubble = document.createElement('div');
bubble.className = 'bubble';
$('fx').appendChild(bubble);
let bubbleUntil = 0;
function say(text: string, ms = 4200) { bubble.innerHTML = `<b>長者：</b>${esc(text)}`; bubble.classList.add('on'); bubbleUntil = performance.now() + ms; }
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

/* ---------- 事件 → 動畫 ---------- */
function onEvent(e: GameEvent) {
  const g = s!, b = board!;
  const name = (pid: number) => g.players[pid]!.name;
  switch (e.kind) {
    case 'roll':
      if (e.missed) toast('這一拍你沒擲，大家先往前走了。', 2200);
      else tick();
      for (const r of e.rolls) { disp[r.pid] = (disp[r.pid] ?? 0) + r.n; b.hop(r.pid, disp[r.pid]!); }
      break;
    case 'card':
      if (e.pid === 0 && e.auto) b.after(0, () => toast(`<b>${esc(e.title)}</b>　${esc(e.text)}${e.label ? `（${esc(e.label)}）` : ''}`, 4200));
      else if (e.pid === 0) b.after(0, () => toast(`你選了：${esc(e.label ?? '')}`, 2800));
      else b.after(e.pid, () => float(e.pid, e.title));
      break;
    case 'dodge':
      if (e.pid === 0) b.after(0, () => toast(esc(e.text), 3200));
      break;
    case 'layer':
      b.changeLayer(e.pid, e.to);
      if (e.pid === 0) b.after(0, () => toast(`${e.to === 'heaven' ? '飛上天堂' : e.to === 'hell' ? '掉進地獄' : '回到人間'}：${esc(e.why)}`, 3600));
      else toast(`${esc(name(e.pid))} ${e.to === 'heaven' ? '飛上天堂' : e.to === 'hell' ? '掉進地獄' : `回到${LAYER_NAME.earth}`}`, 2200);
      break;
    case 'settle':
      if (e.pid === 0) {
        const r = e.record;
        b.after(0, () => {
          float(0, `${e.age} 歲｜這一年存下 ${sg(r.saved)} 萬`, true);
          toast(`${e.age} 歲結算｜薪水 ${sg(r.salary)}　被動 ${sg(r.passive + r.active)}　生活 ${sg(-r.living)}　還款 ${sg(-r.debtPay)} ＝ 存下 <b>${sg(r.saved)} 萬</b>｜精力 ${sg(e.energyDelta)}`, 5200);
        });
      } else delta(e.pid, `${sg(e.record.saved)}萬`);
      break;
    case 'loan':
      if (e.pid === 0) toast(`現金不夠付，自動借了 ${f1(e.amount)} 萬緊急信貸（年利率 ${Math.round(g.content.config.money.emergencyLoanRate * 100)}%）`, 4200);
      break;
    case 'era':
      banner(e.title, e.text);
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
      else toast(`${esc(name(e.pid))} 圓夢了`, 2600);
      break;
    case 'death':
      b.fade(e.pid);
      if (e.pid !== 0) toast(`${esc(name(e.pid))} 過勞倒下了（${esc(e.cause)}）`, 3600);
      else b.after(0, () => ending(`${Math.floor(e.age)} 歲，你過勞倒下了。`, e.cause));
      break;
    case 'sell':
      if (e.pid === 0) toast(`賣掉${esc(e.name)}，拿到 ${f1(e.cash)} 萬`, 2800);
      break;
    case 'end':
      ending('70 歲，這一生走完了。');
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
  $('lifeFill').style.width = `${((age - 22) / 48) * 100}%`;
  const mh = minisHTML(g, peek, deltaHTML(now));
  if ($('minis').innerHTML !== mh) $('minis').innerHTML = mh;
  $('heaven').innerHTML = heavenHTML(g, me);
  $('me').innerHTML = meHTML(g, me);
  document.querySelectorAll('[data-clock]').forEach((el) => { el.textContent = clockText(g); });
  const card = me.pending?.card;
  if (card && !$('card').hidden) {
    const ch = cardHTML(g, me, card);
    if (ch !== cardCache) { cardCache = ch; $('gcard').innerHTML = ch; }
  }
  if (sheetOpen) {
    const panes = $('panes'), top = panes.scrollTop;
    panes.innerHTML = `<div class="pane">${sheetHTML(g, me, tab)}</div>`;
    panes.scrollTop = top;
  }
  const eq = g.world.equity ?? 0;
  $('era').textContent = `景氣 ${eq > 0.8 ? '好' : eq < -0.8 ? '差' : '普通'}`;
}
function rollUI() {
  const g = s!, me = g.players[0]!, btn = $<HTMLButtonElement>('roll');
  btn.disabled = !(g.rollOpen && !me.pending && me.alive && !g.over);
  const bpy = g.content.config.time.beatsPerYear;
  const prev = g.content.config.time.startAge + (g.beat - 1) / bpy;
  btn.style.setProperty('--p', String(Math.min(1, Math.max(0, (ageOf(g) - prev) * bpy))));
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
});
$('roll').addEventListener('click', () => { if (s && roll(s)) rollUI(); });
$('era').addEventListener('click', () => {
  if (!s) return;
  const w = s.world, pc = (v = 0) => (v > 0.8 ? '熱' : v < -0.8 ? '冷' : '持平');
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

function cardFrame() {
  const g = s!, me = g.players[0]!;
  const card = me.pending?.card;
  if (!card) {
    if (shownCard) { shownCard = ''; $('card').hidden = true; }
    return;
  }
  if (shownCard) return;
  shownCard = card.id;
  board!.after(0, () => {
    if (!me.pending || me.pending.card !== card) return;
    closeSheet();
    cardCache = cardHTML(g, me, card);
    $('gcard').innerHTML = cardCache;
    $('card').hidden = false;
  });
}
// 卡片每 0.25 秒重畫（時間照走、數字會變），用 pointerdown 才不會按到一半被換掉
$('gcard').addEventListener('pointerdown', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-opt]');
  if (!b || b.disabled || !s) return;
  if (choose(s, Number(b.dataset.opt))) { $('card').hidden = true; shownCard = ''; hud(true); }
});

/* ---------- 結局（M7 簡單版） ---------- */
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
    <p class="tag" style="font-size:12px">教練復盤、決策 vs 運氣會在之後的版本加上。</p>
    <button class="start" id="again" type="button">再活一次</button>`;
  $('again').addEventListener('click', () => location.reload());
}

/* ---------- 主迴圈 ---------- */
let last = performance.now();
function loop(now: number) {
  const dt = Math.min(0.25, (now - last) / 1000);   // 掉幀時時間照走；切到背景再回來不會一次跳太多
  last = now;
  if (s && board) {
    if (!ended) {
      advance(s, dt * FAST);
      for (const e of drain(s)) onEvent(e);
      cardFrame();
      rollUI();
      hud();
    }
    toastFrame(now);
    if (now > bubbleUntil) bubble.classList.remove('on');
    const bp = board.screenOf('elder', app.clientWidth, app.clientHeight);
    bubble.style.left = `${bp.x}px`; bubble.style.top = `${bp.y}px`;
    board.frame(now, dt);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
// 測試用：?dream=D05 跳過開始畫面
const quick = content.dreams.find((d) => d.id === params.get('dream'));
if (quick) begin(content.jobs[Math.floor(Math.random() * content.jobs.length)]!.id, quick.id, quick.star);
else startScreen();
