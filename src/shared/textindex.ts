const cache = new Map<string, number[]>();

export function lineStarts(text: string): number[] {
  let s = cache.get(text);
  if (s) { cache.delete(text); cache.set(text, s); return s; }
  s = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) s.push(i + 1);
  cache.set(text, s);
  if (cache.size > 4) cache.delete(cache.keys().next().value!);
  return s;
}

export function lineAt(text: string, off: number): number {
  const s = lineStarts(text), end = Math.min(off, text.length);
  let lo = 0, hi = s.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s[mid] <= end) lo = mid; else hi = mid - 1; }
  return lo;
}

export function offsetAt(text: string, line: number, ch: number): number {
  const s = lineStarts(text);
  return line < s.length ? s[Math.max(0, line)] + ch : text.length;
}

export function lineText(text: string, line: number): string {
  const s = lineStarts(text);
  if (line < 0 || line >= s.length) return '';
  return text.slice(s[line], line + 1 < s.length ? s[line + 1] - 1 : text.length);
}
