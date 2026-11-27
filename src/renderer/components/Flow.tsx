import { Show, createEffect, on, onMount } from 'solid-js';
import { flowView, setFlowView, entries, rebuild, rebuildSettled, ensureBuilt, seq, refreshChanged, magnify, toggleMagnify, stepMagnify, setMagnify, programs, setPrograms, flowControls } from '../lib/flowstore';
import Lane from './Lane';
import EntryMenu from './EntryMenu';
import PlayControls from './PlayControls';
import Programs from './Programs';
import { root, files, flash, restartLsp } from '../lib/store';
import { api } from '../lib/api';
import { refreshTree } from './FilesPane';
import { indexEpoch, lspState, editTick } from '../lib/lsp';
import Sequence from './Sequence';
import GridView from './GridView';

export default function Flow() {
  onMount(ensureBuilt);
  createEffect(on([lspState, root], () => rebuild(), { defer: true }));
  createEffect(on(indexEpoch, () => rebuildSettled(), { defer: true }));
  createEffect(on([seq, () => files.list.map((f) => `${f.path}:${f.dirty}`).join('|'), editTick], () => refreshChanged()));
  const refresh = async () => {
    refreshTree();
    if (await api.lsp.stale()) { flash('compile_commands.json changed: clangd reads the project again', 5000); await restartLsp(); }
    rebuild();
  };
  async function switchView(v: 'metro' | 'grid') {
    if (v === flowView()) return;
    const sel = (w: string) => document.querySelector(w === 'metro' ? '.seqv .srow.sel' : '.gview .gcell.on') as HTMLElement | null;
    const from = sel(flowView()), calm = document.documentElement.classList.contains('calm');
    const a = from?.getBoundingClientRect(), label = from?.textContent?.trim() ?? '';
    setFlowView(v);
    if (calm || !a) return;
    const host = document.querySelector(v === 'metro' ? '.seqv' : '.gview') as HTMLElement | null;
    host?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
    let to: HTMLElement | null = null;
    for (let i = 0; i < 40 && !(to = sel(v)); i++) await new Promise((r) => requestAnimationFrame(r));
    const b = to?.getBoundingClientRect();
    if (!b || !b.width) return;
    const ghost = document.createElement('div');
    ghost.className = 'glide';
    const text = document.createElement('span');
    text.textContent = label;
    ghost.appendChild(text);
    Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
    document.body.appendChild(ghost);
    to!.style.visibility = 'hidden';
    ghost.style.transformOrigin = '0 0';
    const anim = ghost.animate([{ transform: 'translate(0, 0) scale(1, 1)' }, { transform: `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${b.width / a.width}, ${b.height / a.height})` }],
      { duration: 420, easing: 'cubic-bezier(.16, 1, .3, 1)' });
    text.animate([{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }], { duration: 420, fill: 'forwards' });
    const done = () => { ghost.remove(); if (to) to.style.visibility = ''; };
    anim.onfinish = done; anim.oncancel = done;
  }
  const listing = () => programs() && entries().length > 1;
  const switcher = () => <button class="chip" title="read the folder again: new files, functions and entry points, and a compile_commands.json a build has written" onClick={refresh}>refresh</button>;
  const many = () => entries().length > 1 && !listing();
  const ctl = flowControls;
  const lane1 = (
    <Lane class="lane1">
      <button class="l1b restart" disabled={!ctl()} title="to the start of the run, paused (Home)" onClick={() => ctl()?.restart()}>⟲ restart flow</button>
      <PlayControls disabled={!ctl()} playing={!!ctl()?.playing()} speed={ctl()?.speed() ?? 1} toggle={() => ctl()?.toggle()} step={() => ctl()?.step()} setSpeed={(k) => ctl()?.setSpeed(k)} />
      <span class="l1b entry">
        <button class="backp" disabled={!many()} title="every entry point in this folder (Backspace)" onClick={() => setPrograms(true)}>← all entry points</button>
        <EntryMenu disabled={!many()} />
      </span>
      <button class="chip" classList={{ on: flowView() === 'metro' }} aria-pressed={flowView() === 'metro'} onClick={() => switchView('metro')}>metro</button>
      <button class="chip" classList={{ on: flowView() === 'grid' }} aria-pressed={flowView() === 'grid'} onClick={() => switchView('grid')}>grid</button>
      <button class="l1b ptr" disabled={!ctl()} title="bring the current step to the middle of the view" onClick={() => ctl()?.centre()}>◎ point to step</button>
      <span class="mgchips">
        <button class="chip" classList={{ on: !!magnify() }} aria-pressed={!!magnify()} title="a magnifier that follows the pointer, at any zoom (M)" onClick={toggleMagnify}>magnifier</button>
        <button class="chip mgz" classList={{ off: !magnify() }} disabled={!magnify()} title="the magnifier's strength: 1.5×, 2×, 3×, 4×" onClick={() => (magnify() >= 4 ? setMagnify(1.5) : stepMagnify(1))}>{magnify() || 2}×</button>
      </span>
      <button class="chip" classList={{ on: !!ctl()?.heat?.() }} disabled={!ctl()?.toggleHeat} aria-pressed={!!ctl()?.heat?.()} title={ctl()?.toggleHeat ? 'shade each square by how many calls it holds (H)' : 'how often: in the grid view'} onClick={() => ctl()?.toggleHeat?.()}>how often</button>
      <button class="chip" disabled={!ctl()?.exportPng} title={ctl()?.exportPng ? 'save the grid as a PNG image' : 'export: in the grid view'} onClick={() => ctl()?.exportPng?.()}>export</button>
    </Lane>
  );
  return (
    <div class="flowv" onKeyDown={(e) => {
      if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !(e.target as HTMLElement).closest('input, textarea, .cm-editor')) { e.preventDefault(); switchView(flowView() === 'grid' ? 'metro' : 'grid'); }
      if (e.key === 'Backspace' && entries().length > 1 && !listing() && !(e.target as HTMLElement).closest('input, textarea, .cm-editor')) { e.preventDefault(); setPrograms(true); }
      if ((e.key === 'm' || e.key === 'M') && !e.metaKey && !e.ctrlKey && !e.altKey && !(e.target as HTMLElement).closest('input, textarea, .cm-editor')) { e.preventDefault(); toggleMagnify(); }
    }}>
      {lane1}
      <div class="flowb">
        <Show when={!listing()} fallback={<Programs switcher={switcher()} />}>
          <Show when={flowView() === 'grid'} fallback={<Sequence switcher={switcher()} />}><GridView switcher={switcher()} /></Show>
        </Show>
      </div>
    </div>
  );
}
