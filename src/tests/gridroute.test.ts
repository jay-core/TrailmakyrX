import { describe, it, expect } from 'vitest';
import { routeAll, sidesOf, sideOrder, segmentsOf, overlaps, freeSpot, spotsAround, trackOffsets, TRACK, HEAD, type Grid, type Want, type Box, type Pt } from '../shared/gridroute';

const W = 40, H = 20, G = 2;
const cell = (i: number, j: number): Box => ({ x: i * (W + G), y: j * (H + G), w: W, h: H });
const at = (i: number, j: number, k = 0): Box => { const c = cell(i, j); return { x: c.x + 4 + k * 16, y: c.y + 3, w: 14, h: 14 }; };
const grid = (nc: number, nr: number, filled: [number, number][]): Grid => { const f = new Set(filled.map(([i, j]) => `${i},${j}`)); return { nc, nr, filled: (i, j) => f.has(`${i},${j}`), cell }; };
const want = (kind: Want['kind'], a: [number, number], b: [number, number], ka = 0, kb = 0): Want => ({ kind, from: { i: a[0], j: a[1], at: at(a[0], a[1], ka) }, to: { i: b[0], j: b[1], at: at(b[0], b[1], kb) } });
const orthogonal = (pts: Pt[]) => pts.every((p, k) => k === 0 || Math.abs(p.x - pts[k - 1].x) < 1e-9 || Math.abs(p.y - pts[k - 1].y) < 1e-9);
const crosses = (pts: Pt[], squares: [number, number][]) => segmentsOf(pts, 0).some((s) => squares.some(([i, j]) => overlaps(s, cell(i, j))));

describe('grid arrow sides', () => {
  it('inputs and readers leave the right and enter the left; calls enter the right', () => {
    expect(sidesOf('in')).toEqual({ exit: 'right', enter: 'left' });
    expect(sidesOf('out')).toEqual({ exit: 'right', enter: 'left' });
    expect(sidesOf('call')).toEqual({ exit: 'right', enter: 'right' });
  });
  it('falls back to top, then bottom, and takes the opposite side last', () => {
    expect(sideOrder('right')).toEqual(['right', 'top', 'bottom', 'left']);
    expect(sideOrder('left')).toEqual(['left', 'top', 'bottom', 'right']);
  });
});

