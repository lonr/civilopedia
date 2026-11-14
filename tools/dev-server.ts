import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, openSync, closeSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { createConnection } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
const action = process.argv[2] ?? 'status', directory = resolve('artifacts/dev'); mkdirSync(directory, { recursive: true });
const pidFile = directory + '/pid', log = directory + '/server.log';
const origin = 'http://127.0.0.1:4420';
const pid = existsSync(pidFile) ? Number(readFileSync(pidFile, 'utf8')) : 0;
function isAlive(pid: number) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}
function listening(): Promise<boolean> {
  return new Promise(accept => {
    const socket = createConnection({ host: '127.0.0.1', port: 4420 });
    const done = (value: boolean) => { socket.destroy(); accept(value); };
    socket.once('connect', () => done(true)); socket.once('error', () => done(false)); socket.setTimeout(1000, () => done(false));
  });
}
async function ready() {
  try {
    const response = await fetch(origin + '/@vite/client', { signal: AbortSignal.timeout(1000) });
    return response.ok && (await response.text()).includes('vite');
  } catch { return false; }
}
const alive = isAlive(pid);
if (action === 'start') {
  if (await listening()) {
    if (alive && await ready()) console.log(`Dev server already running (${pid}) at ${origin}`);
    else throw new Error(`Port 4420 is occupied by an unmanaged or unhealthy server. Stop its owner before starting dev. Logs: ${log}`);
  } else {
    if (alive) throw new Error(`Dev process ${pid} is alive but is not listening. Run pnpm dev:stop before restarting. Logs: ${log}`);
    rmSync(pidFile, { force: true });
    const env = { ...process.env, CIVILOPEDIA_DEV: '1' };
    const prepare = spawn(process.execPath, ['tools/prepare-runtime.ts'], { stdio: 'inherit', env });
    await new Promise<void>((accept, reject) => { prepare.once('error', reject); prepare.once('exit', code => code === 0 ? accept() : reject(new Error('Data preparation failed'))); });
    const fd = openSync(log, 'a');
    const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { detached: true, stdio: ['ignore', fd, fd], cwd: process.cwd(), env });
    closeSync(fd);
    await new Promise<void>((accept, reject) => { child.once('spawn', accept); child.once('error', reject); });
    child.unref();
    writeFileSync(pidFile, String(child.pid));
    const deadline = Date.now() + 20000;
    while (isAlive(child.pid!) && Date.now() < deadline) {
      if (await ready()) { console.log(`Started Solid dev server (${child.pid}) at ${origin}. Logs: ${log}`); process.exit(0); }
      await delay(200);
    }
    if (isAlive(child.pid!)) child.kill('SIGTERM');
    rmSync(pidFile, { force: true });
    throw new Error(`Dev server failed to become ready. Logs: ${log}`);
  }
} else if (action === 'stop') {
  if (alive) {
    process.kill(pid, 'SIGTERM');
    const deadline = Date.now() + 5000;
    while (isAlive(pid) && Date.now() < deadline) await delay(100);
    if (isAlive(pid)) throw new Error(`Dev process ${pid} has not stopped; retaining its PID file.`);
  }
  rmSync(pidFile, { force: true });
  console.log(await listening() ? 'Port 4420 is still occupied by an unmanaged server.' : 'Dev server stopped.');
} else if (action === 'logs') console.log(existsSync(log) ? readFileSync(log, 'utf8').split('\n').slice(-60).join('\n') : 'No logs.');
else {
  const bound = await listening();
  if (alive && bound && await ready()) console.log(`Running (${pid}) at ${origin}`);
  else if (bound) { console.log(`Port 4420 is occupied by an unmanaged or unhealthy server. Logs: ${log}`); process.exitCode = 1; }
  else if (alive) { console.log(`Process ${pid} is alive but not listening at ${origin}. Logs: ${log}`); process.exitCode = 1; }
  else console.log('Stopped.');
}
