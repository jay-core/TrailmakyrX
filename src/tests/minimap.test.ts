import { describe, it, expect } from 'vitest';
import { mapGeometry, lineAtY, scrollForBox, expandTabs, ROW } from '../renderer/lib/minimap';

const short = { lines: 100, mapH: 400, viewH: 210, lineH: 21, maxScroll: 2100 - 210 };
const long = { lines: 10000, mapH: 400, viewH: 420, lineH: 21, maxScroll: 210000 - 420 };

describe('code map geometry', () => {
  it('a file shorter than the map: no map scroll, the box follows the lines', () => {
    const g = mapGeometry({ ...short, scrollTop: 210 });
    expect(g.offset).toBe(0);
    expect(g.boxTop).toBe(10 * ROW);
    expect(g.boxH).toBe(10 * ROW);
    expect([g.first, g.last]).toEqual([1, 100]);
  });
  it('a file longer than the map: the box spans the map from top to bottom', () => {
    expect(mapGeometry({ ...long, scrollTop: 0 })).toMatchObject({ boxTop: 0, offset: 0, first: 1 });
    const end = mapGeometry({ ...long, scrollTop: long.maxScroll });
    expect(end.boxTop).toBeCloseTo(400 - 20 * ROW);
    expect(end.offset).toBeCloseTo(10000 * ROW - 400);
    expect(end.last).toBe(10000);
  });
  it('the box always sits over the lines it shows', () => {
    for (const s of [0, 1000, 77777, 150000, long.maxScroll]) {
      const g = mapGeometry({ ...long, scrollTop: s });
      expect(lineAtY(g.boxTop, g, long.lines)).toBe(Math.floor(s / long.lineH) + 1);
    }
  });
  it('the box never leaves the map and draws at most one map of rows', () => {
    for (const s of [-50, 0, 5000, 1e9]) {
      const g = mapGeometry({ ...long, scrollTop: s });
      expect(g.boxTop).toBeGreaterThanOrEqual(0);
      expect(g.boxTop + g.boxH).toBeLessThanOrEqual(400 + 1e-9);
      expect(g.last - g.first + 1).toBeLessThanOrEqual(400 / ROW + 1);
    }
  });
  it('dragging the box gives back the scroll that put it there', () => {
    for (const m of [short, long]) for (const s of [0, 300, 1200, m.maxScroll]) {
      const g = mapGeometry({ ...m, scrollTop: s });
      expect(scrollForBox(g.boxTop, { ...m, scrollTop: 0 })).toBeCloseTo(s, 6);
    }
  });
  it('a click maps to its line and stays inside the file', () => {
    const g = mapGeometry({ ...short, scrollTop: 0 });
    expect(lineAtY(0, g, 100)).toBe(1);
    expect(lineAtY(9, g, 100)).toBe(5);
    expect(lineAtY(399, g, 100)).toBe(100);
  });
  it('an empty or unscrollable file gives a still box', () => {
    const g = mapGeometry({ lines: 0, mapH: 400, viewH: 400, lineH: 21, maxScroll: 0, scrollTop: 0 });
    expect(g).toMatchObject({ boxTop: 0, offset: 0, first: 1, last: 1 });
    expect(scrollForBox(100, { lines: 3, mapH: 400, viewH: 400, lineH: 21, maxScroll: 0, scrollTop: 0 })).toBe(0);
  });
});

describe('tabs on the code map', () => {
  it('expands tabs to the next stop from the current column', () => {
    expect(expandTabs('\tx', 0, 4)).toEqual({ text: '    x', col: 5 });
    expect(expandTabs('a\tb', 2, 4)).toEqual({ text: 'a b', col: 5 });
    expect(expandTabs('abc', 3, 4)).toEqual({ text: 'abc', col: 6 });
  });
});
