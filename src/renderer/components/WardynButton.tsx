import { Show, createEffect, on, onCleanup, onMount } from 'solid-js';
import { api } from '../lib/api';
import { files, root } from '../lib/store';
import { t } from '../lib/i18n';
import { reduce, staleAfterEdit, wardyn, setWardyn, wardynOn, setWardynOn } from '../lib/wardyn';

const MARK = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
    <path d="M7.4 7.4C10.6 9.8 13.4 14.2 16.6 16.6" />
    <path d="M16.6 7.4C13.4 9.8 10.6 14.2 7.4 16.6" />
    <g stroke-width="1.4"><circle cx="5" cy="5" r="2.3" /><circle cx="19" cy="5" r="2.3" /><circle cx="5" cy="19" r="2.3" /><circle cx="19" cy="19" r="2.3" /></g>
  </svg>
);

export default function WardynButton() {
  onMount(() => onCleanup(api.sfx.onEvent((e) => setWardyn((v) => reduce(v, e)))));
  createEffect(on(() => files.list.some((f) => f.dirty), (edited) => { if (edited) setWardyn(staleAfterEdit); }, { defer: true }));
  createEffect(on(root, () => setWardyn({ kind: 'notstarted' }), { defer: true }));

  const kind = () => wardyn().kind;
  const run = () => { const v = wardyn(); return v.kind === 'running' ? v : { done: 0, total: 0 }; };
  const total = () => { const v = wardyn(); return v.kind === 'ready' || v.kind === 'stale' ? v.total : 0; };
  const init = () => {
    if (!wardynOn() || !root()) return;
    setWardyn({ kind: 'running', done: 0, total: 0 });
    void api.sfx.init(root());
  };
  const turn = (v: boolean) => {
    if (v === wardynOn()) return;
    setWardynOn(v);
    if (!v) void api.sfx.off();
  };
  const title = () => {
    const v = wardyn();
    if (!wardynOn()) return t('Wardyn is off: nothing runs; the last result is kept');
    if (v.kind === 'stopped') return `${t('the Wardyn engine stopped; the editor and the flow keep working')}: ${v.reason}`;
    if (v.kind === 'missing') return t('the Wardyn engine is not installed; the editor and the flow keep working');
    if (v.kind === 'ready' || v.kind === 'stale') return t('Wardyn preview: {n} files read, none analysed yet, so none is checked', { n: v.total });
    if (v.kind === 'running') return t('Wardyn is reading the project: {done} of {total} files', { done: v.done, total: v.total });
    return t('Wardyn runs only on Init');
  };

  return (
    <div class="wdy nodrag" classList={{ off: !wardynOn(), stale: kind() === 'stale', running: kind() === 'running' }} title={title()}>
      {MARK}
      <span class="lbl">Wardyn</span>
      <span class="mid">
        <span classList={{ cur: kind() === 'notstarted' }}><button class="act" onClick={init}>{t('Init')}</button></span>
        <span classList={{ cur: kind() === 'running' }}><span class="n">{run().done}</span><span class="sep">/</span><span class="n">{run().total}</span></span>
        <span classList={{ cur: kind() === 'ready' }}><span class="n">{total()}</span><span class="nc">{t('not checked')}</span></span>
        <span classList={{ cur: kind() === 'stale' }}><span class="n">{total()}</span><span class="nc">{t('not checked')}</span><button class="act" onClick={init}>{t('Init')}</button></span>
        <span classList={{ cur: kind() === 'stopped' }}><span class="bad">{t('engine stopped')}</span><button class="act" onClick={init}>{t('Retry')}</button></span>
        <span classList={{ cur: kind() === 'missing' }}><span class="bad">{t('engine missing')}</span></span>
      </span>
      <span class="seg" role="group" aria-label={t('Wardyn on or off')}>
        <button classList={{ on: wardynOn() }} aria-pressed={wardynOn()} onClick={() => turn(true)}>ON</button>
        <button classList={{ offon: !wardynOn() }} aria-pressed={!wardynOn()} onClick={() => turn(false)}>OFF</button>
      </span>
      <Show when={kind() === 'running' && run().total > 0}><i class="prog" style={{ width: `${(100 * run().done) / run().total}%` }} /></Show>
    </div>
  );
}
