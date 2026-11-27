import fs from 'node:fs';
import path from 'node:path';

export interface TreeWatch { close(): void; folders(): number }
type WatchFn = (dir: string, opts: { recursive?: boolean }, listener: (event: string, name: string | Buffer | null) => void) => fs.FSWatcher;

export function watchTree(root: string, skipDir: RegExp, onEvent: (rel: string) => void, onStop: (e: Error) => void, o: { platform?: NodeJS.Platform; watch?: WatchFn } = {}): TreeWatch {
  const watch: WatchFn = o.watch ?? ((d, opts, l) => fs.watch(d, opts, l));
  const watchers = new Map<string, fs.FSWatcher>();
  let closed = false;
  const close = () => { closed = true; for (const w of watchers.values()) { try { w.close(); } catch {  } } watchers.clear(); };
  const stop = (e: Error) => { if (closed) return; close(); onStop(e); };
  const handle = { close, folders: () => watchers.size };
  if ((o.platform ?? process.platform) !== 'linux') {
    try {
      const w = watch(root, { recursive: true }, (_ev, name) => { if (name) onEvent(String(name)); });
      w.on('error', (e) => stop(e));
      watchers.set(root, w);
    } catch (e) { stop(e as Error); }
    return handle;
  }
  const forget = (gone: string) => {
    for (const [d, w] of watchers) if (d === gone || d.startsWith(gone + path.sep)) { try { w.close(); } catch {  } watchers.delete(d); }
  };
  const add = async (dir: string): Promise<void> => {
    if (closed || watchers.has(dir)) return;
    let w: fs.FSWatcher;
    try {
      w = watch(dir, {}, (ev, name) => {
        if (closed || !name) return;
        const full = path.join(dir, String(name));
        onEvent(path.relative(root, full));
        if (ev === 'rename') void fs.promises.stat(full).then((s) => { if (s.isDirectory() && !skipDir.test(String(name))) return add(full); }, () => forget(full));
      });
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (dir === root || code === 'ENOSPC' || code === 'EMFILE') stop(e as Error);
      return;
    }
    w.on('error', (e) => stop(e));
    watchers.set(dir, w);
    let entries: fs.Dirent[] = [];
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) if (e.isDirectory() && !skipDir.test(e.name)) await add(path.join(dir, e.name));
  };
  void add(root);
  return handle;
}
