const fs = require('node:fs');
const path = require('node:path');

const mode = (process.argv.find((a) => a.startsWith('--mode=')) || '--mode=normal').slice(7);
let pending = Buffer.alloc(0);
let dataDir = '';

const send = (msg) => {
  const body = Buffer.from(JSON.stringify(msg));
  process.stdout.write(`Content-Length: ${body.length}\r\n\r\n`);
  process.stdout.write(body);
};

const capabilities = { protocolVersion: 1, toolVersion: '0.0.0-standin', clangVersion: null, levels: [], methods: ['initialize', 'skyflowx/analyze'], fingerprint: { hash: 'f00d' }, files: 2, preview: true };

function analyse(id) {
  const runId = 'run1';
  send({ jsonrpc: '2.0', id, result: { runId } });
  for (const done of [1, 2]) send({ jsonrpc: '2.0', method: 'skyflowx/progress', params: { runId, level: 'T3', done, total: 2 } });
  const reason = 'no analysis yet';
  const files = [{ path: 'a.c', state: 'cant_tell', reason }, { path: 'b.c', state: 'cant_tell', reason: mode === 'bad' ? '' : reason }];
  const doc = { schema: 'skyflowx.result/1', runId, level: 'T3', preview: true, fingerprint: 'f00d', counts: { violation: 0, possible: 0, cantTell: 2, deviation: 0, pass: 0 }, files };
  fs.mkdirSync(path.join(dataDir, 'runs', runId), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'runs', runId, 'result.json'), JSON.stringify(doc));
  send({ jsonrpc: '2.0', method: 'skyflowx/result', params: { runId, level: 'T3', status: 'incomplete', reasons: [reason], files: [`runs/${runId}/result.json`] } });
}

function handle(msg) {
  if (msg.method === 'initialize') {
    dataDir = msg.params.initializationOptions.dataDir;
    send({ jsonrpc: '2.0', id: msg.id, result: { capabilities } });
    if (mode === 'crash') setTimeout(() => process.exit(3), 20);
  } else if (msg.method === 'skyflowx/analyze') {
    if (mode !== 'crash') analyse(msg.id);
  } else if (msg.method === 'shutdown') {
    send({ jsonrpc: '2.0', id: msg.id, result: null });
  } else if (msg.method === 'exit') {
    process.exit(0);
  }
}

process.stdin.on('data', (chunk) => {
  pending = Buffer.concat([pending, chunk]);
  for (;;) {
    const end = pending.indexOf('\r\n\r\n');
    if (end < 0) return;
    const length = Number(/Content-Length: (\d+)/i.exec(pending.subarray(0, end).toString())[1]);
    if (pending.length < end + 4 + length) return;
    const msg = JSON.parse(pending.subarray(end + 4, end + 4 + length).toString());
    pending = pending.subarray(end + 4 + length);
    handle(msg);
  }
});
