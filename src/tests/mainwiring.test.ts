import { describe, it, expect, vi, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { execFileSync } from 'node:child_process';
import { lockNavigation, loadPage } from '../main/windows';
import { exportCommit, rootPattern } from '../main/changes';
import { watchTree } from '../main/watch';
import { listFilesAsync, FolderLists, statAll, slashPath } from '../main/files';
import { searchFolder } from '../main/search';
import { buildTargets } from '../main/targets';
import { swapPack, dropPack, type PackHost } from '../main/packjobs';
import { readPacks, renameRetry, hashFile, MANIFEST } from '../main/packs';

const made: string[] = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'trailmakyrx-wiring-')); made.push(d); return d; };
afterAll(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const touch = (f: string, text = '') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
const until = async (ok: () => boolean, ms = 5000) => { for (const end = Date.now() + ms; !ok() && Date.now() < end;) await new Promise((r) => setTimeout(r, 20)); };

describe('the app windows', () => {
  it('refuse to be navigated away from the app, by a dropped file or a link, in the main frame and in frames', () => {
    const wc = new EventEmitter();
    lockNavigation(wc as never);
    const main = { preventDefault: vi.fn(), isMainFrame: true }, sub = { preventDefault: vi.fn(), isMainFrame: false };
    wc.emit('will-navigate', main);
    wc.emit('will-frame-navigate', sub);
    expect(main.preventDefault).toHaveBeenCalled();
    expect(sub.preventDefault).toHaveBeenCalled();
    const src = fs.readFileSync(path.join(__dirname, '../main/main.ts'), 'utf8');
    expect(src.match(/lockNavigation\((win|settingWin)\.webContents\)/g)).toHaveLength(2);
  });

  it('a page that fails to load is logged, not left as an unhandled rejection', async () => {
    const log = vi.fn();
    loadPage({ loadFile: () => Promise.reject(new Error('ERR_FILE_NOT_FOUND')) }, 'index.html', undefined, log);
    await new Promise((r) => setTimeout(r, 0));
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/ERR_FILE_NOT_FOUND/));
  });
});

describe('comparing commits', () => {
  const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
  const repo = () => {
    const r = tmp();
    git(r, 'init', '-q');
    git(r, 'config', 'core.autocrlf', 'false');
    touch(path.join(r, 'sub1', 'one.c'), 'int one;\n');
    touch(path.join(r, 'sub2', 'two.c'), 'int two;\n');
    git(r, 'add', '.');
    git(r, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'x');
    return { r, sha: git(r, 'rev-parse', 'HEAD') };
  };

  it('keeps one export per folder of the repository, so another subfolder of the same commit is complete', async () => {
    const { r, sha } = repo(), changes = path.join(tmp(), 'changes');
    const a = await exportCommit(changes, path.join(r, 'sub1'), sha);
    const b = await exportCommit(changes, path.join(r, 'sub2'), sha);
    expect(fs.existsSync(path.join(a.tree, 'one.c'))).toBe(true);
    expect(fs.existsSync(path.join(b.tree, 'two.c'))).toBe(true);
  });

  it('two compares of one commit started together both get a whole export', async () => {
    const { r, sha } = repo(), changes = path.join(tmp(), 'changes');
    const [a, b] = await Promise.all([exportCommit(changes, r, sha), exportCommit(changes, r, sha)]);
    for (const x of [a, b]) expect(fs.readdirSync(x.tree).sort()).toEqual(['sub1', 'sub2']);
    expect(fs.readFileSync(path.join(a.tree, 'sub2', 'two.c'), 'utf8')).toBe('int two;\n');
  });

  it('moves Windows paths written with either slash and any letter case, and POSIX paths exactly', () => {
    const win = (s: string) => s.replace(rootPattern('C:/proj', 'win32'), 'D:\\old');
    expect(win('C:\\proj\\src\\a.cpp')).toBe('D:\\old\\src\\a.cpp');
    expect(win('-Ic:/proj/include')).toBe('-ID:\\old/include');
    expect(win('"C:\\Proj"')).toBe('"D:\\old"');
    expect(win('C:\\project\\a.cpp')).toBe('C:\\project\\a.cpp');
    const posix = (s: string) => s.replace(rootPattern('/home/p', 'linux'), '/tmp/old');
    expect(posix('/home/p/src/a.cpp -I/home/p/inc')).toBe('/tmp/old/src/a.cpp -I/tmp/old/inc');
    expect(posix('/home/P/src/a.cpp /home/pp/a.c')).toBe('/home/P/src/a.cpp /home/pp/a.c');
  });
});

