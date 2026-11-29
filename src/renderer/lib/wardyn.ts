import { createSignal } from 'solid-js';
import type { SfxCounts, SfxEvent } from '../../shared/skyflowx-contracts';

export type WardynView =
  | { kind: 'notstarted' }
  | { kind: 'missing' }
  | { kind: 'running'; done: number; total: number }
  | { kind: 'ready'; counts: SfxCounts; total: number }
  | { kind: 'stale'; counts: SfxCounts; total: number }
  | { kind: 'stopped'; reason: string };

export function reduce(v: WardynView, e: SfxEvent): WardynView {
  switch (e.type) {
    case 'missing': return { kind: 'missing' };
    case 'started': return { kind: 'running', done: 0, total: e.files };
    case 'progress': return { kind: 'running', done: e.done, total: e.total };
    case 'result': return { kind: 'ready', counts: e.counts, total: e.total };
    case 'stopped': return { kind: 'stopped', reason: e.reason };
    case 'off': return v.kind === 'running' ? { kind: 'notstarted' } : v;
  }
}

export function staleAfterEdit(v: WardynView): WardynView {
  return v.kind === 'ready' ? { kind: 'stale', counts: v.counts, total: v.total } : v;
}

export const [wardyn, setWardyn] = createSignal<WardynView>({ kind: 'notstarted' });
export const [wardynOn, setWardynOn] = createSignal(true);
