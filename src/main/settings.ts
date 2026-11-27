import fs from 'node:fs';
import { parse } from 'smol-toml';
import { atomicWrite } from './files';
import { SETTINGS, SettingDef, SettingProblem, Settings, defaults, validate, RETIRED } from '../shared/settings-schema';

const BY_KEY = new Map(SETTINGS.map((d) => [d.key, d]));

function flatten(obj: Record<string, unknown>, prefix = '', out: Record<string, unknown> = {}): Record<string, unknown> {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v) && !BY_KEY.has(key)) flatten(v as Record<string, unknown>, key, out);
    else out[key] = v;
  }
  return out;
}

const plainKey = (k: string) => k.split('.').map((p) => p.trim().replace(/^"(.*)"$|^'(.*)'$/, '$1$2')).join('.');

export function lineOf(text: string, key: string): number {
  const lines = text.split('\n');
  let current = '';
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(/^\s*\[([^\]]+)\]/);
    if (h) { current = plainKey(h[1]); continue; }
    const m = lines[i].match(/^\s*([\w\-."' ]+?)\s*=/);
    if (m && (current ? `${current}.${plainKey(m[1])}` : plainKey(m[1])) === key) return i + 1;
  }
  return 0;
}

export interface LoadResult {
  settings: Settings;
  problems: SettingProblem[];
}

export function loadSettings(text: string): LoadResult {
  const settings = defaults();
  const problems: SettingProblem[] = [];
  let raw: Record<string, unknown>;
  try {
    raw = flatten(parse(text) as Record<string, unknown>);
  } catch (e) {
    const err = e as { line?: number; message: string };
    problems.push({ key: '', line: err.line ?? 0, message: `settings.toml can't be read (${err.message.split('\n')[0]}); all defaults are in use` });
    return { settings, problems };
  }
  for (const [key, value] of Object.entries(raw)) {
    const def = BY_KEY.get(key);
    if (!def) { if (!RETIRED.test(key)) problems.push({ key, line: lineOf(text, key), message: `unknown setting "${key}" — ignored` }); continue; }
    const r = validate(def, value);
    if (r.ok) settings[key] = r.value;
    else problems.push({ key, line: lineOf(text, key), message: `${key} ${r.message}; using ${JSON.stringify(def.default)}` });
  }
  return { settings, problems };
}

function tomlValue(v: unknown): string {
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map((x) => JSON.stringify(x)).join(', ') + ']';
  return String(v);
}

function valueSpan(text: string, from: number): [number, number] {
  let i = text.indexOf('=', from) + 1;
  while (text[i] === ' ' || text[i] === '\t') i++;
  const start = i;
  let depth = 0;
  for (; i < text.length; i++) {
    const c = text[i];
    if (text.startsWith('"""', i) || text.startsWith("'''", i)) {
      const q = text.slice(i, i + 3);
      for (i += 3; i < text.length && !text.startsWith(q, i); i++) if (q === '"""' && text[i] === '\\') i++;
      i += 2;
    } else if (c === '"') {
      for (i++; i < text.length && text[i] !== '"' && text[i] !== '\n'; i++) if (text[i] === '\\') i++;
    } else if (c === "'") {
      for (i++; i < text.length && text[i] !== "'" && text[i] !== '\n'; i++);
    } else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') depth--;
    else if (c === '#') {
      if (depth <= 0) break;
      while (i + 1 < text.length && text[i + 1] !== '\n') i++;
    } else if (c === '\n' && depth <= 0) break;
  }
  let end = Math.min(i, text.length);
  while (end > start && /\s/.test(text[end - 1])) end--;
  return [start, end];
}

function edited(text: string, key: string, value: unknown): string {
  const lines = text.split('\n');
  const ln = lineOf(text, key);
  const name = key.slice(key.lastIndexOf('.') + 1);
  if (ln) {
    const lineStart = lines.slice(0, ln - 1).reduce((n, l) => n + l.length + 1, 0);
    const [s, e] = valueSpan(text, lineStart);
    const v = tomlValue(value);
    const eol = text.indexOf('\n', e) < 0 ? text.length : text.indexOf('\n', e);
    const pad = text.slice(e, eol).match(/^\s*/)![0];
    const rest = text.slice(e + pad.length, eol);
    const oneLine = !text.slice(s, e).includes('\n');
    const newPad = rest ? ' '.repeat(oneLine ? Math.max(1, e - s + pad.length - v.length) : 1) : '';
    return text.slice(0, s) + v + (rest ? newPad + rest : '') + text.slice(eol);
  }
  const section = key.slice(0, key.lastIndexOf('.'));
  const header = lines.findIndex((l) => { const h = l.match(/^\s*\[([^\]]+)\]/); return !!h && plainKey(h[1]) === section; });
  const entry = `${name} = ${tomlValue(value)}`;
  if (header >= 0) { lines.splice(header + 1, 0, entry); return lines.join('\n'); }
  return text.replace(/\n*$/, '\n') + `\n[${section}]\n${entry}\n`;
}

export function setSetting(text: string, key: string, value: unknown): string {
  const def: SettingDef | undefined = BY_KEY.get(key);
  if (!def) throw new Error(`unknown setting ${key}`);
  const r = validate(def, value);
  if (!r.ok) throw new Error(`${key} ${r.message}`);
  const out = edited(text, key, value);
  let back: unknown;
  try { back = flatten(parse(out) as Record<string, unknown>)[key]; } catch { back = undefined; }
  if (JSON.stringify(back) !== JSON.stringify(value)) throw new Error(`${key} could not be written without breaking settings.toml, so the file is unchanged`);
  return out;
}

export class SettingsFile {
  private text = '';
  settings: Settings = defaults();
  problems: SettingProblem[] = [];
  constructor(readonly file: string) { this.reload(true); }
  reload(force = false): boolean {
    const text = fs.readFileSync(this.file, 'utf8');
    if (!force && text === this.text) return false;
    this.text = text;
    ({ settings: this.settings, problems: this.problems } = loadSettings(text));
    return true;
  }
  set(key: string, value: unknown): void { this.setMany([[key, value]]); }
  setMany(pairs: [string, unknown][]): void {
    atomicWrite(this.file, pairs.reduce((text, [k, v]) => setSetting(text, k, v), fs.readFileSync(this.file, 'utf8')));
    this.reload();
  }
}