describe('watching a folder for outside changes', () => {
  it.runIf(process.platform === 'linux')('on Linux watches each folder itself, never inside build output, .git or node_modules, and follows new folders', async () => {
    const r = tmp();
    for (const f of ['src/a.c', 'node_modules/x/y/z.js', '.git/objects/aa/bb', 'build/CMakeFiles/q.o', 'CMakeFiles/id/main.cpp']) touch(path.join(r, f));
    const seen: string[] = [];
    const w = watchTree(r, /^(\.git|node_modules|\.cache|build|out|cmake-build-.*)$/, (rel) => seen.push(rel), () => {});
    try {
      await until(() => w.folders() === 4);
      expect(w.folders()).toBe(4);
      fs.mkdirSync(path.join(r, 'src', 'new'));
      await until(() => w.folders() === 5);
      fs.writeFileSync(path.join(r, 'src', 'new', 'b.c'), 'x');
      await until(() => seen.includes(path.join('src', 'new', 'b.c')));
      expect(seen).toContain(path.join('src', 'new', 'b.c'));
    } finally { w.close(); }
  });

  it('says when watching stops instead of going quiet', async () => {
    const r = tmp();
    const fake = new EventEmitter() as EventEmitter & { close(): void };
    fake.close = () => {};
    for (const platform of ['linux', 'darwin', 'win32'] as const) {
      const stopped = vi.fn();
      watchTree(r, /^$/, () => {}, stopped, { platform, watch: () => fake as never });
      await new Promise((res) => setTimeout(res, 20));
      fake.emit('error', new Error('ENOSPC: System limit for number of file watchers reached'));
      expect(stopped).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/ENOSPC/) }));
    }
  });
});

describe('lists of a folder\'s files', () => {
  const tree = () => {
    const r = tmp();
    for (const f of ['b.c', 'a/x.h', 'a/y.txt', 'build/z.c', '.hidden/q.c', 'vendor/v.c', 'c/d/e.cpp']) touch(path.join(r, f));
    return r;
  };

  it('are walked without holding the main process, in the same order as before', async () => {
    const r = tree();
    const spy = vi.spyOn(fs, 'readdirSync');
    try {
      expect(await listFilesAsync(r)).toEqual(['a/x.h', 'a/y.txt', 'c/d/e.cpp', 'b.c'].map((f) => slashPath(path.join(r, f))));
      spy.mockClear();
      await listFilesAsync(r);
      expect(spy).not.toHaveBeenCalled();
    } finally { spy.mockRestore(); }
  });

  it('are kept per watched folder until something in it changes', async () => {
    const r = tree(), lists = new FolderLists();
    lists.watching(r);
    const spy = vi.spyOn(fs.promises, 'readdir');
    try {
      const first = await lists.get(r, 'sources');
      const n = spy.mock.calls.length;
      expect(await lists.get(r, 'sources')).toEqual(first);
      expect(spy.mock.calls.length).toBe(n);
      touch(path.join(r, 'a', 'new.c'));
      lists.changed();
      expect(await lists.get(r, 'sources')).toContain(slashPath(path.join(r, 'a', 'new.c')));
      lists.stopped();
      await lists.get(r, 'sources');
      const m = spy.mock.calls.length;
      await lists.get(r, 'sources');
      expect(spy.mock.calls.length).toBeGreaterThan(m);
    } finally { spy.mockRestore(); }
  });

  it('folder search lists files without a synchronous walk', async () => {
    const r = tree();
    fs.writeFileSync(path.join(r, 'b.c'), 'needle\n');
    const spy = vi.spyOn(fs, 'readdirSync');
    let hits = 0, sync = 0;
    try {
      await searchFolder(r, 'needle', 1, (h) => { hits += h.length; });
      sync = spy.mock.calls.length;
    } finally { spy.mockRestore(); }
    expect(hits).toBe(1);
    expect(sync).toBe(0);
  });

  it('file details for the cache fingerprint are read many at a time and returned in order', async () => {
    const r = tmp(), files = Array.from({ length: 40 }, (_, i) => touch(path.join(r, `f${i}.c`), 'x'.repeat(i)));
    files.splice(7, 0, path.join(r, 'missing.c'));
    let now = 0, most = 0;
    const real = fs.promises.stat.bind(fs.promises);
    const spy = vi.spyOn(fs.promises, 'stat').mockImplementation((async (p: fs.PathLike) => { now++; most = Math.max(most, now); try { return await real(p); } finally { now--; } }) as never);
    let stats: (fs.Stats | null)[] = [];
    try { stats = await statAll(files, 16); } finally { spy.mockRestore(); }
    expect(most).toBeGreaterThan(1);
    expect(stats[7]).toBeNull();
    expect(stats.filter((s, i) => i !== 7).map((s) => s!.size)).toEqual(Array.from({ length: 40 }, (_, i) => i));
  });

  it('build targets come in name order on every system, read without holding the main process', async () => {
    const r = tmp(), names = ['m', 'c', 'x', 'a', 'q', 'e', 'k', 'b', 'z', 'g', 'u', 'd'];
    for (const n of names) touch(path.join(r, n, 'CMakeLists.txt'), `add_executable(${n}app ${n}.c)\n`);
    const spy = vi.spyOn(fs, 'readdirSync');
    let got: string[] = [], sync = 0;
    try { got = (await buildTargets(r)).map((t) => t.name); sync = spy.mock.calls.length; } finally { spy.mockRestore(); }
    expect(got).toEqual([...names].sort().map((n) => `${n}app`));
    expect(sync).toBe(0);
  });
});

