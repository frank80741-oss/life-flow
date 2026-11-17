// 分享卡：畫成一張圖，可以存檔或丟進手機的分享選單。
import type { EndingScene } from '../engine/index.ts';

export const TIMELINE_COLORS = { choice: '#6fb3d2', fate: '#e9b949', era: '#8a8299' } as const;
const FONT = '-apple-system, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else line += ch;
  }
  if (line) lines.push(line);
  return lines;
}

export function drawShareCard(e: EndingScene, siteLabel: string): HTMLCanvasElement {
  const W = 1080;
  const H = 1350;
  const P = 90;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  const bg = ctx.createLinearGradient(0, 0, W * 0.6, H);
  bg.addColorStop(0, '#2a2436');
  bg.addColorStop(1, '#14121a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'top';

  const text = (s: string, x: number, y: number, size: number, color: string, weight = 400, align: CanvasTextAlign = 'left') => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(s, x, y);
  };

  text('人 生 流', P, 90, 34, '#e9b949', 500);
  text(`${e.name} 活了一次`, P, 150, 44, '#a39db0');

  // 起點
  text(`${e.born} 年出生`, P, 290, 38, '#a39db0');
  ctx.font = `700 60px ${FONT}`;
  let y = 350;
  for (const l of wrap(ctx, e.homeShort, W - P * 2)) {
    text(l, P, y, 60, '#f3efe6', 700);
    y += 80;
  }
  text(`長大後成為${e.jobName}`, P, y + 6, 38, '#a39db0');

  // 時間軸
  const ty = 640;
  const gap = 8;
  const n = Math.max(e.timeline.length, 1);
  const bw = (W - P * 2 - gap * (n - 1)) / n;
  e.timeline.forEach((t, i) => {
    ctx.fillStyle = TIMELINE_COLORS[t.kind];
    ctx.beginPath();
    ctx.roundRect(P + i * (bw + gap), ty, bw, 16, 8);
    ctx.fill();
  });
  const legend: [string, string][] = [
    [TIMELINE_COLORS.choice, '我的選擇'],
    [TIMELINE_COLORS.fate, '命運'],
    [TIMELINE_COLORS.era, '時代'],
  ];
  let lx = P;
  for (const [color, label] of legend) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(lx + 10, ty + 62, 10, 0, Math.PI * 2);
    ctx.fill();
    text(label, lx + 32, ty + 46, 28, '#a39db0');
    lx += 32 + ctx.measureText(label).width + 44;
  }

  // 終點
  text(`${e.endAge} 歲`, W - P, 800, 38, '#a39db0', 400, 'right');
  ctx.font = `700 60px ${FONT}`;
  y = 860;
  for (const l of wrap(ctx, e.identity, W - P * 2)) {
    text(l, W - P, y, 60, '#e9b949', 700, 'right');
    y += 80;
  }

  ctx.fillStyle = '#ffffff22';
  ctx.fillRect(P, 1110, W - P * 2, 2);
  text('起點不能選。你會活成什麼樣？', P, 1150, 40, '#f3efe6', 500);
  text(siteLabel, P, 1220, 30, '#a39db0');
  return cv;
}

export const toBlob = (cv: HTMLCanvasElement) =>
  new Promise<Blob | null>((res) => cv.toBlob(res, 'image/png'));

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/** 先試手機原生分享（帶圖），不行就只分享文字，再不行就複製文字。 */
export async function shareLife(e: EndingScene, url: string, cv: HTMLCanvasElement): Promise<ShareResult> {
  const textWithUrl = `${e.shareText}\n${url}`;
  if (navigator.share) {
    try {
      const blob = await toBlob(cv);
      const file = blob && new File([blob], '人生流.png', { type: 'image/png' });
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: textWithUrl });
      } else {
        await navigator.share({ text: e.shareText, url });
      }
      return 'shared';
    } catch (err) {
      if ((err as Error).name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(textWithUrl);
    return 'copied';
  } catch {
    return 'failed';
  }
}
