import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

type FileRecord = { path: string; sha256: string; bytes: number };

export function validateCiv7Bundle(directory: string) {
  const manifest = readFileSync(join(directory, 'manifest.json'));
  const { schemaVersion, setting, files } = JSON.parse(manifest.toString()) as {
    schemaVersion: number; setting: string; files: FileRecord[];
  };
  if (schemaVersion !== 1 || setting !== 'withSSO' || !Array.isArray(files)) {
    throw new Error('Invalid Civilization VII bundle manifest');
  }
  const allowed = /^(?:AGE_(?:ANTIQUITY|EXPLORATION|MODERN)\/(?:content\.json|locales\/[A-Za-z_]+\.json)|portraits\/[\w.-]+\.png)$/u;
  const expected = new Set<string>();
  for (const record of files) {
    if (!allowed.test(record.path) || expected.has(record.path)) {
      throw new Error(`Unexpected Civilization VII bundle path: ${record.path}`);
    }
    expected.add(record.path);
  }
  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    const file = join(entry.parentPath, entry.name);
    const path = file.slice(directory.length + 1).replaceAll('\\', '/');
    if (!entry.isFile() || (path !== 'manifest.json' && !expected.has(path))) {
      throw new Error(`Unlisted Civilization VII bundle file: ${path}`);
    }
  }
  for (const { path, bytes, sha256 } of files) {
    const content = readFileSync(join(directory, path));
    if (content.length !== bytes || createHash('sha256').update(content).digest('hex') !== sha256) {
      throw new Error(`Checksum mismatch for Civilization VII bundle file: ${path}`);
    }
  }
  return manifest;
}
