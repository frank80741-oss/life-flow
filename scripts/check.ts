// 檢查資料檔：npm run check
import { ContentError } from '../src/engine/index.ts';
import { loadContent } from './lib/loadContent.ts';

try {
  const c = loadContent();
  const slots = c.timeline.filter((b) => b.kind === 'slot').length;
  console.log('✓ 內容檔沒有問題');
  console.log(
    `  選擇卡 ${c.cards.length} 張／槽位 ${slots} 個／命運 ${c.fates.length} 則` +
      `（運氣 ${c.fates.filter((f) => f.kind === 'luck').length}、因果 ${c.fates.filter((f) => f.kind === 'causal').length}）` +
      `／時代 ${c.eras.length} 則／片段 ${c.moments.length} 則／過場小句 ${c.snippets.length} 句`,
  );
} catch (e) {
  if (!(e instanceof ContentError)) throw e;
  console.error(`✗ ${e.message}`);
  process.exit(1);
}
