const get = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };

export const readText = (key: string, d: string) => get(key) ?? d;
export const readNumber = (key: string, ok: (n: number) => boolean, d: number) => { const n = Number(get(key)); return ok(n) ? n : d; };
export function readJson<T>(key: string, d: T): T {
  const v = get(key);
  if (!v) return d;
  try { return JSON.parse(v) as T; } catch { return d; }
}

export function keepText(key: string, v: string | null): void {
  try { if (v == null) localStorage.removeItem(key); else localStorage.setItem(key, v); } catch {  }
}
export const keepJson = (key: string, v: unknown) => keepText(key, JSON.stringify(v));
