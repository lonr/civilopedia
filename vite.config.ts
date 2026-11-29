import { writeFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';
import { paths } from './tools/build/target.ts';
import { dataPlugin } from './tools/dev/data-plugin.ts';
export default defineConfig({
  publicDir: paths.public,
  plugins: [
    dataPlugin(),
    {
      name: 'civilopedia-client-inventory',
      apply: 'build',
      applyToEnvironment: environment => environment.name === 'client',
      generateBundle(_, bundle) {
        writeFileSync(`${paths.generated}/compiler-files.json`, JSON.stringify(Object.keys(bundle)));
      },
    },
    solid({ ssr: true, start: { serverRenderSetup: './src/server.ts', renderMode: 'async' } }),
    // Start Mode supplies its output defaults in a config hook. Apply target
    // directories afterwards so it cannot overwrite the scoped environments.
    { name: 'civilopedia-target-output', config: { order: 'post', handler: () => ({
      build: { outDir: paths.client },
      environments: { client: { build: { outDir: paths.client } }, ssr: { build: { outDir: paths.server } } },
    }) } },
  ],
  server: { host: '127.0.0.1', port: 4420, strictPort: true,
    watch: { ignored: ['**/.next/**', '**/.previous-public/**', '**/dist/**', '**/artifacts/**'] },
  },
});
