import { createSignal } from 'solid-js';
import { api, fileToUri, uriToFile, relPath, under, Range } from './api';
import { openSearch } from './search';
import { lspState, diagnosticsFor, ensureOpen } from './lsp';
import { files, states, openFile, onDocChanged, getMainView, root, flash, save, saveAll, setPage, setSettingsOpen, openFolder, closeFile, forgetFile, previewOn } from './store';
import { undo, redo, selectAll } from '@codemirror/commands';
import { openSearchPanel } from '@codemirror/search';
import { EditorView } from '@codemirror/view';
import { posToOffset, offsetToPos } from './cm';
import { pushTo } from '../../shared/maps';

export interface PaletteItem { label: string; detail?: string; run: () => void }
export interface PaletteState { placeholder: string; items?: PaletteItem[]; prompt?: { value: string; accept: (v: string) => void } }
export const [palette, setPalette] = createSignal<PaletteState | null>(null);

const req = (method: string, params: unknown) => api.lsp.request(method, params) as Promise<any>;

export async function applyWorkspaceEdit(edit: any): Promise<number> {
  const byFile = new Map<string, { range: Range; newText: string }[]>();
  for (const [uri, edits] of Object.entries(edit?.changes ?? {})) byFile.set(uriToFile(uri), edits as any);
  for (const dc of edit?.documentChanges ?? []) if (dc.textDocument && dc.edits) pushTo(byFile, uriToFile(dc.textDocument.uri), ...dc.edits);
  const back = files.active;
  for (const [file, edits] of byFile) {
    if (!states.has(file)) await openFile(file);
    const st = states.get(file)!;
    const changes = edits
      .map((e) => ({ from: posToOffset(st.doc, e.range.start.line, e.range.start.character), to: posToOffset(st.doc, e.range.end.line, e.range.end.character), insert: e.newText }))
      .sort((a, b) => a.from - b.from);
    const view = getMainView();
    if (file === files.active && view) view.dispatch({ changes });
    else onDocChanged(file, st.update({ changes }).state);
  }
  if (back && states.has(back)) await openFile(back);
  if (byFile.size) flash(`changed ${byFile.size} file${byFile.size > 1 ? 's' : ''} — review, then save (⌘/Ctrl ⌥ S saves all)`, 5000);
  return byFile.size;
}
api.lsp.onNotify((method, params) => { if (method === '$/applyEdit') applyWorkspaceEdit(params); });

function cursor() {
  const v = getMainView();
  if (!v || !files.active) return null;
  const sel = v.state.selection.main;
  return { file: files.active, view: v, pos: offsetToPos(v.state.doc, sel.head), from: offsetToPos(v.state.doc, sel.from), to: offsetToPos(v.state.doc, sel.to) };
}

const notReady = () => { flash(lspState() === 'failed' ? 'clangd is unavailable · see the compiler window' : 'clangd is still starting · try again in a moment'); };
export async function rename() {
  const c = cursor();
  if (!c) return;
  if (lspState() !== 'ready') { notReady(); return; }
  const word = c.view.state.wordAt(c.view.state.selection.main.head);
  if (!word) { flash('put the cursor on a name to rename it'); return; }
  const old = c.view.state.sliceDoc(word.from, word.to);
  setPalette({
    placeholder: `rename ${old} to…`,
    prompt: {
      value: old,
      accept: async (name) => {
        if (!name || name === old) return;
        try {
          const edit = await req('textDocument/rename', { textDocument: { uri: fileToUri(c.file) }, position: c.pos, newName: name });
          const n = await applyWorkspaceEdit(edit);
          if (!n) flash(`nothing to rename for ${old}`);
        } catch (e) { flash(String(e).replace(/^Error: [\w/]+: /, '')); }
      },
    },
  });
}

export async function quickFix() {
  const c = cursor();
  if (!c) return;
  if (lspState() !== 'ready') { notReady(); return; }
  const line = c.pos.line;
  const diagnostics = diagnosticsFor(c.file).filter((d) => d.range.start.line <= line && d.range.end.line >= line);
  let actions: any[] = [];
  try { actions = (await req('textDocument/codeAction', { textDocument: { uri: fileToUri(c.file) }, range: { start: c.from, end: c.to }, context: { diagnostics } })) ?? []; } catch {  }
  if (!actions.length) { flash('no fixes or refactorings here'); return; }
  setPalette({
    placeholder: 'fixes and refactorings',
    items: actions.map((a) => ({
      label: a.title, detail: a.kind ?? (a.command ? 'refactoring' : ''),
      run: async () => {
        if (a.edit) await applyWorkspaceEdit(a.edit);
        const cmd = a.command && typeof a.command === 'object' ? a.command : a.command ? a : null;
        if (cmd?.command) { try { await req('workspace/executeCommand', { command: cmd.command, arguments: cmd.arguments }); } catch (e) { flash(String(e)); } }
      },
    })),
  });
}

