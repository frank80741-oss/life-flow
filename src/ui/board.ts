// 3D 棋盤：三層浮空平台，每層一圈 24 格（12/03 Louis 定：改環狀，大家永遠在同一圈、看得到彼此）。
// 從 參考/人生流_三層3D_demo.html、人生流_主畫面模擬.html 搬過來，改成 TS 模組。
// 12/04 Louis：正方形一圈太無趣 → 每層一條自己的彎曲小路（人間蜿蜒、天堂像雲朵、地獄折來折去），有上坡下坡。
// 規則一樣是 24 格一圈；只改畫面上的樣子。
import * as THREE from 'three';
import type { Layer, Tile } from '../engine/index.ts';

export const LAYER_Y: Record<Layer, number> = { heaven: 8, earth: 0, hell: -8 };
const LAYERS: Layer[] = ['heaven', 'earth', 'hell'];
export const RING_N = 24;
const ISLAND_W = 6.4, ISLAND_D = 10.4;   // 平台大小（手機直式剛好塞得下）

/** 每層小路的控制點（x 左右、z 前後；z 大＝靠鏡頭）。起點在左下，往上走、繞右邊回來 */
const ROUTE: Record<Layer, { pts: [number, number][]; sharp?: boolean; hill: (t: number) => number }> = {
  earth: {
    pts: [[-1.9, 3.9], [-2.4, 2.2], [-1.3, 0.9], [-2.3, -0.6], [-2.2, -2.6], [-1.4, -4.1], [0.1, -3.4], [1.0, -4.3], [2.3, -3.4],
      [1.6, -1.7], [2.4, 0.0], [1.1, 1.2], [2.3, 2.6], [1.6, 4.0], [0.0, 3.2], [-0.8, 4.2]],
    hill: (t) => 0.55 * bump(t, 0.42, 0.08) + 0.3 * bump(t, 0.8, 0.05),   // 一座小橋、一個小坡
  },
  heaven: {
    pts: [[-1.6, 4.0], [-2.5, 2.5], [-1.5, 1.2], [-2.5, -0.2], [-2.0, -2.0], [-2.4, -3.7], [-0.9, -4.3], [0.4, -3.4], [1.9, -4.2],
      [2.5, -2.5], [1.4, -1.2], [2.4, 0.4], [2.2, 2.2], [2.5, 3.8], [0.8, 4.3], [0.0, 3.3]],
    hill: (t) => 0.22 * (1 + Math.sin(t * Math.PI * 2 * 4)) / 2,   // 雲上輕輕起伏
  },
  hell: {
    pts: [[-2.2, 4.0], [-1.3, 2.6], [-2.4, 1.0], [-1.2, -0.4], [-2.4, -1.8], [-1.5, -3.2], [-2.1, -4.4], [-0.4, -3.6], [0.8, -4.4],
      [2.3, -3.8], [1.4, -2.4], [2.4, -1.0], [1.2, 0.4], [2.4, 1.8], [1.4, 3.0], [2.1, 4.3], [0.4, 3.5]],
    sharp: true,
    hill: (t) => 0.6 * bump(t, 0.3, 0.05) + 0.45 * bump(t, 0.72, 0.05),   // 兩段陡坡
  },
};
function bump(t: number, c: number, w: number) { const d = Math.min(Math.abs(t - c), 1 - Math.abs(t - c)); return Math.exp(-(d * d) / (2 * w * w)); }

