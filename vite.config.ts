import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import { parse } from 'yaml';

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

export default defineConfig({
  base: './', // 相對路徑：放在任何靜態網站的子目錄都能跑
  plugins: [yamlPlugin()],
  server: { host: true },
  build: { outDir: 'dist', target: 'es2020' },
});
