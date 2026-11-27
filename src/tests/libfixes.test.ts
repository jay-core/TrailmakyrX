import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

type Fn = (...a: any[]) => any;
const handlers = new Map<string, Fn>(), listeners = new Map<string, Fn>(), calls: [string, unknown[]][] = [];
const node = (p: string): any => new Proxy(function () {}, {
  get: (_t, k) => (k === 'then' || typeof k !== 'string' ? undefined : node(p ? `${p}.${k}` : k)),
  apply: (_t, _s, args) => {
    calls.push([p, args]);
    if (/\.on[A-Z]\w*$/.test(p)) { listeners.set(p, args[0]); return () => {}; }
    const h = handlers.get(p);
    return h ? h(...args) : Promise.resolve(undefined);
  },
});
const store = new Map<string, string>();
const win = Object.assign(new EventTarget(), { litho: node(''), setTimeout, clearTimeout, requestAnimationFrame: (f: Fn) => setTimeout(() => f(0), 16), cancelAnimationFrame: clearTimeout });
vi.stubGlobal('window', win);
vi.stubGlobal('requestAnimationFrame', win.requestAnimationFrame);
vi.stubGlobal('document', { documentElement: { style: { setProperty() {}, removeProperty() {} }, classList: { toggle() {} } }, body: { style: {} } });
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });

const lsp = await import('../renderer/lib/lsp');
const st = await import('../renderer/lib/store');
const apiMod = await import('../renderer/lib/api');
const flow = await import('../renderer/lib/flow');
const preview = await import('../renderer/lib/preview');
const repair = await import('../renderer/lib/repair');
const goto = await import('../renderer/lib/goto');
const langlsp = await import('../renderer/lib/langlsp');
const seqtext = await import('../renderer/lib/seqtext');
const runmarks = await import('../renderer/lib/runmarks');
const flowstore = await import('../renderer/lib/flowstore');
const actions = await import('../renderer/lib/actions');
const { EditorSelection } = await import('@codemirror/state');

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const later = <T,>(v: T, ms: number) => new Promise<T>((r) => setTimeout(() => r(v), ms));
const uri = (f: string) => apiMod.fileToUri(f);
const at = (line: number, character = 0) => ({ line, character });
const item = (name: string, file: string, line: number, end = line + 2) => ({ name, kind: 12, uri: uri(file), range: { start: at(line), end: at(end) }, selectionRange: { start: at(line, 4), end: at(line, 4 + name.length) } });
const inFlight = () => { let now = 0, most = 0; return { run: async <T,>(p: () => Promise<T>) => { now++; most = Math.max(most, now); try { return await p(); } finally { now--; } }, most: () => most }; };
const ready = async (root: string) => { handlers.set('lsp.start', async () => ({ ok: true })); await lsp.startLsp(root); };

beforeEach(() => { handlers.clear(); calls.length = 0; });

describe('completion', () => {
  it('ranks by clangd\'s score only, whatever letter the name starts with', () => {
    expect(lsp.sortBoost('3f000000data')).toBe(lsp.sortBoost('3f000000zeta'));
    expect(lsp.sortBoost('10000000x')).toBeGreaterThan(lsp.sortBoost('20000000x'));
  });
});

describe('starting clangd for a folder', () => {
  it('a slower start for an earlier folder cannot overwrite the state of the newer one', async () => {
    let first!: (v: unknown) => void;
    handlers.set('lsp.start', (f: string) => (f === '/one' ? new Promise((r) => { first = r; }) : Promise.resolve({ ok: true })));
    const a = lsp.startLsp('/one'), b = lsp.startLsp('/two');
    await b;
    first({ ok: false, message: 'clangd restarted' });
    await a;
    expect(lsp.lspState()).toBe('ready');
  });
});