type Spot = { x: number; y: number; z: number; rot: number };
/** 把一條封閉曲線切成 n 個等距的點（含高度、方向） */
function sample(l: Layer, n: number): Spot[] {
  const r = ROUTE[l];
  const curve = new THREE.CatmullRomCurve3(r.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, r.sharp ? 'catmullrom' : 'centripetal', r.sharp ? 0.05 : 0.5);
  const pts = curve.getSpacedPoints(n);
  return pts.slice(0, n).map((p, i) => {
    const nx = pts[i + 1]!, pv = pts[(i + n - 1) % n]!;
    return { x: p.x, y: r.hill(i / n), z: p.z, rot: Math.atan2(nx.x - pv.x, nx.z - pv.z) };
  });
}
const PATH = {} as Record<Layer, Spot[]>;
for (const l of LAYERS) PATH[l] = sample(l, RING_N);
/** 路面：一條連續的帶子，讓人一眼看出路怎麼走 */
function roadGeo(l: Layer, width: number): THREE.BufferGeometry {
  const pts = sample(l, 24 * 12), pos: number[] = [], idx: number[] = [];
  pts.forEach((p, i) => {
    const nx = Math.cos(p.rot) * width / 2, nz = -Math.sin(p.rot) * width / 2;   // 垂直於前進方向
    pos.push(p.x - nx, p.y, p.z - nz, p.x + nx, p.y, p.z + nz);
    const a = i * 2, b = ((i + 1) % pts.length) * 2;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const ROAD: Record<Layer, [string, string]> = { earth: ['#E3CFA2', '#C9B07C'], heaven: ['#F7E3A6', '#D9B65A'], hell: ['#6A2E22', '#3A1A14'] };
/** 第 layer 層小路上第 i 格（中心在原點） */
export function spot(layer: Layer, i: number): Spot { return PATH[layer][((i % RING_N) + RING_N) % RING_N]!; }

export const TILE_COLOR: Partial<Record<Tile, string>> = {
  opp: '#4FB477', mkt: '#4A90D9', aware: '#9B7BD4', life: '#E57AA0', rest: '#F2C14E',
  adv: '#B0413E', storm: '#8FA6B2', big: '#FFC21A', exit: '#7FD9C4',
};
/** 格子上的圖示（牌背、說明也用同一組） */
export const TILE_ICON: Partial<Record<Tile, string>> = { opp: '💡', big: '💎', life: '🌱', rest: '☕', mkt: '📊', aware: '🪞', storm: '🌧️', adv: '⚡', radv: '⚡', hadv: '🔥', exit: '🚪' };
/* 12/08 基礎美術：格子上畫圖示、前面 1–6 格標步數（Louis：看不出顏色代表什麼，對下一步沒有期待） */
const texCache = new Map<string, THREE.Texture>();
function canvasTex(key: string, draw: (x: CanvasRenderingContext2D, n: number) => void, n = 128) {
  let tx = texCache.get(key);
  if (!tx) {
    const c = document.createElement('canvas'); c.width = c.height = n;
    draw(c.getContext('2d')!, n);
    tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
    texCache.set(key, tx);
  }
  return tx;
}
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const glyphMats = new Map<string, THREE.MeshBasicMaterial>();
function glyphMat(ch: string) {
  let m = glyphMats.get(ch);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, map: canvasTex(`g${ch}`, (x, n) => {
      x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = n * 0.05; x.shadowOffsetY = n * 0.03;
      x.font = `${n * 0.68}px ${EMOJI_FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, n / 2, n * 0.54);
    }) });
    glyphMats.set(ch, m);
  }
  return m;
}
function stepSprite(k: number) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true, map: canvasTex(`s${k}`, (x, n) => {
    x.fillStyle = '#FFFFFF'; x.beginPath(); x.arc(n / 2, n / 2, n * 0.44, 0, Math.PI * 2); x.fill();
    x.lineWidth = n * 0.07; x.strokeStyle = '#FF5E5E'; x.stroke();
    x.fillStyle = '#1E2A2D'; x.font = `800 ${n * 0.56}px system-ui,sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(k), n / 2, n * 0.54);
  }, 64) }));
  s.scale.setScalar(0.3); s.renderOrder = 10; s.visible = false;
  return s;
}
const LOOK: Record<Layer, { top: [string, string]; side: string; under: string; deco: [string, string]; bg: string }> = {
  heaven: { top: ['#FFFDF7', '#F4ECDB'], side: '#EFCB6B', under: 'cloud', deco: ['temple', 'cloud'], bg: '#FFEFC6' },
  earth: { top: ['#A3D592', '#93C984'], side: '#B98B5E', under: '#8E6A4A', deco: ['house', 'tree'], bg: '#BFE3F3' },
  hell: { top: ['#4D3631', '#402C27'], side: '#2E1F1B', under: '#1E1411', deco: ['ruin', 'spire'], bg: '#3A1512' },
};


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

