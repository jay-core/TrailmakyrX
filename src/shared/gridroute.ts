import { pushTo } from './maps';
export type Kind = 'in' | 'out' | 'call';
export type Side = 'left' | 'right' | 'top' | 'bottom';
export interface Pt { x: number; y: number }
export interface Box { x: number; y: number; w: number; h: number }
export interface Grid { nc: number; nr: number; filled: (i: number, j: number) => boolean; cell: (i: number, j: number) => Box }
export interface End { i: number; j: number; at: Box }
export interface Want { kind: Kind; from: End; to: End }
export interface Route { pts: Pt[]; exit: Side; enter: Side }

export const OUTSIDE = 1, TRACK = 3, BEND = 3, OTHER_SIDE = 12, REUSE = 1, LOOP = 6, HEAD = 6;
const STEP: Record<Side, [number, number]> = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
const DIRS: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const ENTERED: Side[] = ['left', 'top', 'right', 'bottom'];

export function sidesOf(kind: Kind): { exit: Side; enter: Side } {
  return kind === 'call' ? { exit: 'right', enter: 'right' } : { exit: 'right', enter: 'left' };
}

export function sideOrder(pref: Side): Side[] {
  const opposite: Side = pref === 'left' ? 'right' : pref === 'right' ? 'left' : pref === 'top' ? 'bottom' : 'top';
  return [pref, 'top', 'bottom', 'left', 'right'].filter((s, k, all) => all.indexOf(s) === k && s !== opposite).concat(opposite) as Side[];
}

export function port(sq: Box, at: Box, side: Side): Pt {
  const mx = at.x + at.w / 2, my = at.y + at.h / 2;
  return side === 'left' ? { x: sq.x - OUTSIDE, y: my } : side === 'right' ? { x: sq.x + sq.w + OUTSIDE, y: my } : side === 'top' ? { x: mx, y: sq.y - OUTSIDE } : { x: mx, y: sq.y + sq.h + OUTSIDE };
}

const inside = (g: Grid, i: number, j: number) => i >= 0 && j >= 0 && i < g.nc && j < g.nr;

let scratch: { n: number; gen: number; seen: Int32Array; dist: Float64Array; prev: Int32Array; exitOf: Int8Array } | null = null;

