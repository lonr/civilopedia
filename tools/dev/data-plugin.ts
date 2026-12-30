import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, renameSync, rmSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { paths } from '../build/target.ts';

export function dataPlugin(): Plugin {
  let child: ChildProcess | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active: Promise<void> | undefined;
  let dirty = false, closed = false;
  return {
    name: 'civilopedia-dev-data',
    apply: 'serve',
    configureServer(server) {
      const generated = resolve(server.config.root, paths.generated);
      const publicDirectory = resolve(server.config.root, paths.public);
      const inputs = ['data', 'tools/data', 'src/lib', 'public', 'tools/build/prepare.ts', 'tools/build/release.ts', 'src/app/model.ts', 'src/app/chapter-files.ts', 'src/app/page-data.ts', 'src/app/page-metadata.ts'];
      const matches = (file: string) => {
        const path = relative(server.config.root, file).replaceAll('\\', '/');
        return inputs.some(input => path === input || path.startsWith(input + '/'));
      };
      server.watcher.add(inputs.map(input => resolve(server.config.root, input)));
      // Keep requests on one complete generation, including during publication.
      server.middlewares.use((_request, _response, next) => {
        const ready = async () => { while (active) await active; };
        void ready().then(() => next(), next);
      });
      async function regenerate() {
        while (dirty && !closed) {
          dirty = false;
          server.config.logger.info('Regenerating game data…');
          try {
            await new Promise<void>((accept, reject) => {
              child = spawn(process.execPath, ['tools/build/prepare.ts', '--staging'], {
                cwd: server.config.root, env: process.env, stdio: 'inherit',
              });
              child.once('error', reject);
              child.once('exit', code => code === 0 ? accept() : reject(new Error(`Data preparation exited with code ${code}`)));
            });
            child = undefined;
            if (closed) return;
            const staging = resolve(generated, '.next');
            const previous = resolve(generated, '.previous-public');
            if (existsSync(publicDirectory)) {
              rmSync(previous, { recursive: true, force: true });
              renameSync(publicDirectory, previous);
            }
            try {
              renameSync(staging, publicDirectory);
            } catch (promotionError) {
              if (existsSync(previous)) {
                try {
                  renameSync(previous, publicDirectory);
                } catch (restoreError) {
                  throw new Error(`Could not promote staged data (${promotionError}) or restore the previous data (${restoreError})`);
                }
              }
              throw promotionError;
            }
            rmSync(previous, { recursive: true, force: true });
            for (const environment of Object.values(server.environments)) {
              environment.moduleGraph.invalidateAll();
              environment.hot.send({ type: 'full-reload' });
            }
            server.config.logger.info('Game data updated; browser reloaded.');
          } catch (error) {
            child = undefined;
            if (closed) return;
            server.config.logger.error(`Game data update failed. ${error}`);
            server.environments.client.hot.send({ type: 'error', err: { message: String(error), stack: '', plugin: 'civilopedia-dev-data' } });
          }
        }
      }
      const changed = (file: string) => {
        if (!matches(file) || closed) return;
        dirty = true;
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (!active) active = regenerate().finally(() => { active = undefined; });
        }, 100);
      };
      server.watcher.on('add', changed).on('change', changed).on('unlink', changed);
    },
    async closeServer() {
      closed = true;
      clearTimeout(timer);
      child?.kill('SIGTERM');
      await active;
    },
  };
}