describe('replacing or removing a pack', () => {
  const host = (clangd: string, toolchain = 'auto', removeFails = false) => {
    const calls: string[] = [];
    const h: PackHost = {
      remove: (id) => { calls.push(`remove ${id}`); if (removeFails) throw new Error('EBUSY: resource busy or locked'); },
      clangdSetting: () => clangd,
      toolchainSetting: () => toolchain,
      setSetting: (k, v) => calls.push(`set ${k}=${v}`),
      settingsChanged: () => calls.push('changed'),
      stopLangServers: () => calls.push('stop lang'),
      stopClangd: () => calls.push('stop clangd'),
    };
    return { h, calls };
  };

  it('stops the clangd that runs from the old pack before removing it, then asks for a restart', () => {
    const { h, calls } = host('pack:clangd-22');
    expect(swapPack(h, 'clangd-22', 'clangd-23')).toEqual({ ok: true, message: undefined, restart: true });
    expect(calls).toEqual(['stop lang', 'stop clangd', 'remove clangd-22', 'set clangd.path=pack:clangd-23', 'changed']);
  });

  it('says when the old pack could not be removed instead of swallowing it', () => {
    const { h } = host('auto', 'tc-1', true);
    expect(swapPack(h, 'tc-1', 'tc-2').message).toMatch(/tc-1 could not be removed: EBUSY/);
  });

  it('removing the clangd in use stops it first and falls back to auto', () => {
    const { h, calls } = host('pack:clangd-23');
    expect(dropPack(h, 'clangd-23', false)).toEqual({ ok: true, restart: true });
    expect(calls).toEqual(['stop clangd', 'remove clangd-23', 'set clangd.path=auto', 'changed']);
    const other = host('auto');
    expect(dropPack(other.h, 'pyright-1', true)).toEqual({ ok: true, restart: false });
    expect(other.calls).toEqual(['stop lang', 'remove pyright-1', 'changed']);
  });
});

describe('the packs folder', () => {
  it('reports unreadable pack folders with the list it read, not through a shared global', () => {
    const d = tmp();
    touch(path.join(d, 'good', MANIFEST), JSON.stringify({ id: 'good', kind: 'clangd', version: '1', name: 'clangd' }));
    touch(path.join(d, 'bad', MANIFEST), '{');
    touch(path.join(d, 'none', 'x'), '');
    expect(readPacks(d)).toEqual({ packs: [expect.objectContaining({ id: 'good' })], unreadable: ['bad'] });
  });

  it('moving an unpacked pack into place is retried while another program holds it briefly', async () => {
    const d = tmp(), from = path.join(d, 'a'), to = path.join(d, 'b');
    fs.mkdirSync(from);
    const real = fs.renameSync.bind(fs);
    let n = 0;
    const spy = vi.spyOn(fs, 'renameSync').mockImplementation(((a: fs.PathLike, b: fs.PathLike) => { if (++n < 3) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); return real(a, b); }) as never);
    try { await renameRetry(from, to); } finally { spy.mockRestore(); }
    expect(fs.existsSync(to)).toBe(true);
    await expect(renameRetry(path.join(d, 'gone'), path.join(d, 'c'))).rejects.toThrow(/ENOENT/);
  });

  it('reading a local pack file reports progress per megabyte, not per chunk', async () => {
    const f = touch(path.join(tmp(), 'p.zip'), 'x'.repeat(3 << 20));
    const seen: number[] = [];
    await hashFile(f, (p) => seen.push(p.done));
    expect(seen.length).toBeLessThanOrEqual(4);
    expect(seen[seen.length - 1]).toBe(3 << 20);
  });
});
