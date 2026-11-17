// 把資料檔讀進來的原始內容檢查一遍，編譯成引擎用的形狀。
// 所有問題一次列完，用中文指出是哪個檔案的哪一項。
import { compileExpr } from './expr.ts';
import type { Condition, Getter, Resolver } from './expr.ts';
import { ENDING_WEIGHTS } from './types.ts';
import type {
  Beat,
  Card,
  Content,
  Effects,
  EndingDef,
  Fate,
  Lock,
  Option,
  Text,
} from './types.ts';

export class ContentError extends Error {
  problems: string[];
  constructor(problems: string[]) {
    super(`內容檔有 ${problems.length} 個問題：\n` + problems.map((p) => `  ・${p}`).join('\n'));
    this.problems = problems;
  }
}

const LIST_KEYS = [
  'stages',
  'stats',
  'births',
  'homes',
  'jobs',
  'timeline',
  'cards',
  'fates',
  'eras',
  'moments',
  'snippets',
] as const;
const OBJECT_KEYS = ['config', 'ending'] as const;

type Raw = Record<string, any>;

/** 把多個資料檔合併成一份：清單相接、設定合併。 */
export function mergeRaw(parts: { file: string; data: unknown }[]): Raw {
  const out: Raw = {};
  const problems: string[] = [];
  for (const { file, data } of parts) {
    if (data == null) continue;
    if (typeof data !== 'object' || Array.isArray(data)) {
      problems.push(`${file}：最外層要是「名稱: 內容」的形式`);
      continue;
    }
    for (const [key, value] of Object.entries(data as Raw)) {
      if ((LIST_KEYS as readonly string[]).includes(key)) {
        if (!Array.isArray(value)) {
          problems.push(`${file}：${key} 底下要是清單（每一項用 - 開頭）`);
          continue;
        }
        for (const item of value) {
          if (item && typeof item === 'object') Object.defineProperty(item, '__file', { value: file });
        }
        out[key] = [...(out[key] ?? []), ...value];
      } else if ((OBJECT_KEYS as readonly string[]).includes(key)) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          problems.push(`${file}：${key} 底下要是「名稱: 內容」的形式`);
          continue;
        }
        out[key] ??= {};
        for (const [k, v] of Object.entries(value as Raw)) {
          if (k in out[key]) problems.push(`${file}：${key}.${k} 在別的檔案已經設定過了`);
          out[key][k] = v;
        }
      } else {
        problems.push(
          `${file}：不認得「${key}」這個區塊（可用：${[...LIST_KEYS, ...OBJECT_KEYS].join('、')}）`,
        );
      }
    }
  }
  if (problems.length) throw new ContentError(problems);
  return out;
}

const RESERVED = ['age', 'year', 'born', 'home', 'job', 'flag', 'seen', 'hesitated', 'locked', 'in', 'true', 'false'];
const ID_RE = /^[A-Za-z][A-Za-z0-9_-]*$/;
const TEXT_VARS = ['name', 'age', 'year', 'born', 'job', 'home', 'ageCN'];