describe('paths inside the open folder', () => {
  it('a sibling folder whose name starts the same is not inside it', async () => {
    await ready('/a/proj');
    expect(apiMod.relPath('/a/proj', '/a/proj-lib/x.c')).toBe('/a/proj-lib/x.c');
    expect(apiMod.relPath('/a/proj', '/a/proj/src/x.c')).toBe('src/x.c');
    expect(lsp.inProject('/a/proj-lib/x.c')).toBe(false);
    expect(lsp.inProject('/a/proj/x.c')).toBe(true);
    expect(flow.shortName('/a/proj', '/a/proj-lib/x.c')).toBe('x.c');
  });
});

describe('definitions', () => {
  const text = Array.from({ length: 40 }, (_, i) => `int f${i}(void) {\n  return ${i};\n}`).join('\n');

  it('a project file is read and parsed once for several functions in it', async () => {
    await ready('/p');
    handlers.set('fs.read', async () => text);
    await lsp.withBody(item('f1', '/p/a.c', 3, 3));
    await lsp.withBody(item('f5', '/p/a.c', 15, 15));
    expect(calls.filter(([p]) => p === 'fs.read')).toHaveLength(1);
  });

  it('an edit forgets only the definitions in or into that file', async () => {
    await ready('/q');
    handlers.set('fs.read', async () => text);
    handlers.set('lsp.request', async () => null);
    for (let i = 0; i < 400; i++) await lsp.resolveDefinition({ ...item(`f${i % 40}`, '/q/b.c', (i % 40) * 3, (i % 40) * 3), selectionRange: { start: at((i % 40) * 3, i), end: at((i % 40) * 3, i + 1) } });
    await lsp.resolveDefinition(item('f0', '/q/a.c', 0, 0));
    const orig = Map.prototype[Symbol.iterator];
    let steps = 0;
    Map.prototype[Symbol.iterator] = function (this: Map<unknown, unknown>) { const it = orig.call(this); return { next: () => { steps++; return it.next(); }, [Symbol.iterator]() { return this; } } as never; };
    try { lsp.forgetDefinitionsIn('/q/a.c'); } finally { Map.prototype[Symbol.iterator] = orig; }
    expect(steps).toBeLessThan(50);
  });
});

describe('editing and saving', () => {
  it('autosave "focus" saves the unsaved files when the window loses focus', async () => {
    st.applySettings({ 'editor.autosave': 'focus' }, []);
    handlers.set('fs.read', async () => 'old');
    handlers.set('fs.write', async () => 1);
    await st.openFile('/w/a.c');
    st.onDocChanged('/w/a.c', st.states.get('/w/a.c')!.update({ changes: { from: 0, to: 3, insert: 'new' } }).state);
    window.dispatchEvent(new Event('blur'));
    await tick(10);
    expect(calls.find(([p, a]) => p === 'fs.write' && a[0] === '/w/a.c' && a[1] === 'new')).toBeTruthy();
    st.applySettings({}, []);
  });

  it('a file changed on disk is reloaded into the right tab even if another closes meanwhile', async () => {
    handlers.set('fs.read', async (f: string) => `${f} v1`);
    await st.openFile('/d/one.c'); await st.openFile('/d/two.c');
    let release!: (s: string) => void;
    handlers.set('fs.read', () => new Promise((r) => { release = r; }));
    const p = st.onDiskChange('/d/two.c');
    st.closeFile('/d/one.c');
    release('/d/two.c v2');
    await p;
    expect(st.states.get('/d/two.c')!.doc.toString()).toBe('/d/two.c v2');
  });

  it('reloading a file changed on disk keeps the cursor where it was', async () => {
    const body = Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n');
    handlers.set('fs.read', async () => body);
    await st.openFile('/k/a.c');
    st.states.set('/k/a.c', st.states.get('/k/a.c')!.update({ selection: EditorSelection.cursor(20) }).state);
    st.setFiles('active', '');
    handlers.set('fs.read', async () => body.replace('line 15', 'line fifteen'));
    await st.onDiskChange('/k/a.c');
    expect(st.states.get('/k/a.c')!.selection.main.head).toBe(20);
    expect(st.minimalChange('abcXdef', 'abcYYdef')).toEqual({ from: 3, to: 4, insert: 'YY' });
  });

  it('the count of restored unsaved files counts only files really restored', async () => {
    handlers.set('session.get', async () => ({ root: '/r', open: ['/r/a.c'], active: '/r/a.c' }));
    handlers.set('buffers.load', async () => [{ file: '/r/a.c', text: 'edited' }, { file: '/other/x.c', text: 'not this project' }]);
    handlers.set('fs.exists', async () => true);
    handlers.set('fs.read', async () => 'disk');
    handlers.set('lsp.start', async () => ({ ok: true }));
    await st.restoreSession();
    const toast = st.toasts().find((t) => /restored/.test(t.msg));
    expect(toast?.msg).toBe('restored 1 unsaved file from the last session');
  });

  it('the store has no unused export and the bridge is used through its own types', () => {
    expect('store' in st).toBe(false);
    for (const f of ['store.ts', 'power.ts']) expect(fs.readFileSync(path.join(__dirname, '../renderer/lib', f), 'utf8')).not.toMatch(/\(api(\.win)? as any\)/);
  });
});

