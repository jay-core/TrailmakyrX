import { For, Show, createSignal, onMount, onCleanup, createEffect, on } from 'solid-js';
import Header from './components/Header';
import Editor from './components/Editor';
import Preview from './components/Preview';
import FilesPane, { refreshTree } from './components/FilesPane';
import SearchPanel from './components/SearchPanel';
import { searchOpen } from './lib/search';
import Settings from './components/Settings';
import Flow from './components/Flow';
import { api } from './lib/api';
import { previewOn, files, page, setPage, settingsOpen, toasts, dropToast, settleToasts, setInfo, applySettings, restoreSession, openFolder, onDiskChange, root, flash } from './lib/store';
import { invalidateText } from './lib/preview';
import { invalidateFlowText } from './lib/flow';
import { invalidateSeqText } from './lib/seqtext';
import { forgetDefinitionsIn } from './lib/lsp';
import Palette from './components/Palette';
import { palette, commandForKey } from './lib/actions';
import AppMenu from './components/AppMenu';
import AppBar from './components/AppBar';
import CompilerWindow, { compilerOpen } from './components/CompilerWindow';
import { preloadFonts } from './lib/motion';
import { watchPower } from './lib/power';

import Split from './components/Split';
import StartWindow, { startOpen, setStartOpen } from './components/StartWindow';

export default function App() {
  const [codeW, setCodeW] = createSignal(Math.round(window.innerWidth * 0.31));
  const [filesW, setFilesW] = createSignal(180);
  let body!: HTMLDivElement, overlay!: SVGSVGElement, code!: HTMLDivElement;
  let redraw = () => {};
  createEffect(on(previewOn, (on) => { if (!on && overlay) overlay.innerHTML = ''; }, { defer: true }));

  onMount(async () => {
    preloadFonts();
    watchPower();
    window.addEventListener('error', (e) => api.log(`${e.message} at ${e.filename}:${e.lineno}`));
    window.addEventListener('unhandledrejection', (e) => api.log(`unhandled: ${String((e.reason as Error)?.stack ?? e.reason)}`));
    const i = await api.info();
    setInfo(i as any);
    const s = (await api.settings.get()) as any;
    applySettings(s.settings, s.problems);
    api.settings.onChange((x: any) => applySettings(x.settings, x.problems));
    api.fs.onChange((paths) => { for (const p of paths) { invalidateText(p); invalidateFlowText(p); invalidateSeqText(p); forgetDefinitionsIn(p); onDiskChange(p); } refreshTree(); });
    api.fs.onWatchStopped((why) => flash(`changes made outside TrailmakyrX are no longer noticed in this folder (${why}) · open the folder again to retry`, 8000));
    if (s.problems.length) flash(`settings.toml: ${s.problems[0].message}${s.problems.length > 1 ? ` (+${s.problems.length - 1} more)` : ''}`, 8000);
    if ((i as any).fallbackReason) flash((i as any).fallbackReason, 12000);
    if ((i as any).smoke && (i as any).scenario === 'start') { setStartOpen(true); return; }
    if ((i as any).smoke) { await openFolder((i as any).smoke); void import('./smoke').then((m) => m.runSmoke()); return; }
    await restoreSession();
    if (!root()) setStartOpen(true);
  });

  const onKey = (e: KeyboardEvent) => {
    const c = commandForKey(e);
    if (c) { e.preventDefault(); c.run(); }
  };
  onMount(() => window.addEventListener('keydown', onKey));
  onMount(() => { for (const ev of ['keydown', 'pointerdown'] as const) window.addEventListener(ev, settleToasts, true); });
  onMount(() => {
    const bar = document.querySelector('.appbar');
    if (!bar) return;
    const set = () => document.documentElement.style.setProperty('--appbar-h', `${Math.round(window.innerHeight - bar.getBoundingClientRect().top)}px`);
    const ro = new ResizeObserver(set);
    ro.observe(bar); ro.observe(document.documentElement); set();
    onCleanup(() => ro.disconnect());
  });
  onCleanup(() => { for (const ev of ['keydown', 'pointerdown'] as const) window.removeEventListener(ev, settleToasts, true); });
  onCleanup(() => window.removeEventListener('keydown', onKey));

  return (
    <div class="app">
      <Header />
      <div class="body" ref={body} style={{ position: 'relative', display: page() === 'editor' ? 'flex' : 'none' }}>
        <div class="pane" style={previewOn() ? { width: `${codeW()}px`, flex: 'none' } : { flex: '1' }}>
          <div class="pane" style={{ flex: 1 }} ref={code}>
            <Show when={files.active} fallback={<div class="empty">{root() ? 'open a file from the right' : <button class="lnk" onClick={() => setStartOpen(true)}>open a folder · ⌘/Ctrl O</button>}</div>}>{null}</Show>
            <div style={{ display: files.active ? 'flex' : 'none', flex: 1, 'min-height': 0, 'flex-direction': 'column' }}><Editor onScroll={() => redraw()} onCursor={() => redraw()} /></div>
          </div>
        </div>
        <Show when={previewOn()}>
          <Split onDrag={(dx) => { setCodeW(Math.max(280, codeW() + dx)); redraw(); }} />
          <Preview overlay={() => overlay} bodyEl={() => body} codeEl={() => code} registerRedraw={(f) => (redraw = f)} />
        </Show>
        <Split onDrag={(dx) => { setFilesW(Math.max(140, filesW() - dx)); redraw(); }} />
        <div style={{ width: `${filesW()}px`, flex: 'none' }}><FilesPane /></div>
        <Show when={searchOpen()}><div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, right: `calc(${filesW()}px + var(--split-w))`, 'z-index': 'var(--z-search-panel)' }}><SearchPanel /></div></Show>
        <svg class="links" ref={overlay} />
      </div>
      <Show when={page() === 'flow'}><div style={{ flex: 1, 'min-height': 0 }}><Flow /></div></Show>
      <AppBar />
      <Show when={settingsOpen()}><Settings /></Show>
      <Show when={palette()}><Palette /></Show>
      <AppMenu />
      <Show when={compilerOpen()}><CompilerWindow /></Show>
      <Show when={startOpen() && !root() && !settingsOpen() && !palette()}><StartWindow /></Show>
      <Show when={toasts().length}><div class="toasts">
        <For each={toasts()}>{(m) => <div class="toastrow"><div class="toast" role="status" aria-live="polite">{m.msg}</div><button class="tx" title="close this message" aria-label="close this message" onClick={() => dropToast(m.id)}>×</button></div>}</For>
      </div></Show>
    </div>
  );
}

export { setPage };
