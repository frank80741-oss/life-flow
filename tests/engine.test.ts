import { describe, expect, it } from 'vitest';
import { compileContent, ContentError, createGame } from '../src/engine/index.ts';
import type { ChoiceScene, Game, Scene } from '../src/engine/index.ts';
import { loadContent } from '../scripts/lib/loadContent.ts';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** 一份最小但完整的內容，測試各自改動後再編譯。 */
const base = () =>
  clone({
    config: { endAge: 70 },
    stats: [
      { id: 'money', name: '錢' },
      { id: 'self', name: '自我' },
    ],
    births: [{ year: 1990, text: '1990 年' }],
    homes: [
      { id: 'poor', text: '窮', short: '窮人家', effects: { money: -30 } },
      { id: 'rich', text: '富', short: '有錢人家', effects: { money: 30 } },
    ],
    jobs: [{ id: 'clerk', name: '店員' }],
    timeline: [{ slot: 'a', age: 20 }, { fate: 30 }, { slot: 'b', age: [40, 45] }, { fate: 50 }],
    cards: [
      {
        id: 'a1',
        slot: 'a',
        text: '{name} 要不要出國？',
        default: 1,
        options: [
          {
            label: '出國',
            effects: { self: 10, money: -10 },
            flag: 'abroad',
            story: '你出國了。',
            lock: { when: 'money < 30', reason: '沒錢。' },
          },
          { label: '留下', effects: { money: 10 }, flag: 'stay', story: '你留下了。' },
        ],
      },
      {
        id: 'b1',
        slot: 'b',
        text: [{ when: 'flag.abroad', text: '國外的朋友來信。' }, { text: '老同學來信。' }],
        default: 2,
        options: [
          { label: '回信', story: '你回了信。' },
          { label: '不回', story: '你沒回信。' },
        ],
      },
    ],
    fates: [
      { id: 'c1', kind: 'causal', from: 'abroad', when: 'flag.abroad', text: '出國的因。', effects: { self: 5 } },
      { id: 'c2', kind: 'causal', from: 'stay', when: 'flag.stay', text: '留下的因。', effects: { money: 5 } },
      { id: 'l1', kind: 'luck', text: '運氣一。' },
      { id: 'l2', kind: 'luck', text: '運氣二。' },
    ],
    eras: [
      { year: 2000, icon: '📺', kid: '小時候的大事。', adult: '長大後的大事。', effects: { money: -5 } },
      { year: 2025, icon: '📉', adult: '長大後的另一件大事。', effects: { money: -5 } },
    ],
    moments: [{ age: 35, icon: '🥂', text: '朋友結婚了。', button: '舉杯' }],
    snippets: [{ age: 8, text: '八歲的事。', ending: 1 }],
    ending: {
      chapters: [
        { title: '前半', from: 0, to: 34 },
        { title: '後半', from: 35, to: 69 },
      ],
      weights: {
        choice: 1, causedFate: 3, hesitated: 1.5, locked: 1.5, flag: 0.6, jitter: 0.4,
        fateCausal: 3.5, fateLuck: 2, moment: 1.2, eraKid: 2, eraAdultEffect: 1.3, eraAdult: 0.5,
      },
      lockedSuffix: ['你沒得選。'],
      hesitatedSuffix: ['你猶豫了。'],
      finalLines: [{ stat: 'self', high: '高', mid: '中', low: '低' }],
      closing: '這是你的一生。',
      identity: [
        { stat: 'money', text: '重視安全感的人' },
        { stat: 'self', text: '忠於自己的人' },
      ],
      headline: '出生在{home}的{job}，最後成了{identity}。',
      ghost: { from: 18, to: 60, lead: '如果 {age} 歲選了「{alt}」……', body: '另一個人生。' },
      questions: ['你滿意嗎？', { text: '為什麼一直猶豫？', when: 'hesitated >= 2', weight: 100 }],
      shareText: '{name} {born} {identity}',
    },
  });

type Picker = (s: ChoiceScene) => { option: number; hesitated?: boolean };
const firstOpen: Picker = (s) => ({ option: s.options.findIndex((o) => !o.locked) });

