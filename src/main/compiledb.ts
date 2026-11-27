import fs from 'node:fs';
import path from 'node:path';

export type CompileEntry = { directory: string; file: string; arguments?: string[]; command?: string; output?: string };

const cache = new Map<string, { stamp: string; entries: CompileEntry[] }>();

export function readCompileDb(dir: string): CompileEntry[] {
  const f = path.join(dir, 'compile_commands.json');
  let stamp = '';
  try { const st = fs.statSync(f); stamp = `${st.size}:${st.mtimeMs}`; } catch {  }
  const hit = stamp ? cache.get(f) : undefined;
  if (hit && hit.stamp === stamp) return hit.entries;
  let db: unknown;
  try { db = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw new Error(`${f} can't be read: ${(e as Error).message}`); }
  if (!Array.isArray(db)) throw new Error(`${f} is not a list of compile commands`);
  if (stamp) {
    if (cache.size >= 8) cache.clear();
    cache.set(f, { stamp, entries: db as CompileEntry[] });
  }
  return db as CompileEntry[];
}
