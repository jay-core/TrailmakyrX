import { For, Show, createSignal, createMemo, onMount, onCleanup } from 'solid-js';
import { Portal } from 'solid-js/web';
import { entries, lane, setLane } from '../lib/flowstore';
import { fitInWindow } from '../lib/measure';
import { focusOnMount } from '../lib/motion';

export default function EntryMenu(props: { disabled: boolean }) {
  let box!: HTMLButtonElement;
  const [at, setAt] = createSignal<DOMRect | null>(null);
  const [filter, setFilter] = createSignal('');
  const [hi, setHi] = createSignal(0);
  const shown = createMemo(() => { const f = filter().toLowerCase(); return entries().map((e, i) => ({ e, i })).filter(({ e }) => !f || `${e.label} ${e.rel}`.toLowerCase().includes(f)); });
  const close = () => { setAt(null); setFilter(''); };
  const open = () => { setHi(Math.max(0, shown().findIndex((x) => x.i === lane()))); setAt(box.getBoundingClientRect()); };
  const pick = (i: number) => { setLane(i); close(); };
  const away = (e: MouseEvent) => { if (at() && !(e.target as Element)?.closest?.('.entrylist, .entsw')) close(); };
  onMount(() => window.addEventListener('mousedown', away, true));
  onCleanup(() => window.removeEventListener('mousedown', away, true));
  const key = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); box.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setHi(Math.min(shown().length - 1, hi() + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(Math.max(0, hi() - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); const x = shown()[hi()]; if (x) pick(x.i); }
  };
  return (
    <>
      <button class="entsw" ref={box} disabled={props.disabled} classList={{ on: !!at() }} title={`switch to another entry point · now ${entries()[lane()]?.label ?? ''}`} onClick={() => (at() ? close() : open())}>switch to entry point ▾</button>
      <Show when={at()}>
        <Portal>
          <div class="entrylist" ref={(el) => fitInWindow(el)} style={{ left: `${at()!.left}px`, top: `${at()!.bottom + 4}px` }} onKeyDown={key}>
            <input type="text" placeholder="type to filter · ↑↓ Enter · Esc closes" value={filter()} ref={focusOnMount} onInput={(e) => { setFilter(e.currentTarget.value); setHi(0); }} />
            <For each={shown()}>{(x, k) => (
              <button classList={{ on: x.i === lane(), hi: k() === hi() }} title={x.e.rel} onMouseEnter={() => setHi(k())} onClick={() => pick(x.i)}>
                <span>{x.e.label}</span><small>{x.e.rel}</small>
              </button>
            )}</For>
            <Show when={!shown().length}><span class="none">no entry point matches “{filter()}”</span></Show>
          </div>
        </Portal>
      </Show>
    </>
  );
}
