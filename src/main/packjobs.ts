export interface PackHost {
  remove(id: string): void;
  clangdSetting(): string;
  toolchainSetting(): string;
  setSetting(key: 'clangd.path' | 'compiler.toolchain', value: string): void;
  settingsChanged(): void;
  stopLangServers(): void;
  stopClangd(): void;
}

export interface PackOutcome { ok: boolean; message?: string; restart?: boolean }

export function swapPack(host: PackHost, oldId: string | undefined, newId: string): PackOutcome {
  host.stopLangServers();
  if (!oldId || oldId === newId) return { ok: true };
  const engine = host.clangdSetting() === `pack:${oldId}`;
  if (engine) host.stopClangd();
  let message: string | undefined;
  try { host.remove(oldId); } catch (e) { message = `${oldId} could not be removed: ${(e as Error).message}`; }
  if (engine) host.setSetting('clangd.path', `pack:${newId}`);
  if (host.toolchainSetting() === oldId) host.setSetting('compiler.toolchain', newId);
  host.settingsChanged();
  return { ok: true, message, restart: engine };
}

export function dropPack(host: PackHost, id: string, languageServer: boolean): PackOutcome {
  const engine = host.clangdSetting() === `pack:${id}`;
  if (languageServer) host.stopLangServers();
  if (engine) host.stopClangd();
  try { host.remove(id); } catch (e) { return { ok: false, message: (e as Error).message, restart: engine }; }
  if (engine) host.setSetting('clangd.path', 'auto');
  if (host.toolchainSetting() === id) host.setSetting('compiler.toolchain', 'auto');
  host.settingsChanged();
  return { ok: true, restart: engine };
}
