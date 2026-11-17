// 引擎主流程：一次吐出一個場景，不碰畫面。畫面和模擬腳本都用這一份。
import type { EvalState } from './expr.ts';
import { createRng } from './rng.ts';
import type {
  Card,
  ChoiceScene,
  Content,
  Effects,
  EndingScene,
  Fate,
  FateScene,
  GameState,
  InterludeBeat,
  InterludeScene,
  Scene,
  Stage,
} from './types.ts';

export interface ChoiceInput {
  /** 選第幾個選項（從 0 算）。 */
  option: number;
  /** 時鐘走完、由命運代選時設為 true。 */
  hesitated?: boolean;
}

export interface Game {
  readonly state: GameState;
  readonly scene: Scene;
  /** 前進到下一個場景。目前是選擇卡時要帶入玩家的選擇。 */
  advance(input?: ChoiceInput): Scene;
}

const NUMS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
/** 34 → 三十四 */
export function ageCN(a: number): string {
  if (a <= 0) return '零';
  const t = Math.floor(a / 10);
  const u = a % 10;
  return (t > 1 ? NUMS[t] : '') + (t ? '十' : '') + NUMS[u];
}

export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{([A-Za-z]+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function stageOf(content: Content, age: number): Stage | undefined {
  return content.stages.find((s) => age < s.until) ?? content.stages[content.stages.length - 1];
}

export function createGame(content: Content, opts: { name: string; seed?: string }): Game {
  const { config } = content;
  const seed = opts.seed ?? `${Date.now()}-${Math.random()}`;
  const rng = createRng(seed);
  const name = opts.name.trim() || '無名氏';

  // ── 投胎 ──
  const birth = rng.weighted(content.births, (b) => b.weight);
  const home = rng.weighted(content.homes, (h) => h.weight);
  const st: GameState = {
    name,
    seed,
    born: birth.year,
    home,
    job: content.jobs[0]!,
    age: 0,
    stats: Object.fromEntries(content.stats.map((s) => [s.id, s.start])),
    flags: {},
    seen: new Set(),
    groups: new Set(),
    log: [],
    fates: [],
    eras: [],
    moments: [],
    snippets: [],
    hesitated: 0,
    locked: 0,
    skippedSlots: [],
  };

  const view = (age: number): EvalState => ({
    age,
    year: st.born + age,
    born: st.born,
    home: st.home.id,
    job: st.job.id,
    stats: st.stats,
    flags: st.flags,
    seen: st.seen,
    hesitated: st.hesitated,
    locked: st.locked,
  });
  const vars = (age: number) => ({
    name,
    age,
    year: st.born + age,
    born: st.born,
    job: st.job.name,
    home: st.home.short,
    ageCN: ageCN(age),
  });
  const apply = (effects: Effects) => {
    for (const [id, delta] of effects) {
      const def = content.stats.find((s) => s.id === id)!;
      st.stats[id] = Math.max(def.min, Math.min(def.max, st.stats[id]! + delta));
    }
  };

  const jobPool = content.jobs.filter((j) => !j.when || j.when(view(0)));
  st.job = rng.weighted(jobPool.length ? jobPool : content.jobs, (j) => j.weight);
  apply(home.effects);
  apply(st.job.effects);

  // ── 命運配額：整局的「自己種的因」次數先定好，抽不到就往後補 ──
  const fateTotal = content.timeline.filter((b) => b.kind === 'fate').length;
  const exact = fateTotal * config.causalRatio;
  const causalTarget = Math.floor(exact) + (rng.next() < exact - Math.floor(exact) ? 1 : 0);
  let fateDone = 0;
  let causalDone = 0;
  const usedFates = new Set<string>();
  const usedFrom = new Set<string>();

  const totalBeats = content.timeline.length;
  let beatIdx = 0;
  let finished = false;
  const queue: (() => Scene | null)[] = [];
  let pending: { card: Card; age: number; locks: (string | undefined)[] } | null = null;

  // ── 抽題 ──
  function pickCard(slot: { id: string; from: number; to: number }) {
    const slotAge = rng.int(Math.min(slot.to, Math.max(slot.from, st.age + 1)), slot.to);
    const pool = content.cards
      .filter((c) => c.slots.includes(slot.id) && !st.seen.has(c.id) && !(c.group && st.groups.has(c.group)))
      .map((card) => ({ card, age: card.age ?? slotAge }))
      .filter(({ card, age }) => !card.when || card.when(view(age)));
    return pool.length ? rng.weighted(pool, (p) => p.card.weight) : null;
  }

  function plan(): void {
    const beat = content.timeline[beatIdx++];
    if (!beat) {
      finished = true;
      queue.push(() => interlude(config.endAge), ending);
      return;
    }
    if (beat.kind === 'fate') {
      queue.push(() => interlude(beat.age), () => fate(beat.age));
      return;
    }
    const picked = pickCard(beat);
    if (!picked) {
      st.skippedSlots.push(beat.id);
      return plan();
    }
    queue.push(() => interlude(picked.age), () => choice(picked.card, picked.age));
  }

  // ── 年紀快轉過場 ──
  function interlude(toAge: number): InterludeScene | null {
    const fromAge = st.age;
    st.age = toAge;
    const eraBeats: InterludeBeat[] = [];
    for (const ev of content.eras) {
      const a = ev.year - st.born;
      if (a <= fromAge || a > toAge || a < config.minEraAge || a > config.endAge) continue;
      if (ev.when && !ev.when(view(a))) continue;
      const kid = a < config.adultAge;
      const t = kid ? ev.kid : ev.adult;
      if (!t) continue;
      if (!kid) apply(ev.effects);
      const text = fill(t(view(a)), vars(a));
      st.eras.push({ age: a, year: ev.year, text, icon: ev.icon, kid, hasEffect: ev.effects.length > 0 });
      eraBeats.push({ kind: 'era', age: a, year: ev.year, icon: ev.icon, text });
    }
    const max = fromAge < config.adultAge ? config.interludeMaxChild : config.interludeMaxAdult;
    const personal = content.snippets
      .filter((s) => s.age > fromAge && s.age < toAge && (!s.when || s.when(view(s.age))))
      .sort((x, y) => x.age - y.age)
      .slice(0, Math.max(0, max - eraBeats.length));
    const shown: InterludeBeat[] = [
      ...eraBeats,
      ...personal.map((s): InterludeBeat => {
        const text = fill(s.text(view(s.age)), vars(s.age));
        st.snippets.push({ age: s.age, text, ending: s.ending });
        return { kind: 'snippet', age: s.age, text };
      }),
    ]
      .sort((x, y) => x.age - y.age)
      .slice(0, max);
    const moments = content.moments
      .filter((m) => m.age > fromAge && m.age < toAge && (!m.when || m.when(view(m.age))))
      .map((m): InterludeBeat => {
        const text = fill(m.text(view(m.age)), vars(m.age));
        st.moments.push({ age: m.age, text });
        return { kind: 'moment', age: m.age, year: st.born + m.age, icon: m.icon, text, button: m.button };
      });
    const beats = [...shown, ...moments].sort((x, y) => x.age - y.age);
    if (toAge - fromAge < 2 && !beats.length) return null;
    return { type: 'interlude', fromAge, toAge, born: st.born, beats };
  }

  // ── 選擇卡 ──
  function choice(card: Card, age: number): ChoiceScene {
    const v = view(age);
    const locks = card.options.map((o) => {
      const hit = o.locks.find((l) => l.when(v));
      return hit ? fill(hit.reason(v), vars(age)) : undefined;
    });
    // 全部被鎖住時，放開最後一個，人生總得往下走。
    if (locks.every(Boolean)) locks[locks.length - 1] = undefined;
    pending = { card, age, locks };
    const def = locks[card.default] ? locks.findIndex((l) => !l) : card.default;
    return {
      type: 'choice',
      cardId: card.id,
      age,
      year: st.born + age,
      icon: card.icon,
      text: fill(card.text(v), vars(age)),
      seconds: card.seconds ?? config.thinkSeconds,
      options: card.options.map((o, k) => ({ label: fill(o.label(v), vars(age)), locked: locks[k] })),
      defaultOption: def,
      progress: (beatIdx - 1) / totalBeats,
    };
  }

  function resolveChoice(input: ChoiceInput | undefined): void {
    const { card, age, locks } = pending!;
    if (!input || !card.options[input.option]) throw new Error('選擇卡需要帶入有效的選項');
    if (locks[input.option]) throw new Error('這個選項被鎖住了');
    const before = view(age);
    const labels = card.options.map((o) => fill(o.label(before), vars(age)));
    const opt = card.options[input.option]!;
    apply(opt.effects);
    for (const f of opt.flags) st.flags[f] = age;
    st.seen.add(card.id);
    if (card.group) st.groups.add(card.group);
    const lockedCount = locks.filter(Boolean).length;
    if (input.hesitated) st.hesitated++;
    if (lockedCount) st.locked++;
    st.log.push({
      cardId: card.id,
      option: input.option,
      age,
      label: labels[input.option]!,
      alts: labels.filter((_, k) => k !== input.option),
      flags: opt.flags,
      hesitated: Boolean(input.hesitated),
      forced: lockedCount > 0 && lockedCount === card.options.length - 1,
      lockedCount,
      story: fill(opt.story(view(age)), vars(age)),
    });
    pending = null;
  }

  // ── 命運 ──
  function fate(age: number): FateScene | null {
    const v = view(age);
    const causalPool = content.fates.filter(
      (f) => f.kind === 'causal' && !usedFrom.has(f.from!) && (!f.when || f.when(v)),
    );
    const luckPool = content.fates.filter(
      (f) => f.kind === 'luck' && !usedFates.has(f.id) && (!f.when || f.when(v)),
    );
    const wantCausal = rng.next() < (causalTarget - causalDone) / (fateTotal - fateDone);
    fateDone++;
    let ev: Fate | undefined;
    if (wantCausal && causalPool.length) ev = rng.weighted(causalPool, (f) => f.weight);
    else if (luckPool.length) ev = rng.weighted(luckPool, (f) => f.weight);
    else if (causalPool.length) ev = rng.weighted(causalPool, (f) => f.weight);
    if (!ev) return null;
    const causal = ev.kind === 'causal';
    if (causal) {
      causalDone++;
      usedFrom.add(ev.from!);
    }
    usedFates.add(ev.id);
    const text = fill(ev.text(v), vars(age));
    apply(ev.effects);
    for (const f of ev.flags) st.flags[f] = age;
    st.fates.push({ id: ev.id, age, text, causal, from: ev.from });
    return { type: 'fate', age, year: st.born + age, text, causal, progress: beatIdx / totalBeats };
  }

  // ── 結局：每章挑關鍵時刻 ──
  function ending(): EndingScene {
    const e = content.ending;
    const w = e.weights;
    const prefix = (age: number) => fill(e.agePrefix, { age, ageCN: ageCN(age), year: st.born + age });
    const causedBy = new Set(st.fates.filter((f) => f.causal).map((f) => f.from));
    const items: { age: number; text: string; w: number }[] = [];
    for (const s of st.snippets) if (s.ending > 0) items.push({ age: s.age, text: s.text, w: s.ending });
    for (const ev of st.eras) {
      items.push({
        age: ev.age,
        text: prefix(ev.age) + ev.text,
        w: ev.kid ? w.eraKid : ev.hasEffect ? w.eraAdultEffect : w.eraAdult,
      });
    }
    let li = 0;
    let hi = 0;
    for (const l of st.log) {
      let text = l.story;
      if (l.forced) text += e.lockedSuffix[li++ % e.lockedSuffix.length];
      else if (l.hesitated) text += e.hesitatedSuffix[hi++ % e.hesitatedSuffix.length];
      items.push({
        age: l.age,
        text,
        w:
          w.choice +
          (l.flags.some((f) => causedBy.has(f)) ? w.causedFate : 0) +
          (l.hesitated ? w.hesitated : 0) +
          (l.forced ? w.locked : 0) +
          (l.flags.length ? w.flag : 0) +
          rng.next() * w.jitter,
      });
    }
    for (const f of st.fates) {
      items.push({ age: f.age, text: prefix(f.age) + f.text, w: f.causal ? w.fateCausal : w.fateLuck });
    }
    for (const m of st.moments) items.push({ age: m.age, text: prefix(m.age) + m.text, w: w.moment });

    const chapters = e.chapters
      .map((ch) => ({
        title: ch.title,
        fromAge: ch.from,
        fromYear: st.born + ch.from,
        toYear: st.born + ch.to,
        lines: items
          .filter((x) => x.age >= ch.from && x.age <= ch.to)
          .sort((x, y) => y.w - x.w)
          .slice(0, e.perChapter)
          .sort((x, y) => x.age - y.age)
          .map((x) => x.text),
      }))
      .filter((ch) => ch.lines.length);

    const level = (v: number, l: { high: string; mid: string; low: string }) =>
      v >= e.thresholds.high ? l.high : v >= e.thresholds.mid ? l.mid : l.low;
    const finalLines = e.finalLines.map((l) => level(st.stats[l.stat]!, l));
    const identity = [...e.identity].sort((x, y) => st.stats[y.stat]! - st.stats[x.stat]!)[0]!.text;

    const ghostPool = st.log.filter((l) => l.age >= e.ghost.from && l.age <= e.ghost.to && l.alts.length);
    const gp = ghostPool.length ? rng.pick(ghostPool) : null;
    const ghost = gp
      ? {
          lead: fill(e.ghost.lead, { age: gp.age, ageCN: ageCN(gp.age), alt: rng.pick(gp.alts), name }),
          body: e.ghost.body,
        }
      : null;

    const endView = view(config.endAge);
    const question = rng.weighted(
      e.questions.filter((q) => !q.when || q.when(endView)),
      (q) => q.weight,
    ).text;
    const endVars = {
      name,
      born: st.born,
      home: st.home.short,
      job: st.job.name,
      identity,
      endAge: config.endAge,
    };
    const timeline = [
      ...st.log.map((l) => ({ age: l.age, kind: 'choice' as const })),
      ...st.fates.map((f) => ({ age: f.age, kind: 'fate' as const })),
      ...st.eras.filter((x) => !x.kid).map((x) => ({ age: x.age, kind: 'era' as const })),
    ].sort((x, y) => x.age - y.age);

    return {
      type: 'ending',
      name,
      born: st.born,
      endAge: config.endAge,
      chapters,
      finalLines,
      closing: e.closing,
      ghost,
      headline: fill(e.headline, endVars),
      identity,
      homeShort: st.home.short,
      jobName: st.job.name,
      stats: content.stats
        .filter((s) => s.show)
        .map((s) => ({ id: s.id, name: s.name, value: st.stats[s.id]!, min: s.min, max: s.max })),
      question,
      shareText: fill(e.shareText, endVars),
      timeline,
    };
  }

  let scene: Scene = {
    type: 'birth',
    name,
    year: birth.year,
    yearText: birth.text,
    homeText: home.text,
    jobName: st.job.name,
  };

  return {
    state: st,
    get scene() {
      return scene;
    },
    advance(input) {
      if (scene.type === 'ending') throw new Error('這一生已經結束了');
      if (scene.type === 'choice') resolveChoice(input);
      for (;;) {
        if (!queue.length) {
          if (finished) throw new Error('這一生已經結束了');
          plan();
        }
        const next = queue.shift()!();
        if (next) return (scene = next);
      }
    },
  };
}
