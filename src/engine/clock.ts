// 時鐘：遊戲秒數 ↔ 年紀。等速＝每歲一樣長；漸快＝年輕時慢、老了快，總長一樣。
import type { Config } from './types.ts';

export interface Clock {
  /** 整局總秒數 */
  total: number;
  ageAt(t: number): number;
  timeAt(age: number): number;
  /** 這一歲有幾秒 */
  yearSeconds(age: number): number;
}

export function makeClock(cfg: Config['time'], speed: 'even' | 'accel'): Clock {
  const years = cfg.endAge - cfg.startAge;
  // 每一歲的秒數
  const per: number[] = [];
  for (let i = 0; i < years; i++) {
    if (speed === 'even') per.push(cfg.secondsPerYear);
    else per.push(cfg.accel.from + (cfg.accel.to - cfg.accel.from) * (i / Math.max(1, years - 1)));
  }
  // 漸快版縮放到跟等速同樣總長
  const evenTotal = cfg.secondsPerYear * years;
  const raw = per.reduce((a, b) => a + b, 0);
  for (let i = 0; i < years; i++) per[i] = per[i]! * (evenTotal / raw);
  const start: number[] = [0];
  for (let i = 0; i < years; i++) start.push(start[i]! + per[i]!);
  const total = start[years]!;

  return {
    total,
    ageAt(t) {
      if (t <= 0) return cfg.startAge;
      if (t >= total) return cfg.endAge;
      let i = 0;
      while (i < years - 1 && start[i + 1]! <= t) i++;
      return cfg.startAge + i + (t - start[i]!) / per[i]!;
    },
    timeAt(age) {
      const a = Math.min(Math.max(age, cfg.startAge), cfg.endAge) - cfg.startAge;
      const i = Math.min(years - 1, Math.floor(a));
      return start[i]! + (a - i) * per[i]!;
    },
    yearSeconds(age) {
      const i = Math.min(years - 1, Math.max(0, Math.floor(age - cfg.startAge)));
      return per[i]!;
    },
  };
}
