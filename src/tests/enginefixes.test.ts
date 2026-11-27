import { describe, it, expect, vi } from 'vitest';
import path from 'node:path';
import { loadFixture } from './flowrun.fixture';
import { buildSeq, findings, stepFacts } from '../shared/flowseq';
import { parseCpp, loopsAt, offsetOf, lineOf } from '../shared/flowcore';
import { callAt, resultOf } from '../shared/metrofacts';
import * as flowrun from '../shared/flowrun';
import { unclosed } from '../shared/flowpairs';
import { effects } from '../shared/flowfacts';
import type { AstNode, FlowNode, Target } from '../shared/flowrun';
import { routeAll, type Grid, type Box } from '../shared/gridroute';

const ROOT = path.join(__dirname, '../..');

describe('findings headings', () => {
  it('a lock, memory or file left open is headed as such, not "result unused"', () => {
    const { infos, run } = loadFixture(path.join(ROOT, 'src/tests/fixtures/pairs-flow.json'), path.join(ROOT, 'samples/pairs'));
    const r = run([...infos.keys()].find((k) => infos.get(k)!.name === 'main')!), s = buildSeq(r);
    const f = findings(r).find((x) => x.kind === 'pair')!, row = f.rows.find((x) => s.itemOf[x] >= 0)!;
    const heads = stepFacts(s, s.itemOf[row], {}).filter((x) => x.text === f.text).map((x) => x.head);
    expect(heads).toEqual(['left open']);
  });
});

describe('brackets inside quotes', () => {
  it('a loop condition, a call and a result read past quoted brackets', () => {
    const text = "void f(char *p) {\n  while (*p != ')') { p++; }\n}\n";
    expect(loopsAt(parseCpp(text), text, text.indexOf('p++'), 'f').map((l) => l.label)).toEqual(["while *p != ')'"]);
    expect(callAt('  if (strcmp(a, ")") == 0) x();', 6, 'strcmp')).toBe('strcmp(a, ")")');
    expect(resultOf('log(")", ', ')')).toEqual({ text: '→ argument of log', tone: '' });
  });
});

describe('line positions', () => {
  it('are found through one index per text, with the same answers as before', () => {
    const text = Array.from({ length: 2000 }, (_, i) => `line ${i}`).join('\n');
    const old = (l: number, ch: number) => { let off = 0; for (let k = 0; k < l; k++) { const i = text.indexOf('\n', off); if (i < 0) return text.length; off = i + 1; } return off + ch; };
    for (const [l, ch] of [[0, 0], [5, 2], [1999, 3], [2500, 1]]) expect(offsetOf(text, l, ch)).toBe(old(l, ch));
    expect(lineOf(text, offsetOf(text, 1234, 2))).toBe(1234);
    const spy = vi.spyOn(String.prototype, 'indexOf');
    let n = 0;
    try { for (let k = 0; k < 2000; k++) offsetOf(text, 1999, 0); n = spy.mock.calls.length; } finally { spy.mockRestore(); }
    expect(n).toBeLessThan(5000);
  });
});

describe('placing call sites in a syntax tree', () => {
  it('finds the smallest node holding a range like a full scan does, last of equals winning', () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    const n = 3000, s = new Float64Array(n), e = new Float64Array(n), len = new Float64Array(n), has = new Uint8Array(n);
    for (let i = 0; i < n; i++) { s[i] = rnd(5000); e[i] = s[i] + rnd(400); len[i] = e[i] - s[i]; has[i] = rnd(10) ? 1 : 0; }
    const covers = new flowrun.Covers(s, e, len, has);
    for (let q = 0; q < 500; q++) {
      const rs = rnd(5200), re = rs + rnd(30);
      let best = -1, size = Infinity;
      for (let i = 0; i < n; i++) if (has[i] && s[i] <= rs && re <= e[i] && len[i] <= size) { best = i; size = len[i]; }
      expect(covers.smallest(rs, re)).toBe(best);
    }
  });
});

describe('locks taken inside a loop with a switch', () => {
  const T = (name: string): Target => ({ key: name, name, project: false, ctor: false, container: '' });
  const call = (name: string, line: number): FlowNode => ({ t: 'call', to: T(name), at: { line, character: 2 }, args: ['&m'] });
  it('a break inside the switch leaves only the switch, so the unlock after it runs', () => {
    const body: FlowNode[] = [{
      t: 'loop', kind: 'while', text: 'while (run)', line: 1, count: null, once: [], each: [
        call('pthread_mutex_lock', 2),
        { t: 'branch', kind: 'switch', text: 'switch (k)', line: 3, cond: [], arms: [
          { label: 'case 1', line: 4, body: [{ t: 'branch', kind: 'if', text: 'if (x)', line: 5, cond: [], arms: [{ label: 'then', line: 5, body: [{ t: 'stmt', kind: 'break', line: 5, text: 'break;', body: [] }] }] }] },
          { label: 'default', line: 6, body: [] },
        ] },
        call('pthread_mutex_unlock', 8),
      ],
    }];
    expect(unclosed(body)).toEqual([]);
  });
});

describe('globals a function touches', () => {
  it('counts writes to a pointer to const, skipping only variables that cannot change', () => {
    const g = (name: string, type: string) => ({ kind: 'DeclRef', role: 'expression', detail: name, arcana: `DeclRefExpr <col:3> '${type}' lvalue Var 0x1 '${name}' '${type}'` }) as AstNode;
    const set = (lhs: AstNode) => ({ kind: 'BinaryOperator', detail: '=', children: [lhs, { kind: 'IntegerLiteral' } as AstNode] }) as AstNode;
    const fn = { kind: 'Function', arcana: "FunctionDecl <line:1:1> f 'void ()'", children: [{ kind: 'Compound', children: [set(g('name', 'const char *')), set(g('limit', 'const int')), set(g('fixed', 'char *const')), set(g('ptr', 'int *'))] }] } as AstNode;
    expect(effects(fn, '').globalWrites).toEqual(['name', 'ptr']);
  });
});

describe('grid arrows', () => {
  it('one router search buffer serves every arrow', () => {
    const cell = (i: number, j: number): Box => ({ x: i * 42, y: j * 22, w: 40, h: 20 });
    const ends = new Set(Array.from({ length: 20 }, (_, k) => [`${1 + k},1`, `${30 - k},30`]).flat());
    const g: Grid = { nc: 40, nr: 40, filled: (i, j) => ends.has(`${i},${j}`), cell };
    const at = (i: number, j: number) => ({ i, j, at: { x: cell(i, j).x + 4, y: cell(i, j).y + 3, w: 14, h: 14 } });
    const wants = Array.from({ length: 20 }, (_, k) => ({ kind: 'call' as const, from: at(1 + k, 1), to: at(30 - k, 30) }));
    const Real = Float64Array;
    let made = 0;
    globalThis.Float64Array = class extends Real { constructor(...a: unknown[]) { super(...(a as [number])); made++; } } as never;
    try { expect(routeAll(g, wants).filter(Boolean).length).toBeGreaterThan(0); } finally { globalThis.Float64Array = Real; }
    expect(made).toBeLessThanOrEqual(1);
  });
});
