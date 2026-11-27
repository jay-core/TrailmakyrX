import { describe, it, expect, vi, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LspClient, scanProject, splitCommand, writeSettingDb, headerCommand, readCompileDb } from '../main/lsp';
import { projectDrivers } from '../main/compilers';
import * as settingsFile from '../main/settings';
import { loadSettings, setSetting } from '../main/settings';

const made: string[] = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'trailmakyrx-main-')); made.push(d); return d; };
afterAll(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const posix = process.platform !== 'win32';
const until = async (ok: () => boolean, ms = 5000) => { for (const end = Date.now() + ms; !ok() && Date.now() < end;) await new Promise((r) => setTimeout(r, 20)); };
const touch = (f: string, text = '') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };

const FAKE = `
const mode = process.argv[2];
process.stderr.write('pid:' + process.pid + '\\n');
if (mode === 'stubborn') process.on('SIGTERM', () => {});
let buf = Buffer.alloc(0);
const send = (m) => { const b = Buffer.from(JSON.stringify(m)); process.stdout.write('Content-Length: ' + b.length + '\\r\\n\\r\\n'); process.stdout.write(b); };
process.stdin.on('data', (d) => {
  buf = Buffer.concat([buf, d]);
  for (;;) {
    const sep = buf.indexOf('\\r\\n\\r\\n');
    if (sep < 0) return;
    const len = Number(/Content-Length: (\\d+)/i.exec(buf.subarray(0, sep).toString())[1]);
    if (buf.length < sep + 4 + len) return;
    const msg = JSON.parse(buf.subarray(sep + 4, sep + 4 + len).toString());
    buf = buf.subarray(sep + 4 + len);
    if (msg.method === 'initialize') {
      if (mode === 'crash') { process.stdout.write('Content-Length: 400\\r\\n\\r\\n{"jsonrpc":"2.0","id":1,"res'); setTimeout(() => process.exit(3), 50); return; }
      send({ jsonrpc: '2.0', id: msg.id, result: { capabilities: { mode } } });
    } else if (msg.method === 'big') {
      const body = Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: 'x'.repeat(msg.params.size) }));
      process.stdout.write('Content-Length: ' + body.length + '\\r\\n\\r\\n');
      let i = 0;
      const step = () => { if (i >= body.length) return; process.stdout.write(body.subarray(i, i + 4096)); i += 4096; setTimeout(step, 1); };
      step();
    } else if (msg.id !== undefined && msg.method) send({ jsonrpc: '2.0', id: msg.id, result: null });
  }
});
`;
const fakeDir = tmp(), fake = touch(path.join(fakeDir, 'fake-lsp.cjs'), FAKE);
const fakeClangd = (argsFile: string) => {
  const f = path.join(tmp(), 'fake-clangd');
  fs.writeFileSync(f, `#!/bin/sh\nprintf '%s\\n' "$@" > '${argsFile}'\nexec '${process.execPath}' '${fake}' ok\n`, { mode: 0o755 });
  return f;
};