export async function findReferences() {
  const c = cursor();
  if (!c) return;
  if (lspState() !== 'ready') { notReady(); return; }
  let refs: any[] = [];
  try { refs = (await req('textDocument/references', { textDocument: { uri: fileToUri(c.file) }, position: c.pos, context: { includeDeclaration: true } })) ?? []; } catch {  }
  if (!refs.length) { flash('no references found'); return; }
  const lines = new Map<string, string[]>();
  for (const r of refs) { const f = uriToFile(r.uri); if (!lines.has(f)) lines.set(f, ((await api.fs.read(f).catch(() => '')) as string).split('\n')); }
  setPalette({
    placeholder: `${refs.length} references`,
    items: refs.map((r) => { const f = uriToFile(r.uri); return { label: (lines.get(f)?.[r.range.start.line] ?? '').trim(), detail: `${relPath(root(), f)}:${r.range.start.line + 1}`, run: () => openFile(f, r.range.start) }; }),
  });
}

export async function quickOpen() {
  if (!root()) return;
  const all = (await api.fs.sources(root())) as string[];
  setPalette({ placeholder: 'open file…', items: all.map((f) => ({ label: relPath(root(), f), run: () => openFile(f) })) });
}

export async function goToSymbol() {
  if (lspState() !== 'ready') { notReady(); return; }
  setPalette({
    placeholder: 'go to symbol in project… (type to search)',
    items: [],
  });
  symbolQuery = async (q: string) => {
    if (!q) return [];
    for (const f of files.list) await ensureOpen(f.path);
    const res = ((await req('workspace/symbol', { query: q }).catch(() => [])) as any[]).filter((s) => under(root(), uriToFile(s.location.uri)));
    return res.slice(0, 60).map((s) => ({ label: `${s.containerName ? s.containerName + '::' : ''}${s.name}`, detail: `${relPath(root(), uriToFile(s.location.uri))}:${s.location.range.start.line + 1}`, run: () => openFile(uriToFile(s.location.uri), s.location.range.start) }));
  };
}
export let symbolQuery: ((q: string) => Promise<PaletteItem[]>) | null = null;
export const clearSymbolQuery = () => { symbolQuery = null; };

export function newFile() {
  if (!root()) { saveAsNew(); return; }
  setPalette({
    placeholder: 'new file — path inside the folder',
    prompt: {
      value: 'untitled.cpp',
      accept: async (rel) => {
        rel = rel.trim();
        if (!rel) return;
        const path = `${root()}/${rel.replace(/^[\\/]+/, '')}`;
        if (await api.fs.exists(path)) { flash(`${rel} already exists — opening it`); return openFile(path); }
        try { await api.fs.write(path, ''); } catch (e) { flash(`couldn't create ${rel}: ${e}`); return; }
        await openFile(path);
      },
    },
  });
}
async function saveAsNew() {
  const p = (await api.fs.saveDialog('untitled.cpp')) as string | null;
  if (!p) return;
  await api.fs.write(p, '');
  await openFile(p);
}
export async function openFileDialog() {
  const p = (await api.fs.pickFile(root())) as string | null;
  if (p) await openFile(p);
}
export async function openFolderDialog() {
  const p = (await api.fs.pickFolder()) as string | null;
  if (p) await openFolder(p);
}
export async function saveAs() {
  const old = files.active;
  const st = states.get(old);
  if (!st) return;
  const p = (await api.fs.saveDialog(old)) as string | null;
  if (!p || p === old) { if (p === old) await save(old); return; }
  try { await api.fs.write(p, st.doc.toString()); } catch (e) { flash(`couldn't save: ${e}`); return; }
  await openFile(p);
  forgetFile(old);
}
export const closeActive = () => { if (files.active) closeFile(files.active); };
const withView = (f: (v: any) => boolean) => () => { const v = getMainView(); if (v && files.active) { v.focus(); f(v); } };
const findHere = () => {
  const el = (document.activeElement as HTMLElement | null)?.closest('.cm-editor');
  const v = el && el !== getMainView()?.dom ? EditorView.findFromDOM(el as HTMLElement) : null;
  if (v) openSearchPanel(v); else withView(openSearchPanel)();
};

