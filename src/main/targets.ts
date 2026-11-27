import fs from 'node:fs';
import path from 'node:path';
import { TARGET_SKIP as SKIP } from '../shared/skips';

export interface Target { name: string; sources: string[] }

const BUILD_FILE = /^(CMakeLists\.txt|meson\.build)$/;
const byName = (a: fs.Dirent, b: fs.Dirent) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

export async function buildTargets(root: string): Promise<Target[]> {
  const out: Target[] = [];
  let level = [root];
  for (let depth = 0; level.length && depth < 8; depth++) {
    const lists = await Promise.all(level.map((dir) => fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [] as fs.Dirent[])));
    const next: string[] = [];
    for (let i = 0; i < level.length; i++) {
      const dir = level[i];
      for (const e of lists[i].sort(byName)) {
        if (e.isDirectory()) { if (!SKIP.test(e.name)) next.push(path.join(dir, e.name)); continue; }
        if (!BUILD_FILE.test(e.name)) continue;
        let text = '';
        try { text = await fs.promises.readFile(path.join(dir, e.name), 'utf8'); } catch { continue; }
        text = text.replace(/#[^\n]*/g, '');
        const re = e.name === 'meson.build' ? /\bexecutable\s*\(\s*'([^']+)'([^)]*)\)/g : /\badd_executable\s*\(\s*([\w.+-]+)([^)]*)\)/g;
        for (const m of text.matchAll(re)) {
          const files = [...m[2].matchAll(/['"]?([\w./+-]+\.(?:c|cc|cpp|cxx|c\+\+|m|mm))['"]?/g)].map((f) => path.resolve(dir, f[1]));
          if (!m[1].includes('$')) out.push({ name: m[1], sources: files });
        }
      }
    }
    level = next;
  }
  return out;
}
