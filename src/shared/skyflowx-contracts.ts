export const SFX_PROTOCOL = 1;

export type SfxState = 'violation' | 'possible' | 'cant_tell' | 'deviation' | 'pass';
export const SFX_STATES: readonly SfxState[] = ['violation', 'possible', 'cant_tell', 'deviation', 'pass'];

export interface SfxCounts { violation: number; possible: number; cantTell: number; deviation: number; pass: number }

export interface SfxCapabilities {
  protocolVersion: number;
  toolVersion: string;
  clangVersion: string | null;
  levels: string[];
  methods: string[];
  fingerprint: { hash: string };
  files: number;
  preview: boolean;
}

export interface SfxProgress { runId: string; level: string; done: number; total: number }

export interface SfxResult { runId?: string; level: string; status: 'complete' | 'incomplete' | 'failed'; reasons: string[]; files?: string[] }

export interface SfxRunFile {
  schema: 'skyflowx.result/1';
  runId: string;
  level: string;
  preview: boolean;
  fingerprint: string;
  counts: SfxCounts;
  files: { path: string; state: SfxState; reason?: string }[];
}

export type SfxEvent =
  | { type: 'missing' }
  | { type: 'started'; files: number; fingerprint: string }
  | { type: 'progress'; done: number; total: number }
  | { type: 'result'; counts: SfxCounts; total: number; runId: string; reasons: string[] }
  | { type: 'stopped'; reason: string }
  | { type: 'off' };

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isCount = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;
const isText = (x: unknown): x is string => typeof x === 'string';
const isTexts = (x: unknown): x is string[] => Array.isArray(x) && x.every(isText);
const filled = (x: unknown): x is string => isText(x) && x.trim().length > 0;

export function isCapabilities(x: unknown): x is SfxCapabilities {
  return isObj(x) && x.protocolVersion === SFX_PROTOCOL && isText(x.toolVersion) && (x.clangVersion === null || isText(x.clangVersion))
    && isTexts(x.levels) && isTexts(x.methods) && isObj(x.fingerprint) && filled(x.fingerprint.hash) && isCount(x.files) && typeof x.preview === 'boolean';
}

export function isProgress(x: unknown): x is SfxProgress {
  return isObj(x) && filled(x.runId) && isText(x.level) && isCount(x.done) && isCount(x.total) && x.done <= x.total;
}

export function isResult(x: unknown): x is SfxResult {
  if (!isObj(x) || !isText(x.level) || !isTexts(x.reasons)) return false;
  if (x.status !== 'complete' && x.status !== 'incomplete' && x.status !== 'failed') return false;
  if (x.status !== 'complete' && !x.reasons.some(filled)) return false;
  return x.status === 'failed' || (filled(x.runId) && isTexts(x.files) && x.files.length > 0);
}

export function isCounts(x: unknown): x is SfxCounts {
  return isObj(x) && isCount(x.violation) && isCount(x.possible) && isCount(x.cantTell) && isCount(x.deviation) && isCount(x.pass);
}

export function isRunFile(x: unknown): x is SfxRunFile {
  if (!isObj(x) || x.schema !== 'skyflowx.result/1' || !filled(x.runId) || !isText(x.level) || typeof x.preview !== 'boolean' || !filled(x.fingerprint) || !isCounts(x.counts) || !Array.isArray(x.files)) return false;
  const rows = x.files as unknown[];
  const ok = rows.every((r) => isObj(r) && filled(r.path) && SFX_STATES.includes(r.state as SfxState) && (r.state !== 'cant_tell' || filled(r.reason)));
  if (!ok) return false;
  const c = x.counts;
  const tally = (s: SfxState) => rows.filter((r) => (r as Obj).state === s).length;
  return c.violation === tally('violation') && c.possible === tally('possible') && c.cantTell === tally('cant_tell') && c.deviation === tally('deviation') && c.pass === tally('pass');
}
