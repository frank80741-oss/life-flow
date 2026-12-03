// 3D 棋盤：三層浮空平台、之字形路一直往前長、四個棋子＋長者、鏡頭跟著你。
// 從 參考/人生流_三層3D_demo.html、人生流_主畫面模擬.html 搬過來，改成 TS 模組。
// 路是無限長的：只蓋棋子附近的路段（每段 5 格＝一排 4 格＋轉角 1 格），走遠的拆掉。
import * as THREE from 'three';
import type { Layer, Tile } from '../engine/index.ts';

export const LAYER_Y: Record<Layer, number> = { heaven: 8, earth: 0, hell: -8 };
const LAYERS: Layer[] = ['heaven', 'earth', 'hell'];
const COLS = [-1.5, -0.5, 0.5, 1.5];
const SEG = 5;

export const TILE_COLOR: Partial<Record<Tile, string>> = {
  opp: '#4FB477', mkt: '#4A90D9', aware: '#9B7BD4', life: '#E57AA0', rest: '#F2C14E',
  adv: '#B0413E', storm: '#8FA6B2', big: '#FFC21A', exit: '#7FD9C4',
};
const LOOK: Record<Layer, { top: [string, string]; side: string; under: string; deco: [string, string]; bg: string }> = {
  heaven: { top: ['#FFFDF7', '#F4ECDB'], side: '#EFCB6B', under: 'cloud', deco: ['temple', 'cloud'], bg: '#FFEFC6' },
  earth: { top: ['#A3D592', '#93C984'], side: '#B98B5E', under: '#8E6A4A', deco: ['house', 'tree'], bg: '#BFE3F3' },
  hell: { top: ['#4D3631', '#402C27'], side: '#2E1F1B', under: '#1E1411', deco: ['ruin', 'spire'], bg: '#3A1512' },
};

/** 路上第 i 格的位置：一排 4 格左右來回，排與排之間一格轉角，往畫面上方（−z）長 */
export function pathXZ(i: number): { x: number; z: number } {
  const k = Math.floor(i / SEG), j = i % SEG, rev = k % 2 === 1;
  if (j < 4) return { x: rev ? COLS[3 - j]! : COLS[j]!, z: -2 * k };
  return { x: rev ? COLS[0]! : COLS[3]!, z: -2 * k - 1 };
}

/* ---------- 共用的幾何和材質 ---------- */
const mats = new Map<string, THREE.MeshStandardMaterial>();
function M(c: string, glow = 0): THREE.MeshStandardMaterial {
  const k = `${c}|${glow}`;
  let m = mats.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.85, metalness: 0, emissive: glow ? c : '#000000', emissiveIntensity: glow });
    mats.set(k, m);
  }
  return m;
}
const geos = new Map<string, THREE.BufferGeometry>();
function G(k: string, make: () => THREE.BufferGeometry) {
  let g = geos.get(k);
  if (!g) { g = make(); geos.set(k, g); }
  return g;
}
function mesh(geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number, glow = 0, shadow = true) {
  const m = new THREE.Mesh(geo, M(color, glow));
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
}
function hash(n: number) { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; }

