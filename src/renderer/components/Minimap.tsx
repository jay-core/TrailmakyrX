import { Show, createEffect, onCleanup, on } from 'solid-js';
import { EditorView } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { highlightTree } from '@lezer/highlight';
import { highlight } from '../lib/cm';
import { settings, previewOn } from '../lib/store';
import { mapGeometry, lineAtY, scrollForBox, expandTabs, ROW, MapInput, MapGeom } from '../lib/minimap';

const REF_LINE = 12, REF_FONT = 10;

export default function Minimap(props: { view: () => EditorView | undefined; tick: () => number }) {
  const shown = () => !previewOn();
  const colors = new Map<string, { color: string; italic: boolean }>();
  let host: HTMLDivElement | undefined, cv: HTMLCanvasElement | undefined, slider: HTMLDivElement | undefined;
  let frame = 0, geom: MapGeom | null = null, input: MapInput | null = null, ro: ResizeObserver | undefined;

  const styleOf = (v: EditorView, cls: string) => {
    let c = colors.get(cls);
    if (!c) {
      const s = document.createElement('span');
      s.className = cls;
      v.dom.appendChild(s);
      const cs = getComputedStyle(s);
      c = { color: cs.color, italic: cs.fontStyle === 'italic' };
      s.remove();
      colors.set(cls, c);
    }
    return c;
  };

  const measure = (v: EditorView): MapInput => {
    const sd = v.scrollDOM, lines = v.state.doc.lines;
    return { lines, mapH: host?.clientHeight ?? 0, scrollTop: sd.scrollTop, maxScroll: sd.scrollHeight - sd.clientHeight, viewH: sd.clientHeight, lineH: v.contentHeight / Math.max(1, lines) };
  };

  const draw = () => {
    frame = 0;
    const v = props.view();
    if (!v || !host || !cv || !slider || !shown()) return;
    const w = host.clientWidth, h = host.clientHeight, dpr = window.devicePixelRatio || 1;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    input = measure(v);
    const g = (geom = mapGeometry(input));
    slider.style.transform = `translateY(${g.boxTop}px)`;
    slider.style.height = `${g.boxH}px`;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    const k = ROW / REF_LINE, cs = getComputedStyle(v.contentDOM), fg = cs.color, tab = v.state.tabSize;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, 0, 0);
    ctx.textBaseline = 'top';
    const plain = `${REF_FONT}px ${cs.fontFamily}`, slanted = `italic ${plain}`;
    ctx.font = plain;
    const cw = ctx.measureText('M').width || REF_FONT * 0.6, cols = Math.ceil(w / (cw * k)) + 1;
    const doc = v.state.doc, from = doc.line(g.first).from, to = doc.line(g.last).to;
    const spans: [number, number, string][] = [];
    highlightTree(syntaxTree(v.state), highlight, (a, b, cls) => { spans.push([a, b, cls]); }, from, to);
    let p = 0;
    for (let n = g.first; n <= g.last; n++) {
      const line = doc.line(n), y = ((n - 1) * ROW - g.offset) / k;
      let at = line.from, col = 0;
      const put = (end: number, color: string, italic: boolean) => {
        if (end <= at || col >= cols) { at = Math.max(at, end); return; }
        const r = expandTabs(doc.sliceString(at, end), col, tab), x = col * cw;
        if (r.text.trim()) { ctx.fillStyle = color; ctx.font = italic ? slanted : plain; ctx.fillText(r.text.slice(0, Math.max(0, cols - col)), x, y); }
        col = r.col; at = end;
      };
      while (p < spans.length && spans[p][1] <= line.from) p++;
      for (let q = p; q < spans.length && spans[q][0] < line.to; q++) {
        const [a, b, cls] = spans[q], st = styleOf(v, cls);
        put(Math.max(line.from, a), fg, false);
        put(Math.min(line.to, b), st.color, st.italic);
      }
      put(line.to, fg, false);
    }
  };

  const schedule = () => { if (!frame) frame = requestAnimationFrame(draw); };
  createEffect(() => { props.tick(); if (shown()) schedule(); });
  createEffect(on(settings, () => { colors.clear(); if (shown()) schedule(); }, { defer: true }));
  onCleanup(() => { if (frame) cancelAnimationFrame(frame); ro?.disconnect(); });

  const down = (e: PointerEvent) => {
    const v = props.view();
    if (!v || !host || !geom || !input || e.button !== 0) return;
    e.preventDefault();
    const top = host.getBoundingClientRect().top;
    if (e.target === slider) {
      const startY = e.clientY, startTop = geom.boxTop, base = input;
      const move = (m: PointerEvent) => { v.scrollDOM.scrollTop = scrollForBox(startTop + m.clientY - startY, { ...base, maxScroll: v.scrollDOM.scrollHeight - v.scrollDOM.clientHeight }); };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); host?.classList.remove('drag'); };
      host.classList.add('drag');
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      return;
    }
    const n = lineAtY(e.clientY - top, geom, v.state.doc.lines);
    v.dispatch({ effects: EditorView.scrollIntoView(v.state.doc.line(n).from, { y: 'center' }) });
  };

  return (
    <Show when={shown()}>
      <div class="mmap" title="code map · click a place to go there, drag the light box to scroll" onPointerDown={down}
        ref={(el) => { host = el; ro?.disconnect(); ro = new ResizeObserver(schedule); ro.observe(el); schedule(); }}>
        <canvas ref={cv} />
        <div class="slider" ref={slider} />
      </div>
    </Show>
  );
}