describe('grid arrow routes', () => {
  it('an input along a free row ends 1 px outside the left side, level with the step', () => {
    const filled: [number, number][] = [[0, 0], [3, 0]], [r] = routeAll(grid(4, 1, filled), [want('in', [0, 0], [3, 0])]);
    expect(r).not.toBeNull();
    const a = r!.pts[0], b = r!.pts[r!.pts.length - 1];
    expect(a).toEqual({ x: cell(0, 0).x + W + 1, y: at(0, 0).y + 7 });
    expect(b).toEqual({ x: cell(3, 0).x - 1, y: at(3, 0).y + 7 });
    expect(orthogonal(r!.pts)).toBe(true);
    expect(crosses(r!.pts, filled)).toBe(false);
  });
  it('a call ends 1 px outside the right side of the called square', () => {
    const filled: [number, number][] = [[0, 2], [2, 0]], [r] = routeAll(grid(4, 3, filled), [want('call', [0, 2], [2, 0])]);
    expect(r!.enter).toBe('right');
    expect(r!.pts[r!.pts.length - 1].x).toBe(cell(2, 0).x + W + 1);
    expect(orthogonal(r!.pts)).toBe(true);
    expect(crosses(r!.pts, filled)).toBe(false);
  });
  it('goes around a filled square instead of through it', () => {
    const filled: [number, number][] = [[0, 1], [2, 1], [4, 1]], [r] = routeAll(grid(5, 3, filled), [want('in', [0, 1], [4, 1])]);
    expect(r).not.toBeNull();
    expect(crosses(r!.pts, filled)).toBe(false);
    expect(orthogonal(r!.pts)).toBe(true);
  });
  it('two steps in one square: leaves its right side and comes back into its left side', () => {
    const filled: [number, number][] = [[2, 2]], [r] = routeAll(grid(5, 5, filled), [want('in', [2, 2], [2, 2], 0, 1)]);
    expect(r).not.toBeNull();
    expect(r!.exit).toBe('right');
    expect(r!.enter).toBe('left');
    expect(crosses(r!.pts, filled)).toBe(false);
  });
  it('keeps the kind\'s sides whenever the cell on that side is free, even when the way round is longer', () => {
    const filled: [number, number][] = [[0, 0], [1, 1]], [r] = routeAll(grid(3, 3, filled), [want('in', [0, 0], [1, 1])]);
    expect(r).not.toBeNull();
    expect(r!.exit).toBe('right');
    expect(r!.enter).toBe('left');
    expect(crosses(r!.pts, filled)).toBe(false);
    expect(orthogonal(r!.pts)).toBe(true);
  });
  it('two calls leaving one side of a square start on separate tracks and still end level with their steps', () => {
    const filled: [number, number][] = [[0, 2], [3, 0], [3, 4]], w1 = want('call', [0, 2], [3, 0]), w2 = want('call', [0, 2], [3, 4]);
    const [a, b] = routeAll(grid(5, 5, filled), [w1, w2]);
    expect(a!.pts[0].y).not.toBe(b!.pts[0].y);
    expect(a!.pts[0].x).toBe(b!.pts[0].x);
    expect(a!.pts[a!.pts.length - 1].y).toBe(at(3, 0).y + 7);
    expect(b!.pts[b!.pts.length - 1].y).toBe(at(3, 4).y + 7);
    expect(crosses(a!.pts, filled) || crosses(b!.pts, filled)).toBe(false);
  });
  it('several calls into one square whose numbers sit side by side each end above their own number', () => {
    const filled: [number, number][] = [[0, 0], [2, 2]], ws = [0, 1, 2].map((k) => want('call', [0, 0], [2, 2], 0, k));
    const rs = routeAll(grid(4, 4, filled), ws), ends = rs.map((r) => r!.pts[r!.pts.length - 1]);
    expect(rs.every((r) => r!.enter === 'top')).toBe(true);
    expect(ends.map((e) => e.y)).toEqual([cell(2, 2).y - 1, cell(2, 2).y - 1, cell(2, 2).y - 1]);
    expect(new Set(ends.map((e) => e.x)).size).toBe(3);
    expect(ends.map((e) => e.x)).toEqual([0, 1, 2].map((k) => at(2, 2, k).x + 7));
  });
  it('neighbouring squares with no room between them use top or bottom sides', () => {
    const filled: [number, number][] = [[0, 1], [1, 1]], [r] = routeAll(grid(3, 3, filled), [want('in', [0, 1], [1, 1])]);
    expect(r).not.toBeNull();
    expect(['top', 'bottom']).toContain(r!.exit);
    expect(['top', 'bottom']).toContain(r!.enter);
    expect(crosses(r!.pts, filled)).toBe(false);
  });
  it('a second arrow between the same squares never runs on the first one\'s line', () => {
    const filled: [number, number][] = [[0, 0], [4, 3]], w = want('in', [0, 0], [4, 3]), [a, b] = routeAll(grid(5, 4, filled), [w, w]);
    const middle = (p: Pt[]) => { const s: [Pt, Pt][] = []; for (let k = 2; k < p.length - 1; k++) s.push([p[k - 1], p[k]]); return s; };
    const shared = (s: [Pt, Pt], t: [Pt, Pt]) => {
      const sv = s[0].x === s[1].x, tv = t[0].x === t[1].x;
      if (sv !== tv) return false;
      if (sv) return s[0].x === t[0].x && Math.min(s[0].y, s[1].y) < Math.max(t[0].y, t[1].y) && Math.min(t[0].y, t[1].y) < Math.max(s[0].y, s[1].y);
      return s[0].y === t[0].y && Math.min(s[0].x, s[1].x) < Math.max(t[0].x, t[1].x) && Math.min(t[0].x, t[1].x) < Math.max(s[0].x, s[1].x);
    };
    expect(middle(a!.pts).some((s) => middle(b!.pts).some((t) => shared(s, t)))).toBe(false);
    expect(TRACK).toBeGreaterThan(0);
  });
  it('from a column heading: comes down a free column and enters a called square on its right side', () => {
    const filled: [number, number][] = [[0, 0], [0, 1], [0, 2]], w: Want = { kind: 'call', from: { i: 0, j: -1, at: cell(0, 0) }, to: { i: 0, j: 2, at: at(0, 2) } };
    const [r] = routeAll(grid(3, 3, filled), [w]);
    expect(r).not.toBeNull();
    expect(r!.enter).toBe('right');
    expect(r!.pts[0].y).toBe(cell(0, 0).y - 2);
    expect(r!.pts[r!.pts.length - 1]).toEqual({ x: cell(0, 2).x + W + 1, y: at(0, 2).y + 7 });
    expect(crosses(r!.pts, filled)).toBe(false);
    expect(orthogonal(r!.pts)).toBe(true);
  });
  it('two steps in one square with no free cell around it: a short loop over its top edge', () => {
    const [r] = routeAll(grid(1, 1, [[0, 0]]), [want('call', [0, 0], [0, 0], 0, 1)]);
    expect(r).not.toBeNull();
    expect(r!.pts).toEqual([{ x: at(0, 0).x + 7, y: -1 }, { x: at(0, 0).x + 7, y: -6 }, { x: at(0, 0, 1).x + 7, y: -6 }, { x: at(0, 0, 1).x + 7, y: -1 }]);
  });
  it('returns nothing when the target is walled in', () => {
    const filled: [number, number][] = [[0, 0], [2, 1], [1, 1], [3, 1], [2, 0], [2, 2]];
    expect(routeAll(grid(4, 3, filled), [want('in', [0, 0], [2, 1])])[0]).toBeNull();
  });
});