function play(game: Game, pick: Picker = firstOpen): Scene[] {
  const scenes: Scene[] = [game.scene];
  while (game.scene.type !== 'ending') {
    const s = game.scene;
    scenes.push(s.type === 'choice' ? game.advance(pick(s)) : game.advance());
  }
  return scenes;
}
const problemsOf = (raw: unknown): string => {
  try {
    compileContent(raw as Record<string, unknown>);
  } catch (e) {
    if (e instanceof ContentError) return e.problems.join('\n');
    throw e;
  }
  return '';
};
const only = (raw: ReturnType<typeof base>, home: string) => {
  for (const h of raw.homes) (h as any).weight = h.id === home ? 1 : 0;
  return compileContent(raw);
};

describe('流程', () => {
  it('同名同種子會重現同一條人生', () => {
    const c = compileContent(base());
    const a = play(createGame(c, { name: '小明', seed: 's1' }));
    const b = play(createGame(c, { name: '小明', seed: 's1' }));
    expect(a).toEqual(b);
    expect(a.at(-1)!.type).toBe('ending');
  });

  it('文字會代換名字，並依條件切換版本', () => {
    const scenes = play(createGame(only(base(), 'rich'), { name: '小美', seed: 'x' }));
    const cards = scenes.filter((s) => s.type === 'choice');
    expect(cards[0]!.text).toBe('小美 要不要出國？');
    expect(cards[1]!.text).toBe('國外的朋友來信。');
    expect(cards[1]!.age).toBeGreaterThanOrEqual(40);
    expect(cards[1]!.age).toBeLessThanOrEqual(45);
  });

  it('數值不夠時選項被鎖，並寫出原因；預設選項被鎖時改用沒鎖的', () => {
    const game = createGame(only(base(), 'poor'), { name: 'a', seed: 'x' });
    const card = play(game).find((s) => s.type === 'choice')!;
    expect(card.options[0]!.locked).toBe('沒錢。');
    expect(card.defaultOption).toBe(1);
    expect(game.state.log[0]!.forced).toBe(true);
    expect(game.state.locked).toBe(1);
    expect(game.scene.type === 'ending' && game.scene.chapters[0]!.lines.join('')).toContain('你沒得選。');
  });

  it('不能硬選被鎖住的選項', () => {
    const game = createGame(only(base(), 'poor'), { name: 'a', seed: 'x' });
    while (game.scene.type !== 'choice') game.advance();
    expect(() => game.advance({ option: 0 })).toThrow('鎖住');
  });

  it('全部選項都被鎖時，放開最後一個', () => {
    const raw = base();
    (raw.cards[0]!.options[1] as any).lock = { when: 'age > 0', reason: '也不行。' };
    const card = play(createGame(only(raw, 'poor'), { name: 'a', seed: 'x' })).find((s) => s.type === 'choice')!;
    expect(card.options.map((o) => Boolean(o.locked))).toEqual([true, false]);
  });

  it('猶豫會記進故事，也會影響教練提問', () => {
    const game = createGame(only(base(), 'rich'), { name: 'a', seed: 'x' });
    play(game, (s) => ({ option: s.defaultOption, hesitated: true }));
    expect(game.state.hesitated).toBe(2);
    expect(game.state.log[0]!.story).toBe('你出國了。');
    const end = game.scene;
    expect(end.type === 'ending' && end.question).toBe('為什麼一直猶豫？');
  });

  it('時代事件：小時候不影響數值，長大後才影響', () => {
    const game = createGame(only(base(), 'rich'), { name: 'a', seed: 'x' });
    const scenes = play(game, (s) => ({ option: 1 }));
    const eras = scenes.flatMap((s) => (s.type === 'interlude' ? s.beats.filter((b) => b.kind === 'era') : []));
    expect(eras.map((e) => e.text)).toEqual(['小時候的大事。', '長大後的另一件大事。']);
    // 50 起始 +30 家庭 +10 留下 -5（只有 2025 那次）+ 命運可能 +5
    expect([85, 90]).toContain(game.state.stats.money);
  });

  it('結局每章都有內容，並帶出沒走的路與分享文字', () => {
    const game = createGame(only(base(), 'rich'), { name: '小明', seed: 'x' });
    play(game);
    const end = game.scene;
    if (end.type !== 'ending') throw new Error('沒有走到結局');
    expect(end.chapters.map((c) => c.title)).toEqual(['前半', '後半']);
    expect(end.chapters.every((c) => c.lines.length >= 1 && c.lines.length <= 2)).toBe(true);
    expect(end.ghost!.lead).toMatch(/如果 \d+ 歲選了「.+」……/);
    expect(end.shareText).toMatch(/^小明 1990 .+的人$/);
    expect(end.timeline.filter((t) => t.kind === 'choice')).toHaveLength(2);
  });

  it('同一個互斥群組一局只會出現一張', () => {
    const raw = base();
    (raw.cards[0] as any).group = 'g';
    (raw.cards[1] as any).group = 'g';
    raw.cards.push({ ...clone(raw.cards[1]!), id: 'b2', group: undefined, text: '另一張。' } as any);
    const game = createGame(compileContent(raw), { name: 'a', seed: 'x' });
    const cards = play(game).filter((s) => s.type === 'choice');
    expect(cards.map((c) => c.cardId)).toEqual(['a1', 'b2']);
  });

  it('槽位沒有符合條件的卡時跳過，不會卡住', () => {
    const raw = base();
    (raw.cards[1] as any).when = 'born > 2050';
    const game = createGame(compileContent(raw), { name: 'a', seed: 'x' });
    play(game);
    expect(game.state.skippedSlots).toEqual(['b']);
  });
});

