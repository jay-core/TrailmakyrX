export function matchParen(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"' || ch === "'") { i = skipQuoted(s, i); continue; }
    if (ch === '/' && s[i + 1] === '/') { const e = s.indexOf('\n', i); i = e < 0 ? s.length : e; continue; }
    if (ch === '/' && s[i + 1] === '*') { const e = s.indexOf('*/', i + 2); i = e < 0 ? s.length : e + 1; continue; }
    if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) return i;
  }
  return -1;
}

export function skipQuoted(s: string, i: number): number {
  const q = s[i];
  if (q === '"' && s[i - 1] === 'R') { const m = /^"([^(\s]*)\(/.exec(s.slice(i)); if (m) { const e = s.indexOf(`)${m[1]}"`, i); return e < 0 ? s.length : e + m[1].length + 1; } }
  for (let j = i + 1; j < s.length; j++) { if (s[j] === '\\') { j++; continue; } if (s[j] === q || s[j] === '\n') return j; }
  return s.length;
}

export const maskQuoted = (s: string) => s.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, (m) => m[0] + ' '.repeat(m.length - 2) + m[m.length - 1]);
