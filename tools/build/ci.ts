import { spawnSync } from 'node:child_process';
const steps = [
 ['pnpm', ['install', '--frozen-lockfile']],
 ['pnpm', ['test']],
 ['python3', ['-m', 'unittest', 'discover', '-s', 'tests/assets', '-v']],
 ['pnpm', ['test:snapshots']],
 ['pnpm', ['build']],
 ['pnpm', ['typecheck']],
] as const;
for (const [command, args] of steps) {
 const result = spawnSync(command, [...args], { stdio: 'inherit', env: process.env });
 if (result.error) throw result.error;
 if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log('Validated Solid build. Combined indexable candidates can be packaged with pnpm workers package <build-source-commit>.');
