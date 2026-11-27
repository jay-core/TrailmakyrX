import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { atomicWrite } from './files';
import { readCompileDb } from './compiledb';

export const gitOut = (root: string, args: string[]) => new Promise<string>((res, rej) => execFile('git', ['-C', root, ...args], { maxBuffer: 64 << 20 }, (err, out) => (err ? rej(err) : res(String(out)))));

async function exportNow(changes: string, root: string, sha: string): Promise<{ dir: string; tree: string }> {
  const top = (await gitOut(root, ['rev-parse', '--show-toplevel'])).trim();
  const rel = path.relative(fs.realpathSync.native(top), fs.realpathSync.native(root));
  const dir = path.join(changes, createHash('sha1').update(`${top}\n${rel}\n${sha}`).digest('hex').slice(0, 16)), tree = path.join(dir, 'tree');
  if (!fs.existsSync(path.join(dir, 'done'))) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(tree, { recursive: true });
    await new Promise<void>((res, rej) => {
      const g = spawn('git', ['-C', top, 'archive', '--format=tar', sha, ...(rel ? ['--', rel] : [])]);
      const t = spawn('tar', ['-x', '-C', tree]);
      g.stdout.pipe(t.stdin);
      let err = '';
      g.stderr.on('data', (d) => { err += d; });
      t.stderr.on('data', (d) => { err += d; });
      g.on('error', rej); t.on('error', rej);
      t.stdin.on('error', () => {  });
      let gc: number | null | undefined, tc: number | null | undefined;
      const end = () => {
        if (gc === undefined || tc === undefined) return;
        if (gc === 0 && tc === 0) res(); else rej(new Error(err.trim().split('\n')[0] || `git archive exited ${gc}, tar exited ${tc}`));
      };
      g.on('close', (code) => { gc = code; end(); });
      t.on('close', (code) => { tc = code; end(); });
    });
    fs.writeFileSync(path.join(dir, 'done'), sha);
  }
  const now = new Date();
  fs.utimesSync(dir, now, now);
  const all = fs.readdirSync(changes).map((n) => ({ n, t: fs.statSync(path.join(changes, n)).mtimeMs })).sort((a, b) => b.t - a.t);
  for (const o of all.slice(4)) fs.rmSync(path.join(changes, o.n), { recursive: true, force: true });
  return { dir, tree: path.join(tree, rel) };
}

const queues = new Map<string, Promise<unknown>>();
export function exportCommit(changes: string, root: string, sha: string): Promise<{ dir: string; tree: string }> {
  const run = (queues.get(changes) ?? Promise.resolve()).catch(() => {  }).then(() => exportNow(changes, root, sha));
  queues.set(changes, run);
  return run;
}

export function rootPattern(root: string, platform: NodeJS.Platform = process.platform): RegExp {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const win = platform === 'win32';
  const body = win ? root.replace(/[\\/]+$/, '').split(/[\\/]+/).map(esc).join('[\\\\/]+') : esc(root);
  return new RegExp(`${body}(?=[\\\\/"'\\s]|$)`, win ? 'gi' : 'g');
}

export function movedDb(inUse: string, root: string, there: string, dir: string, platform: NodeJS.Platform = process.platform): string {
  const at = rootPattern(root, platform);
  const mv = (s: unknown) => (typeof s === 'string' ? s.replace(at, () => there) : s);
  const db = (readCompileDb(inUse) as unknown as Record<string, unknown>[])
    .map((e) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, Array.isArray(v) ? v.map(mv) : mv(v)])));
  fs.mkdirSync(dir, { recursive: true });
  atomicWrite(path.join(dir, 'compile_commands.json'), JSON.stringify(db, null, 1));
  return dir;
}