describe('fix suggestions', () => {
  it('switching back to a tab reuses the checked fixes while its text and errors are unchanged', async () => {
    handlers.set('repair.check', async () => ({ ok: true, suggestions: [], errors: 1 }));
    await repair.checkFixes('/f/a.c', 'int x = ;', '[1]');
    await repair.checkFixes('/f/a.c', 'int x = ;', '[1]');
    expect(calls.filter(([p]) => p === 'repair.check')).toHaveLength(1);
    await repair.checkFixes('/f/a.c', 'int x = ;', '[2]');
    expect(calls.filter(([p]) => p === 'repair.check')).toHaveLength(2);
  });
});

describe('the preview', () => {
  it('after indexing ends, depths are measured again only for cards on screen', async () => {
    await ready('/dp');
    const outgoingFor: string[] = [];
    handlers.set('lsp.request', async (m: string, p: any) => { if (m === 'callHierarchy/outgoingCalls') outgoingFor.push(p.item.name); return []; });
    const card = (name: string) => ({ key: `k-${name}`, item: item(name, '/dp/a.c', 1), file: '/dp/a.c', name, startLine: 1, text: '', fromRanges: [], std: false, kind: 'call' as const });
    await preview.measureDepth(card('shown') as never);
    await preview.measureDepth(card('gone') as never);
    preview.setLevels([{ cards: [card('shown')] } as never]);
    outgoingFor.length = 0;
    await preview.remeasureDepths();
    expect(outgoingFor).toEqual(['shown']);
    preview.setLevels([]);
  });

  it('the "not functions" cards ask clangd about several call sites at once, keeping source order', async () => {
    await ready('/oc');
    const body = `void caller(void) {\n${Array.from({ length: 12 }, (_, i) => `  g${i}();`).join('\n')}\n}\n`;
    handlers.set('fs.read', async () => body);
    const f = inFlight();
    handlers.set('lsp.request', (m: string, p: any) => (m === 'textDocument/definition' ? f.run(() => later([{ uri: uri('/oc/lib.c'), range: { start: at(p.position.line), end: at(p.position.line) } }], 15)) : Promise.resolve(null)));
    const cards = await preview.otherCards(item('caller', '/oc/a.c', 0, 13), [], false);
    expect(f.most()).toBeGreaterThan(1);
    expect(cards.map((c) => c.name)).toEqual(Array.from({ length: 12 }, (_, i) => `g${i}`).filter((_, i) => cards.some((c) => c.name === `g${i}`)));
  });
});

