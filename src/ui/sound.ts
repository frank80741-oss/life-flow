// 每 5 年的鐘聲：用 WebAudio 合成，不用音檔。靜音狀態存在 localStorage。
let ctx: AudioContext | undefined;
let muted = localStorage.getItem('lf-muted') === '1';

export function isMuted() { return muted; }
export function setMuted(v: boolean) { muted = v; localStorage.setItem('lf-muted', v ? '1' : '0'); }
/** 第一次點畫面時叫一次（瀏覽器規定要使用者互動後才能出聲） */
export function unlockAudio() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
}

/** 敲鐘：基音＋幾個不和諧泛音，慢慢消失 */
export function bell(times = 2) {
  if (muted || !ctx) return;
  const c = ctx;
  for (let n = 0; n < times; n++) {
    const t0 = c.currentTime + n * 1.1;
    for (const [mul, gain, decay] of [[1, 0.32, 3.2], [2.0, 0.12, 2.2], [2.76, 0.08, 1.6], [5.4, 0.04, 0.9]] as const) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine';
      o.frequency.value = 392 * mul;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
      o.connect(g).connect(c.destination);
      o.start(t0); o.stop(t0 + decay + 0.05);
    }
  }
}

/** 擲骰的小聲音 */
export function tick() {
  if (muted || !ctx) return;
  const c = ctx, t0 = c.currentTime;
  const o = c.createOscillator(), g = c.createGain();
  o.type = 'triangle'; o.frequency.value = 660;
  g.gain.setValueAtTime(0.08, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
  o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + 0.15);
}
