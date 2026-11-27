export function pushTo<K, V>(m: Map<K, V[]>, k: K, ...v: V[]): void {
  const l = m.get(k);
  if (l) l.push(...v); else m.set(k, v);
}