describe('the flow tracer', () => {
  const lib = Array.from({ length: 30 }, (_, i) => `void f${i}(void) {\n}\n`).join('');
  const main = `int main(void) {\n${Array.from({ length: 30 }, (_, i) => `  f${i}();`).join('\n')}\n  return 0;\n}\n`;
  const project = (root: string, extra = 0) => {
    const files: Record<string, string> = { [`${root}/lib.c`]: lib, [`${root}/main.c`]: main };
    for (let i = 0; i < extra; i++) files[`${root}/d${i}.c`] = `int d${i};\n`;
    return files;
  };
  const fake = (root: string, files: Record<string, string>, reads = inFlight(), asts = inFlight()) => {
    handlers.set('lsp.start', async () => ({ ok: true }));
    handlers.set('fs.sources', async () => Object.keys(files));
    handlers.set('fs.read', (f: string) => reads.run(() => later(files[f] ?? '', 5)));
    handlers.set('fs.targets', async () => []);
    handlers.set('lsp.built', async () => null);
    const mainItem = item('main', `${root}/main.c`, 0, 32);
    const fnItem = (i: number) => item(`f${i}`, `${root}/lib.c`, i * 2, i * 2 + 1);
    handlers.set('lsp.request', (m: string, p: any) => {
      if (m === 'callHierarchy/outgoingCalls') return Promise.resolve(p.item.name === 'main' ? Array.from({ length: 30 }, (_, i) => ({ to: fnItem(i), fromRanges: [{ start: at(i + 1, 2), end: at(i + 1, 4) }] })) : []);
      if (m === 'textDocument/prepareCallHierarchy') return Promise.resolve(p.textDocument.uri.endsWith('main.c') ? [mainItem] : [fnItem(Math.floor(p.position.line / 2))]);
      if (m === 'textDocument/ast') return asts.run(() => later(null, 10));
      return Promise.resolve([]);
    });
    return { mainItem, reads, asts };
  };

  it('finding entry points reads each file\'s lines once, not once per function', async () => {
    await ready('/e');
    const big = `${Array.from({ length: 300 }, (_, i) => `static int h${i}(void) { return ${i}; }`).join('\n')}\nint main(void) { return 0; }\n`;
    handlers.set('fs.sources', async () => ['/e/big.c']);
    handlers.set('fs.read', async () => big);
    const spy = vi.spyOn(String.prototype, 'split');
    let splits = 0, found;
    try { found = await flow.findEntries('/e'); splits = spy.mock.calls.filter(([s]) => (s as unknown) === '\n').length; } finally { spy.mockRestore(); }
    expect(found.map((e) => e.name)).toEqual(['main']);
    expect(splits).toBeLessThan(10);
  });

  it('reads the project with several files at a time and asks for at most 8 syntax trees per file at once', async () => {
    await ready('/t');
    const { mainItem, reads, asts } = fake('/t', project('/t', 20));
    await flow.buildFlow('/t', undefined, [mainItem]);
    const run = await flow.buildRun(`${mainItem.uri}#0`);
    expect(run.rows.length).toBeGreaterThan(0);
    expect(reads.most()).toBeGreaterThan(1);
    expect(asts.most()).toBeGreaterThan(1);
    expect(asts.most()).toBeLessThanOrEqual(8 + 1);
    const t = inFlight();
    handlers.set('fs.read', (f: string) => t.run(() => later(project('/t2', 20)[f.replace('/t/', '/t2/')] ?? '', 5)));
    flow.clearFlowCaches();
    await flow.addressTakenIn('/t');
    expect(t.most()).toBeGreaterThan(1);
  });

  it('keeps parse trees only for files in the traced flow', async () => {
    await ready('/m');
    const files = project('/m');
    files['/m/other.c'] = 'int main(void) { return 0; }\n';
    const { mainItem } = fake('/m', files);
    await flow.findEntries('/m');
    expect(flow.flowCacheStats().trees).toBe(2);
    await flow.buildFlow('/m', undefined, [mainItem]);
    expect(flow.flowCacheStats().trees).toBeLessThanOrEqual(2);
    expect(flow.builtText('/m/other.c')).toBeDefined();
  });

  it('library mode asks for each header\'s symbols several at a time', async () => {
    await ready('/lib');
    const s = inFlight();
    handlers.set('fs.sources', async () => Array.from({ length: 10 }, (_, i) => `/lib/include/h${i}.h`));
    handlers.set('fs.read', async () => 'void x(void);\n');
    handlers.set('fs.targets', async () => []);
    handlers.set('lsp.built', async () => null);
    handlers.set('lsp.request', (m: string) => (m === 'textDocument/documentSymbol' ? s.run(() => later([], 10)) : Promise.resolve(null)));
    await flow.buildFlow('/lib');
    expect(s.most()).toBeGreaterThan(1);
  });
});

