import { createRoot, createSignal, createMemo, createEffect, on } from 'solid-js';
import { seq, changed, entryStart } from './flowstore';
import { root } from './store';
import { readJson, keepJson } from './persist';

export const runKey = (kind: string) => `flow.${kind}:${root()}:${entryStart()}`;

export function notesFor(items: number[], rows: { key: string }[], notes: Record<string, string>): Record<number, string> {
  const out: Record<number, string> = {}, seen = new Map<string, number>();
  for (let i = 0; i < items.length; i++) {
    const k = rows[items[i]].key, occ = seen.get(k) ?? 0;
    seen.set(k, occ + 1);
    const t = notes[`${k}|${occ}`];
    if (t) out[i] = t;
  }
  return out;
}

export const { notesByItem, changedItems, setNote } = createRoot(() => {
  const [noteStore, setNoteStore] = createSignal<Record<string, string>>({});
  createEffect(on([seq, root], () => setNoteStore(readJson<Record<string, string>>(runKey('notes'), {}))));
  const noteKey = (it: number) => { const s = seq()!, k = s.run.rows[s.items[it]].key; let occ = 0; for (let i = 0; i < it; i++) if (s.run.rows[s.items[i]].key === k) occ++; return `${k}|${occ}`; };
  const notesByItem = createMemo(() => { const s = seq(); if (!s) return {}; const ns = noteStore(); return Object.keys(ns).length ? notesFor(s.items, s.run.rows, ns) : {}; });
  const changedItems = createMemo(() => { const s = seq(), c = changed(), out = new Set<number>(); if (!s || !c.size) return out; s.items.forEach((row, it) => { const r = s.run.rows[row]; if (c.has(r.kind === 'ref' ? r.ref! : row)) out.add(it); }); return out; });
  function setNote(it: number, text: string) {
    const n = { ...noteStore() }, k = noteKey(it);
    if (text.trim()) n[k] = text.trim(); else delete n[k];
    setNoteStore(n); keepJson(runKey('notes'), n);
  }
  return { notesByItem, changedItems, setNote };
});