describe('the connection to clangd', () => {
  it('a server that dies halfway through a reply does not wedge the next start', async () => {
    const c = new LspClient(() => {}, () => {});
    await expect(c.startServer(process.execPath, [fake, 'crash'], fakeDir)).rejects.toThrow(/exited/);
    const r = await Promise.race([c.startServer(process.execPath, [fake, 'ok'], fakeDir), new Promise((res) => setTimeout(() => res('hung'), 4000))]);
    c.stop();
    expect(r).not.toBe('hung');
    expect((r as { capabilities: { mode: string } }).capabilities.mode).toBe('ok');
  }, 10000);

  it('a large reply that arrives in many pieces is joined once, not once per piece', async () => {
    const c = new LspClient(() => {}, () => {});
    await c.startServer(process.execPath, [fake, 'ok'], fakeDir);
    const spy = vi.spyOn(Buffer, 'concat');
    try {
      const r = await c.request('big', { size: 1 << 20 });
      expect((r as string).length).toBe(1 << 20);
      expect(spy.mock.calls.length).toBeLessThan(10);
    } finally { spy.mockRestore(); c.stop(); }
  }, 15000);

  it.runIf(posix)('stop() kills a server that ignores the polite request to end', async () => {
    let pid = 0;
    const c = new LspClient(() => {}, (l) => { const m = /pid:(\d+)/.exec(l); if (m) pid = Number(m[1]); });
    await c.startServer(process.execPath, [fake, 'stubborn'], fakeDir);
    await until(() => pid > 0);
    const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
    c.stop();
    try {
      await until(() => !alive(), 6000);
      expect(alive()).toBe(false);
    } finally { if (alive()) process.kill(pid, 'SIGKILL'); }
  }, 10000);

  it.runIf(posix)('each client keeps its own note about a database TrailmakyrX wrote, and a new start clears it', async () => {
    const d = tmp(), state = path.join(d, 'state'), args = path.join(d, 'args.txt');
    const gen = path.join(d, 'gen'), own = path.join(d, 'own');
    touch(path.join(gen, 'a.cpp'), 'int main() {}\n');
    touch(path.join(own, 'b.cpp'), 'int main() {}\n');
    touch(path.join(own, 'compile_commands.json'), JSON.stringify([{ directory: own, file: 'b.cpp', arguments: ['clang++', '-c', 'b.cpp'] }]));
    const a = new LspClient(() => {}, () => {}), b = new LspClient(() => {}, () => {});
    await a.start(fakeClangd(args), gen, [], { stateDir: state });
    await b.start(fakeClangd(args), own, [], { stateDir: state });
    expect(a.dbNote).toMatch(/wrote the build commands itself/);
    expect(b.dbNote).toBe('');
    await a.start(fakeClangd(args), own, [], { stateDir: state });
    expect(a.dbNote).toBe('');
    a.stop(); b.stop();
  }, 15000);

  it.runIf(posix)('--query-driver names the project\'s compilers only when the database is the project\'s own, as the caller says', async () => {
    const d = tmp(), args = path.join(d, 'args.txt'), proj = path.join(d, 'p');
    touch(path.join(proj, 'compile_commands.json'), JSON.stringify([{ directory: proj, file: 'a.cpp', arguments: ['g++', '-c', 'a.cpp'] }]));
    const c = new LspClient(() => {}, () => {});
    await c.start(fakeClangd(args), proj, [], { ccDir: proj, ownDb: true, drivers: () => ['/opt/x/g++'], check: true });
    const on = fs.readFileSync(args, 'utf8').split('\n');
    expect(on).toContain('--query-driver=/opt/x/g++');
    expect(on).toContain(`--compile-commands-dir=${proj}`);
    expect(on).toContain('--background-index=false');
    expect(c.ownDb).toBe(true);
    await c.start(fakeClangd(args), proj, [], { ccDir: proj, ownDb: false, drivers: () => ['/opt/x/g++'], check: true });
    expect(fs.readFileSync(args, 'utf8')).not.toMatch(/--query-driver/);
    expect(c.ownDb).toBe(false);
    c.stop();
  }, 15000);
});

describe('the project scan for a database TrailmakyrX writes itself', () => {
  it('does not hold the main process: it answers through a promise, with the same lists as before', async () => {
    const r = tmp();
    for (const f of ['a.c', 'z.cpp', 'inc.h', 'src/b.cc', 'src/b.h', 'src/deep/c.cxx', '.git/x.c', 'vendor/v.c', 'node_modules/n.c', 'include/only.hpp']) touch(path.join(r, f));
    const p = scanProject(r);
    expect(p).toBeInstanceOf(Promise);
    expect(await p).toEqual({
      sources: [path.join(r, 'a.c'), path.join(r, 'src', 'b.cc'), path.join(r, 'src', 'deep', 'c.cxx'), path.join(r, 'z.cpp')],
      headerDirs: [r, path.join(r, 'include'), path.join(r, 'src')],
      deeper: false,
    });
  });
});

describe('compile databases', () => {
  const big = () => {
    const d = tmp();
    const db = Array.from({ length: 3000 }, (_, i) => ({ directory: d, file: `src/m${i % 50}/f${i}.cpp`, arguments: ['clang++', `-DN=${i}`, '-c', `src/m${i % 50}/f${i}.cpp`] }));
    fs.writeFileSync(path.join(d, 'compile_commands.json'), JSON.stringify(db));
    return d;
  };

  it('are read from disk once while unchanged, whoever asks', () => {
    const d = big();
    const spy = vi.spyOn(fs, 'readFileSync');
    try {
      readCompileDb(d); readCompileDb(d);
      headerCommand(path.join(d, 'src', 'm7', 'Widget'), d, d);
      projectDrivers(d, d);
      expect(spy.mock.calls.filter(([f]) => String(f).endsWith('compile_commands.json')).length).toBe(1);
    } finally { spy.mockRestore(); }
  });

  it('a header borrows the nearest file\'s command in one pass over the database, the first of equals winning', () => {
    const d = big();
    readCompileDb(d);
    const spy = vi.spyOn(path, 'resolve');
    let cmd, calls = 0;
    try { cmd = headerCommand(path.join(d, 'src', 'm7', 'Widget'), d, d)!; calls = spy.mock.calls.length; } finally { spy.mockRestore(); }
    expect(cmd.compilationCommand).toContain('-DN=7');
    expect(calls).toBeLessThan(2 * 3000);
  });
});

