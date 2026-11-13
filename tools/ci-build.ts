import {spawnSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {buildOptions} from './build-options.ts';

// Fail before installing or rendering when production/preview build settings are invalid.
buildOptions(process.env,true);
const start=performance.now();
for(const [command,args] of [
 ['pnpm',['install','--frozen-lockfile']],
 ['pnpm',['run','prepare:data']],
 ['pnpm',['test']],
 ['pnpm',['run','typecheck']],
 ['python3',['-m','unittest','discover','-s','tests/assets','-v']],
 ['pnpm',['run','test:snapshots']],
 ['pnpm',['exec','astro','build']],
 ['pnpm',['run','verify:build']],
] as const){
 const step=performance.now();
 console.log(`\nRunning ${command} ${args.join(' ')}`);
 const result=spawnSync(command,[...args],{stdio:'inherit',env:process.env});
 if(result.error)throw result.error;
 if(result.status!==0)process.exit(result.status??1);
 console.log(`Completed in ${((performance.now()-step)/1000).toFixed(1)}s.`);
}
console.log(`Validated Cloudflare build in ${((performance.now()-start)/1000).toFixed(1)}s. Deploy dist/ without rebuilding.`);