describe('step notes and texts', () => {
  it('notes are matched to steps in one pass over the run', () => {
    const rows = Array.from({ length: 50 }, (_, i) => ({ key: `k${i % 5}` }));
    let reads = 0;
    const counted = new Proxy(rows, { get: (t, k) => { if (typeof k === 'string' && /^\d+$/.test(k)) reads++; return Reflect.get(t, k); } });
    const items = Array.from({ length: 2000 }, (_, i) => i % 50);
    const out = runmarks.notesFor(items, counted, { 'k1|0': 'first k1', 'k1|3': 'fourth k1' });
    expect(out).toEqual({ 1: 'first k1', 16: 'fourth k1' });
    expect(reads).toBeLessThanOrEqual(items.length);
  });

  it('files read for the sequence view update the view once per frame, not once per file', async () => {
    let n = 0;
    const { createRoot, createEffect } = await import('solid-js');
    createRoot(() => createEffect(() => { seqtext.textTick(); n++; }));
    handlers.set('fs.read', (f: string) => later(`${f}\n`, 1));
    const before = n;
    for (let i = 0; i < 30; i++) seqtext.lines(`/s/f${i}.c`);
    await tick(80);
    expect(n - before).toBeLessThanOrEqual(3);
    expect(seqtext.lines('/s/f7.c')).toEqual(['/s/f7.c', '']);
  });
});

describe('go to definition', () => {
  it('a remembered definition is asked again after an edit', async () => {
    await ready('/g');
    let line = 10;
    handlers.set('fs.read', async () => 'int a;\n');
    handlers.set('lsp.request', async (m: string) => (m === 'textDocument/definition' ? [{ uri: uri('/g/b.c'), range: { start: at(line), end: at(line) } }] : null));
    expect((await goto.lookup('/g/a.c', 0, 4, 'a'))?.line).toBe(10);
    line = 12;
    lsp.forgetDefinitionsIn('/g/b.c');
    expect((await goto.lookup('/g/a.c', 0, 4, 'a'))?.line).toBe(12);
  });
});

describe('other language engines', () => {
  it('a failed start is reported, and a start for an earlier folder cannot set the status of the new one', async () => {
    langlsp.resetLanguages('/x');
    handlers.set('lang.start', () => Promise.reject(new Error('boom')));
    langlsp.openDoc('/x/a.rs', 'fn main() {}');
    await tick(5);
    expect(langlsp.langStatus().rust).toMatch(/boom/);
    let finish!: (v: unknown) => void;
    langlsp.resetLanguages('/old');
    handlers.set('lang.start', () => new Promise((r) => { finish = r; }));
    langlsp.openDoc('/old/a.rs', '');
    langlsp.resetLanguages('/new');
    finish({ ok: true, name: 'rust-analyzer' });
    await tick(5);
    expect(langlsp.langStatus().rust).toBeUndefined();
  });
});

