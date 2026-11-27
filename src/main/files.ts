import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { LIST_SKIP as SKIP_DIRS } from '../shared/skips';

export function atomicWrite(given: string, text: string | Buffer): void {
  let file = given;
  try { if (fs.lstatSync(given).isSymbolicLink()) file = fs.realpathSync(given); } catch {  }
  const dir = path.dirname(file);
  const tmp = path.join(dir, `.${path.basename(file)}.trailmakyrx-${process.pid}-${Date.now()}.tmp`);
  let mode: number | undefined;
  try { mode = fs.statSync(file).mode; } catch {  }
  const fd = fs.openSync(tmp, 'w', mode ?? 0o644);
  try {
    if (typeof text === 'string') fs.writeFileSync(fd, text, 'utf8'); else fs.writeFileSync(fd, text);
    fs.fsyncSync(fd);
  } catch (e) {
    try { fs.closeSync(fd); } catch {  }
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  fs.closeSync(fd);
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}

export function slashPath(p: string, platform: NodeJS.Platform = process.platform): string {
  return platform === 'win32' ? p.replace(/\\/g, '/').replace(/^([a-z]):/, (_m, d: string) => `${d.toUpperCase()}:`) : p;
}

export interface DirEntry {
  name: string;
  path: string;
  dir: boolean;
  link?: true;
}
const linkedDir = (p: string) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

const HIDDEN = new Set(['.git', 'node_modules', '.cache', '.DS_Store', '.idea', '.vscode']);

function shapeDir(dir: string, entries: fs.Dirent[]): DirEntry[] {
  return entries
    .filter((e) => !HIDDEN.has(e.name) && !e.name.endsWith('.trailmakyrx.tmp') && !/\.trailmakyrx-\d+-\d+\.tmp$/.test(e.name))
    .map((e): DirEntry => {
      const p = path.join(dir, e.name), link = e.isSymbolicLink();
      return { name: e.name, path: slashPath(p), dir: e.isDirectory() || (link && linkedDir(p)), ...(link ? { link: true as const } : {}) };
    })
    .sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
}

export function listDir(dir: string): DirEntry[] {
  let entries: fs.Dirent[];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return shapeDir(dir, entries);
}

const SOURCE_EXT = new Set(['.rs', '.py', '.pyi', '.go', '.c', '.cc', '.cpp', '.cxx', '.c++', '.h', '.hh', '.hpp', '.hxx', '.ipp', '.inl']);
export const isSource = (p: string) => SOURCE_EXT.has(path.extname(p).toLowerCase());

export async function listFilesAsync(root: string, cap = 50000, keep: (p: string) => boolean = () => true): Promise<string[]> {
  const out: string[] = [];
  const walk = async (d: string) => {
    if (out.length >= cap) return;
    let entries: fs.Dirent[];
    try { entries = await fs.promises.readdir(d, { withFileTypes: true }); } catch { return; }
    for (const e of shapeDir(d, entries)) {
      if (e.dir) { if (!e.link && !SKIP_DIRS.test(e.name) && !e.name.startsWith('.')) await walk(e.path); }
      else if (keep(e.path) && out.length < cap) out.push(e.path);
    }
  };
  await walk(root);
  return out;
}

export const listSourcesAsync = (root: string, cap = 20000) => listFilesAsync(root, cap, isSource);

export class FolderLists {
  private lists = new Map<string, Promise<string[]>>();
  private live = '';
  watching(root: string): void { this.live = root; this.lists.clear(); }
  stopped(): void { this.live = ''; this.lists.clear(); }
  changed(): void { this.lists.clear(); }
  get(root: string, kind: 'sources' | 'files'): Promise<string[]> {
    const walk = () => (kind === 'sources' ? listSourcesAsync(root) : listFilesAsync(root));
    if (!root || root !== this.live) return walk();
    let p = this.lists.get(kind);
    if (!p) { p = walk(); this.lists.set(kind, p); }
    return p;
  }
}

export async function statAll(files: string[], batch = 64): Promise<(fs.Stats | null)[]> {
  const out: (fs.Stats | null)[] = new Array(files.length).fill(null);
  for (let i = 0; i < files.length; i += batch) {
    await Promise.all(files.slice(i, i + batch).map(async (f, j) => { try { out[i + j] = await fs.promises.stat(f); } catch {  } }));
  }
  return out;
}

const bufferName = (file: string) => crypto.createHash('sha1').update(file).digest('hex').slice(0, 16) + '.json';

export function saveBuffer(bufDir: string, file: string, text: string): void {
  atomicWrite(path.join(bufDir, bufferName(file)), JSON.stringify({ file, text, savedAt: Date.now() }));
}

export function dropBuffer(bufDir: string, file: string): void {
  fs.rmSync(path.join(bufDir, bufferName(file)), { force: true });
}

export function loadBuffers(bufDir: string): { file: string; text: string }[] {
  const out: { file: string; text: string }[] = [];
  for (const name of fs.existsSync(bufDir) ? fs.readdirSync(bufDir) : []) {
    if (!name.endsWith('.json')) continue;
    try {
      const b = JSON.parse(fs.readFileSync(path.join(bufDir, name), 'utf8'));
      if (typeof b.file === 'string' && typeof b.text === 'string') out.push({ file: b.file, text: b.text });
    } catch {  }
  }
  return out;
}
