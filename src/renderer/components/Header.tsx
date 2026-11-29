import { For, Show, createSignal, onMount, onCleanup } from 'solid-js';
import { Portal } from 'solid-js/web';
import { api, basename } from '../lib/api';
import { files, page, setPage, crumb, cursorPos, root, closeFile, setFiles, persistSession, openFile as openAt } from '../lib/store';
import { lspState, indexing, unreadable, errorList } from '../lib/lsp';
import { Pop } from './Lane';
import { serverLang } from '../lib/langs';
import { saver } from '../lib/power';
import { langStatus } from '../lib/langlsp';
import { repairNote } from '../lib/repair';
import { hwheel } from '../lib/hwheel';
import WardynButton from './WardynButton';

const shortStatus = (s?: string) => (!s ? '' : s === 'starting' ? t('starting…') : s.endsWith(' ready') ? s : t('no language engine'));
const toneOf = (s: string) => (/ready$/.test(s) ? 'ok' : /starting|index|…/.test(s) ? 'load' : 'bad');
import { t } from '../lib/i18n';

export const GEAR = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
    <circle cx="12" cy="12" r="3.4" />
    <For each={[0, 45, 90, 135, 180, 225, 270, 315]}>{(a) => <line x1="12" y1="2.6" x2="12" y2="6.2" transform={`rotate(${a} 12 12)`} stroke-width="3" />}</For>
    <circle cx="12" cy="12" r="6.6" />
  </svg>
);

const tabLabel = (path: string) => (files.list.some((o) => o.path !== path && basename(o.path) === basename(path)) ? `${basename(path.replace(/[\\/][^\\/]*$/, ''))}/${basename(path)}` : basename(path));
const openFile = (path: string) => { setPage('editor'); setFiles('active', path); persistSession(); };

