import { readFileSync, statfsSync } from 'node:fs';

function usage() {
  const disk = statfsSync('.');
  return { free: disk.bavail * disk.bsize, used: (disk.blocks - disk.bfree) * disk.bsize };
}

export function measure(stage: string) {
  const start = performance.now();
  const before = usage();
  process.once('exit', code => {
    const after = usage();
    let peakBytes;
    try { peakBytes = Number(readFileSync('/sys/fs/cgroup/memory.peak', 'utf8')); } catch { /* No cgroup v2 on macOS. */ }
    console.log(JSON.stringify({ stage, code, seconds: +((performance.now() - start) / 1000).toFixed(2),
      maxRSSMiB: Math.ceil(process.resourceUsage().maxRSS / 1024), jobPeakMiB: peakBytes ? Math.ceil(peakBytes / 1048576) : undefined,
      diskDeltaMiB: Math.round((after.used - before.used) / 1048576), freeMiB: Math.floor(after.free / 1048576) }));
  });
}
if (process.env.CIVILOPEDIA_STAGE) measure(process.env.CIVILOPEDIA_STAGE);
