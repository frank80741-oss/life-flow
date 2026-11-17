// 從 content/ 讀出所有 YAML 資料檔並編譯（給終端機腳本和測試用）。
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse } from 'yaml';
import { compileContent, ContentError, mergeRaw } from '../../src/engine/index.ts';
import type { Content } from '../../src/engine/index.ts';

export const CONTENT_DIR = join(import.meta.dirname, '../../content');

export function loadContent(dir = CONTENT_DIR): Content {
  const files = (readdirSync(dir, { recursive: true }) as string[])
    .filter((f) => /\.ya?ml$/.test(f))
    .sort();
  const problems: string[] = [];
  const parts = files.flatMap((f) => {
    const file = relative(join(dir, '..'), join(dir, f));
    try {
      return [{ file, data: parse(readFileSync(join(dir, f), 'utf8')) }];
    } catch (e) {
      problems.push(`${file}：YAML 格式有問題（多半是縮排或冒號）：${(e as Error).message.split('\n')[0]}`);
      return [];
    }
  });
  if (problems.length) throw new ContentError(problems);
  return compileContent(mergeRaw(parts));
}