describe('build commands on each system', () => {
  it('Windows commands keep their backslashes and use Windows quoting', () => {
    expect(splitCommand('cl.exe /c "C:\\Program Files\\x\\a.c" /IC:\\inc\\y -DS=\\"q\\"', 'win32'))
      .toEqual(['cl.exe', '/c', 'C:\\Program Files\\x\\a.c', '/IC:\\inc\\y', '-DS="q"']);
    expect(splitCommand('a "b c\\\\" d\\\\\\"e "" f', 'win32')).toEqual(['a', 'b c\\', 'd\\"e', '', 'f']);
    expect(splitCommand("x 'a b'", 'win32')).toEqual(['x', "'a", "b'"]);
  });

  it('POSIX commands are split as before', () => {
    for (const p of ['linux', 'darwin'] as const) {
      expect(splitCommand(`c++ -DNAME="a b" '-I/x y' -c f\\ g.cpp`, p)).toEqual(['c++', '-DNAME=a b', '-I/x y', '-c', 'f g.cpp']);
    }
  });

  it('flags typed for a build setting reach clangd intact on every system', () => {
    for (const [platform, cmd, file] of [['win32', 'cl.exe /c C:\\src\\a.c', 'C:\\src\\a.c'], ['linux', "clang++ -c '/src/a b.c'", '/src/a b.c'], ['darwin', 'clang++ -c /src/a.c -- extra', '/src/a.c']] as const) {
      const d = tmp();
      touch(path.join(d, 'in', 'compile_commands.json'), JSON.stringify([{ directory: d, file, command: cmd }, { directory: d, file: 'b.c', arguments: ['cc', '-c', 'b.c'] }]));
      const out = JSON.parse(fs.readFileSync(path.join(writeSettingDb(path.join(d, 'in'), ['-DNAME=a b', "-I/it's"], path.join(d, 'out'), platform), 'compile_commands.json'), 'utf8'));
      const split = platform === 'win32' ? ['cl.exe', '/c', 'C:\\src\\a.c'] : platform === 'linux' ? ['clang++', '-c', '/src/a b.c'] : ['clang++', '-c', '/src/a.c'];
      expect(out[0]).toEqual({ directory: d, file, arguments: [...split, '-DNAME=a b', "-I/it's", ...(platform === 'darwin' ? ['--', 'extra'] : [])] });
      expect(out[1].arguments).toEqual(['cc', '-c', 'b.c', '-DNAME=a b', "-I/it's"]);
    }
  });
});

describe('writing one setting into settings.toml', () => {
  const ok = (text: string) => { const r = loadSettings(text); expect(r.problems).toEqual([]); return r.settings; };

  it('replaces a value written over several lines, keeping the lines around it', () => {
    const out = setSetting('[clangd]\nargs = [\n  "--x",\n  "--y", # two\n]\npath = "auto"\n', 'clangd.args', ['--z']);
    expect(ok(out)['clangd.args']).toEqual(['--z']);
    expect(ok(out)['clangd.path']).toBe('auto');
  });

  it('finds keys written with dots, at the top or inside a table', () => {
    const top = setSetting('font.size = 14\n', 'font.size', 16);
    expect(ok(top)['font.size']).toBe(16);
    expect(top.match(/size/g)).toHaveLength(1);
    const inner = setSetting('[font]\npreview.scale = 1\n', 'font.preview.scale', 1.2);
    expect(ok(inner)['font.preview.scale']).toBe(1.2);
    expect(inner.match(/scale/g)).toHaveLength(1);
  });

  it('reads a backslash in a \'literal\' string as a plain character, so the comment after it stays', () => {
    const out = setSetting("[clangd]\npath = 'C:\\tools\\' # mine\n", 'clangd.path', 'auto');
    expect(out).toContain('path = "auto"');
    expect(out).toContain('# mine');
  });

  it('refuses to write when the result would not read back, leaving the text unchanged for the caller to report', () => {
    expect(() => setSetting('[font]\nsize = 14\nbroken = = 1\n', 'font.size', 16)).toThrow(/unchanged/);
  });

  it('a settings file reloads only when its text changed, so one change is applied once', () => {
    const d = tmp(), f = path.join(d, 'settings.toml');
    fs.writeFileSync(f, '[font]\nsize = 14\n');
    const s = new settingsFile.SettingsFile(f);
    expect(s.settings['font.size']).toBe(14);
    expect(s.reload()).toBe(false);
    s.set('font.size', 15);
    expect(s.settings['font.size']).toBe(15);
    expect(s.reload()).toBe(false);
    fs.writeFileSync(f, '[font]\nsize = 18\n');
    expect(s.reload()).toBe(true);
    expect(s.settings['font.size']).toBe(18);
  });
});