describe('命運 5:5', () => {
  it('每局兩次命運，剛好一次是自己種的因', () => {
    const c = compileContent(base());
    for (let i = 0; i < 200; i++) {
      const game = createGame(c, { name: 'a', seed: `f${i}` });
      play(game);
      expect(game.state.fates).toHaveLength(2);
      expect(game.state.fates.filter((f) => f.causal)).toHaveLength(1);
    }
  });

  it('次數是奇數時，長期平均仍接近一半', () => {
    const raw = base();
    raw.timeline.pop();
    const c = compileContent(raw);
    let causal = 0;
    for (let i = 0; i < 1000; i++) {
      const game = createGame(c, { name: 'a', seed: `g${i}` });
      play(game);
      causal += game.state.fates.filter((f) => f.causal).length;
    }
    expect(causal / 1000).toBeGreaterThan(0.44);
    expect(causal / 1000).toBeLessThan(0.56);
  });
});

describe('內容檢查', () => {
  it('條件裡打錯旗標、數值、家庭代號都會被抓到', () => {
    const raw = base();
    (raw.cards[1] as any).when = 'flag.abraod';
    (raw.cards[0]!.options[0] as any).lock.when = 'mony < 30';
    (raw.snippets[0] as any).when = 'home == "pooor"';
    const msg = problemsOf(raw);
    expect(msg).toContain('旗標「abraod」');
    expect(msg).toContain('不認得「mony」');
    expect(msg).toContain('沒有「pooor」這個家庭代號');
  });

  it('卡片缺欄位、效果寫錯、槽位不存在都會指出是哪一張', () => {
    const raw = base();
    delete (raw.cards[0] as any).default;
    (raw.cards[0]!.options[1] as any).effects = { happiness: 5 };
    (raw.cards[1] as any).slot = 'zzz';
    const msg = problemsOf(raw);
    expect(msg).toContain('卡片「a1」：缺少 default');
    expect(msg).toContain('卡片「a1」 的第 2 個選項：effects 裡沒有「happiness」');
    expect(msg).toContain('卡片「b1」：時間軸上沒有「zzz」這個槽位');
    expect(msg).toContain('槽位「b」沒有任何卡片');
  });

  it('時間軸年紀要由小到大', () => {
    const raw = base();
    raw.timeline[1] = { fate: 15 } as any;
    expect(problemsOf(raw)).toContain('年紀要比前一項大');
  });

  it('條件語法支援 in、括號、否定與中文引號', () => {
    const raw = base();
    (raw.cards[1] as any).when = '!(home in ["poor"]) && (job == 「clerk」 || year >= 2100)';
    const game = createGame(only(raw, 'rich'), { name: 'a', seed: 'x' });
    expect(play(game).filter((s) => s.type === 'choice')).toHaveLength(2);
  });
});

describe('正式內容', () => {
  it('content/ 的資料檔通過檢查，而且隨機跑 100 條人生都走得到結局', () => {
    const c = loadContent();
    for (let i = 0; i < 100; i++) {
      const game = createGame(c, { name: '測試', seed: `real${i}` });
      const scenes = play(game, (s) => ({ option: s.defaultOption, hesitated: i % 3 === 0 }));
      expect(scenes.at(-1)!.type).toBe('ending');
    }
  });
});
