import { For, JSX, createSignal, onMount, onCleanup } from 'solid-js';
import { Portal } from 'solid-js/web';
import { hwheel, laneSides, laneTarget } from '../lib/hwheel';
import { settings } from '../lib/store';
import { fitInWindow } from '../lib/measure';

export default function Lane(props: { class?: string; children: JSX.Element }) {
  let el!: HTMLDivElement;
  const [sides, setSides] = createSignal({ before: false, after: false });
  const measure = () => { const s = laneSides(el.scrollLeft, el.clientWidth, el.scrollWidth); const p = sides(); if (s.before !== p.before || s.after !== p.after) setSides(s); };
  const glide = (dir: -1 | 1) => el.scrollTo({ left: laneTarget(el.scrollLeft, el.clientWidth, el.scrollWidth, dir), behavior: settings()['motion.reduce'] ? 'auto' : 'smooth' });
  const ro = new ResizeObserver(measure), mo = new MutationObserver(measure);
  onMount(() => { ro.observe(el); mo.observe(el, { childList: true, subtree: true, characterData: true }); measure(); });
  onCleanup(() => { ro.disconnect(); mo.disconnect(); });
  return (
    <div class={`lane${props.class ? ` ${props.class}` : ''}`} classList={{ before: sides().before, after: sides().after }}>
      <div class="lane-box">
        <div class="lane-in" ref={el} onScroll={measure} onWheel={hwheel}>{props.children}</div>
        <button class="lane-go back" tabIndex={-1} aria-label="scroll back" onClick={() => glide(-1)}><svg viewBox="0 0 16 16"><path d="M10 4 L6 8 L10 12" /></svg></button>
        <button class="lane-go fwd" tabIndex={-1} aria-label="scroll on" onClick={() => glide(1)}><svg viewBox="0 0 16 16"><path d="M6 4 L10 8 L6 12" /></svg></button>
      </div>
    </div>
  );
}

export function Pop(props: { anchor: HTMLElement | undefined; side: 'left' | 'right'; gap: number; class: string; onKeyDown?: (e: KeyboardEvent) => void; children: JSX.Element }) {
  const r = props.anchor?.getBoundingClientRect();
  return (
    <Portal>
      <div class={props.class} ref={(el) => fitInWindow(el)} onKeyDown={(e) => props.onKeyDown?.(e)}
        style={{ position: 'fixed', top: `${(r?.bottom ?? 0) + props.gap}px`, left: props.side === 'left' ? `${r?.left ?? 0}px` : 'auto', right: props.side === 'right' ? `${window.innerWidth - (r?.right ?? 0)}px` : 'auto' }}>
        {props.children}
      </div>
    </Portal>
  );
}

export type Edge = 'top' | 'middle' | 'bottom';
const EDGES: [Edge, string, string][] = [['top', 'go to top', 'M4.5 9.75 L8 6.25 L11.5 9.75'], ['middle', 'go to middle', 'M4.5 8 L11.5 8'], ['bottom', 'go to bottom', 'M4.5 6.25 L8 9.75 L11.5 6.25']];

export function EdgeNav(props: { go: (where: Edge) => void; right: number }) {
  return (
    <div class="edgenav" style={{ right: `${props.right}px` }}>
      <For each={EDGES}>{([where, label, d]) => (
        <button class="edgego" data-where={where} aria-label={label} onClick={() => props.go(where)}>
          <svg viewBox="0 0 16 16"><path d={d} /></svg><span>{label}</span>
        </button>
      )}</For>
    </div>
  );
}
