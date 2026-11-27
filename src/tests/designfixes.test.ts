import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const store = new Map<string, string>();
let broken = false;
vi.stubGlobal('localStorage', {
  getItem: (k: string) => { if (broken) throw new Error('blocked'); return store.get(k) ?? null; },
  setItem: (k: string, v: string) => { if (broken) throw new Error('blocked'); store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
});
const persist = await import('../renderer/lib/persist');
const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

describe('saved interface state (one helper)', () => {
  it('reads and writes text, numbers and JSON in the formats already on disk, and survives blocked storage', () => {
    persist.keepText('grid.order', 'run'); persist.keepText('litho.preview.split', '0.4'); persist.keepJson('flow.read:x', ['a']);
    expect(store.get('litho.preview.split')).toBe('0.4');
    expect(persist.readText('grid.order', 'file')).toBe('run');
    expect(persist.readNumber('litho.preview.split', (v) => v > 0, 0.5)).toBe(0.4);
    expect(persist.readNumber('missing', (v) => v > 0, 0.5)).toBe(0.5);
    expect(persist.readJson('flow.read:x', [])).toEqual(['a']);
    store.set('bad', '{'); expect(persist.readJson('bad', 7)).toBe(7);
    persist.keepText('grid.order', null); expect(store.has('grid.order')).toBe(false);
    broken = true;
    expect(persist.readText('anything', 'd')).toBe('d');
    expect(() => persist.keepJson('anything', 1)).not.toThrow();
    broken = false;
  });

  it('is the only place the interface touches localStorage', () => {
    const files = walk(path.join(__dirname, '../renderer')).filter((f) => /\.tsx?$/.test(f) && !/smoke\.ts$|probe\.ts$|persist\.ts$/.test(f));
    expect(files.filter((f) => /localStorage\./.test(fs.readFileSync(f, 'utf8'))).map((f) => path.basename(f))).toEqual([]);
  });
});

describe('folder skip rules (one place)', () => {
  it('every walker and the watcher take their skip rules from shared/skips.ts', () => {
    for (const f of ['main/lsp.ts', 'main/targets.ts', 'main/files.ts', 'main/main.ts', 'renderer/lib/lsp.ts']) {
      const s = read(f);
      expect(s, f).toMatch(/from '\.\.\/(\.\.\/)?shared\/skips'/);
      expect(s, f).not.toMatch(/node_modules\$?\|/);
    }
  });
});

describe('job messages between the window and the main process', () => {
  it('both sides use the same job types', () => {
    for (const f of ['main/main.ts', 'preload/preload.ts']) expect(read(f), f).toMatch(/import (type )?\{[^}]*SettingJob, (type )?ChangeJob[^}]*\} from '\.\.\/shared\/ipc'/);
  });
});
