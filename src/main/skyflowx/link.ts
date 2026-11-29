import fs from 'node:fs';
import path from 'node:path';
import { LspClient } from '../lsp';
import { SFX_PROTOCOL, isCapabilities, isProgress, isResult, isRunFile, type SfxEvent, type SfxResult } from '../../shared/skyflowx-contracts';

export interface Command { cmd: string; args: string[] }

export function skyflowxCommand(toolsDir: string, env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): Command | null {
  const bin = env.SKYFLOWX_BIN || path.join(toolsDir, 'skyflowx', platform === 'win32' ? 'skyflowx.exe' : 'skyflowx');
  return fs.existsSync(bin) ? { cmd: bin, args: ['--stdio'] } : null;
}

export interface LinkOptions {
  resolve: () => Command | null;
  emit: (e: SfxEvent) => void;
  log: (line: string) => void;
}

export class WardynLink {
  private client: LspClient;
  private dataDir = '';
  private closing = false;

  constructor(private o: LinkOptions) {
    this.client = new LspClient((m, p) => this.onNotify(m, p), o.log);
    this.client.name = 'skyflowx';
  }

  async init(root: string, dataDir: string, compileCommands: string | null): Promise<void> {
    const c = this.o.resolve();
    if (!c) { this.o.emit({ type: 'missing' }); return; }
    this.dataDir = dataDir;
    this.closing = false;
    try {
      const r = await this.client.startServer(c.cmd, c.args, root, {
        name: 'skyflowx',
        initializationOptions: { protocolVersion: SFX_PROTOCOL, projectRoot: root, dataDir, ...(compileCommands ? { compileCommands } : {}) },
      });
      const caps = (r as { capabilities?: unknown } | null)?.capabilities;
      if (!isCapabilities(caps)) throw new Error('skyflowx answered initialize without valid capabilities');
      this.o.emit({ type: 'started', files: caps.files, fingerprint: caps.fingerprint.hash });
      await this.client.request('skyflowx/analyze', { level: 'T3', scope: {}, trigger: 'init' });
    } catch (e) {
      await this.end({ type: 'stopped', reason: e instanceof Error ? e.message : String(e) });
    }
  }

  async off(): Promise<void> {
    await this.end({ type: 'off' });
  }

  stop(): Promise<void> {
    this.closing = true;
    return this.client.stop();
  }

  private async end(e: SfxEvent): Promise<void> {
    await this.stop();
    this.o.emit(e);
  }

  private onNotify(method: string, params: unknown): void {
    if (method === 'skyflowx/progress' && isProgress(params)) this.o.emit({ type: 'progress', done: params.done, total: params.total });
    else if (method === 'skyflowx/result' && isResult(params)) void this.finish(params);
    else if (method === '$/exit' && !this.closing) this.o.emit({ type: 'stopped', reason: 'the skyflowx engine stopped' });
  }

  private async finish(r: SfxResult): Promise<void> {
    if (r.status === 'failed' || !r.files?.length) { await this.end({ type: 'stopped', reason: r.reasons.join('; ') }); return; }
    const file = path.join(this.dataDir, r.files[0]);
    let doc: unknown;
    try { doc = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { await this.end({ type: 'stopped', reason: `cannot read ${file}: ${e}` }); return; }
    if (!isRunFile(doc)) { await this.end({ type: 'stopped', reason: `${file} does not follow the result contract` }); return; }
    await this.end({ type: 'result', counts: doc.counts, total: doc.files.length, runId: doc.runId, reasons: r.reasons });
  }
}