function deco(kind: string, v: number): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'house') {
    const walls = ['#F2C6A0', '#9FC9E8', '#F4E08A', '#E9A6B3'];
    g.add(mesh(G('hb', () => new THREE.BoxGeometry(0.62, 0.55, 0.55)), walls[v % 4]!, 0, 0.27, 0));
    const roof = mesh(G('hr', () => new THREE.ConeGeometry(0.5, 0.38, 4)), '#C8553D', 0, 0.74, 0); roof.rotation.y = Math.PI / 4; g.add(roof);
    g.add(mesh(G('hd', () => new THREE.BoxGeometry(0.14, 0.22, 0.02)), '#6B4A2E', 0, 0.11, 0.28));
  } else if (kind === 'tree') {
    g.add(mesh(G('tt', () => new THREE.CylinderGeometry(0.05, 0.07, 0.3, 6)), '#7A5534', 0, 0.15, 0));
    g.add(mesh(G('tl', () => new THREE.IcosahedronGeometry(0.3, 0)), v % 2 ? '#5BAE62' : '#4E9E58', 0, 0.52, 0));
    g.add(mesh(G('ts', () => new THREE.IcosahedronGeometry(0.2, 0)), '#6BBF6C', 0.08, 0.78, 0.04));
  } else if (kind === 'temple') {
    g.add(mesh(G('pb', () => new THREE.BoxGeometry(0.8, 0.08, 0.62)), '#FBF3DE', 0, 0.04, 0));
    for (const [x, z] of [[-0.3, -0.22], [0.3, -0.22], [-0.3, 0.22], [0.3, 0.22]] as const)
      g.add(mesh(G('pc', () => new THREE.CylinderGeometry(0.05, 0.05, 0.58, 8)), '#F1D27A', x, 0.37, z));
    g.add(mesh(G('pt', () => new THREE.BoxGeometry(0.86, 0.09, 0.68)), '#FBF3DE', 0, 0.7, 0));
    const rf = mesh(G('pr', () => new THREE.ConeGeometry(0.56, 0.28, 4)), '#E8C25E', 0, 0.88, 0); rf.rotation.y = Math.PI / 4; g.add(rf);
  } else if (kind === 'cloud') {
    for (const [x, y, z, r] of [[0, 0.35, 0, 0.26], [0.22, 0.3, 0.05, 0.2], [-0.2, 0.3, -0.04, 0.19], [0.05, 0.5, 0, 0.18]] as const)
      g.add(mesh(G(`c${r}`, () => new THREE.SphereGeometry(r, 10, 8)), '#FFFFFF', x, y, z));
  } else if (kind === 'ruin') {
    const a = mesh(G('ra', () => new THREE.BoxGeometry(0.5, 0.42, 0.12)), '#5A3A33', -0.08, 0.21, 0); a.rotation.z = 0.12; g.add(a);
    const b = mesh(G('rb', () => new THREE.BoxGeometry(0.12, 0.6, 0.45)), '#4A2E28', 0.2, 0.3, 0.05); b.rotation.x = -0.15; g.add(b);
    g.add(mesh(G('re', () => new THREE.SphereGeometry(0.05, 6, 5)), '#FF8A3D', -0.05, 0.06, 0.18, 0.9, false));
  } else if (kind === 'spire') {
    g.add(mesh(G('sa', () => new THREE.ConeGeometry(0.22, 0.95, 5)), '#2B1915', 0, 0.47, 0));
    g.add(mesh(G('sb', () => new THREE.ConeGeometry(0.12, 0.5, 5)), '#33201B', 0.22, 0.25, 0.1));
    g.add(mesh(G('re', () => new THREE.SphereGeometry(0.06, 6, 5)), '#FFB04D', 0, 0.97, 0, 0.9, false));
  }
  return g;
}

function pawnObj(color: string, hair: string): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(G('pbody', () => new THREE.CylinderGeometry(0.14, 0.2, 0.42, 12)), color, 0, 0.21, 0));
  g.add(mesh(G('phead', () => new THREE.SphereGeometry(0.15, 12, 10)), '#F6D2B0', 0, 0.56, 0));
  g.add(mesh(G('phair', () => new THREE.SphereGeometry(0.157, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)), hair, 0, 0.58, 0));
  return g;
}
function elderObj(): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(G('eb', () => new THREE.ConeGeometry(0.24, 0.62, 10)), '#8C6B4F', 0, 0.31, 0));
  g.add(mesh(G('eh', () => new THREE.SphereGeometry(0.14, 12, 10)), '#EFC9A4', 0, 0.7, 0));
  g.add(mesh(G('ehr', () => new THREE.SphereGeometry(0.147, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)), '#F4F4F0', 0, 0.72, 0));
  g.add(mesh(G('es', () => new THREE.CylinderGeometry(0.015, 0.015, 0.66, 5)), '#6B4A2E', 0.22, 0.33, 0.05));
  return g;
}

const OFFSETS: [number, number][] = [[0, 0], [-0.2, 0.16], [0.2, 0.16], [0.16, -0.2]];
const HAIR = ['#2B1E16', '#5A3A22', '#3B2A20', '#1F1A18'];
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

