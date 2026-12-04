import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import { parse } from 'yaml';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

/** 讓畫面可以直接 import content/ 裡的 YAML 資料檔。 */
function yamlPlugin(): Plugin {
  return {
    name: 'yaml',
    transform(code, id) {
      if (!/\.ya?ml$/.test(id)) return null;
      return { code: `export default ${JSON.stringify(parse(code) ?? null)};`, map: null };
    },
  };
}

/** 財富流原卡：只有開發伺服器（npm run dev）給得出來，打包（build）完全不經過這裡，原卡不會上線。
 *  檔案在 參考/原卡測試/cards.json（不進 repo）。 */
function origCardsPlugin(): Plugin {
  const file = join(import.meta.dirname, '參考', '原卡測試', 'cards.json');
  return {
    name: 'orig-cards',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__orig-cards.json', (_req, res) => {
        if (!existsSync(file)) { res.statusCode = 404; res.end('[]'); return; }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(readFileSync(file));
      });
    },
  };
}

export default defineConfig({
  base: './', // 相對路徑：放在任何靜態網站的子目錄都能跑
  plugins: [yamlPlugin(), origCardsPlugin()],
  server: { host: true },
  build: { outDir: 'dist', target: 'es2020' },
});