export const togglePreview = () => api.settings.set('preview.enabled', !previewOn());

interface Keys { key: string; mod?: boolean; shift?: boolean; alt?: boolean }
interface Command { id: string; run: () => void; label?: string; hint?: string; keys?: Keys }
const REGISTRY: Command[] = [
  { id: 'newFile', run: newFile, label: 'New file', hint: '⌘/Ctrl N', keys: { key: 'n', mod: true, shift: false } },
  { id: 'openFile', run: openFileDialog, label: 'Open file…', hint: '⌘/Ctrl ⇧ O', keys: { key: 'o', mod: true, shift: true } },
  { id: 'openFolder', run: openFolderDialog, label: 'Open folder…', hint: '⌘/Ctrl O', keys: { key: 'o', mod: true, shift: false } },
  { id: 'saveAs', run: saveAs, label: 'Save as…', hint: '⌘/Ctrl ⇧ S', keys: { key: 's', mod: true, shift: true, alt: false } },
  { id: 'closeFile', run: closeActive, label: 'Close file', hint: '⌘/Ctrl W', keys: { key: 'w', mod: true, shift: false } },
  { id: 'quickOpen', run: () => quickOpen(), label: 'Quick open file', hint: '⌘/Ctrl P', keys: { key: 'p', mod: true, shift: false } },
  { id: 'goToSymbol', run: () => goToSymbol(), label: 'Go to symbol in project', hint: '⌘/Ctrl T', keys: { key: 't', mod: true } },
  { id: 'searchFolder', run: () => openSearch(), label: 'Search in the folder', hint: '⌘/Ctrl ⇧ F', keys: { key: 'f', mod: true, shift: true } },
  { id: 'save', run: () => save(), label: 'Save', hint: '⌘/Ctrl S' },
  { id: 'saveAll', run: saveAll, label: 'Save all', hint: '⌘/Ctrl ⌥ S', keys: { key: 's', mod: true, alt: true } },
  { id: 'rename', run: () => rename(), label: 'Rename symbol', hint: 'F2', keys: { key: 'F2' } },
  { id: 'quickFix', run: () => quickFix(), label: 'Fixes and refactorings', hint: '⌘/Ctrl .', keys: { key: '.', mod: true } },
  { id: 'findReferences', run: () => findReferences(), label: 'Find references', hint: '⇧F12', keys: { key: 'F12', shift: true } },
  { id: 'showFlow', run: () => setPage('flow'), label: 'Show flow', hint: '' },
  { id: 'showEditor', run: () => setPage('editor'), label: 'Show editor', hint: '' },
  { id: 'togglePreview', run: togglePreview, label: 'Show / hide preview panes', hint: '⌘/Ctrl ⇧ E', keys: { key: 'e', mod: true, shift: true } },
  { id: 'settings', run: () => setSettingsOpen(true), label: 'Settings', hint: '⌘/Ctrl ,', keys: { key: ',', mod: true } },
  { id: 'commandPalette', run: () => commandPalette(), keys: { key: 'p', mod: true, shift: true } },
  { id: 'undo', run: withView(undo) },
  { id: 'redo', run: withView(redo) },
  { id: 'selectAll', run: withView(selectAll) },
  { id: 'find', run: findHere },
];
export const COMMANDS: Record<string, () => void> = Object.fromEntries(REGISTRY.map((c) => [c.id, c.run]));
api.menu.onCommand((id) => COMMANDS[id]?.());

const fits = (want: boolean | undefined, has: boolean) => want === undefined || want === has;
export function commandForKey(e: { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }): Command | null {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key, mod = e.metaKey || e.ctrlKey;
  return REGISTRY.find((c) => c.keys && c.keys.key === key && (!c.keys.mod || mod) && fits(c.keys.shift, e.shiftKey) && fits(c.keys.alt, e.altKey)) ?? null;
}

export function commandPalette() {
  setPalette({ placeholder: 'command…', items: REGISTRY.filter((c) => c.label).map((c) => ({ label: c.label!, detail: c.hint ?? '', run: c.run })) });
}

export function fuzzy(q: string, s: string): number | null {
  if (!q) return 0;
  const a = q.toLowerCase(), b = s.toLowerCase();
  let score = 0, j = 0, run = 0;
  for (let i = 0; i < b.length && j < a.length; i++) {
    if (b[i] === a[j]) { run++; score += 1 + run * 2 + (i === 0 || /[\/_:.\s-]/.test(b[i - 1]) ? 6 : 0); j++; } else run = 0;
  }
  return j === a.length ? score - b.length * 0.01 : null;
}
