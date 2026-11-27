export const ROW = 2;

export interface MapInput { lines: number; mapH: number; scrollTop: number; maxScroll: number; viewH: number; lineH: number }
export interface MapGeom { boxTop: number; boxH: number; offset: number; first: number; last: number; content: number }

export function mapGeometry(m: MapInput): MapGeom {
  const lines = Math.max(1, m.lines), lineH = Math.max(1, m.lineH);
  const content = lines * ROW, boxH = Math.min(Math.max(ROW, (m.viewH / lineH) * ROW), Math.max(ROW, m.mapH));
  const s = Math.max(0, Math.min(m.scrollTop, Math.max(0, m.maxScroll)));
  const fits = content <= m.mapH || m.maxScroll <= 0;
  const boxTop = fits ? Math.min(s * ROW / lineH, Math.max(0, m.mapH - boxH)) : (s / m.maxScroll) * Math.max(0, m.mapH - boxH);
  const offset = fits ? 0 : Math.max(0, Math.min(content - m.mapH, s * ROW / lineH - boxTop));
  const first = Math.min(lines, Math.floor(offset / ROW) + 1), last = Math.min(lines, Math.ceil((offset + m.mapH) / ROW));
  return { boxTop, boxH, offset, first, last, content };
}

export function lineAtY(y: number, g: MapGeom, lines: number): number {
  return Math.max(1, Math.min(lines, Math.floor((y + g.offset) / ROW) + 1));
}

export function scrollForBox(boxTop: number, m: MapInput): number {
  const g = mapGeometry(m), room = Math.max(0, m.mapH - g.boxH), top = Math.max(0, Math.min(room, boxTop));
  const fits = g.content <= m.mapH || m.maxScroll <= 0;
  const s = fits ? top * Math.max(1, m.lineH) / ROW : room > 0 ? (top / room) * m.maxScroll : 0;
  return Math.max(0, Math.min(Math.max(0, m.maxScroll), s));
}

export function expandTabs(text: string, col: number, tab: number): { text: string; col: number } {
  if (!text.includes('\t')) return { text, col: col + text.length };
  let out = '', c = col;
  for (const ch of text) {
    if (ch === '\t') { const n = tab - (c % tab); out += ' '.repeat(n); c += n; } else { out += ch; c++; }
  }
  return { text: out, col: c };
}
