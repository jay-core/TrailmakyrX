import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { moveOldData } from '../main/datadir';
import { manifestIn, readPacks, removePack, MANIFEST } from '../main/packs';

const made: string[] = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'trailmakyrx-rename-')); made.push(d); return d; };
afterAll(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

describe('data kept under the old name', () => {
  it('the old app-data folder is moved to the new name, with everything in it', () => {
    const app = tmp();
    fs.mkdirSync(path.join(app, 'SkyCodeX', 'state'), { recursive: true });
    fs.writeFileSync(path.join(app, 'SkyCodeX', 'settings.toml'), 'a = 1\n');
    expect(moveOldData(app)).toBe(true);
    expect(fs.existsSync(path.join(app, 'SkyCodeX'))).toBe(false);
    expect(fs.readFileSync(path.join(app, 'TrailmakyrX', 'settings.toml'), 'utf8')).toBe('a = 1\n');
    expect(fs.existsSync(path.join(app, 'TrailmakyrX', 'state'))).toBe(true);
  });
  it('never touches a new folder that already exists, and does nothing when there is no old one', () => {
    const app = tmp();
    fs.mkdirSync(path.join(app, 'SkyCodeX'));
    fs.mkdirSync(path.join(app, 'TrailmakyrX'));
    fs.writeFileSync(path.join(app, 'TrailmakyrX', 'settings.toml'), 'new\n');
    expect(moveOldData(app)).toBe(false);
    expect(fs.readFileSync(path.join(app, 'TrailmakyrX', 'settings.toml'), 'utf8')).toBe('new\n');
    expect(moveOldData(tmp())).toBe(false);
  });
  it('a move that fails leaves the old folder and reports false', () => {
    expect(moveOldData('/x', (p) => p.endsWith('SkyCodeX'), () => { throw new Error('busy'); })).toBe(false);
  });
});

describe('packs installed under the old name', () => {
  const pack = (dir: string, id: string, file: string) => {
    fs.mkdirSync(path.join(dir, id), { recursive: true });
    fs.writeFileSync(path.join(dir, id, file), JSON.stringify({ id, kind: 'clangd', version: '1', name: id }));
  };
  it('are listed and can be removed like new ones', () => {
    const dir = tmp();
    pack(dir, 'old', 'skycodex-pack.json');
    pack(dir, 'new', MANIFEST);
    expect(MANIFEST).toBe('trailmakyrx-pack.json');
    expect(readPacks(dir).packs.map((p) => p.id).sort()).toEqual(['new', 'old']);
    expect(manifestIn(path.join(dir, 'old'))).toBe(path.join(dir, 'old', 'skycodex-pack.json'));
    removePack(dir, 'old');
    expect(fs.existsSync(path.join(dir, 'old'))).toBe(false);
  });
  it('a folder with neither manifest is not a pack', () => {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, 'x'));
    expect(manifestIn(path.join(dir, 'x'))).toBeNull();
    expect(readPacks(dir).packs).toEqual([]);
  });
});
