// 條件語法：資料檔裡的 when 字串，例如 "flag.overwork && family < 50"。
// 這裡只做解析與求值；有哪些名字可用由 compile.ts 的 resolver 決定。

export type Value = number | string | boolean;

/** 求值時看得到的人生狀態。 */
export interface EvalState {
  age: number;
  year: number;
  born: number;
  home: string;
  job: string;
  stats: Record<string, number>;
  flags: Record<string, number>;
  seen: Set<string>;
  hesitated: number;
  locked: number;
}

export type Getter = (s: EvalState) => Value;
export type Condition = (s: EvalState) => boolean;

export interface Resolver {
  /** 把名字（例如 money、flag.guitar）變成取值函式；不認得就丟出錯誤。 */
  resolve(name: string): Getter;
  /** 這個名字可以等於哪些字串（例如 home 的所有代號）；沒有限制就回傳 undefined。 */
  domain(name: string): { label: string; values: Set<string> } | undefined;
}

type Token =
  | { t: 'num'; v: number }
  | { t: 'str'; v: string }
  | { t: 'id'; v: string }
  | { t: 'op'; v: string };

const OPS = ['&&', '||', '==', '!=', '<=', '>=', '<', '>', '!', '(', ')', '[', ']', ','];
const ID_START = /[A-Za-z_一-鿿]/;
const ID_PART = /[A-Za-z0-9_.\-一-鿿]/;

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '"' || c === "'" || c === '「') {
      const close = c === '「' ? '」' : c;
      const end = src.indexOf(close, i + 1);
      if (end < 0) throw new Error(`引號沒有關起來：${src.slice(i)}`);
      out.push({ t: 'str', v: src.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '-' && /[0-9]/.test(src[i + 1] ?? ''))) {
      let j = i + 1;
      while (j < src.length && /[0-9.]/.test(src[j]!)) j++;
      out.push({ t: 'num', v: Number(src.slice(i, j)) });
      i = j;
      continue;
    }
    if (ID_START.test(c)) {
      let j = i + 1;
      while (j < src.length && ID_PART.test(src[j]!)) j++;
      out.push({ t: 'id', v: src.slice(i, j) });
      i = j;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) throw new Error(`看不懂的符號「${c}」`);
    out.push({ t: 'op', v: op });
    i += op.length;
  }
  return out;
}

interface Node {
  get: Getter;
  /** 這個節點是單純的名字時記下來，用來檢查字串比較有沒有打錯代號。 */
  name?: string;
  literal?: Value;
}

export function compileExpr(src: string, resolver: Resolver): Condition {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => peek()?.t === 'op' && peek()!.v === v;
  const eat = (v: string) => {
    if (!isOp(v)) throw new Error(`這裡應該要有「${v}」`);
    p++;
  };

  const checkDomain = (a: Node, b: Node) => {
    const [named, lit] = a.name ? [a, b] : [b, a];
    if (!named.name || typeof lit.literal !== 'string') return;
    const d = resolver.domain(named.name);
    if (d && !d.values.has(lit.literal)) {
      throw new Error(`沒有「${lit.literal}」這個${d.label}代號（可用：${[...d.values].join('、')}）`);
    }
  };

  const primary = (): Node => {
    const tk = peek();
    if (!tk) throw new Error('條件寫到一半就結束了');
    p++;
    if (tk.t === 'num' || tk.t === 'str') return { get: () => tk.v, literal: tk.v };
    if (tk.t === 'id') {
      if (tk.v === 'true') return { get: () => true, literal: true };
      if (tk.v === 'false') return { get: () => false, literal: false };
      return { get: resolver.resolve(tk.v), name: tk.v };
    }
    if (tk.v === '(') {
      const inner = or();
      eat(')');
      return { get: inner.get };
    }
    throw new Error(`「${tk.v}」出現在不該出現的地方`);
  };

  const compare = (): Node => {
    const left = primary();
    const tk = peek();
    if (tk?.t === 'id' && tk.v === 'in') {
      p++;
      eat('[');
      const items: Node[] = [];
      while (!isOp(']')) {
        const it = primary();
        checkDomain(left, it);
        items.push(it);
        if (isOp(',')) p++;
      }
      eat(']');
      return { get: (s) => items.some((it) => it.get(s) === left.get(s)) };
    }
    if (tk?.t === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(tk.v)) {
      p++;
      const right = primary();
      checkDomain(left, right);
      const op = tk.v;
      return {
        get: (s) => {
          const a = left.get(s);
          const b = right.get(s);
          switch (op) {
            case '==':
              return a === b;
            case '!=':
              return a !== b;
            case '<':
              return a < b;
            case '<=':
              return a <= b;
            case '>':
              return a > b;
            default:
              return a >= b;
          }
        },
      };
    }
    return left;
  };

  const not = (): Node => {
    if (isOp('!')) {
      p++;
      const inner = not();
      return { get: (s) => !inner.get(s) };
    }
    return compare();
  };

  const and = (): Node => {
    let left = not();
    while (isOp('&&')) {
      p++;
      const l = left;
      const r = not();
      left = { get: (s) => Boolean(l.get(s)) && Boolean(r.get(s)) };
    }
    return left;
  };

  function or(): Node {
    let left = and();
    while (isOp('||')) {
      p++;
      const l = left;
      const r = and();
      left = { get: (s) => Boolean(l.get(s)) || Boolean(r.get(s)) };
    }
    return left;
  }

  const root = or();
  if (p < toks.length) {
    const tk = toks[p]!;
    throw new Error(`「${tk.v}」後面接不下去，是不是少了 && 或 ||？`);
  }
  return (s) => Boolean(root.get(s));
}
