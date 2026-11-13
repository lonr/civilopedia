import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, openSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
const action = process.argv[2] ?? 'status', directory = resolve('artifacts/dev'); mkdirSync(directory, { recursive: true });
const pidFile = directory + '/pid', log = directory + '/server.log';
const pid = existsSync(pidFile) ? Number(readFileSync(pidFile, 'utf8')) : 0;
let alive = false; if (pid) try { process.kill(pid, 0); alive = true; } catch {}
if (action === 'start') {
  if (alive) console.log(`Dev server already running (${pid}) at http://127.0.0.1:4420`);
  else {
    const prepare = spawn(process.execPath, ['tools/prepare-runtime.ts'], { stdio: 'inherit' });
    await new Promise<void>((accept, reject) => prepare.on('exit', code => code === 0 ? accept() : reject(new Error('Data preparation failed'))));
    const fd = openSync(log, 'a');
    const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { detached: true, stdio: ['ignore', fd, fd], cwd: process.cwd(), env: process.env }); child.unref();
    writeFileSync(pidFile, String(child.pid)); console.log(`Started Solid dev server (${child.pid}) at http://127.0.0.1:4420. Logs: ${log}`);
  }
} else if (action === 'stop') { if (alive) process.kill(pid, 'SIGTERM'); rmSync(pidFile, { force: true }); console.log('Dev server stopped.'); }
else if (action === 'logs') console.log(existsSync(log) ? readFileSync(log, 'utf8').split('\n').slice(-60).join('\n') : 'No logs.');
else console.log(alive ? `Running (${pid}) at http://127.0.0.1:4420` : 'Stopped.');
