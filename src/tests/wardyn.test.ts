import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isCapabilities, isProgress, isResult, isRunFile, type SfxEvent } from '../shared/skyflowx-contracts';
import { reduce, staleAfterEdit, type WardynView } from '../renderer/lib/wardyn';
import { WardynLink, skyflowxCommand, type Command } from '../main/skyflowx/link';

const STANDIN = path.join(__dirname, 'fixtures', 'skyflowx-standin.cjs');
const counts = { violation: 0, possible: 0, cantTell: 2, deviation: 0, pass: 0 };
const runFile = { schema: 'skyflowx.result/1', runId: 'r', level: 'T3', preview: true, fingerprint: 'f', counts, files: [{ path: 'a.c', state: 'cant_tell', reason: 'no analysis yet' }, { path: 'b.c', state: 'cant_tell', reason: 'no analysis yet' }] };

function scratch(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'wardyn-'));
}

function runLink(resolve: () => Command | null): Promise<SfxEvent[]> {
  const dir = scratch();
  const events: SfxEvent[] = [];
  return new Promise((done) => {
    const link = new WardynLink({
      resolve,
      log: () => {},
      emit: (e) => {
        events.push(e);
        if (e.type === 'result' || e.type === 'stopped' || e.type === 'missing') done(events);
      },
    });
    void link.init(dir, path.join(dir, 'data'), null);
  });
}

const standin = (mode = 'normal') => (): Command => ({ cmd: process.execPath, args: [STANDIN, '--stdio', `--mode=${mode}`] });

describe('Wardyn contracts (SB-030, SB-080)', () => {
  it('accepts the shapes skyflowx sends', () => {
    expect(isCapabilities({ protocolVersion: 1, toolVersion: '0.1.0', clangVersion: null, levels: [], methods: ['initialize'], fingerprint: { hash: 'ab' }, files: 8, preview: true })).toBe(true);
    expect(isProgress({ runId: 'r', level: 'T3', done: 1, total: 8 })).toBe(true);
    expect(isResult({ runId: 'r', level: 'T3', status: 'incomplete', reasons: ['no analysis yet'], files: ['runs/r/result.json'] })).toBe(true);
    expect(isRunFile(runFile)).toBe(true);
  });

  it('refuses what would hide a missing reason or a wrong count', () => {
    expect(isCapabilities({ protocolVersion: 2, toolVersion: '', clangVersion: null, levels: [], methods: [], fingerprint: { hash: 'ab' }, files: 0, preview: true })).toBe(false);
    expect(isProgress({ runId: 'r', level: 'T3', done: 9, total: 8 })).toBe(false);
    expect(isResult({ runId: 'r', level: 'T3', status: 'incomplete', reasons: [''], files: ['x'] })).toBe(false);
    expect(isRunFile({ ...runFile, files: [{ path: 'a.c', state: 'cant_tell', reason: '' }, runFile.files[1]] })).toBe(false);
    expect(isRunFile({ ...runFile, counts: { ...counts, pass: 1 } })).toBe(false);
  });
});

describe('Wardyn button states', () => {
  it('moves through a run, goes stale after an edit, and OFF ends a run', () => {
    let v: WardynView = { kind: 'notstarted' };
    v = reduce(v, { type: 'started', files: 8, fingerprint: 'f' });
    expect(v).toEqual({ kind: 'running', done: 0, total: 8 });
    v = reduce(v, { type: 'progress', done: 3, total: 8 });
    expect(v).toEqual({ kind: 'running', done: 3, total: 8 });
    expect(reduce(v, { type: 'off' })).toEqual({ kind: 'notstarted' });
    v = reduce(v, { type: 'result', counts, total: 8, runId: 'r', reasons: ['x'] });
    expect(v.kind).toBe('ready');
    expect(reduce(v, { type: 'off' })).toBe(v);
    expect(staleAfterEdit(v).kind).toBe('stale');
    expect(staleAfterEdit({ kind: 'notstarted' })).toEqual({ kind: 'notstarted' });
    expect(reduce(v, { type: 'stopped', reason: 'gone' })).toEqual({ kind: 'stopped', reason: 'gone' });
    expect(reduce(v, { type: 'missing' })).toEqual({ kind: 'missing' });
  });
});

describe('Wardyn link (SB-010, SB-200)', () => {
  it('finds the engine beside clangd, or where SKYFLOWX_BIN says, and nowhere else', () => {
    const dir = scratch();
    expect(skyflowxCommand(dir, {}, 'darwin')).toBeNull();
    fs.mkdirSync(path.join(dir, 'skyflowx'));
    fs.writeFileSync(path.join(dir, 'skyflowx', 'skyflowx.exe'), '');
    expect(skyflowxCommand(dir, {}, 'win32')).toEqual({ cmd: path.join(dir, 'skyflowx', 'skyflowx.exe'), args: ['--stdio'] });
    expect(skyflowxCommand(dir, { SKYFLOWX_BIN: path.join(dir, 'none') }, 'win32')).toBeNull();
  });

  it('reports a missing engine quietly', async () => {
    expect(await runLink(() => null)).toEqual([{ type: 'missing' }]);
  });

  it('runs on Init and ends with the result read through the contract', async () => {
    const events = await runLink(standin());
    expect(events.map((e) => e.type)).toEqual(['started', 'progress', 'progress', 'result']);
    expect(events.at(-1)).toMatchObject({ type: 'result', total: 2, counts: { cantTell: 2, pass: 0 } });
  });

  it('turns a result file that breaks the contract into a stopped engine, never a pass', async () => {
    const events = await runLink(standin('bad'));
    expect(events.at(-1)).toMatchObject({ type: 'stopped' });
    expect(String((events.at(-1) as { reason: string }).reason)).toContain('result contract');
  });

  it('turns a crash into a quiet stopped note (SB-200)', async () => {
    const events = await runLink(standin('crash'));
    expect(events.at(-1)?.type).toBe('stopped');
  });

  it.skipIf(!process.env.SKYFLOWX_BIN)('runs the real skyflowx when SKYFLOWX_BIN names it', async () => {
    const dir = scratch();
    fs.writeFileSync(path.join(dir, 'a.c'), 'int a(void) { return 1; }\n');
    fs.writeFileSync(path.join(dir, 'compile_commands.json'), JSON.stringify([{ directory: dir, file: 'a.c', arguments: ['cc', '-c', 'a.c'] }]));
    const events: SfxEvent[] = [];
    await new Promise<void>((done) => {
      const link = new WardynLink({ resolve: () => skyflowxCommand(dir), log: () => {}, emit: (e) => { events.push(e); if (e.type === 'result' || e.type === 'stopped') done(); } });
      void link.init(dir, path.join(path.dirname(dir), `${path.basename(dir)}-data`), null);
    });
    expect(events.at(-1)).toMatchObject({ type: 'result', total: 1, counts: { cantTell: 1, pass: 0 } });
  });
});