describe('the flow view state', () => {
  it('compares runs and graphs by remembered text, not by writing them out again each time', () => {
    const run = { rows: [{ key: 'a' }] } as never, g = { boxes: [], ms: 5 } as never;
    flowstore.sameRun(run, run); flowstore.sameGraph(g, g);
    const spy = vi.spyOn(JSON, 'stringify');
    let n = 0;
    try { expect(flowstore.sameRun(run, run)).toBe(true); expect(flowstore.sameGraph(g, { ...(g as object), ms: 9 } as never)).toBe(true); n = spy.mock.calls.length; } finally { spy.mockRestore(); }
    expect(n).toBeLessThanOrEqual(1);
  });

  it('a result for an earlier build setting or comparison is not shown under the newer one', async () => {
    for (const f of [...st.files.list]) st.forgetFile(f.path);
    handlers.set('setting.start', async (j: { label: string }) => ({ ok: true, id: j.label }));
    await flowstore.chooseSetting({ label: 'A', flags: ['-DA'] });
    await flowstore.chooseSetting({ label: 'B', flags: ['-DB'] });
    listeners.get('setting.onDone')!({ id: 'A', ok: true, run: { rows: [] } });
    expect(flowstore.setting()?.state).toBe('reading');
    listeners.get('setting.onDone')!({ id: 'B', ok: false, message: 'nope' });
    expect(flowstore.setting()?.state).toBe('failed');
  });
});

describe('one command registry', () => {
  it('keys pick the same command as the old handler, for every key and modifier', () => {
    const old = (e: { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }) => {
      const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
      if (mod && e.key === ',') return 'settings';
      if (mod && e.altKey && k === 's') return 'saveAll';
      if (mod && k === 'o' && !e.shiftKey) return 'openFolder';
      if (mod && k === 'o' && e.shiftKey) return 'openFile';
      if (mod && k === 'n' && !e.shiftKey) return 'newFile';
      if (mod && k === 's' && e.shiftKey && !e.altKey) return 'saveAs';
      if (mod && k === 'w' && !e.shiftKey) return 'closeFile';
      if (mod && e.shiftKey && k === 'f') return 'searchFolder';
      if (mod && e.shiftKey && k === 'p') return 'commandPalette';
      if (mod && !e.shiftKey && k === 'p') return 'quickOpen';
      if (mod && k === 't') return 'goToSymbol';
      if (mod && e.key === '.') return 'quickFix';
      if (e.key === 'F2') return 'rename';
      if (e.shiftKey && e.key === 'F12') return 'findReferences';
      if (mod && e.shiftKey && k === 'e') return 'togglePreview';
      return null;
    };
    for (const key of [',', '.', 's', 'S', 'o', 'O', 'n', 'w', 'f', 'p', 'P', 't', 'e', 'E', 'F2', 'F12', 'x', 'Escape'])
      for (let m = 0; m < 16; m++) {
        const e = { key, metaKey: !!(m & 1), ctrlKey: !!(m & 2), shiftKey: !!(m & 4), altKey: !!(m & 8) };
        expect(actions.commandForKey(e)?.id ?? null, JSON.stringify(e)).toBe(old(e));
      }
  });

  it('every menu item has a command, and the palette lists the same entries as before', () => {
    const menuIds = [...fs.readFileSync(path.join(__dirname, '../main/main.ts'), 'utf8').matchAll(/cmd\('(\w+)'/g)].map((m) => m[1]);
    for (const id of menuIds) expect(actions.COMMANDS[id], id).toBeTypeOf('function');
    actions.commandPalette();
    expect((actions.palette()!.items ?? []).map((i) => `${i.label}|${i.detail}`)).toEqual(['New file|⌘/Ctrl N', 'Open file…|⌘/Ctrl ⇧ O', 'Open folder…|⌘/Ctrl O', 'Save as…|⌘/Ctrl ⇧ S', 'Close file|⌘/Ctrl W', 'Quick open file|⌘/Ctrl P', 'Go to symbol in project|⌘/Ctrl T', 'Search in the folder|⌘/Ctrl ⇧ F', 'Save|⌘/Ctrl S', 'Save all|⌘/Ctrl ⌥ S', 'Rename symbol|F2', 'Fixes and refactorings|⌘/Ctrl .', 'Find references|⇧F12', 'Show flow|', 'Show editor|', 'Show / hide preview panes|⌘/Ctrl ⇧ E', 'Settings|⌘/Ctrl ,']);
  });
});
