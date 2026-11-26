import { JSX, createSignal, onMount, onCleanup } from 'solid-js';
import { hwheel, laneSides, laneTarget } from '../lib/hwheel';
import { settings } from '../lib/store';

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
      <div class="lane-in" ref={el} onScroll={measure} onWheel={hwheel}>{props.children}</div>
      <button class="lane-go back" tabIndex={-1} aria-label="scroll back" onClick={() => glide(-1)}>‹</button>
      <button class="lane-go fwd" tabIndex={-1} aria-label="scroll on" onClick={() => glide(1)}>›</button>
    </div>
  );
}
