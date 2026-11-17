// 畫面：把引擎吐出的場景一個一個畫出來。規則都在引擎，這裡只管呈現與節奏。
import './style.css';
import { ageCN, compileContent, ContentError, createGame, mergeRaw, stageOf } from '../engine/index.ts';
import type {
  ChoiceInput,
  ChoiceScene,
  Content,
  EndingScene,
  FateScene,
  Game,
  InterludeBeat,
  InterludeScene,
} from '../engine/index.ts';
import * as audio from './audio.ts';
import { sfx } from './audio.ts';
import { drawShareCard, shareLife, TIMELINE_COLORS, toBlob } from './share.ts';

const VERSION = 'v0.5';
const app = document.querySelector<HTMLDivElement>('#app')!;
const muteBtn = document.querySelector<HTMLButtonElement>('#mute')!;
const $ = <T extends HTMLElement>(sel: string) => app.querySelector<T>(sel)!;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const esc = (s: string | number) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* 無痕模式存不了也沒關係 */
    }
  },
};

let content: Content;
let game: Game;
/** 每次投胎加一；還在跑的舊動畫發現號碼不同就停手。 */
let life = 0;
let timers: number[] = [];
const clearTimers = () => {
  timers.forEach((t) => {
    clearTimeout(t);
    clearInterval(t);
  });
  timers = [];
};

function setStage(age: number) {
  const st = stageOf(content, age);
  if (!st) return;
  if (st.background) document.body.style.background = st.background;
  audio.setPad(st.id, st.chord);
}
const progress = (p: number) => `<div class="progress"><i style="width:${Math.round(p * 100)}%"></i></div>`;

// ───────── 開場 ─────────
function start() {
  setStage(0);
  app.innerHTML = `<div class="center fade">
    <div class="big tc">人生流</div>
    <div class="dim tc">起點不能選。<br>但這一生，用你的名字來活。</div>
    <input id="nm" maxlength="8" placeholder="你的名字" autocomplete="off" enterkeyhint="go" value="${esc(store.get('name') ?? '')}">
    <div class="dim tc small">🎧 建議戴上耳機</div>
    <div class="btns"><button class="main" id="go">投胎</button></div></div>`;
  const input = $<HTMLInputElement>('#nm');
  const begin = () => {
    const name = input.value.trim() || '無名氏';
    if (input.value.trim()) store.set('name', name);
    input.blur();
    if (audio.init(store.get('muted') === '1')) {
      muteBtn.hidden = false;
      muteBtn.textContent = store.get('muted') === '1' ? '🔇' : '🔊';
    }
    newLife(name);
  };
  $('#go').addEventListener('click', begin);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) begin();
  });
}

function newLife(name: string) {
  life++;
  clearTimers();
  document.querySelector('.skip')?.remove();
  window.scrollTo(0, 0);
  game = createGame(content, { name });
  setStage(0);
  const s = game.scene;
  if (s.type !== 'birth') return;
  app.innerHTML = `<div class="center">
    <div class="dim reveal" style="animation-delay:.2s">${esc(s.name)}，你沒有選擇。</div>
    <div class="big reveal" style="animation-delay:1.2s">你出生在<br>${esc(s.yearText)}。</div>
    <div class="txt reveal" style="animation-delay:2.6s">${esc(s.homeText)}。</div>
    <div class="txt reveal" style="animation-delay:3.8s;margin-top:14px">長大後，你會成為一名<b style="color:var(--gold)">${esc(s.jobName)}</b>。</div>
    <div class="btns reveal" style="animation-delay:5s"><button class="main" id="go">開始這一生</button></div></div>`;
  timers.push(window.setTimeout(sfx.page, 1200));
  $('#go').addEventListener('click', () => {
    sfx.click();
    step();
  });
}

function step(input?: ChoiceInput) {
  clearTimers();
  const s = game.advance(input);
  if (s.type === 'interlude') void showInterlude(s);
  else if (s.type === 'choice') showChoice(s);
  else if (s.type === 'fate') showFate(s);
  else if (s.type === 'ending') void showEnding(s);
}

