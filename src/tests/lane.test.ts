import { describe, it, expect } from 'vitest';
import { laneSides, laneTarget, LANE_STEP } from '../renderer/lib/hwheel';

describe('lane overflow sides', () => {
  it('shows no box when everything fits', () => {
    expect(laneSides(0, 400, 400)).toEqual({ before: false, after: false });
  });
  it('shows only the forward box at the start of a long lane', () => {
    expect(laneSides(0, 400, 1000)).toEqual({ before: false, after: true });
  });
  it('shows both boxes in the middle', () => {
    expect(laneSides(300, 400, 1000)).toEqual({ before: true, after: true });
  });
  it('shows only the back box at the end', () => {
    expect(laneSides(600, 400, 1000)).toEqual({ before: true, after: false });
  });
  it('ignores a one-pixel rounding at either end', () => {
    expect(laneSides(0.5, 400, 400.5)).toEqual({ before: false, after: false });
    expect(laneSides(599.5, 400, 1000)).toEqual({ before: true, after: false });
  });
});

describe('lane glide target', () => {
  it('moves by the set share of the lane width', () => {
    expect(laneTarget(0, 400, 2000, 1)).toBe(400 * LANE_STEP);
    expect(laneTarget(800, 400, 2000, -1)).toBe(800 - 400 * LANE_STEP);
  });
  it('stops at the end', () => {
    expect(laneTarget(500, 400, 1000, 1)).toBe(600);
  });
  it('stops at the start', () => {
    expect(laneTarget(100, 400, 1000, -1)).toBe(0);
  });
  it('stays put when everything fits', () => {
    expect(laneTarget(0, 400, 400, 1)).toBe(0);
  });
});
