import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { thirdPartyNotices } from '../../src/app/model.ts';
import { paths } from './target.ts';

const viteInventory = 'bundle-licenses.json';
export const clientLicense = { fileName: viteInventory };

type License = { name: string; version: string; identifier: string; text?: string };

// These locked tarballs omit LICENSE. The copies come from the respective releases:
// https://github.com/solidjs/solid/blob/2105ffb8ca2fced55f5fac0763177fc93f97c2c2/LICENSE
// https://github.com/solidjs/solid-vite-plugin/blob/f3f88aeda1ecf961a1a7056663bbcfd01627aff0/LICENSE
const missingLicenses: Record<string, string> = {
  'solid-js@2.0.0-rc.21': 'solid-2.0.0-rc.21.txt',
  '@solidjs/web@2.0.0-rc.21': 'solid-2.0.0-rc.21.txt',
  '@solidjs/vite-plugin@3.0.0-next.57': 'solid-vite-plugin-3.0.0-next.57.txt',
};

function toolingLicense(packageName: string, text?: string): License {
  const { name, version, license: identifier } = JSON.parse(readFileSync(`node_modules/${packageName}/package.json`, 'utf8'));
  return { name, version, identifier, text };
}

export function clientInventory(): Plugin {
  return {
    name: 'civilopedia-client-inventory',
    apply: 'build',
    applyToEnvironment: environment => environment.name === 'client',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const inventory = bundle[viteInventory];
        assert.ok(inventory?.type === 'asset', 'Missing Vite client license inventory');
        const dependencies: License[] = JSON.parse(inventory.source.toString());
        assert.ok(dependencies.length > 0, 'Empty Vite client license inventory');
        delete bundle[viteInventory];

        // Vite's inventory skips virtual modules. Include the tooling whose
        // generated runtime is present in the browser, alongside normal imports.
        const modules = Object.values(bundle).flatMap(chunk => chunk.type === 'chunk' ? chunk.moduleIds : []);
        if (modules.some(id => id.startsWith('\0vite/'))) {
          const core = readFileSync('node_modules/vite/LICENSE.md', 'utf8').split('\n# Licenses of bundled dependencies\n')[0];
          dependencies.push(toolingLicense('vite', core));
        }
        if (modules.some(id => id.startsWith('virtual:solid-ssr-'))) {
          dependencies.push(toolingLicense('@solidjs/vite-plugin'));
        }

        const lock = new Set(readFileSync('pnpm-lock.yaml', 'utf8').split('\n'));
        const notices = dependencies
          .sort((a, b) => (a.name + '@' + a.version).localeCompare(b.name + '@' + b.version, 'en'))
          .map(({ name, version, identifier, text }) => {
            const id = `${name}@${version}`;
            assert.ok(lock.has(`  ${id}:`) || lock.has(`  '${id}':`), `Bundled dependency is absent from pnpm-lock.yaml: ${id}`);
            const fallback = missingLicenses[id];
            const terms = text || (fallback && readFileSync(`tools/build/licenses/${fallback}`, 'utf8'));
            assert.ok(identifier?.trim() && terms?.trim(), `Missing third-party license for ${id}`);
            return `${id} (${identifier})\n\n${terms.trim()}\n`;
          });
        const fileName = thirdPartyNotices.slice(1);
        const source = 'Civilopedia third-party notices\n\n' + notices.join('\n');
        this.emitFile({ type: 'asset', fileName, source });
        writeFileSync(paths.generated + thirdPartyNotices, source);
        // Start Mode consumes and removes Vite's internal client manifest.
        const files = Object.keys(bundle).filter(file => file !== '.vite/manifest.json' && file !== fileName);
        writeFileSync(`${paths.generated}/compiler-files.json`, JSON.stringify([...files, fileName]));
      },
    },
  };
}