interface Pawn { obj: THREE.Group; pos: number; layer: Layer; queue: Promise<void>; off: [number, number] }

export class Board {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private sun: THREE.DirectionalLight;
  private lava: THREE.PointLight;
  private groups: Record<Layer, THREE.Group>;
  private chunks: Record<Layer, Map<number, { g: THREE.Group; tiles: THREE.Mesh[] }>>;
  private spin: THREE.Object3D[] = [];
  private pawns: Pawn[] = [];
  private elder: THREE.Group;
  private arrow: THREE.Mesh;
  private embers: THREE.Points;
  private emberPos: Float32Array;
  private reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private camGoal = new THREE.Vector3();
  private tgtGoal = new THREE.Vector3();
  private tgt = new THREE.Vector3();
  private bg = new THREE.Color();
  private tt = 0;
  private lit = -1;
  /** 鏡頭在看誰（0＝你）；過場時拉遠看三層 */
  focus = 0;
  private overview = 0;   // >0：拉遠看三層的剩餘秒數
  private ovMid = 0;      // 拉遠時鏡頭看的高度（兩層中間）
  private viewLayer: Layer = 'earth';

  private tileAt: (layer: Layer, pos: number) => Tile;
  constructor(canvas: HTMLCanvasElement, tileAt: (layer: Layer, pos: number) => Tile, players: { color: string }[]) {
    this.tileAt = tileAt;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(46, 9 / 18, 0.1, 200);
    this.scene.background = new THREE.Color(LOOK.earth.bg);
    this.scene.fog = new THREE.Fog(LOOK.earth.bg, 16, 38);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 2.2));
    this.sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -8, right: 8, top: 12, bottom: -12, near: 1, far: 50 });
    this.scene.add(this.sun, this.sun.target);
    this.lava = new THREE.PointLight(0xff5a2a, 30, 22);
    this.scene.add(this.lava);

    this.groups = { heaven: new THREE.Group(), earth: new THREE.Group(), hell: new THREE.Group() };
    this.chunks = { heaven: new Map(), earth: new Map(), hell: new Map() };
    for (const l of LAYERS) { this.groups[l].position.y = LAYER_Y[l]; this.scene.add(this.groups[l]); }

    players.forEach((p, i) => {
      const obj = pawnObj(i === 0 ? '#FF5E5E' : p.color, HAIR[i % HAIR.length]!);
      this.scene.add(obj);
      this.pawns.push({ obj, pos: 0, layer: 'earth', queue: Promise.resolve(), off: OFFSETS[i % OFFSETS.length]! });
      obj.position.copy(this.at('earth', 0, OFFSETS[i % OFFSETS.length]));
    });
    this.elder = elderObj();
    this.scene.add(this.elder);
    this.arrow = mesh(new THREE.ConeGeometry(0.11, 0.24, 4), '#FFFFFF', 0, 0, 0, 0.9, false);
    this.arrow.rotation.x = Math.PI;
    this.scene.add(this.arrow);

    const N = 120;
    this.emberPos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { this.emberPos[i * 3] = (Math.random() - 0.5) * 12; this.emberPos[i * 3 + 1] = Math.random() * 7 - 5; this.emberPos[i * 3 + 2] = -Math.random() * 24 + 4; }
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(this.emberPos, 3));
    this.embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xffa040, size: 0.1 }));
    this.groups.hell.add(this.embers);

    this.ensureChunks();
    this.closeGoals();
    this.camera.position.copy(this.camGoal);
    this.tgt.copy(this.tgtGoal);
    this.setVisible();
  }

  /* ---------- 路段 ---------- */
  private at(layer: Layer, i: number, off: [number, number] = [0, 0]) {
    const p = pathXZ(i);
    return new THREE.Vector3(p.x + off[0], LAYER_Y[layer] + 0.16, p.z + off[1]);
  }
  private buildChunk(layer: Layer, k: number) {
    const L = LOOK[layer], g = new THREE.Group(), tiles: THREE.Mesh[] = [];
    g.add(mesh(G('base', () => new THREE.BoxGeometry(6.2, 0.7, 2)), L.side, 0, -0.35, -2 * k - 0.5));
    // 平台下面：人間、地獄是倒過來的岩錐，天堂是雲
    if (L.under === 'cloud') {
      for (let i = 0; i < 2; i++) g.add(mesh(G('uc', () => new THREE.SphereGeometry(1.2, 12, 9)), '#FFFFFF', (hash(k * 7 + i) - 0.5) * 4, -1.1 - hash(k * 3 + i) * 0.5, -2 * k - i, 0, false));
    } else if (k % 2 === 0) {
      const c = mesh(G('ucone', () => new THREE.ConeGeometry(2.4, 3.6, 7)), L.under, (hash(k) - 0.5) * 1.5, -2.2, -2 * k - 1, 0, false);
      c.rotation.x = Math.PI; g.add(c);
    }
    for (let xi = 0; xi < 6; xi++) {
      for (let r = 0; r < 2; r++) {
        const x = -2.5 + xi, z = -2 * k - r;
        let pathIdx = -1;
        for (let j = 0; j < SEG; j++) { const p = pathXZ(k * SEG + j); if (p.x === x && p.z === z) pathIdx = k * SEG + j; }
        if (pathIdx >= 0) {
          const t = this.tileAt(layer, pathIdx);
          const m = mesh(G('tile', () => new THREE.BoxGeometry(0.9, 0.16, 0.9)), TILE_COLOR[t] ?? '#999999', x, 0.08, z);
          m.userData = { pos: pathIdx, color: TILE_COLOR[t] ?? '#999999' };
          g.add(m); tiles.push(m);
          if (t === 'big') { const o = mesh(G('gem', () => new THREE.OctahedronGeometry(0.13)), '#FFD54A', x, 0.65, z, 0.9, false); g.add(o); this.spin.push(o); }
        } else {
          g.add(mesh(G('ground', () => new THREE.BoxGeometry(0.98, 0.1, 0.98)), L.top[(xi + r + k) % 2]!, x, 0.05, z, 0, false));
          const h = hash(k * 131 + xi * 17 + r * 7 + (layer === 'heaven' ? 1000 : layer === 'hell' ? 2000 : 0));
          if (layer === 'hell' && h > 0.55) { const c = mesh(G('crack', () => new THREE.BoxGeometry(0.55, 0.02, 0.07)), '#E8502A', x, 0.11, z, 0.9, false); c.rotation.y = h * 9; g.add(c); }
          if (h < 0.42 && (xi === 0 || xi === 5 || h < 0.2)) {
            const v = Math.floor(h * 40) % 4, d = deco(L.deco[h < 0.21 ? 0 : 1]!, v);
            d.position.set(x, 0.1, z); d.rotation.y = v * 1.3; g.add(d);
          }
        }
      }
    }
    this.groups[layer].add(g);
    this.chunks[layer].set(k, { g, tiles });
  }
  private ensureChunks() {
    const want = new Set<number>();
    const add = (pos: number) => { const k = Math.floor(pos / SEG); for (let i = k - 3; i <= k + 8; i++) if (i >= 0) want.add(i); };
    for (const p of this.pawns) add(p.pos);
    add(Math.max(0, Math.round(-this.tgt.z / 2) * SEG));
    for (const l of LAYERS) {
      for (const k of want) if (!this.chunks[l].has(k)) this.buildChunk(l, k);
      for (const [k, c] of this.chunks[l]) if (!want.has(k)) {
        this.groups[l].remove(c.g);
        c.g.traverse((o) => { const i = this.spin.indexOf(o); if (i >= 0) this.spin.splice(i, 1); });
        this.chunks[l].delete(k);
      }
    }
  }
  /** 你前面 1–6 格亮一點 */
  private lightAhead() {
    const me = this.pawns[0]!;
    const key = me.pos * 10 + LAYERS.indexOf(me.layer);
    if (key === this.lit) return;
    this.lit = key;
    for (const l of LAYERS) for (const c of this.chunks[l].values()) for (const m of c.tiles) {
      const d = (m.userData.pos as number) - me.pos, on = l === me.layer && d >= 1 && d <= 6;
      m.material = M(m.userData.color as string, on ? 0.28 : 0);
      m.position.y = on ? 0.12 : 0.08;
    }
  }

  /* ---------- 棋子 ---------- */
  pawnLayer(pid: number) { return this.pawns[pid]!.layer; }
  /** 一格一格跳到 toPos（排隊，前一個動畫做完才開始） */
  hop(pid: number, toPos: number) {
    const p = this.pawns[pid]!;
    p.queue = p.queue.then(async () => {
      while (p.pos < toPos) {
        const a = this.at(p.layer, p.pos, p.off), b = this.at(p.layer, p.pos + 1, p.off);
        await this.tween(this.reduce ? 1 : 200, (k) => { p.obj.position.lerpVectors(a, b, k); p.obj.position.y += Math.sin(k * Math.PI) * 0.35; });
        p.pos++;
        if (pid === 0) { this.ensureChunks(); this.lit = -1; }
      }
    });
    return p.queue;
  }
  /** 換層：棋子往上飛或往下掉；是你的話鏡頭拉遠看三層約 2 秒 */
  changeLayer(pid: number, to: Layer) {
    const p = this.pawns[pid]!;
    p.queue = p.queue.then(async () => {
      const up = LAYER_Y[to] > LAYER_Y[p.layer];
      const a = p.obj.position.clone(), b = this.at(to, p.pos, p.off);
      if (pid === this.focus) { this.overview = 2; this.ovMid = (LAYER_Y[p.layer] + LAYER_Y[to]) / 2; this.setVisible(); }
      await this.wait(pid === this.focus ? 350 : 0);
      await this.tween(this.reduce ? 1 : 1200, (k) => {
        const f = up ? 1 - Math.pow(1 - k, 3) : k * k;
        p.obj.position.lerpVectors(a, b, f);
        p.obj.rotation.y = up ? k * Math.PI * 2 : 0;
      });
      p.layer = to;
      p.obj.rotation.y = 0;
      if (pid === 0) this.lit = -1;
      this.setVisible();
    });
    return p.queue;
  }
  /** 開局或重來：直接放到位置 */
  place(pid: number, layer: Layer, pos: number) {
    const p = this.pawns[pid]!;
    p.layer = layer; p.pos = pos;
    p.obj.position.copy(this.at(layer, pos, p.off));
    this.setVisible();
  }
  /** 等這個棋子前面的動畫做完再做 fn（讓文字跟著棋子走到才出現） */
  after(pid: number, fn: () => void) {
    const p = this.pawns[pid]!;
    p.queue = p.queue.then(fn);
  }
  fade(pid: number) {
    const p = this.pawns[pid]!;
    p.queue = p.queue.then(() => this.tween(900, (k) => { p.obj.rotation.z = (k * Math.PI) / 2; p.obj.position.y -= 0.002; }));
  }
  /** 棋子頭上在畫面的位置（浮字用） */
  screenOf(pid: number | 'elder', w: number, h: number) {
    const obj = pid === 'elder' ? this.elder : this.pawns[pid]!.obj;
    const layer = pid === 'elder' ? this.pawns[0]!.layer : this.pawns[pid]!.layer;
    const v = obj.position.clone().add(new THREE.Vector3(0, pid === 'elder' ? 1.05 : 0.95, 0)).project(this.camera);
    const vis = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 && (this.overview > 0 || layer === this.viewLayer);
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, vis };
  }

  /* ---------- 鏡頭 ---------- */
  private closeGoals() {
    const p = this.pawns[this.focus]!;
    const y = LAYER_Y[p.layer], z = p.obj.position.z;
    this.tgtGoal.set(0, y, z - 1.8);
    this.camGoal.set(0, y + 11.4, z + 8.6);
  }
  private setVisible() {
    this.viewLayer = this.pawns[this.focus]!.layer;
    for (const l of LAYERS) this.groups[l].visible = this.overview > 0 || l === this.viewLayer;
    this.pawns.forEach((p) => { p.obj.visible = this.overview > 0 || p.layer === this.viewLayer; });
    this.elder.visible = this.overview > 0 || this.pawns[0]!.layer === this.viewLayer;
    const f = this.scene.fog as THREE.Fog;
    f.near = this.overview > 0 ? 40 : 16; f.far = this.overview > 0 ? 90 : 38;
  }
  lookAt(pid: number) { this.focus = pid; this.setVisible(); }

  resize(w: number, h: number) {
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private tweens: { t0: number; dur: number; fn: (k: number) => void; done: () => void }[] = [];
  private tween(dur: number, fn: (k: number) => void) {
    return new Promise<void>((done) => this.tweens.push({ t0: performance.now(), dur, fn, done }));
  }
  private wait(ms: number) { return this.tween(ms, () => {}); }

  frame(now: number, dt: number) {
    // 動畫
    for (const tw of [...this.tweens]) {
      const k = Math.min(1, (now - tw.t0) / Math.max(1, tw.dur));
      tw.fn(k);
      if (k >= 1) { this.tweens.splice(this.tweens.indexOf(tw), 1); tw.done(); }
    }
    if (this.overview > 0) {
      this.overview -= dt;
      if (this.overview <= 0) { this.overview = 0; this.setVisible(); }
    }
    // 鏡頭
    if (this.overview > 0.5) {
      const p = this.pawns[this.focus]!, z = p.obj.position.z;
      this.camGoal.set(15, this.ovMid + 6, z + 11); this.tgtGoal.set(0, this.ovMid, z - 2);
    } else this.closeGoals();
    const k = 1 - Math.pow(0.001, dt);   // 約 0.1 秒追上一成
    this.camera.position.lerp(this.camGoal, Math.min(1, k * 0.9));
    this.tgt.lerp(this.tgtGoal, Math.min(1, k * 0.9));
    this.camera.lookAt(this.tgt);
    this.ensureChunks();
    this.lightAhead();

    // 長者跟在你後面一格
    const me = this.pawns[0]!;
    const ep = this.at(me.layer, Math.max(0, me.pos - 1), [0.28, 0.2]);
    this.elder.position.lerp(ep, Math.min(1, dt * 3));

    // 背景顏色跟著鏡頭高度
    const y = this.tgt.y;
    const cE = new THREE.Color(LOOK.earth.bg);
    if (y >= 0) this.bg.copy(cE).lerp(new THREE.Color(LOOK.heaven.bg), Math.min(1, y / LAYER_Y.heaven));
    else this.bg.copy(cE).lerp(new THREE.Color(LOOK.hell.bg), Math.min(1, y / LAYER_Y.hell));
    (this.scene.background as THREE.Color).copy(this.bg);
    (this.scene.fog as THREE.Fog).color.copy(this.bg);
    this.sun.position.set(6, this.tgt.y + 12, this.tgt.z + 4);
    this.sun.target.position.set(0, this.tgt.y, this.tgt.z);
    this.lava.position.set(0, LAYER_Y.hell + 3, this.tgt.z);

    if (!this.reduce) {
      this.tt += dt;
      this.spin.forEach((o, i) => { o.rotation.y += dt * 2; o.position.y = 0.65 + Math.sin(this.tt * 2 + i) * 0.06; });
      for (let i = 0; i < this.emberPos.length / 3; i++) {
        this.emberPos[i * 3 + 1]! += dt * (0.7 + (i % 5) * 0.2);
        if (this.emberPos[i * 3 + 1]! > 2) { this.emberPos[i * 3 + 1] = -5; this.emberPos[i * 3 + 2] = this.tgt.z + 6 - Math.random() * 24; }
      }
      this.embers.geometry.attributes.position!.needsUpdate = true;
      this.lava.intensity = 30 + Math.sin(this.tt * 3) * 6;
    }
    this.arrow.visible = this.focus === 0 && me.obj.visible;
    this.arrow.position.set(me.obj.position.x, me.obj.position.y + 1.05 + (this.reduce ? 0 : Math.sin(this.tt * 4) * 0.06), me.obj.position.z);
    this.renderer.render(this.scene, this.camera);
  }
}