describe('track spacing from the space available', () => {
  it('two overlapping runs on one line take the middle track and the next one', () => {
    expect(trackOffsets([{ line: 'v1', from: 0, to: 3, width: 40 }, { line: 'v1', from: 2, to: 5, width: 40 }])).toEqual([0, TRACK]);
  });
  it('a run fixed to its end keeps the middle; an overlapping free run moves off it', () => {
    expect(trackOffsets([{ line: 'h1', from: 2, to: 6, width: 40 }, { line: 'h1', from: 0, to: 3, width: 40, fixed: true }])).toEqual([TRACK, 0]);
  });
  it('runs that do not overlap share the middle track', () => {
    expect(trackOffsets([{ line: 'h2', from: 0, to: 1, width: 20 }, { line: 'h2', from: 3, to: 4, width: 20 }])).toEqual([0, 0]);
  });
  it('many runs on one line keep equal spacing that never leaves the line', () => {
    const n = 20, width = 24, offs = trackOffsets(Array.from({ length: n }, () => ({ line: 'v9', from: 0, to: 5, width })));
    const sorted = [...offs].sort((a, b) => a - b), gaps = sorted.slice(1).map((v, k) => Math.round((v - sorted[k]) * 1000) / 1000);
    expect(new Set(gaps).size).toBe(1);
    expect(gaps[0]).toBeLessThanOrEqual(TRACK);
    expect(Math.max(...offs.map(Math.abs))).toBeLessThanOrEqual(width / 2 - HEAD);
  });
  it('lines are spaced independently', () => {
    expect(trackOffsets([{ line: 'v1', from: 0, to: 3, width: 40 }, { line: 'v2', from: 0, to: 3, width: 40 }])).toEqual([0, 0]);
  });
});

describe('label spots', () => {
  it('tries the asked side first and skips spots that cover something', () => {
    const sq = cell(2, 2), tries = spotsAround(sq, at(2, 2), 18, 14, 'left');
    expect(tries[0].x + tries[0].w).toBe(sq.x - 4);
    const area: Box = { x: 0, y: 0, w: 500, h: 500 };
    expect(freeSpot(tries, [], area)).toEqual(tries[0]);
    expect(freeSpot(tries, [tries[0]], area)).toEqual(tries[1]);
    expect(freeSpot(tries, tries, area)).toBeNull();
  });
});
