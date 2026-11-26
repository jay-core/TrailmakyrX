export const LANE_STEP = 0.6;

export function laneSides(left: number, client: number, scroll: number) {
  return { before: left > 1, after: left + client < scroll - 1 };
}

export function laneTarget(left: number, client: number, scroll: number, dir: -1 | 1) {
  return Math.max(0, Math.min(scroll - client, left + dir * LANE_STEP * client));
}

export function hwheel(e: WheelEvent) {
  const el = e.currentTarget as HTMLElement;
  if (el.scrollWidth <= el.clientWidth + 1) return;
  e.stopPropagation();
  if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { el.scrollLeft += e.deltaY; e.preventDefault(); }
}