// ───────── 選擇卡與人生時鐘 ─────────
function showChoice(s: ChoiceScene) {
  setStage(s.age);
  const btns = s.options
    .map((o, k) =>
      o.locked
        ? `<button class="o${k} locked" disabled><s>${esc(o.label)}</s><div class="lockr">🔒 ${esc(o.locked)}</div></button>`
        : `<button class="o${k}" data-k="${k}">${esc(o.label)}</button>`,
    )
    .join('');
  app.innerHTML = `${progress(s.progress)}<div class="center fade">
    <div class="age">${s.age} 歲・${s.year} 年</div>
    <div class="card"><div class="icon">${esc(s.icon)}</div><div class="txt">${esc(s.text)}</div></div>
    <div class="clock"><i id="clk"></i></div>
    <div class="btns">${btns}</div></div>`;
  if (s.options.some((o) => o.locked)) timers.push(window.setTimeout(sfx.lock, 300));

  let decided = false;
  const decide = (option: number, hesitated: boolean) => {
    if (decided) return;
    decided = true;
    clearTimers();
    if (!hesitated) {
      sfx.click();
      return step({ option });
    }
    sfx.hesitate();
    app.innerHTML = `<div class="center fade tc"><div class="big">你猶豫了。</div><div class="dim">人生沒有等你。</div></div>`;
    timers.push(window.setTimeout(() => step({ option, hesitated: true }), 1900));
  };
  app.querySelectorAll<HTMLButtonElement>('button[data-k]').forEach((b) =>
    b.addEventListener('click', () => decide(Number(b.dataset.k), false)),
  );

  const clk = $('#clk');
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      clk.style.transition = `width ${s.seconds}s linear`;
      clk.style.width = '0%';
    }),
  );
  let left = s.seconds;
  timers.push(
    window.setInterval(() => {
      left--;
      if (left > 0) sfx.tick(left <= 3);
    }, 1000),
    window.setTimeout(() => decide(s.defaultOption, true), s.seconds * 1000),
  );
}

// ───────── 年紀快轉過場 ─────────
async function showInterlude(s: InterludeScene) {
  const mine = life;
  let fast = false;
  let age = s.fromAge;
  const draw = () => {
    app.innerHTML = `<div class="center" id="il">
      <div class="agebig" id="ag"></div><div class="yr" id="yr"></div><div id="sn"></div>
      <div class="note">輕點加速</div></div>`;
    $('#il').addEventListener('click', () => (fast = true));
    label();
  };
  const label = () => {
    $('#ag').textContent = `${age} 歲`;
    $('#yr').textContent = `${s.born + age} 年`;
  };
  draw();
  const stepMs = Math.max(40, Math.min(160, 1400 / Math.max(s.toAge - s.fromAge, 1)));
  for (age = s.fromAge; age <= s.toAge; age++) {
    setStage(age);
    label();
    let paused = false;
    for (const b of s.beats.filter((x) => x.age === age)) {
      if (b.kind === 'moment') {
        await momentCard(b);
        if (mine !== life) return;
        draw();
        fast = false;
        continue;
      }
      const box = $('#sn');
      const d = document.createElement('div');
      d.className = `snip fade${b.kind === 'era' ? ' era' : ''}`;
      d.innerHTML =
        b.kind === 'era' ? `<span class="ei">${esc(b.icon)}</span><small>${b.year} 年</small>${esc(b.text)}` : esc(b.text);
      box.appendChild(d);
      if (box.children.length > 2) box.removeChild(box.firstChild!);
      if (b.kind === 'era') sfx.chime();
      await sleep(fast ? 350 : 2000);
      if (mine !== life) return;
      paused = true;
    }
    if (!paused) {
      await sleep(fast ? 15 : stepMs);
      if (mine !== life) return;
    }
  }
  await sleep(fast ? 100 : 500);
  if (mine === life) step();
}

function momentCard(m: Extract<InterludeBeat, { kind: 'moment' }>) {
  return new Promise<void>((res) => {
    sfx.moment();
    app.innerHTML = `<div class="center fade">
      <div class="age">${m.age} 歲・${m.year} 年</div>
      <div class="card moment"><div class="icon">${esc(m.icon)}</div><div class="txt">${esc(m.text)}</div></div>
      <div class="btns"><button class="ghost" id="mb">${esc(m.button)}</button></div></div>`;
    $('#mb').addEventListener('click', () => {
      sfx.click();
      res();
    });
  });
}

