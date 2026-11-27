async function waitForActivation(worker: ServiceWorker | undefined, signal: AbortSignal) {
  if (!worker) throw new Error('The offline worker did not install.');
  await new Promise<void>((resolve, reject) => {
    const finish = (error?: unknown) => {
      worker.removeEventListener('statechange', check);
      signal.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve();
    };
    const check = () => {
      if (worker.state === 'activated') finish();
      else if (worker.state === 'redundant') finish(new Error('The offline worker could not cache the application.'));
    };
    const abort = () => finish(signal.reason);
    worker.addEventListener('statechange', check);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    else check();
  });
}

export async function setupOffline(version: string, signal: AbortSignal) {
  const workers = navigator.serviceWorker;
  const cachedShell = () => caches.match('/offline/', { cacheName: 'civilopedia-shell-' + version });
  if (!navigator.onLine) {
    const registration = await workers.getRegistration('/');
    return registration?.active?.state === 'activated' && !!await cachedShell();
  }
  let registration = await workers.register('/sw.js');
  if (!registration) throw new Error('The browser did not register the offline worker.');
  if (registration.active && !registration.installing && !registration.waiting && !await cachedShell()) {
    registration = await registration.update();
  }
  await waitForActivation(registration.installing ?? registration.waiting ?? registration.active ?? undefined, signal);
  if (!await cachedShell()) throw new Error('The offline application is unavailable.');
  return true;
}
