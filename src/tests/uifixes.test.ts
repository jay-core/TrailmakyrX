import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { percent } from '../shared/percent';
import { matchesIn, matcher } from '../shared/search';
import { SettingsFile } from '../main/settings';
import { compareVersions } from '../shared/versions';

const src = (f: string) => fs.readFileSync(path.join(__dirname, '../renderer', f), 'utf8');

describe('one percentage rule', () => {
  it('shows 100% only when every part counts and 0% only when none does', () => {
    expect(percent(199, 200)).toBe(99);
    expect(percent(1, 1000)).toBe(1);
    expect(percent(200, 200)).toBe(100);
    expect(percent(0, 200)).toBe(0);
    expect(percent(3, 0)).toBe(0);
  });
});

describe('filtering lists', () => {
  it('a query is turned into a pattern once and reused for every name', () => {
    const re = matcher('ab')!;
    expect(matchesIn('xab ab', re)).toEqual([[1, 3], [4, 6]]);
    expect(matchesIn('ab', re, 1)).toEqual([[0, 2]]);
  });
});

describe('resetting all colours', () => {
  it('writes settings.toml once for the whole reset', () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'trailmakyrx-ui-')), 'settings.toml');
    fs.writeFileSync(f, '[colors.flow]\nnow = "#111111"\n[colors.code]\nkeyword = "#222222"\n');
    const s = new SettingsFile(f), spy = vi.spyOn(fs, 'renameSync');
    let writes = 0;
    try { s.setMany([['colors.flow.now', '#ad9b6f'], ['colors.code.keyword', '#86a8e7']]); writes = spy.mock.calls.length; } finally { spy.mockRestore(); }
    expect(writes).toBe(1);
    expect(s.settings['colors.flow.now']).toBe('#ad9b6f');
    expect(s.settings['colors.code.keyword']).toBe('#86a8e7');
  });
});

describe('versions and shared constants', () => {
  it('the compiler window and the packs read versions the same way', () => {
    expect(compareVersions('23.1.0', '22.9.9')).toBeGreaterThan(0);
    expect(compareVersions('1.10.0', '1.9.0')).toBeGreaterThan(0);
    expect(src('components/CompilerWindow.tsx')).toMatch(/compareVersions\(a, b\) > 0/);
  });
  it('the grid and the metro share one file palette', () => {
    expect(src('components/GridView.tsx')).not.toMatch(/const PAL =/);
    expect(src('components/Sequence.tsx')).not.toMatch(/const METRO =/);
  });
  it('dead code is gone: the empty unload handler, the empty smoke block and the doubled preview flag', () => {
    const app = src('App.tsx');
    expect(app).not.toMatch(/beforeunload/);
    expect(app).not.toMatch(/smoke\}>\{null\}/);
    expect(src('components/AppBar.tsx')).not.toMatch(/const previewOn =/);
  });
});
