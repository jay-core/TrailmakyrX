type NavEvent = { preventDefault(): void; isMainFrame?: boolean };
type NavSource = { on(event: 'will-navigate' | 'will-frame-navigate', listener: (e: NavEvent) => void): unknown };

export function lockNavigation(wc: NavSource): void {
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.on('will-frame-navigate', (e) => { if (!e.isMainFrame) e.preventDefault(); });
}

export function loadPage<O>(win: { loadFile(file: string, opts?: O): Promise<unknown> }, file: string, opts: O | undefined, log: (line: string) => void): void {
  win.loadFile(file, opts).catch((e) => log(`load ${file}: ${(e as Error)?.message ?? e}`));
}