/** 棋子（12/08 基礎美術）：Q 版小人——大頭、眼睛、腮紅、手腳；每個人髮型不一樣 */
function pawnObj(color: string, hair: string, style = 0): THREE.Group {
  const g = new THREE.Group(), skin = '#F6D2B0';
  for (const sx of [-1, 1]) {
    g.add(mesh(G('pfoot', () => new THREE.SphereGeometry(0.055, 8, 6)), '#3B3340', sx * 0.07, 0.04, 0.02));
    g.add(mesh(G('parm', () => new THREE.SphereGeometry(0.052, 8, 6)), skin, sx * 0.17, 0.2, 0.02));
    g.add(mesh(G('peye', () => new THREE.SphereGeometry(0.024, 8, 6)), '#1E1A1C', sx * 0.06, 0.5, 0.158, 0, false));
    g.add(mesh(G('pcheek', () => new THREE.SphereGeometry(0.026, 8, 6)), '#F4A3A3', sx * 0.105, 0.455, 0.138, 0, false));
  }
  g.add(mesh(G('pbody2', () => new THREE.CylinderGeometry(0.11, 0.17, 0.3, 12)), color, 0, 0.2, 0));
  g.add(mesh(G('phead2', () => new THREE.SphereGeometry(0.175, 14, 12)), skin, 0, 0.5, 0));
  const cap = mesh(G('phair2', () => new THREE.SphereGeometry(0.183, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)), hair, 0, 0.51, -0.012);
  cap.rotation.x = -0.32; g.add(cap);
  if (style === 1) g.add(mesh(G('pbun', () => new THREE.SphereGeometry(0.075, 10, 8)), hair, 0, 0.7, -0.08));
  if (style === 2) { const t = mesh(G('ptail', () => new THREE.ConeGeometry(0.06, 0.2, 8)), hair, 0, 0.47, -0.19); t.rotation.x = 2.6; g.add(t); }
  if (style === 3) { const b = mesh(G('pbrim', () => new THREE.CylinderGeometry(0.2, 0.2, 0.025, 14)), color, 0, 0.64, 0.03); b.rotation.x = 0.18; g.add(b); g.add(mesh(G('ptop', () => new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)), color, 0, 0.62, 0)); }
  return g;
}
/** 長者：不站在路上，是一個半透明的巨大身影，藏在世界旁邊、從高處看著所有人（Louis 12/03）。
 *  原點在頭頂；身體往下延伸、淡出在平台下面。說話時亮起來。 */
const ELDER_MATS: THREE.MeshBasicMaterial[] = [];
function ghost(color: string, op: number) {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, fog: false });
  m.userData = { base: op };
  ELDER_MATS.push(m);
  return m;
}
function elderObj(): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.renderOrder = -1; g.add(o); return o; };
  const robe = ghost('#FFF3D6', 0.2), hood = ghost('#FFE9B8', 0.32), dark = ghost('#2A2433', 0.24), eye = ghost('#FFE28A', 0.7), halo = ghost('#FFD66B', 0.3);
  add(new THREE.CylinderGeometry(1.1, 2.1, 3.4, 18, 1, true), robe, 0, -2.8, 0);                 // 長袍（只到腰，下面隱沒在空中）
  const hd = add(new THREE.SphereGeometry(1.25, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), hood, 0, -1.2, 0);   // 兜帽
  hd.scale.set(1, 1.25, 1);
  add(new THREE.SphereGeometry(0.85, 16, 12), dark, 0, -1.55, 0.42);                            // 兜帽裡的暗處
  add(new THREE.SphereGeometry(0.09, 8, 6), eye, -0.28, -1.45, 1.2);
  add(new THREE.SphereGeometry(0.09, 8, 6), eye, 0.28, -1.45, 1.2);
  const ring = add(new THREE.TorusGeometry(1.9, 0.05, 8, 48), halo, 0, -1.3, -0.6);             // 背後的光圈
  ring.rotation.x = 0.1;
  add(new THREE.CylinderGeometry(0.06, 0.06, 4, 6), hood, 2.3, -3, 0.8);                       // 手杖
  add(new THREE.SphereGeometry(0.32, 12, 10), eye, 2.3, -0.9, 0.8);
  return g;
}