export function compileContent(raw: Raw): Content {
  const problems: string[] = [];
  const err = (where: string, msg: string) => problems.push(`${where}：${msg}`);
  const at = (item: any, label: string) => (item?.__file ? `${item.__file} ${label}` : label);

  const list = (key: string): any[] => (Array.isArray(raw[key]) ? raw[key] : []);
  const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

  const needStr = (obj: any, key: string, where: string): string => {
    if (!isStr(obj?.[key])) {
      err(where, `缺少 ${key}（要是一段文字）`);
      return '';
    }
    return obj[key];
  };
  const needNum = (obj: any, key: string, where: string, fallback?: number): number => {
    if (obj?.[key] === undefined && fallback !== undefined) return fallback;
    if (!isNum(obj?.[key])) {
      err(where, `${key} 要是數字`);
      return fallback ?? 0;
    }
    return obj[key];
  };
  const needId = (obj: any, where: string): string => {
    const id = obj?.id;
    if (!isStr(id) || !ID_RE.test(id)) {
      err(where, `id 要用英文字母開頭，只能有英數字、底線、連字號（目前是 ${JSON.stringify(id)}）`);
      return '';
    }
    return id;
  };
  const unique = (ids: string[], what: string) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (id && seen.has(id)) err(what, `id「${id}」重複了`);
      seen.add(id);
    }
  };

  // ── 數值 ──
  const stats = list('stats').map((s, i) => {
    const where = at(s, `數值第 ${i + 1} 項`);
    const id = needId(s, where);
    if (RESERVED.includes(id)) err(where, `「${id}」是保留字，請換一個 id`);
    const min = needNum(s, 'min', where, 0);
    const max = needNum(s, 'max', where, 100);
    return {
      id,
      name: needStr(s, 'name', where),
      start: needNum(s, 'start', where, 50),
      min,
      max,
      show: s?.show !== false,
    };
  });
  if (!stats.length) err('stats', '至少要定義一個數值');
  unique(stats.map((s) => s.id), 'stats');
  const statIds = new Set(stats.map((s) => s.id));

  const effects = (v: any, where: string): Effects => {
    if (v === undefined) return [];
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      err(where, 'effects 要寫成「數值: 增減量」，例如 { money: -10, self: 15 }');
      return [];
    }
    const out: [string, number][] = [];
    for (const [k, d] of Object.entries(v)) {
      if (!statIds.has(k)) err(where, `effects 裡沒有「${k}」這個數值（可用：${[...statIds].join('、')}）`);
      else if (!isNum(d)) err(where, `effects.${k} 要是數字`);
      else out.push([k, d]);
    }
    return out;
  };

  // ── 先收集代號，條件才能檢查有沒有打錯 ──
  const homeIds = new Set(list('homes').map((h) => h?.id).filter(isStr));
  const jobIds = new Set(list('jobs').map((j) => j?.id).filter(isStr));
  const cardIds = new Set(list('cards').map((c) => c?.id).filter(isStr));
  const flagList = (obj: any, where: string): string[] => {
    const v = obj?.flags ?? obj?.flag;
    if (v === undefined) return [];
    const arr = Array.isArray(v) ? v : [v];
    for (const f of arr) {
      if (!isStr(f) || !ID_RE.test(f)) err(where, `旗標名稱要用英文（目前是 ${JSON.stringify(f)}）`);
    }
    return arr.filter(isStr);
  };
  const allFlags = new Set<string>();
  for (const c of list('cards')) {
    for (const o of Array.isArray(c?.options) ? c.options : []) {
      for (const f of [o?.flags ?? o?.flag ?? []].flat()) if (isStr(f)) allFlags.add(f);
    }
  }
  for (const f of list('fates')) for (const x of [f?.flags ?? f?.flag ?? []].flat()) if (isStr(x)) allFlags.add(x);

  const resolver: Resolver = {
    resolve(name): Getter {
      if (name === 'age') return (s) => s.age;
      if (name === 'year') return (s) => s.year;
      if (name === 'born') return (s) => s.born;
      if (name === 'home') return (s) => s.home;
      if (name === 'job') return (s) => s.job;
      if (name === 'hesitated') return (s) => s.hesitated;
      if (name === 'locked') return (s) => s.locked;
      if (name.startsWith('flag.')) {
        const f = name.slice(5);
        if (!allFlags.has(f)) throw new Error(`沒有任何選項會設下旗標「${f}」，是不是打錯了？`);
        return (s) => s.flags[f] !== undefined;
      }
      if (name.startsWith('seen.')) {
        const c = name.slice(5);
        if (!cardIds.has(c)) throw new Error(`沒有 id 是「${c}」的卡片`);
        return (s) => s.seen.has(c);
      }
      if (statIds.has(name)) return (s) => s.stats[name]!;
      throw new Error(
        `不認得「${name}」。可用：age、year、born、home、job、hesitated、locked、flag.旗標、seen.卡片id，以及數值 ${[...statIds].join('、')}`,
      );
    },
    domain(name) {
      if (name === 'home') return { label: '家庭', values: homeIds };
      if (name === 'job') return { label: '職業', values: jobIds };
      return undefined;
    },
  };

  const cond = (src: unknown, where: string): Condition | undefined => {
    if (src === undefined || src === null) return undefined;
    if (!isStr(src)) {
      err(where, 'when 要是一行條件文字，記得用引號包起來');
      return undefined;
    }
    try {
      return compileExpr(src, resolver);
    } catch (e) {
      err(where, `條件「${src}」有問題：${(e as Error).message}`);
      return undefined;
    }
  };

  const checkVars = (s: string, where: string, allowed = TEXT_VARS) => {
    for (const m of s.matchAll(/\{([A-Za-z]+)\}/g)) {
      if (!allowed.includes(m[1]!)) err(where, `文字裡的 {${m[1]}} 不是可用的代換（可用：${allowed.map((v) => `{${v}}`).join(' ')}）`);
    }
  };

  /** 文字可以是一段字，或依條件切換的多個版本（最後一個當預設）。 */
  const text = (v: unknown, where: string): Text => {
    if (isStr(v)) {
      checkVars(v, where);
      return () => v;
    }
    if (Array.isArray(v) && v.length) {
      const variants = v.map((it, i) => {
        const w = `${where} 的第 ${i + 1} 個版本`;
        const t = needStr(it, 'text', w);
        checkVars(t, w);
        return { when: cond(it?.when, w), text: t };
      });
      if (variants[variants.length - 1]!.when) err(where, '最後一個版本不要寫 when，當作其他情況的預設文字');
      return (s) => (variants.find((x) => !x.when || x.when(s)) ?? variants[variants.length - 1]!).text;
    }
    err(where, '缺少文字');
    return () => '';
  };
  const optText = (v: unknown, where: string): Text | undefined => (v === undefined ? undefined : text(v, where));
  const weight = (obj: any, where: string) => {
    const w = needNum(obj, 'weight', where, 1);
    if (w < 0) err(where, 'weight 不能是負數');
    return w;
  };

  // ── 設定與階段 ──
  const c = raw.config ?? {};
  const config = {
    endAge: needNum(c, 'endAge', 'config', 70),
    thinkSeconds: needNum(c, 'thinkSeconds', 'config', 10),
    adultAge: needNum(c, 'adultAge', 'config', 18),
    minEraAge: needNum(c, 'minEraAge', 'config', 4),
    causalRatio: needNum(c, 'causalRatio', 'config', 0.5),
    interludeMaxChild: needNum(c, 'interludeMaxChild', 'config', 4),
    interludeMaxAdult: needNum(c, 'interludeMaxAdult', 'config', 3),
  };
  if (config.causalRatio < 0 || config.causalRatio > 1) err('config', 'causalRatio 要在 0 到 1 之間');

  const stages = list('stages').map((s, i) => {
    const where = at(s, `階段第 ${i + 1} 項`);
    return {
      id: needId(s, where),
      until: needNum(s, 'until', where, Infinity),
      background: isStr(s?.background) ? s.background : undefined,
      chord: Array.isArray(s?.chord) && s.chord.every(isNum) ? (s.chord as number[]) : undefined,
    };
  });
  for (let i = 1; i < stages.length; i++) {
    if (stages[i]!.until <= stages[i - 1]!.until) err('stages', '請依年紀由小到大排列（until 要越來越大，最後一個可以不寫）');
  }

  // ── 投胎 ──
  const births = list('births').map((b, i) => {
    const where = at(b, `出生年份第 ${i + 1} 項`);
    return { year: needNum(b, 'year', where), text: needStr(b, 'text', where), weight: weight(b, where) };
  });
  const homes = list('homes').map((h, i) => {
    const where = at(h, `家庭「${h?.id ?? i + 1}」`);
    return {
      id: needId(h, where),
      text: needStr(h, 'text', where),
      short: needStr(h, 'short', where),
      effects: effects(h?.effects, where),
      weight: weight(h, where),
    };
  });
  const jobs = list('jobs').map((j, i) => {
    const where = at(j, `職業「${j?.id ?? i + 1}」`);
    return {
      id: needId(j, where),
      name: needStr(j, 'name', where),
      effects: effects(j?.effects, where),
      weight: weight(j, where),
      when: cond(j?.when, where),
    };
  });
  if (!births.length) err('births', '至少要有一個出生年份');
  if (!homes.length) err('homes', '至少要有一種家庭');
  if (!jobs.length) err('jobs', '至少要有一種職業');
  unique(homes.map((h) => h.id), 'homes');
  unique(jobs.map((j) => j.id), 'jobs');

  // ── 時間軸 ──
  const timeline: Beat[] = [];
  let lastAge = 0;
  list('timeline').forEach((b, i) => {
    const where = at(b, `時間軸第 ${i + 1} 項`);
    if (b && 'fate' in b) {
      if (!isNum(b.fate)) return err(where, 'fate 後面要寫發生的年紀');
      if (b.fate <= lastAge) err(where, `年紀要比前一項大（前一項到 ${lastAge} 歲）`);
      lastAge = b.fate;
      timeline.push({ kind: 'fate', age: b.fate });
      return;
    }
    if (!isStr(b?.slot) || !ID_RE.test(b.slot)) return err(where, '要寫 slot: 槽位名稱，或 fate: 年紀');
    const range = isNum(b.age) ? [b.age, b.age] : b.age;
    if (!Array.isArray(range) || range.length !== 2 || !range.every(isNum) || range[0] > range[1]) {
      return err(where, 'age 要寫一個年紀，或 [最小, 最大]');
    }
    if (range[0] <= lastAge) err(where, `年紀要比前一項大（前一項到 ${lastAge} 歲）`);
    lastAge = range[1];
    timeline.push({ kind: 'slot', id: b.slot, from: range[0], to: range[1] });
  });
  if (lastAge >= config.endAge) err('timeline', `所有事件都要發生在 ${config.endAge} 歲之前`);
  const slots = new Map(timeline.flatMap((b) => (b.kind === 'slot' ? [[b.id, b] as const] : [])));
  unique(timeline.flatMap((b) => (b.kind === 'slot' ? [b.id] : [])), 'timeline');

  // ── 選擇卡 ──
  const cards: Card[] = list('cards').map((cd, i) => {
    const where = at(cd, `卡片「${cd?.id ?? `第 ${i + 1} 張`}」`);
    const id = needId(cd, where);
    const slotNames: string[] = [cd?.slot ?? []].flat().filter(isStr);
    if (!slotNames.length) err(where, '缺少 slot（這張卡屬於時間軸上的哪個槽位）');
    for (const s of slotNames) {
      const slot = slots.get(s);
      if (!slot) err(where, `時間軸上沒有「${s}」這個槽位`);
      else if (isNum(cd?.age) && (cd.age < slot.from || cd.age > slot.to)) {
        err(where, `age ${cd.age} 超出槽位「${s}」的範圍 ${slot.from}–${slot.to}`);
      }
    }
    const rawOpts: any[] = Array.isArray(cd?.options) ? cd.options : [];
    if (rawOpts.length < 2 || rawOpts.length > 3) err(where, '選項要有 2 個或 3 個');
    const options: Option[] = rawOpts.map((o, k) => {
      const w = `${where} 的第 ${k + 1} 個選項`;
      const rawLocks: any[] = o?.lock === undefined ? [] : [o.lock].flat();
      const locks: Lock[] = rawLocks.flatMap((l, n) => {
        const lw = `${w} 的鎖${rawLocks.length > 1 ? `（第 ${n + 1} 個）` : ''}`;
        const when = cond(l?.when, lw);
        if (l?.when === undefined) err(lw, '缺少 when（什麼情況下這條路走不了）');
        const reason = text(l?.reason, `${lw} 的 reason`);
        return when ? [{ when, reason }] : [];
      });
      return {
        label: text(o?.label, `${w} 的 label`),
        effects: effects(o?.effects, w),
        flags: flagList(o, w),
        story: text(o?.story, `${w} 的 story`),
        locks,
      };
    });
    let def = 0;
    if (!isNum(cd?.default) || cd.default < 1 || cd.default > rawOpts.length) {
      err(where, `缺少 default：猶豫時命運替你選第幾個選項（1 到 ${rawOpts.length || 3}）`);
    } else def = cd.default - 1;
    return {
      id,
      slots: slotNames,
      age: isNum(cd?.age) ? cd.age : undefined,
      icon: isStr(cd?.icon) ? cd.icon : '',
      when: cond(cd?.when, where),
      weight: weight(cd, where),
      group: isStr(cd?.group) ? cd.group : undefined,
      seconds: isNum(cd?.seconds) ? cd.seconds : undefined,
      text: text(cd?.text, `${where} 的 text`),
      default: def,
      options,
    };
  });
  unique(cards.map((cd) => cd.id), 'cards');
  for (const [id] of slots) {
    if (!cards.some((cd) => cd.slots.includes(id))) err('timeline', `槽位「${id}」沒有任何卡片`);
  }

  // ── 命運 ──
  const fates: Fate[] = list('fates').map((f, i) => {
    const id = isStr(f?.id) ? f.id : `fate${i + 1}`;
    const where = at(f, `命運「${id}」`);
    const kind = f?.kind;
    if (kind !== 'luck' && kind !== 'causal') err(where, 'kind 要寫 luck（純運氣）或 causal（自己種的因）');
    if (kind === 'causal') {
      if (!isStr(f?.from)) err(where, 'causal 要寫 from：這件事是哪個旗標種下的');
      else if (!allFlags.has(f.from)) err(where, `from 的旗標「${f.from}」沒有任何選項會設下`);
      if (f?.when === undefined) err(where, 'causal 要寫 when，至少檢查 from 的旗標');
    }
    return {
      id,
      kind: kind === 'causal' ? 'causal' : 'luck',
      from: isStr(f?.from) ? f.from : undefined,
      when: cond(f?.when, where),
      weight: weight(f, where),
      text: text(f?.text, `${where} 的 text`),
      effects: effects(f?.effects, where),
      flags: flagList(f, where),
    };
  });
  unique(fates.map((f) => f.id), 'fates');
  if (timeline.some((b) => b.kind === 'fate') && !fates.some((f) => f.kind === 'luck')) {
    err('fates', '時間軸上有命運事件，至少要有一個 kind: luck 的事件墊底');
  }

  // ── 時代、片段、過場小句 ──
  const eras = list('eras').map((e, i) => {
    const where = at(e, `時代事件「${e?.year ?? i + 1}」`);
    if (e?.kid === undefined && e?.adult === undefined) err(where, 'kid（小時候遇到）和 adult（長大後遇到）至少要寫一個');
    return {
      year: needNum(e, 'year', where),
      icon: isStr(e?.icon) ? e.icon : '',
      kid: optText(e?.kid, `${where} 的 kid`),
      adult: optText(e?.adult, `${where} 的 adult`),
      effects: effects(e?.effects, where),
      when: cond(e?.when, where),
    };
  });
  const moments = list('moments').map((m, i) => {
    const where = at(m, `人生片段第 ${i + 1} 項`);
    return {
      age: needNum(m, 'age', where),
      icon: isStr(m?.icon) ? m.icon : '',
      text: text(m?.text, `${where} 的 text`),
      button: needStr(m, 'button', where),
      when: cond(m?.when, where),
    };
  });
  const snippets = list('snippets').map((s, i) => {
    const where = at(s, `過場小句第 ${i + 1} 項`);
    return {
      age: needNum(s, 'age', where),
      text: text(s?.text, `${where} 的 text`),
      when: cond(s?.when, where),
      ending: needNum(s, 'ending', where, 0),
    };
  });

  // ── 結局 ──
  const e = raw.ending ?? {};
  if (!raw.ending) err('ending', '缺少結局設定');
  const strList = (v: unknown, where: string): string[] => {
    if (!Array.isArray(v) || !v.length || !v.every(isStr)) {
      err(where, '要是一份文字清單');
      return [''];
    }
    return v;
  };
  const statRef = (v: unknown, where: string): string => {
    if (!isStr(v) || !statIds.has(v)) err(where, `stat 要是數值的 id（可用：${[...statIds].join('、')}）`);
    return String(v);
  };
  const weights = {} as EndingDef['weights'];
  for (const k of ENDING_WEIGHTS) weights[k] = needNum(e.weights ?? {}, k, 'ending.weights');
  const ending: EndingDef = {
    chapters: (Array.isArray(e.chapters) ? e.chapters : []).map((ch: any, i: number) => ({
      title: needStr(ch, 'title', `ending.chapters 第 ${i + 1} 章`),
      from: needNum(ch, 'from', `ending.chapters 第 ${i + 1} 章`),
      to: needNum(ch, 'to', `ending.chapters 第 ${i + 1} 章`),
    })),
    perChapter: needNum(e, 'perChapter', 'ending', 2),
    agePrefix: isStr(e.agePrefix) ? e.agePrefix : '{ageCN}歲，',
    weights,
    lockedSuffix: strList(e.lockedSuffix, 'ending.lockedSuffix'),
    hesitatedSuffix: strList(e.hesitatedSuffix, 'ending.hesitatedSuffix'),
    thresholds: {
      high: needNum(e.thresholds ?? {}, 'high', 'ending.thresholds', 65),
      mid: needNum(e.thresholds ?? {}, 'mid', 'ending.thresholds', 40),
    },
    finalLines: (Array.isArray(e.finalLines) ? e.finalLines : []).map((l: any, i: number) => {
      const where = `ending.finalLines 第 ${i + 1} 項`;
      return {
        stat: statRef(l?.stat, where),
        high: needStr(l, 'high', where),
        mid: needStr(l, 'mid', where),
        low: needStr(l, 'low', where),
      };
    }),
    closing: needStr(e, 'closing', 'ending'),
    identity: (Array.isArray(e.identity) ? e.identity : []).map((l: any, i: number) => {
      const where = `ending.identity 第 ${i + 1} 項`;
      return { stat: statRef(l?.stat, where), text: needStr(l, 'text', where) };
    }),
    headline: needStr(e, 'headline', 'ending'),
    ghost: {
      from: needNum(e.ghost ?? {}, 'from', 'ending.ghost'),
      to: needNum(e.ghost ?? {}, 'to', 'ending.ghost'),
      lead: needStr(e.ghost ?? {}, 'lead', 'ending.ghost'),
      body: needStr(e.ghost ?? {}, 'body', 'ending.ghost'),
    },
    questions: (Array.isArray(e.questions) ? e.questions : []).map((q: any, i: number) => {
      const where = `ending.questions 第 ${i + 1} 題`;
      const item = isStr(q) ? { text: q } : q;
      return { text: needStr(item, 'text', where), when: cond(item?.when, where), weight: weight(item, where) };
    }),
    shareText: needStr(e, 'shareText', 'ending'),
  };
  if (raw.ending) {
    if (!ending.chapters.length) err('ending.chapters', '至少要有一章');
    if (!ending.identity.length) err('ending.identity', '至少要有一項');
    if (!ending.questions.some((q) => !q.when)) err('ending.questions', '至少要有一題沒有 when 的提問墊底');
    const endVars = ['name', 'born', 'home', 'job', 'identity', 'endAge'];
    checkVars(ending.headline, 'ending.headline', endVars);
    checkVars(ending.shareText, 'ending.shareText', endVars);
    checkVars(ending.ghost.lead, 'ending.ghost.lead', ['age', 'ageCN', 'alt', 'name']);
    checkVars(ending.agePrefix, 'ending.agePrefix', ['age', 'ageCN', 'year']);
  }

  if (problems.length) throw new ContentError(problems);
  return { config, stages, stats, births, homes, jobs, timeline, cards, fates, eras, moments, snippets, ending };
}