export default function Header() {
  const listed = () => { const a = files.active, l = errorList(); return [...l.filter((e) => e.file === a), ...l.filter((e) => e.file !== a)]; };
  const errHead = () => {
    const l = errorList(), here = l.filter((e) => e.file === files.active).length, n = new Set(l.map((e) => e.file)).size;
    return `${here} in this file · ${l.length} error${l.length === 1 ? '' : 's'} in ${n} file${n === 1 ? '' : 's'} · click one to go there`;
  };
  const [list, setList] = createSignal<DOMRect | null>(null);
  const [errs, setErrs] = createSignal(false);
  let errBox: HTMLButtonElement | undefined;
  const away = (e: MouseEvent) => {
    const at = e.target as Element;
    if (list() && !at?.closest?.('.openlist, .opencount')) setList(null);
    if (errs() && !at?.closest?.('.errlist, .errbox')) setErrs(false);
  };
  const esc = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; if (list()) setList(null); if (errs()) setErrs(false); };
  const clangdText = () => indexing() ?? (lspState() === 'ready' ? t('clangd ready') : lspState() === 'starting' ? t('clangd starting…') : lspState() === 'failed' ? t('clangd unavailable') : '');
  onMount(() => { window.addEventListener('mousedown', away, true); window.addEventListener('keydown', esc); });
  onCleanup(() => { window.removeEventListener('mousedown', away, true); window.removeEventListener('keydown', esc); });
  return (
    <div class="hdr">
      <div class="pivot nodrag" onWheel={hwheel} onScroll={() => setList(null)}>
        <Show when={root()}>
          <button classList={{ on: page() === 'flow' }} onClick={() => setPage('flow')}>{t('flow')}</button>
          <button classList={{ on: page() === 'editor' && !files.active }} title={root()} onClick={() => { setPage('editor'); setFiles('active', ''); }}>{t('folder')}</button>
        </Show>
        <Show when={files.list.length}>
          <button class="opencount" classList={{ on: !!list() }} title={t('every open file')} onClick={(e) => setList(list() ? null : e.currentTarget.getBoundingClientRect())}>{files.list.length} {t('open')} ▾</button>
          <span class="srcs">
            <For each={files.list}>{(f) => (
              <>
                <span class="tab">
                  <button classList={{ on: page() === 'editor' && files.active === f.path, dirty: f.dirty, disk: f.diskChanged }} title={f.diskChanged ? `${f.path} · changed on disk while you have unsaved edits: saving overwrites the disk version` : f.path}
                    onClick={() => openFile(f.path)}
                    onAuxClick={(e) => { if (e.button === 1) closeFile(f.path); }}>{tabLabel(f.path)}</button>
                  <button class="tabx" title={t('Close (⌘/Ctrl W)')} aria-label={`${t('Close')} ${basename(f.path)}`} onClick={() => closeFile(f.path)}>×</button>
                </span>
                <Show when={page() === 'editor' && files.active === f.path && crumb()}><span class="crumb" title={crumb()}>{crumb()}</span></Show>
              </>
            )}</For>
          </span>
        </Show>
      </div>
      <Show when={list() && files.list.length}>
        <Portal>
          <div class="openlist" style={{ left: `${list()!.left}px`, top: `${list()!.bottom + 6}px` }}>
            <For each={files.list}>{(f) => <button classList={{ on: page() === 'editor' && files.active === f.path, dirty: f.dirty }} title={f.path} onClick={() => { openFile(f.path); setList(null); }}>{tabLabel(f.path)}</button>}</For>
          </div>
        </Portal>
      </Show>
      <div class="status" role="status" aria-live="polite">
        <Show when={saver()}><span title={t('on battery: animations off, background work spaced out (settings → interface → power)')}>{t('battery saver')}</span></Show>
        <Show when={page() === 'editor' && files.active && repairNote().file === files.active && repairNote().text}>
          <button class="sbox errbox" classList={{ err: /\berrors?\b/.test(repairNote().text), on: errs() }} ref={errBox} title={`${repairNote().text} · click: every error clangd reports, with its file and line`} onClick={() => setErrs(!errs())}>{repairNote().text} ▾</button>
        </Show>
        <Show when={errs()}>
          <Pop anchor={errBox} side="right" gap={6} class="errlist">
            <div class="h">{errHead()}</div>
            <For each={listed()}>{(e) => <button title={`${e.file}:${e.line + 1} · ${e.message}`} onClick={() => { setErrs(false); void openAt(e.file, { line: e.line, character: e.character }); }}><b>{basename(e.file)}:{e.line + 1}</b><span>{e.message}</span></button>}</For>
            <Show when={!errorList().length}><span class="none">clangd reports no errors in the files it has read</span></Show>
          </Pop>
        </Show>
        <Show when={page() === 'editor' && files.active && unreadable()[files.active]}><span class="warn" title={unreadable()[files.active]}>{t('clangd cannot read this file')}</span></Show>
        <Show when={page() === 'editor' && files.active}><span>{cursorPos().line}:{cursorPos().col}</span></Show>
        <Show when={page() === 'editor' && serverLang(files.active)} fallback={<Show when={clangdText()}><span class={`sbox ${indexing() ? 'load' : lspState() === 'ready' ? 'ok' : lspState() === 'starting' ? 'load' : 'bad'}`} title={indexing() ?? undefined}>{clangdText()}</span></Show>}><span class={`sbox ${toneOf(shortStatus(langStatus()[serverLang(files.active)!]))}`} title={langStatus()[serverLang(files.active)!] ?? ''}>{shortStatus(langStatus()[serverLang(files.active)!])}</span></Show>
      </div>
      <Show when={root()}><i class="wdy-div" /><WardynButton /></Show>
      <div class="wctl">
        <button title={t('Minimise')} aria-label={t('Minimise')} onClick={() => api.win.minimize()}><svg viewBox="0 0 10 10"><path d="M0 5.5h10" /></svg></button>
        <button title={t('Maximise')} aria-label={t('Maximise')} onClick={() => api.win.maximize()}><svg viewBox="0 0 10 10"><rect x=".5" y=".5" width="9" height="9" /></svg></button>
        <button class="x" title={t('Close')} aria-label={t('Close')} onClick={() => api.win.close()}><svg viewBox="0 0 10 10"><path d="M.5 .5l9 9M9.5 .5l-9 9" /></svg></button>
      </div>
    </div>
  );
}