// ───────── 命運 ─────────
function showFate(s: FateScene) {
  setStage(s.age);
  sfx.fate();
  app.innerHTML = `${progress(s.progress)}<div class="center fade">
    <div class="age">${s.age} 歲・${s.year} 年</div>
    <div class="card fate"><div class="tag">命運敲門</div><div class="txt">${esc(s.text)}</div></div>
    <div class="btns"><button class="main" id="go">繼續</button></div></div>`;
  $('#go').addEventListener('click', () => {
    sfx.click();
    step();
  });
}

// ───────── 結局：一章一頁 ─────────
async function showEnding(e: EndingScene) {
  const mine = life;
  let skipped = false;
  const skip = document.createElement('button');
  skip.className = 'fixedbtn skip';
  skip.textContent = '跳到結尾 ›';
  skip.addEventListener('click', () => {
    skipped = true;
    skip.remove();
    summary(e);
  });
  document.body.appendChild(skip);
  const alive = () => !skipped && mine === life;
  const p = (lines: string[]) => lines.map((l) => `<p>${esc(l)}</p>`).join('');

  for (const ch of e.chapters) {
    setStage(ch.fromAge + 1);
    await page(`<h2>${esc(ch.title)}</h2><div class="range">${ch.fromYear} — ${ch.toYear}</div>${p(ch.lines)}`);
    if (!alive()) return;
  }
  setStage(e.endAge);
  await page(
    `<h2>${ageCN(e.endAge)}歲</h2><div class="range">${e.born + e.endAge}</div>
     <p>${esc(e.name)}，</p>${p(e.finalLines)}<p class="gold">${esc(e.closing)}</p>`,
  );
  if (!alive()) return;
  if (e.ghost) {
    await page(`<p class="on lead">${esc(e.ghost.lead)}</p><div class="ghostpath">${esc(e.ghost.body)}</div>`, 3600);
    if (!alive()) return;
  }
  skip.remove();
  summary(e);
}

/** 顯示一頁，文字一段一段浮現；輕點翻頁（或 autoMs 後自動翻）。 */
function page(html: string, autoMs?: number) {
  return new Promise<void>((res) => {
    sfx.page();
    app.innerHTML = `<div class="chap fade">${html}<div class="tap" id="tp">輕點翻頁</div></div>`;
    const el = app.firstElementChild as HTMLElement;
    const ps = [...el.querySelectorAll<HTMLElement>('p:not(.on)')];
    let n = 0;
    const iv = window.setInterval(() => {
      if (n < ps.length) ps[n++]!.classList.add('on');
      else {
        clearInterval(iv);
        if (!autoMs) $('#tp').style.opacity = '1';
      }
    }, 1300);
    const done = () => {
      clearInterval(iv);
      el.removeEventListener('click', onTap);
      res();
    };
    // 第一下把還沒出現的文字全部顯示，第二下才翻頁，避免手快錯過內容。
    const onTap = () => {
      if (n < ps.length) {
        ps.forEach((x) => x.classList.add('on'));
        n = ps.length;
        return;
      }
      done();
    };
    timers.push(iv);
    if (autoMs) timers.push(window.setTimeout(done, autoMs));
    else timers.push(window.setTimeout(() => el.addEventListener('click', onTap), 900));
  });
}

