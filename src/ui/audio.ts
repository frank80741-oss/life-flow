// 聲音：全部用 Web Audio 合成，不需要音檔。
let ac: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let pad: { o: OscillatorNode; g: GainNode }[] = [];
let padKey = '';
const VOLUME = 0.7;

export function init(startMuted: boolean): boolean {
  if (ac) {
    void ac.resume();
    return true;
  }
  try {
    const Ctor = window.AudioContext ?? (window as any).webkitAudioContext;
    ac = new Ctor() as AudioContext;
    master = ac.createGain();
    muted = startMuted;
    master.gain.value = muted ? 0 : VOLUME;
    master.connect(ac.destination);
    void ac.resume();
    return true;
  } catch {
    ac = null;
    return false;
  }
}

export function toggleMute(): boolean {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : VOLUME;
  return muted;
}

function tone(f: number, dur: number, type: OscillatorType = 'sine', vol = 0.15, when = 0) {
  if (!ac || !master) return;
  try {
    const t = ac.currentTime + when;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + dur + 0.05);
  } catch {
    /* 聲音失敗不影響遊戲 */
  }
}

export const sfx = {
  tick: (loud: boolean) => tone(loud ? 1500 : 1900, 0.03, 'square', loud ? 0.05 : 0.025),
  click: () => tone(660, 0.15, 'sine', 0.08),
  fate: () => {
    tone(55, 2.2, 'sine', 0.5);
    tone(82.4, 1.8, 'triangle', 0.18);
    tone(110, 1.2, 'sine', 0.08, 0.1);
  },
  chime: () => {
    tone(880, 1, 'sine', 0.07);
    tone(1318, 1, 'sine', 0.045, 0.09);
  },
  page: () => {
    tone(523, 1.4, 'sine', 0.07);
    tone(784, 1.4, 'sine', 0.05, 0.18);
  },
  lock: () => {
    tone(196, 0.35, 'triangle', 0.12);
    tone(185, 0.5, 'triangle', 0.1, 0.12);
  },
  moment: () => {
    tone(392, 1.6, 'sine', 0.06);
    tone(494, 1.6, 'sine', 0.05, 0.25);
    tone(587, 1.8, 'sine', 0.045, 0.5);
  },
  hesitate: () => {
    tone(220, 1.4, 'sine', 0.12);
    tone(207.7, 1.6, 'sine', 0.1, 0.2);
  },
};

/** 人生階段的環境和弦，換階段時慢慢交疊。 */
export function setPad(key: string, chord: number[] | undefined) {
  if (!ac || !master || padKey === key) return;
  padKey = key;
  const now = ac.currentTime;
  for (const { o, g } of pad) {
    try {
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.linearRampToValueAtTime(0, now + 2.5);
      o.stop(now + 2.6);
    } catch {
      /* 已經停了 */
    }
  }
  pad = (chord ?? []).map((f, i) => {
    const o = ac!.createOscillator();
    const g = ac!.createGain();
    o.type = 'sine';
    o.frequency.value = f / 2;
    o.detune.value = (i - 1) * 4;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.022, now + 3);
    o.connect(g);
    g.connect(master!);
    o.start(now);
    return { o, g };
  });
}