const OFFSETS: [number, number][] = [[0, 0], [-0.22, 0.18], [0.22, 0.18], [0.18, -0.22]];
const HAIR = ['#2B1E16', '#5A3A22', '#3B2A20', '#1F1A18'];

/** 別層的人：在你這一圈上留一個半透明的影子，知道他在哪 */
function ghostPawn(color: string): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.38, depthWrite: false });
  const body = new THREE.Mesh(G('pbody', () => new THREE.CylinderGeometry(0.14, 0.2, 0.42, 12)), m); body.position.y = 0.21;
  const head = new THREE.Mesh(G('phead', () => new THREE.SphereGeometry(0.15, 12, 10)), m); head.position.y = 0.56;
  g.add(body, head);
  g.visible = false;
  return g;
}

interface Pawn { obj: THREE.Group; ghost: THREE.Group; pos: number; goal: number; layer: Layer; queue: Promise<void>; busy: number; off: [number, number] }

export class Board {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private sun: THREE.DirectionalLight;
  private lava: THREE.PointLight;
  private groups: Record<Layer, THREE.Group>;
  private tiles: Record<Layer, THREE.Mesh[]> = { heaven: [], earth: [], hell: [] };
  private spin: THREE.Object3D[] = [];
  private pawns: Pawn[] = [];
  private elder: THREE.Group;
  private elderPos = new THREE.Vector3();
  private elderGlow = 0;
  private elderLitUntil = 0;
  /** 長者相對圈中心的位置：縮在平台遠端的右上角，不擋路（12/04 Louis） */
  elderOffset = new THREE.Vector3(3.0, 1.05, -5.4);
  /** 鏡頭相對圈中心的位置（手機直式要看到整圈） */
  camOffset = new THREE.Vector3(0, 16, 11.5);
  tgtOffset = new THREE.Vector3(0, 0, 0.8);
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
  private steps: THREE.Sprite[] = [];
  /** 鏡頭在看誰那一層（0＝你）；換層過場時拉遠看兩層 */
  focus = 0;
  private overview = 0;   // >0：拉遠看兩層的剩餘秒數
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
    this.scene.fog = new THREE.Fog(LOOK.earth.bg, 22, 46);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 2.2));
    this.sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -7, right: 7, top: 8, bottom: -8, near: 1, far: 50 });
    this.scene.add(this.sun, this.sun.target);
    this.lava = new THREE.PointLight(0xff5a2a, 30, 22);
    this.scene.add(this.lava);

    this.groups = { heaven: new THREE.Group(), earth: new THREE.Group(), hell: new THREE.Group() };
    for (const l of LAYERS) { this.groups[l].position.y = LAYER_Y[l]; this.scene.add(this.groups[l]); this.buildLayer(l); }

    players.forEach((p, i) => {
      const color = i === 0 ? '#FF5E5E' : p.color;
      const obj = pawnObj(color, HAIR[i % HAIR.length]!, i % 4);
      obj.scale.setScalar(1.3);   // 12/08：Q 版小人放大一點，看得到臉
      const ghost = ghostPawn(color);
      this.scene.add(obj, ghost);
      const off = OFFSETS[i % OFFSETS.length]!;
      this.pawns.push({ obj, ghost, pos: 0, goal: 0, layer: 'earth', queue: Promise.resolve(), busy: 0, off });
      obj.position.copy(this.at('earth', 0, off));
    });
    for (let k = 1; k <= 6; k++) { const sp = stepSprite(k); this.steps.push(sp); this.scene.add(sp); }
    this.elder = elderObj();
    this.elder.scale.setScalar(0.5);
    this.scene.add(this.elder);
    this.arrow = mesh(new THREE.ConeGeometry(0.11, 0.24, 4), '#FFFFFF', 0, 0, 0, 0.9, false);
    this.arrow.rotation.x = Math.PI;
    this.scene.add(this.arrow);

    const N = 120;
    this.emberPos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { this.emberPos[i * 3] = (Math.random() - 0.5) * 10; this.emberPos[i * 3 + 1] = Math.random() * 7 - 5; this.emberPos[i * 3 + 2] = (Math.random() - 0.5) * 12; }
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(this.emberPos, 3));
    this.embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xffa040, size: 0.1 }));
    this.groups.hell.add(this.embers);

    this.closeGoals();
    this.camera.position.copy(this.camGoal);
    this.tgt.copy(this.tgtGoal);
    this.setVisible();
  }

  /* ---------- 一層一圈 ---------- */
  private at(layer: Layer, i: number, off: [number, number] = [0, 0]) {
    const p = spot(layer, i);
    return new THREE.Vector3(p.x + off[0], LAYER_Y[layer] + 0.27 + p.y, p.z + off[1]);
  }
  private buildLayer(layer: Layer) {
    const L = LOOK[layer], g = this.groups[layer];
    // 平台：圓角的浮空島
    const shape = new THREE.Shape(), w = ISLAND_W / 2, d = ISLAND_D / 2, r = 1.1;
    shape.moveTo(-w + r, -d); shape.lineTo(w - r, -d); shape.quadraticCurveTo(w, -d, w, -d + r); shape.lineTo(w, d - r); shape.quadraticCurveTo(w, d, w - r, d);
    shape.lineTo(-w + r, d); shape.quadraticCurveTo(-w, d, -w, d - r); shape.lineTo(-w, -d + r); shape.quadraticCurveTo(-w, -d, -w + r, -d);
    const slab = (depth: number, inset: number) => { const gg = new THREE.ExtrudeGeometry(inset ? new THREE.Shape(shape.getPoints(8).map((p) => p.clone().multiplyScalar(1 - inset))) : shape, { depth, bevelEnabled: false, curveSegments: 8 }); gg.rotateX(Math.PI / 2); return gg; };
    g.add(mesh(slab(0.8, 0), L.side, 0, 0.1, 0));
    g.add(mesh(slab(0.02, 0.012), L.top[0], 0, 0.115, 0, 0, false));
    // 平台下面：人間、地獄是倒過來的岩錐，天堂是雲
    if (L.under === 'cloud') {
      for (let i = 0; i < 7; i++) g.add(mesh(G('uc', () => new THREE.SphereGeometry(1.3, 12, 9)), '#FFFFFF', (hash(i * 7) - 0.5) * 5, -1.1 - hash(i * 3) * 0.6, (i / 6 - 0.5) * 9, 0, false));
    } else {
      const c = mesh(new THREE.ConeGeometry(3.6, 5.5, 8), L.under, 0, -3.1, 0, 0, false);
      c.rotation.x = Math.PI; g.add(c);
    }
    // 路面（邊一圈深色、中間淺色）
    const edge = new THREE.Mesh(roadGeo(layer, 1.18), new THREE.MeshStandardMaterial({ color: ROAD[layer][1], flatShading: true, roughness: 0.9, side: THREE.DoubleSide }));
    edge.position.y = 0.13; edge.receiveShadow = true; g.add(edge);
    const road = new THREE.Mesh(roadGeo(layer, 0.98), new THREE.MeshStandardMaterial({ color: ROAD[layer][0], flatShading: true, roughness: 0.9, side: THREE.DoubleSide }));
    road.position.y = 0.145; road.receiveShadow = true; g.add(road);
    // 小路 24 格：順著路轉方向；墊高的格子下面有柱子
    for (let i = 0; i < RING_N; i++) {
      const t = this.tileAt(layer, i), p = spot(layer, i), color = TILE_COLOR[t] ?? '#999999';
      const m = mesh(G('tile', () => new THREE.BoxGeometry(0.8, 0.14, 0.8)), color, p.x, 0.2 + p.y, p.z);
      m.rotation.y = p.rot;
      m.userData = { pos: i, color, y: 0.2 + p.y };
      g.add(m); this.tiles[layer].push(m);
      const ic = TILE_ICON[t];
      if (ic) {
        const gl = new THREE.Mesh(G('glyph', () => new THREE.PlaneGeometry(0.7, 0.7)), glyphMat(ic));
        gl.position.y = 0.073; gl.rotation.set(-Math.PI / 2, -p.rot, 0, 'YXZ');   // 圖示不跟著格子轉，永遠正對鏡頭
        m.add(gl);
      }
      if (p.y > 0.06) { const c = mesh(G('post', () => new THREE.BoxGeometry(0.6, 1, 0.6)), L.side, p.x, (0.13 + p.y) / 2, p.z); c.scale.y = p.y + 0.13; c.rotation.y = p.rot; g.add(c); }
      if (t === 'big') { const o = mesh(G('gem', () => new THREE.OctahedronGeometry(0.13)), '#FFD54A', p.x, 0.7 + p.y, p.z, 0.9, false); o.userData = { y: 0.7 + p.y }; g.add(o); this.spin.push(o); }
    }
    // 路以外的空地：房子和樹／神殿和雲／廢墟和尖塔（離路太近的不放）
    const near = (x: number, z: number, lim: number) => PATH[layer].some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < lim * lim);
    for (let x = -2.6; x <= 2.61; x += 0.75) for (let z = -4.6; z <= 4.61; z += 0.75) {
      const h = hash(Math.round(x * 100) * 131 + Math.round(z * 100) * 17 + (layer === 'heaven' ? 1000 : layer === 'hell' ? 2000 : 0));
      const jx = x + (h - 0.5) * 0.3, jz = z + (hash(Math.round(z * 100) + 7) - 0.5) * 0.3;
      if (near(jx, jz, 0.95)) continue;
      if (layer === 'hell' && h > 0.6) { const c = mesh(G('crack', () => new THREE.BoxGeometry(0.55, 0.02, 0.07)), '#E8502A', jx, 0.12, jz, 0.9, false); c.rotation.y = h * 9; g.add(c); }
      if (h < 0.42) {
        const v = Math.floor(h * 40) % 4, dd = deco(L.deco[h < 0.2 ? 0 : 1]!, v);
        dd.position.set(jx, 0.11, jz); dd.rotation.y = v * 1.3; dd.scale.setScalar(0.85); g.add(dd);
      }
    }
  }
  /** 你前面 1–6 格亮一點 */
  private lightAhead() {
    const me = this.pawns[0]!;
    const key = me.pos * 10 + LAYERS.indexOf(me.layer);
    if (key === this.lit) return;
    this.lit = key;
    for (const l of LAYERS) for (const m of this.tiles[l]) {
      const d = (((m.userData.pos as number) - me.pos) % RING_N + RING_N) % RING_N, on = l === me.layer && d >= 1 && d <= 6;
      m.material = M(m.userData.color as string, on ? 0.28 : 0);
      m.position.y = (m.userData.y as number) + (on ? 0.04 : 0);
      if (on) { const sp = this.steps[d - 1]!; sp.position.set(m.position.x + 0.3, LAYER_Y[l] + m.position.y + 0.3, m.position.z + 0.28); sp.visible = true; }
    }
  }

  /* ---------- 棋子 ---------- */
  /** 動畫排隊；busy 記還有幾段沒做完（輪流走要等畫面演完才換下一位） */
  private enq(p: Pawn, fn: () => unknown) {
    p.busy++;
    p.queue = p.queue.then(fn).then(() => { p.busy--; }, () => { p.busy--; });
    return p.queue;
  }
  /** 所有棋子的動畫都演完了 */
  idle() { return this.pawns.every((p) => p.busy === 0); }
  pawnLayer(pid: number) { return this.pawns[pid]!.layer; }
  /** 一格一格跳到 toPos（排隊，前一個動畫做完才開始） */
  hop(pid: number, toPos: number) {
    const p = this.pawns[pid]!;
    p.goal = Math.max(p.goal, toPos);
    this.enq(p, async () => {
      if (p.goal - p.pos > 10 && p.pos < toPos) {   // 動畫落後太多（快轉時）：直接放到這一步的終點
        p.pos = toPos; p.obj.position.copy(this.at(p.layer, p.pos, p.off));
        if (pid === 0) this.lit = -1;
      }
      while (p.pos < toPos) {
        const a = this.at(p.layer, p.pos, p.off), b = this.at(p.layer, p.pos + 1, p.off);
        await this.tween(this.reduce ? 1 : 200, (k) => { p.obj.position.lerpVectors(a, b, k); p.obj.position.y += Math.sin(k * Math.PI) * 0.35; });
        p.pos++;
        if (pid === 0) this.lit = -1;
      }
    });
    return p.queue;
  }
  /** 換層：棋子往上飛或往下掉；是你的話鏡頭拉遠看兩層約 2 秒 */
  changeLayer(pid: number, to: Layer) {
    const p = this.pawns[pid]!;
    this.enq(p, async () => {
      const up = LAYER_Y[to] > LAYER_Y[p.layer];
      const a = p.obj.position.clone(), b = this.at(to, p.pos, p.off);
      if (pid === this.focus) { this.overview = 2; this.ovMid = (LAYER_Y[p.layer] + LAYER_Y[to]) / 2; this.setVisible(); }
      await this.wait(pid === this.focus ? 350 : 0);
      await this.tween(this.reduce || p.goal - p.pos > 10 ? 1 : 1200, (k) => {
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
  /** 這個棋子的動畫先停一下（等骰子轉完） */
  delay(pid: number, ms: number) {
    const p = this.pawns[pid]!;
    this.enq(p, () => (p.goal - p.pos > 10 ? undefined : this.wait(ms)));
  }
  /** 等這個棋子前面的動畫做完再做 fn（讓文字跟著棋子走到才出現） */
  after(pid: number, fn: () => void) {
    const p = this.pawns[pid]!;
    this.enq(p, fn);
  }
  fade(pid: number) {
    const p = this.pawns[pid]!;
    this.enq(p, () => this.tween(900, (k) => { p.obj.rotation.z = (k * Math.PI) / 2; p.obj.position.y -= 0.002; }));
  }
  /** 棋子頭上在畫面的位置（浮字、名牌用）。別層的人回傳他影子的位置，other＝他在哪一層 */
  screenOf(pid: number | 'elder', w: number, h: number): { x: number; y: number; vis: boolean; other?: Layer } {
    let pos: THREE.Vector3, other: Layer | undefined, ok: boolean;
    if (pid === 'elder') { pos = this.elder.position.clone().add(new THREE.Vector3(-0.9, 0.2, 0)); ok = true; }
    else {
      const p = this.pawns[pid]!;
      if (this.overview > 0 || p.layer === this.viewLayer) { pos = p.obj.position.clone().add(new THREE.Vector3(0, 0.95, 0)); ok = true; }
      else { pos = p.ghost.position.clone().add(new THREE.Vector3(0, 0.95, 0)); ok = p.ghost.visible; other = p.layer; }
    }
    const v = pos.project(this.camera);
    const vis = ok && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, vis, other };
  }

  /* ---------- 鏡頭 ---------- */
  private closeGoals() {
    const y = LAYER_Y[this.pawns[this.focus]!.layer];
    this.tgtGoal.set(this.tgtOffset.x, y + this.tgtOffset.y, this.tgtOffset.z);
    this.camGoal.set(this.camOffset.x, y + this.camOffset.y, this.camOffset.z);
  }
  private setVisible() {
    this.viewLayer = this.pawns[this.focus]!.layer;
    for (const l of LAYERS) this.groups[l].visible = this.overview > 0 || l === this.viewLayer;
    this.pawns.forEach((p) => {
      p.obj.visible = this.overview > 0 || p.layer === this.viewLayer;
      p.ghost.visible = this.overview <= 0 && p.layer !== this.viewLayer;
    });
    this.elder.visible = true;   // 長者在每一層都看得到
    const f = this.scene.fog as THREE.Fog;
    f.near = this.overview > 0 ? 40 : 22; f.far = this.overview > 0 ? 90 : 46;
  }
  lookAt(pid: number) { this.focus = pid; this.setVisible(); }
  /** 長者說話：身影亮起來 ms 毫秒 */
  elderSpeak(ms: number) { this.elderLitUntil = performance.now() + ms; }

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
    if (this.overview > 0.5) { this.camGoal.set(15, this.ovMid + 6, 9); this.tgtGoal.set(0, this.ovMid, 0); }
    else this.closeGoals();
    const k = 1 - Math.pow(0.001, dt);   // 約 0.1 秒追上一成
    this.camera.position.lerp(this.camGoal, Math.min(1, k * 0.9));
    this.tgt.lerp(this.tgtGoal, Math.min(1, k * 0.9));
    this.camera.lookAt(this.tgt);
    this.lightAhead();
    if (!this.reduce) this.tt += dt;

    // 別層的人：影子放在你這一圈上同一格，輕輕上下飄
    this.pawns.forEach((p, i) => {
      if (!p.ghost.visible) return;
      const g = this.at(this.viewLayer, p.pos, p.off);
      g.y += 0.05 + Math.sin(this.tt * 2 + i) * 0.06;
      p.ghost.position.copy(g);
    });

    // 長者：待在平台遠端的角落看著大家；說話時變亮
    const bob = this.reduce ? 0 : Math.sin(this.tt * 0.5) * 0.35;
    const eo = this.elderOffset;
    this.elderPos.set(eo.x, this.tgt.y + eo.y + bob, eo.z);
    this.elder.position.lerp(this.elderPos, Math.min(1, dt * 2));
    this.elder.lookAt(this.camera.position.x, this.elder.position.y, this.camera.position.z);
    const lit = now < this.elderLitUntil ? 1 : 0;
    this.elderGlow += (lit - this.elderGlow) * Math.min(1, dt * 2.5);
    for (const m of ELDER_MATS) m.opacity = Math.min(0.95, (m.userData.base as number) * (1 + this.elderGlow * 1.3));

    // 背景顏色跟著鏡頭高度
    const y = this.tgt.y;
    const cE = new THREE.Color(LOOK.earth.bg);
    if (y >= 0) this.bg.copy(cE).lerp(new THREE.Color(LOOK.heaven.bg), Math.min(1, y / LAYER_Y.heaven));
    else this.bg.copy(cE).lerp(new THREE.Color(LOOK.hell.bg), Math.min(1, y / LAYER_Y.hell));
    (this.scene.background as THREE.Color).copy(this.bg);
    (this.scene.fog as THREE.Fog).color.copy(this.bg);
    this.sun.position.set(5, this.tgt.y + 12, 6);
    this.sun.target.position.set(0, this.tgt.y, 0);
    this.lava.position.set(0, LAYER_Y.hell + 3, 0);

    if (!this.reduce) {
      this.spin.forEach((o, i) => { o.rotation.y += dt * 2; o.position.y = (o.userData.y as number) + Math.sin(this.tt * 2 + i) * 0.06; });
      for (let i = 0; i < this.emberPos.length / 3; i++) {
        this.emberPos[i * 3 + 1]! += dt * (0.7 + (i % 5) * 0.2);
        if (this.emberPos[i * 3 + 1]! > 2) { this.emberPos[i * 3 + 1] = -5; this.emberPos[i * 3 + 2] = (Math.random() - 0.5) * 12; }
      }
      this.embers.geometry.attributes.position!.needsUpdate = true;
      this.lava.intensity = 30 + Math.sin(this.tt * 3) * 6;
    }
    const me = this.pawns[0]!;
    this.arrow.visible = me.obj.visible;
    this.arrow.position.set(me.obj.position.x, me.obj.position.y + 1.05 + (this.reduce ? 0 : Math.sin(this.tt * 4) * 0.06), me.obj.position.z);
    this.renderer.render(this.scene, this.camera);
  }
}