function summary(e: EndingScene) {
  clearTimers();
  setStage(e.endAge);
  window.scrollTo(0, 0);
  const story =
    e.chapters.map((c) => `<h4>${esc(c.title)}</h4>${c.lines.map((l) => `<p>${esc(l)}</p>`).join('')}`).join('') +
    `<h4>${ageCN(e.endAge)}歲</h4><p>${esc(e.finalLines.join(''))}</p>`;
  const bars = e.stats
    .map(
      (s) =>
        `<div class="bar"><span>${esc(s.name)}</span><div><i data-v="${Math.round(((s.value - s.min) / (s.max - s.min)) * 100)}"></i></div></div>`,
    )
    .join('');
  const tl = e.timeline.map((t) => `<i style="background:${TIMELINE_COLORS[t.kind]}"></i>`).join('');
  app.innerHTML = `<div class="fade">
    <div class="age">${esc(e.name)}・${e.born} — ${e.born + e.endAge}</div>
    <div class="big" style="font-size:22px">${esc(e.headline)}</div>
    <div class="card story">${story}</div>
    <div class="card" id="bars">${bars}<div class="dim" style="margin-top:8px">這些數字，一直藏在你看不到的地方。</div></div>
    <div class="q">${esc(e.question)}</div>
    <div class="dim tc">— 人生教練</div>
    <div class="share" id="sharecard"><div class="dim" style="margin-bottom:10px">${esc(e.name)} 在人生流活了一次</div>
      <div class="row"><div>${e.born} 年出生<br><b>${esc(e.homeShort)}</b></div><div style="text-align:right">${e.endAge} 歲<br><b>${esc(e.identity)}</b></div></div>
      <div class="tl">${tl}</div>
      <div class="dim small">藍：我的選擇　金：命運　灰：時代</div></div>
    <div class="btns">
      <button class="main" id="again">重新投胎，再活一次</button>
      <button class="ghost" id="share">分享這一生</button>
      <button class="ghost" id="save">存成圖片</button>
      <button class="ghost" id="adv">玩進階版</button>
    </div>
    <div class="note">人生流 ${VERSION}・選擇沒有對錯，只有不同的結果</div></div>`;
  timers.push(
    window.setTimeout(() => app.querySelectorAll<HTMLElement>('#bars i').forEach((i) => (i.style.width = `${i.dataset.v}%`)), 100),
  );

  const url = location.origin + location.pathname;
  const card = () => drawShareCard(e, location.host + location.pathname.replace(/\/(index\.html)?$/, ''));
  $('#again').addEventListener('click', () => {
    sfx.click();
    newLife(e.name);
  });
  const shareBtn = $<HTMLButtonElement>('#share');
  shareBtn.addEventListener('click', async () => {
    sfx.click();
    const r = await shareLife(e, url, card());
    if (r === 'copied') shareBtn.textContent = '已複製分享文字與連結';
    if (r === 'failed') {
      shareBtn.textContent = `${e.shareText} ${url}`;
      shareBtn.style.userSelect = 'text';
    }
  });
  const saveBtn = $<HTMLButtonElement>('#save');
  saveBtn.addEventListener('click', async () => {
    sfx.click();
    const blob = await toBlob(card());
    if (!blob) return;
    const href = URL.createObjectURL(blob);
    // 把圖顯示在頁面上（手機可長按儲存），同時觸發下載。
    const old = app.querySelector('.shareimg');
    const img = document.createElement('img');
    img.className = 'shareimg';
    img.alt = `${e.name} 的人生分享卡`;
    img.src = href;
    if (old) old.replaceWith(img);
    else $('#sharecard').after(img);
    const a = document.createElement('a');
    a.href = href;
    a.download = `人生流-${e.name}.png`;
    a.click();
    saveBtn.textContent = '圖片在上方，也可以長按儲存';
  });
  $('#adv').addEventListener('click', (ev) => {
    (ev.currentTarget as HTMLElement).textContent = '進階版（財商・財報・夢想）製作中';
  });
}

// ───────── 啟動 ─────────
muteBtn.addEventListener('click', () => {
  const m = audio.toggleMute();
  muteBtn.textContent = m ? '🔇' : '🔊';
  store.set('muted', m ? '1' : '0');
});

try {
  const files = import.meta.glob('/content/**/*.yaml', { eager: true, import: 'default' });
  content = compileContent(
    mergeRaw(
      Object.entries(files)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([file, data]) => ({ file: file.replace(/^\//, ''), data })),
    ),
  );
  start();
} catch (err) {
  if (!(err instanceof ContentError)) throw err;
  app.innerHTML = `<div class="card errors">${esc(err.message)}</div>`;
}