function search(g: Grid, w: Want, used: Uint16Array, exits: Side[], enters: Side[]): { cells: [number, number][]; exit: Side; enter: Side } | null {
  const N = g.nc * g.nr * 4;
  if (!scratch || scratch.n < N) scratch = { n: N, gen: 0, seen: new Int32Array(N), dist: new Float64Array(N), prev: new Int32Array(N), exitOf: new Int8Array(N) };
  if (++scratch.gen > 1e9) { scratch.seen.fill(0); scratch.gen = 1; }
  const { seen, dist: D, prev, exitOf } = scratch, gen = scratch.gen;
  const dist = (st: number) => (seen[st] === gen ? D[st] : Infinity);
  const reach = (st: number, c: number, from: number, rank: number) => { seen[st] = gen; D[st] = c; prev[st] = from; exitOf[st] = rank; push(c, st); };
  const fromHead = w.from.j < 0;
  const heap: [number, number][] = [];
  const push = (c: number, s: number) => { heap.push([c, s]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  const free = (i: number, j: number) => inside(g, i, j) && !g.filled(i, j);
  if (fromHead) for (let k = 0; k < g.nc; k++) {
    if (!free(k, 0)) continue;
    const st = k * 4 + 1, c = 1 + Math.abs(k - w.from.i) + (k === w.from.i ? 0 : BEND);
    if (c < dist(st)) reach(st, c, -2, 0);
  }
  else exits.forEach((s, rank) => {
    const [dx, dy] = STEP[s], i = w.from.i + dx, j = w.from.j + dy;
    if (!free(i, j)) return;
    const d = DIRS.findIndex(([a, b]) => a === dx && b === dy), st = (j * g.nc + i) * 4 + d, c = 1 + (rank ? OTHER_SIDE + rank : 0);
    if (c < dist(st)) reach(st, c, -2, rank);
  });
  let best = Infinity, bestState = -1, bestEnter: Side = enters[0];
  while (heap.length) {
    const [c, st] = pop();
    if (c > dist(st) || c >= best) continue;
    const cell = st >> 2, d = st & 3, i = cell % g.nc, j = (cell / g.nc) | 0;
    for (let e = 0; e < 4; e++) {
      if (e === (d + 2) % 4) continue;
      const ni = i + DIRS[e][0], nj = j + DIRS[e][1], turn = e === d ? 0 : BEND;
      if (ni === w.to.i && nj === w.to.j) {
        const side = ENTERED[e], rank = enters.indexOf(side), total = c + 1 + turn + (rank ? OTHER_SIDE + rank : 0);
        if (rank >= 0 && total < best) { best = total; bestState = st; bestEnter = side; }
        continue;
      }
      if (!free(ni, nj)) continue;
      const ns = (nj * g.nc + ni) * 4 + e, cost = c + 1 + turn + used[(nj * g.nc + ni) * 2 + (e % 2)] * REUSE;
      if (cost < dist(ns)) reach(ns, cost, st, exitOf[st]);
    }
  }
  if (bestState < 0) return null;
  const cells: [number, number][] = [];
  let first = bestState;
  for (let x = bestState; x >= 0; x = prev[x]) { const ce = x >> 2; cells.push([ce % g.nc, (ce / g.nc) | 0]); first = x; }
  return { cells: cells.reverse(), exit: fromHead ? 'bottom' : exits[exitOf[first]], enter: bestEnter };
}

interface Run { h: boolean; cells: [number, number][] }

function runsOf(cells: [number, number][], exit: Side, enter: Side): Run[] {
  const steps: [number, number][] = [STEP[exit]];
  for (let k = 1; k < cells.length; k++) steps.push([cells[k][0] - cells[k - 1][0], cells[k][1] - cells[k - 1][1]]);
  const [ex, ey] = STEP[enter];
  steps.push([-ex, -ey]);
  const runs: Run[] = [];
  steps.forEach(([dx], k) => {
    const h = dx !== 0, last = runs[runs.length - 1], c = k < cells.length ? [cells[k]] : [];
    if (last && last.h === h) last.cells.push(...c); else runs.push({ h, cells: [...c] });
  });
  return runs;
}

export function trackOffsets(spans: { line: string; from: number; to: number; width: number; fixed?: boolean }[]): number[] {
  const byLine = new Map<string, number[]>();
  spans.forEach((s, n) => pushTo(byLine, s.line, n));
  const out = new Array<number>(spans.length).fill(0);
  const slot = (k: number) => (k % 2 ? (k + 1) / 2 : k ? -k / 2 : 0);
  for (const ids of byLine.values()) {
    const at = new Map<number, number>(), overlap = (a: number, b: number) => spans[a].from <= spans[b].to && spans[b].from <= spans[a].to;
    for (const n of ids) if (spans[n].fixed) at.set(n, 0);
    const free = ids.filter((n) => !spans[n].fixed).sort((a, b) => spans[a].from - spans[b].from || spans[a].to - spans[b].to);
    for (const n of free) { let k = 0; while ([...at].some(([m, t]) => t === slot(k) && overlap(m, n))) k++; at.set(n, slot(k)); }
    const reach = Math.max(0, ...[...at.values()].map(Math.abs)), gap = Math.min(TRACK, Math.max(0, spans[ids[0]].width - 2 * HEAD) / (2 * reach + 1));
    for (const n of ids) out[n] = at.get(n)! * gap;
  }
  return out;
}

function shape(g: Grid, w: Want, cells: [number, number][], runs: Run[], exit: Side, enter: Side, offs: Map<Run, number>): Pt[] {
  const sq1 = g.cell(w.to.i, w.to.j), p1 = port(sq1, w.to.at, enter);
  const head = w.from.j < 0 ? { top: g.cell(0, 0).y - OUTSIDE - 1, own: g.cell(w.from.i, 0), first: g.cell(cells[0][0], 0) } : null;
  const base = head ? { x: head.first.x + head.first.w / 2, y: head.top } : port(g.cell(w.from.i, w.from.j), w.from.at, exit), off0 = runs.length > 1 ? offs.get(runs[0]) ?? 0 : 0;
  const p0 = runs[0].h ? { x: base.x, y: base.y + off0 } : { x: base.x + off0, y: base.y };
  const line = runs.map((r, n) => {
    if (n === 0) return r.h ? p0.y : p0.x;
    if (n === runs.length - 1) return r.h ? p1.y : p1.x;
    const b = g.cell(r.cells[0][0], r.cells[0][1]), off = offs.get(r) ?? 0;
    return r.h ? b.y + b.h / 2 + off : b.x + b.w / 2 + off;
  });
  const pts: Pt[] = head && Math.abs(head.own.x - head.first.x) > 0.5 ? [{ x: head.own.x + head.own.w / 2, y: head.top }, p0] : [p0];
  if (runs.length === 1) {
    const r = runs[0], mid = r.cells[Math.floor(r.cells.length / 2)] ?? cells[0], b = g.cell(mid[0], mid[1]);
    if (r.h && Math.abs(p0.y - p1.y) > 0.5) pts.push({ x: b.x + b.w / 2, y: p0.y }, { x: b.x + b.w / 2, y: p1.y });
    if (!r.h && Math.abs(p0.x - p1.x) > 0.5) pts.push({ x: p0.x, y: b.y + b.h / 2 }, { x: p1.x, y: b.y + b.h / 2 });
  }
  for (let n = 0; n + 1 < runs.length; n++) pts.push(runs[n].h ? { x: line[n + 1], y: line[n] } : { x: line[n], y: line[n + 1] });
  pts.push(p1);
  return pts;
}

export function loopOver(sq: Box, from: Box, to: Box): Pt[] {
  const a = from.x + from.w / 2, b = to.x + to.w / 2, top = sq.y - OUTSIDE, up = sq.y - LOOP;
  return [{ x: a, y: top }, { x: a, y: up }, { x: b, y: up }, { x: b, y: top }];
}

function freeSide(g: Grid, i: number, j: number, side: Side) {
  const [dx, dy] = STEP[side], a = i + dx, b = j + dy;
  return inside(g, a, b) && !g.filled(a, b);
}

export function sideBySide(wants: Want[]): Set<number> {
  const key = (w: Want) => `${w.to.i},${w.to.j},${Math.round(w.to.at.y + w.to.at.h / 2)}`, xs = new Map<string, Set<number>>();
  for (const w of wants) xs.set(key(w), (xs.get(key(w)) ?? new Set()).add(Math.round(w.to.at.x)));
  return new Set(wants.flatMap((w, n) => ((xs.get(key(w))?.size ?? 0) > 1 ? [n] : [])));
}

export function routeAll(g: Grid, wants: Want[]): (Route | null)[] {
  const used = new Uint16Array(g.nc * g.nr * 2), apart = sideBySide(wants);
  const found = wants.map((w, n) => {
    const { exit, enter } = sidesOf(w.kind), exitAll = sideOrder(exit), apartSides: Side[] = ['top', 'bottom'];
    const enterAll = apart.has(n) ? [...apartSides, ...sideOrder(enter).filter((x) => !apartSides.includes(x))] : sideOrder(enter);
    const firstFree = enterAll.find((x) => freeSide(g, w.to.i, w.to.j, x));
    const strictExit = w.from.j < 0 || freeSide(g, w.from.i, w.from.j, exit) ? [exit] : exitAll.slice(1), strictEnter = firstFree ? [firstFree] : enterAll;
    const f = search(g, w, used, strictExit, strictEnter) ?? search(g, w, used, exitAll, enterAll);
    if (f) for (let k = 0; k < f.cells.length; k++) {
      const [i, j] = f.cells[k], nb = f.cells[k + 1] ?? f.cells[k - 1];
      used[(j * g.nc + i) * 2 + (nb && nb[1] === j && nb[0] !== i ? 0 : 1)]++;
    }
    return f ? { ...f, runs: runsOf(f.cells, f.exit, f.enter) } : null;
  });
  const middle: Run[] = [], fixed = new Set<Run>();
  for (const f of found) if (f) f.runs.forEach((r, n) => { if (!r.cells.length) return; middle.push(r); if (n === f.runs.length - 1 || f.runs.length === 1) fixed.add(r); });
  const offsets = trackOffsets(middle.map((r) => {
    const ks = r.cells.map(([i, j]) => (r.h ? i : j)), [i0, j0] = r.cells[0], b = g.cell(i0, j0);
    return { line: r.h ? `h${j0}` : `v${i0}`, from: Math.min(...ks), to: Math.max(...ks), width: r.h ? b.h : b.w, fixed: fixed.has(r) };
  }));
  const offs = new Map(middle.map((r, n) => [r, offsets[n]] as [Run, number]));
  return wants.map((w, n) => {
    const f = found[n];
    if (!f) return w.from.i === w.to.i && w.from.j === w.to.j ? { pts: loopOver(g.cell(w.to.i, w.to.j), w.from.at, w.to.at), exit: 'top', enter: 'top' } : null;
    return { pts: shape(g, w, f.cells, f.runs, f.exit, f.enter, offs), exit: f.exit, enter: f.enter };
  });
}

export const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function segmentsOf(pts: Pt[], pad = 1.5): Box[] {
  const out: Box[] = [];
  for (let k = 1; k < pts.length; k++) { const a = pts[k - 1], b = pts[k]; out.push({ x: Math.min(a.x, b.x) - pad, y: Math.min(a.y, b.y) - pad, w: Math.abs(b.x - a.x) + 2 * pad, h: Math.abs(b.y - a.y) + 2 * pad }); }
  return out;
}

export function freeSpot(tries: Box[], avoid: Box[], area: Box): Box | null {
  const within = (t: Box) => t.x >= area.x && t.y >= area.y && t.x + t.w <= area.x + area.w && t.y + t.h <= area.y + area.h;
  return tries.find((t) => within(t) && !avoid.some((a) => overlaps(t, a))) ?? null;
}

export function spotsAround(sq: Box, at: Box, w: number, h: number, first: Side, gap = 4): Box[] {
  const my = at.y + at.h / 2 - h / 2, spot: Record<Side, Box> = {
    left: { x: sq.x - gap - w, y: my, w, h }, right: { x: sq.x + sq.w + gap, y: my, w, h },
    top: { x: at.x, y: sq.y - gap - h, w, h }, bottom: { x: at.x, y: sq.y + sq.h + gap, w, h },
  };
  return sideOrder(first).map((s) => spot[s]);
}
